/**
 * 重新提交（撤回/退回后修改再提交）通用实现
 *
 * 设计要点：
 * - 仅申请人本人可操作，且仅「已撤回 / 已退回 / 草稿」状态允许重新提交
 * - 状态回到待审批（中文表用「待审批」，英文表用 pending），并清空退回理由
 * - 可更新字段通过 INFORMATION_SCHEMA 白名单校验，避免 SQL 注入；
 *   表名与申请人字段由调用方传入（均为代码内常量），不接受外部输入
 */

// 不允许通过重新提交覆盖的字段（流程字段 / 主键 / 审计字段）
const DENY_FIELDS = new Set([
  'id', 'is_deleted', 'status', 'return_reason',
  'created_at', 'createdAt', 'updated_at', 'updatedAt',
  'approval_history', 'current_step', 'current_approvers',
  'result', 'comment'
]);

// 允许重新提交的原始状态
const RESUBMITTABLE_STATUS = ['已撤回', '已退回', '草稿', 'withdrawn', 'draft', 'returned'];

import { normalizeApproverName } from './approverName.js';

export async function resubmitApplication(pool, { table, id, operator, applicantCol, data, newStatus }) {
  const [[rec]] = await pool.query(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  if (!rec) return { code: 404, message: '申请不存在' };

  const applicantName = rec[applicantCol];
  if (applicantName !== operator) {
    return { code: 403, message: '仅申请人本人可重新提交' };
  }
  if (!RESUBMITTABLE_STATUS.includes(rec.status)) {
    return { code: 400, message: '当前状态不可重新提交' };
  }

  const [columns] = await pool.query(
    'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table]
  );
  const allowed = new Set(columns.map((c) => c.COLUMN_NAME));

  const camelToSnake = (k) => k.replace(/([A-Z])/g, '_$1').toLowerCase();
  const sets = [];
  const values = [];
  for (const [rawKey, value] of Object.entries(data || {})) {
    if (value === undefined) continue;
    // 前端表单多用驼峰（accompanyPersons/costBreakdown/estimatedCost），数据库列为下划线；
    // 优先原名命中，未命中再转下划线匹配，保证同行人员等字段能随重提一并保存
    const key = allowed.has(rawKey) ? rawKey : (camelToSnake(rawKey));
    if (!allowed.has(key) || DENY_FIELDS.has(key) || DENY_FIELDS.has(rawKey)) continue;
    sets.push(`${key} = ?`);
    // 审批人若为员工数字 id，转成姓名落库，避免列表/详情显示数字
    if (key === 'approver') {
      values.push(await normalizeApproverName(pool, value));
    } else {
      values.push(value !== null && typeof value === 'object' ? JSON.stringify(value) : value);
    }
  }

  // 重新提交：仅对存在 result 列的表（请假/报销/招待/会议）追加「申请人:重新提交」，
  // 出差/协同表没有 result 列（用 approval_history），避免 Unknown column 'result' 导致 500；
  // 两类表的完整动作链均由 appendApprovalLog 记录，证据链不丢
  const prevRes = rec.result ? `${rec.result};` : '';
  sets.push('status = ?', 'return_reason = NULL');
  values.push(newStatus);
  if (allowed.has('result')) {
    sets.push('result = ?');
    values.push(`${prevRes}${operator}:重新提交`);
  }
  values.push(id);

  await pool.execute(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`, values);
  return { code: 200, message: '重新提交成功' };
}
