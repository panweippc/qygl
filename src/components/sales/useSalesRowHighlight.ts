import { ref } from 'vue'
import { rowHighlightClass, markRowSeen, alertKind, isRowSeen } from './salesRowHighlight'

/** 每个表格组件调用一次，传入表类型（intention/key/deal/project） */
export function useSalesRowHighlight(type: string, onAfterSeen?: () => void) {
  const seenTick = ref(0)
  const rowCls = ({ row }: any): string => rowHighlightClass(type, row, seenTick.value)
  /** 变色行文字角标：「新增」/「改动」/''；已看过或无变色则为空 */
  const rowBadge = (row: any): string => {
    void seenTick.value
    const kind = alertKind(row)
    if (!kind || isRowSeen(type, row)) return ''
    return kind === 'new' ? '新增' : '改动'
  }
  const markSeen = (row: any) => {
    markRowSeen(type, row)
    seenTick.value++
    // el-table 的 row-class-name 未必随内部 ref 重算，替换数组引用强制重绘行以即时消除变色
    onAfterSeen?.()
  }
  return { rowCls, rowBadge, markSeen }
}
