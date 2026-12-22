import crypto from 'crypto';

const HASH_GENESIS = 'GENESIS';

/** 统一时间戳字符串（YYYY-MM-DD HH:mm:ss），与 MySQL DATETIME 一致，保证哈希可复算 */
const nowStr = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

const norm = (v) => (v === null || v === undefined ? '' : String(v));

/**
 * 计算单条操作日志的防篡改哈希（SHA-256 链式）
 * row_hash = SHA256(prev_hash + 分隔符 + 关键业务字段)
 * 字段顺序固定，与 verifyOperationLogChain 保持一致；任一字段被改都会导致校验失败。
 */
export function computeLogHash(prevHash, row) {
  const parts = [
    norm(prevHash || HASH_GENESIS),
    norm(row.userId),
    norm(row.username),
    norm(row.action),
    norm(row.module),
    norm(row.categoryId),
    norm(row.targetId),
    norm(row.targetName),
    norm(row.detail),
    norm(row.beforeValue),
    norm(row.afterValue),
    norm(row.ipAddress),
    norm(row.createdAt),
  ];
  return crypto.createHash('sha256').update(parts.join('\u001f')).digest('hex');
}

/**
 * 校验 operation_logs 哈希链完整性
 * 返回 { total, legacy, checked, valid, brokenAt, brokenCount }
 * 说明：迁移前历史记录 row_hash 为 NULL（legacy），从第一条有哈希的记录起按链校验。
 */
export async function verifyOperationLogChain(pool) {
  let rows;
  try {
    [rows] = await pool.query(
      `SELECT id, userId, username, action, module, categoryId, targetId, targetName, detail,
              beforeValue, afterValue, ipAddress, createdAt, prev_hash, row_hash
       FROM operation_logs ORDER BY id ASC`
    );
  } catch (e) {
    if (e.code !== 'ER_BAD_FIELD_ERROR' && e.errno !== 1054) throw e;
    [rows] = await pool.query(
      `SELECT id, userId, username, action, module, NULL AS categoryId, targetId, targetName, detail,
              beforeValue, afterValue, ipAddress, createdAt, prev_hash, row_hash
       FROM operation_logs ORDER BY id ASC`
    );
  }
  let legacy = 0;
  let checked = 0;
  let brokenCount = 0;
  let brokenAt = null;
  let expectedPrev = HASH_GENESIS;
  let started = false;
  for (const r of rows) {
    if (!r.row_hash) {
      if (started) {
        // 链中途出现无哈希记录 = 疑似被删行后补插或篡改
        brokenCount++;
        if (!brokenAt) brokenAt = r.id;
      } else {
        legacy++;
      }
      continue;
    }
    if (!started) {
      started = true;
      // 链头 prev_hash 允许为 GENESIS 或 NULL（首条新日志）
      expectedPrev = HASH_GENESIS;
    }
    checked++;
    const hashOk = r.row_hash === computeLogHash(r.prev_hash, r);
    const prevOk = r.prev_hash === expectedPrev;
    if (!hashOk || !prevOk) {
      brokenCount++;
      if (!brokenAt) brokenAt = r.id;
    }
    expectedPrev = r.row_hash;
  }
  return { total: rows.length, legacy, checked, valid: brokenCount === 0, brokenAt, brokenCount };
}

export async function createNotification(pool, { userId, title, content, type = 'system', relatedId = null, relatedType = null }) {
  try {
    await pool.execute(
      'INSERT INTO notifications (userId, title, content, type, relatedId, relatedType, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, NOW())',
      [userId, title, content || '', type, relatedId, relatedType]
    );
  } catch (error) {
    console.error('创建通知失败:', error.message);
  }
}

// 进程内串行化写入，避免同进程并发插入导致 prev_hash 取到同一条；
// 跨进程由 SELECT ... FOR UPDATE 行锁兜底。
let logWriteQueue = Promise.resolve();
const enqueueLogWrite = (fn) => {
  const run = logWriteQueue.then(fn, fn);
  logWriteQueue = run.catch(() => {});
  return run;
};

export async function createOperationLog(pool, args) {
  return enqueueLogWrite(() => writeOperationLog(pool, args));
}

async function writeOperationLog(pool, { userId, username, action, module, categoryId = null, targetId = null, targetName = null, detail = null, ipAddress = null, beforeValue = null, afterValue = null }) {
  try {
    // 变更前后值仅记录关键字段，避免超长；转成 JSON 字符串存储
    const serialize = (v) => {
      if (v === null || v === undefined) return null;
      try { return typeof v === 'string' ? v : JSON.stringify(v); } catch (e) { return String(v); }
    };
    const payload = {
      userId: userId || '',
      username: username || '',
      action,
      module,
      categoryId: categoryId !== null && categoryId !== undefined ? categoryId : null,
      targetId,
      targetName,
      detail,
      beforeValue: serialize(beforeValue),
      afterValue: serialize(afterValue),
      ipAddress: ipAddress || '',
      createdAt: nowStr(),
    };

    // 优先走哈希链写入（事务串行化取上一条 row_hash，保证链式防篡改）
    // 老库未执行 v1.2.133 迁移时列不存在，捕获后退回不带哈希列的写入
    try {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [prevRows] = await conn.query('SELECT row_hash FROM operation_logs ORDER BY id DESC LIMIT 1 FOR UPDATE');
        const prevHash = prevRows?.[0]?.row_hash || HASH_GENESIS;
        const rowHash = computeLogHash(prevHash, payload);
        const hasCat = payload.categoryId !== null;
        const cols = hasCat
          ? 'userId, username, action, module, categoryId, targetId, targetName, detail, beforeValue, afterValue, ipAddress, prev_hash, row_hash, createdAt'
          : 'userId, username, action, module, targetId, targetName, detail, beforeValue, afterValue, ipAddress, prev_hash, row_hash, createdAt';
        const vals = hasCat
          ? [payload.userId, payload.username, payload.action, payload.module, payload.categoryId, payload.targetId, payload.targetName, payload.detail, payload.beforeValue, payload.afterValue, payload.ipAddress, prevHash, rowHash, payload.createdAt]
          : [payload.userId, payload.username, payload.action, payload.module, payload.targetId, payload.targetName, payload.detail, payload.beforeValue, payload.afterValue, payload.ipAddress, prevHash, rowHash, payload.createdAt];
        await conn.execute(`INSERT INTO operation_logs (${cols}) VALUES (${cols.split(',').map(() => '?').join(',')})`, vals);
        await conn.commit();
        return;
      } catch (inner) {
        try { await conn.rollback(); } catch {}
        throw inner;
      } finally {
        conn.release();
      }
    } catch (chainErr) {
      // 列不存在（旧库未迁移）时降级为普通写入，不阻断业务；其余错误也记录但不抛
      if (chainErr.code !== 'ER_BAD_FIELD_ERROR' && chainErr.errno !== 1054) {
        console.error('操作日志哈希链写入失败，降级普通写入:', chainErr.message);
      }
    }

    // 降级路径：不带 prev_hash / row_hash（兼容未迁移的旧库）
    const cols = 'userId, username, action, module, targetId, targetName, detail, beforeValue, afterValue, ipAddress, createdAt';
    const vals = [payload.userId, payload.username, payload.action, payload.module, payload.targetId, payload.targetName, payload.detail, payload.beforeValue, payload.afterValue, payload.ipAddress, payload.createdAt];
    if (payload.categoryId !== null) {
      const [[hasCol]] = await pool.query(
        "SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'operation_logs' AND column_name = 'categoryId'"
      );
      if (hasCol?.n) {
        await pool.execute(
          `INSERT INTO operation_logs (userId, username, action, module, categoryId, targetId, targetName, detail, beforeValue, afterValue, ipAddress, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [vals[0], vals[1], vals[2], vals[3], payload.categoryId, ...vals.slice(4)]
        );
        return;
      }
    }
    await pool.execute(
      `INSERT INTO operation_logs (${cols}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      vals
    );
  } catch (error) {
    console.error('创建操作日志失败:', error.message);
  }
}

/**
 * 获取真实操作人：优先取登录态（token），退回请求体/查询参数中的指定字段
 * 修复"操作人显示为系统"问题——很多接口直接取 req.body.operator 导致前端不传就显示"系统"
 * @param {object} req express 请求对象
 * @returns {string} 操作人姓名
 */
export function getOperator(req) {
  const fromUser = req.user?.name || req.user?.username;
  if (fromUser) return fromUser;
  // 退回请求体/查询参数中的常见操作人字段
  const fallback = req.body?.operator || req.query?.operator || req.body?.username || req.body?.applicant || req.query?.username;
  return fallback || '系统';
}

/**
 * 更新前获取记录旧值快照（供数据变更审计用）
 * @param {object} pool 连接池
 * @param {string} table 表名
 * @param {string|number} id 主键
 * @param {object} [fields] 要提取的字段白名单，如 {title:1, content:1}；不传则取全部字段
 * @returns {object|null} 旧值快照
 */
export async function getRecordBefore(pool, table, id, fields) {
  try {
    if (!pool || !table || id === undefined || id === null) return null;
    const [rows] = await pool.execute(`SELECT * FROM \`${table}\` WHERE id = ?`, [id]);
    if (rows.length === 0) return null;
    const row = rows[0];
    if (!fields) return { ...row };
    const out = {};
    Object.keys(fields).forEach(k => { if (k in row) out[k] = row[k]; });
    return out;
  } catch (e) {
    console.error('获取变更前记录失败:', e.message);
    return null;
  }
}

/**
 * 通用"数据变更审计"：写入 before/after 对比日志
 * 用法：更新前用 getRecordBefore 取旧值，更新后用本函数写入日志。
 * @param {object} pool 连接池
 * @param {object} opts
 * @param {string} opts.module 模块名
 * @param {string} opts.username 操作者
 * @param {string|number} opts.targetId 对象ID
 * @param {string} opts.targetName 对象名称
 * @param {object} opts.beforeValue 变更前的值（getRecordBefore 的返回值）
 * @param {object} opts.afterValue 变更后的值
 * @param {string} opts.action 动作，默认 update
 * @param {string} opts.ipAddress 来源IP
 */
export async function logDataChange(pool, { module, action = 'update', username, targetId, targetName, beforeValue, afterValue, ipAddress }) {
  try {
    await createOperationLog(pool, {
      userId: null,
      username: username || '系统',
      action,
      module,
      targetId,
      targetName: targetName || '',
      detail: `数据变更: ${targetName || module} (ID: ${targetId})`,
      ipAddress: ipAddress || '',
      beforeValue,
      afterValue: afterValue || null
    });
  } catch (error) {
    console.error('记录数据变更日志失败:', error.message);
  }
}

/**
 * 清理过期的操作日志，防止数据无限膨胀
 * @param {number} days 保留天数，默认 190 天（等保三级不少于 6 个月）
 */
export async function cleanupOldLogs(pool, days = 190) {
  try {
    const [r] = await pool.execute('DELETE FROM operation_logs WHERE createdAt < DATE_SUB(NOW(), INTERVAL ? DAY)', [days]);
    console.log(`[audit] 清理 ${days} 天前的操作日志，共删除 ${r.affectedRows} 条`);
  } catch (error) {
    console.error('清理操作日志失败:', error.message);
  }
}
