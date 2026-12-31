/**
 * 审批人姓名规范化
 *
 * 历史数据或异常前端可能把 approver 存成员工数字 id（如 '6'），
 * 导致列表/详情直接显示数字。此处在落库与回显前统一把纯数字 id
 * 按 employees.id 转成姓名，非数字原样返回。
 */
export async function normalizeApproverName(pool, value) {
  if (value === undefined || value === null) return value
  const s = String(value).trim()
  if (!/^\d+$/.test(s)) return value
  try {
    const [rows] = await pool.execute('SELECT name FROM employees WHERE id = ?', [Number(s)])
    if (rows && rows.length > 0 && rows[0].name) return rows[0].name
  } catch (e) {
    // 查询异常时原样返回，不阻断主流程
  }
  return value
}

/**
 * 姓名规范化比较：用于申请人本人身份校验，兼容 emp_姓名_id 前缀与纯数字员工 id
 * 返回规范化后的姓名，供两侧统一比较
 */
export async function normalizePersonName(pool, value) {
  if (value === undefined || value === null) return ''
  let s = String(value).trim()
  const emp = s.match(/^emp_(.+?)_\d+$/)
  if (emp) s = emp[1].trim()
  if (/^\d+$/.test(s)) {
    try {
      const [rows] = await pool.execute('SELECT name FROM employees WHERE id = ?', [Number(s)])
      if (rows && rows.length > 0 && rows[0].name) return String(rows[0].name).trim()
    } catch (e) { /* 查询异常时退回原值 */ }
  }
  return s
}
