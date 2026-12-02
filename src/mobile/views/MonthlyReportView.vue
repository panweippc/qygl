<template>
  <div class="m-page">
    <div class="m-card" v-if="!isGM">
      <div class="m-title">上传月报</div>

      <label class="m-label">月份</label>
      <input class="m-input" type="month" v-model="month" />

      <div v-for="sec in sections" :key="sec.key">
        <label class="m-label">{{ sec.title }}</label>
        <div class="mr-cell" @click="openField(sec.key)">
          <span class="mr-summary" :class="{ empty: !form[sec.key] }">{{ fieldText(sec.key) }}</span>
          <span class="mr-edit">编辑 ›</span>
        </div>
      </div>

      <label class="m-label">附件</label>
      <div class="file-list">
        <div v-for="(f, idx) in files" :key="idx" class="file-item">
          <span class="file-name">{{ f.name }}</span>
          <span class="file-del" @click="removeFile(idx)">×</span>
        </div>
      </div>
      <label class="m-btn ghost" style="display:inline-block;position:relative;overflow:hidden">
        + 添加附件
        <input type="file" multiple style="position:absolute;inset:0;opacity:0" @change="onFileChange" />
      </label>

      <div class="err" v-if="err">{{ err }}</div>

      <div class="btn-row">
        <button class="m-btn ghost" :disabled="loading" @click="submit('draft')">暂存草稿</button>
        <button class="m-btn" :disabled="loading" @click="submit('submitted')">{{ loading ? '提交中…' : '提交月报' }}</button>
      </div>
    </div>

    <div class="m-card">
      <div class="m-row mine-row" @click="go('/monthly-report-history')">
        <span>历史月报</span>
        <span class="mine-arrow">›</span>
      </div>
    </div>

    <!-- 栏目全屏编辑弹窗 -->
    <div v-if="fieldDialogVisible" class="mr-full-mask" @click.self="requestClose">
      <div class="mr-full-panel">
        <div class="mr-full-hd">
          <span>{{ activeFieldTitle }}</span>
          <span class="mr-full-close" @click="requestClose">×</span>
        </div>
        <div class="mr-full-quick">
          <button v-for="q in quickPhrases" :key="q.text" @click="insertPhrase(q.text)">{{ q.label }}</button>
        </div>
        <textarea v-model="draftText" class="mr-full-area" :placeholder="activeFieldPlaceholder"></textarea>
        <div class="mr-full-count">{{ draftText.length }} 字</div>
        <div class="mr-full-ft">
          <button class="m-btn ghost" @click="requestClose">取消</button>
          <button class="m-btn" @click="confirmField">确定</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/services/api'
import { buildContent, buildPlan, emptySections, autoReportTitle } from '@/utils/monthlyReport'
import { useRoleGuard } from '@/composables/useRoleGuard'

const router = useRouter()
const guard = useRoleGuard()
// 总经理 / 系统管理员 / 内置管理账号：与网页端一致，只查看历史月报，不显示填报
const isGM = computed(() => guard.roleTier.value === 'gm')
const month = ref('')
const form = ref(emptySections())
const files = ref<{ name: string; url: string; type: string; size: number }[]>([])
const loading = ref(false)
const err = ref('')

const sections = [
  { key: 'summary', title: '本月工作总结' },
  { key: 'highlights', title: '工作亮点与成果' },
  { key: 'problems', title: '遇到的问题及处理' },
  { key: 'nextPlan', title: '下月工作计划' },
  { key: 'coordination', title: '需协调支持事项' }
]

const title = computed(() => autoReportTitle(month.value))

// 栏目全屏编辑：表格只显示摘要，点开才用大输入框填写
type FillKey = 'summary' | 'highlights' | 'problems' | 'nextPlan' | 'coordination'
const fieldDialogVisible = ref(false)
const activeField = ref<FillKey>('summary')
const draftText = ref('')
const quickPhrases = [
  { label: '工作条目', text: '1. 完成核心功能开发与联调；' },
  { label: '成果数据', text: '2. 重点成果：达成率 100%；' },
  { label: '问题说明', text: '3. 存在问题及处理：无；' },
  { label: '下月计划', text: '4. 下月计划：推进重点项目；' }
]
const activeFieldTitle = computed(() => sections.find(s => s.key === activeField.value)?.title || '')
const activeFieldPlaceholder = computed(() => `请输入${activeFieldTitle.value}`)

function fieldText(key: string) {
  const v = String((form.value as any)[key] || '')
  return v ? (v.length > 80 ? v.slice(0, 80) + '…' : v) : '未填写'
}
function openField(key: string) {
  activeField.value = key as FillKey
  draftText.value = String((form.value as any)[key] || '')
  fieldDialogVisible.value = true
}
// 关闭保护：有未写回的修改时二次确认，防误关丢内容
function requestClose() {
  const original = String((form.value as any)[activeField.value] || '')
  if (draftText.value.trim() !== original && !window.confirm('本次修改尚未保存，是否丢弃？')) return
  draftText.value = ''
  fieldDialogVisible.value = false
}
function confirmField() {
  (form.value as any)[activeField.value] = draftText.value.trim()
  fieldDialogVisible.value = false
}
function insertPhrase(text: string) {
  draftText.value += (draftText.value ? '\n' : '') + text
}

function go(p: string) {
  router.push(p)
}

async function onFileChange(e: Event) {
  const target = e.target as HTMLInputElement
  if (!target.files || target.files.length === 0) return
  const uploadPromises = Array.from(target.files).map(uploadFile)
  const res = await Promise.all(uploadPromises)
  files.value.push(...res.filter(f => f.url))
  target.value = ''
}

async function uploadFile(file: File): Promise<{ name: string; url: string; type: string; size: number }> {
  const formData = new FormData()
  formData.append('file', file)
  // 月报附件属 OA 业务附件，标记为非资料中心上传，避免被分类权限拦截
  formData.append('attachment', '1')
  const userId = localStorage.getItem('userId')
  if (userId) formData.append('uploaderId', userId)
  try {
    const res = await api.post('/upload?biz=monthly-report', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    if (res.data && res.data.success && res.data.data && res.data.data.length > 0) {
      const d = res.data.data[0]
      return { name: d.name, url: d.url, type: file.type || '', size: file.size || 0 }
    }
  } catch (e: any) {
    console.error('上传附件失败:', e)
  }
  return { name: file.name, url: '', type: file.type || '', size: file.size || 0 }
}

function removeFile(idx: number) {
  files.value.splice(idx, 1)
}

// 查询当前用户在该月份是否已有月报（用于提交前二次确认覆盖）
async function fetchExistingReport(monthStr: string) {
  try {
    const res = await api.get('/monthly-reports')
    const list = (res.data && res.data.data) || []
    const uid = localStorage.getItem('userId')
    // 无 userId 时直接按月份判断：接口本身只返回当前登录用户的数据
    const own = uid ? list.filter((r: any) => String(r.userId) === String(uid)) : list
    return own.find((r: any) => r.date === monthStr) || null
  } catch (e) {
    return null
  }
}

async function submit(status: 'draft' | 'submitted') {
  err.value = ''
  if (!month.value) { err.value = '请选择月份'; return }
  const content = buildContent(form.value)
  const plan = buildPlan(form.value)
  if (!content && !plan && files.value.length === 0) {
    err.value = '请至少填写一项内容或上传附件'
    return
  }
  loading.value = true
  try {
    // 该月已有月报时二次确认，避免误覆盖
    if (status === 'submitted') {
      const existing = await fetchExistingReport(month.value)
      if (existing) {
        const tip = existing.status === 'submitted'
          ? `${month.value} 已有已提交的月报，本次提交将覆盖原有月报内容，是否继续？`
          : `${month.value} 已有暂存的月报草稿，本次提交将用当前内容覆盖该草稿并转为已提交，是否继续？`
        if (!window.confirm(tip)) { loading.value = false; return }
      }
    }
    const payload = {
      title: title.value || `${month.value}工作月报`,
      content,
      plan,
      files: files.value,
      date: month.value,
      status
    }
    const res = await api.post('/monthly-reports', payload)
    if (res.data && res.data.success) {
      alert(status === 'draft' ? '草稿已保存' : '月报提交成功')
      if (status === 'submitted') {
        form.value = emptySections()
        files.value = []
        month.value = ''
      }
    } else {
      err.value = (res.data && res.data.message) || '提交失败'
    }
  } catch (e: any) {
    err.value = e?.response?.data?.message || '网络错误'
  } finally {
    loading.value = false
  }
}

// 简单回填当月草稿：URL 带 ?month=2026-09 时预填
const urlParams = new URLSearchParams(window.location.search)
const draftMonth = urlParams.get('month')
if (draftMonth) month.value = draftMonth

// 总经理及以上角色进入即跳转历史月报（只读，不填报）
onMounted(async () => {
  await guard.refresh()
  if (guard.roleTier.value === 'gm') {
    router.replace('/monthly-report-history')
  }
})
</script>

<style scoped>
.m-page { padding-bottom: 20px; }
.m-label {
  display: block;
  font-size: 13px;
  color: #646566;
  margin: 14px 0 6px;
}
.m-label:first-of-type { margin-top: 0; }
textarea.m-input {
  padding: 8px;
  resize: vertical;
}
.file-list { margin-bottom: 8px; }
.file-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
  border-top: 1px solid #f0f1f2;
  font-size: 13px;
}
.file-name { color: #185fa5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-del { color: #ee0a24; font-size: 18px; padding: 0 6px; }
.err { color: #ee0a24; font-size: 12px; margin: 10px 0; }
.btn-row {
  display: flex;
  gap: 10px;
  margin-top: 16px;
}
.btn-row .m-btn { flex: 1; }
.mine-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 0;
  border-top: 1px solid #f0f1f2;
  font-size: 15px;
}
.mine-arrow { color: #969799; }

/* 栏目摘要单元格 */
.mr-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #fff;
  border: 1px solid #ebedf0;
  border-radius: 6px;
  padding: 10px 12px;
  min-height: 44px;
}
.mr-summary {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: #323233;
  white-space: pre-wrap;
  word-break: break-all;
}
.mr-summary.empty { color: #c8c9cc; }
.mr-edit { flex: none; color: #1989fa; font-size: 13px; }

/* 全屏编辑弹窗 */
.mr-full-mask {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: #fff;
  display: flex;
}
.mr-full-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  padding: 12px 14px calc(12px + env(safe-area-inset-bottom));
}
.mr-full-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 16px;
  font-weight: 600;
  padding: 6px 0 12px;
  border-bottom: 1px solid #ebedf0;
}
.mr-full-close { font-size: 26px; color: #969799; line-height: 1; padding: 0 4px; }
.mr-full-quick { display: flex; gap: 8px; flex-wrap: wrap; padding: 12px 0; }
.mr-full-quick button {
  border: 1px solid #ebedf0;
  background: #f7f8fa;
  color: #646566;
  border-radius: 14px;
  padding: 4px 10px;
  font-size: 12px;
}
.mr-full-area {
  flex: 1;
  width: 100%;
  resize: none;
  border: 1px solid #ebedf0;
  border-radius: 6px;
  padding: 12px;
  font-size: 15px;
  line-height: 1.8;
  outline: none;
}
.mr-full-area:focus { border-color: #1989fa; }
.mr-full-count { text-align: right; font-size: 12px; color: #969799; padding: 6px 0; }
.mr-full-ft { display: flex; gap: 10px; }
.mr-full-ft .m-btn { flex: 1; }
</style>
