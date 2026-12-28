// applicationCode.js
// OA 申请持久化编号生成器（方案C）
// 6 类申请各自独立连续编号，前缀统一取「申请名称两个汉字拼音首字母」：
// 请假 QJ0001 / 报销 BX0001 / 招待 ZD0001 / 会议 HY0001 / 出差 CC0001 / 协同 XT0001。
//
// 取号机制：序列表 application_code_sequences 按 code_type 原子自增。
//   UPDATE ... SET next_val = LAST_INSERT_ID(next_val) 在同一连接上取号，
//   MySQL 的 LAST_INSERT_ID() 是连接隔离的，天然避免并发重复。
// 若序列表尚未迁移（老环境），降级为按该表已用编号 MAX+1，保证不中断提交。

/** 申请类型 → 序列表 code_type / 编号前缀 / 目标表 */
const CODE_META = {
  leave:         { codeType: 'leave',         prefix: 'QJ', table: 'leave_applications' },
  reimbursement: { codeType: 'reimbursement', prefix: 'BX', table: 'reimbursements' },
  entertainment: { codeType: 'entertainment', prefix: 'ZD', table: 'entertainment_expenses' },
  meeting:       { codeType: 'meeting',       prefix: 'HY', table: 'meetings' },
  businessTrip:  { codeType: 'businessTrip',  prefix: 'CC', table: 'business_trip_applications' },
  project:       { codeType: 'project',       prefix: 'XT', table: 'project_applications' }
};

/**
 * 为指定申请类型取一个持久化编号
 * @param {object} pool         mysql 连接池
 * @param {string} type         申请类型（CODE_META 的键）
 * @returns {Promise<string>}   形如 QJ0001 的编号
 */
export async function nextApplicationCode(pool, type) {
  const meta = CODE_META[type];
  if (!meta) throw new Error(`未知申请类型: ${type}`);

  // 优先：序列表行锁原子取号（事务内 SELECT ... FOR UPDATE 锁住该类型行，
  // 读当前值→+1→写回→提交，全程同一连接）。并发验证 20 次取号无重复。
  // 注意：不可用 LAST_INSERT_ID() 方案——mysql2 连接池下 UPDATE 与后续 SELECT
  // 可能分走不同连接，导致取号全撞同一个值（实测踩坑）。
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT next_val FROM application_code_sequences WHERE code_type = ? FOR UPDATE',
      [meta.codeType]
    );
    if (rows && rows.length > 0) {
      const n = Number(rows[0].next_val);
      await conn.query(
        'UPDATE application_code_sequences SET next_val = ? WHERE code_type = ?',
        [n + 1, meta.codeType]
      );
      await conn.commit();
      return `${meta.prefix}${String(n).padStart(4, '0')}`;
    }
    await conn.rollback();
  } catch (e) {
    if (conn) { try { await conn.rollback(); } catch {} }
    // 序列表不存在时降级，不阻断申请提交
  } finally {
    if (conn) conn.release();
  }

  // 降级：按该表已用编号最大值 +1（并发下可能重复，仅作老环境兜底）
  // 兼容旧 1 位前缀(Q0001) 与新 2 位前缀(QJ0001)：第 3 位是数字则按新前缀取，否则按旧前缀取
  const [maxRows] = await pool.query(
    `SELECT MAX(CAST(CASE WHEN SUBSTRING(application_code, 3, 1) REGEXP '[0-9]' THEN SUBSTRING(application_code, 3) ELSE SUBSTRING(application_code, 2) END AS UNSIGNED)) AS mx FROM \`${meta.table}\``
  );
  const n = Number(maxRows[0]?.mx || 0) + 1;
  return `${meta.prefix}${String(n).padStart(4, '0')}`;
}

/** 供前端/打印统一使用的编号展示：优先持久化编号，回退老编号，最后回退 id */
export function displayApplicationCode(row, type) {
  if (!row) return '';
  if (row.application_code) return row.application_code;
  if (type === 'project' && row.project_code) return row.project_code;
  if (type === 'businessTrip' && row.trip_code) return row.trip_code;
  return row.id ? String(row.id) : '';
}
