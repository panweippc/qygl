import express from 'express';
const router = express.Router();

import { createNotification, createOperationLog, getOperator, getRecordBefore } from '../utils/audit.js';
import { resubmitApplication } from '../utils/resubmitHelper.js';
import { appendReturnHistory } from '../utils/returnHistory.js';
import { appendApprovalLog } from '../utils/approvalLog.js';
import { nextApplicationCode } from '../utils/applicationCode.js';
import { check, firstError } from '../utils/validate.js';
import { isBuiltinAdmin } from '../middleware/auth.js';
import { hasCapability } from '../utils/roleCapabilities.js';
import { normalizeApproverName, normalizePersonName } from '../utils/approverName.js';

// 获取当前登录用户真实姓名（处理 emp_姓名_id 前缀）
const getRealName = (req) => {
  let username = req.user?.username || req.user?.name || '';
  if (username && /^emp_/.test(username)) {
    const parts = String(username).split('_');
    if (parts.length >= 2) username = parts[1];
  }
  return username || '';
};

// 判断是否财务/管理角色（从数据库读取最新角色，避免 token 角色过期）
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

// 获取报销记录列表：财务/总经理看全部，普通员工只看自己
router.get('/reimbursements', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    const isManager = await isFinanceManager(req);
    const name = getRealName(req);
    // 兼容历史脏数据：approver 存成员工数字 id 时也视为指派给自己审批
    const [empRows] = await pool.execute('SELECT id FROM employees WHERE name = ?', [name]);
    const empId = empRows?.[0]?.id != null ? String(empRows[0].id) : '';
    // 非财务/管理角色：申请人本人 + 指派给自己审批的单据均可查看（待我审批能在审批中心看到并审批）
    const [reimbursements] = isManager
      ? await pool.execute('SELECT * FROM reimbursements WHERE is_deleted = 0 OR is_deleted IS NULL ORDER BY createdAt DESC')
      : await pool.execute('SELECT * FROM reimbursements WHERE (applicant = ? OR approver = ? OR approver = ?) AND (is_deleted = 0 OR is_deleted IS NULL) ORDER BY createdAt DESC', [name, name, empId]);
    // 兼容历史脏数据：approver 存成员工数字 id 时按 employees.id 还原姓名回显
    for (const r of reimbursements) {
      if (r.approver) r.approver = await normalizeApproverName(pool, r.approver);
    }
    res.json({ success: true, data: reimbursements });
  } catch (error) {
    console.error('获取报销记录失败:', error);
    res.status(500).json({ success: false, message: '获取报销记录失败' });
  }
});

// 获取单个报销记录：仅本人或财务/总经理可见
router.get('/reimbursements/:id', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    const [records] = await pool.execute('SELECT * FROM reimbursements WHERE id = ?', [req.params.id]);
    if (records.length === 0) {
      return res.status(404).json({ success: false, message: '报销记录不存在' });
    }
    const isManager = await isFinanceManager(req);
    const name = getRealName(req);
    const approverName = records[0].approver ? await normalizeApproverName(pool, records[0].approver) : '';
    const isApplicant = records[0].applicant === name;
    const isApprover = approverName === name;
    if (!isManager && !isApplicant && !isApprover) {
      return res.status(403).json({ success: false, message: '无权限查看该报销记录' });
    }
    if (records[0].approver) records[0].approver = approverName;
    res.json({ success: true, data: records[0] });
  } catch (error) {
    console.error('获取报销记录详情失败:', error);
    res.status(500).json({ success: false, message: '获取报销记录详情失败' });
  }
});

// 撤回报销申请：申请人本人（审批中）可撤回
router.post('/reimbursements/:id/withdraw', async (req, res) => {
  try {
    const { id } = req.params;
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    if (!operator) return res.status(401).json({ success: false, message: '未登录' });
    const [[rec]] = await pool.query('SELECT * FROM reimbursements WHERE id = ?', [id]);
    if (!rec) return res.status(404).json({ success: false, message: '报销记录不存在' });
    const applicantName = await normalizePersonName(pool, rec.applicant);
    if (applicantName !== operator) return res.status(403).json({ success: false, message: '仅申请人本人可撤回' });
    if (!['待审批', '审批中', 'pending', '待审核'].includes(rec.status)) {
      return res.status(400).json({ success: false, message: '当前状态不可撤回' });
    }
    const [[wdRec]] = await pool.query('SELECT result FROM reimbursements WHERE id = ?', [id]);
    const prevWd = wdRec?.result ? `${wdRec.result};` : '';
    await pool.execute('UPDATE reimbursements SET status = ?, result = ? WHERE id = ?', ['已撤回', `${prevWd}${operator}:已撤回`, id]);
    // withdrawNotify: 撤回后通知审批人，并给申请人一条消息中心回执
    try {
      const notifyTargets = new Set([rec.approver, operator].filter(Boolean));
      for (const uid of notifyTargets) {
        await createNotification(pool, {
          userId: uid,
          title: '申请已撤回',
          content: uid === operator
            ? `您已撤回自己的报销申请（编号 ${rec.application_code || id}）`
            : `${operator} 撤回了一份报销申请（编号 ${rec.application_code || id}），该申请已从您的待办中移除`,
          type: 'approval',
          relatedId: parseInt(id),
          relatedType: 'reimbursement'
        });
      }
    } catch (e) { /* 通知失败不影响撤回主流程 */ }
    await createOperationLog(pool, { username: operator, action: 'withdraw', module: 'reimbursement', targetName: `${rec.reimburseType || ''}报销`, detail: '申请人撤回', beforeValue: rec, afterValue: { 状态: '已撤回' } });
    await appendApprovalLog(pool, { applicationType: 'reimbursement', applicationId: id, actor: operator, actorRole: '申请人', action: 'withdraw', fromStatus: rec.status, toStatus: '已撤回' });
    res.json({ success: true, message: '撤回成功' });
  } catch (error) {
    console.error('撤回报销失败:', error);
    res.status(500).json({ success: false, message: '撤回失败' });
  }
});

// 退回报销申请：当前审批人退回，记录理由
router.post('/reimbursements/:id/return', async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    if (!operator) return res.status(401).json({ success: false, message: '未登录' });
    if (!reason || !String(reason).trim()) return res.status(400).json({ success: false, message: '退回理由不能为空' });
    const isManager = await isFinanceManager(req);
    const [[rec]] = await pool.query('SELECT * FROM reimbursements WHERE id = ?', [id]);
    if (!rec) return res.status(404).json({ success: false, message: '报销记录不存在' });
    if (!isManager && rec.approver !== operator) return res.status(403).json({ success: false, message: '仅当前审批人可退回' });
    if (!['待审批', '审批中', 'pending', '待审核'].includes(rec.status)) {
      return res.status(400).json({ success: false, message: '当前状态不可退回' });
    }
    const [[retRec]] = await pool.query('SELECT result FROM reimbursements WHERE id = ?', [id]);
    const prevRet = retRec?.result ? `${retRec.result};` : '';
    await pool.execute('UPDATE reimbursements SET status = ?, result = ?, return_reason = ? WHERE id = ?', ['已退回', `${prevRet}${operator}:退回`, reason, id]);
    await appendReturnHistory(pool, 'reimbursements', id, operator, reason);
    await createNotification(pool, { userId: rec.applicant, title: '报销申请被退回', content: `您的${rec.reimburseType || ''}报销被${operator}退回，原因：${reason}`, type: 'approval' });
    await createOperationLog(pool, { username: operator, action: 'return', module: 'reimbursement', targetName: `${rec.reimburseType || ''}报销`, detail: reason, beforeValue: rec, afterValue: { 状态: '已退回' } });
    await appendApprovalLog(pool, { applicationType: 'reimbursement', applicationId: id, actor: operator, actorRole: '审批人', action: 'return', fromStatus: rec.status, toStatus: '已退回', comment: reason });
    res.json({ success: true, message: '已退回' });
  } catch (error) {
    console.error('退回报销失败:', error);
    res.status(500).json({ success: false, message: '退回失败' });
  }
});

// 提交报销申请：申请人身份从 token 读取，禁止伪造他人名义提交
router.post('/reimbursements', async (req, res) => {
  const { reimburseType, amount, reimburseDate, reason, approver, attachments, detail, isSupplementary, supplementaryReason } = req.body;
  const applicant = getRealName(req);
  if (!applicant) {
    return res.status(401).json({ success: false, message: '未登录' });
  }
if (!reimburseType || !amount) {
return res.status(400).json({ success: false, message: '报销类型和金额不能为空' });
}
const vErr = firstError(
check.amount(amount, '报销金额', { required: true, min: 0 }),
check.cnText(reason, '报销事由', { required: false, min: 2, max: 500 }),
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
    const applicationCode = await nextApplicationCode(pool, 'reimbursement');
    // 审批人若为员工数字 id，转成姓名落库，避免列表/详情显示数字
    const approverName = await normalizeApproverName(pool, approver);
    const [ins] = await pool.execute(
      'INSERT INTO reimbursements (application_code, applicant, reimburseType, amount, reimburseDate, reason, approver, attachments, detail, is_supplementary, supplementary_reason, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [applicationCode, applicant, reimburseType, amount, reimburseDate, reason, approverName, attachments || null, detail ? JSON.stringify(detail) : null, supp ? 1 : 0, supplementaryReason || null, '审批中', now]
    );

    await createNotification(pool, {
      userId: approverName, title: '报销审批提醒', content: `${applicant} 提交了${amount}元的${reimburseType}报销申请，请审批`, type: 'approval',
    });
    await createOperationLog(pool, { username: applicant, action: 'submit', module: 'reimbursement', targetName: `${reimburseType}报销(${amount}元)`, detail: `提交给${approverName}审批`, afterValue: { 申请人: applicant, 报销类型: reimburseType, 金额: amount, 报销日期: reimburseDate, 审批人: approverName, 状态: '审批中' } });
    await appendApprovalLog(pool, { applicationType: 'reimbursement', applicationId: ins.insertId, actor: applicant, actorRole: '申请人', action: 'submit', fromStatus: '', toStatus: '审批中', targetUser: approverName || '' });

    res.json({ success: true, message: '报销申请提交成功', data: { id: ins.insertId, applicationCode } });
  } catch (error) {
    console.error('提交报销申请失败:', error);
    res.status(500).json({ success: false, message: '提交报销申请失败' });
  }
});

// 更新报销申请（审批）：仅当前审批人或财务/总经理可操作
router.put('/reimbursements/:id', async (req, res) => {
  const { id } = req.params;
  const { comment, result, forwardTo } = req.body;
  try {
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    const isManager = await isFinanceManager(req);
    const [[record]] = await pool.query('SELECT * FROM reimbursements WHERE id = ?', [id]);
    if (!record) {
      return res.status(404).json({ success: false, message: '报销记录不存在' });
    }
    // 非管理角色：仅当是当前审批人（或审批人之一）时允许操作
    if (!isManager && record.approver !== operator && record.applicant !== operator) {
      return res.status(403).json({ success: false, message: '您不是该报销的审批人，无权限操作' });
    }
    if (forwardTo) {
      const [[current]] = await pool.query('SELECT * FROM reimbursements WHERE id = ?', [id]);
      const currentApprover = current?.approver || '';
      const intermediateResult = result ? `${currentApprover}:${result}` : null;
      const newComment = current?.comment
        ? `${current.comment}\n---\n${currentApprover}: ${comment || ''}`
        : `${currentApprover}: ${comment || ''}`;
      await pool.execute(
        'UPDATE reimbursements SET comment = ?, result = ?, approver = ? WHERE id = ?',
        [newComment, intermediateResult, forwardTo, id]
      );
      const [[app]] = await pool.query('SELECT * FROM reimbursements WHERE id = ?', [id]);
      if (app) {
        await createNotification(pool, { userId: app.applicant, title: '报销已转发', content: `您的${app.reimburseType}报销(${app.amount}元)已转发至总经理审批`, type: 'approval' });
        await createNotification(pool, { userId: forwardTo, title: '报销审批提醒', content: `${app.applicant} 的${app.reimburseType}报销(${app.amount}元)已转发给您，请审批`, type: 'approval' });
        await createOperationLog(pool, { username: getOperator(req), action: 'forward', module: 'reimbursement', targetName: `${app.applicant}的${app.reimburseType}报销`, detail: comment || '', beforeValue: current, afterValue: { 状态: app.status, 审批人: app.approver } });
        await appendApprovalLog(pool, { applicationType: 'reimbursement', applicationId: id, actor: getOperator(req), actorRole: '审批人', action: 'forward', fromStatus: current?.status || '', toStatus: current?.status || '', targetUser: forwardTo, comment: comment || '' });
      }
    } else {
      const status = result === '批准' ? '已批准' : result === '拒绝' ? '已拒绝' : '审批中';
      const [[current]] = await pool.query('SELECT * FROM reimbursements WHERE id = ?', [id]);
      const currentApprover = current?.approver || '';
      const accumulatedResult = current?.result && current.result.includes(':')
        ? `${current.result};${currentApprover}:${result}`
        : `${currentApprover}:${result}`;
      const newComment = current?.comment
        ? `${current.comment}\n---\n${currentApprover}: ${comment || ''}`
        : `${currentApprover}: ${comment || ''}`;
      await pool.execute(
        'UPDATE reimbursements SET comment = ?, result = ?, status = ? WHERE id = ?',
        [newComment, accumulatedResult, status, id]
      );
      const [[app]] = await pool.query('SELECT * FROM reimbursements WHERE id = ?', [id]);
      if (app) {
        const actionLabel = result === '批准' ? '已通过' : result === '拒绝' ? '被拒绝' : '已更新';
        await createNotification(pool, { userId: app.applicant, title: `报销${actionLabel}`, content: `您的${app.reimburseType}报销(${app.amount}元)${actionLabel}`, type: 'approval' });
        await createOperationLog(pool, { username: getOperator(req), action: result === '批准' ? 'approve' : result === '拒绝' ? 'reject' : 'update', module: 'reimbursement', targetName: `${app.applicant}的${app.reimburseType}报销`, detail: comment || '', beforeValue: current, afterValue: { 状态: app.status, 审批结果: app.result } });
        const rbLogAction = result === '批准' ? 'approve' : result === '拒绝' ? 'reject' : 'update';
        await appendApprovalLog(pool, { applicationType: 'reimbursement', applicationId: id, actor: getOperator(req), actorRole: '审批人', action: rbLogAction, fromStatus: current?.status || '', toStatus: status, comment: comment || '' });
      }
    }

    res.json({ success: true, message: '报销申请更新成功' });
  } catch (error) {
    console.error('更新报销申请失败:', error);
    res.status(500).json({ success: false, message: '更新报销申请失败' });
  }
});

// 软删除报销申请：仅已撤回/草稿状态可删（逻辑删除，管理员后台仍可见）
router.post('/reimbursements/:id/soft-delete', async (req, res) => {
  const { id } = req.params;
  try {
    const { pool } = req.app.locals;
    const [rows] = await pool.execute('SELECT * FROM reimbursements WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: '报销记录不存在' });
    }
    const operator = getRealName(req);
    const isManager = await isFinanceManager(req);
    if (!isManager && rows[0].applicant !== operator) {
      return res.status(403).json({ success: false, message: '无权限删除他人的报销记录' });
    }
    if (!isManager && !['已撤回', '草稿', 'withdrawn', 'draft'].includes(rows[0].status)) {
      return res.status(400).json({ success: false, message: '仅「已撤回/草稿」状态可删除' });
    }
    const info = rows[0] || {};
    await pool.execute('UPDATE reimbursements SET is_deleted = 1 WHERE id = ?', [id]);
    createOperationLog(pool, { userId: String(req.user?.id || ''), username: getOperator(req), action: 'soft_delete', module: 'reimbursement', targetId: id, targetName: `${info.applicant || ''}的${info.reimburseType || ''}报销`, detail: `软删除报销申请: ${info.reimburseType || ''}报销`, beforeValue: info, afterValue: { is_deleted: 1 }, ipAddress: req.ip });
    res.json({ success: true, message: '报销申请删除成功' });
  } catch (error) {
    console.error('删除报销申请失败:', error);
    res.status(500).json({ success: false, message: '删除报销申请失败' });
  }
});

// 兼容旧的真实 DELETE 调用：同样走软删除
router.delete('/reimbursements/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const { pool } = req.app.locals;
    const [rows] = await pool.execute('SELECT * FROM reimbursements WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: '报销记录不存在' });
    }
    const operator = getRealName(req);
    const isManager = await isFinanceManager(req);
    if (!isManager && rows[0].applicant !== operator) {
      return res.status(403).json({ success: false, message: '无权限删除他人的报销记录' });
    }
    if (!isManager && !['已撤回', '草稿', 'withdrawn', 'draft'].includes(rows[0].status)) {
      return res.status(400).json({ success: false, message: '仅「已撤回/草稿」状态可删除' });
    }
    const info = rows[0] || {};
    await pool.execute('UPDATE reimbursements SET is_deleted = 1 WHERE id = ?', [id]);
    createOperationLog(pool, { userId: String(req.user?.id || ''), username: getOperator(req), action: 'soft_delete', module: 'reimbursement', targetId: id, targetName: `${info.applicant || ''}的${info.reimburseType || ''}报销`, detail: `软删除报销申请: ${info.reimburseType || ''}报销`, beforeValue: info, afterValue: { is_deleted: 1 }, ipAddress: req.ip });
    res.json({ success: true, message: '报销申请删除成功' });
  } catch (error) {
    console.error('删除报销申请失败:', error);
    res.status(500).json({ success: false, message: '删除报销申请失败' });
  }
});


// 重新提交申请：申请人（已撤回 / 已退回 / 草稿）修改后再次提交，状态回到待审批
router.post('/reimbursements/:id/resubmit', async (req, res) => {
  try {
    const { id } = req.params;
    const { pool } = req.app.locals;
    const operator = getRealName(req);
    if (!operator) return res.status(401).json({ success: false, message: '未登录' });
    const __auditBefore = await getRecordBefore(pool, 'reimbursements', id);
    const r = await resubmitApplication(pool, {
      table: 'reimbursements',
      id,
      operator,
      applicantCol: 'applicant',
      data: req.body,
      newStatus: '审批中'
    });
    if (r.code !== 200) return res.status(r.code).json({ success: false, message: r.message });
    if (req.body.approver) {
      await createNotification(pool, {
        userId: await normalizeApproverName(pool, req.body.approver),
        title: '审批提醒',
        content: `${operator} 重新提交了一份报销申请，请审批`,
        type: 'approval'
      });
    }
    await createOperationLog(pool, {
      username: operator,
      action: 'resubmit',
      module: 'reimbursement',
      targetName: `${operator}的报销申请`,
      detail: '撤回/退回后重新提交',
      beforeValue: __auditBefore,
      afterValue: { 状态: '审批中' }
    });
    await appendApprovalLog(pool, { applicationType: 'reimbursement', applicationId: id, actor: operator, actorRole: '申请人', action: 'resubmit', fromStatus: '', toStatus: '审批中' });
    res.json({ success: true, message: r.message });
  } catch (error) {
    console.error('重新提交失败:', error);
    res.status(500).json({ success: false, message: '重新提交失败' });
  }
});

export default router;
