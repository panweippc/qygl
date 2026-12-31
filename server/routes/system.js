import express from 'express';
import { createOperationLog, getOperator, getRecordBefore } from '../utils/audit.js';
import { requireRole } from '../middleware/auth.js';
import verifyAdminPassword from '../middleware/verifyAdminPassword.js';
import { check, firstError } from '../utils/validate.js';
const router = express.Router();

// 系统管理接口仅限管理员/总经理等管理角色
const ADMIN_ROLES = ['系统管理员', '总经理'];

// 资料中心菜单已在 server.js 启动迁移中合并为单条 /resource-center，
// 这里不再需要「旧名称统一显示为资料中心」的映射 hack。

// 获取所有角色
router.get('/roles', requireRole(...ADMIN_ROLES), async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const [roles] = await pool.execute('SELECT * FROM roles ORDER BY id');
    res.json({ success: true, data: roles });
  } catch (error) {
    console.error('获取角色列表失败:', error);
    res.status(500).json({ success: false, message: '获取角色列表失败' });
  }
});

// 获取单个角色
router.get('/roles/:id', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  try {
    const [roles] = await pool.execute('SELECT * FROM roles WHERE id = ?', [id]);
    if (roles.length === 0) {
      return res.status(404).json({ success: false, message: '角色不存在' });
    }
    res.json({ success: true, data: roles[0] });
  } catch (error) {
    console.error('获取角色失败:', error);
    res.status(500).json({ success: false, message: '获取角色失败' });
  }
});

// 创建角色
router.post('/roles', requireRole(...ADMIN_ROLES), verifyAdminPassword, async (req, res) => {
  const { pool } = req.app.locals;
  const { name, code, description, status } = req.body;
  try {
if (!name || !code) {
return res.status(400).json({ success: false, message: '角色名称和编码不能为空' });
}
const vErr = firstError(
check.cnText(name, '角色名称', { min: 2, max: 50 }),
check.code(code, '角色编码', { max: 64, space: true }),
check.strOptional(description, '角色说明', 200)
);
if (vErr) return res.status(400).json({ success: false, message: vErr });

    const [existingRoles] = await pool.execute('SELECT * FROM roles WHERE code = ?', [code]);
    if (existingRoles.length > 0) {
      return res.status(400).json({ success: false, message: '角色编码已存在' });
    }

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const [result] = await pool.execute(
      'INSERT INTO roles (name, code, description, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
      [name, code, description || '', status || '启用', now, now]
    );
    const operator = getOperator(req);
    createOperationLog(pool, { userId: null, username: operator, action: 'create', module: 'system', targetId: result.insertId, targetName: name, detail: `创建角色: ${name}`, afterValue: { 角色名称: name, 编码: code, 描述: description || '', 状态: status || '启用' }, ipAddress: req.ip });
    res.json({ success: true, message: '角色创建成功', data: { id: result.insertId } });
  } catch (error) {
    console.error('创建角色失败:', error);
    res.status(500).json({ success: false, message: '创建角色失败' });
  }
});

// 更新角色
router.put('/roles/:id', requireRole(...ADMIN_ROLES), async (req, res) => {
const { pool } = req.app.locals;
const { id } = req.params;
const { name, code, description, status } = req.body;
const vErr = firstError(
check.cnText(name, '角色名称', { required: false, min: 2, max: 50 }),
check.code(code, '角色编码', { required: false, max: 64, space: true }),
check.strOptional(description, '角色说明', 200)
);
if (vErr) return res.status(400).json({ success: false, message: vErr });
try {
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const newStatus = status || '启用';

    // 联动：若角色从"启用"变为"禁用"，将该角色下所有用户的 tokenVersion+1，使其已登录会话立即失效
    const [[oldRole]] = await pool.query('SELECT status FROM roles WHERE id = ?', [id]);
    const wasEnabled = oldRole && oldRole.status !== '禁用';
    const nowDisabled = newStatus === '禁用';
    if (wasEnabled && nowDisabled) {
      // 找出该角色下所有关联用户（通过 employees.roleId 关联 users.username），并使其 token 失效
      await pool.execute(
        `UPDATE users u
         JOIN employees e ON u.username = e.name
         SET u.tokenVersion = u.tokenVersion + 1
         WHERE e.roleId = ?`,
        [id]
      );
    }

    const __auditBefore = await getRecordBefore(pool, 'roles', id);
    await pool.execute(
      'UPDATE roles SET name = ?, code = ?, description = ?, status = ?, updatedAt = ? WHERE id = ?',
      [name, code, description || '', newStatus, now, id]
    );
    const operator = getOperator(req);
    if (wasEnabled && nowDisabled) {
      createOperationLog(pool, { userId: null, username: operator, action: 'disable_role', module: 'system', targetId: id, targetName: name, detail: `禁用角色「${name}」，该角色下所有用户的登录会话已强制失效`, ipAddress: req.ip });
    } else {
      createOperationLog(pool, { userId: null, username: operator, action: 'update', module: 'system', targetId: id, targetName: name, detail: `更新角色: ${name}`, beforeValue: __auditBefore, afterValue: { 角色名称: name, 编码: code, 描述: description || '', 状态: newStatus }, ipAddress: req.ip });
    }
    res.json({ success: true, message: '角色更新成功' });
  } catch (error) {
    console.error('更新角色失败:', error);
    res.status(500).json({ success: false, message: '更新角色失败' });
  }
});

// 删除角色
router.delete('/roles/:id', requireRole(...ADMIN_ROLES), verifyAdminPassword, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    console.log(`开始删除角色 ID: ${id}`);

    const __auditBefore = await getRecordBefore(pool, 'roles', id);
    const [permResult] = await connection.execute('DELETE FROM role_permissions WHERE roleId = ?', [id]);
    console.log(`删除权限记录: ${permResult.affectedRows} 条`);

    const [roleResult] = await connection.execute('DELETE FROM roles WHERE id = ?', [id]);
    console.log(`删除角色: ${roleResult.affectedRows} 条`);

    await connection.commit();
    console.log('事务提交成功');
    const operator = getOperator(req);
    createOperationLog(pool, { userId: null, username: operator, action: 'delete', module: 'system', targetId: id, targetName: `角色ID: ${id}`, detail: `删除角色 ID: ${id}`, beforeValue: __auditBefore, afterValue: null, ipAddress: req.ip });
    res.json({ success: true, message: '角色删除成功' });
  } catch (error) {
    await connection.rollback();
    console.error('删除角色失败:', error);
    console.error('错误详情:', error.message);
    console.error('错误码:', error.code);
    console.error('SQL状态:', error.sqlState);
    res.status(500).json({ success: false, message: '删除角色失败' });
  } finally {
    connection.release();
  }
});

// 获取所有菜单（树形结构）
router.get('/menus', requireRole(...ADMIN_ROLES), async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const [menus] = await pool.execute('SELECT * FROM menus ORDER BY sort, id');

    const buildTree = (menus, parentId = 0) => {
      return menus
        .filter(menu => menu.parentId === parentId)
        .map(menu => ({
          ...menu,
          children: buildTree(menus, menu.id)
        }));
    };

    const menuTree = buildTree(menus);
    res.json({ success: true, data: menuTree });
  } catch (error) {
    console.error('获取菜单列表失败:', error);
    res.status(500).json({ success: false, message: '获取菜单列表失败' });
  }
});

// 获取单个菜单
router.get('/menus/:id', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  try {
    const [menus] = await pool.execute('SELECT * FROM menus WHERE id = ?', [id]);
    if (menus.length === 0) {
      return res.status(404).json({ success: false, message: '菜单不存在' });
    }
    res.json({ success: true, data: menus[0] });
  } catch (error) {
    console.error('获取菜单失败:', error);
    res.status(500).json({ success: false, message: '获取菜单失败' });
  }
});

// 创建菜单
router.post('/menus', requireRole(...ADMIN_ROLES), async (req, res) => {
const { pool } = req.app.locals;
const { parentId, name, path, component, icon, sort, status } = req.body;
const vErr = firstError(
check.cnText(name, '菜单名称', { min: 2, max: 50 }),
check.code(path, '菜单路径', { required: false, slash: true, max: 200 })
);
if (vErr) return res.status(400).json({ success: false, message: vErr });
try {
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const [result] = await pool.execute(
      'INSERT INTO menus (parentId, name, path, component, icon, sort, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [parentId || 0, name, path, component || '', icon || '', sort || 0, status || '启用', now, now]
    );
    const operator = getOperator(req);
    createOperationLog(pool, { userId: null, username: operator, action: 'create', module: 'system', targetId: result.insertId, targetName: name, detail: `创建菜单: ${name}`, afterValue: { 菜单名称: name, 路径: path, 组件: component || '', 父菜单ID: parentId || 0, 状态: status || '启用' }, ipAddress: req.ip });
    res.json({ success: true, message: '菜单创建成功', data: { id: result.insertId } });
  } catch (error) {
    console.error('创建菜单失败:', error);
    res.status(500).json({ success: false, message: '创建菜单失败' });
  }
});

// 更新菜单
router.put('/menus/:id', requireRole(...ADMIN_ROLES), async (req, res) => {
const { pool } = req.app.locals;
const { id } = req.params;
const { parentId, name, path, component, icon, sort, status } = req.body;
const vErr = firstError(
check.cnText(name, '菜单名称', { required: false, min: 2, max: 50 }),
check.code(path, '菜单路径', { required: false, slash: true, max: 200 })
);
if (vErr) return res.status(400).json({ success: false, message: vErr });
try {
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const __auditBefore = await getRecordBefore(pool, 'menus', id);
    await pool.execute(
      'UPDATE menus SET parentId = ?, name = ?, path = ?, component = ?, icon = ?, sort = ?, status = ?, updatedAt = ? WHERE id = ?',
      [parentId || 0, name, path, component || '', icon || '', sort || 0, status || '启用', now, id]
    );
    const operator = getOperator(req);
    createOperationLog(pool, { userId: null, username: operator, action: 'update', module: 'system', targetId: id, targetName: name, detail: `更新菜单: ${name}`, beforeValue: __auditBefore, afterValue: { 菜单名称: name, 路径: path, 组件: component || '', 父菜单ID: parentId || 0, 状态: status || '启用' }, ipAddress: req.ip });
    res.json({ success: true, message: '菜单更新成功' });
  } catch (error) {
    console.error('更新菜单失败:', error);
    res.status(500).json({ success: false, message: '更新菜单失败' });
  }
});

// 删除菜单
router.delete('/menus/:id', requireRole(...ADMIN_ROLES), verifyAdminPassword, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  try {
    const __auditBefore = await getRecordBefore(pool, 'menus', id);
    await pool.execute('DELETE FROM menus WHERE parentId = ?', [id]);
    await pool.execute('DELETE FROM menus WHERE id = ?', [id]);
    const operator = getOperator(req);
    createOperationLog(pool, { userId: null, username: operator, action: 'delete', module: 'system', targetId: id, targetName: `菜单ID: ${id}`, detail: `删除菜单 ID: ${id}`, beforeValue: __auditBefore, afterValue: null, ipAddress: req.ip });
    res.json({ success: true, message: '菜单删除成功' });
  } catch (error) {
    console.error('删除菜单失败:', error);
    res.status(500).json({ success: false, message: '删除菜单失败' });
  }
});

// 获取角色的权限
router.get('/roles/:roleId/permissions', async (req, res) => {
  const { pool } = req.app.locals;
  const { roleId } = req.params;
  try {
    const [permissions] = await pool.execute(
      'SELECT menuId FROM role_permissions WHERE roleId = ?',
      [roleId]
    );
    res.json({ success: true, data: permissions.map(p => p.menuId) });
  } catch (error) {
    console.error('获取角色权限失败:', error);
    res.status(500).json({ success: false, message: '获取角色权限失败' });
  }
});

// 获取角色的按钮权限
router.get('/roles/:roleId/button-permissions', requireRole(...ADMIN_ROLES), async (req, res) => {
  const { pool } = req.app.locals;
  const { roleId } = req.params;
  try {
    const [permissions] = await pool.execute(
      'SELECT menuId, buttonKey FROM role_button_permissions WHERE roleId = ?',
      [roleId]
    );
    const grouped = {};
    permissions.forEach(p => {
      if (!grouped[p.menuId]) grouped[p.menuId] = [];
      grouped[p.menuId].push(p.buttonKey);
    });
    res.json({ success: true, data: grouped });
  } catch (error) {
    console.error('获取角色按钮权限失败:', error);
    res.status(500).json({ success: false, message: '获取角色按钮权限失败' });
  }
});

// 分配角色按钮权限
router.post('/roles/:roleId/button-permissions', requireRole(...ADMIN_ROLES), verifyAdminPassword, async (req, res) => {
  const { pool } = req.app.locals;
  const { roleId } = req.params;
  const { permissions } = req.body; // { menuId: ['btn_add', 'btn_edit', ...] }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [__auditBeforeRows] = await connection.execute('SELECT menuId, buttonKey FROM role_button_permissions WHERE roleId = ?', [roleId]);
    const __auditBefore = __auditBeforeRows.length > 0 ? __auditBeforeRows : null;
    await connection.execute('DELETE FROM role_button_permissions WHERE roleId = ?', [roleId]);

    if (permissions && typeof permissions === 'object') {
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      for (const menuIdStr of Object.keys(permissions)) {
        const menuId = parseInt(menuIdStr);
        const buttons = permissions[menuIdStr];
        if (Array.isArray(buttons)) {
          for (const buttonKey of buttons) {
            await connection.execute(
              'INSERT INTO role_button_permissions (roleId, menuId, buttonKey, createdAt) VALUES (?, ?, ?, ?)',
              [roleId, menuId, buttonKey, now]
            );
          }
        }
      }
    }

    await connection.commit();
    const btnOperator = getOperator(req);
    createOperationLog(pool, { userId: String(req.user?.id || ''), username: btnOperator, action: 'update', module: 'system', targetId: roleId, targetName: `角色ID: ${roleId}`, detail: `分配按钮权限`, beforeValue: __auditBefore, afterValue: permissions && typeof permissions === 'object' ? permissions : null, ipAddress: req.ip });
    res.json({ success: true, message: '按钮权限分配成功' });
  } catch (error) {
    await connection.rollback();
    console.error('分配按钮权限失败:', error);
    res.status(500).json({ success: false, message: '分配按钮权限失败' });
  } finally {
    connection.release();
  }
});

// 分配角色权限
router.post('/roles/:roleId/permissions', requireRole(...ADMIN_ROLES), async (req, res) => {
  const { pool } = req.app.locals;
  const { roleId } = req.params;
  const { menuIds } = req.body;
  console.log(`[权限保存] 收到请求: roleId=${roleId}, menuIds数量=${menuIds?.length || 0}, menuIds=${JSON.stringify(menuIds)}`);
  const connection = await pool.getConnection();
  try {
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await connection.beginTransaction();

    const [__auditBeforeRows] = await connection.execute('SELECT menuId FROM role_permissions WHERE roleId = ?', [roleId]);
    const __auditBefore = __auditBeforeRows.length > 0 ? __auditBeforeRows : null;
    const [delResult] = await connection.execute('DELETE FROM role_permissions WHERE roleId = ?', [roleId]);
    console.log(`[权限保存] 删除角色 ${roleId} 的旧权限: ${delResult.affectedRows} 条`);

    if (menuIds && menuIds.length > 0) {
      for (const menuId of menuIds) {
        await connection.execute(
          'INSERT INTO role_permissions (roleId, menuId, createdAt) VALUES (?, ?, ?)',
          [roleId, menuId, now]
        );
      }
      console.log(`[权限保存] 插入 ${menuIds.length} 条新权限`);
    }

    await connection.commit();
    
    // 验证保存结果
    const [verify] = await connection.execute('SELECT COUNT(*) as cnt FROM role_permissions WHERE roleId = ?', [roleId]);
    console.log(`[权限保存] 保存完成，角色 ${roleId} 现有 ${verify[0].cnt} 条权限`);
    
    const operator = getOperator(req);
    createOperationLog(pool, { userId: null, username: operator, action: 'update', module: 'system', targetId: roleId, targetName: `角色ID: ${roleId}`, detail: `分配角色权限`, beforeValue: __auditBefore, afterValue: menuIds && menuIds.length > 0 ? menuIds : null, ipAddress: req.ip });
    res.json({ success: true, message: '权限分配成功' });
  } catch (error) {
    await connection.rollback();
    console.error('分配权限失败:', error);
    res.status(500).json({ success: false, message: '分配权限失败' });
  } finally {
    connection.release();
  }
});

export default router;
