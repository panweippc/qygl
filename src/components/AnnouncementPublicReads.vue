<template>
  <div class="apr-wrap">
    <div class="apr-head" @click="toggle">
      <span class="apr-arrow">{{ expanded ? '▾' : '▸' }}</span>
      <span class="apr-title">已读名单</span>
      <span class="apr-count" v-if="readCount">{{ readCount }} 人已读</span>
      <span class="apr-tip">{{ expanded ? '点击收起' : '点击展开' }}</span>
    </div>
    <div v-if="expanded" class="apr-body" v-loading="loading">
      <div v-if="!reads.length" class="apr-empty">暂无已读人员</div>
      <div v-for="r in reads" :key="r.name" class="apr-row">
        <span class="apr-dot"></span>
        <span class="apr-name">{{ r.name }}</span>
        <span class="apr-time">{{ r.readAt }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'

const props = defineProps<{ announcementId: number | string }>()

const expanded = ref(false)
const loading = ref(false)
const reads = ref<any[]>([])
const readCount = ref(0)

async function load() {
  if (!props.announcementId) return
  loading.value = true
  try {
    const resp = await fetch(`/api/public/announcements/${props.announcementId}/reads`)
    const json = await resp.json()
    if (json.success && json.data) {
      reads.value = json.data.reads || []
      readCount.value = Number(json.data.readCount || reads.value.length)
    }
  } catch (e) {
    // 名单加载失败不阻断正文阅读
  } finally {
    loading.value = false
  }
}

function toggle() {
  // 展开/收起只切换显示，不重复请求；计数由弹窗打开时的挂载加载驱动
  expanded.value = !expanded.value
}

onMounted(() => load())
watch(() => props.announcementId, () => { expanded.value = false; load() })
</script>

<style scoped>
.apr-wrap { border: 1px solid #ebeef5; border-radius: 8px; background: #f8fafc; margin-top: 14px; overflow: hidden; }
.apr-head { display: flex; align-items: center; gap: 8px; padding: 9px 12px; cursor: pointer; font-size: 13px; color: #374151; user-select: none; }
.apr-head:hover { background: #f1f5f9; }
.apr-arrow { color: #1d4ed8; font-size: 12px; }
.apr-title { font-weight: 600; color: #1d4ed8; }
.apr-count { color: #047857; font-size: 12px; }
.apr-tip { margin-left: auto; color: #9ca3af; font-size: 12px; }
.apr-body { border-top: 1px solid #ebeef5; padding: 8px 14px 12px; max-height: 240px; overflow-y: auto; background: #fff; }
.apr-empty { color: #9ca3af; font-size: 13px; padding: 4px 0; }
.apr-row { display: flex; align-items: center; gap: 10px; padding: 4px 0; font-size: 13px; }
.apr-dot { width: 7px; height: 7px; border-radius: 50%; background: #10b981; flex: none; }
.apr-name { color: #303133; }
.apr-time { margin-left: auto; color: #909399; font-size: 12px; }
</style>
