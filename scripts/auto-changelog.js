// scripts/auto-changelog.js
// 每次部署自动生成一条登录页更新日志（由 Jenkinsfile 阶段6.9 调用）。
// 机制：
//   1. 读最新 git tag（git describe --tags --abbrev=0）作为版本号。
//   2. 读该 tag 的附注注解（git tag -l --format=%(contents)）作为日志正文来源。
//      约定注解格式（分组版）：release vX.Y.Z: 分类A→明细1/明细2 || 分类B→明细1/明细2
//      分类之间用 || 分隔，分类标题与明细之间用 → 分隔，明细之间用 / 分隔；
//      生成正文为「分类标题 →」下缩进列出该分类全部明细，兼容旧版平铺 / 分隔格式。
//   3. 按 version 幂等去重：changelogs 表已有该版本则跳过，不重复插入。
// 设计：中文全程 Node 处理（不经过 bat/powershell），规避部署机 GBK(936) 把中文注解解码成乱码。
// 凭证：复用后端同一套 .env 的 DB_HOST/DB_USER/DB_PASSWORD/DB_NAME，不硬编码。
// 容错：任何异常只打印 WARN 并正常退出(0)，绝不阻断部署主流程。
import 'dotenv/config';
import mysql from 'mysql2/promise';
import { execFileSync } from 'node:child_process';

function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    return '';
  }
}

const today = () => new Date().toISOString().slice(0, 10);
const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

async function main() {
  // 1. 最新 tag 作为版本号
  const version = git(['describe', '--tags', '--abbrev=0']);
  if (!version) {
    console.log('[changelog] 未找到 git tag，跳过自动生成');
    return;
  }

  // 2. tag 注解作为正文来源
  const annotation = git(['tag', '-l', '--format=%(contents)', version]);
  const raw = annotation || version;
  // 去掉 "release vX.Y.Z:" 前缀（大小写不敏感，兼容中英文冒号）
  let summary = raw.replace(/^release\s+v?[\d.]+\s*[:：]\s*/i, '').trim();
  if (!summary || summary === version) summary = '版本功能更新';

  // 3. 正文排版（统一按 v1.2.137 分组折叠格式，保证后续所有版本展示一致）：
  //    约定注解为「分类标题→明细1/明细2 || 分类标题2→明细1/明细2」。
  //    只要有 → 即按分组版输出「分类标题 →」+ 缩进「· 明细」，单分类（无 ||）同样分组；
  //    仅当完全无 → 时才降级平铺并打印告警，提示注解未遵守分组格式。
  let content;
  if (summary.includes('→')) {
    const groups = summary.split(/\s*\|\|\s*/).map(s => s.trim()).filter(Boolean);
    const lines = [];
    for (const g of groups) {
      const arrow = g.indexOf('→');
      if (arrow < 0) { lines.push('• ' + g); continue; }
      const heading = g.slice(0, arrow).trim();
      const details = g.slice(arrow + 1).trim();
      if (heading) lines.push(heading + ' →');
      const items = details.split(/[\/、,，]/).map(s => s.trim()).filter(Boolean);
      items.forEach(s => lines.push('  · ' + s));
    }
    content = lines.join('\n');
    if (!summary.includes('||')) {
      console.warn('[changelog] 提示：注解仅含单个分类（无 ||），建议按「分类标题→明细1/明细2 || 分类标题2→明细1」分组编写');
    }
  } else {
    console.warn('[changelog] 警告：注解未采用分组格式（缺少 →），本次降级为平铺；请按 v1.2.137 格式「分类标题→明细1/明细2 || ...」编写注解');
    const items = summary.split(/[\/、,，]/).map(s => s.trim()).filter(Boolean);
    content = items.length > 1 ? items.map(s => '• ' + s).join('\n') : summary;
  }

  // 4. 变更类型：含"修复"归修复，否则新增
  const changeType = /修复|fix|bug/i.test(summary) ? '修复' : '新增';
  const title = version + ' 版本更新';

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'qyglfb',
    charset: 'utf8mb4',
  });

  try {
    // 表不存在时（首次部署、迁移尚未建表）优雅跳过，不阻断
    const [tables] = await conn.query(
      "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='changelogs' LIMIT 1"
    );
    if (!tables.length) {
      console.log('[changelog] changelogs 表不存在，跳过（迁移尚未执行）');
      return;
    }

    // 幂等：已有同版本则跳过
    const [exists] = await conn.query('SELECT id FROM changelogs WHERE version = ? LIMIT 1', [version]);
    if (exists.length) {
      console.log('[changelog] 版本 ' + version + ' 已存在，跳过（幂等）');
      return;
    }

    const ts = now();
    await conn.execute(
      `INSERT INTO changelogs
        (version, title, content, change_type, publish_date, is_published, is_top, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`,
      [version, title, content, changeType, today(), 'Jenkins 自动发布', ts, ts]
    );
    console.log('[changelog] 已生成 ' + version + '：' + title + '（' + changeType + '）');
    console.log('[changelog] 正文：' + content.replace(/\n/g, ' / '));
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  // 更新日志是辅助功能，失败只告警，不阻断部署
  console.warn('[changelog] WARN 自动生成失败（不影响部署）:', e && e.message ? e.message : e);
});
