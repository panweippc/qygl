/**
 * 存量清理：删除被 OA 业务附件误写入 files 表的记录（仅删记录，不动物理文件）。
 *
 * 背景：v1.2.110 之前，报销/请假/招待/出差/协同等申请上传附件时带 attachment=1，
 * 但该标志只绕过了资料中心权限校验，附件仍 INSERT 到 files 表（categoryId=NULL），
 * 导致业务附件以「未分类文件」串进资料中心。本脚本修复代码后清理这部分历史记录。
 *
 * 识别规则（严格，避免误删资料中心正常文件）：
 *   1) files.categoryId IS NULL（未分类）
 *   2) files.url 出现在任一业务申请的 attachments JSON 中（说明是 OA 附件）
 * 同时满足才认定为串库记录。
 *
 * 用法（部署机，仓库根目录）：
 *   node scripts/cleanup-oa-attachments.js --dry-run   # 只列出将删除的记录，不改动
 *   node scripts/cleanup-oa-attachments.js --apply     # 实际删除
 * 连接参数读 .env；可用 --env=生产.env 指定其它配置文件。
 */
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const envArg = args.find(a => a.startsWith('--env='));
const envPath = envArg
  ? path.resolve(rootDir, envArg.slice('--env='.length))
  : path.join(rootDir, '.env');
if (fs.existsSync(envPath)) dotenv.config({ path: envPath });

// 六类 OA 申请表，附件存 attachments（JSON 数组：{ name, url, ... }）
const BIZ_TABLES = [
  'reimbursements',
  'leave_applications',
  'entertainment_expenses',
  'business_trip_applications',
  'project_applications'
];

const config = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  multipleStatements: true
};

(async () => {
  const conn = await mysql.createConnection(config);
  try {
    // 先确认表与字段是否存在，缺表的业务线跳过（不同环境表可能不全）
    const [tableRows] = await conn.execute(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = ? AND table_name IN (${BIZ_TABLES.map(() => '?').join(',')})`,
      [config.database, ...BIZ_TABLES]
    );
    // information_schema 返回的列名大小写随 mysql2 版本，统一取大写键
    const existing = new Set(tableRows.map(r => r.TABLE_NAME || r.table_name));

    const [uncatFiles] = await conn.execute(
      'SELECT id, name, url, uploaderName, createdAt FROM files WHERE categoryId IS NULL'
    );
    if (uncatFiles.length === 0) {
      console.log('files 表无未分类记录，无需清理。');
      return;
    }

    // 收集所有业务附件 url
    const bizUrls = new Set();
    for (const table of existing) {
      let cols;
      try {
        [cols] = await conn.execute(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = 'attachments'`,
          [config.database, table]
        );
      } catch { continue; }
      if (!cols.length) continue;
      const [rows] = await conn.execute(`SELECT attachments FROM ${table} WHERE attachments IS NOT NULL AND attachments <> ''`);
      for (const r of rows) {
        try {
          // mysql2 对 JSON 列可能返回 Buffer，先转字符串再解析
          const raw = Buffer.isBuffer(r.attachments) ? r.attachments.toString('utf8') : r.attachments;
          const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (!Array.isArray(arr)) continue;
          for (const a of arr) {
            const u = a && (a.url || a.fileUrl);
            if (u) bizUrls.add(String(u).replace(/^\/uploads\//, ''));
          }
        } catch { /* 脏 JSON 跳过 */ }
      }
    }

    // 交叉比对：未分类 且 url 在业务附件里 → 串库记录
    const targets = uncatFiles.filter(f => {
      const key = String(f.url || '').replace(/^\/uploads\//, '');
      return key && bizUrls.has(key);
    });

    console.log(`未分类文件 ${uncatFiles.length} 条，业务附件引用 ${bizUrls.size} 个，命中串库记录 ${targets.length} 条：`);
    for (const f of targets) {
      console.log(`  #${f.id} ${f.name} | ${f.url} | ${f.uploaderName || '-'} | ${f.createdAt || '-'}`);
    }
    if (targets.length === 0) return;

    if (!apply) {
      console.log('\n[dry-run] 未做任何改动。确认无误后加 --apply 执行删除。');
      return;
    }

    const ids = targets.map(f => f.id);
    const ph = ids.map(() => '?').join(',');
    const [result] = await conn.execute(`DELETE FROM files WHERE id IN (${ph})`, ids);
    console.log(`\n已删除 files 表串库记录 ${result.affectedRows} 条（物理文件保留，业务申请仍在引用）。`);
  } finally {
    await conn.end();
  }
})().catch(e => {
  console.error('清理失败:', e.message);
  process.exitCode = 1;
});
