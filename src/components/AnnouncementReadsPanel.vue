<template>
  <div class="arp-wrap">
    <div class="arp-head" @click="expanded = !expanded">
      <span class="arp-arrow">{{ expanded ? '▾' : '▸' }}</span>
      <span class="arp-title">阅读情况</span>
      <span class="arp-stat">已读 <b>{{ data.readCount }}</b> / 应读 <b>{{ data.total }}</b></span>
      <span class="arp-pct" :class="{ 'arp-pct-full': data.percent === 100 }">{{ data.percent }}%</span>
      <div class="arp-bar"><i :style="{ width: data.percent + '%' }"></i></div>
      <el-button v-if="data.isPublisher" text size="small" class="arp-act" @click.stop="exportCsv">导出回执</el-button>
      <el-button v-if="data.isPublisher" text size="small" type="warning" class="arp-act" @click.stop="remind">催办未读</el-button>
      <el-button text size="small" class="arp-act" @click.stop="load">刷新</el-button>
    </div>
    <div v-if="expanded" class="arp-body" v-loading="loading">
      <div v-if="!data.groups.length" class="arp-empty">暂无应读人员数据</div>
      <div v-for="g in data.groups" :key="g.department" class="arp-group">
        <div class="arp-dept">{{ g.department }}（已读 {{ g.readCount }} / {{ g.total }}）</div>
        <div class="arp-pills">
          <span v-for="m in g.members" :key="m.name" class="arp-pill" :class="m.read ? 'arp-read' : 'arp-unread'">
            {{ m.name }}<template v-if="m.read"> {{ m.readAt }}</template><template v-else> 未读</template>
          </span>
        </div>
      </div>
      <div class="arp-legend">
        <span class="arp-lg arp-read"></span>已读（含首次阅读时间）
        <span class="arp-lg arp-unread"></span>未读
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watch } from 'vue'
import { ElMessage } from 'element-plus'

const props = defineProps<{ announcementId: number | string; defaultExpanded?: boolean }>()

const expanded = ref(!!props.defaultExpanded)
const loading = ref(false)
const data = reactive<any>({ readCount: 0, total: 0, unreadCount: 0, percent: 0, isPublisher: false, groups: [], title: '', publisher: '' })

const token = () => localStorage.getItem('token') || ''
const headers = () => ({ Authorization: `Bearer ${token()}` })

async function load() {
  if (!props.announcementId) return
  loading.value = true
  try {
    const resp = await fetch(`/api/announcements/${props.announcementId}/reads`, { headers: headers() })
    const json = await resp.json()
    if (json.success && json.data) {
      Object.assign(data, json.data)
    }
  } catch (e: any) {
    // 回执加载失败不阻断正文阅读
  } finally {
    loading.value = false
  }
}

async function exportCsv() {
  try {
    const resp = await fetch(`/api/announcements/${props.announcementId}/reads/export`, { headers: headers() })
    if (!resp.ok) {
      const j = await resp.json().catch(() => ({}))
      ElMessage.error(j.message || '导出失败')
      return
    }
    const blob = await resp.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `announcement_reads_${props.announcementId}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  } catch (e: any) {
    ElMessage.error('导出失败: ' + e.message)
  }
}

async function remind() {
  try {
    const resp = await fetch(`/api/announcements/${props.announcementId}/reads/remind`, {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'application/json' },
    })
    const json = await resp.json()
    if (json.success) {
      ElMessage.success(json.message || '已催办')
      load()
    } else {
      ElMessage.error(json.message || '催办失败')
    }
  } catch (e: any) {
    ElMessage.error('催办失败: ' + e.message)
  }
}

onMounted(() => load())
watch(() => props.announcementId, () => load())
</script>

<style scoped>
.arp-wrap { border: 1px solid #ebeef5; border-radius: 8px; background: #f8fafc; margin-top: 14px; overflow: hidden; }
.arp-head { display: flex; align-items: center; gap: 8px; padding: 9px 12px; cursor: pointer; font-size: 13px; color: #374151; flex-wrap: wrap; }
.arp-head:hover { background: #f1f5f9; }
.arp-arrow { color: #1d4ed8; font-size: 12px; }
.arp-title { font-weight: 600; color: #1d4ed8; }
.arp-stat b { color: #111827; }
.arp-pct { color: #047857; font-weight: 600; }
.arp-pct-full { color: #059669; }
.arp-bar { flex: 1; min-width: 60px; max-width: 160px; height: 8px; background: #fee2e2; border-radius: 5px; overflow: hidden; }
.arp-bar > i { display: block; height: 100%; background: #10b981; transition: width .2s; }
.arp-act { margin-left: 0 !important; padding: 0 4px; font-size: 12px !important; }
.arp-body { border-top: 1px solid #ebeef5; padding: 10px 14px 14px; max-height: 45vh; overflow-y: auto; background: #fff; }
.arp-empty { color: #9ca3af; font-size: 13px; }
.arp-group { margin-bottom: 10px; }
.arp-dept { font-size: 12px; color: #6b7280; font-weight: 600; margin-bottom: 5px; }
.arp-pills { display: flex; flex-wrap: wrap; gap: 5px; }
.arp-pill { display: inline-block; font-size: 12px; padding: 3px 9px; border-radius: 13px; }
.arp-read { background: #d1fae5; color: #047857; }
.arp-unread { background: #f3f4f6; color: #9ca3af; border: 1px dashed #d1d5db; }
.arp-legend { font-size: 12px; color: #6b7280; margin-top: 8px; display: flex; align-items: center; gap: 6px; }
.arp-lg { display: inline-block; width: 11px; height: 11px; border-radius: 3px; vertical-align: -1px; }
.arp-legend .arp-read { background: #d1fae5; border: none; }
.arp-legend .arp-unread { background: #f3f4f6; border: 1px dashed #d1d5db; }
</style>
