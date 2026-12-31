export interface MonthlyReportSections {
  summary: string
  highlights: string
  problems: string
  nextPlan: string
  coordination: string
}

// 报告类型：monthly=工作月报，midyear=年中总结(7月填)，annual=年终总结(12月~次年春节前填)
export type ReportType = 'monthly' | 'midyear' | 'annual'

export const REPORT_TYPES: { value: ReportType; label: string }[] = [
  { value: 'monthly', label: '工作月报' },
  { value: 'midyear', label: '年中总结' },
  { value: 'annual', label: '年终总结' }
]

export const normalizeReportType = (v: unknown): ReportType =>
  v === 'midyear' || v === 'annual' ? v : 'monthly'

// 存储层固定标签：与历史数据一致，content/plan 里的【】永不随类型变化，保证解析兼容
const SECTION_TITLES: Record<keyof MonthlyReportSections, string> = {
  summary: '本月工作总结',
  highlights: '工作亮点与成果',
  problems: '遇到的问题及处理',
  nextPlan: '下月工作计划',
  coordination: '需协调支持事项'
}

// 显示层文案：按报告类型切换栏目标题/提示语，键名不变
export interface SectionDef {
  key: keyof MonthlyReportSections
  label: string
  title: string
  placeholder: string
}

const SECTION_DISPLAY: Record<ReportType, Omit<SectionDef, 'key'>[]> = {
  monthly: [
    { label: '一、本月工作总结', title: '一、本月工作总结', placeholder: '本月完成的主要工作、任务及进展' },
    { label: '二、工作亮点与成果', title: '二、工作亮点与成果', placeholder: '重点成果、关键数据、里程碑（可留空）' },
    { label: '三、遇到的问题及处理', title: '三、遇到的问题及处理', placeholder: '遇到的困难、风险及处理办法（可留空）' },
    { label: '四、下月工作计划', title: '四、下月工作计划', placeholder: '下月计划开展的重点工作' },
    { label: '五、需协调支持事项', title: '五、需协调支持事项', placeholder: '需上级或相关部门配合的事项（可留空）' }
  ],
  midyear: [
    { label: '一、上半年工作总结', title: '一、上半年工作总结', placeholder: '上半年完成的主要工作、任务及进展' },
    { label: '二、上半年亮点与成果', title: '二、上半年亮点与成果', placeholder: '重点成果、关键数据、里程碑（可留空）' },
    { label: '三、存在的问题及处理', title: '三、存在的问题及处理', placeholder: '遇到的困难、风险及处理办法（可留空）' },
    { label: '四、下半年工作计划', title: '四、下半年工作计划', placeholder: '下半年计划开展的重点工作' },
    { label: '五、需协调支持事项', title: '五、需协调支持事项', placeholder: '需上级或相关部门配合的事项（可留空）' }
  ],
  annual: [
    { label: '一、全年工作总结', title: '一、全年工作总结', placeholder: '全年完成的主要工作、任务及进展' },
    { label: '二、全年亮点与成果', title: '二、全年亮点与成果', placeholder: '重点成果、关键数据、里程碑（可留空）' },
    { label: '三、存在的问题及处理', title: '三、存在的问题及处理', placeholder: '遇到的困难、风险及处理办法（可留空）' },
    { label: '四、明年工作计划', title: '四、明年工作计划', placeholder: '明年计划开展的重点工作' },
    { label: '五、需协调支持事项', title: '五、需协调支持事项', placeholder: '需上级或相关部门配合的事项（可留空）' }
  ]
}

const SECTION_KEYS: (keyof MonthlyReportSections)[] = ['summary', 'highlights', 'problems', 'nextPlan', 'coordination']

// 按报告类型返回 5 栏显示定义（键名固定，仅文案切换）
export const sectionDefs = (type: ReportType): SectionDef[] => {
  const defs = SECTION_DISPLAY[normalizeReportType(type)]
  return SECTION_KEYS.map((key, i) => ({ key, ...defs[i] }))
}

const CONTENT_KEYS: (keyof MonthlyReportSections)[] = ['summary', 'highlights', 'problems']
const PLAN_KEYS: (keyof MonthlyReportSections)[] = ['nextPlan', 'coordination']

export const emptySections = (): MonthlyReportSections => ({
  summary: '',
  highlights: '',
  problems: '',
  nextPlan: '',
  coordination: ''
})

export const buildContent = (s: MonthlyReportSections): string => {
  return CONTENT_KEYS
    .map((key) => {
      const val = (s[key] || '').trim()
      return val ? `【${SECTION_TITLES[key]}】\n${val}` : ''
    })
    .filter(Boolean)
    .join('\n\n')
}

export const buildPlan = (s: MonthlyReportSections): string => {
  return PLAN_KEYS
    .map((key) => {
      const val = (s[key] || '').trim()
      return val ? `【${SECTION_TITLES[key]}】\n${val}` : ''
    })
    .filter(Boolean)
    .join('\n\n')
}

const parseSections = (text: string, keys: (keyof MonthlyReportSections)[]): Partial<MonthlyReportSections> => {
  const result: Partial<MonthlyReportSections> = {}
  keys.forEach((key) => { result[key] = '' })
  if (!text) return result
  const regex = /【([^】]+)】\s*([\s\S]*?)(?=【[^】]+】|$)/g
  let match
  while ((match = regex.exec(text))) {
    const title = match[1].trim()
    const content = match[2].trim()
    const key = keys.find((k) => SECTION_TITLES[k] === title)
    if (key) result[key] = content
  }
  return result
}

export const sectionsFromReport = (content: string, plan: string): MonthlyReportSections => {
  const fromContent = parseSections(content || '', CONTENT_KEYS)
  const fromPlan = parseSections(plan || '', PLAN_KEYS)
  return {
    ...emptySections(),
    ...fromContent,
    ...fromPlan
  }
}

// 详情展示：按报告类型输出非空栏目（标题去掉中文序号前缀，与历史列表展示口径一致）
export const nonEmptySections = (
  s: MonthlyReportSections,
  type: ReportType = 'monthly'
): { key: keyof MonthlyReportSections; title: string; content: string }[] => {
  return sectionDefs(type)
    .map((def) => ({
      key: def.key,
      title: def.label.replace(/^[一二三四五]、/, ''),
      content: (s[def.key] || '').trim()
    }))
    .filter((sec) => sec.content)
}

export const autoReportTitle = (month: string): string => {
  return month ? `${month}工作月报` : ''
}

// 按报告类型生成标题：
// - monthly: 周期形如「2026年12月」→「2026年12月工作月报」
// - midyear: 周期形如「2026年」→「2026年年中总结」
// - annual:  周期形如「2026年」→「2026年年终总结」
export const reportTitle = (type: ReportType, period: string): string => {
  if (!period) return ''
  const t = normalizeReportType(type)
  if (t === 'midyear') return `${period}年中总结`
  if (t === 'annual') return `${period}年终总结`
  return `${period}工作月报`
}

// 年终总结「考核年度」：除夕/春节多在 1~2 月，1~2 月仍属上一年度收尾期，
// 此时默认填报上一年年终总结；3 月起进入新年度，默认填报当年年终总结。
// 年份下拉仍提供前后若干年，用户可随时手动改选任意年度。
export const annualAssessmentYear = (now: Date = new Date()): number => {
  const month = now.getMonth() + 1
  return month <= 2 ? now.getFullYear() - 1 : now.getFullYear()
}

// 年中/年终的年份选项：当前年份前后各 2 年，覆盖补填与提前查看
export const availableYears = (): string[] => {
  const nowYear = new Date().getFullYear()
  const years: string[] = []
  for (let y = nowYear - 2; y <= nowYear + 2; y++) years.push(`${y}年`)
  return years
}

// 从周期值中提取年份数字（如「2026年12月」或「2026年」→ 2026）
export const yearOfPeriod = (period: string): number => {
  const m = (period || '').match(/(\d{4})/)
  return m ? Number(m[1]) : new Date().getFullYear()
}
