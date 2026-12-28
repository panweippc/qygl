/**
 * 销售四表「新增/改动变色提示 + 看过即取消」(需求 6A + A1)。
 * 判定口径：created_at 在近 N 天（默认 3 天）→ 整行浅绿=新增；
 * 否则 updated_at 在近 N 天 → 整行浅黄=改动。
 * 已读指纹：按「用户名 + 表类型」在 localStorage 存「记录ID:当前时间戳」，
 * 点开编辑/版本/拜访记录弹窗即写入；之后该行时间戳若变化（有新改动），指纹失效、自动重新提醒。
 */
const HIGHLIGHT_DAYS = 3
const STORE_PREFIX = 'sales.row-seen.'

function storeKey(type: string): string {
  let user = ''
  try { user = String(localStorage.getItem('username') || '') } catch {}
  return `${STORE_PREFIX}${user || 'anon'}.${type}`
}

function readSeenSet(type: string): Set<string> {
  try {
    const raw = localStorage.getItem(storeKey(type)) || '[]'
    const arr = JSON.parse(raw)
    return new Set(Array.isArray(arr) ? arr.map(String) : [])
  } catch { return new Set() }
}

function writeSeenSet(type: string, set: Set<string>) {
  try {
    // 控制体积：最多保留 800 条指纹，超出丢弃最早写入的
    const arr = [...set].slice(-800)
    localStorage.setItem(storeKey(type), JSON.stringify(arr))
  } catch {}
}

/** MySQL DATETIME('YYYY-MM-DD HH:mm:ss') / ISO 统一转毫秒时间戳 */
function toTs(v: any): number {
  if (!v) return 0
  const s = String(v).trim().replace(' ', 'T')
  const t = Date.parse(s)
  return Number.isNaN(t) ? 0 : t
}

/** 该行当前时间戳（作为已读指纹的一部分；改动后变化即重新提醒） */
export function rowStamp(row: any): string {
  return String(row?.updated_at || row?.created_at || '')
}

/** 变色类型：'new' | 'upd' | '' */
export function alertKind(row: any): 'new' | 'upd' | '' {
  const now = Date.now()
  const span = HIGHLIGHT_DAYS * 24 * 3600 * 1000
  const created = toTs(row?.created_at)
  const updated = toTs(row?.updated_at)
  if (created && now - created <= span && created <= now + 60000) return 'new'
  if (updated && now - updated <= span && updated <= now + 60000) return 'upd'
  return ''
}

/** 是否已看过该行当前版本 */
export function isRowSeen(type: string, row: any): boolean {
  const stamp = rowStamp(row)
  if (!stamp || !row?.id) return false
  return readSeenSet(type).has(`${row.id}:${stamp}`)
}

/** 标记该行当前版本为「已看过」 */
export function markRowSeen(type: string, row: any) {
  const stamp = rowStamp(row)
  if (!stamp || !row?.id) return
  const set = readSeenSet(type)
  set.add(`${row.id}:${stamp}`)
  writeSeenSet(type, set)
}

/** 供 el-table :row-class-name 使用；seenTick 仅用于触发响应式重算 */
export function rowHighlightClass(type: string, row: any, seenTick?: number): string {
  void seenTick
  const kind = alertKind(row)
  if (!kind || isRowSeen(type, row)) return ''
  return kind === 'new' ? 'sft-row-new' : 'sft-row-upd'
}
