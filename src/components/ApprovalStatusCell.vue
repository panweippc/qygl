<template>
  <span class="approval-status-cell">
    <span v-if="notice" class="status-tag status-notice">
      <span class="status-dot"></span>
      {{ noticeText || '知会' }}
    </span>
    <span v-else :class="['status-tag', cls]">
      <span class="status-dot"></span>
      {{ text }}
    </span>
    <el-popover
      v-if="flowItems.length > 0"
      placement="bottom-start"
      :width="220"
      trigger="hover"
      popper-class="approval-flow-pop"
    >
      <template #reference>
        <span class="flow-chip">流转 {{ flowItems.length }} 次</span>
      </template>
      <div class="fp-t">审批流转记录</div>
      <div v-for="(it, idx) in flowItems" :key="idx" class="flow-item">
        <b>{{ it.name }}</b> <span>{{ it.action }}</span>
      </div>
    </el-popover>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { getStatusClass, getStatusText } from '../utils/oaWorkflowUtils'

const props = defineProps<{
  status?: string
  result?: string
  notice?: boolean
  noticeText?: string
}>()

const cls = computed(() => getStatusClass(props.status || ''))
const text = computed(() => getStatusText(props.status || ''))

// 把累积的 result 链（"陈东:已撤回;陈东:重新提交;陈东:新建"）拆成逐条流转记录，最新在上
const flowItems = computed(() => {
  const raw = String(props.result || '')
  if (!raw.includes(':')) return [] as Array<{ name: string; action: string }>
  return raw
    .split(';')
    .map(s => s.trim())
    .filter(Boolean)
    .map(seg => {
      const idx = seg.lastIndexOf(':')
      return idx > 0
        ? { name: seg.slice(0, idx).trim(), action: seg.slice(idx + 1).trim() }
        : { name: '', action: seg }
    })
    .filter(it => it.action)
    .reverse()
})
</script>

<style scoped>
.approval-status-cell {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  max-width: 100%;
}
.status-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.32rem 0.7rem;
  border-radius: 20px;
  font-size: 0.78rem;
  font-weight: 500;
  white-space: nowrap;
  flex: none;
}
.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}
.status-pending { background: rgba(255, 152, 0, 0.1); color: #FF9800; border: 1px solid rgba(255, 152, 0, 0.3); }
.status-pending-blue { background: rgba(33, 150, 243, 0.1); color: #2196F3; border: 1px solid rgba(33, 150, 243, 0.3); }
.status-approved { background: rgba(76, 175, 80, 0.1); color: #4CAF50; border: 1px solid rgba(76, 175, 80, 0.3); }
.status-rejected { background: rgba(244, 67, 54, 0.1); color: #f44336; border: 1px solid rgba(244, 67, 54, 0.3); }
.status-cancelled { background: rgba(158, 158, 158, 0.1); color: #9E9E9E; border: 1px solid rgba(158, 158, 158, 0.3); }
.status-default { background: rgba(158, 158, 158, 0.1); color: #9E9E9E; border: 1px solid rgba(158, 158, 158, 0.3); }
.status-withdrawn { background: rgba(158, 158, 158, 0.1); color: #9E9E9E; border: 1px solid rgba(158, 158, 158, 0.3); }
.status-returned { background: rgba(255, 112, 67, 0.1); color: #FF7043; border: 1px solid rgba(255, 112, 67, 0.3); }
.status-deleted { background: rgba(97, 97, 97, 0.1); color: #616161; border: 1px solid rgba(97, 97, 97, 0.3); }
.status-notice { background: rgba(30, 90, 168, 0.1); color: #1E5AA8; border: 1px solid rgba(30, 90, 168, 0.3); }
.flow-chip {
  font-size: 11px;
  color: #1E5AA8;
  background: #ecf5ff;
  border: 1px solid #c6e2ff;
  padding: 1px 7px;
  border-radius: 10px;
  cursor: default;
  white-space: nowrap;
  flex: none;
}
</style>

<style>
.approval-flow-pop .fp-t { font-size: 12px; font-weight: 600; color: #303133; margin-bottom: 6px; }
.approval-flow-pop .flow-item { font-size: 12px; color: #606266; padding: 3px 0 3px 8px; border-left: 2px solid #b3d8ff; margin-bottom: 3px; line-height: 1.5; }
.approval-flow-pop .flow-item b { color: #1E5AA8; font-weight: 600; }
.approval-flow-pop .flow-item span { color: #E6A23C; }
</style>
