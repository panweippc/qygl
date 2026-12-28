<template>
  <el-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    title="更新日志 · 历史记录"
    width="860px"
    top="4vh"
    append-to-body
    destroy-on-close
    class="chd-dialog"
  >
    <div class="chd-toolbar">
      <el-select v-model="typeFilter" placeholder="类型" clearable style="width: 110px">
        <el-option v-for="t in typeOptions" :key="t" :label="t" :value="t" />
      </el-select>
      <el-select v-model="yearFilter" placeholder="年份" clearable style="width: 110px">
        <el-option v-for="y in yearOptions" :key="y" :label="y" :value="y" />
      </el-select>
      <el-input v-model="keyword" placeholder="搜索版本或关键词" clearable style="width: 240px" />
      <span class="chd-total">共 {{ filteredLogs.length }} 条</span>
    </div>

    <div class="chd-list" v-loading="loading">
      <div v-if="!filteredLogs.length && !loading" class="chd-empty">没有匹配的更新日志</div>
      <div v-for="c in filteredLogs" :key="c.id" class="chd-card">
        <div class="chd-head">
          <span class="chd-ver">{{ c.version }}</span>
          <span class="chd-type" :class="'clt-' + c.changeType">{{ c.changeType }}</span>
          <span v-if="c.isTop" class="chd-top">置顶</span>
          <span class="chd-date">{{ c.publishDate }}</span>
        </div>
        <div class="chd-title" v-if="c.title">{{ c.title }}</div>
        <div v-if="changelogGroups(c.content).length" class="chd-body">
          <div class="chd-group" v-for="(g, gi) in changelogGroups(c.content)" :key="gi">
            <div class="chd-group-head" v-if="g.details.length" @click="toggleChdGroup(c.id, gi)">
              <span class="chd-group-title">{{ g.title }}</span>
              <span class="cl-arrow" :class="{ open: isChdGroupOpen(c.id, gi) }"></span>
            </div>
            <div class="chd-group-plain" v-else>{{ g.title }}</div>
            <div class="chd-group-body" v-if="g.details.length && isChdGroupOpen(c.id, gi)">
              <div class="chd-line" v-for="(d, di) in g.details" :key="di">{{ d }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'

const props = defineProps<{ modelValue: boolean }>()
defineEmits(['update:modelValue'])

const loading = ref(false)
const logs = ref<any[]>([])
const typeFilter = ref('')
const yearFilter = ref('')
const keyword = ref('')

const TYPE_OPTIONS = ['新增', '优化', '修复', '调整', '运维', '文档', '其他']

// 把更新日志正文解析为「分类标题 + 明细列表」分组，默认折叠只显示标题
function changelogGroups(content: any): { title: string, details: string[] }[] {
  const groups: { title: string, details: string[] }[] = []
  let current: { title: string, details: string[] } | null = null
  for (const raw of String(content || '').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line.endsWith('→')) {
      current = { title: line.replace(/\s*→\s*$/, ''), details: [] }
      groups.push(current)
    } else {
      const text = line.replace(/^[•·\-]\s*/, '')
      if (current) current.details.push(text)
      else groups.push({ title: text, details: [] })
    }
  }
  return groups
}
const chdExpanded = ref<Record<string, boolean>>({})
function chdGroupKey(id: any, gi: number) { return `${id}-${gi}` }
function isChdGroupOpen(id: any, gi: number) { return !!chdExpanded.value[chdGroupKey(id, gi)] }
function toggleChdGroup(id: any, gi: number) {
  const k = chdGroupKey(id, gi)
  chdExpanded.value[k] = !chdExpanded.value[k]
}

const typeOptions = computed(() => {
  const present = new Set(logs.value.map(l => l.changeType).filter(Boolean))
  return TYPE_OPTIONS.filter(t => present.has(t))
})

const yearOptions = computed(() => {
  const years = new Set(logs.value.map(l => String(l.publishDate || '').slice(0, 4)).filter(Boolean))
  return Array.from(years).sort((a, b) => b.localeCompare(a))
})

const filteredLogs = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return logs.value.filter(c => {
    if (typeFilter.value && c.changeType !== typeFilter.value) return false
    if (yearFilter.value && String(c.publishDate || '').slice(0, 4) !== yearFilter.value) return false
    if (kw) {
      const hay = (String(c.version || '') + ' ' + String(c.title || '') + ' ' + String(c.content || '')).toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })
})

async function loadAll() {
  loading.value = true
  try {
    const resp = await fetch('/api/public/changelogs?limit=500', { cache: 'no-store' })
    const json = await resp.json()
    if (json.success) logs.value = json.data || []
  } catch (e) {
    logs.value = []
  } finally {
    loading.value = false
  }
}

watch(() => props.modelValue, (open) => {
  if (open) {
    typeFilter.value = ''
    yearFilter.value = ''
    keyword.value = ''
    loadAll()
  }
})
</script>

<style scoped>
.chd-toolbar { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.chd-total { margin-left: auto; color: #909399; font-size: 13px; }
.chd-list { max-height: 62vh; overflow-y: auto; padding-right: 6px; }
.chd-empty { color: #909399; text-align: center; padding: 40px 0; font-size: 13px; }
.chd-card { padding: 12px 14px; border: 1px solid #ebeef5; border-radius: 10px; background: #f8fafc; margin-bottom: 12px; }
.chd-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.chd-ver { font-weight: 600; font-size: 14px; color: #1E5AA8; }
.chd-type { font-size: 11px; padding: 1px 8px; border-radius: 8px; background: #e6f1fb; color: #185fa5; }
.chd-type.clt-修复 { background: #faeeda; color: #854f0b; }
.chd-type.clt-运维 { background: #f1efe8; color: #5f5e5a; }
.chd-top { font-size: 11px; padding: 1px 6px; border-radius: 8px; background: #fef0f0; color: #c45656; }
.chd-date { margin-left: auto; font-size: 12px; color: #909399; }
.chd-title { font-size: 13px; font-weight: 600; color: #303133; margin-top: 8px; }
.chd-body { margin-top: 8px; border-left: 2px solid #b5d4f4; padding-left: 8px; }
.chd-group { margin-top: 6px; }
.chd-group:first-child { margin-top: 0; }
.chd-group-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; cursor: pointer; user-select: none; padding: 4px 8px; border-radius: 4px; background: rgba(30, 90, 168, 0.06); }
.chd-group-head:hover { background: rgba(30, 90, 168, 0.12); }
.chd-group-title { font-size: 13px; font-weight: 700; color: #1E5AA8; }
.chd-group-plain { font-size: 13px; line-height: 1.8; color: #606266; padding: 4px 8px; }
.cl-arrow { flex: none; width: 0; height: 0; border-left: 5px solid transparent; border-right: 5px solid transparent; border-top: 6px solid #1E5AA8; transition: transform .2s ease; }
.cl-arrow.open { transform: rotate(180deg); }
.chd-group-body { padding: 2px 4px 2px 12px; }
.chd-line { font-size: 13px; line-height: 1.8; color: #606266; padding-left: 14px; }
.chd-line::before { content: '• '; color: #7FA8D8; }
</style>
