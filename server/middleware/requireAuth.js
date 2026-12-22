import { verifyToken, pwdFingerprint } from '../utils/security.js';

// 免鉴权路径白名单：path 为精确匹配；prefix: true 表示前缀匹配（用于公开读取接口）
// 说明：/public/* 专供登录页（未登录）读取，如公告列表/详情、平台概览指标。
const PUBLIC_PATHS = [
  { method: 'POST', path: '/login' },
  { method: 'GET', path: '/health' },
  { method: 'GET', path: '/captcha' },
  { method: 'GET', path: '/public/announcements', prefix: true },
  // 登录页点开公告即记名：取登录页已填用户名，免鉴权（接口内部按用户名白名单校验，不信任任意填值）
  { method: 'POST', path: '/public/announcements', prefix: true },
  { method: 'GET', path: '/public/overview' },
  { method: 'GET', path: '/public/admin-contact' },
  { method: 'GET', path: '/public/holidays' },
  { method: 'GET', path: '/public/changelogs' },
  // 更新日志管理端（登录页隐藏入口）：路由内部以「管理员账号+密码」硬校验，不走 token
  { method: 'GET', path: '/public/changelog-manage', prefix: true },
  { method: 'POST', path: '/public/changelog-manage', prefix: true },
  { method: 'PUT', path: '/public/changelog-manage', prefix: true },
  { method: 'DELETE', path: '/public/changelog-manage', prefix: true }
];

const isPublic = (method, path) => PUBLIC_PATHS.some(p => {
  if (p.method !== method) return false;
  if (p.prefix) return path === p.path || path.startsWith(p.path + '/');
  return path === p.path;
});

export const requireAuth = async (req, res, next) => {
  if (req.method === 'OPTIONS') return next();
  if (isPublic(req.method, req.path)) return next();

  const headerToken = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const queryToken = req.query.token || '';
  const token = headerToken || queryToken;

  if (!token) {
    return res.status(401).json({ success: false, message: '未登录' });
  }

  try {
    const decoded = verifyToken(token);
    // 统一提取真实姓名到 req.user.name，供业务逻辑使用（处理 emp_姓名_id 格式）
    let realName = decoded.username || '';
    if (realName && /^emp_/.test(realName)) {
      const parts = String(realName).split('_');
      if (parts.length >= 2) realName = parts[1];
    }
    // 密码指纹校验：改密后旧 token 的 pwd 与当前密码指纹不一致，判定为过期，强制重新登录
    if (decoded.pwd) {
      try {
        const { pool } = req.app.locals;
        const [users] = await pool.execute('SELECT password, tokenVersion FROM users WHERE username = ?', [realName]);
        if (users.length > 0 && pwdFingerprint(users[0].password) !== decoded.pwd) {
          return res.status(401).json({ success: false, message: '密码已修改，请重新登录' });
        }
        // 会话版本校验：管理员踢人（tokenVersion+1）后，旧 token 立即失效
        // 兼容旧 token（无 ver 字段）及旧数据库（无 tokenVersion 列）
        if (users.length > 0 && decoded.ver !== undefined && typeof users[0].tokenVersion === 'number') {
          if (users[0].tokenVersion !== decoded.ver) {
            return res.status(401).json({ success: false, message: '账号已在其他设备登录，请重新登录' });
          }
        }
      } catch (dbErr) {
        console.error('密码指纹/会话版本校验失败:', dbErr.message);
      }
    }
    // 归一化角色字段：JWT 仅携带 role（不含 roleName），下游多处依赖 req.user.roleName 判断 GM/管理员
    req.user = { ...decoded, name: realName, roleName: decoded.role || decoded.roleName || '' };
    next();
  } catch (e) {
    return res.status(401).json({ success: false, message: '登录已过期，请重新登录' });
  }
};

export default requireAuth;
