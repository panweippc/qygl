/**
 * 多日请假/出差「半天时段规则」统一工具（请假/出差/报销共用，单一口径）
 * 交互：起止日期确定后按「规则行」逐条指定单个半天日期 + 上午/下午（半天占少数时一两条即可，
 *       0 条即全部整天；每条可删、可加多条）；组件把规则按行序覆盖展开为逐日半天数组 HalfDayDate[]，
 *       天数 = 日历天数(含首尾) − 0.5 × 半天日期数。
 */

export interface HalfDayDate {
  date: string            // YYYY-MM-DD
  period: '上午' | '下午'
}

const MS_DAY = 1000 * 60 * 60 * 24

/** 把 Date / 字符串统一归一化为本地 YYYY-MM-DD（避免时区与斜杠格式差异） */
export function toISODate(input: any): string {
  if (!input) return ''
  if (input instanceof Date) {
    if (isNaN(input.getTime())) return ''
    return `${input.getFullYear()}-${String(input.getMonth() + 1).padStart(2, '0')}-${String(input.getDate()).padStart(2, '0')}`
  }
  const m = String(input).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''
}

function parseDate(s: string): Date | null {
  const iso = toISODate(s)
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return isNaN(date.getTime()) ? null : date
}

/** 枚举起止日期之间所有日期（含首尾），返回 YYYY-MM-DD；超过 60 天截断防呆 */
export function enumerateDates(startDate?: string, endDate?: string): string[] {
  const s = parseDate(startDate || '')
  const e = parseDate(endDate || '')
  if (!s || !e || e.getTime() < s.getTime()) return []
  const out: string[] = []
  const cur = new Date(s.getFullYear(), s.getMonth(), s.getDate())
  const end = new Date(e.getFullYear(), e.getMonth(), e.getDate())
  while (cur.getTime() <= end.getTime() && out.length < 60) {
    const y = cur.getFullYear()
    const m = String(cur.getMonth() + 1).padStart(2, '0')
    const d = String(cur.getDate()).padStart(2, '0')
    out.push(`${y}-${m}-${d}`)
    cur.setDate(cur.getDate() + 1)
  }
  return out
}

/** 计算自定义时长天数：日历天数 − 0.5 × 落在区间内的半天日期数 */
export function calcDaysWithHalf(startDate?: string, endDate?: string, halfDates: HalfDayDate[] = []): number {
  const dates = enumerateDates(startDate, endDate)
  if (!dates.length) return 0
  const set = new Set(dates)
  const halfCount = (halfDates || []).filter(h => h && set.has(h.date) && (h.period === '上午' || h.period === '下午')).length
  const days = dates.length - halfCount * 0.5
  return days > 0 ? days : 0
}

/** 取最后一个半天时段，用于兼容旧 halfDayPeriod 展示（X天半·上午/下午） */
export function lastHalfPeriod(halfDates: HalfDayDate[] = []): string {
  if (!halfDates || !halfDates.length) return ''
  const sorted = [...halfDates].filter(h => h && h.period).sort((a, b) => a.date.localeCompare(b.date))
  return sorted.length ? sorted[sorted.length - 1].period : ''
}

/** 序列化为 JSON 字符串（落库用；空数组存 null） */
export function serializeHalfDates(halfDates: HalfDayDate[] = []): string | null {
  const valid = (halfDates || []).filter(h => h && h.date && (h.period === '上午' || h.period === '下午'))
  return valid.length ? JSON.stringify(valid) : null
}

/** 反序列化（兼容 JSON 字符串、数组、旧版 null） */
export function parseHalfDates(raw: any): HalfDayDate[] {
  if (!raw) return []
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!Array.isArray(arr)) return []
    return arr
      .filter(h => h && h.date && (h.period === '上午' || h.period === '下午'))
      .map(h => ({ date: String(h.date).slice(0, 10), period: h.period as '上午' | '下午' }))
  } catch { return [] }
}

/** 点选某天时段：period 为空则取消该天半天（恢复全天） */
export function toggleHalfDate(halfDates: HalfDayDate[], date: string, period: '' | '上午' | '下午'): HalfDayDate[] {
  const rest = (halfDates || []).filter(h => h.date !== date)
  return period ? [...rest, { date, period }] : rest
}

/** 从旧 halfDayPeriod（仅最后半天）+ endDate 迁移为半天日期数组，保证历史数据编辑回填不丢 */
export function fromLegacyHalfPeriod(endDate?: string, halfDayPeriod?: string): HalfDayDate[] {
  if (!endDate || !halfDayPeriod || (halfDayPeriod !== '上午' && halfDayPeriod !== '下午')) return []
  return [{ date: endDate.slice(0, 10), period: halfDayPeriod }]
}
