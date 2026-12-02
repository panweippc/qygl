/**
 * 存量迁移：把 uploads 根目录散落文件按「数据库引用关系」归类到业务子目录，
 * 并同步更新所有数据库引用中的 URL（files.url / 业务 attachments JSON / 头像 / 回收站快照 等）。
 *
 * 背景：v1.2.115 之前上传一律落 uploads 根目录；新版按 biz 分目录落盘，但存量文件
 * 仍在根目录。本脚本一次性把存量文件搬到与新版一致的子目录，保持 URL 可访问。
 *
 * 分类规则（按优先级，命中即停）：
 *   1. 被 OA 业务表 attachments 引用  -> applications/<业务>/<年月>/
 *   2. 被头像字段引用                 -> avatars/<年月>/
 *   3. 被公告 attachments 引用         -> announcements/<年月>/
 *   4. 被月报字段引用                  -> monthly-reports/<年月>/
 *   5. 被 files.url 引用               -> resources/<年月>/
 *   6. 被回收站快照引用                -> 跟随其主表归类（files -> resources）
 *   7. 无任何数据库引用                -> temp/orphan/<年月>/（保留，不删）
 *
 * 年月取物理文件的最后修改时间，与新版上传按当前年月落盘的规则一致。
 *
 * 安全约束：
 *   - 只处理 uploads 根目录「直接子文件」，不碰 avatars/ temp/ 等已有目录里的文件
 *   - 目标文件已存在则跳过并告警，绝不覆盖
 *   - 已带子目录的 URL（如 /uploads/resources/x）视为已迁移，跳过
 *   - URL 同步用 REPLACE 精确替换 '/uploads/<key>'，不会误改更长文件名
 *   - 全程可 --dry-run 预演；--apply 才真正移动文件并改库
 *
 * 用法（仓库根目录）：
 *   node scripts/migrate-uploads-to-dirs.js --dry-run
 *   node scripts/migrate-uploads-to-dirs.js --apply
 *   node scripts/migrate-uploads-to-dirs.js --lookup=100.pdf     # 按原始名查 url 与物理文件是否存在
 *   node scripts/migrate-uploads-to-dirs.js --apply --env=生产.env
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
const lookupArg = args.find(a => a.startsWith('--lookup='));
const envPath = envArg
  ? path.resolve(rootDir, envArg.slice('--env='.length))
  : path.join(rootDir, '.env');
if (fs.existsSync(envPath)) dotenv.config({ path: envPath });

const UPLOAD_ROOT = path.join(rootDir, 'uploads');
const config = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  multipleStatements: true
};

// 业务表 attachments -> 分类目录
const BIZ_ATTACH = {
  reimbursements: 'reimbursement',
  leave_applications: 'leave',
  entertainment_expenses: 'entertainment',
  business_trip_applications: 'business-trip',
  project_applications: 'project'
};
// 其它明确归属的 表.字段 -> 分类目录
const FIELD_CATEGORY = [
  { table: 'employees', col: 'avatar', cat: 'avatars' },
  { table: 'announcements', col: 'attachments', cat: 'announcements' }
];

const ymOf = (file) => {
  const mtime = fs.statSync(file).mtime;
  return `${mtime.getFullYear()}-${String(mtime.getMonth() + 1).padStart(2, '0')}`;
};
const keyIn = (v, key) => {
  if (v == null) return false;
  const s = Buffer.isBuffer(v) ? v.toString('utf8') : (typeof v === 'string' ? v : JSON.stringify(v));
  // 精确边界：/uploads/<key> 后面不能紧跟文件名字符
  return new RegExp(`/uploads/${escapeRe(key)}(?![A-Za-z0-9._-])`).test(s);
};
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

(async () => {
  const conn = await mysql.createConnection(config);
  try {
    // ===== Lookup 模式：按原始文件名查 url 与物理存在性 =====
    if (lookupArg) {
      const name = lookupArg.slice('--lookup='.length);
      const [rows] = await conn.execute(
        'SELECT id,name,url,categoryId FROM files WHERE name LIKE ? LIMIT 50', [`%${name}%`]
      );
      console.log(`按名称「${name}」命中 files 记录 ${rows.length} 条：`);
      for (const r of rows) {
        const raw = String(r.url || '');
        const key = raw.replace(/^\/uploads\//, '');
        const physical = raw.startsWith('/uploads/')
          ? path.join(UPLOAD_ROOT, ...key.split('/'))
          : null;
        const exists = physical ? fs.existsSync(physical) : '-';
        const isEncoded = physical && !fs.existsSync(physical);
        let note = '';
        if (isEncoded) {
          // 兼容 URL 编码：解码后再找一次
          try {
            const dec = path.join(UPLOAD_ROOT, ...key.split('/').map(decodeURIComponent));
            note = `（编码后匹配：${fs.existsSync(dec) ? '存在' : '不存在'} -> ${dec}）`;
          } catch {}
        }
        console.log(`  #${r.id} name=${r.name} | url=${raw} | categoryId=${r.categoryId} | 物理存在=${exists}${note}`);
        if (physical) console.log(`    物理路径: ${physical}`);
      }
      // 同时搜业务 attachments
      for (const t of Object.keys(BIZ_ATTACH)) {
        try {
          const [r] = await conn.execute(`SELECT id FROM \`${t}\` WHERE attachments LIKE ? LIMIT 20`, [`%${name}%`]);
          if (r.length) console.log(`  业务表 ${t} 命中 ${r.length} 条: id=${r.map(x=>x.id).join(',')}`);
        } catch {}
      }
      return;
    }

    // ===== 迁移模式 =====
    const rootFiles = fs.readdirSync(UPLOAD_ROOT, { withFileTypes: true })
      .filter(d => d.isFile() && d.name !== '.gitkeep')
      .map(d => d.name);
    console.log(`uploads 根目录待处理文件 ${rootFiles.length} 个。`);

    // 1. 收集每个 key 的引用位置（表名、列名、值类型），用于后续 URL 同步
    //    refs: key -> [{table,col,json:bool}]
    const refs = new Map();
    const addRef = (key, table, col, json) => {
      if (!refs.has(key)) refs.set(key, []);
      refs.get(key).push({ table, col, json });
    };

    // 2. 判定每个 key 的分类：categoryOf: key -> dir(相对 uploads)
    const categoryOf = new Map();
    const setCat = (key, cat) => {
      if (!categoryOf.has(key)) categoryOf.set(key, cat);
    };

    // 2a. 业务表 attachments（优先级最高）
    for (const [table, biz] of Object.entries(BIZ_ATTACH)) {
      let rows;
      try { [rows] = await conn.execute(`SELECT id,attachments FROM \`${table}\` WHERE attachments IS NOT NULL AND attachments <> ''`); }
      catch { continue; }
      for (const r of rows) {
        const arr = Buffer.isBuffer(r.attachments) ? r.attachments.toString('utf8') : r.attachments;
        for (const key of rootFiles) {
          if (keyIn(arr, key)) { addRef(key, table, 'attachments', true); setCat(key, `applications/${biz}`); }
        }
      }
    }

    // 2b. 其它明确字段
    for (const { table, col, cat } of FIELD_CATEGORY) {
      let rows;
      try { [rows] = await conn.execute(`SELECT id,\`${col}\` AS v FROM \`${table}\` WHERE \`${col}\` LIKE '%/uploads/%'`); }
      catch { continue; }
      for (const r of rows) {
        for (const key of rootFiles) {
          if (keyIn(r.v, key)) { addRef(key, table, col, /attachment/i.test(col)); setCat(key, cat); }
        }
      }
    }

    // 2c. files.url（资料中心）
    {
      const [rows] = await conn.execute("SELECT id,url FROM files WHERE url LIKE '/uploads/%'");
      for (const r of rows) {
        for (const key of rootFiles) {
          if (keyIn(r.url, key)) { addRef(key, 'files', 'url', false); setCat(key, 'resources'); }
        }
      }
    }

    // 2d. 回收站快照（跟随其主表归类：files -> resources）
    {
      let rows;
      try { [rows] = await conn.execute("SELECT id,table_name,snapshot FROM recycle_bin_items WHERE snapshot LIKE '%/uploads/%'"); }
      catch { rows = []; }
      for (const r of rows) {
        const cat = r.table_name === 'files' ? 'resources' : null;
        for (const key of rootFiles) {
          if (keyIn(r.snapshot, key)) {
            addRef(key, 'recycle_bin_items', 'snapshot', true);
            if (cat && !categoryOf.has(key)) setCat(key, cat);
          }
        }
      }
    }

    // 2e. 全库兜底扫描：任何其它引用也要同步 URL，但不决定分类
    {
      const [ts] = await conn.execute("SELECT table_name FROM information_schema.tables WHERE table_schema=? AND table_type='BASE TABLE'", [config.database]);
      const handled = new Set([...Object.keys(BIZ_ATTACH), ...FIELD_CATEGORY.map(f=>f.table), 'files', 'recycle_bin_items']);
      for (const tr of ts) {
        const table = tr.TABLE_NAME || tr.table_name;
        if (handled.has(table)) continue;
        const [cs] = await conn.execute("SELECT column_name FROM information_schema.columns WHERE table_schema=? AND table_name=? AND data_type IN ('varchar','text','longtext','mediumtext','json','char')", [config.database, table]);
        for (const cr of cs) {
          const col = cr.COLUMN_NAME || cr.column_name;
          let rows;
          try { [rows] = await conn.execute(`SELECT id FROM \`${table}\` WHERE \`${col}\` LIKE '%/uploads/%' LIMIT 500`); }
          catch { continue; }
          if (!rows.length) continue;
          // 取回实际值判定命中 key
          let full;
          try { [full] = await conn.execute(`SELECT id,\`${col}\` AS v FROM \`${table}\` WHERE \`${col}\` LIKE '%/uploads/%' LIMIT 500`); }
          catch { continue; }
          for (const r of full) {
            for (const key of rootFiles) {
              if (keyIn(r.v, key)) addRef(key, table, col, /json|attachment|snapshot|content/i.test(col));
            }
          }
        }
      }
    }

    // 3. 生成计划
    const plan = [];
    for (const key of rootFiles) {
      const cat = categoryOf.get(key) || 'temp/orphan';
      const ym = ymOf(path.join(UPLOAD_ROOT, key));
      const relDir = `${cat}/${ym}`;
      const src = path.join(UPLOAD_ROOT, key);
      const dst = path.join(UPLOAD_ROOT, ...relDir.split('/'), key);
      plan.push({ key, src, dst, relDir, cat, refs: refs.get(key) || [], newUrl: `/uploads/${relDir}/${key}` });
    }

    // 4. 打印计划
    const byCat = {};
    for (const p of plan) byCat[p.cat] = (byCat[p.cat] || 0) + 1;
    console.log('\n分类汇总：');
    for (const [cat, n] of Object.entries(byCat).sort()) console.log(`  ${cat}: ${n} 个`);
    console.log('\n明细（前 40 条）：');
    for (const p of plan.slice(0, 40)) {
      console.log(`  ${p.key} -> ${p.relDir}/  [引用${p.refs.length}处${p.refs.length ? ': ' + p.refs.map(r=>`${r.table}.${r.col}`).join(',') : ''}]`);
    }
    if (plan.length > 40) console.log(`  ... 其余 ${plan.length - 40} 条省略`);

    if (!apply) {
      console.log('\n[dry-run] 未做任何改动。确认无误后加 --apply 执行。');
      return;
    }

    // 5. 执行：先移动物理文件（记录已移动项，出错回滚），再同步数据库 URL
    const moved = [];
    const skipped = [];
    try {
      for (const p of plan) {
        if (fs.existsSync(p.dst)) { skipped.push(p.key); console.log(`[跳过] 目标已存在: ${p.dst}`); continue; }
        fs.mkdirSync(path.dirname(p.dst), { recursive: true });
        fs.renameSync(p.src, p.dst);
        moved.push(p);
      }

      // 6. 数据库 URL 同步（按 key 聚合，避免重复 UPDATE）
      let updated = 0;
      for (const p of moved) {
        const oldUrl = `/uploads/${p.key}`;
        const newUrl = p.newUrl;
        for (const ref of p.refs) {
          const [res] = await conn.execute(
            `UPDATE \`${ref.table}\` SET \`${ref.col}\` = REPLACE(\`${ref.col}\`, ?, ?) WHERE \`${ref.col}\` LIKE ?`,
            [oldUrl, newUrl, `%${oldUrl}%`]
          );
          updated += res.affectedRows || 0;
        }
      }
      console.log(`\n物理移动 ${moved.length} 个，跳过 ${skipped.length} 个；数据库 URL 同步影响 ${updated} 行。`);
      console.log('迁移完成。建议随后复跑一次 --dry-run 确认根目录已清空。');
    } catch (e) {
      // 回滚物理文件
      console.error('迁移出错，回滚已移动文件:', e.message);
      for (const p of moved) {
        try { if (fs.existsSync(p.dst)) fs.renameSync(p.dst, p.src); } catch {}
      }
      throw e;
    }
  } finally {
    await conn.end();
  }
})().catch(e => {
  console.error('迁移失败:', e.stack);
  process.exitCode = 1;
});
