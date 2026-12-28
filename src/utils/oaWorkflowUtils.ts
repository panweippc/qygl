/**
 * 报销「其他费用」类型选项。分组 + 可搜索下拉，尽量覆盖常见差旅支出，
 * 减少申请人被迫选「其他」导致财务看不出费用性质的情况。
 */
export const REIMBURSEMENT_FEE_TYPE_GROUPS = [
  { label: '车辆费用', options: ['油费', '过路费/高速费', '停车费', '车辆维修保养', '洗车费', '充电费', '租车费'] },
  { label: '交通费用', options: ['火车票', '机票', '长途汽车票', '船票', '市内打车费', '公交/地铁费', '行李托运费'] },
  { label: '餐饮招待', options: ['餐饮费', '业务招待费', '礼品费'] },
  { label: '办公行政', options: ['办公用品', '快递/邮寄费', '印刷/文印费', '通信费', '网络费'] },
  { label: '差旅杂项', options: ['签证/证件费', '保险费', '培训费', '会议费', '资料/材料费', '样品费', '搬运费', '维修费', '检验/验货费', '报关费', '政府规费'] },
  { label: '其他', options: ['其他（请注明）'] }
]

/** 选中该项时必须填写费用说明，否则财务无法判断费用性质 */
export const REIMBURSEMENT_OTHER_FEE_TYPE = '其他（请注明）'

/** 详情字段金额展示：无值或为 0 时留空，有值时保留两位小数并带 ¥ */
const detailMoneyText = (v: any): string => {
  if (v === null || v === undefined || v === '') return ''
  const n = Number(v)
  return Number.isFinite(n) && n !== 0 ? `¥${n.toFixed(2)}` : ''
}

/** 详情字段带符号金额（退/补）：无值或为 0 时留空，正数带 +，负数带 - */
const detailSignedMoneyText = (v: any): string => {
  if (v === null || v === undefined || v === '') return ''
  const n = Number(v)
  if (!Number.isFinite(n) || n === 0) return ''
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}`
}

/** 申请类型 → 编号前缀（申请名称两字拼音首字母） */
export const APPLICATION_CODE_PREFIX: Record<string, string> = {
  leave: 'QJ', reimbursement: 'BX', entertainment: 'ZD',
  meeting: 'HY', businessTrip: 'CC', project: 'XT'
}

/** 申请编号统一展示：优先持久化编号，回退老编号(project_code/trip_code)，再回退带类型前缀的 seqNo，最后带前缀 id */
export const displayApplicationCode = (row: any, type?: string): string => {
  if (!row) return ''
  if (row.application_code) return String(row.application_code)
  if (type === 'project' && row.project_code) return String(row.project_code)
  if (type === 'businessTrip' && row.trip_code) return String(row.trip_code)
  const prefix = APPLICATION_CODE_PREFIX[type || ''] || ''
  if (row.seqNo) return String(row.seqNo)
  return row.id ? `${prefix}${String(row.id).padStart(4, '0')}` : ''
}

/** 报销单/详情里「其他费用」的展示文本：选了「其他」则显示说明，否则显示类型 */
const otherFeeCellText = (s: any): string => {
  const type = String(s?.otherFeeType || '')
  if (!type) return ''
  if (type === REIMBURSEMENT_OTHER_FEE_TYPE && s?.otherFeeNote) return String(s.otherFeeNote)
  return type
}

const escapeHtmlText = (v: any): string => String(v ?? '').replace(/[&<>"']/g, (c: string) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c] as string))

export const extractRealName = (name: string): string => {
  if (!name) return ''
  const match = name.match(/^emp_(.+?)_\d+$/)
  if (match) {
    return match[1]
  }
  return name
}

/**
 * 判断某条申请的审批人是否已经做过处理动作（批准/拒绝/退回/转交）。
 * 依据 result 链中的「审批人:动作」标记。申请人自己的「重新提交/撤回」不算。
 * 用于「撤回」按钮的置灰逻辑：审批人已处理则申请人不可再撤回。
 */
export const hasApproverActed = (row: any): boolean => {
  const r = row?.result || ''
  return /:(批准|拒绝|退回|转交)/.test(r)
}


/**
 * 打印纸质表单（使用 iframe 隔离打印，避免弹窗拦截问题）
 * @param html 纸质表单 HTML 内容
 * @param title 打印窗口标题
 */
export const printForm = (html: string, title?: string) => {
  // 创建隐藏的 iframe 用于打印（优先使用 iframe 方案，避免弹窗拦截）
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;border:0;';
  iframe.name = 'print-frame';
  document.body.appendChild(iframe);

  const iDoc = iframe.contentWindow?.document;
  if (!iDoc) {
    console.error('无法创建打印 iframe');
    alert('打印失败：无法初始化打印组件');
    return;
  }

  // 写入表单内容到 iframe
  iDoc.open();
  iDoc.write(html);
  iDoc.close();

  if (title) {
    try {
      iDoc.title = title;
    } catch {
      // 某些浏览器可能不允许修改 iframe 文档标题
    }
  }

  // 等待内容加载完成后触发打印
  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      // 延迟移除 iframe，给打印对话框足够时间显示
      setTimeout(() => {
        if (iframe.parentNode) {
          document.body.removeChild(iframe);
        }
      }, 5000);
    } catch (e) {
      console.error('触发打印失败:', e);
    }
  };

  // 确保 iframe 加载完成后再打印
  if (iframe.contentDocument?.readyState === 'complete') {
    triggerPrint();
  } else {
    iframe.onload = triggerPrint;
    // 设置超时保护
    setTimeout(triggerPrint, 1000);
  }
};

export const formatDate = (date: any, showTime: boolean = true) => {
  if (!date) return ''
  let dateObj: Date
  if (typeof date === 'string') {
    if (date.includes(' ')) {
      const [datePart, timePart] = date.split(' ')
      const isoString = `${datePart}T${timePart}Z`
      dateObj = new Date(isoString)
    } else {
      dateObj = new Date(date)
    }
  } else {
    dateObj = date instanceof Date ? date : new Date(date)
  }
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Shanghai'
  }
  if (showTime) {
    options.hour = '2-digit'
    options.minute = '2-digit'
    options.hour12 = false
  }
  return dateObj.toLocaleString('zh-CN', options)
}

export const getStatusClass = (status: string) => {
  switch (status) {
    case '审批中':
    case '待审批':
    case 'pending':
      return 'status-pending'
    case '已批准':
    case 'approved':
      return 'status-approved'
    case '已拒绝':
    case '拒绝':
    case 'rejected':
      return 'status-rejected'
    case '已取消':
      return 'status-cancelled'
    case '已撤回':
    case 'withdrawn':
      return 'status-withdrawn'
    case '已退回':
    case 'returned':
      return 'status-returned'
    case '已删除':
    case 'deleted':
      return 'status-deleted'
    case '待处理':
      return 'status-pending-blue'
    case '已处理':
      return 'status-processed-green'
    // 协同申请状态
    case 'notifying':
      return 'status-pending-blue'
    case 'collecting':
      return 'status-pending'
    case 'processing':
      return 'status-pending-blue'
    case 'closed':
      return 'status-processed-green'
    default:
      return 'status-default'
  }
}

export const getStatusText = (status: string) => {
  switch (status) {
    // 「已取消」为历史状态值，统一展示为「已撤回」
    case '已取消':
      return '已撤回'
    case 'pending':
      return '审批中'
    case 'approved':
      return '已批准'
    case 'rejected':
      return '已拒绝'
    case 'cancelled':
    case 'withdrawn':
      return '已撤回'
    case 'returned':
      return '已退回'
    case 'deleted':
      return '已删除'
    // 协同申请状态
    case 'notifying':
      return '通知确认中'
    case 'collecting':
      return '意见收集中'
    case 'processing':
      return '协同进行中'
    case 'closed':
      return '已结束'
    default:
      return status
  }
}

export const getLeaveTypeText = (type: string) => {
  const typeMap: Record<string, string> = {
    'personal': '事假',
    'sick': '病假',
    'annual': '年假',
    'wedding': '婚假',
    'maternity': '产假',
    'other': '其他'
  }
  if (type === '??') {
    return '其他'
  }
  return typeMap[type] || type
}

export const getLeaveTypeClass = (type: string) => {
  const chineseType = getLeaveTypeText(type)
  const typeClasses: Record<string, string> = {
    '事假': 'type-personal',
    '病假': 'type-sick',
    '年假': 'type-annual',
    '婚假': 'type-wedding',
    '产假': 'type-maternity',
    '其他': 'type-other'
  }
  return typeClasses[chineseType] || 'type-default'
}

export const getReimburseTypeClass = (type: string) => {
  const typeClasses: Record<string, string> = {
    '差旅费': 'type-travel',
    '办公用品': 'type-office',
    '餐饮费': 'type-meal',
    '交通费': 'type-transport',
    '其他': 'type-other'
  }
  return typeClasses[type] || 'type-default'
}

export const getTripTypeClass = (type: string) => {
  const map: Record<string, string> = {
    '国内出差': 'type-domestic',
    '国外出差': 'type-international'
  }
  return map[type] || 'type-domestic'
}

export const getProjectTypeClass = (type: string) => {
  const map: Record<string, string> = {
    '研发项目': 'type-research',
    '市场项目': 'type-market',
    '运营项目': 'type-operation',
    '基建项目': 'type-construction',
    '其他项目': 'type-other',
    '跨部门协作': 'type-research',
    '联合支持': 'type-operation',
    '资源协调': 'type-market',
    '信息共享': 'type-operation',
    '任务督办': 'type-research',
    '方案评审': 'type-market',
    '流程优化': 'type-construction',
    '其他': 'type-other'
  }
  return map[type] || 'type-other'
}

export const getPriorityClass = (priority: string) => {
  const map: Record<string, string> = {
    '高': 'priority-high',
    '中': 'priority-medium',
    '低': 'priority-low'
  }
  return map[priority] || 'priority-low'
}

export const getApprovalTypeName = (type: string) => {
  const typeMap: Record<string, string> = {
    leave: '请假申请',
    reimbursement: '报销申请',
    meeting: '会议申请',
    project: '协同申请',
    businessTrip: '出差申请',
    entertainment: '招待申请'
  }
  return typeMap[type] || type
}

export const getApplicationTypeLabel = (type: string) => {
  const typeMap: Record<string, string> = {
    'leave': '请假申请',
    'reimbursement': '报销申请',
    'meeting': '会议申请',
    'project': '协同申请',
    'businessTrip': '出差申请',
    'entertainment': '招待申请'
  }
  return typeMap[type] || type
}

export const formatDays = (days: any, halfDayPeriod?: string) => {
  const num = Number(days)
  if (isNaN(num)) return days || '-'
  if (Math.abs(num - 0.5) < 0.001) {
    return halfDayPeriod ? `半天（${halfDayPeriod}）` : '半天'
  }
  if (num === Math.floor(num)) return Math.floor(num) + '天'
  // X天半（如 3.5 天 → "3天半"），halfDayPeriod 为最后半天的时段
  const whole = Math.floor(num)
  if (Math.abs(num - whole - 0.5) < 0.001) {
    return halfDayPeriod ? `${whole}天半（${halfDayPeriod}）` : `${whole}天半`
  }
  return num + '天'
}

const buildReimbursementDetailFields = (item: any): Record<string, string> => {
  let extra: Record<string, string> = {}
  try {
    const raw = item.detail
    const d = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {}
    if (d.projectName) extra['项目名称'] = d.projectName
    const rawSegs = Array.isArray(d.segments) && d.segments.length > 0
      ? d.segments
      : (d.departureDate || d.departureTime
        ? [{ departureDate: d.departureTime || d.departureDate, departureLocation: d.departureLocation, arrivalDate: d.arrivalTime || d.arrivalDate, arrivalLocation: d.arrivalLocation, days: d.allowanceDays }]
        : [])
    // 过滤掉非差旅费提交时残留的空行程段，避免详情出现「第1段： → 」空行
    const segs = rawSegs.filter((s: any) =>
      s.departureDate || s.departureLocation || s.arrivalLocation || s.transport ||
      (Number(s.transportAmount) || 0) || (Number(s.allowanceAmount) || 0) ||
      (Number(s.lodgingAmount) || 0) || (Number(s.localTransportAmount) || 0) ||
      (Array.isArray(s.otherFees) && s.otherFees.length > 0)
    )
    if (segs.length > 0) {
      const lines = segs.map((s: any, i: number) => {
        const base = `第${i + 1}段：${s.departureDate || s.departureTime || ''} ${s.departureLocation || ''} → ${s.arrivalDate || s.arrivalTime || ''} ${s.arrivalLocation || ''}${s.days ? `（${s.days}天）` : ''}`
        const toFee = (f: any) => ({
          label: otherFeeCellText(f.type !== undefined ? { otherFeeType: f.type, otherFeeNote: f.note } : f) || '其他费用',
          amount: Number(f.amount ?? f.otherAmount) || 0
        })
        const feeList = Array.isArray(s.otherFees)
          ? s.otherFees.map(toFee)
          : (s.otherFeeType || Number(s.otherAmount) ? [toFee(s)] : [])
        const parts = feeList.filter(f => f.amount).map(f => `${f.label} ¥${f.amount.toFixed(2)}`)
        if (!parts.length) return base
        return `${base}（其他费用：${parts.join('、')}）`
      })
      extra['行程安排'] = lines.join('\n')
    }
    const preText = detailMoneyText(d.preBorrowedAmount)
    if (preText) extra['预借金额'] = preText
    const refundText = detailSignedMoneyText(d.refundAmount)
    if (refundText) extra['退/补金额'] = refundText
  } catch {}
  return extra
}

export const getDetailFields = (item: any, type: string, currentUsername: string) => {
  const fields: Record<string, Record<string, string>> = {
    leave: {
      '申请人': item.applicant || currentUsername,
      '请假类型': item.leaveType,
      '开始日期': item.startDate,
      '结束日期': item.endDate,
      '请假天数': formatDays(item.days, item.halfDayPeriod),
      '请假原因': item.reason,
      '负责人': item.approver || '-',
      '提交时间': item.submitDate
    },
    reimbursement: {
      '申请人': item.applicant || currentUsername,
      '报销类型': item.reimburseType,
      '合计金额': detailMoneyText(item.amount),
      '报销日期': item.reimburseDate,
      '报销事由': item.reason,
      ...buildReimbursementDetailFields(item),
      '审批人': item.approver || '-',
      '提交时间': item.submitDate
    },
    meeting: {
      '组织者': item.organizer || currentUsername,
      '会议主题': item.title,
      '会议日期': item.meetingDate,
      '会议时间': item.meetingTime,
      '会议地点': item.location,
      '参会人员': item.participants,
      '会议议程': item.agenda,
      '审批人': item.approver || '-',
      '创建时间': item.submitDate
    },
    project: (() => {
      const fields: Record<string, string> = {
        '发起人': item.applicant_name || item.applicant || currentUsername,
        '协同事项名称': item.projectName || item.project_name || '-',
        '协作类型': item.projectType || item.project_type || '-',
        '协同背景': item.description || '-',
        '期望产出': item.objectives || item.objective || '-',
        '优先级': item.priority || '-',
        '提交时间': item.submitDate || item.created_at || '-'
      }
      // 截止时间（可选）：存在则展示
      if (item.expireAt || item.expire_at) {
        fields['截止时间'] = item.expireAt || item.expire_at || '-'
      }
      return fields
    })(),
    businessTrip: {
      '申请人': item.applicant || currentUsername,
      '同行人员': item.companion || '',
      '目的地': item.destination,
      '出差意向': item.purpose || '',
      '出差开始时间': item.startDate || '',
      '出差结束时间': item.endDate || '',
      '出差天数': formatDays(item.days),
      '预估费用': detailMoneyText(item.estimatedCost),
      '提交时间': item.submitDate
    },
    entertainment: {
      '申请人': item.applicant || currentUsername,
      '客户名称': item.guestName,
      '招待单位': item.guestUnit || item.guest_unit || '',
      '招待人数': item.guestCount + '人',
      '场　所': item.location || '',
      '费用类型': item.expenseType,
      '招待金额': detailMoneyText(item.expenseAmount),
      '招待日期': item.expenseDate,
      '招待事由': item.purpose,
      '审批人': item.approver || '-',
      '提交时间': item.submitDate
    }
  }
  return fields[type] || {}
}

const formatCellValue = (value: any): string => {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) {
    const y = value.getFullYear()
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const d = String(value.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
      return value.substring(0, 19).replace('T', ' ')
    }
    if (/^\d{4}[-\/]\d{2}[-\/]\d{2}$/.test(value)) {
      return value.replace(/\//g, '-')
    }
    if (/^\d{4}[-\/]\d{2}[-\/]\d{2}\s+\d{2}:\d{2}/.test(value)) {
      return value.replace(/\//g, '-')
    }
  }
  return String(value)
}

export const exportToCSV = (data: any[], filename: string, headers: string[], fields: string[]) => {
  let csvContent = '\uFEFF'
  csvContent += headers.join(',') + '\n'
  data.forEach(row => {
    const values = fields.map(field => {
      const value = row[field]
      if (value === null || value === undefined) return ''
      const stringValue = formatCellValue(value)
      if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
        return `"${stringValue.replace(/"/g, '""')}"`
      }
      return stringValue
    })
    csvContent += values.join(',') + '\n'
  })
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.setAttribute('href', url)
  link.setAttribute('download', `${filename}_${new Date().toISOString().split('T')[0]}.csv`)
  link.style.visibility = 'hidden'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

export const exportSingleRow = (row: any, filename: string, headers: string[], fields: string[]) => {
  exportToCSV([row], filename, headers, fields)
}

const buildApproveRows = (row: any, resultColspan: number = 1, commentColspan: number = 1) => {
  const totalCols = 1 + resultColspan + commentColspan
  let entries: { name: string; action: string; text: string }[] = []

  // 1) 优先使用 approval_history（JSON 数组，结构化数据）
  try {
    const raw = row.approval_history
    if (raw) {
      const list = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (Array.isArray(list) && list.length > 0) {
        entries = list.map((h: any) => ({
          name: extractRealName(String(h.approverName || h.approver_name || h.approver || '')) || (h.approverName || h.approver_name || ''),
          action: h.action === 'agree' || h.action === 'approved' ? '批准' : h.action === 'reject' || h.action === 'rejected' ? '拒绝' : (h.action || '已处理'),
          text: h.comment || h.commentText || ''
        }))
      }
    }
  } catch {}

  // 2) 回退使用 result 字段（"name:action;name:action" 格式）
  if (entries.length === 0 && row.result) {
    entries = (row.result as string).split(';').filter(Boolean).map((e: string) => {
      const idx = e.indexOf(':')
      return idx > 0 ? { name: e.substring(0, idx).trim(), action: e.substring(idx + 1).trim(), text: '' } : null
    }).filter(Boolean) as any
  }

  // 3) 最后回退：解析 comment 字段（"name: comment\n---\nname: comment"）
  if (entries.length === 0 && row.comment) {
    entries = (row.comment as string).split('\n---\n').filter(Boolean).map((e: string) => {
      const idx = e.indexOf(':')
      if (idx > 0) {
        return { name: e.substring(0, idx).trim(), action: row.status === 'approved' || row.status === '已批准' ? '批准' : row.status === 'rejected' || row.status === '已拒绝' ? '拒绝' : '已处理', text: e.substring(idx + 1).trim() }
      }
      return { name: '', action: '已处理', text: e.trim() }
    })
  }

  if (entries.length === 0) {
    return `<tr><td colspan="${totalCols}" style="padding:6px 10px;border:1px solid #000;text-align:center;color:#999;">（暂无审批记录）</td></tr>`
  }

  const remarkText = entries.map((e: any) => e.text).filter(Boolean).join('；') || ''

  const buildRow = (e: any) => {
    const actionText = e.action === '批准' || e.action === 'approved' ? '✓ 批准' : e.action === '拒绝' || e.action === 'rejected' ? '✗ 拒绝' : (e.action || '已处理')
    return `<tr><td style="padding:6px 10px;border:1px solid #000;">${e.name}</td><td colspan="${resultColspan}" style="padding:6px 10px;border:1px solid #000;">${actionText}</td><td colspan="${commentColspan}" style="padding:6px 10px;border:1px solid #000;">${e.text || ''}</td></tr>`
  }
  const headerRow = (label: string) =>
    `<tr class="approve-header"><td>${label}</td><td colspan="${resultColspan}" style="padding:6px 10px;border:1px solid #000;background:#eaeaea;font-weight:bold;text-align:center;">审批结果</td><td colspan="${commentColspan}" style="padding:6px 10px;border:1px solid #000;background:#eaeaea;font-weight:bold;text-align:center;">审批意见</td></tr>`

  let html = ''
  if (entries.length > 1) {
    html += headerRow('部门审批人')
    html += buildRow(entries[0])
    html += headerRow('审批人')
    for (let i = 1; i < entries.length; i++) html += buildRow(entries[i])
  } else {
    html += headerRow('审批人')
    html += buildRow(entries[0])
  }
  html += `<tr><td style="padding:6px 10px;border:1px solid #000;font-weight:bold;background:#f5f5f5;">备注</td><td colspan="${totalCols - 1}" style="padding:6px 10px;border:1px solid #000;">${remarkText}</td></tr>`
  return html
}

export const exportBusinessTripFormHTML = (row: any, department?: string, employees?: any[], autoPrint?: boolean) => {
  const formatDateCN = (d: any) => {
    if (!d) return ''
    const dt = new Date(d)
    return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日`
  }
  const applicant = row.applicant || ''
  const destination = row.destination || ''
  const purpose = row.purpose || row.reason || ''
  const days = row.days || ''
  const startDate = row.startDate || ''
  const endDate = row.endDate || ''
  const transport = row.transport || row.transportation || ''
  const companion = (row.companion || '').replace(/[\[\]"]/g, '')
  const yearS = startDate ? new Date(startDate).getFullYear() : ''
  const monthS = startDate ? new Date(startDate).getMonth() + 1 : ''
  const dayS = startDate ? new Date(startDate).getDate() : ''
  const yearE = endDate ? new Date(endDate).getFullYear() : ''
  const monthE = endDate ? new Date(endDate).getMonth() + 1 : ''
  const dayE = endDate ? new Date(endDate).getDate() : ''
  const transports = ['公司车', '私家车', '火车或高铁', '汽车', '飞机', '其他']

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>出差登记表 #${displayApplicationCode(row, 'businessTrip')}</title>
<style>
  @page { size: A4 portrait; margin: 8mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: "SimSun", "宋体", serif; color: #000; font-size: 13px; background: #fff; }
  .form-wrap { width: 100%; margin: 0 auto; border: 1px solid #000; padding: 0; background: #fff; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td { border: 1px solid #000; padding: 5px 6px; vertical-align: middle; overflow-wrap: anywhere; word-break: break-word; }
  .company-cell { text-align: center; font-size: 12px; color: #666; padding: 4px; letter-spacing: 2px; border-bottom: none; }
  .title-cell { text-align: center; font-size: 18px; font-weight: bold; letter-spacing: 6px; padding: 10px; border-top: 2px solid #000; border-bottom: 2px solid #000; }
  .label { font-weight: bold; background: #f5f5f5; text-align: center; }
  .reason-cell { min-height: 44px; line-height: 1.6; padding: 8px 6px; }
  .chk { display: inline-block; margin-right: 8px; }
  .chk-box { display: inline-block; width: 12px; height: 12px; border: 1px solid #333; margin-right: 3px; vertical-align: middle; }
  .chk-on .chk-box { background: #333; }
  .chk-on .chk-box::after { content: "✓"; color: #fff; font-size: 10px; line-height: 12px; padding-left: 1px; }
  .approve-header td { background: #eaeaea; font-weight: bold; text-align: center; padding: 4px 6px; }
  .print-hint { text-align: center; margin-top: 10px; font-size: 11px; color: #aaa; }
  @media print { .print-hint { display: none; } body { margin: 0; padding: 0; } .form-wrap { margin: 0 auto; } }
</style>
</head>
<body>
<div class="form-wrap">
<table>
  <colgroup>
    <col style="width:18%"><col style="width:32%"><col style="width:18%"><col style="width:32%">
  </colgroup>
  <tr><td colspan="4" class="company-cell">内蒙古宏友软件技术服务有限公司</td></tr>
  <tr><td colspan="4" class="title-cell">出 差 登 记 表</td></tr>
  <tr>
    <td class="label">申请人</td>
    <td>${applicant}</td>
    <td class="label">所属部门</td>
    <td>${department || ''}</td>
  </tr>
  <tr>
    <td class="label">同行人员</td>
    <td>${companion || '　'}</td>
    <td class="label">出差地点</td>
    <td>${destination || '　'}</td>
  </tr>
  <tr>
    <td class="label">计划出差时间</td>
    <td colspan="3">
      自 ${yearS || '____'}年${monthS || '__'}月${dayS || '__'}日
      至 ${yearE || '____'}年${monthE || '__'}月${dayE || '__'}日
      止（共 <strong>${days}</strong> 日）
    </td>
  </tr>
  <tr>
    <td class="label">出差意向</td>
    <td colspan="3" class="reason-cell">${purpose || '（未填写）'}</td>
  </tr>
  <tr>
    <td class="label">交通工具</td>
    <td colspan="3">${transports.map(t => `<span class="chk ${t === transport ? 'chk-on' : ''}"><span class="chk-box"></span>${t}</span>`).join('')}${transport && !transports.includes(transport) ? `<span class="chk chk-on"><span class="chk-box"></span>${transport}</span>` : ''}</td>
  </tr>
  ${(() => {
    // 判断员工是否为总经理角色
    const isGM = (name: string) => {
      if (!name) return false
      const emp = (employees || []).find((e: any) => extractRealName(e.name) === extractRealName(name))
      if (emp && /总经理/.test(String(emp.position || ''))) return true
      return false
    }
    // 审批结果条目：name + 结果 + 是否总经理（转发即视为批准）
    type Entry = { name: string; action: string; isGM: boolean }
    let entries: Entry[] = []
    // 1) approval_history（结构化，action 含 agree/reject，可能有 approverRole）
    const ah = row.approval_history
    if (ah) {
      try {
        const list = typeof ah === 'string' ? JSON.parse(ah) : ah
        if (Array.isArray(list) && list.length > 0) {
          entries = list.map((h: any) => {
            const name = extractRealName(String(h.approverName || h.approver_name || h.approver || '')) || (h.approverName || h.approver_name || '')
            const role = String(h.approverRole || '')
            return {
              name,
              action: (h.action === 'reject' || h.action === 'rejected') ? '拒绝' : '批准',
              isGM: /总经理/.test(role) || isGM(name)
            }
          }).filter((e: Entry) => e.name && e.action)
        }
      } catch {}
    }
    // 2) result 字段（"姓名:批准" 格式）
    if (entries.length === 0 && row.result) {
      entries = String(row.result).split(';').filter(Boolean).map((s: string) => {
        const idx = s.indexOf(':')
        const name = idx > 0 ? s.substring(0, idx).trim() : ''
        const actText = idx > 0 ? s.substring(idx + 1).trim() : ''
        const act = (/拒绝|驳回|reject|rejected|不同意/.test(actText)) ? '拒绝' : '批准'
        return name ? { name, action: act, isGM: isGM(name) } : null
      }).filter(Boolean) as any
    }
    // 3) comment 字段（"姓名: 意见"），转发即批准
    if (entries.length === 0 && row.comment) {
      const s = String(row.status || '')
      const statusReject = /rejected|已拒绝/.test(s)
      const act = statusReject ? '拒绝' : '批准'
      entries = String(row.comment).split('\n---\n').filter(Boolean).map((e: string) => {
        const idx = e.indexOf(':')
        const name = idx > 0 ? e.substring(0, idx).trim() : ''
        return name ? { name, action: act, isGM: isGM(name) } : null
      }).filter(Boolean) as any
    }
    // 4) 审批链补全：comment 中可能包含审批链中遗漏的部门审批人（如转发时仅写入 comment）
    //    approval_history/result 已存在时，把 comment 中出现但缺失的审批人补充进来
    if (entries.length > 0 && row.comment) {
      const s = String(row.status || '')
      const statusReject = /rejected|已拒绝/.test(s)
      const act = statusReject ? '拒绝' : '批准'
      const existingNames = new Set(entries.map((e: Entry) => e.name))
      const commentExtra = String(row.comment).split('\n---\n').filter(Boolean).map((e: string) => {
        const idx = e.indexOf(':')
        const name = idx > 0 ? e.substring(0, idx).trim() : ''
        return name ? { name, action: act, isGM: isGM(name) } : null
      }).filter(Boolean) as Entry[]
      commentExtra.forEach((ce: Entry) => {
        if (!existingNames.has(ce.name)) {
          entries.push(ce)
          existingNames.add(ce.name)
        }
      })
    }

    // 按角色区分：总经理 -> 负责人意见；非总经理 -> 部门意见
    const gmEntry = entries.find((e: Entry) => e.isGM)
    const deptEntry = entries.find((e: Entry) => !e.isGM)
    // 没有明确角色时：多个审批人 -> 最后一个为负责人，第一个为部门；单审批人 -> 若当前审批人(approver)是总经理则归负责人，否则归部门
    const deptFinal = deptEntry || (entries.length > 0 ? entries[0] : null)
    let leaderFinal = gmEntry || null
    if (!leaderFinal && entries.length > 0) {
      if (entries.length > 1) {
        leaderFinal = entries[entries.length - 1]
      } else {
        // 单个审批人：默认归部门意见（转发后的下一审批人未参与，负责人留空）
        leaderFinal = null
      }
    }
    const fmt = (name: string, v: string) => v ? `<div style="min-height:34px;padding-top:2px;line-height:1.6;"><span style="color:#c00;font-weight:bold;font-size:15px;">${v}</span>${name ? `<span style="font-size:12px;color:#666;margin-left:6px;overflow-wrap:anywhere;">${name}</span>` : ''}</div>` : '　'
    return `
  <tr>
    <td class="label">部门意见</td>
    <td colspan="3" style="min-height:30px;">${fmt(deptFinal ? deptFinal.name : '', deptFinal ? deptFinal.action : '')}</td>
  </tr>
  <tr>
    <td class="label">负责人意见</td>
    <td colspan="3" style="min-height:30px;">${fmt(leaderFinal ? leaderFinal.name : '', leaderFinal ? leaderFinal.action : '')}</td>
  </tr>`
  })()}
</table>
</div>
<div class="form-date" style="text-align:right;margin-top:8px;font-size:12px;color:#999;">打印时间：${formatDateCN(new Date())}</div>
<div class="print-hint">按 Ctrl+P 可导出为 PDF 打印</div>
</body>
</html>`

  if (autoPrint) {
    printForm(html, `出差登记表_${applicant}_${destination}`)
    return
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank')
  if (w) {
    w.document.title = `出差登记表_${applicant}_${destination}`
  } else {
    const a = document.createElement('a')
    a.href = url
    a.download = `出差登记表_${row.id}.html`
    a.click()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export const exportEntertainmentFormHTML = (row: any, department?: string, employees?: any[], autoPrint?: boolean) => {
  const formatDateCN = (d: any) => {
    if (!d) return ''
    const dt = new Date(d)
    return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日`
  }
  const applicant = row.applicant || ''
  const guestName = row.guestName || ''
  const guestUnit = row.guestUnit || ''
  const guestCount = row.guestCount || ''
  const expenseType = row.expenseType || ''
  const expenseAmount = row.expenseAmount || ''
  const expenseDate = row.expenseDate || ''
  const purpose = row.purpose || ''
  const location = row.location || ''
  // 解析审批：部门负责人意见(非总经理)、总经理意见
  const normalizeAct = (a: string) => {
    if (!a) return ''
    if (a === '同意' || a === 'agree' || a === 'approved' || a === '通过') return '批准'
    if (a === '拒绝' || a === 'reject' || a === 'rejected' || a === '驳回') return '拒绝'
    return a
  }
  let deptOpinionAct = ''
  let financeOpinionAct = ''
  let gmOpinionAct = ''
  let deptOpinionName = ''
  let financeOpinionName = ''
  let gmOpinionName = ''
  // 按角色分配意见：财务→财务意见，总经理→总经理意见，其余→部门意见，同时记录审批人姓名
  const setOpinion = (slot: 'dept' | 'finance' | 'gm', name: string, act: string) => {
    if (!name || !act) return
    const realName = extractRealName(name)
    if (slot === 'dept') {
      if (!deptOpinionAct) { deptOpinionAct = act; deptOpinionName = realName }
    } else if (slot === 'finance') {
      if (!financeOpinionAct) { financeOpinionAct = act; financeOpinionName = realName }
    } else {
      if (!gmOpinionAct) { gmOpinionAct = act; gmOpinionName = realName }
    }
  }
  const assignByRole = (name: string, act: string) => {
    if (!name || !act) return
    const emp = (employees || []).find((e: any) => extractRealName(e.name) === extractRealName(name))
    const role = emp?.position || ''
    if (/财务/.test(role)) {
      setOpinion('finance', name, act)
    } else if (/总经理/.test(role)) {
      setOpinion('gm', name, act)
    } else {
      setOpinion('dept', name, act)
    }
  }
  try {
    const ah = row.approval_history
    if (ah) {
      const list = typeof ah === 'string' ? JSON.parse(ah) : ah
      if (Array.isArray(list)) {
        for (const h of list) {
          const act = normalizeAct(h.action)
          const name = String(h.approverName || h.approver_name || h.approver || '')
          const role = String(h.approverRole || '')
          if (role) {
            if (/财务/.test(role)) setOpinion('finance', name, act)
            else if (/总经理/.test(role)) setOpinion('gm', name, act)
            else setOpinion('dept', name, act)
          } else {
            assignByRole(name, act)
          }
        }
      }
    }
  } catch {}
  // 从 result 字段回退（格式："李智鑫:批准" 或 "李智鑫:批准;陈东:批准"），按角色分配
  if (!deptOpinionAct && !financeOpinionAct && !gmOpinionAct && row.result) {
    const items = String(row.result).split(';').filter(Boolean).map((s: string) => {
      const idx = s.indexOf(':')
      const name = idx > 0 ? s.substring(0, idx).trim() : ''
      const act = normalizeAct(idx > 0 ? s.substring(idx + 1).trim() : s.trim())
      return { name, act }
    }).filter((i: any) => i.act)
    items.forEach((i: any) => assignByRole(i.name, i.act))
    // 兜底：单一审批人视为总经理（最终审批人）；多个→第一个部门、最后一个总经理
    if (!deptOpinionAct && !financeOpinionAct && !gmOpinionAct) {
      if (items.length === 1) setOpinion('gm', items[0].name, items[0].act)
      else if (items.length > 1) {
        setOpinion('dept', items[0].name, items[0].act)
        setOpinion('gm', items[items.length - 1].name, items[items.length - 1].act)
      }
    }
    // 强制修正：单一审批人应归入总经理意见
    const totalApprovers = items.length
    if (totalApprovers === 1 && deptOpinionAct && !gmOpinionAct) {
      gmOpinionAct = deptOpinionAct
      gmOpinionName = deptOpinionName
      deptOpinionAct = ''
      deptOpinionName = ''
    }
  }
  const numberToCN = (n: string) => {
    if (!n) return ''
    const digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖']
    const units = ['', '拾', '佰', '仟']
    const bigUnits = ['', '万', '亿']
    const parts = n.split('.')
    let intPart = parseInt(parts[0] || '0', 10)
    let decPart = parts[1] || ''
    if (intPart === 0 && !decPart) return '零元整'
    let result = ''
    let groupIdx = 0
    while (intPart > 0) {
      const group = intPart % 10000
      if (group > 0) {
        let groupStr = ''
        let g = group
        let u = 0
        while (g > 0) {
          const d = g % 10
          if (d > 0) groupStr = digits[d] + units[u] + groupStr
          else if (groupStr) groupStr = '零' + groupStr
          g = Math.floor(g / 10)
          u++
        }
        result = groupStr + bigUnits[groupIdx] + result
      } else if (result && !result.startsWith('零')) {
        result = '零' + result
      }
      intPart = Math.floor(intPart / 10000)
      groupIdx++
    }
    result += '元'
    if (decPart) {
      const jiao = parseInt(decPart[0] || '0', 10)
      const fen = parseInt(decPart[1] || '0', 10)
      if (jiao > 0) result += digits[jiao] + '角'
      else if (fen > 0 && result) result += '零'
      if (fen > 0) result += digits[fen] + '分'
      else if (jiao === 0) result += '整'
    } else {
      result += '整'
    }
    return result
  }

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>招待申请表 #${displayApplicationCode(row, 'entertainment')}</title>
<style>
  @page { size: A4 portrait; margin: 8mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: "SimSun", "宋体", serif; color: #000; font-size: 13px; background: #fff; }
  .form-wrap { width: 100%; margin: 0 auto; border: 1px solid #000; padding: 0; background: #fff; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td { border: 1px solid #000; padding: 5px 6px; vertical-align: middle; overflow-wrap: anywhere; word-break: break-word; }
  .company-cell { text-align: center; font-size: 12px; color: #666; padding: 4px; letter-spacing: 2px; border-bottom: none; }
  .title-cell { text-align: center; font-size: 18px; font-weight: bold; letter-spacing: 6px; padding: 10px; border-top: 2px solid #000; border-bottom: 2px solid #000; }
  .label { font-weight: bold; background: #f5f5f5; text-align: center; }
  .reason-cell { min-height: 40px; line-height: 1.6; padding: 8px 6px; }
  .approve-header td { background: #eaeaea; font-weight: bold; text-align: center; padding: 4px 6px; }
  .print-hint { text-align: center; margin-top: 10px; font-size: 11px; color: #aaa; }
  @media print { .print-hint { display: none; } body { margin: 0; padding: 0; } .form-wrap { margin: 0 auto; } }
</style>
</head>
<body>
<div class="form-wrap">
<table>
  <colgroup>
    <col style="width:18%"><col style="width:32%"><col style="width:18%"><col style="width:32%">
  </colgroup>
  <tr><td colspan="4" class="company-cell">内蒙古宏友软件技术服务有限公司</td></tr>
  <tr><td colspan="4" class="title-cell">业 务 招 待 费 申 请 表</td></tr>
  <tr>
    <td class="label">申请部门</td>
    <td colspan="3">${department || ''}</td>
  </tr>
  <tr>
    <td class="label">申请人</td>
    <td>${applicant}</td>
    <td class="label">申请时间</td>
    <td>${formatDateCN(expenseDate) || '　　年　月　日'}</td>
  </tr>
  <tr>
    <td class="label">招待单位</td>
    <td>${guestUnit || guestName || '　'}</td>
    <td class="label">招待人数</td>
    <td>${guestCount} 人</td>
  </tr>
  <tr>
    <td class="label">招待事由</td>
    <td colspan="3" class="reason-cell">${purpose || '（未填写）'}</td>
  </tr>
  <tr>
    <td class="label">招待时间</td>
    <td colspan="3">${formatDateCN(expenseDate) || '　　年　月　日'}</td>
  </tr>
  <tr>
    <td class="label">场　所</td>
    <td colspan="3">${location || '　'}</td>
  </tr>
  <tr>
    <td class="label">预计金额</td>
    <td colspan="1">小写：¥ ${expenseAmount}</td>
    <td colspan="2">大写：${numberToCN(String(expenseAmount))}</td>
  </tr>
  <tr>
    <td class="label">费用类型</td>
    <td colspan="3">${expenseType || '　'}</td>
  </tr>
  <tr>
    <td class="label" style="color:#c00;">部门负责人意见</td>
    <td style="height:36px;color:#c00;font-weight:bold;position:relative;">${deptOpinionAct ? `<div style="min-height:34px;line-height:1.6;"><span style="color:#c00;font-weight:bold;">${deptOpinionAct}</span>${deptOpinionName ? `<span style="font-size:12px;color:#666;margin-left:6px;">${deptOpinionName}</span>` : ''}</div>` : '　'}</td>
    <td class="label">部门负责人签字</td>
    <td style="height:36px;">${deptOpinionName || '　'}</td>
  </tr>
  <tr>
    <td class="label" style="color:#c00;">财务负责人意见</td>
    <td style="height:36px;color:#c00;font-weight:bold;position:relative;">${financeOpinionAct ? `<div style="min-height:34px;line-height:1.6;"><span style="color:#c00;font-weight:bold;">${financeOpinionAct}</span>${financeOpinionName ? `<span style="font-size:12px;color:#666;margin-left:6px;">${financeOpinionName}</span>` : ''}</div>` : '　'}</td>
    <td class="label">财务负责人签字</td>
    <td style="height:36px;">${financeOpinionName || '　'}</td>
  </tr>
  <tr>
    <td class="label" style="color:#c00;">总经理意见</td>
    <td style="height:36px;color:#c00;font-weight:bold;position:relative;">${gmOpinionAct ? `<div style="min-height:34px;line-height:1.6;"><span style="color:#c00;font-weight:bold;">${gmOpinionAct}</span>${gmOpinionName ? `<span style="font-size:12px;color:#666;margin-left:6px;">${gmOpinionName}</span>` : ''}</div>` : '　'}</td>
    <td class="label">总经理签字</td>
    <td style="height:36px;">${gmOpinionName || '　'}</td>
  </tr>
  <tr>
    <td class="label">备　注</td>
    <td colspan="3">招待完毕后凭发票报销。</td>
  </tr>
</table>
</div>
<div class="print-hint">按 Ctrl+P 可导出为 PDF 打印</div>
</body>
</html>`

  if (autoPrint) {
    printForm(html, `招待申请表_${applicant}_${guestName}`)
    return
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank')
  if (w) {
    w.document.title = `招待申请表_${applicant}_${guestName}`
  } else {
    const a = document.createElement('a')
    a.href = url
    a.download = `招待申请表_${row.id}.html`
    a.click()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export const exportReimbursementFormHTML = (row: any, department?: string, employees?: any[], autoPrint?: boolean) => {
  const formatDateCN = (d: any) => {
    if (!d) return ''
    const dt = new Date(d)
    return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日`
  }

  const reimburseType = row.reimburseType || ''
  const reason = row.reason || ''
  const amount = row.amount || ''
  const reimburseDate = formatDateCN(row.reimburseDate)

  // 解析出差明细 detail（JSON对象或字符串）
  let d: any = {}
  try {
    const raw = row.detail
    if (raw) d = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {}

  const isTravel = /差旅|出差/.test(reimburseType)
  const title = isTravel ? '差旅费用报销单' : '报 销 单'

  // 解析审批结果：result 格式 "审批人姓名:批准;审批人姓名:拒绝"
  const normalizeAct = (a: string) => {
    if (!a) return ''
    if (a === '同意' || a === 'agree' || a === 'approved' || a === '通过') return '批准'
    if (a === '拒绝' || a === 'reject' || a === 'rejected' || a === '驳回') return '拒绝'
    return a
  }
  const resultItems = String(row.result || '').split(';').filter(Boolean).map((s: string) => {
    const idx = s.indexOf(':')
    if (idx <= 0) return null
    return { name: extractRealName(s.substring(0, idx).trim()), action: normalizeAct(s.substring(idx + 1).trim()) }
  }).filter(Boolean) as { name: string; action: string }[]
  // 从 comment 补充审批链中遗漏的审批人（如部门主管转发后未写入 result，转发即视为批准）
  try {
    const rawComment = String(row.comment || '')
    if (rawComment) {
      const existingNames = new Set(resultItems.map((i: any) => i.name))
      rawComment.split('\n---\n').filter(Boolean).forEach((e: string) => {
        const idx = e.indexOf(':')
        const name = idx > 0 ? extractRealName(e.substring(0, idx).trim()) : ''
        if (name && !existingNames.has(name)) {
          resultItems.push({ name, action: '批准' })
          existingNames.add(name)
        }
      })
    }
  } catch {}
  // 按职位分类审批意见：
  // 部门意见 = 第一个非总经理、非财务总监角色的审批人；
  // 财务意见 = 财务总监；领导批示 = 总经理
  const positionMap = new Map<string, string>()
  ;(employees || []).forEach((e: any) => {
    const n = extractRealName(e.name || '')
    if (n) positionMap.set(n, String(e.position || ''))
  })
  const posOf = (name: string) => positionMap.get(name) || ''
  const isGM = (name: string) => posOf(name).includes('总经理')
  const isFinanceHead = (name: string) => posOf(name).includes('财务总监')
  const deptItem = resultItems.find(i => i && !isGM(i.name) && !isFinanceHead(i.name)) || null
  const financeItem = resultItems.find(i => i && isFinanceHead(i.name)) || null
  const gmItem = resultItems.find(i => i && isGM(i.name)) || null
  const leaderItem = gmItem || (resultItems.length > 0 ? resultItems[resultItems.length - 1] : null)
  const fmtApprover = (item: any) => item && item.name
    ? `${item.name}<br/><span style="color:#c00;font-weight:bold;">${item.action}</span>`
    : '　'

  // 行程段：优先使用新结构 segments，兼容旧字段
  let segments: any[] = Array.isArray(d.segments) && d.segments.length > 0 ? d.segments : []
  if (segments.length === 0 && (d.departureDate || d.arrivalDate || d.departureLocation || d.arrivalLocation || d.departureTime)) {
    segments = [{
      departureDate: d.departureTime || d.departureDate,
      departureLocation: d.departureLocation,
      arrivalDate: d.arrivalTime || d.arrivalDate,
      arrivalLocation: d.arrivalLocation,
      transport: d.transport,
      transportAmount: d.transportAmount,
      days: d.allowanceDays,
      allowanceStandard: d.allowanceStandard,
      allowanceAmount: d.allowanceAmount,
      lodgingAmount: d.lodgingAmount,
      localTransportAmount: d.localTransportAmount,
      otherAmount: d.otherAmount,
      otherFeeType: d.otherFeeType,
      otherFeeNote: d.otherFeeNote
    }]
  }
  while (segments.length < 4) segments.push({})
  segments = segments.slice(0, 4)

  // 其他费用多选兼容：旧单三字段 → 单元素数组；新单直接用 otherFees
  const normalizeFeeList = (s: any): { type: string; amount: number; note: string }[] => {
    if (Array.isArray(s?.otherFees)) {
      return s.otherFees
        .map((f: any) => ({ type: String(f?.type || ''), amount: Number(f?.amount) || 0, note: String(f?.note || '') }))
        .filter((f: any) => f.type || f.amount)
    }
    if (s?.otherFeeType || Number(s?.otherAmount)) {
      return [{ type: String(s.otherFeeType || ''), amount: Number(s.otherAmount) || 0, note: String(s.otherFeeNote || '') }]
    }
    return []
  }
  const hasNewStructure = segments.some((s: any) => Array.isArray(s?.otherFees))
  // 动态列：固定「住宿费用 + 市内交通」，其余按各段费用类型首次出现顺序生成，用户选什么显示什么
  const feeColumnName = (f: any) => {
    const raw = f.type === REIMBURSEMENT_OTHER_FEE_TYPE ? (f.note || '其他') : f.type
    return String(raw || '').trim()
  }
  const dynamicTypes: string[] = []
  if (hasNewStructure) {
    segments.forEach((s: any) => normalizeFeeList(s).forEach((f: any) => {
      const name = feeColumnName(f)
      if (name && !dynamicTypes.includes(name)) dynamicTypes.push(name)
    }))
  }
  const dynCount = dynamicTypes.length
  const totalCols = hasNewStructure ? 18 + dynCount : 21
  const feeAmount = (s: any, type: string) => normalizeFeeList(s)
    .filter((f: any) => feeColumnName(f) === type)
    .reduce((sum: number, f: any) => sum + f.amount, 0)
  const feeTotal = (type: string) => segments.reduce((sum: number, s: any) => sum + feeAmount(s, type), 0)
  // 附件费用分类统计：来自提交时存入 attachments 的 category 字段
  let attachmentCategories: string[] = []
  try {
    const rawAtt: any = row.attachments
    const arr = typeof rawAtt === 'string' ? JSON.parse(rawAtt) : rawAtt
    if (Array.isArray(arr)) attachmentCategories = arr.map((f: any) => String(f?.category || '').trim())
  } catch {}
  const countCategory = (cat: string) => attachmentCategories.filter(c => c === cat).length

  const transportTotal = segments.reduce((sum: number, s: any) => sum + (Number(s.transportAmount) || 0), 0)
  const allowanceTotal = segments.reduce((sum: number, s: any) => sum + (Number(s.allowanceAmount) || 0), 0)
  const lodgingTotal = segments.reduce((sum: number, s: any) => sum + (Number(s.lodgingAmount) || 0), 0)
  const localTotal = segments.reduce((sum: number, s: any) => sum + (Number(s.localTransportAmount) || 0), 0)
  const otherTotal = segments.reduce((sum: number, s: any) => sum + (Number(s.otherAmount) || 0), 0)
  // 其他费用按类型自动归列：油费 / 临时停车费 / 其他（其余类型保留类型标签，不丢数据）
  const classifyOther = (s: any): 'oil' | 'parking' | 'other' => {
    const text = `${String(s?.otherFeeType || '')} ${String(s?.otherFeeNote || '')}`
    if (/油费|加油|燃油|汽油|柴油/.test(text)) return 'oil'
    if (/停车/.test(text)) return 'parking'
    return 'other'
  }
  const sumOtherBy = (bucket: 'oil' | 'parking' | 'other') =>
    segments.reduce((sum: number, s: any) => sum + (classifyOther(s) === bucket ? (Number(s.otherAmount) || 0) : 0), 0)
  const oilTotal = sumOtherBy('oil')
  const parkingTotal = sumOtherBy('parking')
  const miscTotal = sumOtherBy('other')
  const preBorrowedAmount = d.preBorrowedAmount || 0
  // 退/补金额优先用手动输入值，未填写时兼容自动计算
  const refundAmount = (d.refundAmount !== undefined && d.refundAmount !== null && d.refundAmount !== '')
    ? Number(d.refundAmount)
    : Math.round((Number(amount) - Number(preBorrowedAmount)) * 100) / 100

  // 金额展示：无值或为 0 时留空，不用 0.00 占位；负数照常显示（退/补金额）
  const money = (v: any) => {
    if (v === null || v === undefined || v === '') return ''
    const n = Number(v)
    return Number.isFinite(n) && n !== 0 ? n.toFixed(2) : ''
  }
  const moneySigned = (v: number) => {
    if (!v) return ''
    return `${v > 0 ? '+' : ''}${money(v)}`
  }
  const formatDateTimeCN = (dt: any) => {
    if (!dt) return '　'
    const str = String(dt).replace('T', ' ')
    const m = str.match(/^(\d{4})[-/](\d{2})[-/](\d{2})\s+(\d{2}):(\d{2})/)
    if (m) return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日 ${m[4]}:${m[5]}`
    return formatDateCN(dt)
  }
  const legacySegHeader = `
  <tr style="background:#fafafa;font-weight:bold;">
    <td class="label" style="text-align:center;" rowspan="2">段</td>
    <td colspan="4" class="label" style="text-align:center;">出发</td>
    <td colspan="5" class="label" style="text-align:center;">到达</td>
    <td colspan="2" class="label" style="text-align:center;">交通</td>
    <td colspan="3" class="label" style="text-align:center;">出差补助</td>
    <td colspan="5" class="label" style="text-align:center;">其他费用金额</td>
    <td class="label" style="text-align:center;" rowspan="2">合<br>计</td>
  </tr>
  <tr style="background:#fafafa;font-weight:bold;">
    <td colspan="2" class="label" style="text-align:center;">出发日期</td>
    <td colspan="2" class="label" style="text-align:center;">出发地点</td>
    <td colspan="2" class="label" style="text-align:center;">到达日期</td>
    <td colspan="2" class="label" style="text-align:center;">到达地点</td>
    <td class="label" style="text-align:center;">人<br>数</td>
    <td class="label" style="text-align:center;">交通<br>工具</td>
    <td class="label" style="text-align:center;">交通<br>金额</td>
    <td class="label" style="text-align:center;">天<br>数</td>
    <td class="label" style="text-align:center;">补助<br>标准</td>
    <td class="label" style="text-align:center;">补助<br>金额</td>
    <td class="label" style="text-align:center;">住宿费用</td>
    <td class="label" style="text-align:center;">市内交通</td>
    <td class="label" style="text-align:center;">油费</td>
    <td class="label" style="text-align:center;">临时<br>停车费</td>
    <td class="label" style="text-align:center;">其他</td>
  </tr>`

  const dynamicSegHeader = `
  <tr style="background:#fafafa;font-weight:bold;">
    <td class="label" style="text-align:center;" rowspan="2">段</td>
    <td colspan="4" class="label" style="text-align:center;">出发</td>
    <td colspan="5" class="label" style="text-align:center;">到达</td>
    <td colspan="2" class="label" style="text-align:center;">交通</td>
    <td colspan="3" class="label" style="text-align:center;">出差补助</td>
    <td colspan="${dynCount + 2}" class="label" style="text-align:center;">其他费用金额</td>
    <td class="label" style="text-align:center;" rowspan="2">合<br>计</td>
  </tr>
  <tr style="background:#fafafa;font-weight:bold;">
    <td colspan="2" class="label" style="text-align:center;">出发日期</td>
    <td colspan="2" class="label" style="text-align:center;">出发地点</td>
    <td colspan="2" class="label" style="text-align:center;">到达日期</td>
    <td colspan="2" class="label" style="text-align:center;">到达地点</td>
    <td class="label" style="text-align:center;">人<br>数</td>
    <td class="label" style="text-align:center;">交通<br>工具</td>
    <td class="label" style="text-align:center;">交通<br>金额</td>
    <td class="label" style="text-align:center;">天<br>数</td>
    <td class="label" style="text-align:center;">补助<br>标准</td>
    <td class="label" style="text-align:center;">补助<br>金额</td>
    <td class="label" style="text-align:center;">住宿费用</td>
    <td class="label" style="text-align:center;">市内交通</td>
    ${dynamicTypes.map(t => `<td class="label" style="text-align:center;">${escapeHtmlText(t)}</td>`).join('')}
  </tr>`

  const segHeader = hasNewStructure ? dynamicSegHeader : legacySegHeader

  const legacyFeeCells = (s: any) => {
    const otherBucket = classifyOther(s)
    const otherLabel = otherFeeCellText(s)
    return `<td style="text-align:center;">${money(otherBucket === 'oil' ? s.otherAmount : 0)}</td>
    <td style="text-align:center;">${money(otherBucket === 'parking' ? s.otherAmount : 0)}</td>
    <td style="text-align:center;">${otherBucket === 'other' && otherLabel ? `${escapeHtmlText(otherLabel)}<br/>` : ''}${money(otherBucket === 'other' ? s.otherAmount : 0)}</td>`
  }
  const dynamicFeeCells = (s: any) => dynamicTypes.map(t => `<td style="text-align:center;">${money(feeAmount(s, t))}</td>`).join('')

  const segmentRows = segments.map((s: any, i: number) => {
    const feeSum = normalizeFeeList(s).reduce((a: number, f: any) => a + f.amount, 0)
    return `
  <tr>
    <td class="label" style="background:#fff;text-align:center;">${i + 1}</td>
    <td colspan="2" style="text-align:center;">${formatDateTimeCN(s.departureDate)}</td>
    <td colspan="2">${s.departureLocation || '　'}</td>
    <td colspan="2" style="text-align:center;">${formatDateTimeCN(s.arrivalDate)}</td>
    <td colspan="2">${s.arrivalLocation || '　'}</td>
    <td style="text-align:center;">${i === 0 ? (d.peopleCount || '　') : '　'}</td>
    <td style="text-align:center;">${s.transport || '　'}</td>
    <td style="text-align:center;">${money(s.transportAmount)}</td>
    <td style="text-align:center;">${s.days || '　'}</td>
    <td style="text-align:center;">${money(s.allowanceStandard)}</td>
    <td style="text-align:center;">${money(s.allowanceAmount)}</td>
    <td style="text-align:center;">${money(s.lodgingAmount)}</td>
    <td style="text-align:center;">${money(s.localTransportAmount)}</td>
    ${hasNewStructure ? dynamicFeeCells(s) : legacyFeeCells(s)}
    <td style="text-align:center;">${money((Number(s.transportAmount) || 0) + (Number(s.allowanceAmount) || 0) + (Number(s.lodgingAmount) || 0) + (Number(s.localTransportAmount) || 0) + feeSum)}</td>
  </tr>`
  }).join('')

  const segTotalRow = `
  <tr>
    <td class="label" style="background:#fff;text-align:center;">合计</td>
    <td colspan="2"></td>
    <td colspan="2"></td>
    <td colspan="2"></td>
    <td colspan="2"></td>
    <td></td>
    <td></td>
    <td style="text-align:center;">${money(transportTotal)}</td>
    <td></td>
    <td></td>
    <td style="text-align:center;">${money(allowanceTotal)}</td>
    <td style="text-align:center;">${money(lodgingTotal)}</td>
    <td style="text-align:center;">${money(localTotal)}</td>
    ${hasNewStructure ? dynamicTypes.map(t => `<td style="text-align:center;">${money(feeTotal(t))}</td>`).join('') : `<td style="text-align:center;">${money(oilTotal)}</td>
    <td style="text-align:center;">${money(parkingTotal)}</td>
    <td style="text-align:center;">${money(miscTotal)}</td>`}
    <td style="text-align:center;">${money(amount)}</td>
  </tr>`

  const numberToCN = (n: string) => {
    if (!n) return ''
    const digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖']
    const units = ['', '拾', '佰', '仟']
    const bigUnits = ['', '万', '亿']
    const parts = String(n).split('.')
    let intPart = parseInt(parts[0] || '0', 10)
    let decPart = parts[1] || ''
    if (intPart === 0 && !decPart) return '零元整'
    let result = ''
    let groupIdx = 0
    while (intPart > 0) {
      const group = intPart % 10000
      if (group > 0) {
        let groupStr = ''
        let g = group
        let u = 0
        while (g > 0) {
          const d = g % 10
          if (d > 0) groupStr = digits[d] + units[u] + groupStr
          else if (groupStr) groupStr = '零' + groupStr
          g = Math.floor(g / 10)
          u++
        }
        result = groupStr + bigUnits[groupIdx] + result
      } else if (result && !result.startsWith('零')) {
        result = '零' + result
      }
      intPart = Math.floor(intPart / 10000)
      groupIdx++
    }
    result += '元'
    if (decPart) {
      const jiao = parseInt(decPart[0] || '0', 10)
      const fen = parseInt(decPart[1] || '0', 10)
      if (jiao > 0) result += digits[jiao] + '角'
      else if (fen > 0 && result) result += '零'
      if (fen > 0) result += digits[fen] + '分'
      else if (jiao === 0) result += '整'
    } else {
      result += '整'
    }
    return result
  }

  // 动态列宽与附单据统计行：新单按用户所选费用类型生成，旧单保持原 21 列
  const colgroupHtml = hasNewStructure
    ? `<colgroup>
    <col style="width:4%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:6%">
    <col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:4%">
    <col style="width:5%"><col style="width:5%"><col style="width:4%"><col style="width:5%"><col style="width:5%">
    <col style="width:3%"><col style="width:3%">
    ${dynamicTypes.map(() => `<col style="width:${(9 / Math.max(dynCount, 1)).toFixed(2)}%">`).join('')}
    <col style="width:5%">
  </colgroup>`
    : `<colgroup>
    <col style="width:4%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:6%">
    <col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:4%">
    <col style="width:5%"><col style="width:5%"><col style="width:4%"><col style="width:5%"><col style="width:5%">
    <col style="width:3%"><col style="width:3%"><col style="width:3%"><col style="width:3%"><col style="width:3%">
    <col style="width:5%">
  </colgroup>`

  const attRowHtml = hasNewStructure
    ? `<tr>
    <td colspan="10" class="label" style="background:#fafafa;">附单据张数合计（对应上方的项目）</td>
    <td colspan="2" style="text-align:center;">${countCategory('交通') || '　'}</td>
    <td colspan="3" style="text-align:center;">　</td>
    <td style="text-align:center;">${countCategory('住宿费用') || '　'}</td>
    <td style="text-align:center;">${countCategory('市内交通') || '　'}</td>
    ${dynamicTypes.map(t => `<td style="text-align:center;">${countCategory(t) || '　'}</td>`).join('')}
    <td style="text-align:center;">${attachmentCategories.length || '　'}</td>
  </tr>`
    : `<tr>
    <td colspan="5" class="label" style="background:#fafafa;">附单据张数合计（对应上方的项目）</td>
    <td colspan="4">　</td>
    <td colspan="2" class="label" style="background:#fafafa;">城际交通</td>
    <td colspan="3">　</td>
    <td class="label" style="background:#fafafa;">其他</td>
    <td>　</td><td>　</td><td>　</td><td>　</td><td>　</td>
    <td>　</td>
  </tr>`

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>${title} #${displayApplicationCode(row, 'reimbursement')}</title>
<style>
  @page { size: A4 landscape; margin: 6mm 8mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: "SimSun", "宋体", serif; color: #000; font-size: 12px; background: #fff; }
  .form-wrap { width: 100%; margin: 0 auto; border: 1px solid #000; padding: 0; background: #fff; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td { border: 1px solid #000; padding: 3px 4px; vertical-align: middle; overflow-wrap: anywhere; word-break: break-word; }
  .title-cell { text-align: center; font-size: 22px; font-weight: bold; letter-spacing: 10px; padding: 8px; border-top: 2px solid #000; border-bottom: 2px solid #000; }
  .label { font-weight: bold; text-align: center; background: #fafafa; }
  .field-value { padding-left: 4px; }
  .reason-cell { min-height: 34px; line-height: 1.5; padding: 4px; }
  .approve-header td { background: #f5f5f5; font-weight: bold; text-align: center; padding: 3px 4px; }
  .print-hint { text-align: center; margin-top: 8px; font-size: 11px; color: #aaa; }
  @media print { .print-hint { display: none; } body { margin: 0; padding: 0; } .form-wrap { margin: 0 auto; } }
</style>
</head>
<body>
<div class="form-wrap">
<table>
  ${colgroupHtml}
  <tr><td colspan="${totalCols}" class="title-cell">${title}</td></tr>
  <tr>
    <td class="label" colspan="2">报销日期</td>
    <td colspan="3">${reimburseDate || '　年　月　日'}</td>
    <td colspan="2" class="label">编　号</td>
    <td colspan="${totalCols - 7}">#${displayApplicationCode(row, 'reimbursement')}</td>
  </tr>
  <tr>
    <td class="label" colspan="2">部　门</td>
    <td colspan="${totalCols - 2}">${department || ''}</td>
  </tr>
  <tr>
    <td class="label" colspan="2">出差人</td>
    <td colspan="3">${row.applicant || ''}</td>
    <td class="label" colspan="2">出差事由</td>
    <td colspan="6" class="reason-cell">${reason || ''}</td>
    <td class="label" colspan="2">项目名称</td>
    <td colspan="${totalCols - 15}">${d.projectName || '　'}</td>
  </tr>
  ${segHeader}
  ${segmentRows}
  ${segTotalRow}
  <tr>
    <td colspan="2" rowspan="2" class="label" style="background:#fafafa;">报销<br>总额</td>
    <td colspan="${totalCols - 6}" rowspan="2" style="text-align:center;border-right:1px solid #000;">
      <div style="font-weight:bold;font-size:14px;">（大写） ${amount ? numberToCN(String(amount)) : ''}</div>
      <div style="font-weight:bold;font-size:14px;margin-top:6px;">${amount ? `¥ ${money(amount)}` : ''}</div>
    </td>
    <td colspan="2" class="label" style="background:#fafafa;">预借金额</td>
    <td colspan="2" style="text-align:right;font-weight:bold;font-size:13px;">${preBorrowedAmount ? `¥ ${money(preBorrowedAmount)}` : ''}</td>
  </tr>
  <tr>
    <td colspan="2" class="label" style="background:#fafafa;">退／补金额</td>
    <td colspan="2" style="text-align:right;font-weight:bold;font-size:13px;">${moneySigned(refundAmount)}</td>
  </tr>
  ${attRowHtml}
  <tr style="height:50px;">
    <td colspan="3" class="label" style="background:#fafafa;">领导批示</td>
    <td colspan="2">${leaderItem && leaderItem.name ? escapeHtmlText(leaderItem.name) : '　'}</td>
    <td colspan="2" class="label" style="background:#fafafa;">部门主管</td>
    <td>${deptItem && deptItem.name ? escapeHtmlText(deptItem.name) : '　'}</td>
    <td colspan="2" class="label" style="background:#fafafa;">财务主管</td>
    <td>${financeItem && financeItem.name ? escapeHtmlText(financeItem.name) : '　'}</td>
    <td colspan="2" class="label" style="background:#fafafa;">会　计</td>
    <td></td>
    <td class="label" style="background:#fafafa;">出　纳</td>
    <td></td>
    <td colspan="2" class="label" style="background:#fafafa;">领款人</td>
    <td colspan="${totalCols - 18}">${row.applicant || '　'}</td>
  </tr>
</table>
</div>
<div class="print-hint">按 Ctrl+P 可导出为 PDF 打印</div>
</body>
</html>`

  if (autoPrint) {
    printForm(html, `${title}_${row.applicant}`)
    return
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank')
  if (w) {
    w.document.title = `${title}_${row.applicant}`
  } else {
    const a = document.createElement('a')
    a.href = url
    a.download = `${title}_${row.id}.html`
    a.click()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export const getStatDetailTypeLabel = (type: string) => {
  const typeMap: Record<string, string> = {
    'project': '协同申请',
    'reimbursement': '报销申请',
    'leave': '请假申请',
    'businessTrip': '出差申请',
    'meeting': '会议申请',
    'entertainment': '招待申请'
  }
  return typeMap[type] || type
}

export const getStatDetailName = (record: any) => {
  return record.projectName || record.title || record.reimburseType || record.leaveType || record.destination || record.guestName || '未知'
}

export const stripApproverName = (text: string) => {
  if (!text) return ''
  return text.replace(/^[^:：]+[:：]\s*/gm, '').trim()
}

export const hasButtonPermission = (buttonKey: string, menuPath?: string): boolean => {
  try {
    // 高级角色（管理员 / 总经理等）始终放行
    const role = String(localStorage.getItem('role') || '').toLowerCase()
    const roleName = String(localStorage.getItem('roleName') || '').toLowerCase()
    const username = String(localStorage.getItem('username') || '')
    const privilegedRoles = ['admin', 'gm', 'ceo', 'general_manager', '系统管理员', '总经理']
    const isPrivileged = privilegedRoles.some(r => role.includes(r) || roleName.includes(r))
      || username === '李智鑫'
      || username.includes('admin')
    if (isPrivileged) return true

    const permsStr = localStorage.getItem('permissions')
    if (!permsStr) return false
    const perms = JSON.parse(permsStr)

    const btnPermsStr = localStorage.getItem('buttonPermissions')
    const btnPerms = btnPermsStr ? JSON.parse(btnPermsStr) : {}

    let menuId: any = null
    for (const perm of perms) {
      if (menuPath && perm.path === menuPath) { menuId = perm.id; break }
      if (!menuPath && perm.id) { menuId = perm.id; break }
    }
    if (!menuId) {
      for (const perm of perms) {
        if (perm.id) { menuId = perm.id; break }
      }
    }

    // 导出类按钮做兼容兜底：只要用户能访问对应菜单，即使 role_button_permissions 表
    // 中尚未配置，也允许按钮可见（避免老数据因按钮权限未同步导致导出按钮完全不可见）
    const isExportLike = /export|导出/.test(buttonKey)
    const isMenuAccessible = !!menuId
    if (isExportLike && isMenuAccessible) {
      if (!btnPerms[menuId]) return true
    }

    if (!menuId || !btnPerms[menuId]) return false
    return btnPerms[menuId].includes(buttonKey)
  } catch { return false }
}

export const exportLeaveFormHTML = (row: any, department?: string, autoPrint?: boolean) => {
  const getLeaveTypeCN = (t: string) => {
    const map: Record<string, string> = { 'sick': '病假', 'personal': '事假', 'annual': '年假', 'wedding': '婚假', 'maternity': '产假', 'funeral': '丧假', 'other': '其他' }
    return map[t] || t
  }

  const formatDateCN = (d: any) => {
    if (!d) return ''
    const dt = new Date(d)
    return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日`
  }

  const startDate = row.startDate || ''
  const endDate = row.endDate || ''
  const leaveType = getLeaveTypeCN(row.leaveType)
  const daysDisplay = formatDays(row.days, row.halfDayPeriod)
  const reason = row.reason || ''

  const yearS = startDate ? new Date(startDate).getFullYear() : ''
  const monthS = startDate ? new Date(startDate).getMonth() + 1 : ''
  const dayS = startDate ? new Date(startDate).getDate() : ''
  const yearE = endDate ? new Date(endDate).getFullYear() : ''
  const monthE = endDate ? new Date(endDate).getMonth() + 1 : ''
  const dayE = endDate ? new Date(endDate).getDate() : ''

  // 解析审批历史：从 result/approval_history 提取审批结果
  const normalize = (a: string) => {
    if (!a) return ''
    if (a === '同意' || a === 'agree' || a === 'approved' || a === '通过') return '批准'
    if (a === '拒绝' || a === 'reject' || a === 'rejected' || a === '驳回') return '拒绝'
    return a
  }
  let deptOpinion = ''
  let leaderOpinion = ''
  let deptName = ''
  let leaderName = ''
  const applicantName = extractRealName(String(row.applicant || ''))
  const getNameOf = (h: any) => extractRealName(String(h.approverName || h.approver_name || h.approver || ''))
  // 1) 尝试 approval_history（结构化数组）
  try {
    const ah = row.approval_history
    if (ah) {
      const list = typeof ah === 'string' ? JSON.parse(ah) : ah
      if (Array.isArray(list) && list.length > 0) {
        // 总经理审批的 → 负责人审批
        const leader = list.find((h: any) => h.approverRole && /总经理/.test(h.approverRole))
        if (leader) { leaderOpinion = normalize(leader.action); leaderName = getNameOf(leader) }
        // 非总经理审批的，且审批人≠申请人 → 部门意见（如果审批人=申请人自己，跳过，即部门意见留空）
        const dept = list.find((h: any) => {
          const approverName = getNameOf(h)
          return h.approverRole
            && !/总经理/.test(h.approverRole)
            && approverName
            && approverName !== applicantName
        })
        if (dept) { deptOpinion = normalize(dept.action); deptName = getNameOf(dept) }
        // 如果没分出来，按顺序分配：第一个非申请人→部门意见；其他的如果含总经理→负责人审批
        if (!deptOpinion && list.length > 0) {
          const nonSelf = list.filter((h: any) => getNameOf(h) !== applicantName)
          // 先取总经理（如果还没取到）
          if (!leaderOpinion) {
            const l = nonSelf.find((h: any) => /总经理/.test(String(h.approverName || h.approverRole || '')) || /李智鑫/.test(String(h.approverName || '')))
            if (l) { leaderOpinion = normalize(l.action); leaderName = getNameOf(l) }
          }
          // 剩下的第一个非申请人、非总经理 → 部门意见
          if (!deptOpinion) {
            const d = nonSelf.find((h: any) => {
              const n = getNameOf(h)
              const isLeader = /总经理/.test(String(h.approverName || h.approverRole || '')) || n === leaderName
              return !isLeader
            })
            if (d) { deptOpinion = normalize(d.action); deptName = getNameOf(d) }
          }
        }
      }
    }
  } catch {}
  // 2) 回退使用 result 字段（"name:批准;name:批准" 格式）
  if ((!deptOpinion || !leaderOpinion) && row.result) {
    try {
      const items = String(row.result).split(';').filter(Boolean).map((s: string) => {
        const idx = s.indexOf(':')
        return idx > 0 ? { name: extractRealName(s.substring(0, idx).trim()), action: normalize(s.substring(idx + 1).trim()) } : null
      }).filter(Boolean)
      // 总经理/李智鑫 → 负责人审批
      if (!leaderOpinion) {
        const l = items.find((it: any) => /总经理/.test(it.name) || it.name === '李智鑫')
        if (l) { leaderOpinion = l.action; leaderName = l.name }
      }
      // 非申请人、非总经理 → 部门意见
      if (!deptOpinion) {
        const d = items.find((it: any) => it.name !== applicantName && it.name !== leaderName)
        if (d) { deptOpinion = d.action; deptName = d.name }
      }
    } catch {}
  }
  // 3) 最终回退：从 status 推断
  if (!deptOpinion && !leaderOpinion) {
    const s = String(row.status || '')
    const r = /approved|已批准/.test(s) ? '批准' : /rejected|已拒绝/.test(s) ? '拒绝' : ''
    if (r) { leaderOpinion = r }
  }

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>请假单 #${displayApplicationCode(row, 'leave')}</title>
<style>
  @page { size: A5 landscape; margin: 4mm 6mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: "楷体", "KaiTi", "SimSun", "宋体", serif; color: #000; font-size: 15px; background: #fff; }
  .form-wrap { width: 100%; margin: 0 auto; border: none; padding: 0; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td { border: 1px solid #333; padding: 13px 12px; vertical-align: middle; overflow-wrap: anywhere; word-break: break-word; font-family: "楷体", "KaiTi", "SimSun", "宋体", serif; font-size: 15px; color: #000; }
  .title-row td { text-align: center; font-size: 26px; font-weight: bold; letter-spacing: 14px; padding: 4px 0 6px; border: none; font-family: "SimHei","黑体",sans-serif; }
  .date-row td { text-align: right; padding: 0 4px 8px; font-size: 14px; letter-spacing: 1px; border: none; }
  .r-name td, .r-time td { height: 48px; }
  .r-reason td { height: 50px; }
  .r-approve td { height: 62px; }
  .r-remark td { height: 46px; }
  .label { text-align: center; font-weight: bold; }
  .field-value { font-weight: normal; }
  .content-area { line-height: 1.7; }
  .approval-area { padding: 13px 12px; }
  .approval-result { color: #c00; font-weight: bold; font-size: 17px; }
  .approval-sign { text-align: right; font-size: 13px; color: #333; margin-top: 6px; }
  .print-hint { text-align: center; margin-top: 10px; font-size: 11px; color: #999; }
  @media print { .print-hint { display: none; } body { margin: 0; padding: 0; } .form-wrap { margin: 0 auto; } }
</style>
</head>
<body>
<div class="form-wrap">
  <table>
    <colgroup>
      <col style="width:16.66%">
      <col style="width:16.67%">
      <col style="width:16.67%">
      <col style="width:16.66%">
      <col style="width:16.67%">
      <col style="width:16.67%">
    </colgroup>
    <tr class="title-row">
      <td colspan="6">请 假 单</td>
    </tr>
    <tr class="date-row">
      <td colspan="6">${formatDateCN(new Date()) || '　年　月　日'}</td>
    </tr>
    <tr class="r-name">
      <td class="label">姓名</td>
      <td class="field-value" colspan="2">${row.applicant || ''}</td>
      <td class="label">部门</td>
      <td class="field-value" colspan="2">${department || ''}</td>
    </tr>
    <tr class="r-time">
      <td class="label">请假时间</td>
      <td class="field-value" colspan="5">
        ${yearS || '____'}年${monthS || '__'}月${dayS || '__'}日
        至 ${yearE || '____'}年${monthE || '__'}月${dayE || '__'}日
        ，共 <strong>${daysDisplay}</strong>
      </td>
    </tr>
    <tr class="r-reason">
      <td class="label">请假原因</td>
      <td colspan="5" class="content-area">${reason || ''}</td>
    </tr>
    <tr class="r-approve">
      <td class="label">部门意见</td>
      <td class="approval-area" colspan="2">
        ${deptOpinion ? `<div class="approval-result">${deptOpinion}</div>` : ''}
        ${deptName ? `<div class="approval-sign">— ${deptName}</div>` : ''}
      </td>
      <td class="label">负责人<br>审批</td>
      <td class="approval-area" colspan="2">
        ${leaderOpinion ? `<div class="approval-result">${leaderOpinion}</div>` : ''}
        ${leaderName ? `<div class="approval-sign">— ${leaderName}</div>` : ''}
      </td>
    </tr>
    <tr class="r-remark">
      <td class="label">备注</td>
      <td colspan="5" class="approval-area"></td>
    </tr>
  </table>
</div>
<div class="print-hint">按 Ctrl+P 可导出为 PDF 打印</div>
</body>
</html>`

  if (autoPrint) {
    printForm(html, `请假单_${row.applicant}_${formatDateCN(startDate)}`)
    return
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank')
  if (w) {
    w.document.title = `请假单_${row.applicant}_${formatDateCN(startDate)}`
  } else {
    const a = document.createElement('a')
    a.href = url
    a.download = `请假单_${row.id}.html`
    a.click()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
