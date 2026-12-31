import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import xlsx from 'xlsx';
import { createOperationLog, getOperator, getRecordBefore, logDataChange, createNotification } from '../utils/audit.js';
import { captureSnapshot, recordDeletion, resolveModule } from '../utils/recycleBin.js';
import { check, firstError, checkTextField } from '../utils/validate.js';
import { hasCapability } from '../utils/roleCapabilities.js';
const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const upload = multer({ dest: path.join(__dirname, '../../uploads/temp') });

// 列自愈：确保 customers 表存在扩展字段（负责人/公海私海/下次跟进/提醒标记/来源）
let customerColsEnsured = false;
async function ensureCustomerColumns(pool) {
  if (customerColsEnsured) return;
  try {
    const [rows] = await pool.execute('SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?', ['customers']);
    const existing = new Set(rows.map(r => r.COLUMN_NAME));
    const need = {
      source: "ALTER TABLE customers ADD COLUMN `source` VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '来源：销售漏斗/手动录入'",
      owner: "ALTER TABLE customers ADD COLUMN `owner` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '' COMMENT '负责人（私海归属，空表示公海）'",
      pool_status: "ALTER TABLE customers ADD COLUMN `pool_status` VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT 'private' COMMENT '公海/私海：public/private'",
      next_followup_at: "ALTER TABLE customers ADD COLUMN `next_followup_at` DATETIME DEFAULT NULL COMMENT '下次跟进时间'",
      followup_reminded: "ALTER TABLE customers ADD COLUMN `followup_reminded` TINYINT(1) DEFAULT 0 COMMENT '是否已生成跟进提醒，避免重复提醒'",
      is_deleted: "ALTER TABLE customers ADD COLUMN `is_deleted` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '软删除标记（0=未删，1=已删）'",
      archived_at: "ALTER TABLE customers ADD COLUMN `archived_at` DATETIME DEFAULT NULL COMMENT '放弃跟进时间'",
      archive_reason: "ALTER TABLE customers ADD COLUMN `archive_reason` VARCHAR(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '' COMMENT '放弃跟进原因'",
      status_changed_at: "ALTER TABLE customers ADD COLUMN `status_changed_at` DATETIME DEFAULT NULL COMMENT '最近一次状态变更时间'"
    };
    for (const [col, ddl] of Object.entries(need)) {
      if (!existing.has(col)) {
        await pool.execute(ddl);
        console.log('[ensureCustomerColumns] customers 补列', col);
      }
    }
    // 状态流水表自愈：迁移未执行时也能保证归档/复活不报错
    await pool.execute(`CREATE TABLE IF NOT EXISTS customer_status_logs (
      id INT NOT NULL AUTO_INCREMENT,
      customer_id INT NOT NULL,
      from_status VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      to_status VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
      action VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
      reason VARCHAR(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      operator VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id), KEY idx_csl_customer_id (customer_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='客户状态变更流水'`);
    customerColsEnsured = true;
  } catch (e) {
    console.error('[ensureCustomerColumns] 失败(不影响主流程):', e.message);
  }
}

function currentUser(req) {
  return req.user?.name || getOperator(req) || '';
}
function isManager(req) {
const role = req.user?.roleName || req.user?.role || '';
const username = req.user?.name || req.user?.username || '';
return hasCapability('manageCustomer', role, username) || req.user?.isAdmin === true;
}

const CUSTOMER_FIELDS = ['name', 'contact', 'phone', 'email', 'address', 'tags', 'status', 'owner', 'pool_status', 'source', 'next_followup_at'];

// 客户生命周期状态（新枚举）。历史值 活跃/意向/沉默/流失/成交 保留兼容、不批量改写。
const LIFECYCLE = { ACTIVE: '跟进中', PAUSED: '暂缓', ARCHIVED: '已放弃', DEAL: '已成交' };
// 「已成交」筛选同时命中历史「成交」，避免老客户被漏掉
function statusCondition(status, params) {
  if (status === LIFECYCLE.DEAL) { params.push(LIFECYCLE.DEAL, '成交'); return 'status IN (?, ?)'; }
  params.push(status);
  return 'status = ?';
}
function nowStr() { return new Date().toISOString().replace('T', ' ').replace('Z', ''); }

async function writeStatusLog(pool, { customerId, fromStatus, toStatus, action, reason, operator }) {
  try {
    await pool.execute(
      'INSERT INTO customer_status_logs (customer_id, from_status, to_status, action, reason, operator, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [customerId, fromStatus || '', toStatus || '', action, String(reason || '').slice(0, 500), operator || '', nowStr()]
    );
  } catch (e) { console.error('[customer-status] 写状态流水失败:', e.message); }
}

// 状态流转统一处理：归档补齐字段并释放公海；复活清空归档标记；普通流转只记时间。
// 调用方负责先更新 status，本函数只维护附加字段与流水，避免覆盖状态值。
async function applyLifecycleTransition(pool, { id, fromStatus, toStatus, reason = '', operator = '', source = '手动' }) {
  const at = nowStr();
  const note = String(reason || '').trim();
  const fullReason = `${source}${note ? '：' + note : ''}`.slice(0, 500);
  if (toStatus === LIFECYCLE.ARCHIVED && fromStatus !== LIFECYCLE.ARCHIVED) {
    await pool.execute(
      "UPDATE customers SET pool_status = 'public', owner = '', archived_at = ?, archive_reason = ?, status_changed_at = ?, next_followup_at = NULL, followup_reminded = 0 WHERE id = ?",
      [at, String(reason || '').slice(0, 500), at, id]
    );
    await writeStatusLog(pool, { customerId: id, fromStatus, toStatus, action: 'archive', reason: fullReason, operator });
    return 'archive';
  }
  if (fromStatus === LIFECYCLE.ARCHIVED && toStatus !== LIFECYCLE.ARCHIVED) {
    await pool.execute("UPDATE customers SET archived_at = NULL, archive_reason = '', status_changed_at = ? WHERE id = ?", [at, id]);
    await writeStatusLog(pool, { customerId: id, fromStatus, toStatus, action: 'reactivate', reason: fullReason, operator });
    return 'reactivate';
  }
  if (fromStatus !== toStatus) {
    await pool.execute('UPDATE customers SET status_changed_at = ? WHERE id = ?', [at, id]);
    await writeStatusLog(pool, { customerId: id, fromStatus, toStatus, action: 'status_change', reason: fullReason, operator });
    return 'status_change';
  }
  return 'none';
}

// 供销售四表「成功/放弃 = 放弃」单向联动复用；按客户 ID 归档，重复调用幂等
async function archiveCustomerById(pool, { id, reason = '', operator = '', source = '销售四表' }) {
  const [rows] = await pool.execute('SELECT id, status FROM customers WHERE id = ? AND is_deleted = 0', [id]);
  if (!rows.length) return { changed: false, message: '客户不存在' };
  const fromStatus = rows[0].status || '';
  if (fromStatus === LIFECYCLE.ARCHIVED) return { changed: false, message: '该客户已放弃跟进', customerId: id };
  await pool.execute('UPDATE customers SET status = ? WHERE id = ?', [LIFECYCLE.ARCHIVED, id]);
  await applyLifecycleTransition(pool, { id, fromStatus, toStatus: LIFECYCLE.ARCHIVED, reason, operator, source });
  return { changed: true, customerId: id, fromStatus, message: '已放弃跟进' };
}

// 列表（支持 关键词/标签/公海私海/负责人/状态/归档 筛选）
router.get('/customers', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureCustomerColumns(pool);
    const keyword = req.query.keyword || '';
    const tag = req.query.tag || '';
    const poolFilter = req.query.pool || ''; // ''=全部, public=公海, private=私海
    const owner = req.query.owner || '';
    const status = req.query.status || '';
    const archived = req.query.archived === '1'; // 归档页签：只看已放弃客户
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 20));

    const where = [];
    const params = [];
    where.push('is_deleted = 0'); // 软删除过滤：已删客户不出现在列表
    // 默认隐藏已放弃客户，避免列表被历史放弃客户淹没；归档页签单独查看
    where.push(archived ? "status = '已放弃'" : "(status IS NULL OR status <> '已放弃')");
    if (keyword) {
      where.push('(name LIKE ? OR contact LIKE ? OR phone LIKE ?)');
      params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    }
    if (tag) { where.push('(tags LIKE ?)'); params.push(`%${tag}%`); }
    if (poolFilter === 'public') where.push("pool_status = 'public'");
    else if (poolFilter === 'private') where.push("pool_status = 'private'");
    if (owner) { where.push('owner = ?'); params.push(owner); }
    if (status) where.push(statusCondition(status, params));

    const whereStr = where.length ? ' WHERE ' + where.join(' AND ') : '';
    const [countResult] = await pool.execute('SELECT COUNT(*) AS total FROM customers' + whereStr, params);
    const total = countResult[0].total;
    const offset = (page - 1) * pageSize;
    const [customers] = await pool.execute(
      'SELECT * FROM customers' + whereStr + ` ORDER BY createdAt DESC LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );
    res.json({ success: true, data: { list: customers, total, page, pageSize } });
  } catch (error) {
    console.error('获取客户数据失败:', error);
    res.status(500).json({ success: false, message: '获取客户数据失败' });
  }
});

router.post('/customers', async (req, res) => {
  const { pool } = req.app.locals;
  const { name, contact, phone, email, address, tags, status, owner, pool_status, next_followup_at, source } = req.body;
const vErr = firstError(
check.cnText(name, '客户名称', { min: 2, max: 100 }),
check.cnName(contact, '联系人', { required: false, max: 20 }),
check.mobile(phone, '电话'),
check.email(email, '邮箱'),
check.strOptional(address, '地址', 255),
check.strOptional(tags, '标签', 200)
);
  if (vErr) return res.status(400).json({ success: false, message: vErr });
  try {
    await ensureCustomerColumns(pool);
    const ps = pool_status === 'public' ? 'public' : 'private';
    const own = ps === 'public' ? '' : (owner || currentUser(req));
    const [result] = await pool.execute(
      'INSERT INTO customers (name, contact, phone, email, address, tags, status, owner, pool_status, source, next_followup_at, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [name, contact, phone, email, address, tags, status, own, ps, source ?? null, next_followup_at || null, new Date().toISOString().replace('T', ' ').replace('Z', '')]
    );
    await pool.execute('UPDATE customers SET status_changed_at = ? WHERE id = ?', [nowStr(), result.insertId]);
    await writeStatusLog(pool, { customerId: result.insertId, fromStatus: '', toStatus: status || '', action: 'status_change', reason: '新建客户', operator: getOperator(req) });
    await createOperationLog(pool, {
      username: getOperator(req),
      action: 'create',
      module: 'customer',
      targetName: `客户: ${name}`,
      detail: `新增客户: ${name}`,
      afterValue: { 客户名称: name, 联系人: contact ?? null, 电话: phone ?? null, 状态: status ?? null, 负责人: own, 公私海: ps }
    });
    res.json({ success: true, message: '客户添加成功', id: result.insertId });
  } catch (error) {
    res.status(500).json({ success: false, message: '添加客户失败' });
  }
});

router.put('/customers/:id', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { name, contact, phone, email, address, tags, status, owner, pool_status, next_followup_at } = req.body;
const vErr = firstError(
check.cnText(name, '客户名称', { required: false, min: 2, max: 100 }),
check.cnName(contact, '联系人', { required: false, max: 20 }),
check.mobile(phone, '电话'),
check.email(email, '邮箱'),
check.strOptional(address, '地址', 255),
check.strOptional(tags, '标签', 200)
);
  if (vErr) return res.status(400).json({ success: false, message: vErr });
  try {
    await ensureCustomerColumns(pool);
    const user = currentUser(req);
    const beforeValue = await getRecordBefore(pool, 'customers', id, { name: 1, contact: 1, phone: 1, email: 1, address: 1, tags: 1, status: 1, owner: 1, pool_status: 1, next_followup_at: 1 });
    const ps = pool_status ? (pool_status === 'public' ? 'public' : 'private') : undefined;
    const sets = ['name = ?', 'contact = ?', 'phone = ?', 'email = ?', 'address = ?', 'tags = ?', 'status = ?'];
    const values = [name, contact, phone, email, address, tags, status];
    if (ps) {
      sets.push('pool_status = ?');
      values.push(ps);
      const newOwner = ps === 'public' ? '' : (owner || currentUser(req));
      if (owner && String(owner).trim() && beforeValue && beforeValue.owner && String(owner).trim() !== beforeValue.owner && beforeValue.owner !== user) {
        return res.status(403).json({ success: false, message: '无权修改该客户负责人' });
      }
      sets.push('owner = ?');
      values.push(newOwner);
    }
    if ('source' in req.body) { sets.push('source = ?'); values.push(req.body.source ?? null); }
    if (next_followup_at !== undefined) { sets.push('next_followup_at = ?'); values.push(next_followup_at || null); sets.push('followup_reminded = 0'); }
    values.push(id);
    await pool.execute(`UPDATE customers SET ${sets.join(', ')} WHERE id = ?`, values);
    // 客户生命周期：编辑状态同样走统一流转，保证归档字段与流水不缺
    if (beforeValue && status !== undefined && status !== beforeValue.status) {
      await applyLifecycleTransition(pool, { id, fromStatus: beforeValue.status || '', toStatus: status, operator: getOperator(req), source: '状态编辑' });
    }
    // 方案B：客户改名时同步成交用户表的客户名单（保持双向绑定一致）
    if (name && beforeValue && beforeValue.name && name !== beforeValue.name) {
      try {
        await pool.execute('UPDATE sales_deal_customers SET customer_name = ? WHERE customerId = ? AND is_deleted = 0', [name, id]);
      } catch (e) { console.error('同步成交用户客户名单失败:', e.message); }
    }
    await createOperationLog(pool, {
      username: getOperator(req),
      action: 'update',
      module: 'customer',
      targetName: `客户: ${name}`,
      detail: `更新客户: ${name} (ID: ${id})`
    });
    await logDataChange(pool, {
      module: 'customer', username: getOperator(req), targetId: id, targetName: `客户: ${name}`,
      beforeValue, afterValue: { name, contact, phone, email, address, tags, status }, ipAddress: req.ip
    });
    res.json({ success: true, message: '客户更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '更新客户失败' });
  }
});

router.delete('/customers/:id', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const user = currentUser(req);
  try {
    const [rows] = await pool.execute('SELECT name, owner, is_deleted FROM customers WHERE id = ?', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '客户不存在' });
    if (rows[0].is_deleted) return res.status(400).json({ success: false, message: '该客户已删除' });
    // 仅客户对应的负责人可以删除
    if (rows[0].owner !== user) return res.status(403).json({ success: false, message: '你没有该权限' });
    // 方案B 保护：客户若已关联成交用户或成交项目，禁止删除（避免脏数据/悬空引用）
    const [dealLinks] = await pool.execute('SELECT COUNT(*) AS c FROM sales_deal_customers WHERE customerId = ? AND is_deleted = 0', [id]);
    const [projLinks] = await pool.execute('SELECT COUNT(*) AS c FROM closing_projects WHERE customerId = ? AND (is_deleted = 0 OR is_deleted IS NULL)', [id]);
    if ((dealLinks[0] && dealLinks[0].c > 0) || (projLinks[0] && projLinks[0].c > 0)) {
      return res.status(400).json({ success: false, message: '该客户已关联成交数据，请先解除关联后再删除' });
    }
    // 软删除：仅打标记，不做物理删除
    const snap = await captureSnapshot(pool, resolveModule('customer'), id);
    await pool.execute('UPDATE customers SET is_deleted = 1 WHERE id = ?', [id]);
    await recordDeletion(pool, req, { module: 'customer', recordId: id, snapshot: snap });
    await createOperationLog(pool, {
      username: getOperator(req),
      action: 'delete',
      module: 'customer',
      targetName: `客户: ${rows[0].name}`,
      detail: `软删除客户: ${rows[0].name} (ID: ${id})`,
      beforeValue: { 客户名称: rows[0].name, 负责人: rows[0].owner },
      afterValue: null
    });
    res.json({ success: true, message: '客户删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '删除客户失败' });
  }
});

// 生命周期操作权限：与列表「编辑」按钮一致（经理/管理员 或 公海 或 本人私海）
function canManageCustomer(req, row) {
  const user = currentUser(req);
  return isManager(req) || row.pool_status === 'public' || (row.owner && row.owner === user);
}

// 放弃跟进：状态→已放弃，释放公海、清空负责人与下次跟进时间，并写状态流水
router.post('/customers/:id/archive', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { reason = '' } = req.body || {};
  try {
    await ensureCustomerColumns(pool);
    const [rows] = await pool.execute('SELECT id, name, status, pool_status, owner FROM customers WHERE id = ? AND is_deleted = 0', [id]);
    if (!rows.length) return res.status(404).json({ success: false, message: '客户不存在' });
    if (!canManageCustomer(req, rows[0])) return res.status(403).json({ success: false, message: '你没有该权限' });
    if (rows[0].status === LIFECYCLE.ARCHIVED) return res.status(400).json({ success: false, message: '该客户已放弃跟进' });
    await pool.execute('UPDATE customers SET status = ? WHERE id = ?', [LIFECYCLE.ARCHIVED, id]);
    await applyLifecycleTransition(pool, { id, fromStatus: rows[0].status || '', toStatus: LIFECYCLE.ARCHIVED, reason, operator: getOperator(req), source: '手动放弃' });
    await createOperationLog(pool, {
      username: getOperator(req), action: 'archive', module: 'customer',
      targetName: `客户: ${rows[0].name}`, detail: `放弃跟进客户 ${rows[0].name}，原因：${String(reason || '未填写').slice(0, 200)}`,
      beforeValue: { 客户名称: rows[0].name, 状态: rows[0].status, 公私海: rows[0].pool_status, 负责人: rows[0].owner },
      afterValue: { 状态: LIFECYCLE.ARCHIVED }
    });
    res.json({ success: true, message: '已放弃跟进，客户已释放到公海' });
  } catch (error) {
    console.error('放弃跟进失败:', error);
    res.status(500).json({ success: false, message: '放弃跟进失败' });
  }
});

// 重新跟进：状态→跟进中，清空归档标记并写状态流水；可同时设置下次跟进时间
router.post('/customers/:id/reactivate', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { next_followup_at = null, reason = '' } = req.body || {};
  try {
    await ensureCustomerColumns(pool);
    const [rows] = await pool.execute('SELECT id, name, status, pool_status, owner FROM customers WHERE id = ? AND is_deleted = 0', [id]);
    if (!rows.length) return res.status(404).json({ success: false, message: '客户不存在' });
    if (!canManageCustomer(req, rows[0])) return res.status(403).json({ success: false, message: '你没有该权限' });
    if (rows[0].status !== LIFECYCLE.ARCHIVED) return res.status(400).json({ success: false, message: '该客户未处于已放弃状态' });
    await pool.execute('UPDATE customers SET status = ? WHERE id = ?', [LIFECYCLE.ACTIVE, id]);
    await applyLifecycleTransition(pool, { id, fromStatus: rows[0].status, toStatus: LIFECYCLE.ACTIVE, reason, operator: getOperator(req), source: '重新跟进' });
    if (next_followup_at) {
      await pool.execute('UPDATE customers SET next_followup_at = ?, followup_reminded = 0 WHERE id = ?', [next_followup_at, id]);
    }
    await createOperationLog(pool, {
      username: getOperator(req), action: 'reactivate', module: 'customer',
      targetName: `客户: ${rows[0].name}`, detail: `重新跟进客户 ${rows[0].name}，状态恢复为跟进中`,
      beforeValue: { 客户名称: rows[0].name, 状态: rows[0].status },
      afterValue: { 状态: LIFECYCLE.ACTIVE, 下次跟进时间: next_followup_at ?? null }
    });
    res.json({ success: true, message: '已重新跟进，状态恢复为跟进中' });
  } catch (error) {
    console.error('重新跟进失败:', error);
    res.status(500).json({ success: false, message: '重新跟进失败' });
  }
});

// 状态时间线（放弃/复活/状态流转全留痕）
router.get('/customers/:id/status-logs', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureCustomerColumns(pool);
    const [rows] = await pool.execute(
      'SELECT id, from_status, to_status, action, reason, operator, created_at FROM customer_status_logs WHERE customer_id = ? ORDER BY id DESC LIMIT 100',
      [req.params.id]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('获取客户状态流水失败:', error);
    res.status(500).json({ success: false, message: '获取状态流水失败' });
  }
});

// 公海私海：认领（公海→本人私海）
router.post('/customers/:id/claim', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const user = currentUser(req);
  if (!user) return res.status(401).json({ success: false, message: '未登录' });
  try {
    const [rows] = await pool.execute('SELECT id, name, pool_status, owner FROM customers WHERE id = ? AND is_deleted = 0', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '客户不存在' });
    if (rows[0].pool_status === 'private') return res.status(400).json({ success: false, message: '该客户已在私海' });
    await pool.execute("UPDATE customers SET pool_status = 'private', owner = ?, followup_reminded = 0 WHERE id = ?", [user, id]);
    await createOperationLog(pool, { username: getOperator(req), action: 'claim', module: 'customer', targetName: `客户: ${rows[0].name}`, detail: `${user} 认领客户 ${rows[0].name}`, beforeValue: { 客户名称: rows[0].name, 公私海: rows[0].pool_status, 负责人: rows[0].owner }, afterValue: { 公私海: 'private', 负责人: user } });
    res.json({ success: true, message: '认领成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '认领失败' });
  }
});

// 公海私海：释放（私海→公海，仅负责人或经理）
router.post('/customers/:id/release', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const user = currentUser(req);
  if (!user) return res.status(401).json({ success: false, message: '未登录' });
  try {
    const [rows] = await pool.execute('SELECT id, name, pool_status, owner FROM customers WHERE id = ? AND is_deleted = 0', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '客户不存在' });
    if (rows[0].pool_status !== 'private') return res.status(400).json({ success: false, message: '该客户已在公海' });
    if (rows[0].owner !== user) return res.status(403).json({ success: false, message: '你没有该权限' });
    await pool.execute("UPDATE customers SET pool_status = 'public', owner = '' WHERE id = ?", [id]);
    await createOperationLog(pool, { username: getOperator(req), action: 'release', module: 'customer', targetName: `客户: ${rows[0].name}`, detail: `${user} 释放客户 ${rows[0].name} 到公海`, beforeValue: { 客户名称: rows[0].name, 公私海: rows[0].pool_status, 负责人: rows[0].owner }, afterValue: { 公私海: 'public', 负责人: '' } });
    res.json({ success: true, message: '已释放到公海' });
  } catch (error) {
    res.status(500).json({ success: false, message: '释放失败' });
  }
});

// 公海私海：分配（经理将私海客户指派给某负责人）
router.post('/customers/:id/assign', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { owner } = req.body;
  if (!isManager(req)) return res.status(403).json({ success: false, message: '无权限' });
  if (!owner || !String(owner).trim()) return res.status(400).json({ success: false, message: '请指定负责人' });
  try {
    const [rows] = await pool.execute('SELECT id, name, pool_status FROM customers WHERE id = ? AND is_deleted = 0', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '客户不存在' });
    if (rows[0].pool_status !== 'public') return res.status(400).json({ success: false, message: '请先由负责人释放到公海' });
    await pool.execute("UPDATE customers SET owner = ?, pool_status = 'private', followup_reminded = 0 WHERE id = ?", [String(owner).trim(), id]);
    await createOperationLog(pool, { username: getOperator(req), action: 'assign', module: 'customer', targetName: `客户: ${rows[0].name}`, detail: `分配给 ${owner}`, beforeValue: { 客户名称: rows[0].name, 公私海: rows[0].pool_status }, afterValue: { 负责人: String(owner).trim(), 公私海: 'private' } });
    res.json({ success: true, message: '分配成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '分配失败' });
  }
});

// 跟进提醒：设置下次跟进时间
router.put('/customers/:id/followup', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { next_followup_at } = req.body;
  try {
    await ensureCustomerColumns(pool);
    const [rows] = await pool.execute('SELECT id, name FROM customers WHERE id = ?', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '客户不存在' });
    await pool.execute('UPDATE customers SET next_followup_at = ?, followup_reminded = 0 WHERE id = ?', [next_followup_at || null, id]);
    res.json({ success: true, message: '已更新跟进时间' });
  } catch (error) {
    res.status(500).json({ success: false, message: '更新失败' });
  }
});

// 跟进提醒：获取到期/超期客户，并幂等生成通知（进消息中心）
router.get('/customers/followup-reminders', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureCustomerColumns(pool);
    const [rows] = await pool.execute(
      "SELECT * FROM customers WHERE is_deleted = 0 AND next_followup_at IS NOT NULL AND pool_status = 'private' AND (status IS NULL OR status <> '已放弃') AND next_followup_at <= DATE_ADD(NOW(), INTERVAL 3 DAY) ORDER BY next_followup_at ASC"
    );
    const now = new Date();
    const list = rows.map(r => ({
      id: r.id, name: r.name, owner: r.owner, next_followup_at: r.next_followup_at,
      overdue: new Date(r.next_followup_at) < now
    }));
    // 幂等生成通知：仅对未提醒过的记录提醒一次
    for (const r of rows) {
      if (r.followup_reminded) continue;
      const overdue = new Date(r.next_followup_at) < now;
      const title = overdue ? '客户跟进已超期' : '客户跟进即将到期';
      const content = `客户「${r.name}」的跟进时间 ${r.next_followup_at} ${overdue ? '已超期' : '即将到期'}，请及时处理。`;
      try {
        await createNotification(pool, { userId: r.owner, title, content, type: 'customer_followup', relatedId: r.id, relatedType: 'customer' });
        await pool.execute('UPDATE customers SET followup_reminded = 1 WHERE id = ?', [r.id]);
      } catch (e) { console.error('生成跟进提醒通知失败:', e.message); }
    }
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: '获取提醒失败' });
  }
});

// 标签筛选项（去重聚合）
router.get('/customers/tags', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const [rows] = await pool.execute('SELECT tags FROM customers WHERE is_deleted = 0 AND tags IS NOT NULL AND tags <> ""');
    const set = new Set();
    for (const r of rows) {
      String(r.tags).split(',').map(t => t.trim()).filter(Boolean).forEach(t => set.add(t));
    }
    res.json({ success: true, data: [...set] });
  } catch (error) {
    res.status(500).json({ success: false, message: '获取标签失败' });
  }
});

// 导出 Excel（中文表头，应用当前筛选）
router.get('/customers/export', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureCustomerColumns(pool);
    const keyword = req.query.keyword || '';
    const tag = req.query.tag || '';
    const poolFilter = req.query.pool || '';
    const owner = req.query.owner || '';
    const status = req.query.status || '';
    const archived = req.query.archived === '1';
    const where = [];
    const params = [];
    where.push('is_deleted = 0'); // 软删除过滤：导出不含已删客户
    where.push(archived ? "status = '已放弃'" : "(status IS NULL OR status <> '已放弃')");
    if (keyword) { where.push('(name LIKE ? OR contact LIKE ? OR phone LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`); }
    if (tag) { where.push('(tags LIKE ?)'); params.push(`%${tag}%`); }
    if (poolFilter === 'public') where.push("pool_status = 'public'");
    else if (poolFilter === 'private') where.push("pool_status = 'private'");
    if (owner) { where.push('owner = ?'); params.push(owner); }
    if (status) where.push(statusCondition(status, params));
    const whereStr = where.length ? ' WHERE ' + where.join(' AND ') : '';
    const [rows] = await pool.execute('SELECT * FROM customers' + whereStr + ' ORDER BY createdAt DESC', params);
    const data = rows.map(r => ({
      '客户名称': r.name,
      '联系人': r.contact,
      '联系电话': r.phone,
      '邮箱': r.email,
      '地址': r.address,
      '标签': r.tags,
      '状态': r.status,
      '负责人': r.owner || '',
      '公海/私海': (r.pool_status === 'public' ? '公海' : '私海'),
      '下次跟进时间': r.next_followup_at || '',
      '来源': r.source || '',
      '放弃时间': r.archived_at || '',
      '放弃原因': r.archive_reason || '',
      '创建时间': r.createdAt
    }));
    const ws = xlsx.utils.json_to_sheet(data.length ? data : [{ '客户名称': '', '联系人': '', '联系电话': '', '邮箱': '', '地址': '', '标签': '', '状态': '', '负责人': '', '公海/私海': '', '下次跟进时间': '', '来源': '', '放弃时间': '', '放弃原因': '', '创建时间': '' }]);
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, ws, '客户管理');
    const buf = xlsx.write(wb, { bookType: 'xlsx', type: 'buffer' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const exportName = encodeURIComponent(`客户导出_${new Date().toISOString().slice(0, 10)}.xlsx`);
    res.setHeader('Content-Disposition', `attachment; filename="customers_export.xlsx"; filename*=UTF-8''${exportName}`);
    res.send(buf);
  } catch (error) {
    console.error('导出客户失败:', error);
    res.status(500).json({ success: false, message: '导出失败' });
  }
});

// 下载导入模板
router.get('/customers/template', (req, res) => {
  const data = [{ '客户名称': '示例客户', '联系人': '张三', '联系电话': '13800000001', '邮箱': 'zhangsan@example.com', '地址': '内蒙古乌兰察布市', '标签': '重点,A类', '状态': '活跃', '负责人': '', '公海/私海': '私海', '下次跟进时间': '2026-11-01 10:00:00' }];
  const ws = xlsx.utils.json_to_sheet(data);
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, ws, '客户导入模板');
  const buf = xlsx.write(wb, { bookType: 'xlsx', type: 'buffer' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const templateName = encodeURIComponent('客户导入模板.xlsx');
  res.setHeader('Content-Disposition', `attachment; filename="customers_import_template.xlsx"; filename*=UTF-8''${templateName}`);
  res.send(buf);
});

// 导入 Excel（服务端解析，列名模糊匹配）
router.post('/customers/import', upload.single('file'), async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureCustomerColumns(pool);
    if (!req.file) return res.status(400).json({ success: false, message: '请上传 Excel 文件' });
    const user = currentUser(req);
    const workbook = xlsx.readFile(req.file.path);
    const rawData = xlsx.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: '' });
    let headerRow = null, headerIndex = -1;
    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      const nonEmpty = row.filter(c => c && c.toString().trim()).length;
      if (nonEmpty >= 3 && !row.some(c => c.toString().startsWith('__EMPTY'))) { headerRow = row; headerIndex = i; break; }
    }
    if (!headerRow) return res.status(400).json({ success: false, message: '未找到有效列名行' });
    const headers = headerRow.map(h => h.toString().trim());
    const clean = (s) => s.replace(/[\s\u00A0\u2000-\u200F\u2028-\u202F\uFEFF]+/g, '');
    const matchCol = (names) => {
      for (const raw of headers) {
        const t = clean(raw);
        for (const n of names) if (t.includes(n) || n.includes(t)) return raw;
      }
      return null;
    };
    const cols = {
      name: matchCol(['客户名称', '客户名', '名称']),
      contact: matchCol(['联系人', '姓名']),
      phone: matchCol(['联系电话', '电话', '手机']),
      email: matchCol(['邮箱', '邮件']),
      address: matchCol(['地址']),
      tags: matchCol(['标签']),
      status: matchCol(['状态']),
      owner: matchCol(['负责人', '归属人', 'owner']),
      pool: matchCol(['公海', '私海', '池']),
      next: matchCol(['下次跟进', '跟进时间', '计划跟进'])
    };
    if (!cols.name) return res.status(400).json({ success: false, message: '找不到「客户名称」列' });
    let imported = 0;
    for (let i = headerIndex + 1; i < rawData.length; i++) {
      const row = rawData[i];
      if (!row.some(c => c && c.toString().trim())) continue;
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = row[idx] !== undefined ? row[idx] : ''; });
      const name = cols.name ? String(obj[cols.name]).trim() : '';
      if (!name) continue;
      const poolStatus = cols.pool && /公海/.test(String(obj[cols.pool])) ? 'public' : 'private';
      const owner = poolStatus === 'public' ? '' : (cols.owner ? String(obj[cols.owner]).trim() : (user || ''));
      await pool.execute(
        'INSERT INTO customers (name, contact, phone, email, address, tags, status, owner, pool_status, source, next_followup_at, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          name,
          cols.contact ? String(obj[cols.contact]).trim() : '',
          cols.phone ? String(obj[cols.phone]).trim() : '',
          cols.email ? String(obj[cols.email]).trim() : '',
          cols.address ? String(obj[cols.address]).trim() : '',
          cols.tags ? String(obj[cols.tags]).trim() : '',
          cols.status ? String(obj[cols.status]).trim() : '活跃',
          owner, poolStatus, '导入',
          cols.next ? String(obj[cols.next]).trim() || null : null,
          new Date().toISOString().replace('T', ' ').replace('Z', '')
        ]
      );
      imported++;
    }
    await createOperationLog(pool, { username: getOperator(req), action: 'import', module: 'customer', targetName: '客户导入', detail: `导入客户 ${imported} 条` });
    res.json({ success: true, message: `导入成功：${imported} 条`, data: { imported } });
  } catch (error) {
    console.error('导入客户失败:', error);
    res.status(500).json({ success: false, message: '导入失败' });
  }
});

router.get('/customer-activities/:customerId', async (req, res) => {
  const { pool } = req.app.locals;
  const { customerId } = req.params;
  try {
    const [activities] = await pool.execute('SELECT * FROM customer_activities WHERE customerId = ?', [customerId]);
    res.json({ success: true, data: activities });
  } catch (error) {
    res.status(500).json({ success: false, message: '获取客户跟进记录失败' });
  }
});

// 客户管理 ↔ 销售漏斗 双向关联：按客户名称反查其漏斗记录（意向 / 重点 / 成交）
router.get('/customers/funnel-link', async (req, res) => {
  const { pool } = req.app.locals;
  const { name } = req.query;
  if (!name) return res.json({ success: true, data: [] });
  try {
    const tables = [
      { table: 'sales_intention_funnel', stage: '意向' },
      { table: 'sales_key_funnel', stage: '重点' },
      { table: 'sales_deal_customers', stage: '成交' }
    ];
    const out = [];
    for (const { table, stage } of tables) {
      try {
      const [rows] = await pool.execute(
        `SELECT id, customer_name, contact, phone, owner, progress_percent, sales_status, success_or_giveup, contract_amount, actual_amount, report_month FROM \`${table}\` WHERE TRIM(customer_name) = ? AND is_deleted = 0 ORDER BY created_at DESC`,
        [String(name).trim()]
      );
      for (const r of rows) {
        out.push({
          stage,
          table,
          id: r.id,
          customerName: r.customer_name,
          contact: r.contact,
          phone: r.phone,
          owner: r.owner,
          progress: r.progress_percent,
          salesStatus: r.sales_status,
          successOrGiveup: r.success_or_giveup,
          contractAmount: r.contract_amount,
          actualAmount: r.actual_amount,
          reportMonth: r.report_month
        });
      }
      } catch (e) {
        console.error('funnel-link 表查询失败(' + table + '):', e.message);
      }
    }
    res.json({ success: true, data: out });
  } catch (error) {
    res.status(500).json({ success: false, message: '获取关联漏斗失败' });
  }
});

// 方案A：客户管理 → 大项目进展 只做「按需手动创建」，不做反向自动建骨架。
// 按客户名去空格精确判重；新建时只写骨架字段，并带出该客户未删除的历史拜访。
router.post('/customers/:id/create-project', async (req, res) => {
  const { pool } = req.app.locals;
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ success: false, message: '客户编号无效' });
  try {
    const [rows] = await pool.execute('SELECT id, name, owner, is_deleted FROM customers WHERE id = ?', [id]);
    if (!rows.length || rows[0].is_deleted) return res.status(404).json({ success: false, message: '客户不存在' });
    const name = String(rows[0].name || '').trim();
    if (!name) return res.status(400).json({ success: false, message: '客户名称为空' });

    const [exist] = await pool.execute(
      'SELECT id FROM sales_project_analysis WHERE TRIM(customer_name) = ? AND is_deleted = 0 LIMIT 1', [name]
    );
    if (exist.length) {
      return res.json({ success: true, created: false, analysisId: exist[0].id, message: '该客户已有大项目进展记录' });
    }

    const operator = currentUser(req);
    const today = new Date().toISOString().slice(0, 10);
    const [r] = await pool.execute(
      'INSERT INTO sales_project_analysis (customer_name, report_date, project_owner, report_month, created_by) VALUES (?, ?, ?, ?, ?)',
      [name, today, rows[0].owner || operator, today.slice(0, 7), operator]
    );

    const [visits] = await pool.execute(
      'SELECT id, visitDate, visitContent, nextPlan FROM visit_records WHERE TRIM(customerName) = ? AND is_deleted = 0 ORDER BY visitDate DESC, id DESC',
      [name]
    );
    let seq = 1;
    for (const v of visits) {
      await pool.execute(
        'INSERT INTO sales_project_visit_records (analysis_id, seq, visit_time, communication_record, next_strategy, source_visit_id) VALUES (?, ?, ?, ?, ?, ?)',
        [r.insertId, seq++, v.visitDate || '', v.visitContent || '', v.nextPlan || '', v.id]
      );
    }

    try {
      await createOperationLog(pool, {
        userId: req.user?.id || null, username: operator, action: 'create', module: 'customer',
        targetId: id, targetName: name,
        detail: `从客户管理创建大项目进展(id=${r.insertId})，带出拜访记录 ${visits.length} 条`,
        afterValue: { 客户名称: name, 客户ID: id, 项目ID: r.insertId, 带出拜访记录数: visits.length },
        ipAddress: req.ip || null
      });
    } catch (e) { console.error('创建大项目进展写审计日志失败:', e.message); }

    return res.json({ success: true, created: true, analysisId: r.insertId, visitCount: visits.length, message: '已创建大项目进展记录' });
  } catch (e) {
    console.error('从客户管理创建大项目进展失败:', e);
    return res.status(500).json({ success: false, message: '创建失败: ' + e.message });
  }
});

// 单条客户详情：供客户管理深链 / 跨模块下钻（方案D）
// 注意：注册在全部 /customers/* 静态路由之后，避免 :id 抢匹配
router.get('/customers/:id', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  if (!/^\d+$/.test(String(id))) return res.status(400).json({ success: false, message: '客户ID格式错误' });
  try {
    await ensureCustomerColumns(pool);
    const [rows] = await pool.execute('SELECT * FROM customers WHERE id = ? AND is_deleted = 0', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '客户不存在' });
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('获取客户详情失败:', error);
    res.status(500).json({ success: false, message: '获取客户详情失败' });
  }
});

router.get('/customer-activities/by-town/:townId', async (req, res) => {
  const { pool } = req.app.locals;
  const { townId } = req.params;
  try {
    const [activities] = await pool.execute(
      'SELECT ca.* FROM customer_activities ca JOIN customers c ON ca.customerId = c.id WHERE c.id = ?',
      [townId]
    );
    res.json({ success: true, data: activities });
  } catch (error) {
    res.status(500).json({ success: false, data: [] });
  }
});

router.post('/customer-activities', async (req, res) => {
  const { pool } = req.app.locals;
  const { customerId, content, followUpMethod, followUpTime } = req.body;
  try {
    await pool.execute(
      'INSERT INTO customer_activities (customerId, content, followUpMethod, followUpTime, createdAt) VALUES (?, ?, ?, ?, ?)',
      [customerId, content, followUpMethod, followUpTime, new Date().toISOString().replace('T', ' ').replace('Z', '')]
    );
    res.json({ success: true, message: '跟进记录添加成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '添加跟进记录失败' });
  }
});

export { ensureCustomerColumns, archiveCustomerById, LIFECYCLE };
export default router;
