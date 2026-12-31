<template>
  <div class="management-section">
    <div class="section-header">
      <h3 class="subsection-title">数据备份</h3>
      <div class="backup-actions">
        <span class="backup-tip">备份包含全部表结构、数据与上传附件（数据库 .sql + 附件 .zip 成对生成），兼容 MySQL 5.7</span>
        <el-button v-if="isAdmin" @click="openRestoreHistory">恢复历史</el-button>
        <el-button type="primary" @click="handleCreateBackup" :loading="creating">立即备份</el-button>
      </div>
    </div>

    <div v-loading="loading" class="backup-container">
      <el-table :data="backups" style="width: 100%" empty-text="暂无备份记录">
        <el-table-column prop="name" label="备份文件" min-width="260" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="file-name">{{ row.name }}</span>
            <el-tag v-if="row.hasFiles" size="small" type="success" style="margin-left: 8px">含附件包</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="sizeText" label="大小" width="110" />
        <el-table-column label="创建时间" width="180">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column v-if="isAdmin" label="操作" width="380" align="center" fixed="right">
          <template #default="{ row }">
            <div class="op-btns">
              <el-button size="small" @click="handleDownload(row)" class="op-fill-view">下载SQL</el-button>
              <el-button v-if="row.hasFiles" size="small" @click="handleDownloadFiles(row)" class="op-fill-view">下载附件包</el-button>
              <el-button size="small" :loading="restoringName === row.name" @click="handleRestore(row)" class="op-fill-primary">恢复</el-button>
              <el-button size="small" @click="handleDelete(row)" class="op-fill-danger">删除</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 恢复确认：先选模式，再输入 RESTORE 二次确认 -->
    <el-dialog v-model="restoreConfirmVisible" title="恢复确认" width="560px" :close-on-click-modal="false">
      <div class="restore-confirm">
        <p class="rc-target">备份文件：<span class="file-name">{{ restoreTarget?.name }}</span></p>
        <div class="rc-mode-label">恢复模式</div>
        <el-radio-group v-model="restoreMode" class="rc-modes">
          <el-radio label="diff" class="rc-mode">
            <div class="rc-mode-title">差异补齐（推荐）</div>
            <div class="rc-mode-desc">只补回被删的表、行与附件，保留现有数据，通常几秒完成</div>
          </el-radio>
          <el-radio label="full" class="rc-mode">
            <div class="rc-mode-title">完全还原</div>
            <div class="rc-mode-desc">清掉备份后的所有改动，库回到备份时点，大库较慢</div>
          </el-radio>
        </el-radio-group>
        <p class="rc-hint">恢复前系统会自动生成快照；差异补齐不会删除现有数据。</p>
        <p class="rc-input-label">请输入 <b>RESTORE</b> 确认恢复：</p>
        <el-input v-model="restoreInput" placeholder="RESTORE" />
      </div>
      <template #footer>
        <el-button @click="restoreConfirmVisible = false">取消</el-button>
        <el-button type="danger" :disabled="restoreInput !== 'RESTORE'" @click="confirmRestore">确认恢复</el-button>
      </template>
    </el-dialog>

    <!-- 恢复结果：成功/失败都给明确反馈，不再"点了没反应" -->
    <el-dialog v-model="resultVisible" title="恢复结果" width="520px" :close-on-click-modal="false">
      <div v-if="restoreResult" class="restore-result">
        <div class="restore-result-icon" :class="restoreResult.success ? 'ok' : 'fail'">
          {{ restoreResult.success ? '✓' : '✕' }}
        </div>
        <div class="restore-result-body">
          <p class="restore-result-title">
            {{ restoreResult.success ? '恢复成功' : '恢复失败' }}
            <el-tag v-if="restoreResult.data && restoreResult.data.mode" size="small" :type="restoreResult.data.mode === 'diff' ? 'success' : 'warning'" style="margin-left: 8px">
              {{ restoreResult.data.mode === 'diff' ? '差异补齐' : '完全还原' }}
            </el-tag>
          </p>
          <p class="restore-result-msg">{{ restoreResult.message }}</p>
          <p v-if="restoreResult.data && restoreResult.data.mode === 'diff'" class="restore-result-meta">新建 {{ restoreResult.data.createdTables }} 张表 · 补齐 {{ restoreResult.data.patchedTables }} 张表 {{ restoreResult.data.patchedRows }} 行 · 补附件 {{ restoreResult.data.filesAdded }} 个</p>
          <p v-if="restoreResult.data && restoreResult.data.snapshot" class="restore-result-meta">恢复前快照：{{ restoreResult.data.snapshot }}</p>
          <p v-if="restoreResult.data && restoreResult.data.table" class="restore-result-meta">失败表：{{ restoreResult.data.table }}</p>
        </div>
      </div>
      <template #footer>
        <el-button type="primary" @click="resultVisible = false">知道了</el-button>
      </template>
    </el-dialog>

    <!-- 恢复历史：成功与失败均留痕 -->
    <el-dialog v-model="historyVisible" title="恢复历史" width="780px">
      <el-table :data="restoreHistory" v-loading="historyLoading" style="width: 100%" empty-text="暂无恢复记录">
        <el-table-column prop="createdAt" label="时间" width="180" />
        <el-table-column label="结果" width="90">
          <template #default="{ row }">
            <el-tag :type="row.action === 'backup_restore' ? 'success' : 'danger'" size="small">
              {{ row.action === 'backup_restore' ? '成功' : '失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="username" label="操作人" width="110" />
        <el-table-column prop="targetName" label="备份文件" min-width="200" show-overflow-tooltip />
        <el-table-column prop="detail" label="详情" min-width="280" show-overflow-tooltip />
      </el-table>
      <template #footer>
        <el-button @click="historyVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox, ElLoading } from 'element-plus'

interface BackupItem {
  name: string
  size: number
  sizeText: string
  createdAt: string | Date
}

const loading = ref(false)
const creating = ref(false)
const backups = ref<BackupItem[]>([])
const restoringName = ref('')
const restoreConfirmVisible = ref(false)
const restoreTarget = ref<BackupItem | null>(null)
const restoreMode = ref<'diff' | 'full'>('diff')
const restoreInput = ref('')
const resultVisible = ref(false)
const restoreResult = ref<any>(null)
const historyVisible = ref(false)
const historyLoading = ref(false)
const restoreHistory = ref<any[]>([])

const isAdmin = computed(() => {
  const role = localStorage.getItem('role') || ''
  const userStr = localStorage.getItem('user')
  const username = userStr ? (JSON.parse(userStr).username || '') : localStorage.getItem('username') || ''
  const adminRoles = ['系统管理员', '总经理', 'admin', '管理员']
  return adminRoles.includes(role) || adminRoles.includes(username)
})

const token = () => localStorage.getItem('token') || ''

function formatTime(t: string | Date) {
  if (!t) return ''
  const d = new Date(t)
  if (isNaN(d.getTime())) return String(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

async function fetchBackups() {
  loading.value = true
  try {
    const res = await fetch('/api/backups')
    const json = await res.json()
    if (json.success) {
      backups.value = json.data || []
    } else {
      ElMessage.error(json.message || '获取备份列表失败')
    }
  } catch {
    ElMessage.error('获取备份列表失败')
  } finally {
    loading.value = false
  }
}

async function handleCreateBackup() {
  creating.value = true
  try {
    const res = await fetch('/api/backups', { method: 'POST' })
    const json = await res.json()
    if (json.success) {
      ElMessage.success(json.message || '备份成功')
      backups.value.unshift(json.data)
    } else {
      ElMessage.error(json.message || '备份失败')
    }
  } catch {
    ElMessage.error('备份失败，请检查服务端日志')
  } finally {
    creating.value = false
  }
}

// 会话安全加固：token 仅经 Authorization 头传递，不拼进 URL（避免泄露到地址栏/浏览器历史/访问日志）
async function downloadWithAuth(url: string, fallbackName: string) {
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token()}` } })
    if (!res.ok) {
      ElMessage.error('下载失败，请检查权限或稍后重试')
      return
    }
    const blob = await res.blob()
    const cd = res.headers.get('Content-Disposition') || ''
    let fileName = fallbackName
    const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)
    if (m) { try { fileName = decodeURIComponent(m[1]) } catch { /* 保留默认名 */ } }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(a.href)
  } catch {
    ElMessage.error('下载失败，请稍后重试')
  }
}

function handleDownload(row: BackupItem) {
  downloadWithAuth(`/api/backups/${encodeURIComponent(row.name)}/download`, row.name)
}

function handleDownloadFiles(row: BackupItem) {
  if (!row.hasFiles) {
    ElMessage.info('该备份未包含附件包')
    return
  }
  downloadWithAuth(`/api/backups/${encodeURIComponent(row.name)}/files`, row.name + '-附件包')
}

function handleDelete(row: BackupItem) {
  // 高危操作二次验证：弹出密码输入框，需输入当前登录密码确认
  ElMessageBox.prompt(
    `确定要删除备份文件"${row.name}"吗？删除后不可恢复。请输入您的当前登录密码以确认：`,
    '高危操作确认',
    {
      inputType: 'password',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning'
    }
  ).then(async ({ value }) => {
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(row.name)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminPassword: value })
      })
      const json = await res.json()
      if (json.success) {
        ElMessage.success('备份文件已删除')
        backups.value = backups.value.filter(b => b.name !== row.name)
      } else {
        ElMessage.error(json.message || '删除失败')
      }
    } catch {
      ElMessage.error('删除失败')
    }
  }).catch(() => {})
}

function handleRestore(row: BackupItem) {
  restoreTarget.value = row
  restoreMode.value = 'diff'
  restoreInput.value = ''
  restoreConfirmVisible.value = true
}

async function confirmRestore() {
  const row = restoreTarget.value
  if (!row || restoreInput.value !== 'RESTORE') return
  restoreConfirmVisible.value = false
  restoringName.value = row.name
  // 全屏遮罩：恢复期间持续可见，避免"点了没反应"的错觉
  const loadingEl = ElLoading.service({
    lock: true,
    text: '正在恢复数据库，请勿关闭页面…',
    background: 'rgba(0, 0, 0, 0.65)'
  })
  try {
    const res = await fetch(`/api/backups/${encodeURIComponent(row.name)}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: 'RESTORE', mode: restoreMode.value })
    })
    const json = await res.json()
    restoreResult.value = {
      success: !!json.success,
      message: json.message || (json.success ? '恢复成功' : '恢复失败'),
      data: json.data || null
    }
    resultVisible.value = true
    if (json.success) fetchBackups()
  } catch {
    restoreResult.value = {
      success: false,
      message: '恢复失败：网络异常或服务端未响应，请检查服务端日志',
      data: null
    }
    resultVisible.value = true
  } finally {
    loadingEl.close()
    restoringName.value = ''
  }
}

async function openRestoreHistory() {
  historyVisible.value = true
  historyLoading.value = true
  try {
    const json = await (await fetch('/api/backups/restore-history')).json()
    if (json.success) {
      restoreHistory.value = json.data || []
    } else {
      ElMessage.error(json.message || '获取恢复历史失败')
    }
  } catch {
    ElMessage.error('获取恢复历史失败')
  } finally {
    historyLoading.value = false
  }
}

onMounted(() => {
  fetchBackups()
})
</script>

<style scoped>
.management-section { min-height: 320px; }
.section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; flex-wrap: wrap; gap: 8px; }
.subsection-title { font-size: 16px; font-weight: 600; color: #1a1a2e; margin: 0; }
.backup-actions { display: flex; align-items: center; gap: 12px; }
.backup-tip { font-size: 12px; color: #999; }
.backup-container { min-height: 240px; }
.op-btns { display: flex; flex-wrap: nowrap; gap: 6px; justify-content: center; white-space: nowrap; }
.op-btns .el-button + .el-button { margin-left: 0; }
.file-name { font-family: Consolas, Monaco, monospace; font-size: 13px; color: #333; }
.rc-target { margin: 0 0 14px; font-size: 13px; color: #606266; }
.rc-mode-label { font-size: 13px; font-weight: 600; color: #303133; margin-bottom: 10px; }
.rc-modes { display: flex; flex-direction: column; gap: 10px; width: 100%; }
.rc-mode { height: auto; align-items: flex-start; margin-right: 0; white-space: normal; }
.rc-mode :deep(.el-radio__input) { margin-top: 3px; }
.rc-mode-title { font-size: 13px; font-weight: 600; color: #303133; line-height: 1.4; }
.rc-mode-desc { font-size: 12px; color: #909399; line-height: 1.5; margin-top: 2px; }
.rc-hint { font-size: 12px; color: #909399; margin: 14px 0 0; line-height: 1.5; }
.rc-input-label { font-size: 13px; color: #606266; margin: 16px 0 8px; }
.restore-result { display: flex; gap: 14px; align-items: flex-start; }
.restore-result-icon { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 700; flex-shrink: 0; }
.restore-result-icon.ok { background: #e8f5e9; color: #2e7d32; }
.restore-result-icon.fail { background: #ffebee; color: #c62828; }
.restore-result-body { flex: 1; min-width: 0; }
.restore-result-title { margin: 0 0 6px; font-size: 16px; font-weight: 600; color: #303133; }
.restore-result-msg { margin: 0 0 8px; font-size: 13px; color: #606266; line-height: 1.6; overflow-wrap: anywhere; }
.restore-result-meta { margin: 2px 0; font-size: 12px; color: #909399; overflow-wrap: anywhere; }
</style>
