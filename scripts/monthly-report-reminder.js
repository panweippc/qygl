/**
 * 年中/年终总结填报提醒脚本
 * 功能：每年7月提醒填年中总结、12月~次年2月提醒填年终总结，给全体普通用户发一条站内信。
 *      年终总结按「考核年度」：12月=当年，次年1~2月(春节前收尾期)=上一年；
 *      按「目标年度+类型」去重：同一年度年终在整个跨年窗口内只推一次，不重复、不漏推。
 * 调度：每天 09:00 由 PM2 常驻进程调用（startScheduler）。
 * 排除：系统管理员、总经理、停用账号（与 inactive-account-check.js 口径一致）。
 * 用法：node scripts/monthly-report-reminder.js [--dry-run]
 *   --dry-run 仅打印将推送的对象，不写库。
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';
import path from 'path';
import { fileURLToPath } from 'url';
import { startScheduler } from './scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const DRY_RUN = process.argv.includes('--dry-run');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 3
});

// 返回 { key, type, title, content } 或 null（当前不在提醒窗口）
function currentReminder(now) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  if (month === 7 && day <= 7) {
    return {
      key: year * 10 + 1,
      type: 'midyear',
      title: `${year} 年年中总结开始填报`,
      content: `请于本月完成 ${year} 年年中总结的填报（工作月报页面切换为「年中总结」类型）。`
    };
  }
  // 年终总结：12 月 ~ 次年 2 月（春节多在 1~2 月，覆盖除夕前后补填窗口）
  // 考核年度：12 月归属当年，次年 1~2 月归属上一年；去重键按目标年度，跨年不重复推送
  if (month === 12 || month <= 2) {
    const assessYear = month === 12 ? year : year - 1;
    return {
      key: assessYear * 10 + 2,
      type: 'annual',
      title: `${assessYear} 年年终总结开始填报`,
      content: `请完成 ${assessYear} 年年终总结的填报（工作月报页面切换为「年终总结」类型，选择「${assessYear}年」，跨年后也可继续补填）。`
    };
  }
  return null;
}

async function run() {
  const now = new Date();
  const reminder = currentReminder(now);
  if (!reminder) {
    console.log(`[report-reminder] ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} 非提醒窗口，跳过`);
    return;
  }

  // 去重：relatedType='monthly-report' + relatedId=年份*10+类型序号
  const [[dup]] = await pool.execute(
    'SELECT COUNT(*) AS n FROM notifications WHERE relatedType = ? AND relatedId = ?',
    ['monthly-report', reminder.key]
  );
  if (dup.n > 0) {
    console.log(`[report-reminder] ${reminder.title} 本年度已推送，跳过`);
    return;
  }

  // 全体正常账号，排除系统管理员 / 总经理（users.username 对应 employees.name）
  const [users] = await pool.query(
    `SELECT u.username FROM users u
     LEFT JOIN employees e ON e.name = REPLACE(u.username, 'emp_', '')
     LEFT JOIN roles r ON e.roleId = r.id
     WHERE u.status = 1 AND (r.name IS NULL OR r.name NOT IN ('系统管理员','总经理'))`
  );
  console.log(`[report-reminder] ${reminder.title} 待推送人数: ${users.length}`);
  if (DRY_RUN) {
    console.log('[report-reminder] dry-run 不写库，对象:', users.map(u => u.username).join(', '));
    return;
  }

  let ok = 0;
  for (const u of users) {
    if (!u.username) continue;
    await pool.execute(
      'INSERT INTO notifications (userId, title, content, type, relatedId, relatedType, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, NOW())',
      [u.username, reminder.title, reminder.content, 'system', reminder.key, 'monthly-report']
    );
    ok += 1;
  }
  console.log(`[report-reminder] 已推送 ${ok} 条站内信`);
}

if (DRY_RUN) {
  run().catch((e) => { console.error('[report-reminder] 失败:', e.message); process.exit(1); });
} else {
  startScheduler({ hour: 9, minute: 0 }, run);
}
