/**
 * 公告模块
 *
 * 用途：
 *   1) 管理端（公告管理菜单）：公告的增删改查、发布/置顶 —— 除「普通员工」外所有角色均可（内置账号 管理员/admin 另放行）；
 *   2) 公开端（登录页左侧面板）：免鉴权读取「已发布」公告列表/详情 + 平台概览指标。
 *
 * 公开接口挂在 /api/public/* 下，requireAuth 的 PUBLIC_PATHS 对其放行（见 middleware/requireAuth.js）。
 * 注意：公开端只读取 announcements 中 status='已发布' 且 is_deleted=0 的记录，绝不回传草稿。
 *
 * MySQL 5.7 兼容：不使用 JSON 类型；建表/补列均幂等。
 */
import express from 'express';
import { createOperationLog, getOperator, getRecordBefore, logDataChange } from '../utils/audit.js';
import { captureSnapshot, recordDeletion, resolveModule } from '../utils/recycleBin.js';
import { parsePagination } from '../utils/pagination.js';

const router = express.Router();

// 公告管理权限：除「普通员工」外所有角色均可发起/管理公告（内置账号 管理员/admin 另在中间件内放行）
const ANNOUNCE_DENY_ROLES = ['普通员工'];
// 公告分类（管理页下拉与此保持一致）
const CATEGORIES = ['公司公告', '人事通知', '行政通知', '制度规范', '活动资讯'];
const STATUSES = ['草稿', '已发布'];
// 紧急程度：登录页据此着色（普通=蓝 / 重要=橙 / 紧急=红）
const PRIORITIES = ['普通', '重要', '紧急'];
// 阅读回执应读范围：排除名单（用户指定：李智鑫、张海琼不纳入应读统计；如调整只需改此常量）
// 仅影响"应读分母/未读名单"口径；已读记录按实际记名展示，不做拦截
const READS_EXCLUDE_NAMES = ['李智鑫', '张海琼'];

let schemaReady = null;

/** 幂等建表 + 补列，成功后缓存，失败允许重试 */
export async function ensureAnnouncementsSchema(pool) {
  if (schemaReady) return schemaReady;
  schemaReady = (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        content TEXT,
        category VARCHAR(50) NOT NULL DEFAULT '公司公告',
        status VARCHAR(20) NOT NULL DEFAULT '已发布',
        is_top TINYINT NOT NULL DEFAULT 0,
        publisher VARCHAR(50) DEFAULT '',
        publish_at DATETIME NULL,
        view_count INT NOT NULL DEFAULT 0,
        is_deleted TINYINT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        INDEX idx_status_publish (status, is_deleted, is_top, publish_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    // 补列（兼容已存在的旧表；1060 = 列已存在，静默跳过）
    const cols = [
      ['category', "VARCHAR(50) NOT NULL DEFAULT '公司公告'"],
      ['status', "VARCHAR(20) NOT NULL DEFAULT '已发布'"],
      ['is_top', 'TINYINT NOT NULL DEFAULT 0'],
      ['publisher', "VARCHAR(50) DEFAULT ''"],
      ['publish_at', 'DATETIME NULL'],
      ['view_count', 'INT NOT NULL DEFAULT 0'],
      ['is_deleted', 'TINYINT NOT NULL DEFAULT 0'],
      ['updated_at', 'DATETIME NULL'],
      ['attachments', 'TEXT'], // 附件元信息 JSON 数组：[{name,url,size,ext,mime,group}]
      ['priority', "VARCHAR(10) NOT NULL DEFAULT '普通'"], // 紧急程度：普通/重要/紧急
    ];
    for (const [name, ddl] of cols) {
      try {
        await pool.query(`ALTER TABLE announcements ADD COLUMN ${name} ${ddl}`);
      } catch (e) {
        if (e.code !== 'ER_DUP_FIELDNAME' && e.errno !== 1060) {
          console.error(`[announcements] 补列 ${name} 失败:`, e.message);
        }
      }
    }
    // 阅读回执表（正式建表由 v1.2.133 迁移完成；此处兜底，避免部署机漏跑迁移时接口报错）
    await pool.query(`
      CREATE TABLE IF NOT EXISTS announcement_reads (
        id INT AUTO_INCREMENT PRIMARY KEY,
        announcement_id INT NOT NULL,
        username VARCHAR(50) NOT NULL,
        read_at DATETIME NOT NULL,
        UNIQUE KEY uk_ann_read (announcement_id, username),
        INDEX idx_ann (announcement_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  })().catch((e) => {
    console.error('[announcements] 建表/补列失败，允许下次重试:', e.message);
    schemaReady = null;
    throw e;
  });
  return schemaReady;
}

/** 公告管理权限中间件（查库角色，不信任 token 角色） */
async function requireAnnounceAdmin(req, res, next) {
  try {
    const { pool } = req.app.locals;
    let username = req.user?.username || req.user?.name || '';
    if (username && /^emp_/.test(username)) {
      const parts = String(username).split('_');
      if (parts.length >= 2) username = parts[1];
    }
    if (!username) return res.status(401).json({ success: false, message: '未登录' });
    if (username === '管理员' || /^admin$/i.test(username)) return next();

    const [employees] = await pool.execute(
      'SELECT e.roleId, r.name AS roleName FROM employees e LEFT JOIN roles r ON e.roleId = r.id WHERE e.name = ?',
      [username]
    );
    if (employees.length === 0) {
      return res.status(403).json({ success: false, message: '无公告管理权限' });
    }
    const roleName = employees[0].roleName || '';
    // 仅「普通员工」角色被禁止发起/管理公告；其余角色（系统管理员、总经理、各业务经理、财务总监等）均放行
    if (ANNOUNCE_DENY_ROLES.includes(roleName)) {
      return res.status(403).json({ success: false, message: '无公告管理权限（普通员工不可发起公告）' });
    }
    next();
  } catch (e) {
    return res.status(500).json({ success: false, message: '权限验证失败' });
  }
}

const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const cleanText = (v) => (v === undefined || v === null ? '' : String(v));
const toDate = (v) => {
  const s = cleanText(v).trim();
  if (!s) return null;
  return s.length >= 10 ? s.slice(0, 10) + (s.length > 10 ? ' ' + s.slice(11, 19) : ' 00:00:00') : s;
};
const stripHtml = (s) => cleanText(s).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/** 安全解析 attachments（TEXT 存 JSON 数组），失败返回 [] */
function parseAttachments(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  try {
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/* ============================ 公开端（登录页，免鉴权） ============================ */

/** 是否在应读名单内（在职/试用期且不在排除名单）——公开记名只接受应读人员，避免冒填脏数据 */
async function isEligibleReader(pool, name) {
  const clean = cleanText(name).trim();
  if (!clean || clean === '系统') return false;
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS c FROM employees
     WHERE name = ? AND status IN ('在职','试用期') AND name NOT IN (${READS_EXCLUDE_NAMES.map(() => '?').join(',')})`,
    [clean, ...READS_EXCLUDE_NAMES]
  );
  return Number(rows[0].c) > 0;
}

// 平台概览指标（登录页「实时数据看板」）
router.get('/public/overview', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const safeCount = async (sql, params = []) => {
      try {
        const [rows] = await pool.query(sql, params);
        return Number(rows?.[0]?.c || 0);
      } catch { return 0; }
    };
    const data = {
      employees: await safeCount("SELECT COUNT(*) AS c FROM employees WHERE status IN ('在职','试用期')"),
      departments: await safeCount('SELECT COUNT(DISTINCT department) AS c FROM employees WHERE department IS NOT NULL AND department <> ""'),
      announcements: await safeCount("SELECT COUNT(*) AS c FROM announcements WHERE status = '已发布' AND is_deleted = 0"),
      files: await safeCount('SELECT COUNT(*) AS c FROM files'),
      // 今日一览（登录页）：只回数量，不回会议标题/参会人等明细，避免未登录态泄露内部信息
      meetingsToday: await safeCount(
        "SELECT COUNT(*) AS c FROM meetings WHERE (is_deleted = 0 OR is_deleted IS NULL) AND DATE(meetingDate) = CURDATE() AND status NOT IN ('已拒绝','已撤回','已退回')"
      ),
      announcementsToday: await safeCount(
        "SELECT COUNT(*) AS c FROM announcements WHERE status = '已发布' AND is_deleted = 0 AND DATE(COALESCE(publish_at, created_at)) = CURDATE()"
      ),
    };
    res.json({ success: true, data });
  } catch (error) {
    console.error('获取公开概览指标失败:', error);
    res.json({ success: false, message: '获取概览指标失败', data: { employees: 0, departments: 0, announcements: 0, files: 0, meetingsToday: 0, announcementsToday: 0 } });
  }
});

// 已发布公告列表（登录页动态公告栏）：置顶优先 → 发布时间倒序
router.get('/public/announcements', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 8, 1), 50);
    const [rows] = await pool.execute(
      `SELECT id, title, content, category, priority, is_top, publisher, publish_at, created_at, attachments
       FROM announcements
       WHERE status = '已发布' AND is_deleted = 0
       ORDER BY is_top DESC, COALESCE(publish_at, created_at) DESC, id DESC
       LIMIT ${limit}`
    );
    const data = rows.map(r => {
      const attaches = parseAttachments(r.attachments);
      // 轮播封面：取第一个图片类附件
      const cover = attaches.find(a => a && a.group === 'image')?.url || '';
      return {
        id: r.id,
        title: r.title,
        summary: stripHtml(r.content).slice(0, 120),
        category: r.category,
        priority: r.priority || '普通',
        isTop: Number(r.is_top) === 1,
        publisher: r.publisher || '',
        publishAt: r.publish_at || r.created_at,
        attachments: attaches,
        cover,
      };
    });
    res.json({ success: true, data });
  } catch (error) {
    console.error('获取公开公告列表失败:', error);
    res.json({ success: false, message: '获取公告失败', data: [] });
  }
});

// 公告详情（登录页点击查看全文），同时累加阅读量
router.get('/public/announcements/:id', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const id = parseInt(req.params.id, 10);
    if (!id) return res.json({ success: false, message: '公告不存在' });
    const [rows] = await pool.execute(
      `SELECT id, title, content, category, priority, is_top, publisher, publish_at, created_at, attachments
       FROM announcements WHERE id = ? AND status = '已发布' AND is_deleted = 0 LIMIT 1`,
      [id]
    );
    if (rows.length === 0) return res.json({ success: false, message: '公告不存在或已下线' });
    pool.execute('UPDATE announcements SET view_count = view_count + 1 WHERE id = ?', [id]).catch(() => {});
    const r = rows[0];
    res.json({
      success: true,
      data: {
        id: r.id,
        title: r.title,
        content: cleanText(r.content),
        category: r.category,
        priority: r.priority || '普通',
        isTop: Number(r.is_top) === 1,
        publisher: r.publisher || '',
        publishAt: r.publish_at || r.created_at,
        attachments: parseAttachments(r.attachments),
      },
    });
  } catch (error) {
    console.error('获取公开公告详情失败:', error);
    res.json({ success: false, message: '获取公告失败' });
  }
});

// 公开记名（登录页未登录态）：打开公告即以登录页已填用户名填入，仅应读名单内才记名
router.post('/public/announcements/:id/read', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const id = parseInt(req.params.id, 10);
    if (!id) return res.json({ success: false, message: '公告不存在' });
    let name = cleanText(req.body?.username || req.body?.name || '').trim();
    if (/^emp_/.test(name)) name = (name.split('_')[1] || name);
    if (!name || name === '系统') return res.json({ success: false, message: '请先填写用户名' });
    const [ann] = await pool.execute("SELECT id FROM announcements WHERE id = ? AND status = '已发布' AND is_deleted = 0 LIMIT 1", [id]);
    if (ann.length === 0) return res.json({ success: false, message: '公告不存在或未发布' });
    if (!(await isEligibleReader(pool, name))) {
      return res.json({ success: false, message: '该用户不在应读名单内，未记名' });
    }
    await pool.execute(
      'INSERT IGNORE INTO announcement_reads (announcement_id, username, read_at) VALUES (?, ?, NOW())',
      [id, name]
    );
    res.json({ success: true, data: { announcementId: id, username: name } });
  } catch (error) {
    console.error('公开记录公告阅读回执失败:', error);
    res.json({ success: false, message: '记录阅读回执失败' });
  }
});

// 公开已读名单（登录页未登录态）：只读，仅列已读（姓名+首次阅读时间），不列未读、不含部门/统计/发布人操作
router.get('/public/announcements/:id/reads', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const id = parseInt(req.params.id, 10);
    if (!id) return res.json({ success: false, message: '公告不存在' });
    const [ann] = await pool.execute("SELECT id FROM announcements WHERE id = ? AND status = '已发布' AND is_deleted = 0 LIMIT 1", [id]);
    if (ann.length === 0) return res.json({ success: false, message: '公告不存在或未发布' });
    const [reads] = await pool.execute(
      `SELECT username, read_at FROM announcement_reads WHERE announcement_id = ? ORDER BY read_at ASC, username ASC`,
      [id]
    );
    const list = reads
      .map(r => ({ name: String(r.username || '').trim(), readAt: r.read_at ? String(r.read_at).replace('T', ' ').slice(0, 16) : '' }))
      .filter(r => r.name && !READS_EXCLUDE_NAMES.includes(r.name));
    res.json({ success: true, data: { announcementId: id, readCount: list.length, reads: list } });
  } catch (error) {
    console.error('获取公开已读名单失败:', error);
    res.json({ success: false, message: '获取已读名单失败', data: { reads: [] } });
  }
});

/* ============================ 管理端（公告管理菜单） ============================ */

// 列表（分页 + 关键字 + 状态筛选）
router.get('/announcements', requireAnnounceAdmin, async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
const { page, pageSize, offset } = parsePagination(req.query, { defaultSize: 20 });
    const where = ['is_deleted = 0'];
    const params = [];
    if (req.query.status) { where.push('status = ?'); params.push(String(req.query.status)); }
    if (req.query.category) { where.push('category = ?'); params.push(String(req.query.category)); }
    if (req.query.keyword) {
      where.push('(title LIKE ? OR content LIKE ?)');
      const kw = `%${String(req.query.keyword).trim()}%`;
      params.push(kw, kw);
    }
    const whereSql = 'WHERE ' + where.join(' AND ');

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM announcements ${whereSql}`, params);
    const [rows] = await pool.execute(
      `SELECT id, title, content, category, priority, status, is_top, publisher, publish_at, view_count, created_at, updated_at, attachments
       FROM announcements ${whereSql}
       ORDER BY is_top DESC, COALESCE(publish_at, created_at) DESC, id DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );
    // 阅读回执统计：应读分母 = 在职/试用期员工数 - 排除名单；已读 = 各公告回执数
    const [[{ eligible }]] = await pool.query(
      "SELECT COUNT(*) AS eligible FROM employees WHERE status IN ('在职','试用期') AND name NOT IN (?)",
      [READS_EXCLUDE_NAMES]
    );
    const readCountMap = new Map();
    if (rows.length) {
      const ids = rows.map(r => r.id);
      const [rcRows] = await pool.query(
        `SELECT announcement_id, COUNT(*) AS c FROM announcement_reads WHERE announcement_id IN (${ids.map(() => '?').join(',')}) GROUP BY announcement_id`,
        ids
      );
      for (const r of rcRows) readCountMap.set(Number(r.announcement_id), Number(r.c));
    }
    res.json({
      success: true,
      data: {
        list: rows.map(r => ({
          ...r,
          is_top: Number(r.is_top) === 1,
          view_count: Number(r.view_count || 0),
          eligible_count: Number(eligible || 0),
          read_count: readCountMap.get(Number(r.id)) || 0,
          attachments: parseAttachments(r.attachments),
        })),
        total: countRows[0].total,
        page,
        pageSize,
      },
    });
  } catch (error) {
    console.error('获取公告列表失败:', error);
    res.status(500).json({ success: false, message: '获取公告列表失败' });
  }
});

// 详情（编辑回填，含草稿）
router.get('/announcements/:id', requireAnnounceAdmin, async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const [rows] = await pool.execute('SELECT * FROM announcements WHERE id = ? AND is_deleted = 0 LIMIT 1', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '公告不存在' });
    res.json({ success: true, data: { ...rows[0], is_top: Number(rows[0].is_top) === 1, attachments: parseAttachments(rows[0].attachments) } });
  } catch (error) {
    console.error('获取公告详情失败:', error);
    res.status(500).json({ success: false, message: '获取公告详情失败' });
  }
});

/* ============================ 阅读回执 ============================ */

/** 读取登录用户真实姓名（含 emp_ 前缀归一）；无有效身份返回空串 */
function readUserName(req) {
  let name = cleanText(req.user?.name || req.user?.username || '').trim();
  if (/^emp_/.test(name)) {
    const parts = name.split('_');
    if (parts.length >= 2) name = parts[1];
  }
  return name;
}

/** 判断当前用户是否为公告发布人（或内置管理员） */
function isAnnouncementOwner(req, publisher) {
  const operator = cleanText(getOperator(req)).trim();
  const pub = cleanText(publisher).trim();
  return operator === '管理员' || /^admin$/i.test(operator) || (!!pub && pub === operator);
}

/** 组装回执数据：应读分母 = 在职/试用期员工 - 排除名单；已读 = 有回执记录；按部门分组 */
async function buildReadsData(pool, id, publisher, operator) {
  const [emps] = await pool.execute(
    `SELECT name, department FROM employees
     WHERE status IN ('在职','试用期') AND name NOT IN (${READS_EXCLUDE_NAMES.map(() => '?').join(',')})
     ORDER BY department, name`,
    READS_EXCLUDE_NAMES
  );
  const [reads] = await pool.execute(
    'SELECT username, read_at FROM announcement_reads WHERE announcement_id = ?',
    [id]
  );
  const readMap = new Map();
  for (const r of reads) readMap.set(String(r.username).trim(), r.read_at);
  const groupMap = new Map();
  const pushMember = (dept, name, read, readAt) => {
    const d = dept || '未分配部门';
    if (!groupMap.has(d)) groupMap.set(d, { department: d, total: 0, readCount: 0, members: [] });
    const g = groupMap.get(d);
    g.total++;
    if (read) g.readCount++;
    g.members.push({ name, read, readAt: read ? (readAt ? String(readAt).replace('T', ' ').slice(0, 16) : '') : null });
  };
  const eligibleNames = new Set();
  let readCount = 0;
  for (const e of emps) {
    const name = String(e.name || '').trim();
    if (!name || eligibleNames.has(name)) continue;
    eligibleNames.add(name);
    const readAt = readMap.get(name);
    const read = readAt !== undefined;
    if (read) readCount++;
    pushMember(e.department, name, read, readAt);
  }
  // 回执中存在但不在应读名单里的（如已离职/内置管理员），单列「其他人员」组，不影响分母；排除名单不展示
  for (const [name, readAt] of readMap.entries()) {
    if (!eligibleNames.has(name) && !READS_EXCLUDE_NAMES.includes(name)) pushMember('其他人员', name, true, readAt);
  }
  const groups = [...groupMap.values()].sort((a, b) => a.department.localeCompare(b.department, 'zh-CN'));
  const total = eligibleNames.size;
  return {
    announcementId: id,
    publisher: publisher || '',
    isPublisher: isAnnouncementOwner({ user: { name: operator } }, publisher),
    total,
    readCount,
    unreadCount: Math.max(total - readCount, 0),
    percent: total ? Math.round((readCount / total) * 100) : 0,
    groups,
  };
}

// 记名：登录用户打开公告详情时调用，按 INSERT IGNORE 写回执（一人一条，首次阅读时间）
router.post('/announcements/:id/read', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const id = parseInt(req.params.id, 10);
    if (!id) return res.json({ success: false, message: '公告不存在' });
    const name = readUserName(req);
    if (!name || name === '系统') return res.json({ success: false, message: '未登录，不记名' });
    if (READS_EXCLUDE_NAMES.includes(name)) {
      return res.json({ success: true, data: { announcementId: id, username: name, skipped: true } });
    }
    const [ann] = await pool.execute("SELECT id FROM announcements WHERE id = ? AND status = '已发布' AND is_deleted = 0 LIMIT 1", [id]);
    if (ann.length === 0) return res.json({ success: false, message: '公告不存在或未发布' });
    await pool.execute(
      'INSERT IGNORE INTO announcement_reads (announcement_id, username, read_at) VALUES (?, ?, NOW())',
      [id, name]
    );
    res.json({ success: true, data: { announcementId: id, username: name } });
  } catch (error) {
    console.error('记录公告阅读回执失败:', error);
    res.json({ success: false, message: '记录阅读回执失败' });
  }
});

// 回执查询：所有登录用户可查（含已读/未读名单、部门分组、阅读时间）；仅发布人/管理员带管理视图标记
router.get('/announcements/:id/reads', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const id = parseInt(req.params.id, 10);
    if (!id) return res.json({ success: false, message: '公告不存在' });
    const [ann] = await pool.execute('SELECT id, title, publisher FROM announcements WHERE id = ? AND is_deleted = 0 LIMIT 1', [id]);
    if (ann.length === 0) return res.json({ success: false, message: '公告不存在' });
    const operator = cleanText(getOperator(req)).trim();
    const data = await buildReadsData(pool, id, ann[0].publisher, operator);
    data.title = ann[0].title;
    res.json({ success: true, data });
  } catch (error) {
    console.error('获取公告阅读回执失败:', error);
    res.status(500).json({ success: false, message: '获取阅读回执失败' });
  }
});

// 导出回执 CSV（仅发布人本人/管理员）
router.get('/announcements/:id/reads/export', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const id = parseInt(req.params.id, 10);
    const [ann] = await pool.execute('SELECT id, title, publisher FROM announcements WHERE id = ? AND is_deleted = 0 LIMIT 1', [id]);
    if (ann.length === 0) return res.status(404).json({ success: false, message: '公告不存在' });
    if (!isAnnouncementOwner(req, ann[0].publisher)) {
      return res.status(403).json({ success: false, message: '仅发布人本人可导出回执' });
    }
    const operator = cleanText(getOperator(req)).trim();
    const data = await buildReadsData(pool, id, ann[0].publisher, operator);
    const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [['部门', '姓名', '阅读状态', '首次阅读时间'].join(',')];
    for (const g of data.groups) {
      for (const m of g.members) {
        lines.push([esc(g.department), esc(m.name), m.read ? '已读' : '未读', esc(m.readAt || '')].join(','));
      }
    }
    const filename = `announcement_reads_${id}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\uFEFF' + lines.join('\n'));
  } catch (error) {
    console.error('导出公告阅读回执失败:', error);
    res.status(500).json({ success: false, message: '导出回执失败' });
  }
});

// 催办未读：仅发布人本人/管理员，给未读在职员工发系统通知
router.post('/announcements/:id/reads/remind', async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
    const id = parseInt(req.params.id, 10);
    const [ann] = await pool.execute('SELECT id, title, publisher FROM announcements WHERE id = ? AND is_deleted = 0 LIMIT 1', [id]);
    if (ann.length === 0) return res.status(404).json({ success: false, message: '公告不存在' });
    if (!isAnnouncementOwner(req, ann[0].publisher)) {
      return res.status(403).json({ success: false, message: '仅发布人本人可催办未读' });
    }
    const operator = cleanText(getOperator(req)).trim();
    const data = await buildReadsData(pool, id, ann[0].publisher, operator);
    let sent = 0;
    for (const g of data.groups) {
      for (const m of g.members) {
        if (m.read || m.name === '其他人员') continue;
        await pool.execute(
          'INSERT INTO notifications (userId, title, content, type, relatedId, relatedType, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, NOW())',
          [m.name, '公告阅读催办', `请阅读公告《${ann[0].title}》`, 'announcement', id, 'announcement']
        );
        sent++;
      }
    }
    res.json({ success: true, message: `已催办 ${sent} 人`, data: { sent } });
  } catch (error) {
    console.error('催办公告阅读失败:', error);
    res.status(500).json({ success: false, message: '催办失败' });
  }
});

// 新增
router.post('/announcements', requireAnnounceAdmin, async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureAnnouncementsSchema(pool);
const title = cleanText(req.body.title).trim();
if (!title) return res.status(400).json({ success: false, message: '请填写公告标题' });
if (!/[\u4e00-\u9fa5]/.test(title) || /^(.)\1{3,}$/.test(title)) {
  return res.status(400).json({ success: false, message: '公告标题须包含规范中文，禁止纯数字或重复字符' });
}
    const status = STATUSES.includes(req.body.status) ? req.body.status : '已发布';
    const category = CATEGORIES.includes(req.body.category) ? req.body.category : '公司公告';
    const priority = PRIORITIES.includes(req.body.priority) ? req.body.priority : '普通';
    const isTop = req.body.is_top ? 1 : 0;
    const publishAt = toDate(req.body.publish_at) || (status === '已发布' ? now() : null);
    const ts = now();
    const attachmentsJson = JSON.stringify(Array.isArray(req.body.attachments) ? req.body.attachments : []);
    const [result] = await pool.execute(
      `INSERT INTO announcements (title, content, category, priority, status, is_top, publisher, publish_at, view_count, is_deleted, created_at, updated_at, attachments)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`,
      [title, cleanText(req.body.content), category, priority, status, isTop, getOperator(req), publishAt, ts, ts, attachmentsJson]
    );
    createOperationLog(pool, {
      username: getOperator(req), action: 'create', module: 'announcement',
      targetId: result.insertId, targetName: title, detail: `新增公告《${title}》(${status})`,
      afterValue: { 标题: title, 分类: category, 状态: status, 紧急程度: priority, 是否置顶: isTop === 1 ? '是' : '否' },
    });
    res.json({ success: true, message: '公告已保存', data: { id: result.insertId } });
  } catch (error) {
    console.error('新增公告失败:', error);
    res.status(500).json({ success: false, message: '新增公告失败' });
  }
});

// 更新
router.put('/announcements/:id', requireAnnounceAdmin, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  try {
    await ensureAnnouncementsSchema(pool);
    const [rows] = await pool.execute('SELECT * FROM announcements WHERE id = ? AND is_deleted = 0 LIMIT 1', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '公告不存在' });
    const old = rows[0];
    // 仅发布人本人可编辑/置顶/发布状态，其余（含管理员）返回 403，与删除口径一致
    const publisher = cleanText(old.publisher).trim();
    const operator = cleanText(getOperator(req)).trim();
    if (!publisher || publisher !== operator) {
      return res.status(403).json({ success: false, message: '仅发布人本人可操作该公告' });
    }
const title = cleanText(req.body.title ?? old.title).trim();
if (!title) return res.status(400).json({ success: false, message: '请填写公告标题' });
if (!/[\u4e00-\u9fa5]/.test(title) || /^(.)\1{3,}$/.test(title)) {
  return res.status(400).json({ success: false, message: '公告标题须包含规范中文，禁止纯数字或重复字符' });
}
    const status = STATUSES.includes(req.body.status) ? req.body.status : old.status;
    const category = CATEGORIES.includes(req.body.category) ? req.body.category : old.category;
    const priority = PRIORITIES.includes(req.body.priority) ? req.body.priority : (old.priority || '普通');
    const isTop = req.body.is_top === undefined ? old.is_top : (req.body.is_top ? 1 : 0);
    let publishAt = req.body.publish_at === undefined ? old.publish_at : toDate(req.body.publish_at);
    // 草稿首次发布：自动补发布时间
    if (status === '已发布' && !publishAt) publishAt = now();
    const hadPublished = old.status === '已发布' && old.publish_at;
    const attachmentsJson = req.body.attachments === undefined
      ? old.attachments
      : JSON.stringify(Array.isArray(req.body.attachments) ? req.body.attachments : []);

    const before = await getRecordBefore(pool, 'announcements', id);
    await pool.execute(
      `UPDATE announcements SET title = ?, content = ?, category = ?, priority = ?, status = ?, is_top = ?, publish_at = ?, updated_at = ?, attachments = ? WHERE id = ?`,
      [title, req.body.content === undefined ? old.content : cleanText(req.body.content), category, priority, status, isTop, hadPublished && req.body.publish_at === undefined ? old.publish_at : publishAt, now(), attachmentsJson, id]
    );
    const [after] = await pool.execute('SELECT * FROM announcements WHERE id = ?', [id]);
    logDataChange(pool, {
      module: 'announcement', action: 'update', username: getOperator(req),
      targetId: id, targetName: title, beforeValue: before, afterValue: after[0] || null,
    });
    res.json({ success: true, message: '公告已更新' });
  } catch (error) {
    console.error('更新公告失败:', error);
    res.status(500).json({ success: false, message: '更新公告失败' });
  }
});

// 删除（软删，与 OA 模块一致的 is_deleted 口径）；仅发布人本人可删，其余（含管理员）返回 403
router.delete('/announcements/:id', requireAnnounceAdmin, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  try {
    await ensureAnnouncementsSchema(pool);
    const [rows] = await pool.execute('SELECT title, publisher FROM announcements WHERE id = ? AND is_deleted = 0 LIMIT 1', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '公告不存在' });
    const publisher = cleanText(rows[0].publisher).trim();
    const operator = cleanText(getOperator(req)).trim();
    if (!publisher || publisher !== operator) {
      return res.status(403).json({ success: false, message: '仅发布人本人可删除该公告' });
    }
    const snap = await captureSnapshot(pool, resolveModule('announcement'), id);
    await pool.execute('UPDATE announcements SET is_deleted = 1, updated_at = ? WHERE id = ?', [now(), id]);
    await recordDeletion(pool, req, { module: 'announcement', recordId: id, snapshot: snap });
    createOperationLog(pool, {
      username: getOperator(req), action: 'delete', module: 'announcement',
      targetId: id, targetName: rows[0].title, detail: `删除公告《${rows[0].title}》`,
      beforeValue: { 标题: rows[0].title, 发布人: rows[0].publisher },
      afterValue: null,
    });
    res.json({ success: true, message: '公告已删除' });
  } catch (error) {
    console.error('删除公告失败:', error);
    res.status(500).json({ success: false, message: '删除公告失败' });
  }
});

// 部署机 .env 若以 GBK/ANSI 保存中文，dotenv 按 UTF-8 读取会产生 U+FFFD 乱码（菱形问号），
// 或 UTF-8 字节被当 latin1 读成「é..å..」。此处统一还原/校验/兜底，避免登录页显示乱码。
function sanitizeAdminContactName(raw) {
  const fallback = '管理员';
  let s = String(raw || '').trim();
  if (!s) return fallback;
  // 全为 latin1 可表示字符时，先尝试 latin1→UTF-8 还原（UTF-8 字节被当 latin1 读的情况）
  if (/^[\x20-\xFF]+$/.test(s)) {
    try {
      const fixed = Buffer.from(s, 'latin1').toString('utf8');
      if (fixed && !fixed.includes('\uFFFD')) s = fixed;
    } catch (e) { /* 忽略，走下方白名单校验 */ }
  }
  // 白名单：仅允许中文/英文/数字/常见标点，任何乱码（U+FFFD、希腊字母等）一律回退默认
  if (!/^[\u4E00-\u9FA5A-Za-z0-9\s·\-\.\(\)（）]+$/.test(s)) return fallback;
  return s;
}

// 公开接口：登录页「忘记密码」提示用系统管理员联系人（从环境变量读取，避免硬编码姓名）
router.get('/public/admin-contact', async (req, res) => {
  try {
    const name = sanitizeAdminContactName(process.env.ADMIN_CONTACT_NAME);
    res.json({ success: true, data: { name } });
  } catch (error) {
    console.error('读取管理员联系人失败:', error);
    res.json({ success: true, data: { name: '管理员' } });
  }
});

// 公开接口：登录页假期倒计时配置（从 server/config/holidays.json 读取，运维每年更新即可，无需改代码）
// 每次请求读文件（配置体积很小），保证改完 JSON 即时生效；文件缺失/格式错误时返回空数组，前端有内置兜底。
router.get('/public/holidays', async (req, res) => {
  try {
    const { fileURLToPath } = await import('url');
    const pathModule = await import('path');
    const fsPromises = await import('fs/promises');
    const here = pathModule.dirname(fileURLToPath(import.meta.url));
    const cfgPath = pathModule.join(here, '..', 'config', 'holidays.json');
    const raw = await fsPromises.readFile(cfgPath, 'utf-8');
    const cfg = JSON.parse(raw);
    const list = Array.isArray(cfg.holidays) ? cfg.holidays : [];
    // 只回传白名单字段，避免配置文件里其它说明字段外泄
    const holidays = list
      .filter(h => h && typeof h.name === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(h.start) && /^\d{4}-\d{2}-\d{2}$/.test(h.end))
      .map(h => ({ name: h.name, start: h.start, end: h.end }));
    res.json({ success: true, data: holidays });
  } catch (error) {
    // 配置读取失败不影响登录，前端回退内置兜底
    res.json({ success: true, data: [] });
  }
});

export default router;
