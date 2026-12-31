/**
 * 更新日志模块
 *
 * 公开端（登录页，无需鉴权）：GET /public/changelogs —— 只读已发布条目，版本号由前端从 /api/health 自动读取。
 * 管理端（登录页隐藏入口，未登录态）：/public/changelog-manage/* —— 管理员在登录页点「维护」角标，
 *   输入管理员账号 + 密码二次验证后维护；不挂菜单、不依赖 token。所有写操作走 operation_logs 留痕。
 *
 * 安全：管理接口虽在 public 白名单，但每个写操作都硬校验「管理员账号 + 密码」，
 *   账号必须查库确认为管理员角色，密码用 bcrypt 比对；非管理员/密码错一律 403。
 *
 * 表结构由 migrations/changelog-v1.2.130.sql 建立，Jenkins 阶段6.8 幂等执行。
 */
import express from 'express';
import { verifyPassword } from '../utils/security.js';
import { createOperationLog } from '../utils/audit.js';
import { isBuiltinAdmin } from '../middleware/auth.js';

const router = express.Router();

const CHANGE_TYPES = ['新增', '优化', '修复', '调整', '运维', '文档', '其他'];
const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const clean = (v) => (v === undefined || v === null ? '' : String(v));

/**
 * 管理员凭据校验（未登录态）：body 带 adminUser + adminPassword。
 * 查库确认账号为管理员角色（role='admin' 或用户名为 管理员/admin），再 bcrypt 比对密码。
 */
async function requireAdminCredential(req, res, next) {
  try {
    const { pool } = req.app.locals;
    const user = clean(req.body.adminUser).trim();
    const pwd = clean(req.body.adminPassword);
    if (!user || !pwd) {
      return res.status(400).json({ success: false, message: '请输入管理员账号和密码' });
    }
// 管理员账号唯一确定：统一走 isBuiltinAdmin 入口（users 表无 role 列，勿查 role）
const isAdmin = isBuiltinAdmin(user);
    if (!isAdmin) {
      return res.status(403).json({ success: false, message: '仅系统管理员可维护更新日志' });
    }
    const [rows] = await pool.execute(
      'SELECT username, password FROM users WHERE username = ? LIMIT 1', [user]
    );
    if (rows.length === 0) {
      return res.status(403).json({ success: false, message: '管理员账号或密码错误' });
    }
    const row = rows[0];
    if (!await verifyPassword(pwd, row.password)) {
      return res.status(403).json({ success: false, message: '管理员账号或密码错误' });
    }
    req.adminOperator = row.username || user;
    next();
  } catch (e) {
    return res.status(500).json({ success: false, message: '管理员验证失败' });
  }
}

/* ==================== 公开端（登录页免鉴权，只读已发布） ==================== */

// 已发布更新日志列表：置顶优先 → 发布日期倒序 → id 倒序
router.get('/public/changelogs', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    // limit 上限放宽到 500：登录页摘要默认 30，全屏历史弹窗传 500 一次加载全部
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 500);
    const [rows] = await pool.execute(
      `SELECT id, version, title, content, change_type, publish_date, is_top, created_at
       FROM changelogs
       WHERE is_published = 1
       ORDER BY is_top DESC, COALESCE(publish_date, created_at) DESC, id DESC
       LIMIT ${limit}`
    );
    const data = rows.map(r => ({
      id: r.id,
      version: r.version || '',
      title: r.title || '',
      content: clean(r.content),
      changeType: CHANGE_TYPES.includes(r.change_type) ? r.change_type : '其他',
      publishDate: r.publish_date || String(r.created_at || '').slice(0, 10),
      isTop: Number(r.is_top) === 1,
    }));
    res.json({ success: true, data });
  } catch (error) {
    console.error('获取更新日志失败:', error);
    res.json({ success: false, message: '获取更新日志失败', data: [] });
  }
});

/* ==================== 管理端（登录页隐藏入口，账号+密码校验） ==================== */

// 列表（含草稿）—— 用 POST 携带管理员凭据（GET 无 body）
router.post('/public/changelog-manage/list', requireAdminCredential, async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const [rows] = await pool.execute(
      `SELECT * FROM changelogs ORDER BY is_top DESC, COALESCE(publish_date, created_at) DESC, id DESC LIMIT 200`
    );
    res.json({ success: true, data: rows.map(r => ({ ...r, is_top: Number(r.is_top) === 1, is_published: Number(r.is_published) === 1 })) });
  } catch (error) {
    console.error('获取更新日志列表失败:', error);
    res.status(500).json({ success: false, message: '获取更新日志列表失败' });
  }
});

// 新增
router.post('/public/changelog-manage', requireAdminCredential, async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const version = clean(req.body.version).trim();
    if (!version) return res.status(400).json({ success: false, message: '请填写版本号' });
    const title = clean(req.body.title).trim();
    const content = clean(req.body.content).trim();
    if (!title && !content) return res.status(400).json({ success: false, message: '请填写标题或更新内容' });
    const changeType = CHANGE_TYPES.includes(req.body.change_type) ? req.body.change_type : '优化';
    const publishDate = clean(req.body.publish_date).slice(0, 10) || now().slice(0, 10);
    const isPublished = req.body.is_published === false ? 0 : 1;
    const isTop = req.body.is_top ? 1 : 0;
    const ts = now();
    const operator = req.adminOperator;
    const [result] = await pool.execute(
      `INSERT INTO changelogs (version, title, content, change_type, publish_date, is_published, is_top, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [version, title, content, changeType, publishDate, isPublished, isTop, operator, ts, ts]
    );
    createOperationLog(pool, {
      username: operator, action: 'create', module: 'changelog',
      targetId: result.insertId, targetName: version,
      detail: `新增更新日志 ${version}（${changeType}）`,
      afterValue: { 版本号: version, 标题: title, 类型: changeType, 发布日期: publishDate, 是否发布: isPublished === 1 ? '是' : '否' },
    });
    res.json({ success: true, message: '更新日志已保存', data: { id: result.insertId } });
  } catch (error) {
    console.error('新增更新日志失败:', error);
    res.status(500).json({ success: false, message: '新增更新日志失败' });
  }
});

// 更新
router.put('/public/changelog-manage/:id', requireAdminCredential, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  try {
    const version = clean(req.body.version).trim();
    if (!version) return res.status(400).json({ success: false, message: '请填写版本号' });
    const changeType = CHANGE_TYPES.includes(req.body.change_type) ? req.body.change_type : '优化';
    const publishDate = clean(req.body.publish_date).slice(0, 10) || now().slice(0, 10);
    const isPublished = req.body.is_published === false ? 0 : 1;
    const isTop = req.body.is_top ? 1 : 0;
    const operator = req.adminOperator;
    await pool.execute(
      `UPDATE changelogs SET version=?, title=?, content=?, change_type=?, publish_date=?, is_published=?, is_top=?, updated_at=? WHERE id=?`,
      [version, clean(req.body.title), clean(req.body.content), changeType, publishDate, isPublished, isTop, now(), id]
    );
    createOperationLog(pool, {
      username: operator, action: 'update', module: 'changelog',
      targetId: Number(id), targetName: version, detail: `更新更新日志 ${version}（${changeType}）`,
      afterValue: { 版本号: version, 标题: clean(req.body.title), 类型: changeType, 是否发布: isPublished === 1 ? '是' : '否' },
    });
    res.json({ success: true, message: '更新日志已更新' });
  } catch (error) {
    console.error('更新更新日志失败:', error);
    res.status(500).json({ success: false, message: '更新更新日志失败' });
  }
});

// 删除
router.delete('/public/changelog-manage/:id', requireAdminCredential, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  try {
    const [rows] = await pool.execute('SELECT version FROM changelogs WHERE id = ? LIMIT 1', [id]);
    await pool.execute('DELETE FROM changelogs WHERE id = ?', [id]);
    createOperationLog(pool, {
      username: req.adminOperator, action: 'delete', module: 'changelog',
      targetId: Number(id), targetName: rows[0]?.version || '', detail: `删除更新日志 ${rows[0]?.version || id}`,
    });
    res.json({ success: true, message: '更新日志已删除' });
  } catch (error) {
    console.error('删除更新日志失败:', error);
    res.status(500).json({ success: false, message: '删除更新日志失败' });
  }
});

export default router;
