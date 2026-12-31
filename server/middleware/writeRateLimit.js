/**
 * 全局写操作速率限制（防刷接口纵深防御）
 * 仅对写方法（POST/PUT/DELETE/PATCH）计数，GET 查询不受影响；
 * 登录/改密有更严格的独立限流，这里跳过避免叠加误伤。
 * 阈值按内网 OA 并发留足余量（每 IP 每分钟 600 次写），正常操作绝不触发，仅挡脚本刷写。
 */
import rateLimit from 'express-rate-limit';

const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.WRITE_RATE_MAX) || 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => {
    if (!['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) return true;
    const p = req.path || '';
    // 独立限流接口跳过，避免叠加
    if (p === '/auth/login' || p === '/user/change-password') return true;
    return false;
  },
  message: { success: false, message: '操作过于频繁，请稍后再试' },
});

export { writeLimiter };
