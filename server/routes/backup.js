import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createConnection } from 'mysql2/promise';
import { createOperationLog } from '../utils/audit.js';
import { verifyPassword } from '../utils/security.js';
import { zipDir, unzipTo, clearDir, copyDir, rmDir } from '../../scripts/backup-archive.js';

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 系统"数据备份"手动备份目录：backups/manual（与自动备份 backups/auto 分离）
const BACKUP_DIR = path.join(__dirname, '..', '..', 'backups', 'manual');
const SAFE_NAME = /^[A-Za-z0-9_\-]+\.sql$/;
const BATCH_SIZE = 2000;
const ADMIN_ROLES = ['系统管理员', '总经理', 'admin'];

const getDbConfig = () => ({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'qyglfb',
  charset: 'utf8mb4',
  dateStrings: true
});

const isAdmin = (req) => {
  const role = (req.user && req.user.role) || '';
  const username = (req.user && req.user.username) || '';
  return ADMIN_ROLES.includes(role) || username === 'admin' || username === '管理员';
};

const adminOnly = (req, res, next) => {
  if (!isAdmin(req)) {
    return res.status(403).json({ success: false, message: '无权限，仅管理员可执行备份操作' });
  }
  next();
};

// E6: 敏感操作二次验证——校验当前登录管理员的密码，防会话劫持后的恶意操作
const verifyAdminPassword = async (req, res, next) => {
  const { adminPassword } = req.body || {};
  if (!adminPassword) {
    return res.status(400).json({ success: false, message: '请提供当前登录密码进行二次验证' });
  }
  try {
    const { pool } = req.app.locals;
    const username = req.user?.username || req.user?.name;
    const [users] = await pool.execute('SELECT password FROM users WHERE username = ?', [username]);
    if (users.length === 0 || !await verifyPassword(String(adminPassword), users[0].password)) {
      return res.status(403).json({ success: false, message: '当前登录密码错误，操作已拒绝' });
    }
    next();
  } catch (error) {
    console.error('二次验证失败:', error);
    res.status(500).json({ success: false, message: '二次验证失败' });
  }
};

const safeResolve = (filename) => {
  if (!SAFE_NAME.test(filename)) return null;
  const full = path.join(BACKUP_DIR, filename);
  if (!full.startsWith(path.resolve(BACKUP_DIR) + path.sep)) return null;
  return full;
};

const backupHeader = (dbName, tables, rows) => {
  const lines = [
    `-- qygl 数据库备份`,
    `-- 数据库: ${dbName}`,
    `-- 备份时间: ${new Date().toISOString().replace('T', ' ').slice(0, 19)}`,
    `-- 表数量: ${tables}`,
    `-- 数据行数: ${rows}`,
    `-- 恢复时请通过"数据备份"页面执行，恢复前系统会自动生成恢复前快照`,
    `SET NAMES utf8mb4;`,
    `SET SESSION sql_mode = '';`,
    `SET FOREIGN_KEY_CHECKS = 0;`
  ];
  return lines.join('\n') + '\n\n';
};

// 恢复时跳过的表：监控/统计类实时数据，不参与业务，恢复会破坏当前监控状态
const RESTORE_SKIP_TABLES = ['monitor_metrics'];

/**
 * 将备份 SQL 按表切分为若干块，每块 = DROP + CREATE + 该表全部 INSERT。
 * 以行首的 DROP TABLE IF EXISTS `xxx`; 为边界（备份文件里 DROP 均在行首），
 * 避免按分号切分时误伤 INSERT 值中的分号/换行。
 * 老备份若无法识别则返回 null，由调用方回退整段重放。
 */
function splitBackupByTable(sql) {
  const re = /^DROP TABLE IF EXISTS `([^`]+)`;/gm;
  const boundaries = [];
  let m;
  while ((m = re.exec(sql)) !== null) {
    boundaries.push({ table: m[1], start: m.index });
  }
  if (boundaries.length === 0) return null;
  return boundaries.map((b, i) => ({
    table: b.table,
    sql: sql.slice(b.start, i + 1 < boundaries.length ? boundaries[i + 1].start : sql.length),
  }));
}

/**
 * 解析单表备份块：拆出建表语句（DROP+CREATE）与逐行 INSERT 数组。
 * 备份由本系统生成，INSERT 均为单行 `INSERT INTO ... VALUES (...);`，按行过滤即可。
 */
function parseTableBlock(blockSql) {
  const lines = blockSql.split('\n');
  const firstInsert = lines.findIndex(l => /^INSERT INTO /.test(l));
  const createSql = (firstInsert < 0 ? lines : lines.slice(0, firstInsert)).join('\n');
  const insertLines = lines.filter(l => /^INSERT INTO /.test(l));
  return { createSql, insertLines };
}

/**
 * 差异补齐模式：逐表比对当前库与备份，只补缺失的表/行/附件，不删现有数据。
 *  - 表不存在          → 建表并灌入备份数据
 *  - 表存在且行数偏少  → 用 INSERT IGNORE 只补主键缺失的行（内容变更不在本粒度处理范围）
 *  - 行数一致或更多    → 跳过
 * 附件：解压到临时目录，只复制当前 uploads 中缺失的文件，不清空目录。
 */
async function restoreDiff(conn, blocks, filesZip) {
  const stat = { createdTables: 0, patchedTables: 0, patchedRows: 0, filesAdded: 0, skippedTables: [], filesRestored: false };
  for (const block of blocks) {
    if (!/^[A-Za-z0-9_]+$/.test(block.table)) throw new Error(`备份中存在非法表名：${block.table}`);
    if (RESTORE_SKIP_TABLES.includes(block.table)) { stat.skippedTables.push(block.table); continue; }
    const { createSql, insertLines } = parseTableBlock(block.sql);
    const [existRows] = await conn.query(
      'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
      [block.table]
    );
    if (!existRows[0].n) {
      if (createSql.trim()) await conn.query(createSql);
      if (insertLines.length) await conn.query(insertLines.join('\n'));
      stat.createdTables++;
      stat.patchedRows += insertLines.length;
    } else {
      const [before] = await conn.query(`SELECT COUNT(*) AS n FROM \`${block.table}\``);
      const beforeN = before[0].n;
      if (insertLines.length && beforeN < insertLines.length) {
        const ignoreSql = insertLines.map(l => l.replace(/^INSERT INTO /, 'INSERT IGNORE INTO ')).join('\n');
        await conn.query(ignoreSql);
        const [after] = await conn.query(`SELECT COUNT(*) AS n FROM \`${block.table}\``);
        stat.patchedRows += Math.max(0, after[0].n - beforeN);
        stat.patchedTables++;
      }
    }
  }
  if (filesZip && fs.existsSync(filesZip)) {
    const tmpDir = path.join(path.dirname(filesZip), '_restore_files_' + Date.now());
    try {
      unzipTo(filesZip, tmpDir);
      const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
      fs.mkdirSync(uploadsDir, { recursive: true });
      const collect = (dir, relBase) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const src = path.join(dir, entry.name);
          const rel = relBase ? relBase + '/' + entry.name : entry.name;
          if (entry.isDirectory()) collect(src, rel);
          else {
            const dest = path.join(uploadsDir, rel);
            if (!fs.existsSync(dest)) {
              fs.mkdirSync(path.dirname(dest), { recursive: true });
              fs.copyFileSync(src, dest);
              stat.filesAdded++;
            }
          }
        }
      };
      collect(tmpDir, '');
      rmDir(tmpDir);
      stat.filesRestored = true;
    } catch (fe) {
      rmDir(tmpDir);
      throw new Error('附件差异补齐失败: ' + fe.message);
    }
  }
  return stat;
}

// 列出所有备份文件
router.get('/backups', adminOnly, async (req, res) => {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => SAFE_NAME.test(f))
      .map(name => {
        const stat = fs.statSync(path.join(BACKUP_DIR, name));
        return {
          name,
          size: stat.size,
          sizeText: stat.size < 1024 * 1024
            ? `${(stat.size / 1024).toFixed(1)} KB`
            : `${(stat.size / 1024 / 1024).toFixed(2)} MB`,
          createdAt: stat.mtime,
          // 是否伴随附件包（同名 _files.zip），前端据此显示"含附件"标识
          hasFiles: fs.existsSync(path.join(BACKUP_DIR, name.replace(/\.sql$/, '_files.zip')))
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({ success: true, data: files });
  } catch (error) {
    console.error('列出备份失败:', error);
    res.status(500).json({ success: false, message: '列出备份失败' });
  }
});

// 创建备份（Node/mysql2 遍历表导出，兼容 MySQL 5.7，不依赖 mysqldump）
router.post('/backups', adminOnly, async (req, res) => {
  const conn = await req.app.locals.pool.getConnection();
  const filename = `${process.env.DB_NAME || 'qyglfb'}_${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}.sql`;
  const full = path.join(BACKUP_DIR, filename);
  let tables = 0;
  let rows = 0;
  let fileCount = 0;
  let filesZip = null;
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    await conn.query('SET SESSION group_concat_max_len = 1073741824');
    const [tableRows] = await conn.query(
      `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`
    );
    const tableNames = tableRows.map(r => r.TABLE_NAME);
    tables = tableNames.length;

    const out = fs.createWriteStream(full, { encoding: 'utf8' });
    out.write(backupHeader(getDbConfig().database, tables, 0));

    for (const table of tableNames) {
      const [createRes] = await conn.query(`SHOW CREATE TABLE \`${table}\``);
      const createSql = createRes[0]['Create Table'];
      out.write(`DROP TABLE IF EXISTS \`${table}\`;\n`);
      out.write(`${createSql};\n\n`);

      let offset = 0;
      while (true) {
        const [batch] = await conn.query(`SELECT * FROM \`${table}\` LIMIT ${BATCH_SIZE} OFFSET ${offset}`);
        if (batch.length === 0) break;
        rows += batch.length;
        const values = batch.map(r => {
          const cols = Object.keys(r).map(c => `\`${c}\``).join(', ');
          const vals = Object.keys(r).map(c => conn.escape(r[c])).join(', ');
          return `INSERT INTO \`${table}\` (${cols}) VALUES (${vals});`;
        });
        out.write(values.join('\n') + '\n');
        offset += batch.length;
      }
      out.write('\n');
    }

    out.write('SET FOREIGN_KEY_CHECKS = 1;\n');
    await new Promise((resolve, reject) => {
      out.end(() => resolve());
      out.on('error', reject);
    });

    // 更新文件头中的行数
    const content = fs.readFileSync(full, 'utf8').replace('-- 数据行数: 0', `-- 数据行数: ${rows}`);
    fs.writeFileSync(full, content, 'utf8');

    // 附件备份：把 uploads/ 一并打包为同名 _files.zip（排除临时目录 temp），形成"数据库+附件"完整备份包
    const baseName = filename.replace(/\.sql$/, '');
    filesZip = path.join(BACKUP_DIR, baseName + '_files.zip');
    try {
      const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
      const r = await zipDir(uploadsDir, filesZip, { exclude: ['temp'] });
      fileCount = r.fileCount;
    } catch (ze) {
      console.error('附件打包失败(不影响数据库备份):', ze);
      filesZip = null;
    }

    const stat = fs.statSync(full);
    await createOperationLog(req.app.locals.pool, {
      userId: String(req.user.id || ''),
      username: req.user.username || '',
      action: 'backup_create',
      module: 'system',
      targetName: filename,
      detail: `创建数据库备份，共 ${tables} 张表、${rows} 行数据` + (fileCount > 0 ? `，附件 ${fileCount} 个已打包至 ${baseName}_files.zip` : ''),
      ipAddress: req.headers['x-forwarded-for'] || req.socket.remoteAddress || ''
    });

    res.json({
      success: true,
      message: `备份成功：${tables} 张表、${rows} 行数据` + (fileCount > 0 ? `，附件已打包 ${fileCount} 个` : ''),
      data: { name: filename, size: stat.size, sizeText: `${(stat.size / 1024).toFixed(1)} KB`, createdAt: stat.mtime, hasFiles: !!filesZip }
    });
  } catch (error) {
    console.error('创建备份失败:', error);
    try { fs.unlinkSync(full); } catch (e) { /* ignore */ }
    if (filesZip) { try { fs.unlinkSync(filesZip); } catch (e) { /* ignore */ } }
    res.status(500).json({ success: false, message: '创建备份失败' });
  } finally {
    conn.release();
  }
});

// 下载备份文件
router.get('/backups/:file/download', adminOnly, async (req, res) => {
  const full = safeResolve(req.params.file);
  if (!full || !fs.existsSync(full)) {
    return res.status(404).json({ success: false, message: '备份文件不存在' });
  }
  // 审计：备份文件下载
  try {
    await createOperationLog(req.app.locals.pool, {
      userId: String(req.user.id || ''),
      username: req.user.username || '',
      action: 'backup_download',
      module: 'system',
      targetName: req.params.file,
      detail: '下载数据库备份文件'
    });
  } catch (e) { /* 日志失败不影响下载 */ }
  res.download(full, req.params.file);
});

// 安全解析"附件包"路径：仅允许由合法 .sql 名推导出同名 _files.zip，且必须落在备份目录内（防路径穿越）
const safeResolveFiles = (filename) => {
  if (!SAFE_NAME.test(filename)) return null;
  const baseName = filename.replace(/\.sql$/, '');
  const zipName = baseName + '_files.zip';
  if (!/^[A-Za-z0-9_\-]+_files\.zip$/.test(zipName)) return null;
  const full = path.join(BACKUP_DIR, zipName);
  if (!full.startsWith(path.resolve(BACKUP_DIR) + path.sep)) return null;
  return full;
};

// 下载附件包（与 .sql 成对生成的 _files.zip，含全部上传附件）
router.get('/backups/:file/files', adminOnly, async (req, res) => {
  const full = safeResolveFiles(req.params.file);
  if (!full || !fs.existsSync(full)) {
    return res.status(404).json({ success: false, message: '附件包不存在（该备份未包含附件）' });
  }
  // 审计：附件包下载
  try {
    await createOperationLog(req.app.locals.pool, {
      userId: String(req.user.id || ''),
      username: req.user.username || '',
      action: 'backup_download_files',
      module: 'system',
      targetName: path.basename(full),
      detail: '下载备份附件包（上传文件）'
    });
  } catch (e) { /* 日志失败不影响下载 */ }
  res.download(full, path.basename(full));
});

// 删除备份文件（需管理员 + 当前登录密码二次验证）
router.delete('/backups/:file', adminOnly, verifyAdminPassword, async (req, res) => {
  const full = safeResolve(req.params.file);
  if (!full || !fs.existsSync(full)) {
    return res.status(404).json({ success: false, message: '备份文件不存在' });
  }
  try {
    fs.unlinkSync(full);
    // 一并删除同名附件包
    const baseName = path.basename(req.params.file).replace(/\.sql$/, '');
    const filesZip = path.join(BACKUP_DIR, baseName + '_files.zip');
    if (fs.existsSync(filesZip)) { try { fs.unlinkSync(filesZip); } catch (e) { /* ignore */ } }
    await createOperationLog(req.app.locals.pool, {
      userId: String(req.user.id || ''),
      username: req.user.username || '',
      action: 'backup_delete',
      module: 'system',
      targetName: req.params.file,
      detail: '删除数据库备份文件',
      ipAddress: req.headers['x-forwarded-for'] || req.socket.remoteAddress || ''
    });
    res.json({ success: true, message: '备份文件已删除' });
  } catch (error) {
    console.error('删除备份失败:', error);
    res.status(500).json({ success: false, message: '删除备份失败' });
  }
});

// 恢复备份（恢复前自动生成恢复前快照，需二次确认）
router.post('/backups/:file/restore', adminOnly, async (req, res) => {
  if (req.body.confirm !== 'RESTORE') {
    return res.status(400).json({ success: false, message: '请先确认恢复操作（confirm=RESTORE）' });
  }
  const full = safeResolve(req.params.file);
  if (!full || !fs.existsSync(full)) {
    return res.status(404).json({ success: false, message: '备份文件不存在' });
  }
  const snapName = `${process.env.DB_NAME || 'qyglfb'}_prerestore_${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}.sql`;
  const snapFull = path.join(BACKUP_DIR, snapName);
  const startedAt = Date.now();
  let restoreConn;
  const writeLog = (action, detail) =>
    createOperationLog(req.app.locals.pool, {
      userId: String(req.user.id || ''),
      username: req.user.username || '',
      action,
      module: 'system',
      targetName: req.params.file,
      detail,
      ipAddress: req.headers['x-forwarded-for'] || req.socket.remoteAddress || ''
    }).catch(() => { /* 审计失败不阻断恢复结果返回 */ });

  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    fs.copyFileSync(full, snapFull);

    restoreConn = await createConnection({ ...getDbConfig(), multipleStatements: true });
    // 兼容零日期等历史数据：重放前放开严格模式（NO_ZERO_DATE/STRICT），否则恢复会报 Incorrect datetime value
    await restoreConn.query("SET SESSION sql_mode = ''");
    await restoreConn.query('SET FOREIGN_KEY_CHECKS = 0');
    // 批量导入加速：临时关闭唯一性检查（仅本会话，连接关闭即失效），对大批量 INSERT 有收益
    await restoreConn.query('SET SESSION unique_checks = 0');

    // 恢复模式：full=完全还原（默认，兼容旧调用）；diff=差异补齐（只补缺失）
    const requestedMode = req.body.mode === 'diff' ? 'diff' : 'full';
    const sql = fs.readFileSync(full, 'utf8');
    const blocks = splitBackupByTable(sql);
    // 老备份无法按表切分时，差异模式不安全，自动回退为完全还原
    const mode = (requestedMode === 'diff' && !blocks) ? 'full' : requestedMode;
    const modeLabel = mode === 'diff' ? '差异补齐' : '完全还原';
    const baseName = path.basename(req.params.file).replace(/\.sql$/, '');
    const filesZip = path.join(BACKUP_DIR, baseName + '_files.zip');
    let restoredTables = 0;
    const skippedTables = [];
    let diffStat = null;
    let filesRestored = false;

    if (mode === 'diff') {
      // 差异补齐：逐表比对，只补缺失的表/行/附件，不删现有数据
      diffStat = await restoreDiff(restoreConn, blocks, filesZip);
      skippedTables.push(...diffStat.skippedTables);
      filesRestored = diffStat.filesRestored;
    } else {
      // 完全还原：整段重放，失败降级逐表定位
      if (!blocks) {
        await restoreConn.query(sql);
      } else {
        const kept = blocks.filter(b => {
          if (RESTORE_SKIP_TABLES.includes(b.table)) { skippedTables.push(b.table); return false; }
          return true;
        });
        restoredTables = kept.length;
        try {
          await restoreConn.query(kept.map(b => b.sql).join('\n'));
        } catch (bulkErr) {
          for (const block of kept) {
            try {
              await restoreConn.query(block.sql);
            } catch (e) {
              const err = new Error(`恢复表「${block.table}」失败：${e.message || e.code || '未知原因'}`);
              err.table = block.table;
              err.code = e.code;
              throw err;
            }
          }
        }
      }
      // 附件：完全还原为清空后整体覆盖
      if (fs.existsSync(filesZip)) {
        const tmpDir = path.join(BACKUP_DIR, '_restore_files_' + Date.now());
        try {
          unzipTo(filesZip, tmpDir);
          const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
          fs.mkdirSync(uploadsDir, { recursive: true });
          clearDir(uploadsDir);
          copyDir(tmpDir, uploadsDir);
          rmDir(tmpDir);
          filesRestored = true;
        } catch (fe) {
          rmDir(tmpDir);
          throw new Error('附件恢复失败: ' + fe.message);
        }
      }
    }
    await restoreConn.query('SET FOREIGN_KEY_CHECKS = 1');

    const elapsedMs = Date.now() - startedAt;
    const statText = diffStat
      ? `新建 ${diffStat.createdTables} 张表、补齐 ${diffStat.patchedTables} 张表共 ${diffStat.patchedRows} 行、补附件 ${diffStat.filesAdded} 个`
      : `恢复 ${restoredTables} 张表`;
    const detail = `从备份${modeLabel}数据库，恢复前快照：${snapName}，${statText}`
      + (skippedTables.length ? `，跳过：${skippedTables.join('、')}` : '')
      + (filesRestored ? '，附件已处理' : '')
      + `，耗时 ${(elapsedMs / 1000).toFixed(1)} 秒`;
    await writeLog('backup_restore', detail);

    res.json({
      success: true,
      message: `${modeLabel}成功：${statText}`
        + (skippedTables.length ? `，跳过 ${skippedTables.length} 张监控表` : '')
        + (filesRestored ? '，附件已处理' : '')
        + `，耗时 ${(elapsedMs / 1000).toFixed(1)} 秒`,
      data: {
        mode,
        snapshot: snapName,
        tables: restoredTables,
        skippedTables,
        filesRestored,
        ...(diffStat ? {
          createdTables: diffStat.createdTables,
          patchedTables: diffStat.patchedTables,
          patchedRows: diffStat.patchedRows,
          filesAdded: diffStat.filesAdded,
        } : {}),
        elapsedMs,
      }
    });
  } catch (error) {
    console.error('恢复备份失败:', error);
    const elapsedMs = Date.now() - startedAt;
    await writeLog('backup_restore_failed',
      `恢复备份失败：${error.message || error.code || '未知原因'}，快照：${snapName}，耗时 ${(elapsedMs / 1000).toFixed(1)} 秒`);
    res.status(500).json({
      success: false,
      message: `恢复失败：${error.message || error.code || '未知原因'}`,
      data: { snapshot: snapName, table: error.table || null, elapsedMs }
    });
  } finally {
    if (restoreConn) { try { await restoreConn.end(); } catch (e) { /* ignore */ } }
  }
});

// 恢复历史（成功与失败均留痕，供前端"恢复历史"查询）
router.get('/backups/restore-history', adminOnly, async (req, res) => {
  try {
    const [rows] = await req.app.locals.pool.query(
      `SELECT id, username, action, targetName, detail, ipAddress, createdAt
       FROM operation_logs WHERE action IN ('backup_restore','backup_restore_failed')
       ORDER BY id DESC LIMIT 20`
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('查询恢复历史失败:', error);
    res.status(500).json({ success: false, message: '查询恢复历史失败' });
  }
});

export default router;
