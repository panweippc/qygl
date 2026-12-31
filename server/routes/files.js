import express from 'express';
import { createOperationLog } from '../utils/audit.js';
import { requireRole, requireOwnerOrRole, isBuiltinAdmin } from '../middleware/auth.js';
import { getResourceIdentity, getCategoryCreator, canManageCategoryContent } from '../utils/resourcePerm.js';
import { captureSnapshot, recordDeletion, resolveModule } from '../utils/recycleBin.js';
import { verifyPassword } from '../utils/security.js';
import { CAPABILITY_ROLES } from '../utils/roleCapabilities.js';
const router = express.Router();

// 本地时间格式（与 MySQL NOW() / audit.js nowStr 一致，避免 toISOString 落 UTC 少 8 小时）
const nowLocalStr = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

// 分类删除权限白名单：统一走角色能力表（创建人本人或分类管理角色可删）
const CATEGORY_MANAGER_ROLES = CAPABILITY_ROLES.manageCategory;

// 取分类创建人（供 requireOwnerOrRole 比对）
const getCategoryOwner = async (pool, req) => {
  const [rows] = await pool.execute('SELECT createdBy FROM file_categories WHERE id = ?', [req.params.id]);
  return rows.length > 0 ? rows[0].createdBy : null;
};

// 判断当前登录用户是否为文件上传者本人
const isOwner = (req, uploaderId, uploaderName) => {
  const me = req.user?.name || req.user?.username || '';
  if (me && (String(uploaderName) === me)) return true;
  if (me && uploaderId != null && String(req.user?.id) === String(uploaderId)) return true;
  return false;
};

router.get('/file-categories', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const [categories] = await pool.execute('SELECT * FROM file_categories');
    res.json({ success: true, data: categories });
  } catch (error) {
    res.status(500).json({ success: false, message: '获取文件分类失败' });
  }
});

router.post('/file-categories', requireRole(), async (req, res) => {
  const { pool } = req.app.locals;
  const { name, description, owner, is_shared } = req.body;
  const username = req.user?.name || req.user?.username || '系统';
  const createdBy = req.user?.name || req.user?.username || '';
  if (!name || !String(name).trim()) {
    return res.status(400).json({ success: false, message: '分类名称不能为空' });
  }
  try {
    // 同名分类校验：分类名全局唯一，已存在则拒绝创建
    const [dup] = await pool.execute('SELECT id FROM file_categories WHERE name = ?', [String(name).trim()]);
    if (dup.length > 0) {
      return res.status(400).json({ success: false, message: '该分类已存在' });
    }
    const [result] = await pool.execute(
      'INSERT INTO file_categories (name, description, owner, createdBy, is_shared, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      [String(name).trim(), description || '', owner || createdBy, createdBy, is_shared ? 1 : 0, nowLocalStr()]
    );
    await createOperationLog(pool, {
      username,
      action: 'create',
      module: 'file',
      targetId: result.insertId,
      targetName: name,
      detail: `创建文件分类: ${name}`,
      ipAddress: req.ip
    });
    res.json({ success: true, message: '文件分类创建成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '创建文件分类失败' });
  }
});

// 删除文件分类（仅创建人本人或管理员可删；会连带删除该分类下的文件，前端已加输入分类名二次确认）
router.delete('/file-categories/:id', requireOwnerOrRole(getCategoryOwner, ...CATEGORY_MANAGER_ROLES), async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const username = req.user?.name || req.user?.username || '系统';
  const { password } = req.body || {};
  try {
    // 密码二次确认：与登录密码比对，避免误删（分类删除会连带清除全部内容且不可恢复）
    const loginName = req.user?.username || req.user?.name || '';
    const [urows] = await pool.execute('SELECT password FROM users WHERE username = ?', [loginName]);
    if (urows.length === 0 || !await verifyPassword(password || '', urows[0].password)) {
      return res.status(403).json({ success: false, message: '密码错误，删除已取消' });
    }
    // 文件真实存在于该分类下，随分类一起删除
    await pool.execute('DELETE FROM files WHERE categoryId = ?', [id]);
    // 文章硬删：删除分类即删除其下全部文章（不可恢复）
    await pool.execute('DELETE FROM knowledge_articles WHERE resourceCategoryId = ?', [id]);
    // 项目信息硬删：按分类名字符串关联，删除分类即删除其下全部项目信息（不可恢复）
    await pool.execute('DELETE FROM category_projects WHERE category_name = (SELECT name FROM file_categories WHERE id = ?)', [id]);
    await pool.execute('DELETE FROM file_categories WHERE id = ?', [id]);
    await createOperationLog(pool, {
      username,
      action: 'delete',
      module: 'file',
      targetId: id,
      targetName: `文件分类ID: ${id}`,
      detail: `删除文件分类 ID: ${id}（含文件、文章、项目信息）`,
      ipAddress: req.ip
    });
    res.json({ success: true, message: '文件分类删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '删除文件分类失败' });
  }
});

// 编辑文件分类（仅创建人本人或管理员可编辑；改名时同步更新项目信息按分类名关联的行，避免项目掉入「未分类」）
router.put('/file-categories/:id', requireOwnerOrRole(getCategoryOwner, ...CATEGORY_MANAGER_ROLES), async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { name, description, owner, is_shared } = req.body;
  const username = req.user?.name || req.user?.username || '系统';
  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: '分类名称不能为空' });
  }
  try {
    const [oldRows] = await pool.execute('SELECT name FROM file_categories WHERE id = ?', [id]);
    if (oldRows.length === 0) {
      return res.status(404).json({ success: false, message: '分类不存在' });
    }
    const oldName = oldRows[0].name;
    const newName = name.trim();
    // 改名重名校验：排除自身后仍存在同名分类则拒绝
    const [dup] = await pool.execute('SELECT id FROM file_categories WHERE name = ? AND id <> ?', [newName, id]);
    if (dup.length > 0) {
      return res.status(400).json({ success: false, message: '该分类已存在' });
    }
    let updateSql = 'UPDATE file_categories SET name = ?, description = ?';
    const updateVals = [newName, description || ''];
    if (owner !== undefined) { updateSql += ', owner = ?'; updateVals.push(owner || ''); }
    if (is_shared !== undefined) { updateSql += ', is_shared = ?'; updateVals.push(is_shared ? 1 : 0); }
    updateSql += ' WHERE id = ?';
    updateVals.push(id);
    await pool.execute(updateSql, updateVals);
    // 项目信息按 category_name 字符串关联，改名需同步
    await pool.execute('UPDATE category_projects SET category_name = ? WHERE category_name = ?', [newName, oldName]);
    await createOperationLog(pool, {
      username,
      action: 'update',
      module: 'file',
      targetId: id,
      targetName: newName,
      detail: `编辑文件分类: ${oldName} -> ${newName}`,
      ipAddress: req.ip
    });
    res.json({ success: true, message: '文件分类更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '更新文件分类失败' });
  }
});

router.get('/files', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const [files] = await pool.execute(`
      SELECT f.*, fc.name as category,
             COALESCE(NULLIF(f.uploaderName, ''), u.username) as uploaderName
      FROM files f 
      LEFT JOIN file_categories fc ON f.categoryId = fc.id
      LEFT JOIN users u ON f.uploaderId = u.id
      WHERE (f.url IS NULL OR f.url LIKE '/uploads/resources/%' OR f.url NOT LIKE '/uploads/%/%')
    `);
    res.json({ success: true, data: files });
  } catch (error) {
    res.status(500).json({ success: false, message: '获取文件数据失败' });
  }
});

// 资料中心上传记录：复用 operation_logs 留痕，含已被删除的文件，按时间倒序。
// 只取真正的上传动作：upload（upload.js 写入）与 create 中 detail 为「上传文件:」的记录（POST /files 写入），
// 排除同模块的「创建文件分类」等 create 记录。
router.get('/file-upload-logs', async (req, res) => {
  const { pool } = req.app.locals;
  const { categoryId } = req.query;
  try {
    // categoryId 列由 v1.2.127 迁移加入；老库未迁移时降级为不过滤，保持兼容。
    const [[col]] = await pool.query(
      "SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'operation_logs' AND column_name = 'categoryId'"
    );
    const conditions = [`o.module = 'file'`, `(o.action = 'upload' OR (o.action = 'create' AND o.detail LIKE '上传文件:%'))`];
    const params = [];
    if (col?.n) {
      // 未传 categoryId 或 'all' = 全部视图（含历史 NULL）；'null'/'uncategorized' = 未分类；数字 = 指定分类
      const raw = categoryId === undefined || categoryId === '' || categoryId === 'all' ? null : String(categoryId);
      if (raw === 'null' || raw === 'uncategorized') {
        conditions.push('o.categoryId IS NULL');
      } else if (raw !== null && Number.isFinite(Number(raw))) {
        conditions.push('o.categoryId = ?');
        params.push(Number(raw));
      }
    }
    const [rows] = await pool.query(
      `SELECT o.id, o.username, o.action, o.targetId, o.targetName, o.detail, o.createdAt,
              o.categoryId, fc.name AS categoryName
       FROM operation_logs o
       LEFT JOIN file_categories fc ON o.categoryId = fc.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY o.createdAt DESC LIMIT 100`,
      params
    );
    const data = rows.map(r => ({
      ...r,
      username: String(r.username || '').replace(/^emp_/, '').replace(/_\d+$/, '') || '未知'
    }));
    res.json({ success: true, data });
  } catch (error) {
    console.error('获取上传记录失败:', error);
    res.status(500).json({ success: false, message: '获取上传记录失败' });
  }
});

router.post('/files', async (req, res) => {
  const { pool } = req.app.locals;
  const { name, size, type, url, categoryId } = req.body;
  // 上传者身份取自登录态（token），不信任请求体，防止伪造
  const username = req.user?.name || req.user?.username || '系统';
  const uploaderId = req.user?.id || null;
  try {
    // 资料中心权限收紧：非管理员仅可上传到自己创建的分类，未分类仅管理员可传
    if (!(await canManageCategoryContent(pool, req, categoryId || null))) {
      return res.status(403).json({ success: false, message: !categoryId ? '仅分类创建人或管理员可上传文件（请先选择自己创建的资料分类）' : '仅分类创建人或管理员可向该分类上传文件' });
    }
    const [result] = await pool.execute(
      'INSERT INTO files (name, size, type, url, uploaderId, categoryId, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [name, size, type, url, uploaderId, categoryId || null, nowLocalStr()]
    );
    await createOperationLog(pool, {
      userId: uploaderId,
      username,
      action: 'create',
      module: 'file',
      categoryId: categoryId || null,
      targetId: result.insertId,
      targetName: name,
      detail: `上传文件: ${name}`,
      afterValue: { 文件名: name, 分类ID: categoryId ?? null, 大小: size },
      ipAddress: req.ip
    });
    res.json({ success: true, message: '文件上传成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '上传文件失败' });
  }
});

// 批量把多个文件归入/移出某个资料分类
// ⚠️ 必须注册在 /files/:id/category 之前：Express 按注册顺序匹配路由，
//    否则 /files/batch/category 会被 /files/:id/category 抢先捕获（id='batch'），返回 404「文件不存在」。
// 权限收紧：目标分类的创建人或管理员才可归入；移出到「未分类」仅管理员（未分类内容无归属人）
router.put('/files/batch/category', async (req, res) => {
  const { pool } = req.app.locals;
  const { ids, categoryId } = req.body || {};
  const list = Array.isArray(ids) ? ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0) : [];
  if (list.length === 0) {
    return res.status(400).json({ success: false, message: '未选择任何文件' });
  }
  const username = req.user?.name || req.user?.username || '系统';
  const nextCategoryId = categoryId === null || categoryId === '' || categoryId === undefined ? null : Number(categoryId);
  // 统一按目标分类校验：管理员放行；非管理员必须是目标分类创建人（移出分类仅管理员）
  if (!(await canManageCategoryContent(pool, req, nextCategoryId))) {
    return res.status(403).json({ success: false, message: nextCategoryId === null ? '仅管理员可将文件移出分类' : '仅分类创建人或管理员可将文件归入该分类' });
  }
  try {
    for (const id of list) {
      await pool.execute('UPDATE files SET categoryId = ? WHERE id = ?', [nextCategoryId, id]);
    }
    await createOperationLog(pool, {
      username,
      action: 'update',
      module: 'file',
      categoryId: nextCategoryId,
      targetName: `${list.length} 个文件`,
      detail: `批量调整文件分类 -> ${nextCategoryId === null ? '未分类' : '分类ID ' + nextCategoryId}（成功 ${list.length}）`,
      beforeValue: { 文件数: list.length, 目标分类ID: nextCategoryId },
      afterValue: { 已归入: nextCategoryId === null ? '未分类' : '分类ID ' + nextCategoryId, 数量: list.length },
      ipAddress: req.ip
    });
    res.json({
      success: true,
      message: `已归入分类 ${list.length} 个`,
      data: { updated: list.length, skipped: 0 }
    });
  } catch (error) {
    console.error('批量调整文件分类失败:', error);
    res.status(500).json({ success: false, message: '批量调整分类失败' });
  }
});

// 把文件归入/移出某个资料分类（用于「未分类」文件的整理；权限收紧：目标分类创建人或管理员，移出分类仅管理员）
router.put('/files/:id/category', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { categoryId } = req.body;
  const username = req.user?.name || req.user?.username || '系统';
  try {
    const [fileRows] = await pool.execute('SELECT * FROM files WHERE id = ?', [id]);
    if (fileRows.length === 0) {
      return res.status(404).json({ success: false, message: '文件不存在' });
    }
    const file = fileRows[0];
    const nextCategoryId = categoryId === null || categoryId === '' || categoryId === undefined ? null : Number(categoryId);
    if (!(await canManageCategoryContent(pool, req, nextCategoryId))) {
      return res.status(403).json({ success: false, message: nextCategoryId === null ? '仅管理员可将文件移出分类' : '仅分类创建人或管理员可将文件归入该分类' });
    }
    await pool.execute('UPDATE files SET categoryId = ? WHERE id = ?', [nextCategoryId, id]);
    await createOperationLog(pool, {
      username,
      action: 'update',
      module: 'file',
      categoryId: nextCategoryId,
      targetId: id,
      targetName: file.name,
      detail: `调整文件分类: ${file.name} -> ${nextCategoryId === null ? '未分类' : '分类ID ' + nextCategoryId}`,
      beforeValue: { 文件名: file.name, 分类ID: file.categoryId ?? null },
      afterValue: { 文件名: file.name, 分类ID: nextCategoryId },
      ipAddress: req.ip
    });
    res.json({ success: true, message: '分类已更新' });
  } catch (error) {
    console.error('调整文件分类失败:', error);
    res.status(500).json({ success: false, message: '调整文件分类失败' });
  }
});

// 修改文件上传人（仅管理员/总经理/李智鑫等有权限者；上传人由系统按当前登录用户自动记录，普通用户不可改）
router.put('/files/:id/uploader', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { uploaderName } = req.body || {};
  const username = req.user?.name || req.user?.username || '系统';
  const roleName = req.user?.roleName || '';
  const isGM = roleName === '总经理' || roleName === '系统管理员' || isBuiltinAdmin(username);
  if (!isGM) {
    return res.status(403).json({ success: false, message: '无权限修改上传人' });
  }
  if (!uploaderName || !String(uploaderName).trim()) {
    return res.status(400).json({ success: false, message: '上传人姓名不能为空' });
  }
  try {
    const [fileRows] = await pool.execute('SELECT * FROM files WHERE id = ?', [id]);
    if (fileRows.length === 0) {
      return res.status(404).json({ success: false, message: '文件不存在' });
    }
    const newName = String(uploaderName).trim();
    await pool.execute('UPDATE files SET uploaderName = ? WHERE id = ?', [newName, id]);
    await createOperationLog(pool, {
      username,
      action: 'update',
      module: 'file',
      categoryId: fileRows[0].categoryId || null,
      targetId: id,
      targetName: fileRows[0].name,
      detail: `修改上传人 -> ${newName}`,
      ipAddress: req.ip
    });
    res.json({ success: true, message: '上传人已更新' });
  } catch (error) {
    console.error('修改上传人失败:', error);
    res.status(500).json({ success: false, message: '修改上传人失败' });
  }
});

// 批量删除文件（权限与单条删除一致：管理员白名单，或各文件所属资料分类的创建人；无权限条目跳过）
router.post('/files/batch-delete', async (req, res) => {
  const { pool } = req.app.locals;
  const { ids } = req.body || {};
  const list = Array.isArray(ids) ? ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0) : [];
  if (list.length === 0) {
    return res.status(400).json({ success: false, message: '未选择任何文件' });
  }
  const username = req.user?.name || req.user?.username || '系统';
  try {
    const placeholders = list.map(() => '?').join(',');
    const [rows] = await pool.execute(`SELECT * FROM files WHERE id IN (${placeholders})`, list);
    // 逐条校验：管理员放行全部；非管理员仅可删除自己创建分类下的文件
    const allowed = [];
    for (const f of rows) {
      if (await canManageCategoryContent(pool, req, f.categoryId)) allowed.push(f);
    }
    if (allowed.length === 0) {
      return res.status(403).json({ success: false, message: '仅分类创建人或管理员可删除所选文件' });
    }
    const allowedIds = allowed.map(f => f.id);
    const ph2 = allowedIds.map(() => '?').join(',');
    const [result] = await pool.execute(`DELETE FROM files WHERE id IN (${ph2})`, allowedIds);
    await createOperationLog(pool, {
      userId: req.user?.id || null,
      username,
      action: 'delete',
      module: 'file',
      targetName: `${result.affectedRows} 个文件`,
      detail: `批量删除文件 ID: ${allowedIds.join(',')}${rows.length - allowed.length > 0 ? `（跳过无权限 ${rows.length - allowed.length} 个）` : ''}`,
      beforeValue: { 删除文件: allowed.slice(0, 10).map(f => `${f.name}（分类ID:${f.categoryId ?? '未分类'}）`), 数量: result.affectedRows },
      afterValue: null,
      ipAddress: req.ip
    });
    res.json({ success: true, message: `已删除 ${result.affectedRows} 个文件${rows.length - allowed.length > 0 ? `，跳过 ${rows.length - allowed.length} 个（无权限）` : ''}`, data: { deleted: result.affectedRows } });
  } catch (error) {
    console.error('批量删除文件失败:', error);
    res.status(500).json({ success: false, message: '批量删除文件失败' });
  }
});

router.delete('/files/:id', async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const username = req.user?.name || req.user?.username || '系统';
  try {
    // 权限控制：仅管理员/总经理，或文件上传者本人可删除
    const [fileRows] = await pool.execute('SELECT * FROM files WHERE id = ?', [id]);
    if (fileRows.length === 0) {
      return res.status(404).json({ success: false, message: '文件不存在' });
    }
    const file = fileRows[0];
    // 权限收紧：仅管理员白名单，或文件所属资料分类的创建人可删除
    if (!(await canManageCategoryContent(pool, req, file.categoryId))) {
      return res.status(403).json({ success: false, message: '仅分类创建人或管理员可删除该文件' });
    }
    const snap = await captureSnapshot(pool, resolveModule('file'), id);
    await pool.execute('DELETE FROM files WHERE id = ?', [id]);
    await recordDeletion(pool, req, { module: 'file', recordId: id, snapshot: snap });
    await createOperationLog(pool, {
      // 修复：此处原先引用了未定义的 uploaderId，当 token 未携带 id 时会抛 ReferenceError 导致删除失败
      userId: req.user?.id || null,
      username,
      action: 'delete',
      module: 'file',
      categoryId: file.categoryId || null,
      targetId: id,
      targetName: `文件ID: ${id}`,
      detail: `删除文件 ID: ${id}`,
      beforeValue: { 文件名: file.name, 分类ID: file.categoryId ?? null, 上传人: file.uploaderName || null, 大小: file.size },
      afterValue: null,
      ipAddress: req.ip
    });
    res.json({ success: true, message: '文件删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: '删除文件失败' });
  }
});

export default router;
