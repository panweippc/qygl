/**
 * 历史 uploads 文件迁移到 MinIO 桶 qygl-files。
 * 用法：
 *   node scripts/migrate-uploads-to-minio.mjs --dry-run          # 只统计不上传
 *   node scripts/migrate-uploads-to-minio.mjs --apply             # 上传全部（保留本地副本）
 *   node scripts/migrate-uploads-to-minio.mjs --apply --delete-local  # 上传并校验后删除本地副本
 *   node scripts/migrate-uploads-to-minio.mjs --verify            # 只校验本地文件在桶里都有对应对象且大小一致
 *
 * object key = 相对 uploads 的路径（与 /uploads/<key> URL 一一对应），前端和 DB 无需改动。
 */
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');
const _args = process.argv.slice(2);
const rootIdx = _args.indexOf('--root');
// --root 可指定任意 uploads 目录（部署机上跑时不传即用部署机项目内的 uploads）
const UPLOAD_ROOT = rootIdx >= 0 && _args[rootIdx + 1]
  ? path.resolve(_args[rootIdx + 1])
  : path.join(ROOT, 'uploads');

// 强制用 .env 的 MinIO 配置（覆盖系统残留环境变量）
dotenv.config();
const envFile = dotenv.parse(fs.readFileSync(path.join(ROOT, '.env'), 'utf8'));
for (const k of ['MINIO_ENABLED', 'MINIO_ENDPOINT', 'MINIO_PORT', 'MINIO_USE_SSL', 'MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY', 'MINIO_BUCKET']) {
  if (envFile[k] !== undefined) process.env[k] = envFile[k];
}
// 迁移脚本显式启用（即便 .env 里 MINIO_ENABLED=false，迁移也允许执行；
// 但生产应保持一致为 true，避免迁移完读取端没启用）
if (_args.includes('--apply') || _args.includes('--verify')) process.env.MINIO_ENABLED = 'true';
const storage = await import('../server/utils/minioStorage.js');

const DRY = _args.includes('--dry-run');
const APPLY = _args.includes('--apply');
const VERIFY = _args.includes('--verify');
const DELETE_LOCAL = _args.includes('--delete-local');

if (!storage.isMinioEnabled()) {
  console.error('MinIO 未启用：请检查 .env 的 MINIO_* 配置');
  process.exit(1);
}

// 递归扫描，跳过临时分片目录
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (p === path.join(UPLOAD_ROOT, 'temp', 'chunks')) continue;
      walk(p, out);
    } else if (e.isFile()) {
      out.push(p);
    }
  }
  return out;
};

const files = fs.existsSync(UPLOAD_ROOT) ? walk(UPLOAD_ROOT) : [];
const keyOf = (p) => path.relative(UPLOAD_ROOT, p).replace(/\\/g, '/');
const fmt = (n) => (n / 1024 / 1024).toFixed(2) + ' MB';
const totalBytes = files.reduce((s, f) => s + fs.statSync(f).size, 0);
console.log(`扫描到 ${files.length} 个本地文件，合计 ${fmt(totalBytes)}`);
console.log(`模式：${DRY ? 'dry-run（只统计）' : VERIFY ? 'verify（只校验）' : APPLY ? 'apply（上传）' : '未指定操作模式，仅统计'}`);

if (DRY || (!APPLY && !VERIFY)) {
  const byDir = {};
  for (const f of files) {
    const k = keyOf(f);
    const top = k.split('/')[0];
    byDir[top] = byDir[top] || { n: 0, bytes: 0 };
    byDir[top].n++;
    byDir[top].bytes += fs.statSync(f).size;
  }
  for (const [d, v] of Object.entries(byDir).sort((a, b) => b[1].bytes - a[1].bytes)) {
    console.log(`  ${d.padEnd(24)} ${String(v.n).padStart(5)} 个  ${fmt(v.bytes)}`);
  }
  process.exit(0);
}

if (VERIFY) {
  let ok = 0, missing = 0, mismatch = 0;
  for (const f of files) {
    const key = keyOf(f);
    const stat = await storage.statObject(key);
    if (!stat) { console.log(`  MISSING  ${key}`); missing++; }
    else if (stat.size !== fs.statSync(f).size) { console.log(`  MISMATCH ${key} local=${fs.statSync(f).size} minio=${stat.size}`); mismatch++; }
    else ok++;
  }
  console.log(`校验结果：一致 ${ok}，缺失 ${missing}，大小不符 ${mismatch}`);
  process.exit(missing || mismatch ? 2 : 0);
}

// APPLY
let uploaded = 0, skipped = 0, failed = 0, deleted = 0;
const failList = [];
for (let i = 0; i < files.length; i++) {
  const f = files[i];
  const key = keyOf(f);
  const size = fs.statSync(f).size;
  try {
    const exists = await storage.statObject(key);
    if (exists && exists.size === size) {
      skipped++;
    } else {
      const ok = await storage.putFile(key, f);
      if (!ok) throw new Error('putFile 返回 false');
      const chk = await storage.statObject(key);
      if (!chk || chk.size !== size) throw new Error(`写入后校验失败（bucket size=${chk?.size} local=${size}）`);
      uploaded++;
    }
    // 校验通过后再删本地副本（仅显式指定时）
    if (DELETE_LOCAL) {
      try { fs.unlinkSync(f); deleted++; } catch (e) { console.log(`  WARN 删除本地失败 ${key}: ${e.message}`); }
    }
  } catch (e) {
    failed++;
    failList.push(`${key}: ${e.message}`);
  }
  if ((i + 1) % 50 === 0 || i + 1 === files.length) {
    console.log(`进度 ${i + 1}/${files.length}  上传${uploaded} 跳过${skipped} 失败${failed}`);
  }
}
console.log(`\n完成：上传 ${uploaded}，已存在跳过 ${skipped}，失败 ${failed}，删除本地 ${deleted}`);
if (failList.length) {
  console.log('失败清单（前 20）：');
  failList.slice(0, 20).forEach(x => console.log('  ' + x));
}
// 桶内对象总数复核
const all = await storage.listObjects();
console.log(`桶内对象总数：${all.length}`);
process.exit(failed ? 1 : 0);
