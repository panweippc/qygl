import express from 'express';
import { createOperationLog, getOperator, getRecordBefore } from '../utils/audit.js';
import { parsePagination } from '../utils/pagination.js';
const router = express.Router();

function escapeId(val) {
  return Number(val);
}

// 获取用户通知列表（分页）
router.get('/notifications', async (req, res) => {
  const { pool } = req.app.locals;
  const { userId, page = 1, pageSize = 20, unreadOnly } = req.query;
  if (!userId) return res.fail('缺少用户ID');
  try {
const { page: pg, pageSize: limit, offset } = parsePagination(req.query, { defaultSize: 20 });
    const unreadFilter = unreadOnly === '1' ? 'AND n.isRead = 0' : '';
    const [list] = await pool.query(
      `SELECT n.*, dr.applicationType AS applicationType FROM notifications n LEFT JOIN distributed_records dr ON n.relatedType = 'distributed' AND dr.id = n.relatedId WHERE n.userId = ? ${unreadFilter} ORDER BY n.createdAt DESC LIMIT ${limit} OFFSET ${offset}`,
      [userId]
    );
    const totalSql = unreadOnly === '1'
      ? 'SELECT COUNT(*) as total FROM notifications WHERE userId = ? AND isRead = 0'
      : 'SELECT COUNT(*) as total FROM notifications WHERE userId = ?';
    const [[{ total }]] = await pool.query(totalSql, [userId]);
    res.success({ list, total, page: pg, pageSize: limit });
  } catch (error) {
    console.error('获取通知失败:', error);
    res.fail('获取通知失败');
  }
});

// 获取未读通知数量
router.get('/notifications/unread-count', async (req, res) => {
  const { pool } = req.app.locals;
  const { userId } = req.query;
  if (!userId) return res.fail('缺少用户ID');
  try {
    const [[{ count }]] = await pool.execute(
      'SELECT COUNT(*) as count FROM notifications WHERE userId = ? AND isRead = 0',
      [userId]
    );
    res.success({ count });
  } catch (error) {
    console.error('获取未读数量失败:', error);
    res.fail('获取未读数量失败');
  }
});

// 标记单条通知为已读
router.put('/notifications/:id/read', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const username = getOperator(req);
  try {
    const __auditBefore = await getRecordBefore(pool, 'notifications', id);
    await pool.execute('UPDATE notifications SET isRead = 1 WHERE id = ?', [id]);
    await createOperationLog(pool, {
      username,
      action: 'update',
      module: 'notification',
      targetId: id,
      targetName: `通知ID: ${id}`,
      detail: `标记通知已读 ID: ${id}`,
      beforeValue: __auditBefore,
      afterValue: { 已读状态: '已读' },
      ipAddress: req.ip
    });
    res.success(null, '已标记为已读');
  } catch (error) {
    console.error('标记已读失败:', error);
    res.fail('标记已读失败');
  }
});

// 标记全部为已读
router.put('/notifications/read-all', async (req, res) => {
  const { pool } = req.app.locals;
  const { userId } = req.body;
  const username = getOperator(req);
  if (!userId) return res.fail('缺少用户ID');
  try {
    await pool.execute('UPDATE notifications SET isRead = 1 WHERE userId = ?', [userId]);
    await createOperationLog(pool, {
      userId,
      username,
      action: 'update',
      module: 'notification',
      targetId: userId,
      targetName: `用户ID: ${userId}`,
      detail: '全部标记为已读',
      beforeValue: null,
      afterValue: { 已读状态: '全部已读' },
      ipAddress: req.ip
    });
    res.success(null, '全部标记为已读');
  } catch (error) {
    console.error('标记全部已读失败:', error);
    res.fail('标记全部已读失败');
  }
});

// 删除通知
router.delete('/notifications/:id', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const username = getOperator(req);
  try {
    const __auditBefore = await getRecordBefore(pool, 'notifications', id);
    await pool.execute('DELETE FROM notifications WHERE id = ?', [id]);
    await createOperationLog(pool, {
      username,
      action: 'delete',
      module: 'notification',
      targetId: id,
      targetName: `通知ID: ${id}`,
      detail: `删除通知 ID: ${id}`,
      beforeValue: __auditBefore,
      afterValue: null,
      ipAddress: req.ip
    });
    res.success(null, '通知已删除');
  } catch (error) {
    console.error('删除通知失败:', error);
    res.fail('删除通知失败');
  }
});

export default router;
