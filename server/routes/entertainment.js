import express from 'express';
const router = express.Router();

import { createNotification, createOperationLog, getOperator, getRecordBefore } from '../utils/audit.js';
import { resubmitApplication } from '../utils/resubmitHelper.js';
import { appendReturnHistory } from '../utils/returnHistory.js';
import { appendApprovalLog } from '../utils/approvalLog.js';
import { nextApplicationCode } from '../utils/applicationCode.js';
import { check, firstError } from '../utils/validate.js';
import { isBuiltinAdmin } from '../middleware/auth.js';
import { normalizeApproverName, normalizePersonName } from '../utils/approverName.js';

// ---- 招待费数据访问控制：申请人本人 + 财务/总经理 可见（统一走角色能力表） ----
import { hasCapability } from '../utils/roleCapabilities.js';
const FINANCE_ROLES = ['财务总监', '财务经理', '总经理', '系统管理员'];

// 获取当前登录用户真实姓名（处理 emp_姓名_id 前缀）
const getRealName = (req) => {
  let username = req.user?.username || req.user?.name || '';
  if (username && /^emp_/.test(username)) {
    const parts = String(username).split('_');
    if (parts.length >= 2) username = parts[1];
  }
  return username || '';
};

// 判断是否财务/管理角色（从数据库读取最新角色）
const isFinanceManager = async (req) => {
  try {
    const { pool } = req.app.locals;
    const name = getRealName(req);
    if (!name) return false;
    if (isBuiltinAdmin(name)) return true;
    const [emp] = await pool.execute(
      'SELECT e.position, r.name AS roleName FROM employees e LEFT JOIN roles r ON e.roleId = r.id WHERE e.name = ?',
      [name]
    );
    if (emp.length === 0) return false;
    const roleName = emp[0].roleName || '';
    const position = String(emp[0].position || '');
    if (hasCapability('manageFinance', roleName, name, position)) return true;
    return false;
  } catch (e) {
    return false;
  }
};

router.get('/entertainment-expenses', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    const isManager = await isFinanceManager(req);
    if (isManager) {
      const [records] = await pool.execute('SELECT * FROM entertainment_expenses WHERE is_deleted = 0 OR is_deleted IS NULL ORDER BY createdAt DESC');
      return res.json({ success: true, data: records });
    }
    const name = getRealName(req);
    // 兼容历史脏数据：approver 存成员工数字 id 时也视为指派给自己审批
    const [empRows] = await pool.execute('SELECT id FROM employees WHERE name = ?', [name]);
    const empId = empRows?.[0]?.id != null ? String(empRows[0].id) : '';
    // 非财务/管理角色：申请人本人 + 指派给自己审批的单据均可查看（待我审批能在审批中心看到并审批）
    const [records] = await pool.execute('SELECT * FROM entertainment_expenses WHERE (applicant = ? OR approver = ? OR approver = ?) AND (is_deleted = 0 OR is_deleted IS NULL) ORDER BY createdAt DESC', [name, name, empId]);
    res.json({ success: true, data: records });
  } catch (error) {
    console.error('获取业务招待费记录失败:', error);
    res.status(500).json({ success: false, message: '获取业务招待费记录失败' });
  }
});

// 撤回招待费申请：申请人本人（审批中）可撤回
router.post('/entertainment-expenses/:id/withdraw', async (req, res) => {
  try {
    const { id } = req.params;
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    if (!operator) return res.status(401).json({ success: false, message: '未登录' });
    const [[rec]] = await pool.query('SELECT * FROM entertainment_expenses WHERE id = ?', [id]);
    if (!rec) return res.status(404).json({ success: false, message: '招待费记录不存在' });
    const applicantName = await normalizePersonName(pool, rec.applicant);
    if (applicantName !== operator) return res.status(403).json({ success: false, message: '仅申请人本人可撤回' });
    if (!['待审批', '审批中', 'pending', '待审核'].includes(rec.status)) {
      return res.status(400).json({ success: false, message: '当前状态不可撤回' });
    }
    const [[wdRec]] = await pool.query('SELECT result FROM entertainment_expenses WHERE id = ?', [id]);
    const prevWd = wdRec?.result ? `${wdRec.result};` : '';
    await pool.execute('UPDATE entertainment_expenses SET status = ?, result = ? WHERE id = ?', ['已撤回', `${prevWd}${operator}:已撤回`, id]);
    // withdrawNotify: 撤回后通知审批人，并给申请人一条消息中心回执
    try {
      const notifyTargets = new Set([rec.approver, operator].filter(Boolean));
      for (const uid of notifyTargets) {
        await createNotification(pool, {
          userId: uid,
          title: '申请已撤回',
          content: uid === operator
            ? `您已撤回自己的招待费申请（编号 ${rec.application_code || id}）`
            : `${operator} 撤回了一份招待费申请（编号 ${rec.application_code || id}），该申请已从您的待办中移除`,
          type: 'approval',
          relatedId: parseInt(id),
          relatedType: 'entertainment'
        });
      }
    } catch (e) { /* 通知失败不影响撤回主流程 */ }
    await createOperationLog(pool, { username: operator, action: 'withdraw', module: 'entertainment', targetName: `${rec.expenseType || ''}招待`, detail: '申请人撤回', beforeValue: rec, afterValue: { 状态: '已撤回' } });
    await appendApprovalLog(pool, { applicationType: 'entertainment', applicationId: id, actor: operator, actorRole: '申请人', action: 'withdraw', fromStatus: rec.status, toStatus: '已撤回' });
    res.json({ success: true, message: '撤回成功' });
  } catch (error) {
    console.error('撤回招待费失败:', error);
    res.status(500).json({ success: false, message: '撤回失败' });
  }
});

// 退回招待费申请：当前审批人退回，记录理由
router.post('/entertainment-expenses/:id/return', async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    if (!operator) return res.status(401).json({ success: false, message: '未登录' });
    if (!reason || !String(reason).trim()) return res.status(400).json({ success: false, message: '退回理由不能为空' });
    const isManager = await isFinanceManager(req);
    const [[rec]] = await pool.query('SELECT * FROM entertainment_expenses WHERE id = ?', [id]);
    if (!rec) return res.status(404).json({ success: false, message: '招待费记录不存在' });
    if (!isManager && rec.approver !== operator) return res.status(403).json({ success: false, message: '仅当前审批人可退回' });
    if (!['待审批', '审批中', 'pending', '待审核'].includes(rec.status)) {
      return res.status(400).json({ success: false, message: '当前状态不可退回' });
    }
    const [[retRec]] = await pool.query('SELECT result FROM entertainment_expenses WHERE id = ?', [id]);
    const prevRet = retRec?.result ? `${retRec.result};` : '';
    await pool.execute('UPDATE entertainment_expenses SET status = ?, result = ?, return_reason = ? WHERE id = ?', ['已退回', `${prevRet}${operator}:退回`, reason, id]);
    await appendReturnHistory(pool, 'entertainment_expenses', id, operator, reason);
    await createNotification(pool, { userId: rec.applicant, title: '招待费申请被退回', content: `您的${rec.expenseType || ''}招待费被${operator}退回，原因：${reason}`, type: 'approval' });
    await createOperationLog(pool, { username: operator, action: 'return', module: 'entertainment', targetName: `${rec.expenseType || ''}招待`, detail: reason, beforeValue: rec, afterValue: { 状态: '已退回' } });
    await appendApprovalLog(pool, { applicationType: 'entertainment', applicationId: id, actor: operator, actorRole: '审批人', action: 'return', fromStatus: rec.status, toStatus: '已退回', comment: reason });
    res.json({ success: true, message: '已退回' });
  } catch (error) {
    console.error('退回招待费失败:', error);
    res.status(500).json({ success: false, message: '退回失败' });
  }
});

// 软删除招待费申请：仅已撤回/草稿状态可删
router.post('/entertainment-expenses/:id/soft-delete', async (req, res) => {
  try {
    const { id } = req.params;
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    if (!operator) return res.status(401).json({ success: false, message: '未登录' });
    const [[rec]] = await pool.query('SELECT * FROM entertainment_expenses WHERE id = ?', [id]);
    if (!rec) return res.status(404).json({ success: false, message: '招待费记录不存在' });
    const isManager = await isFinanceManager(req);
    if (!isManager && rec.applicant !== operator) return res.status(403).json({ success: false, message: '无权限删除他人的申请' });
    if (!isManager && !['已撤回', '草稿', 'withdrawn', 'draft'].includes(rec.status)) {
      return res.status(400).json({ success: false, message: '仅「已撤回/草稿」状态可删除' });
    }
    await pool.execute('UPDATE entertainment_expenses SET is_deleted = 1 WHERE id = ?', [id]);
    await createOperationLog(pool, { username: operator, action: 'soft_delete', module: 'entertainment', targetName: `${rec.expenseType || ''}招待`, detail: '软删除（逻辑删除）', beforeValue: rec, afterValue: { is_deleted: 1 } });
    res.json({ success: true, message: '删除成功' });
  } catch (error) {
    console.error('删除招待费失败:', error);
    res.status(500).json({ success: false, message: '删除失败' });
  }
});

router.get('/entertainment-expenses/:id', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    const [records] = await pool.execute('SELECT * FROM entertainment_expenses WHERE id = ?', [req.params.id]);
    if (records.length === 0) {
      return res.status(404).json({ success: false, message: '业务招待费记录不存在' });
    }
    const isManager = await isFinanceManager(req);
    const name = getRealName(req);
    const approverName = records[0].approver ? await normalizeApproverName(pool, records[0].approver) : '';
    const isApplicant = records[0].applicant === name;
    const isApprover = approverName === name;
    if (!isManager && !isApplicant && !isApprover) {
      return res.status(403).json({ success: false, message: '无权限查看该招待费记录' });
    }
    res.json({ success: true, data: records[0] });
  } catch (error) {
    console.error('获取业务招待费记录详情失败:', error);
    res.status(500).json({ success: false, message: '获取业务招待费记录详情失败' });
  }
});

router.post('/entertainment-expenses', async (req, res) => {
  const { guestName, guestUnit, location, guestCount, expenseType, expenseAmount, expenseDate, purpose, approver, attachments, isSupplementary, supplementaryReason } = req.body;
  const applicant = getRealName(req);
  if (!applicant) {
    return res.status(401).json({ success: false, message: '未登录' });
  }
if (!expenseType) {
return res.status(400).json({ success: false, message: '招待类型不能为空' });
}
const vErr = firstError(
check.cnText(guestName, '招待对象', { required: false, min: 2, max: 100 }),
check.cnText(guestUnit, '招待单位', { required: false, min: 2, max: 100 }),
check.cnText(location, '招待地点', { required: false, min: 2, max: 100 }),
check.cnText(purpose, '招待事由', { required: false, min: 2, max: 500 }),
check.amount(expenseAmount, '招待费用', { required: false, min: 0 }),
check.cnText(supplementaryReason, '补录说明', { required: false, min: 2, max: 500 })
);
if (vErr) return res.status(400).json({ success: false, message: vErr });
  // 事后补录：开启时补录说明必填，保证审计可追溯
  const supp = isSupplementary === true || isSupplementary === 1 || isSupplementary === '1';
  if (supp && !supplementaryReason) {
    return res.status(400).json({ success: false, message: '补录时必须填写补录说明' });
  }
  try {
    const { pool } = req.app.locals;
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    // 金额处理：null/空/非数字一律为0，避免数据库超出范围
    const safeAmount = expenseAmount === null || expenseAmount === undefined || expenseAmount === '' || isNaN(Number(expenseAmount))
      ? 0 : Number(expenseAmount);
    const applicationCode = await nextApplicationCode(pool, 'entertainment');
    const [ins] = await pool.execute(
      'INSERT INTO entertainment_expenses (application_code, applicant, guestName, guestUnit, location, guestCount, expenseType, expenseAmount, expenseDate, purpose, approver, attachments, is_supplementary, supplementary_reason, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [applicationCode, applicant, guestName, guestUnit || '', location || '', guestCount || 1, expenseType, safeAmount, expenseDate, purpose, approver, attachments || null, supp ? 1 : 0, supplementaryReason || null, '审批中', now]
    );
    await createNotification(pool, { userId: approver, title: '业务招待费审批提醒', content: `${applicant} 提交了${safeAmount}元的${expenseType}招待申请，请审批`, type: 'approval' });
    await createOperationLog(pool, { username: applicant, action: 'submit', module: 'entertainment', targetName: `${expenseType}招待(${safeAmount}元)`, detail: `提交给${approver}审批`, afterValue: { 申请人: applicant, 招待对象: guestName, 招待单位: guestUnit, 招待类型: expenseType, 金额: safeAmount, 招待日期: expenseDate, 审批人: approver, 状态: '审批中' } });
    await appendApprovalLog(pool, { applicationType: 'entertainment', applicationId: ins.insertId, actor: applicant, actorRole: '申请人', action: 'submit', fromStatus: '', toStatus: '审批中', targetUser: approver || '' });
    res.json({ success: true, message: '业务招待费申请提交成功', data: { id: ins.insertId, applicationCode } });
  } catch (error) {
    console.error('提交业务招待费申请失败:', error);
    res.status(500).json({ success: false, message: '提交业务招待费申请失败' });
  }
});

router.put('/entertainment-expenses/:id', async (req, res) => {
  const { id } = req.params;
  const { comment, result, forwardTo } = req.body;
  try {
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    const isManager = await isFinanceManager(req);
    const [[record]] = await pool.query('SELECT * FROM entertainment_expenses WHERE id = ?', [id]);
    if (!record) {
      return res.status(404).json({ success: false, message: '招待费记录不存在' });
    }
    // 非管理角色：仅当是当前审批人时允许操作
    if (!isManager && record.approver !== operator && record.applicant !== operator) {
      return res.status(403).json({ success: false, message: '您不是该招待费的审批人，无权限操作' });
    }
    if (forwardTo) {
      const [[current]] = await pool.query('SELECT * FROM entertainment_expenses WHERE id = ?', [id]);
      const currentApprover = current?.approver || '';
      const intermediateResult = result ? `${currentApprover}:${result}` : null;
      const accumulatedResult = current?.result && current.result.includes(':')
        ? `${current.result};${intermediateResult}`
        : (intermediateResult || current?.result || null);
      const newComment = current?.comment
        ? `${current.comment}\n---\n${currentApprover}: ${comment || ''}`
        : `${currentApprover}: ${comment || ''}`;
      await pool.execute(
        'UPDATE entertainment_expenses SET comment = ?, result = ?, approver = ? WHERE id = ?',
        [newComment, accumulatedResult, forwardTo, id]
      );
      const [[app]] = await pool.query('SELECT * FROM entertainment_expenses WHERE id = ?', [id]);
      if (app) {
        await createNotification(pool, { userId: app.applicant, title: '招待费已转发', content: `您的业务招待费申请已转发至总经理审批`, type: 'approval' });
        await createNotification(pool, { userId: forwardTo, title: '招待费审批提醒', content: `${app.applicant} 的业务招待费申请已转发给您，请审批`, type: 'approval' });
        await createOperationLog(pool, { username: getOperator(req), action: 'forward', module: 'entertainment', targetName: `${app.applicant}的业务招待费`, detail: comment || '', beforeValue: current, afterValue: { 状态: app.status, 审批人: app.approver } });
        await appendApprovalLog(pool, { applicationType: 'entertainment', applicationId: id, actor: getOperator(req), actorRole: '审批人', action: 'forward', fromStatus: current?.status || '', toStatus: current?.status || '', targetUser: forwardTo, comment: comment || '' });
      }
    } else {
      const status = result === '批准' ? '已批准' : result === '拒绝' ? '已拒绝' : '审批中';
      const [[current]] = await pool.query('SELECT * FROM entertainment_expenses WHERE id = ?', [id]);
      const currentApprover = current?.approver || '';
      const accumulatedResult = current?.result && current.result.includes(':')
        ? `${current.result};${currentApprover}:${result}`
        : `${currentApprover}:${result}`;
      const newComment = current?.comment
        ? `${current.comment}\n---\n${currentApprover}: ${comment || ''}`
        : `${currentApprover}: ${comment || ''}`;
      await pool.execute(
        'UPDATE entertainment_expenses SET comment = ?, result = ?, status = ? WHERE id = ?',
        [newComment, accumulatedResult, status, id]
      );
      const entLogAction = result === '批准' ? 'approve' : result === '拒绝' ? 'reject' : 'update';
      await appendApprovalLog(pool, { applicationType: 'entertainment', applicationId: id, actor: getOperator(req), actorRole: '审批人', action: entLogAction, fromStatus: current?.status || '', toStatus: status, comment: comment || '' });
    }
    res.json({ success: true, message: '业务招待费申请更新成功' });
  } catch (error) {
    console.error('更新业务招待费申请失败:', error);
    res.status(500).json({ success: false, message: '更新业务招待费申请失败' });
  }
});


// 重新提交申请：申请人（已撤回 / 已退回 / 草稿）修改后再次提交，状态回到待审批
router.post('/entertainment-expenses/:id/resubmit', async (req, res) => {
  try {
    const { id } = req.params;
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    if (!operator) return res.status(401).json({ success: false, message: '未登录' });
    const __auditBefore = await getRecordBefore(pool, 'entertainment_expenses', id);
    const r = await resubmitApplication(pool, {
      table: 'entertainment_expenses',
      id,
      operator,
      applicantCol: 'applicant',
      data: req.body,
      newStatus: '审批中'
    });
    if (r.code !== 200) return res.status(r.code).json({ success: false, message: r.message });
    if (req.body.approver) {
      await createNotification(pool, {
        userId: req.body.approver,
        title: '审批提醒',
        content: `${operator} 重新提交了一份招待费申请，请审批`,
        type: 'approval'
      });
    }
    await createOperationLog(pool, {
      username: operator,
      action: 'resubmit',
      module: 'entertainment',
      targetName: `${operator}的招待费申请`,
      detail: '撤回/退回后重新提交',
      beforeValue: __auditBefore,
      afterValue: { 状态: '审批中' }
    });
    await appendApprovalLog(pool, { applicationType: 'entertainment', applicationId: id, actor: operator, actorRole: '申请人', action: 'resubmit', fromStatus: '', toStatus: '审批中' });
    res.json({ success: true, message: r.message });
  } catch (error) {
    console.error('重新提交失败:', error);
    res.status(500).json({ success: false, message: '重新提交失败' });
  }
});

export default router;
