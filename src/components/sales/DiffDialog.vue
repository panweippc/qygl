<template>
  <el-dialog v-model="visible" title="版本对比" width="1180px" top="5vh">
    <!-- 方案A+：版本对比只读，给由漏斗迁入且未补录的记录一个直达编辑的兜底入口 -->
    <div v-if="props.type === 'deal' && props.pendingFill" class="rb-fill-hint">
      <span>该记录由漏斗迁入，合同额、实际金额、回款金额、约定回款日期尚未补齐；版本对比仅供查看历史。</span>
      <el-button type="primary" size="small" @click="goFill">去补录</el-button>
    </div>
    <div v-if="loading" v-loading="true" element-loading-text="加载中…" style="min-height:120px" />
    <div v-else-if="!chain.length" class="diff-empty">该记录当前为初始版本，暂无后续变更。</div>
    <div v-else>
      <!-- 任意两版对比（非连续版本，如 v5 与 v1） -->
      <div class="diff-select">
        <span>对比</span>
        <el-select v-model="oldV" placeholder="旧版本" style="width:110px">
          <el-option v-for="v in versionList" :key="v.version" :label="`v${v.version}`" :value="v.version" />
        </el-select>
        <span>与</span>
        <el-select v-model="newV" placeholder="新版本" style="width:110px">
          <el-option v-for="v in versionList" :key="v.version" :label="`v${v.version}`" :value="v.version" />
        </el-select>
        <el-button type="primary" size="small" @click="loadArbitrary">对比</el-button>
      </div>

      <div v-if="arbitrary.length" class="arbitrary-result">
        <div class="arbitrary-title">v{{ oldV }} → v{{ newV }} 差异（{{ arbitrary.length }} 项）</div>
        <el-table :data="arbitrary" stripe size="small" max-height="260">
          <el-table-column prop="label" label="字段" width="160" />
          <el-table-column prop="old" label="旧值" min-width="180">
            <template #default="{ row }"><span class="diff-old">{{ row.old || '—' }}</span></template>
          </el-table-column>
          <el-table-column prop="new" label="新值" min-width="180">
            <template #default="{ row }"><span class="diff-new">{{ row.new || '—' }}</span></template>
          </el-table-column>
        </el-table>
      </div>

      <el-divider>每次提交对比（较上一版）</el-divider>

      <!-- 链式摘要：每次提交与上一版的差异，直接展示 -->
      <div class="version-chain">
        <div v-for="item in chainDesc" :key="item.version" class="version-card">
          <div class="vc-head" @click="toggle(item.version)">
            <span class="vc-title">v{{ item.version }}</span>
            <span class="vc-meta">{{ item.created_by || '—' }} · {{ formatTime(item.created_at) }}</span>
            <span v-if="item.prevVersion" class="vc-summary">
              较 v{{ item.prevVersion }} 修改 {{ item.changedCount }} 项：
              <template v-if="item.changedCount">
                <span v-for="c in item.changes" :key="c.field" class="vc-tag">{{ c.label }}</span>
              </template>
              <span v-else>无</span>
            </span>
            <span v-else class="vc-summary initial">初始版本</span>
            <span class="vc-arrow">{{ expanded[item.version] ? '▾' : '▸' }}</span>
          </div>
          <div v-if="expanded[item.version] && item.changes.length" class="vc-body">
            <el-table :data="item.changes" stripe size="small" max-height="260">
              <el-table-column prop="label" label="字段" width="160" />
              <el-table-column prop="old" label="旧值" min-width="180">
                <template #default="{ row }"><span class="diff-old">{{ row.old || '—' }}</span></template>
              </el-table-column>
              <el-table-column prop="new" label="新值" min-width="180">
                <template #default="{ row }"><span class="diff-new">{{ row.new || '—' }}</span></template>
              </el-table-column>
            </el-table>
          </div>
          <div v-else-if="expanded[item.version] && !item.changes.length" class="vc-empty">本版相对上一版无字段变更</div>
        </div>
      </div>

      <el-divider>负责人变更记录</el-divider>
      <div v-if="ownerHistory.length" class="owner-history">
        <div v-for="h in ownerHistory" :key="h.id" class="oh-item">
          <span class="oh-actor">{{ h.username }}</span>
          <span class="oh-detail">{{ h.detail }}</span>
          <span class="oh-time">{{ formatTime(h.createdAt) }}</span>
        </div>
      </div>
      <div v-else class="oh-empty">暂无负责人变更记录</div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { salesFetchJSON } from './salesApi'

const props = defineProps<{ modelValue: boolean, type: string, recordId: number | null, pendingFill?: boolean }>()
const emit = defineEmits(['update:modelValue', 'go-fill'])
const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})
const chain = ref<any[]>([])
const versionList = ref<any[]>([])
const loading = ref(false)
const expanded = ref<Record<number, boolean>>({})
const oldV = ref<number | null>(null)
const newV = ref<number | null>(null)
const arbitrary = ref<any[]>([])
const ownerHistory = ref<any[]>([])

// 最新版本在最上方
const chainDesc = computed(() => [...chain.value].reverse())

async function loadChain() {
  if (!props.recordId) return
  loading.value = true
  arbitrary.value = []
  try {
    const [vJson, cJson, hJson] = await Promise.all([
      salesFetchJSON(`/api/sales-four-tables/${props.type}/${props.recordId}/versions`),
      salesFetchJSON(`/api/sales-four-tables/${props.type}/${props.recordId}/diff?mode=chain`),
      salesFetchJSON(`/api/sales-four-tables/${props.type}/${props.recordId}/owner-history`)
    ])
    if (vJson.success) {
      versionList.value = vJson.data
      if (vJson.data.length) {
        oldV.value = vJson.data[Math.max(0, vJson.data.length - 2)].version
        newV.value = vJson.data[vJson.data.length - 1].version
      }
    }
    if (cJson.success) {
      chain.value = cJson.chain || []
      // 默认展开最新版本的明细
      const newest = chain.value[chain.value.length - 1]
      expanded.value = newest ? { [newest.version]: true } : {}
    }
    if (hJson.success) {
      ownerHistory.value = hJson.data || []
    }
  } catch (e: any) {
    ElMessage.error('加载版本对比失败: ' + (e?.message || ''))
  } finally {
    loading.value = false
  }
}

async function loadArbitrary() {
  if (!props.recordId || oldV.value == null || newV.value == null) return
  if (oldV.value === newV.value) { ElMessage.warning('请选择两个不同的版本'); return }
  const json = await salesFetchJSON(`/api/sales-four-tables/${props.type}/${props.recordId}/diff?oldVersion=${oldV.value}&newVersion=${newV.value}`)
  if (json.success) arbitrary.value = json.data
  else ElMessage.error(json.message || '对比失败')
}

// 关掉只读版本弹窗，交由父组件打开编辑弹窗并聚焦缺失字段
function goFill() {
  emit('go-fill')
  visible.value = false
}

function toggle(v: number) {
  expanded.value = { ...expanded.value, [v]: !expanded.value[v] }
}

function formatTime(t: string) {
  if (!t) return '—'
  return String(t).replace('T', ' ').slice(0, 19)
}

watch(visible, (v) => { if (v) loadChain() })
watch(() => props.recordId, () => { if (visible.value) loadChain() })
</script>

<style scoped>
.rb-fill-hint { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; background: #fdf6ec; border: 1px solid #f5dab1; color: #b88230; border-radius: 4px; padding: 0.55rem 0.75rem; margin-bottom: 0.75rem; font-size: 0.85rem; }
.diff-empty { text-align: center; color: #999; padding: 2rem; }
.diff-select { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.75rem; flex-wrap: wrap; }
.arbitrary-result { margin-bottom: 0.5rem; }
.arbitrary-title { font-size: 0.85rem; color: #409eff; margin-bottom: 0.4rem; }
.version-chain { display: flex; flex-direction: column; gap: 0.5rem; max-height: 58vh; overflow-y: auto; }
/* flex 列容器内必须禁止卡片收缩，否则内容超出 max-height 时卡片被压扁、内部差异表格被裁切 */
.version-card { flex: 0 0 auto; border: 1px solid #ebeef5; border-radius: 6px; overflow: hidden; }
.vc-head { display: flex; align-items: center; gap: 0.6rem; padding: 0.55rem 0.75rem; background: #f7f9fc; cursor: pointer; flex-wrap: wrap; }
.vc-title { font-weight: 600; color: #303133; }
.vc-meta { color: #909399; font-size: 0.8rem; }
.vc-summary { font-size: 0.82rem; color: #606266; display: flex; align-items: center; gap: 0.3rem; flex-wrap: wrap; }
.vc-summary.initial { color: #67c23a; }
.vc-tag { background: #ecf5ff; color: #409eff; border-radius: 3px; padding: 0 0.35rem; font-size: 0.75rem; }
.vc-arrow { margin-left: auto; color: #c0c4cc; }
.vc-body { padding: 0.5rem 0.75rem; }
.vc-empty { padding: 0.5rem 0.75rem; color: #909399; font-size: 0.82rem; }
.owner-history { display: flex; flex-direction: column; gap: 0.4rem; }
.oh-item { display: flex; align-items: baseline; gap: 0.6rem; padding: 0.45rem 0.6rem; background: #f7f9fc; border-radius: 5px; flex-wrap: wrap; }
.oh-actor { font-weight: 600; color: #303133; flex: 0 0 auto; }
.oh-detail { flex: 1; color: #606266; font-size: 0.85rem; word-break: break-all; }
.oh-time { color: #909399; font-size: 0.78rem; flex: 0 0 auto; }
.oh-empty { color: #909399; font-size: 0.82rem; text-align: center; padding: 0.6rem; }
.diff-old { color: #c0392b; background: #ffeaea; padding: 0.1rem 0.3rem; border-radius: 3px; word-break: break-all; white-space: pre-wrap; }
.diff-new { color: #27ae60; background: #eafff2; padding: 0.1rem 0.3rem; border-radius: 3px; word-break: break-all; white-space: pre-wrap; }
/* 差异值允许换行完整展示，避免单元格裁切导致旧值/新值看不全 */
.vc-body :deep(.el-table__cell .cell),
.arbitrary-result :deep(.el-table__cell .cell) {
  white-space: normal;
  word-break: break-all;
  line-height: 1.5;
  text-overflow: clip;
}
</style>
