// 申请知会路由（与下发体系 distributed_records 完全分离）
// 场景：部门经理审批后（如陈东审批≤2天请假），知会总经理（李智鑫）等非审批人，仅告知+需确认知悉，不产生二次审批。
import express from 'express';
import { createNotification, createOperationLog, getOperator } from '../utils/audit.js';
import { getRealName } from '../utils/identity.js';
import { appendApprovalLog } from '../utils/approvalLog.js';

const router = express.Router();

const APP_TYPE_CN = {
  leave: '请假',
  reimbursement: '报销',
  meeting: '会议',
  project: '协同',
  businessTrip: '出差',
  entertainment: '招待'
};

// 申请类型 → 真实申请表（与 applicationCode.js 的 CODE_META 保持一致；
// 旧值 reimbursement_applications / entertainment_applications / business_trips 均为笔误，
// 导致 getApplicationStatus 回查状态恒为空，一并纠正）
const APP_TABLE_MAP = {
  leave: 'leave_applications',
  reimbursement: 'reimbursements',
  meeting: 'meetings',
  project: 'project_applications',
  businessTrip: 'business_trip_applications',
  entertainment: 'entertainment_expenses'
};

// 回查原申请审批状态，拼进通知内容
async function getApplicationStatus(pool, applicationType, applicationId) {
  const table = APP_TABLE_MAP[applicationType];
  if (!table || !applicationId) return '';
  try {
    const [[row]] = await pool.execute(`SELECT status FROM ${table} WHERE id = ?`, [applicationId]);
    return row ? (row.status || '') : '';
  } catch { return ''; }
}

function statusToCn(status) {
  const map = { approved: '已批准', rejected: '已拒绝', returned: '已退回', withdrawn: '已撤回', pending: '审批中' };
  return map[status] || status || '';
}

// 过滤「孤儿知会」：原申请已不存在（被清空/物理删除）或已软删除时，
// 知会记录不该再出现在「我收到的」列表里。
// 按类型分组批量查原表，只保留原申请仍存在的知会；未知类型保守保留，避免误杀。
async function filterOrphanNotices(pool, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  const byType = new Map();
  for (const r of rows) {
    if (!r.applicationType || !r.applicationId) continue;
    if (!byType.has(r.applicationType)) byType.set(r.applicationType, new Set());
    byType.get(r.applicationType).add(r.applicationId);
  }
  const alive = new Set(); // key = `${type}:${id}`
  for (const [type, idsSet] of byType.entries()) {
    const table = APP_TABLE_MAP[type];
    if (!table) continue; // 未知类型：跳过核对，下方保守保留
    try {
      const ids = [...idsSet];
      const marks = ids.map(() => '?').join(',');
      const [found] = await pool.execute(
        `SELECT id FROM ${table} WHERE id IN (${marks}) AND (is_deleted = 0 OR is_deleted IS NULL)`,
        ids
      );
      for (const f of found) alive.add(`${type}:${f.id}`);
    } catch (e) {
      // 表不存在/查询异常：该类型全部保守保留，不误杀有效知会
      console.error('[notices] 核对原申请失败，保守保留该类型知会:', type, e && e.message);
      for (const id of idsSet) alive.add(`${type}:${id}`);
    }
  }
  return rows.filter(r => {
    if (!r.applicationType || !r.applicationId) return true;
    if (!APP_TABLE_MAP[r.applicationType]) return true; // 未知类型保留
    return alive.has(`${r.applicationType}:${r.applicationId}`);
  });
}

// 幂等建表：兼容已在运行但未执行迁移的库
let schemaReady = null;
const ensureSchema = (pool) => {
  if (!schemaReady) {
    schemaReady = (async () => {
      try {
        await pool.execute(`CREATE TABLE IF NOT EXISTS application_notices (
          id INT AUTO_INCREMENT PRIMARY KEY,
          applicationId INT NOT NULL,
          applicationType VARCHAR(30) NOT NULL,
          applicant VARCHAR(50) NOT NULL DEFAULT '',
          notifiedBy VARCHAR(50) NOT NULL DEFAULT '',
          targetUser VARCHAR(50) NOT NULL,
          noticeText TEXT,
          detail TEXT,
          status VARCHAR(20) NOT NULL DEFAULT '待处理',
          processComment TEXT,
          createdAt DATETIME NOT NULL,
          processedAt DATETIME NULL,
          INDEX idx_target (targetUser, status),
          INDEX idx_notifier (notifiedBy),
          INDEX idx_app (applicationId, applicationType)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='申请知会记录'`);
      } catch (e) {
        console.error('[notices] 建表失败:', e && e.message);
        schemaReady = null;
      }
    })();
  }
  return schemaReady;
};

// 创建知会记录（审批通过后调用；一次可知会多人）
router.post('/application-notices', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  const operator = getOperator(req);
  try {
    const { applicationId, applicationType, applicant, notifiedBy, targets, noticeText, detail, approver } = req.body;
    if (!applicationId || !applicationType || !applicant || !notifiedBy || !Array.isArray(targets) || targets.length === 0) {
      return res.status(400).json({ success: false, message: '缺少必填字段（applicationId/applicationType/applicant/notifiedBy/targets）' });
    }
    const targetUsers = [...new Set(targets.map(t => String(t).trim()).filter(Boolean))];
    if (targetUsers.length === 0) {
      return res.status(400).json({ success: false, message: '知会对象不能为空' });
    }

    const created = [];
    for (const targetUser of targetUsers) {
      // 不允许知会申请人本人（审批结果已通过审批通知告知）
      if (targetUser === applicant) continue;
      // 查重：同申请+同类型+同目标，避免重复知会
      const [existing] = await pool.execute(
        'SELECT id FROM application_notices WHERE applicationId = ? AND applicationType = ? AND targetUser = ?',
        [applicationId, applicationType, targetUser]
      );
      if (existing.length > 0) continue;

      const [result] = await pool.execute(
        `INSERT INTO application_notices
          (applicationId, applicationType, applicant, notifiedBy, targetUser, noticeText, detail, status, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, '待处理', NOW())`,
        [applicationId, applicationType, applicant, notifiedBy, targetUser, noticeText || '', detail || '']
      );
      created.push(result.insertId);

      // 生命周期日志：知会动作，与 distribute 区分
      await appendApprovalLog(pool, {
        applicationType, applicationId, actor: notifiedBy, actorRole: '审批人',
        action: 'notice', fromStatus: '', toStatus: '', targetUser, comment: noticeText || ''
      }).catch(e => console.error('[notices] 写审批日志失败:', e.message));

      // 通知被知会人
      try {
        const appTypeCn = APP_TYPE_CN[applicationType] || applicationType;
        const approvalResultCn = statusToCn(await getApplicationStatus(pool, applicationType, applicationId));
        let content = `${notifiedBy} 将${applicant}的${appTypeCn}申请（#${applicationId}）`;
        if (approvalResultCn) content += `（${approvalResultCn}）`;
        content += '知会给您，请查看并确认';
        if (noticeText) content += `。知会须知：${noticeText}`;
        await createNotification(pool, {
          userId: targetUser,
          title: '申请知会提醒',
          content,
          type: 'approval',
          relatedId: result.insertId,
          relatedType: 'notice'
        });
      } catch (e) {
        console.error('[notices] 通知创建失败:', e.message);
      }
    }

    await createOperationLog(pool, {
      username: operator, action: 'create', module: 'notice',
      targetId: applicationId, targetName: `${applicationType}-${applicationId}`,
      detail: `创建知会记录: ${applicationType}(${applicationId}) -> ${targetUsers.join('、')}`,
      afterValue: { 申请ID: applicationId, 申请类型: applicationType, 申请人: applicant, 知会人: notifiedBy, 被知会人: targetUsers.join('、'), 知会须知: noticeText || '' },
      ipAddress: req.ip
    }).catch(e => console.error('[notices] 操作日志失败:', e.message));

    res.json({ success: true, message: '知会已发送', data: { ids: created } });
  } catch (error) {
    console.error('创建知会失败:', error);
    res.status(500).json({ success: false, message: '创建知会失败' });
  }
});

// 我收到的知会（当前登录用户）
router.get('/application-notices/mine', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  try {
    const me = getRealName(req);
    const [rows] = await pool.execute(
      'SELECT * FROM application_notices WHERE targetUser = ? ORDER BY createdAt DESC, id DESC',
      [me]
    );
    // 过滤孤儿知会：原申请已不存在/已软删除时不再展示（如清库后残留的历史知会）
    const data = await filterOrphanNotices(pool, rows);
    res.json({ success: true, data });
  } catch (error) {
    console.error('获取我的知会失败:', error);
    res.status(500).json({ success: false, message: '获取我的知会失败' });
  }
});

// 我发出的知会（按知会人）
router.get('/application-notices/by-notifier/:notifiedBy', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  try {
    let notifiedBy = req.params.notifiedBy;
    const m = notifiedBy && notifiedBy.match(/^emp_(.+?)_\d+$/);
    if (m) notifiedBy = m[1];
    const [rows] = await pool.execute(
      'SELECT * FROM application_notices WHERE notifiedBy = ? ORDER BY createdAt DESC, id DESC',
      [notifiedBy]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('获取我发出的知会失败:', error);
    res.status(500).json({ success: false, message: '获取我发出的知会失败' });
  }
});

// 全部知会（管理员）
router.get('/application-notices/all', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  try {
    const [rows] = await pool.execute('SELECT * FROM application_notices ORDER BY createdAt DESC, id DESC');
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('获取全部知会失败:', error);
    res.status(500).json({ success: false, message: '获取全部知会失败' });
  }
});

// 处理知会：被知会人确认知悉（可附处理意见），status 置「已处理」
router.post('/application-notices/:id/process', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  try {
    const id = req.params.id;
    const me = getRealName(req);
    const processComment = String(req.body?.processComment || '');
    const [[row]] = await pool.execute('SELECT * FROM application_notices WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ success: false, message: '知会记录不存在' });
    if (row.targetUser !== me) {
      return res.status(403).json({ success: false, message: '只有被知会人本人可以处理' });
    }
    if (row.status === '已处理') {
      return res.json({ success: true, message: '该知会已处理', data: { id } });
    }
    await pool.execute(
      "UPDATE application_notices SET status = '已处理', processComment = ?, processedAt = NOW() WHERE id = ?",
      [processComment, id]
    );

    // 生命周期日志：处理动作
    await appendApprovalLog(pool, {
      applicationType: row.applicationType, applicationId: row.applicationId, actor: me,
      actorRole: '被知会人', action: 'process', fromStatus: '', toStatus: '已处理',
      targetUser: me, comment: processComment
    }).catch(e => console.error('[notices] 处理日志失败:', e.message));

    // 回执通知知会人
    try {
      const appTypeCn = APP_TYPE_CN[row.applicationType] || row.applicationType;
      await createNotification(pool, {
        userId: row.notifiedBy,
        title: '知会已确认',
        content: `${me} 已确认知悉您知会的${appTypeCn}申请（#${row.applicationId}）${processComment ? '，处理意见：' + processComment : ''}`,
        type: 'notify',
        relatedId: row.id,
        relatedType: 'notice'
      });
    } catch (e) {
      console.error('[notices] 回执通知失败:', e.message);
    }

    res.json({ success: true, message: '已确认知悉', data: { id } });
  } catch (error) {
    console.error('处理知会失败:', error);
    res.status(500).json({ success: false, message: '处理知会失败' });
  }
});

export default router;
