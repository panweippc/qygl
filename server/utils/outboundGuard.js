/**
 * 出站请求地址白名单校验（SSRF 纵深防御）
 * 即便 URL 来自环境变量，也二次校验协议与主机，防止配置被篡改后向内网任意地址发请求。
 * 默认放行：企业微信机器人、钉钉机器人、Open-Meteo 天气、jsdelivr CDN、回环监控服务。
 */
const ALLOWED_HOSTS = new Set([
  'qyapi.weixin.qq.com',
  'oapi.dingtalk.com',
  'api.open-meteo.com',
  'cdn.jsdelivr.net',
]);
const ALLOWED_HOST_SUFFIX = ['.weixin.qq.com', '.dingtalk.com'];
const ALLOWED_LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

export function isAllowedOutbound(rawUrl, { allowLoopback = true } = {}) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  const host = u.hostname.toLowerCase();
  if (ALLOWED_HOSTS.has(host)) return true;
  if (ALLOWED_HOST_SUFFIX.some(s => host.endsWith(s))) return true;
  if (allowLoopback && ALLOWED_LOOPBACK.has(host)) return true;
  // 自定义 WEBHOOK_HOST_WHITELIST（.env，逗号分隔）便于部署机扩展
  const extra = (process.env.WEBHOOK_HOST_WHITELIST || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return extra.includes(host);
}

export function assertOutbound(rawUrl, label = '出站地址') {
  if (!isAllowedOutbound(rawUrl)) {
    console.warn(`[outboundGuard] 拒绝非白名单出站地址 (${label}): ${String(rawUrl).slice(0, 120)}`);
    return false;
  }
  return true;
}
