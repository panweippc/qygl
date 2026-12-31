/**
 * 情绪价值 / 去班味 共享工具（纯前端，零后端、零统计、不碰业务数据）
 * - 时段问候、今日生活面板（今日宜/忌/幸运色/本月打卡）
 * - 四季大幅换肤 + 一键还原 + 应季动植物水印
 * - 周一/周五/节气/下班专属温柔关怀
 * - 业务流程差异化温柔文案（提交/删除/撤回/退回/校验柔化）
 */

// ===== 时段问候（动态，不固定「下午好」）=====
export function greetByHour(h: number = new Date().getHours()): string {
  if (h < 11) return '上午好'
  if (h < 13) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

// 按日期取模（稳定，同一天全员一致，不随机跳动）
function dayIndex(): number {
  const d = new Date()
  const start = new Date(d.getFullYear(), 0, 0)
  return Math.floor((d.getTime() - start.getTime()) / 86400000)
}

// ===== 松弛寄语（去班味，与原有口号池互补，按天轮换）=====
const SOFT_QUOTES = [
  '今天的风很温柔，允许自己慢半拍。',
  '忙完手头的事，记得抬头看看天。',
  '先把水杯倒满吧，慢慢来也能把事做好。',
  '允许自己有发呆的五分钟，那也是充电。',
  '下班记得看眼晚霞，它每天都不一样。',
  '一件一件来，今天不用把所有事都做完。',
  '照顾好自己，也是很重要的工作。',
  '累了就起身走走，肩膀会谢谢你。',
  '把节奏放慢一点，思路反而更清楚。',
  '今天也辛苦啦，给自己留一点松弛的时间。',
  '阳光刚好，适合把难的事拆成小事。',
  '不必事事满分，认真就已经很了不起。',
  '好好吃饭，好好收工，其余的明天再说。',
  '你比自己想象的更稳，慢慢来就好。',
  '窗外的季节在悄悄变，别只顾着盯屏幕。',
]
export const softQuote = (): string => SOFT_QUOTES[dayIndex() % SOFT_QUOTES.length]

// ===== 今日宜 / 今日忌（生活化趣味，不涉考核）=====
const GOODS = [
  '泡杯热茶 · 早点收工 · 深呼吸',
  '整理桌面 · 出门透气 · 夸夸同事',
  '一件件来 · 按时吃饭 · 伸个懒腰',
  '列个清单 · 听首轻音乐 · 犒劳自己',
  '温和沟通 · 起身活动 · 看看窗外',
  '聚焦一件 · 喝够温水 · 准点下班',
  '慢慢来 · 理顺待办 · 给自己点个赞',
]
const BADS = [
  '久坐不动 · 硬扛加班 · 忘了吃饭',
  '同时开八个窗口 · 憋着不喝水 · 熬夜',
  '反复纠结 · 一口气排满日程 · 绷太紧',
  '空腹开会 · 一直盯屏 · 把休息往后排',
  '过度自责 · 硬撑不求助 · 忘了拉伸',
  '拖延到最后一刻 · 憋情绪 · 赶末班车',
  '把自己排得太满 · 不吃早饭 · 久坐',
]
export const todayYi = (): string => GOODS[dayIndex() % GOODS.length]
export const todayJi = (): string => BADS[dayIndex() % BADS.length]

// ===== 今日幸运色（按日期哈希，纯趣味，不统计不排名）=====
const LUCKY_COLORS = [
  { name: '薄荷绿', hex: '#8FD9B6', wish: '清爽顺遂' },
  { name: '晴空蓝', hex: '#7EC8E3', wish: '思路澄明' },
  { name: '暖杏橙', hex: '#F6B17A', wish: '温暖有劲' },
  { name: '樱花粉', hex: '#F4A7C1', wish: '温柔好运' },
  { name: '丁香紫', hex: '#B8A9E0', wish: '自在从容' },
  { name: '柠檬黄', hex: '#F5DC7A', wish: '轻快明亮' },
  { name: '湖水青', hex: '#6FC7C0', wish: '心静事顺' },
]
export function luckyColor(): { name: string; hex: string; wish: string } {
  return LUCKY_COLORS[dayIndex() % LUCKY_COLORS.length]
}

// ===== 本月打卡（localStorage 纯本地轻记录，不上传、不排名、不考核）=====
export function monthCheckin(): number {
  try {
    const key = 'warm_month_checkin'
    const d = new Date()
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    let obj: { ym: string; days: number[] } = { ym, days: [] }
    try { obj = JSON.parse(localStorage.getItem(key) || 'null') || obj } catch { /* ignore */ }
    if (obj.ym !== ym) obj = { ym, days: [] }
    const today = d.getDate()
    if (!obj.days.includes(today)) {
      obj.days.push(today)
      localStorage.setItem(key, JSON.stringify(obj))
    }
    return obj.days.length
  } catch { return 1 }
}

// ===== 周一 / 周五 / 下班 / 节气 专属温柔关怀 =====
export function weekdayCare(): string {
  const d = new Date()
  const wd = d.getDay()
  const h = d.getHours()
  if (wd === 5) return '🎉 熬过今天就是周末啦，稳住，胜利在望～'
  if (wd === 1) return '🌱 新的一周，慢慢来，一件一件就好～'
  if (h >= 18) return '🌙 这么晚还在忙，忙完记得早点休息～'
  if (h < 10) return '☀️ 早上好，先把水杯倒满，从容开启今天～'
  return ''
}

// ===== 天气联动关怀（配合真实天气/温度）=====
export function weatherCare(weather: { temp: number; code: number; text: string } | null): string {
  if (!weather) return '🍵 泡杯热茶，慢慢来也能把事做好'
  const { temp, code } = weather
  if (temp <= 0) return `❄️ 今天 ${temp}°C，天冷路滑，记得围巾手套加厚外套`
  if (temp <= 8) return `🧥 今天 ${temp}°C，温差大，薄羽绒或大衣备着`
  if (code >= 51 && code <= 86) return '☔ 有降水，出门别忘带伞，注意防滑'
  if (temp >= 30) return `☀️ 今天 ${temp}°C，天气炎热，多补水、别贪凉`
  if (code <= 1) return '🌤️ 天气不错，忙里偷闲出门透透气吧'
  return '🍵 天气平稳，泡杯茶，按自己的节奏来'
}

// ===== 点水印插画随机掉悄悄话 =====
const WHISPERS = [
  '悄悄说：今天你已经比昨天更稳啦～',
  '休息一下，肩膀和眼睛都需要松一松。',
  '别急，重要的事慢慢做反而更快。',
  '给今天的自己打个小勾 ✓',
  '窗外的云走得很慢，你也可以慢一点。',
  '记得吃顿热乎饭，别让胃等太久。',
  '允许自己偶尔摸鱼，那是给大脑留白。',
]
export const randomWhisper = (): string => WHISPERS[Math.floor(Math.random() * WHISPERS.length)]

// ===== 抽幸运签（纯趣味，正向轻松，不涉考核）=====
const FORTUNES = [
  { rank: '上上签', text: '今天适合推进那件拖了很久的事，一顺百顺～' },
  { rank: '上签', text: '会有个小惊喜在等你，保持好心情～' },
  { rank: '吉签', text: '泡杯喜欢的饮品，效率自然来～' },
  { rank: '安心签', text: '今天不用太拼，把该做的做好就很棒～' },
  { rank: '顺遂签', text: '沟通顺畅、审批快过，安心就好～' },
  { rank: '松弛签', text: '允许自己慢半拍，好事不怕晚～' },
]
export function drawFortune(): { rank: string; text: string } {
  return FORTUNES[Math.floor(Math.random() * FORTUNES.length)]
}

// ===== 按人 + 时段差异化欢迎语（输入用户名即显现，主句时段问候 + 精简短句）=====
const WELCOME_TAILS = [
  '慢慢来，一切都在节奏里',
  '今天也稳稳来～',
  '先喝口水，再开始吧',
  '把该做的做好就很棒',
  '允许自己慢半拍',
]
export function welcomeLine(name: string): { greet: string; tail: string } {
  const clean = String(name || '').trim()
  if (!clean) return { greet: '', tail: '' }
  let hash = 0
  for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) >>> 0
  return {
    greet: `${greetByHour()}，${clean}`,
    tail: WELCOME_TAILS[hash % WELCOME_TAILS.length],
  }
}

// ===== 独特欢迎图标（SVG 手绘风，替代大众化 👋）=====
export const WELCOME_SVG = `<svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><defs><radialGradient id="wSun"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#ffae42"/></radialGradient></defs><g stroke="#ffb84d" stroke-width="3" stroke-linecap="round"><line x1="24" y1="3" x2="24" y2="9"/><line x1="24" y1="39" x2="24" y2="45"/><line x1="3" y1="24" x2="9" y2="24"/><line x1="39" y1="24" x2="45" y2="24"/><line x1="9" y1="9" x2="13" y2="13"/><line x1="35" y1="35" x2="39" y2="39"/><line x1="39" y1="9" x2="35" y2="13"/><line x1="13" y1="35" x2="9" y2="39"/></g><circle cx="24" cy="24" r="13" fill="url(#wSun)"/><circle cx="19.5" cy="22" r="1.6" fill="#8a4b00"/><circle cx="28.5" cy="22" r="1.6" fill="#8a4b00"/><path d="M20 27 Q24 31 28 27" stroke="#8a4b00" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="16.5" cy="25.5" r="2" fill="#ff8a8a" opacity=".6"/><circle cx="31.5" cy="25.5" r="2" fill="#ff8a8a" opacity=".6"/></svg>`

// ===== 四季主题：色系 / 飘落粒子 / 强调色 / 按钮 / 角标 / 文案 全联动 =====
export interface Skin {
  a: string; b: string; c: string; accent: string; btn: string; glow: string
  ribbon: string; quote: string; care: string
  particle: 'none' | 'petal' | 'bubble' | 'leaf' | 'snow' | 'lantern'; pcolor: string
}
export const SKINS: Record<string, Skin> = {
  default: {
    a: '#0b3a6b', b: '#0e4b8a', c: '#0a2f59', accent: '#ffd166', btn: '#1668dc', glow: 'rgba(80,170,255,.35)',
    ribbon: '默认 · 深蓝科技', quote: '今天的风很温柔，允许自己慢半拍。', care: '🍵 泡杯热茶，慢慢来也能把事做好',
    particle: 'none', pcolor: ''
  },
  spring: {
    a: '#1d6b5a', b: '#3b9d86', c: '#8d5a86', accent: '#ffe3ee', btn: '#d96a97', glow: 'rgba(255,180,210,.45)',
    ribbon: '春 · 樱粉草绿', quote: '春天来了，处理完待办，出门看看花开吧。', care: '🌸 春风乍暖，早晚温差大，薄外套备着',
    particle: 'petal', pcolor: '#ffc2d9'
  },
  summer: {
    a: '#065f8c', b: '#0e9aa7', c: '#3ec6b8', accent: '#fff3a8', btn: '#0e8f8a', glow: 'rgba(120,240,225,.4)',
    ribbon: '夏 · 碧海晴空', quote: '夏日悠长，记得多喝水，给自己降降温。', care: '☀️ 天气炎热，多补水、别贪凉',
    particle: 'bubble', pcolor: 'rgba(255,255,220,.55)'
  },
  autumn: {
    a: '#7a2e1d', b: '#c05a1f', c: '#e0932f', accent: '#ffe9b0', btn: '#c85a17', glow: 'rgba(255,170,80,.42)',
    ribbon: '秋 · 暖枫鎏金', quote: '秋高气爽，适合把积压的事一件件理顺。', care: '🍁 秋燥渐起，记得润润喉、多喝温水',
    particle: 'leaf', pcolor: '#e86a2c'
  },
  winter: {
    a: '#16294f', b: '#2c4f82', c: '#6b93bd', accent: '#e6f5ff', btn: '#3f6fb0', glow: 'rgba(180,220,255,.4)',
    ribbon: '冬 · 静谧雪蓝', quote: '天冷了，泡杯热茶，慢慢来也能把事做好。', care: '❄️ 天冷路滑，保暖防滑，泡杯热茶吧',
    particle: 'snow', pcolor: '#ffffff'
  },
  newyear: {
    a: '#6e0d18', b: '#b81d2a', c: '#d95b2b', accent: '#ffe08a', btn: '#c02230', glow: 'rgba(255,190,90,.5)',
    ribbon: '春节 · 红金喜庆', quote: '新春快乐，愿你新的一年顺遂安康，万事可期！', care: '🏮 新春安康，好好陪陪家人',
    particle: 'lantern', pcolor: '#ffd166'
  }
}

// 自动按季节套用主题（3~5 春、6~8 夏、9~11 秋、12~2 冬；春节前后由用户手选或节日自动）
export function autoSkinKey(): string {
  const m = new Date().getMonth() + 1
  if (m >= 3 && m <= 5) return 'spring'
  if (m >= 6 && m <= 8) return 'summer'
  if (m >= 9 && m <= 11) return 'autumn'
  return 'winter'
}

// ===== 天气 → 飘落粒子映射（季节定色系，天气定粒子；天气未取到时回退季节自带粒子）=====
export type WeatherParticle = 'sunbeam' | 'softbubble' | 'fog' | 'rain' | 'snow' | 'storm' | 'none'
export function weatherParticle(code: number | null | undefined): WeatherParticle | null {
  if (code === null || code === undefined) return null
  if (code <= 1) return 'sunbeam'
  if (code === 2 || code === 3) return 'softbubble'
  if (code === 45 || code === 48) return 'fog'
  if (code >= 51 && code <= 67) return 'rain'
  if (code >= 71 && code <= 77) return 'snow'
  if (code >= 80 && code <= 82) return 'rain'
  if (code >= 85 && code <= 86) return 'snow'
  if (code >= 95) return 'storm'
  return null
}

// 六角雪花 SVG（带分枝，替代原先的白色圆点）；size 为像素直径
export function snowflakeSvg(size: number, variant = 0): string {
  const c = 12
  const arm = `<g stroke="#ffffff" stroke-width="1.25" stroke-linecap="round" fill="none">
    <path d="M12 2v20M2.34 7l19.32 10M2.34 17l19.32-10"/>
    <path d="M12 5l-2 2M12 5l2 2M12 19l-2-2M12 19l2-2"/>
    <path d="M4.7 8.7l.3 2.7M4.7 8.7l2.6.4M19.3 15.3l-.3-2.7M19.3 15.3l-2.6-.4"/>
    <path d="M4.7 15.3l2.6-.4M4.7 15.3l.3 2.7M19.3 8.7l-2.6.4M19.3 8.7l-.3-2.7"/>
  </g>`
  const core = variant === 1
    ? `<circle cx="${c}" cy="${c}" r="2.1" fill="#ffffff" opacity=".9"/>`
    : `<circle cx="${c}" cy="${c}" r="1.4" fill="#e8f6ff"/>`
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${arm}${core}</svg>`
}

// ===== 应季动植物水印插画（手绘风 SVG，右下角半透明氛围）=====
export const SEASON_ART: Record<string, string> = {
  default: '<svg viewBox="0 0 96 96"><defs><radialGradient id="sd"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#ffae42"/></radialGradient></defs><g stroke="#ffc266" stroke-width="3.5" stroke-linecap="round"><line x1="48" y1="6" x2="48" y2="16"/><line x1="48" y1="80" x2="48" y2="90"/><line x1="6" y1="48" x2="16" y2="48"/><line x1="80" y1="48" x2="90" y2="48"/><line x1="18" y1="18" x2="25" y2="25"/><line x1="71" y1="71" x2="78" y2="78"/><line x1="78" y1="18" x2="71" y2="25"/><line x1="25" y1="71" x2="18" y2="78"/></g><circle cx="48" cy="48" r="24" fill="url(#sd)"/><circle cx="40" cy="45" r="2.6" fill="#8a4b00"/><circle cx="56" cy="45" r="2.6" fill="#8a4b00"/><path d="M41 53 Q48 60 55 53" stroke="#8a4b00" stroke-width="2.8" fill="none" stroke-linecap="round"/><circle cx="34" cy="50" r="3.5" fill="#ff8a8a" opacity=".55"/><circle cx="62" cy="50" r="3.5" fill="#ff8a8a" opacity=".55"/></svg>',
  spring: '<svg viewBox="0 0 96 96"><path d="M14 78 Q34 66 46 40" stroke="#6b4a3a" stroke-width="3.5" fill="none" stroke-linecap="round"/><g fill="#ff9ec4"><circle cx="44" cy="36" r="9"/><circle cx="56" cy="30" r="9"/><circle cx="50" cy="44" r="9"/><circle cx="38" cy="46" r="9"/><circle cx="52" cy="22" r="9"/></g><circle cx="47" cy="36" r="6.5" fill="#ffe27a"/><path d="M22 62 Q34 56 42 66 Q34 74 22 62 Z" fill="#4a8f6d"/><g transform="translate(60,52)"><path d="M0 10 Q12 -2 24 10 Q12 6 0 10 Z" fill="#2b3f5c"/><path d="M12 6 Q20 -8 32 -4 Q22 2 12 6 Z" fill="#3b557a"/></g></svg>',
  summer: '<svg viewBox="0 0 96 96"><ellipse cx="44" cy="72" rx="30" ry="10" fill="#2f9e7e"/><path d="M44 72 L44 30" stroke="#2f7d63" stroke-width="3"/><path d="M44 46 Q66 32 74 56 Q58 62 44 46 Z" fill="#3cb38e"/><circle cx="44" cy="30" r="12" fill="#ff9ec4"/><circle cx="36" cy="30" r="6" fill="#ffc2d9"/><circle cx="52" cy="30" r="6" fill="#ffc2d9"/><circle cx="44" cy="30" r="5" fill="#ffe27a"/><g transform="translate(64,20)"><ellipse cx="10" cy="10" rx="9" ry="3" fill="#66d9e8" opacity=".8"/><ellipse cx="10" cy="10" rx="3" ry="9" fill="#66d9e8" opacity=".8"/><circle cx="10" cy="10" r="2.5" fill="#1e6b7a"/></g></svg>',
  autumn: '<svg viewBox="0 0 96 96"><path d="M20 78 Q30 50 48 44 Q66 40 72 60 Q76 80 56 84 Q34 88 20 78 Z" fill="#d9823b"/><circle cx="66" cy="34" r="17" fill="#e8954a"/><circle cx="56" cy="22" r="7" fill="#e8954a"/><circle cx="76" cy="22" r="7" fill="#e8954a"/><circle cx="61" cy="31" r="2.2" fill="#5a3112"/><circle cx="71" cy="31" r="2.2" fill="#5a3112"/><path d="M64 37 Q66 40 68 37" stroke="#5a3112" stroke-width="1.8" fill="none"/><path d="M30 22 L36 16 L42 22 L39 22 L39 30 L33 30 L33 22 Z" fill="#e65c2c"/><path d="M18 40 L24 34 L30 40 L27 40 L27 48 L21 48 L21 40 Z" fill="#f0a03c"/></svg>',
  winter: '<svg viewBox="0 0 96 96"><ellipse cx="48" cy="76" rx="28" ry="8" fill="#dceeff"/><circle cx="48" cy="54" r="20" fill="#ffffff"/><circle cx="35" cy="32" r="8" fill="#ffffff"/><circle cx="61" cy="32" r="8" fill="#ffffff"/><circle cx="41" cy="52" r="2.2" fill="#2c4f82"/><circle cx="55" cy="52" r="2.2" fill="#2c4f82"/><path d="M46 58 Q48 61 50 58" stroke="#e07b39" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M48 45 L48 40 M48 45 L44 42 M48 45 L52 42" stroke="#e07b39" stroke-width="2.6" stroke-linecap="round"/><circle cx="48" cy="64" r="2.5" fill="#ff8a8a"/><g fill="#bfe0ff"><circle cx="18" cy="24" r="2.5"/><circle cx="78" cy="20" r="2.5"/><circle cx="76" cy="58" r="2"/><circle cx="20" cy="56" r="2"/></g></svg>',
  newyear: '<svg viewBox="0 0 96 96"><rect x="40" y="8" width="16" height="6" rx="2" fill="#ffd166"/><ellipse cx="48" cy="36" rx="22" ry="24" fill="#e63946"/><path d="M30 30 Q48 24 66 30 M30 42 Q48 36 66 42" stroke="#ffd166" stroke-width="2" fill="none" opacity=".7"/><rect x="40" y="58" width="16" height="5" rx="2" fill="#ffd166"/><path d="M48 63 L48 78 M42 78 L54 78" stroke="#ffd166" stroke-width="2.5" stroke-linecap="round"/><text x="48" y="42" text-anchor="middle" font-size="18" fill="#ffd166" font-weight="bold">福</text><circle cx="18" cy="22" r="3" fill="#ffd166"/><circle cx="80" cy="26" r="3" fill="#ffd166"/></svg>'
}

// ===== 业务流程温柔文案（提交 / 删除 / 撤回 / 退回 / 校验柔化）=====
export const WARM_COPY = {
  submit: {
    leave: '请假申请已提交，泡杯茶等审批吧～',
    reimbursement: '报销申请已提交，辛苦跑腿啦，安心等审批～',
    entertainment: '招待申请已提交，先去忙别的吧～',
    meeting: '会议已创建，记得提前通知参会同事哦～',
    businessTrip: '出差申请已提交，一路顺利，等审批消息～',
    collaboration: '已追加协同对象，相关人员会收到通知～',
    default: '提交成功，泡杯茶等审批吧～'
  },
  deleteConfirm: (label: string) => `确定要删掉这条${label}吗？删了就找不回来咯～`,
  deleteOk: '已删除，列表又清爽了一点～',
  withdrawConfirm: (label: string) => `确定要撤回这条${label}吗？撤回后变为「已撤回」，需要时可重新整理再提～`,
  withdrawOk: '已撤回，需要时随时可以再整理重提～',
  returnConfirm: (label: string) => `要把这条${label}退回给申请人补充吗？写句说明会更好沟通～`,
  returnOk: '已退回，申请人会收到补充提示～',
  waitingTip: '审批人在处理中，先去忙别的吧，有结果会第一时间告诉你～'
}

// 表单校验柔化：把生硬提示换成温和说法（保留原意，仅去命令感）
export function softenValidation(msg: string): string {
  const map: Record<string, string> = {
    '请选择上午或下午': '还没选上午或下午哦，选一下就好～',
    '合计金额必须大于0': '合计金额得大于 0 哦，再核对一下～',
    '选择了「其他（请注明）」的费用项必须填写费用说明': '选了「其他」的话，麻烦补一句费用说明～',
    '请至少选择一个协同对象': '至少选一个协同对象哦，选好再提交～',
    '请输入用户名': '先填一下用户名吧～',
    '请输入密码': '密码还没填哦～',
    '请输入验证码': '填一下验证码就可以登录啦～',
  }
  return map[msg] || msg
}
