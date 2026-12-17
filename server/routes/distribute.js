import express from 'express';
import { createNotification, createOperationLog, getRecordBefore, logDataChange, getOperator } from '../utils/audit.js';
import { getRealName } from '../utils/identity.js';
import { appendApprovalLog } from '../utils/approvalLog.js';
const router = express.Router();

const APP_TYPE_CN = {
  leave: '请假',
  reimbursement: '报销',
  meeting: '会议',
  project: '项目',
  businessTrip: '出差',
  entertainment: '业务招待'
};

// 各申请类型对应的业务表，用于下发生成通知时回查审批结果
const APP_TABLE_MAP = {
  leave: 'leave_applications',
  reimbursement: 'reimbursement_applications',
  meeting: 'meetings',
  project: 'project_applications',
  businessTrip: 'business_trips',
  entertainment: 'entertainment_applications'
};

// 回查原申请的审批状态，拼到下发通知里，避免用户误以为是其他待办
async function getApplicationStatus(pool, applicationType, applicationId) {
  const table = APP_TABLE_MAP[applicationType];
  if (!table || !applicationId) return null;
  try {
    const [[row]] = await pool.execute(`SELECT status FROM ${table} WHERE id = ?`, [applicationId]);
    return row ? row.status : null;
  } catch (e) {
    console.error('[distribute] 回查申请状态失败:', e.message);
    return null;
  }
}

// 状态值映射为中文审批结果描述
function mapStatusToCn(status) {
  if (!status) return '';
  const s = String(status);
  const map = {
    approved: '已批准',
    rejected: '已拒绝',
    returned: '已退回',
    withdrawn: '已撤回',
    pending: '审批中',
    '已批准': '已批准',
    '已拒绝': '已拒绝',
    '已退回': '已退回',
    '已撤回': '已撤回',
    '审批中': '审批中',
    '待审批': '待审批'
  };
  return map[s] || '';
}

// 幂等迁移：为 distributed_records 增加 read 字段（0=未读 1=已读），兼容已在运行的库
let schemaReady = null
const ensureSchema = (pool) => {
  if (!schemaReady) {
    schemaReady = (async () => {
      try {
        // read 是 MySQL 保留字，列名必须加反引号，否则语法错误(ER_PARSE_ERROR)
        await pool.execute('ALTER TABLE distributed_records ADD COLUMN `read` TINYINT(1) NOT NULL DEFAULT 0')
        console.log('[distribute] distributed_records.read 字段已新增')
      } catch (e) {
        // 字段已存在属正常；其余真实错误必须打日志，并清空缓存以便下次重试
        if (e && e.code === 'ER_DUP_FIELDNAME') return
        console.error('[distribute] 新增 distributed_records.read 字段失败:', e && e.code, e && e.message)
        schemaReady = null
      }
    })()
  }
  return schemaReady
}

// 会议类下发记录，若 detail 缺参会人员/会议议程，则从 meetings 表补回（兼容早期下发的记录）
async function enrichMeetingDetail(pool, record) {
  if (record.applicationType !== 'meeting') return record;
  let detail = {};
  try { detail = record.detail ? JSON.parse(record.detail) : {}; } catch { detail = {}; }
  if (detail.participants && detail.agenda) return record;
  try {
    const [[mtg]] = await pool.execute('SELECT participants, agenda FROM meetings WHERE id = ?', [record.applicationId]);
    if (mtg) {
      if (!detail.participants && mtg.participants) detail.participants = mtg.participants;
      if (!detail.agenda && mtg.agenda) detail.agenda = mtg.agenda;
      record.detail = JSON.stringify(detail);
    }
  } catch (e) { /* 补强失败不影响主流程 */ }
  return record;
}

async function enrichRecords(pool, records) {
  const out = [];
  for (const r of records) out.push(await enrichMeetingDetail(pool, r));
  return out;
}

// 获取所有下发记录列表（管理员用）
router.get('/distributed-records', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  try {
    console.log('收到获取所有下发记录请求');
    const [records] = await pool.execute(
      'SELECT * FROM distributed_records ORDER BY createdAt DESC'
    );
    console.log('查询到下发记录数量:', records.length);
    res.json({ success: true, data: records });
  } catch (error) {
    console.error('获取所有下发记录失败:', error);
    res.status(500).json({ success: false, message: '获取所有下发记录失败' });
  }
});

// 获取下发记录列表（根据目标用户）
router.get('/distributed-records/user/:targetUser', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  try {
    let { targetUser } = req.params;
    console.log('接收到的targetUser:', targetUser);

    const match = targetUser.match(/^emp_(.+?)_\d+$/);
    if (match) {
      targetUser = match[1];
      console.log('提取后的真实姓名:', targetUser);
    }

    const [records] = await pool.execute(
      'SELECT * FROM distributed_records WHERE targetUser = ? ORDER BY createdAt DESC',
      [targetUser]
    );

    console.log('查询到的下发记录数量:', records.length);
    try {
      const [all] = await pool.execute('SELECT id, applicationType, applicationId, applicant, targetUser, status FROM distributed_records ORDER BY id DESC LIMIT 20');
      console.log('最近20条下发记录(targetUser字段值):', JSON.stringify(all.map(r => ({ id: r.id, type: r.applicationType, appId: r.applicationId, targetUser: r.targetUser, status: r.status }))));
    } catch (e) {}
    res.json({ success: true, data: records });
  } catch (error) {
    console.error('获取下发记录失败:', error);
    res.status(500).json({ success: false, message: '获取下发记录失败' });
  }
});

// 获取"我收到的下发"：仅返回当前登录用户作为下发目标(targetUser)的记录，只读、不可伪造他人
router.get('/distributed-records/mine', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const me = getRealName(req);
    if (!me) {
      return res.status(401).json({ success: false, message: '无法识别当前用户' });
    }
    const [records] = await pool.execute(
      'SELECT * FROM distributed_records WHERE targetUser = ? AND applicationType = ? ORDER BY createdAt DESC',
      [me, 'meeting']
    );
    const enriched = await enrichRecords(pool, records);
    res.json({ success: true, data: enriched });
  } catch (error) {
    console.error('获取我的下发记录失败:', error);
    res.status(500).json({ success: false, message: '获取我的下发记录失败' });
  }
});

// 获取"我下发的"记录：下发人视角，列出自己下发的所有记录及每个接收人的已读状态（用于回执追溯）
router.get('/distributed-records/by-distributor/:distributedBy', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  try {
    let { distributedBy } = req.params;
    const match = distributedBy.match(/^emp_(.+?)_\d+$/);
    if (match) distributedBy = match[1];
    const [records] = await pool.execute(
      'SELECT * FROM distributed_records WHERE distributedBy = ? ORDER BY createdAt DESC',
      [distributedBy]
    );
    const enriched = await enrichRecords(pool, records);
    res.json({ success: true, data: enriched });
  } catch (error) {
    console.error('获取我下发的记录失败:', error);
    res.status(500).json({ success: false, message: '获取我下发的记录失败' });
  }
});

// 接收人处理自己收到的下发记录（标记为已处理），并通知下发人
router.post('/distributed-records/:id/process', async (req, res) => {
  const { pool } = req.app.locals;
  const username = getOperator(req);
  try {
    const { id } = req.params;
    const me = getRealName(req);
    if (!me) {
      return res.status(401).json({ success: false, message: '无法识别当前用户' });
    }
    const [[record]] = await pool.execute('SELECT * FROM distributed_records WHERE id = ?', [id]);
    if (!record) {
      return res.status(404).json({ success: false, message: '下发记录不存在' });
    }
    if (record.targetUser !== me) {
      return res.status(403).json({ success: false, message: '只能处理下发给自己的记录' });
    }
    const processComment = String(req.body.processComment || '').slice(0, 500);
    await pool.execute(
      'UPDATE distributed_records SET status = ?, processComment = ?, updatedAt = NOW() WHERE id = ?',
      ['已处理', processComment, id]
    );
    // 通知下发人：接收人已处理
    try {
      let detail = {};
      try { detail = record.detail ? JSON.parse(record.detail) : {}; } catch {}
      const title = detail.title || detail.meetingTitle || `${APP_TYPE_CN[record.applicationType] || record.applicationType}申请`;
      const appTypeCn = APP_TYPE_CN[record.applicationType] || record.applicationType;
      await createNotification(pool, {
        userId: record.distributedBy,
        title: '下发任务已处理',
        content: `${me} 已处理您下发的${appTypeCn}任务「${title}」`,
        type: 'approval',
        relatedId: parseInt(record.applicationId) || 0,
        relatedType: record.applicationType
      });
    } catch (e) {
      console.error('处理通知创建失败:', e.message);
    }
    await createOperationLog(pool, {
      username,
      action: 'update',
      module: 'distribute',
      targetId: id,
      targetName: `下发记录ID: ${id}`,
      detail: `接收人 ${me} 处理下发记录 ID: ${id}`,
      beforeValue: { 状态: record.status, 处理意见: record.processComment },
      afterValue: { 状态: '已处理', 处理意见: processComment },
      ipAddress: req.ip
    });
    res.json({ success: true, message: '处理成功' });
  } catch (error) {
    console.error('处理下发记录失败:', error);
    res.status(500).json({ success: false, message: '处理下发记录失败' });
  }
});

// 标记下发记录的已读/未读状态（接收人可标记自己的；下发人可代为标记其下发的）
router.put('/distributed-records/:id/read', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  const me = getRealName(req);
  try {
    const { id } = req.params;
    const [[record]] = await pool.execute('SELECT * FROM distributed_records WHERE id = ?', [id]);
    if (!record) {
      return res.status(404).json({ success: false, message: '下发记录不存在' });
    }
    if (record.targetUser !== me && record.distributedBy !== me) {
      return res.status(403).json({ success: false, message: '只能标记自己相关下发记录的已读状态' });
    }
    // 接收人(被下发者)视角：已读是单向确认，只能置 1，不能改回 0（防止反复标记未读）
    const isRecipient = record.targetUser === me;
    let readVal = (req.body.read === 0 || req.body.read === '0') ? 0 : 1;
    if (isRecipient) readVal = 1;
    // read 为 MySQL 保留字，必须加反引号
    await pool.execute('UPDATE distributed_records SET `read` = ?, updatedAt = NOW() WHERE id = ?', [readVal, id]);
    // 接收人确认已读即视为"已处理"：联动把处理状态从「待处理」改为「已处理」，
    // 并写入审批生命周期日志（action=process），使下发闭环在时间线上可见。
    // 与协同的 ack_status 完全独立，互不影响。
    if (isRecipient && readVal === 1 && record.status !== '已处理') {
      await pool.execute(
        "UPDATE distributed_records SET status = '已处理', updatedAt = NOW() WHERE id = ?",
        [id]
      );
      try {
        await appendApprovalLog(pool, {
          applicationType: record.applicationType,
          applicationId: record.applicationId,
          actor: me,
          actorRole: '接收人',
          action: 'process',
          fromStatus: record.status || '',
          toStatus: '已处理',
          comment: `已读并确认处理下发任务（下发编号ID: ${id}）`,
          targetUser: ''
        });
      } catch (e) {
        console.error('下发处理生命周期日志写入失败:', e && e.message ? e.message : e);
      }
    }
    // 接收人标记为已读时：1) 同步把接收人自己的下发通知置为已读；2) 给下发人插一条"已读回执"通知
    if (isRecipient && readVal === 1) {
      try {
        await pool.execute('UPDATE notifications SET isRead = 1 WHERE relatedType = ? AND relatedId = ? AND userId = ?', ['distributed', id, record.targetUser]);
      } catch (e) { /* 通知同步失败不影响主流程 */ }
      // 已读回执：仅在 未读→已读 跳变时插，避免重复；且不给自己下发回执（自下发）
      if (record.read === 0 && record.distributedBy && record.distributedBy !== record.targetUser) {
        try {
          let detail = {};
          try { detail = record.detail ? JSON.parse(record.detail) : {}; } catch {}
          const appTypeCn = APP_TYPE_CN[record.applicationType] || record.applicationType;
          const title = detail.title || detail.meetingTitle || `${appTypeCn}申请`;
          await createNotification(pool, {
            userId: record.distributedBy,
            title: '下发已读回执',
            content: `${record.targetUser} 已读您下发的${appTypeCn}「${title}」`,
            type: 'distributed_read',
            relatedId: parseInt(record.applicationId) || 0,
            relatedType: record.applicationType
          });
        } catch (e) {
          console.error('已读回执通知创建失败:', e.message);
        }
      }
    }
    await createOperationLog(pool, {
      username: me,
      action: 'update',
      module: 'distribute',
      targetId: id,
      targetName: `下发记录ID: ${id}`,
      detail: `标记下发记录已读状态: ${readVal === 1 ? '已读' : '未读'}`,
      beforeValue: { 已读状态: record.read === 1 ? '已读' : '未读' },
      afterValue: { 已读状态: readVal === 1 ? '已读' : '未读' },
      ipAddress: req.ip
    });
    res.json({ success: true, message: readVal === 1 ? '已标记为已读' : '已标记为未读' });
  } catch (error) {
    console.error('标记下发已读失败:', error);
    res.status(500).json({ success: false, message: '标记下发已读失败' });
  }
});

// 添加下发记录
router.post('/distributed-records', async (req, res) => {
  const { pool } = req.app.locals;
  await ensureSchema(pool);
  const username = getOperator(req);
  try {
    const { applicationId, applicationType, applicant, distributedBy, targetUser, comment, status, detail } = req.body;

    console.log('收到下发记录请求:', req.body);

    if (!applicationId || !applicationType || !applicant || !distributedBy || !targetUser) {
      return res.status(400).json({
        success: false,
        message: '缺少必填字段',
        required: ['applicationId', 'applicationType', 'applicant', 'distributedBy', 'targetUser'],
        received: { applicationId, applicationType, applicant, distributedBy, targetUser }
      });
    }

    // 检查是否已下发给该用户（需同时匹配类型，避免不同业务表 id 撞车误判重复）
    const [existing] = await pool.execute(
      'SELECT id FROM distributed_records WHERE applicationId = ? AND applicationType = ? AND targetUser = ?',
      [applicationId, applicationType, targetUser]
    );
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: `该记录已下发给 ${targetUser}，不能重复下发`
      });
    }

    // 不允许将申请下发给申请人本人：审批结果已通过审批通知告知，无需重复下发，避免混淆
    if (targetUser === applicant) {
      return res.status(400).json({
        success: false,
        message: '不能将申请下发给申请人本人'
      });
    }

    const [result] = await pool.execute(
      'INSERT INTO distributed_records (applicationId, applicationType, applicant, distributedBy, targetUser, comment, status, detail, approver, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())',
      [applicationId, applicationType, applicant, distributedBy, targetUser, comment || '', status || '待处理', detail || '', req.body.approver || '']
    );

    console.log('下发记录添加成功, ID:', result.insertId);

    // 写入审批生命周期日志：下发动作（知会/交办），作为证据链一环
    await appendApprovalLog(pool, {
      applicationType, applicationId, actor: distributedBy, actorRole: '审批人',
      action: 'distribute', fromStatus: '', toStatus: '', targetUser, comment: comment || ''
    });

    try {
      // 将英文申请类型映射为对应中文，避免消息中心出现 "leave申请" 等英文
      const appTypeCn = APP_TYPE_CN[applicationType] || applicationType;
      let detailObj = {};
      try { detailObj = detail ? JSON.parse(detail) : {}; } catch { detailObj = {}; }

      // 会议类：从 meetings 表补强完整信息，让消息中心内容更丰富
      let meetingExtra = {};
      if (applicationType === 'meeting') {
        try {
          const [[mtg]] = await pool.execute(
            'SELECT title, meetingDate, meetingTime, location, participants, agenda FROM meetings WHERE id = ?',
            [applicationId]
          );
          if (mtg) {
            meetingExtra = {
              title: detailObj.title || mtg.title || '',
              meetingDate: detailObj.meetingDate || mtg.meetingDate || '',
              meetingTime: detailObj.meetingTime || mtg.meetingTime || '',
              location: detailObj.location || mtg.location || '',
              participants: detailObj.participants || mtg.participants || '',
              agenda: detailObj.agenda || mtg.agenda || ''
            };
          }
        } catch (e) {
          console.error('会议下发通知补强失败:', e.message);
        }
      }

      // 回查原申请审批结果，让通知明确指向具体申请，避免用户误以为是其他待办
      let approvalResultCn = '';
      try {
        approvalResultCn = mapStatusToCn(await getApplicationStatus(pool, applicationType, applicationId));
      } catch (e) { /* 回查失败不影响通知 */ }

      const titleText = detailObj.title || meetingExtra.title || '';
      let content = `${distributedBy} 将${applicant}的${appTypeCn}申请`;
      if (titleText) content += `「${titleText}」`;
      content += `（#${applicationId}）`;
      if (approvalResultCn) content += `（${approvalResultCn}）`;
      content += `下发给您，请查看处理`;
      if (applicationType === 'meeting' && (meetingExtra.meetingDate || meetingExtra.location)) {
        const parts = [];
        if (meetingExtra.meetingDate) parts.push(`日期：${meetingExtra.meetingDate}`);
        if (meetingExtra.meetingTime) parts.push(`时间：${meetingExtra.meetingTime}`);
        if (meetingExtra.location) parts.push(`地点：${meetingExtra.location}`);
        if (meetingExtra.participants) parts.push(`参会人员：${meetingExtra.participants}`);
        if (meetingExtra.agenda) parts.push(`会议议程：${meetingExtra.agenda}`);
        if (parts.length) content += '。' + parts.join('；');
      }

      await createNotification(pool, {
        userId: targetUser,
        title: '申请已下发给您',
        content,
        type: 'approval',
        relatedId: result.insertId,
        relatedType: 'distributed'
      });
    } catch (e) {
      console.error('下发通知创建失败:', e.message);
    }

    await createOperationLog(pool, {
      username,
      action: 'create',
      module: 'distribute',
      targetId: result.insertId,
      targetName: `${applicationType}-${applicationId}`,
      detail: `创建下发记录: ${applicationType}(${applicationId}) -> ${targetUser}`,
      afterValue: { 申请ID: applicationId, 申请类型: applicationType, 申请人: applicant, 下发人: distributedBy, 接收人: targetUser, 状态: status || '待处理' },
      ipAddress: req.ip
    });

    res.json({ success: true, message: '下发记录添加成功', data: { id: result.insertId } });
  } catch (error) {
    console.error('添加下发记录失败:', error);
    res.status(500).json({ success: false, message: '添加下发记录失败' });
  }
});

// 更新下发记录
router.put('/distributed-records/:id', async (req, res) => {
  const { pool } = req.app.locals;
  const username = getOperator(req);
  try {
    const { id } = req.params;
    const { status, comment, processComment } = req.body;
    const beforeValue = await getRecordBefore(pool, 'distributed_records', id, { status: 1, comment: 1, processComment: 1 });
    const updates = [];
    const params = [];

    if (status !== undefined) {
      updates.push('status = ?');
      params.push(status);
    }
    if (comment !== undefined) {
      updates.push('comment = ?');
      params.push(comment);
    }
    if (processComment !== undefined) {
      updates.push('processComment = ?');
      params.push(processComment);
    }

    updates.push('updatedAt = NOW()');

    params.push(id);

    const sql = `UPDATE distributed_records SET ${updates.join(', ')} WHERE id = ?`;
    await pool.execute(sql, params);

    await createOperationLog(pool, {
      username,
      action: 'update',
      module: 'distribute',
      targetId: id,
      targetName: `下发记录ID: ${id}`,
      detail: `更新下发记录 ID: ${id}, 状态: ${status || '无变化'}`,
      ipAddress: req.ip
    });

    await logDataChange(pool, {
      module: 'distribute', username, targetId: id, targetName: `下发记录ID: ${id}`,
      beforeValue, afterValue: { status: status ?? beforeValue?.status ?? null, comment: comment ?? beforeValue?.comment ?? null, processComment: processComment ?? beforeValue?.processComment ?? null },
      ipAddress: req.ip
    });

    res.json({ success: true, message: '下发记录更新成功' });
  } catch (error) {
    console.error('更新下发记录失败:', error);
    res.status(500).json({ success: false, message: '更新下发记录失败' });
  }
});

export default router;
