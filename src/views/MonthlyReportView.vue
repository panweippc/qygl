<template>
  <div class="monthly-report-container">
    <!-- 顶部导航 -->
    <header class="header">
      <div class="logo">
        <span class="logo-text">宏友智慧办公平台</span>
        <div class="logo-glow"></div>
      </div>
      <nav class="nav">
        <router-link to="/monthly-report" class="nav-item active"><span class="nav-icon">📅</span>月报</router-link>
        <button class="nav-item logout-btn" @click="handleBack"><span class="nav-icon">↩</span>返回</button>
      </nav>
    </header>

    <!-- 主内容区 -->
    <main class="main-content">
      <div class="content-wrapper">
        <!-- 上传表格 - 仅非管理员和非总经理可�?-->
        <div v-if="!isAdmin && !isGeneralManager" class="upload-section">
          <h2 class="section-title">
            <span class="title-icon">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM19 19H5V5H19V19ZM16 11H13V8H11V11H8V13H11V16H13V13H16V11Z"/>
              </svg>
            </span>
            月报
          </h2>
          
          <!-- 报告类型 + 周期选择 -->
          <div class="month-selector selector-row">
            <el-select v-model="selectedType" placeholder="报告类型" class="type-select">
              <el-option
                v-for="t in REPORT_TYPES"
                :key="t.value"
                :label="t.label"
                :value="t.value"
              />
            </el-select>
            <el-select v-model="selectedPeriod" :placeholder="selectedType === 'monthly' ? '选择月份' : '选择年份'" class="month-select">
              <el-option
                v-for="p in periodOptions"
                :key="p.value"
                :label="p.label"
                :value="p.value"
              />
            </el-select>
          </div>

          <!-- 填报提醒：当月无提交时提示填报；有暂存草稿时提示已暂存；已提交则不显示 -->
          <div v-if="reminderInfo.show && !isAdmin && !isGeneralManager" class="reminder-banner" :class="{ 'reminder-draft': reminderInfo.text.includes('暂存') }">
            <span class="reminder-icon">⏰</span>
            <span>{{ reminderInfo.text }}</span>
          </div>
          
          <div class="upload-table">
            <div class="table-wrapper">
              <table class="monthly-report-table">
                <thead>
                  <tr>
                    <th>{{ typeLabel }}信息</th>
                    <th>{{ currentUser.name }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td class="table-label">{{ typeLabel }}标题</td>
                    <td class="auto-title">{{ autoTitle || '请先选择周期' }}</td>
                  </tr>
                  <tr v-for="field in fillFields" :key="field.key">
                    <td class="table-label">{{ field.label }}</td>
                    <td>
                      <div class="field-cell">
                        <div class="field-summary" :class="{ empty: !currentReport[field.key] }" :title="field.label" @click="openField(field.key)">
                          {{ fieldText(field.key) }}
                        </div>
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td class="table-label">上传附件</td>
                    <td>
                      <el-upload
                        ref="uploadRef"
                        class="upload-demo"
                        action="#"
                        :on-change="handleFileChange"
                        :auto-upload="false"
                        :file-list="currentReport.files"
                        list-type="picture-card"
                      >
                        <el-icon><Plus /></el-icon>
                        <template #file="{ file }">
                          <div class="file-item">
                            <div class="file-actions-bar">
                              <el-icon class="file-delete" @click="handleFileRemove(file)">
                                <Delete />
                              </el-icon>
                            </div>
                            <div class="file-preview-wrap">
                              <img v-if="file.type && file.type.startsWith('image/')" :src="file.url" alt="" class="file-preview" />
                              <div v-else class="file-icon-placeholder">
                                <el-icon class="file-type-icon"><Document /></el-icon>
                                <span class="file-type-name">{{ file.name }}</span>
                              </div>
                            </div>
                          </div>
                        </template>
                      </el-upload>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="table-actions">
              <el-button @click="saveDraft" :loading="loading" :disabled="loading" class="draft-btn">
                暂存
              </el-button>
              <el-button type="primary" @click="submitReports" :loading="loading" :disabled="loading" class="submit-btn">
                提交{{ typeLabel }}
              </el-button>
            </div>
          </div>
        </div>

        <!-- 历史月报 -->
        <div class="history-section" @click="navigateToHistory">
          <div class="history-card">
            <div class="history-icon">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM19 19H5V5H19V19ZM8 16H16V14H8V16ZM8 12H16V10H8V12ZM8 8H16V6H8V8Z"/>
              </svg>
            </div>
            <h2 class="history-title">历史月报</h2>
            
            <div class="history-arrow">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M8.59 16.59L13.17 12L8.59 7.41L10 6L16 12L10 18L8.59 16.59Z"/>
              </svg>
            </div>
          </div>
        </div>
      </div>
    </main>

    <!-- 页脚 -->
    <footer class="footer">
      <div class="footer-content">
        <p>© 2026 企业管理系统 | 科技赋能未来</p>
      </div>
    </footer>

    <!-- 月报栏目编辑弹窗：尺寸与项目描述弹窗一致 -->
    <el-dialog
      v-model="fieldDialogVisible"
      :title="activeFieldTitle"
      width="720px"
      class="mr-field-dialog"
      :close-on-click-modal="false"
      :before-close="beforeClose"
      destroy-on-close
    >
      <div class="mr-field-body">
        <div class="mr-field-quick">
          <span>快捷插入：</span>
          <el-button v-for="q in quickPhrases" :key="q.text" size="small" plain @click="insertPhrase(q.text)">{{ q.label }}</el-button>
        </div>
        <el-input
          v-model="draftText"
          type="textarea"
          class="mr-field-input"
          :rows="14"
          :placeholder="activeFieldPlaceholder"
          resize="none"
        />
        <div class="mr-field-counter">{{ draftText.length }} 字</div>
      </div>
      <template #footer>
        <el-button @click="requestClose">取消</el-button>
        <el-button type="primary" @click="confirmField">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Plus, Delete, Document, Picture } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getMonthlyReports, addMonthlyReport, updateMonthlyReport, getEmployees } from '../services/api'
import {
  buildContent, buildPlan, emptySections, sectionsFromReport,
  REPORT_TYPES, normalizeReportType, sectionDefs, reportTitle, availableYears, annualAssessmentYear,
  type ReportType, type SectionDef
} from '../utils/monthlyReport'

const router = useRouter()

const uploadRef = ref<any>(null)

const handleBack = () => {
  // 返回上一�?
  router.back()
}

interface Report {
  id: number
  title: string
  content: string
  plan: string
  date: string
  files: any[]
  employeeName?: string
}

interface Employee {
  id: number
  name: string
  department: string
  position: string
  email: string
  phone: string
  entryDate: string
  createdAt: string
}

interface EmployeeReport {
  summary: string
  highlights: string
  problems: string
  nextPlan: string
  coordination: string
  files: any[]
}

const employees = ref<Employee[]>([])
const reports = ref<Report[]>([])
const loading = ref(false)

// 报告类型 + 周期选择：默认工作月报+当前月份；年中/年终按年份
const currentMonth = `${new Date().getFullYear()}年${new Date().getMonth() + 1}月`
const currentYear = `${new Date().getFullYear()}年`
// 年终总结默认选中「考核年度」：1~2 月（春节前收尾期）指向上一年，3~12 月指向当年
const annualDefaultYear = `${annualAssessmentYear()}年`
const selectedType = ref<ReportType>('monthly')
const selectedPeriod = ref<string>(currentMonth)
// 兼容旧代码里对 selectedMonth 的引用（去重/草稿恢复等），统一指向当前周期
const selectedMonth = computed({
  get: () => selectedPeriod.value,
  set: (v: string) => { selectedPeriod.value = v }
})

// 当前用户信息
const currentUser = ref<{
  id: number
  name: string
}>({
  id: 0,
  name: '当前用户'
})

// 当前用户角色
const currentUserRole = ref<string>(localStorage.getItem('role') || 'employee')

// 监听localStorage变化，实时更新角色信�?
window.addEventListener('storage', (event) => {
  if (event.key === 'role') {
    currentUserRole.value = event.newValue || 'employee'
  }
})

// 当前报告
const currentReport = ref<EmployeeReport>({
  ...emptySections(),
  files: []
})

// 月报栏目全屏编辑：表格只显示摘要，点编辑才展开大输入框
type FillKey = 'summary' | 'highlights' | 'problems' | 'nextPlan' | 'coordination'
// 5 栏随报告类型切换文案（键名固定，存储层兼容历史数据）
const fillFields = computed<SectionDef[]>(() => sectionDefs(selectedType.value))
const typeLabel = computed(() => REPORT_TYPES.find(t => t.value === selectedType.value)?.label || '工作月报')
const fieldDialogVisible = ref(false)
const activeField = ref<FillKey>('summary')
const draftText = ref('')
const quickPhrases = [
  { label: '工作条目', text: '1. 完成核心功能开发与联调；' },
  { label: '成果数据', text: '2. 重点成果：达成率 100%；' },
  { label: '问题说明', text: '3. 存在问题及处理：无；' },
  { label: '下月计划', text: '4. 下月计划：推进重点项目；' }
]
const activeFieldTitle = computed(() => fillFields.value.find(f => f.key === activeField.value)?.title || '')
const activeFieldPlaceholder = computed(() => fillFields.value.find(f => f.key === activeField.value)?.placeholder || '')

const fieldText = (key: FillKey) => {
  const v = String(currentReport.value[key] || '')
  return v ? (v.length > 80 ? v.slice(0, 80) + '…' : v) : '未填写'
}
const openField = (key: FillKey) => {
  activeField.value = key
  draftText.value = String(currentReport.value[key] || '')
  fieldDialogVisible.value = true
}
// 关闭保护：有未写回的修改时二次确认，防误关丢内容
const beforeClose = (done: () => void) => {
  const original = String(currentReport.value[activeField.value] || '')
  if (draftText.value.trim() !== original) {
    ElMessageBox.confirm('本次修改尚未保存，是否丢弃？', '提示', {
      confirmButtonText: '丢弃',
      cancelButtonText: '继续编辑',
      type: 'warning'
    }).then(() => { draftText.value = ''; done() }).catch(() => {})
  } else {
    done()
  }
}
const requestClose = () => beforeClose(() => { fieldDialogVisible.value = false })
const confirmField = () => {
  currentReport.value[activeField.value] = draftText.value.trim()
  fieldDialogVisible.value = false
}
const insertPhrase = (text: string) => {
  draftText.value += (draftText.value ? '\n' : '') + text
}

// 计算属性：自动生成的月报标题
const autoTitle = computed(() => reportTitle(selectedType.value, selectedPeriod.value))

// 周期选项：工作月报=当年12个月；年中/年终=前后若干年份
const periodOptions = computed(() => {
  if (selectedType.value !== 'monthly') {
    return availableYears().map(y => ({ label: y, value: y }))
  }
  const months = []
  const year = new Date().getFullYear()
  
  // 生成�?月到12月的选项
  for (let month = 1; month <= 12; month++) {
    const monthLabel = `${year}年${month}月`
    months.push({
      label: monthLabel,
      value: monthLabel
    })
  }
  
  return months
})

// 填报提醒：按「当前类型+周期」判断，无提交时提示；已有暂存草稿时提示；已提交则不显示
const reminderInfo = computed(() => {
  const period = selectedPeriod.value
  const type = selectedType.value
  if (!period) return { show: false, text: '' }
  const periodReports = reports.value.filter(
    (r: any) => r.date === period && normalizeReportType(r.reportType) === type
  )
  const hasSubmitted = periodReports.some((r: any) => r.status === 'submitted')
  if (hasSubmitted) return { show: false, text: '' }
  const hasDraft = periodReports.some((r: any) => r.status === 'draft')
  const label = typeLabel.value
  return {
    show: true,
    text: hasDraft ? '当前已有暂存文件' : `您 ${period} ${label}尚未提交，请按时填报`
  }
})

// 计算属性：是否为管理员
  const isAdmin = computed(() => {
    return currentUserRole.value === 'admin' || currentUserRole.value === '管理员'
  })

// 计算属性：是否为总经理
const isGeneralManager = computed(() => {
  return currentUserRole.value === 'general_manager' || currentUserRole.value === '总经理'
})

// 从API加载员工列表
const loadEmployees = async () => {
  loading.value = true
  try {
    const response = await getEmployees();
    if (response.success) {
      employees.value = response.data;
      
      // 找到当前登录用户对应的员工信�?
      const currentUsername = localStorage.getItem('username')
      if (currentUsername) {
        const userEmployee = employees.value.find(emp => emp.name === currentUsername)
        if (userEmployee) {
          currentUser.value = {
            id: userEmployee.id,
            name: userEmployee.name
          }
        }
      }
      
      // 获取用户角色
      const role = localStorage.getItem('role')
      if (role) {
        currentUserRole.value = role
      }
    } else {
      ElMessage.error('加载员工列表失败')
    }
  } catch (error) {
    console.error('加载员工列表失败:', error)
    ElMessage.error('加载员工列表失败')
  } finally {
    loading.value = false
  }
}

// 计算日期是当年的第几�?
const getWeekNumber = (date: Date): number => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
}

// 从API加载周报
const loadReports = async () => {
  loading.value = true
  try {
    // 调用API获取周报数据
    const response = await getMonthlyReports();
    if (response.success) {
      reports.value = (response.data as any[]).map(report => {
        // 优先使用 report.date（用户选择的月份），如果不存在则使�?createdAt 计算
        let date = report.date
        if (!date) {
          const reportDate = new Date(report.createdAt)
          const year = reportDate.getFullYear()
          const month = reportDate.getMonth() + 1
          date = `${year}年${month}月`
        }
        return {
          ...report,
          date: date,
          files: report.files || [],
          plan: report.plan || '' // 使用API返回的plan字段
        }
      }).reverse();
    } else {
      ElMessage.error('加载周报失败')
    }
  } catch (error) {
    console.error('加载周报失败:', error)
    ElMessage.error('加载周报失败')
  } finally {
    loading.value = false
  }
}

// 组件挂载时加载数据
onMounted(async () => {
  await loadEmployees()
  // 总经理/管理员：月报界面仅用于查看历史月报（按月份+人员查询），直接转入历史视图
  if (isAdmin.value || isGeneralManager.value) {
    router.replace('/monthly-report-history')
    return
  }
  await loadReports()
  recoverDraft()
})

const handleFileChange = (file: any) => {
  currentReport.value.files.push(file)
}

const handleFileRemove = (file: any) => {
  try {
    uploadRef.value?.handleRemove(file)
  } catch {
    const index = currentReport.value.files.findIndex(item => item.uid === file.uid)
    if (index !== -1) {
      currentReport.value.files.splice(index, 1)
    } else {
      const nameIndex = currentReport.value.files.findIndex(item => item.name === file.name)
      if (nameIndex !== -1) {
        currentReport.value.files.splice(nameIndex, 1)
      }
    }
  }
}

// 获取当前登录用户ID
const getCurrentUserId = (): number => {
  // 直接�?localStorage 获取 userId，因�?weeklyReports 表的 userId 字段引用的是 users 表的 id 字段
  const userIdStr = localStorage.getItem('userId')
  return userIdStr ? parseInt(userIdStr) : 0
}

const uploadFile = async (file: any): Promise<{name: string, url: string, type: string, size: number}> => {
  if (file.raw) {
    const formData = new FormData()
    formData.append('file', file.raw, file.name)
    // 月报附件属 OA 业务附件，标记为非资料中心上传，避免被分类权限拦截
    formData.append('attachment', '1')
    const userId = getCurrentUserId()
    if (userId) formData.append('uploaderId', String(userId))
    const response = await fetch('/api/upload?biz=monthly-report', { method: 'POST', body: formData })
    const data = await response.json()
    if (data.success && data.data.length > 0) {
      return {
        name: data.data[0].name,
        url: data.data[0].url,
        type: file.type || '',
        size: file.size || 0
      }
    }
  }
  return { name: file.name || '', url: file.url || '', type: file.type || '', size: file.size || 0 }
}

const submitReports = async () => {
  loading.value = true
  try {
    const currentUserId = getCurrentUserId()
    const content = buildContent(currentReport.value)
    const plan = buildPlan(currentReport.value)
    const hasContent = !!(content || plan || currentReport.value.files.length > 0)

    if (!selectedPeriod.value) {
      ElMessage.warning(selectedType.value === 'monthly' ? '请先选择月份' : '请先选择年份')
      return
    }

    if (hasContent) {
      try {
        // 先上传所有文件到服务器，获取永久 URL
        const uploadPromises = currentReport.value.files.map(file => uploadFile(file))
        const processedFiles = await Promise.all(uploadPromises)
        
        console.log('提交月报数据:', {
          title: autoTitle.value,
          content,
          plan,
          files: processedFiles,
          userId: currentUserId,
          date: selectedPeriod.value,
          reportType: selectedType.value
        });

        const payload = {
          title: autoTitle.value,
          content,
          plan,
          files: processedFiles,
          userId: currentUserId,
          date: selectedPeriod.value,
          status: 'submitted',
          reportType: selectedType.value
        };
        // 同类型同周期去重：优先转正已有草稿，其次更新已提交记录；都不存在才新增。
        // 与后端 POST 幂等护栏双保险，避免重复提交产生内容相同的两条记录
        const ownMonthReports = reports.value.filter(
          (r: any) => r.date === selectedPeriod.value
            && normalizeReportType(r.reportType) === selectedType.value
            && String(r.userId) === String(currentUserId)
        )
        const target = ownMonthReports.find((r: any) => r.status === 'submitted')
          || ownMonthReports.find((r: any) => r.status === 'draft')
        // 该月已有月报时二次确认，避免误覆盖
        if (target) {
          const isSubmitted = target.status === 'submitted'
          try {
            await ElMessageBox.confirm(
              isSubmitted
                ? `${selectedPeriod.value} 已有已提交的${typeLabel.value}，本次提交将覆盖原有内容，是否继续？`
                : `${selectedPeriod.value} 已有暂存的${typeLabel.value}草稿，本次提交将用当前内容覆盖该草稿并转为已提交，是否继续？`,
              `确认覆盖${typeLabel.value}`,
              { confirmButtonText: '覆盖提交', cancelButtonText: '取消', type: 'warning' }
            )
          } catch {
            return
          }
        }
        const response = target
          ? await updateMonthlyReport({ ...payload, id: target.id })
          : await addMonthlyReport(payload);
        
        console.log('上传响应:', response);
        
        if (response.success) {
          await loadReports()
          currentReport.value = { ...emptySections(), files: [] };
          selectedMonth.value = ''
          ElMessage.success('月报提交成功')
        } else {
          ElMessage.error('提交月报失败')
        }
      } catch (error) {
        console.error('提交月报失败:', error)
        ElMessage.error('提交月报失败')
      }
    } else {
      ElMessage.warning('请至少填写一个段落或上传附件')
    }
  } catch (error) {
    console.error('提交月报失败:', error)
    ElMessage.error('提交月报失败')
  } finally {
    loading.value = false
  }
}

const navigateToHistory = () => {
  router.push('/monthly-report-history')
}

// 暂存草稿：按类型+周期+用户维度保存，已存在草稿则更新
const saveDraft = async () => {
  const month = selectedPeriod.value
  if (!month) {
    ElMessage.warning(selectedType.value === 'monthly' ? '请先选择月份' : '请先选择年份')
    return
  }
  loading.value = true
  try {
    const currentUserId = getCurrentUserId()
    // 上传附件获取永久 URL（草稿同样保留附件）
    const uploadPromises = currentReport.value.files.map((file: any) => uploadFile(file))
    const processedFiles = await Promise.all(uploadPromises)
    const content = buildContent(currentReport.value)
    const plan = buildPlan(currentReport.value)
    const payload = {
      title: autoTitle.value || `${month}${typeLabel.value}(草稿)`,
      content,
      plan,
      files: processedFiles,
      userId: currentUserId,
      date: month,
      status: 'draft',
      reportType: selectedType.value
    }
    const existingDraft = reports.value.find(
      (r: any) => r.date === month && normalizeReportType(r.reportType) === selectedType.value
        && r.status === 'draft' && String(r.userId) === String(currentUserId)
    )
    // 已提交的周期不允许另存草稿（与后端护栏一致），防止草稿覆盖已提交记录
    const existingSubmitted = reports.value.find(
      (r: any) => r.date === month && normalizeReportType(r.reportType) === selectedType.value
        && r.status === 'submitted' && String(r.userId) === String(currentUserId)
    )
    if (!existingDraft && existingSubmitted) {
      ElMessage.warning(`本期${typeLabel.value}已提交，不能另存草稿`)
      return
    }
    const response = existingDraft
      ? await updateMonthlyReport({ ...payload, id: existingDraft.id })
      : await addMonthlyReport(payload)
    if (response.success) {
      await loadReports()
      ElMessage.success('草稿已保存')
    } else {
      ElMessage.error('保存草稿失败')
    }
  } catch (error) {
    console.error('保存草稿失败:', error)
    ElMessage.error('保存草稿失败')
  } finally {
    loading.value = false
  }
}

// 草稿恢复：进入页面或切换类型/周期时，若存在对应草稿则回填表单并提示
const recoverDraft = () => {
  const month = selectedPeriod.value
  if (!month) return
  const currentUserId = getCurrentUserId()
  const draft = reports.value.find(
    (r: any) => r.date === month && normalizeReportType(r.reportType) === selectedType.value
      && r.status === 'draft' && String(r.userId) === String(currentUserId)
  )
  if (draft) {
    currentReport.value = {
      ...sectionsFromReport(draft.content || '', draft.plan || ''),
      files: Array.isArray(draft.files) ? draft.files : []
    }
    ElMessage.info(`已恢复 ${month} ${typeLabel.value}草稿`)
  } else {
    // 该月无草稿时必须清空表单，否则切换月份会把上一个月填写的内容带到本月（串月）
    currentReport.value = { ...emptySections(), files: [] }
  }
}

// 切换报告类型：设置合适周期的默认值
// 工作月报→当前月；年中总结→当前年；年终总结→考核年度（1~2 月上一年、3~12 月当年）
// 周期变化会触发下方 watch 恢复对应草稿，此处不重复调用
watch(selectedType, (t) => {
  selectedPeriod.value = t === 'monthly' ? currentMonth : (t === 'annual' ? annualDefaultYear : currentYear)
})
// 切换周期时尝试恢复对应草稿
watch(selectedPeriod, () => {
  recoverDraft()
})
</script>

<style scoped>
.monthly-report-container {
  width: 100%;
  height: 100vh;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  background: #E4EDF2;
}

/* 顶部导航 */
.header {
  background: rgba(255, 255, 255, 0.8);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid rgba(30, 90, 168, 0.3);
  padding: 0 2rem;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: relative;
  z-index: 100;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
}

.logo {
  position: relative;
  display: flex;
  align-items: center;
}

.logo-text {
  font-size: 1.5rem;
  font-weight: bold;
  color: #333;
  text-shadow: 0 0 10px rgba(30, 90, 168, 0.3);
}

.logo-glow {
  position: absolute;
  top: -50%;
  left: -20%;
  width: 140%;
  height: 200%;
  background: linear-gradient(45deg, transparent, rgba(30, 90, 168, 0.3), transparent);
  filter: blur(20px);
  animation: glow 3s ease-in-out infinite;
}

@keyframes glow {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 0.6; }
}

.nav {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
  max-width: 720px;
}

.nav-item { white-space:nowrap; flex-shrink:0;
  color: rgba(51, 51, 51, 0.8);
  text-decoration: none;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
  border: none;
  background: none;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
}

.nav-item::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(30, 90, 168, 0.2), transparent);
  transition: left 0.3s ease;
}

.nav-item:hover::before,
.nav-item.active::before {
  left: 100%;
}

.nav-item:hover,
.nav-item.active {
  color: #333;
  background: rgba(30, 90, 168, 0.2);
  box-shadow: 0 0 15px rgba(30, 90, 168, 0.3);
}

.logout-btn { white-space:nowrap; flex-shrink:0;
  background: rgba(244, 67, 54, 0.1);
  color: #d32f2f;
  border: 1px solid rgba(244, 67, 54, 0.3);
  border-radius: 6px;
  padding: 0.5rem 1rem;
  cursor: pointer;
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
  font-size: 14px;
  font-weight: 500;
}

.logout-btn::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(244, 67, 54, 0.2), transparent);
  transition: left 0.3s ease;
}

.logout-btn:hover::before {
  left: 100%;
}

.logout-btn:hover {
  background: rgba(244, 67, 54, 0.2);
  box-shadow: 0 0 15px rgba(244, 67, 54, 0.2);
}

/* 主内容区 */
.main-content {
  flex: 1;
  overflow-y: auto;
  padding: 2rem;
}

.content-wrapper {
  max-width: 1200px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 1fr;
  gap: 2rem;
}

/* 上传表单 */
.upload-section {
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid rgba(30, 90, 168, 0.3);
  border-radius: 12px;
  padding: 2rem;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  backdrop-filter: blur(5px);
}

.section-title {
  font-size: 1.5rem;
  font-weight: 600;
  color: #333;
  margin-bottom: 1.5rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  text-shadow: 0 0 10px rgba(30, 90, 168, 0.3);
}

.title-icon {
  width: 32px;
  height: 32px;
  background: linear-gradient(45deg, #1E5AA8, #87CEEB);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  box-shadow: 0 4px 15px rgba(30, 90, 168, 0.3);
}

.title-icon svg {
  width: 18px;
  height: 18px;
}

.upload-table {
  background: rgba(255, 255, 255, 0.8);
  border-radius: 8px;
  padding: 1.5rem;
  border: 1px solid rgba(30, 90, 168, 0.3);
  backdrop-filter: blur(5px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.table-wrapper {
  overflow-x: auto;
  margin-bottom: 1.5rem;
}

.monthly-report-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.monthly-report-table th,
.monthly-report-table td {
  padding: 1rem;
  text-align: left;
  border: 1px solid rgba(30, 90, 168, 0.3);
}

.monthly-report-table th {
  background: rgba(30, 90, 168, 0.1);
  color: #1E5AA8;
  font-weight: 600;
  white-space: nowrap;
}

.monthly-report-table .table-label {
  background: rgba(255, 255, 255, 0.6);
  font-weight: 600;
  color: #333;
  white-space: nowrap;
  width: 150px;
}

.month-selector {
  margin-bottom: 1.5rem;
}

.selector-row {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}

.type-select {
  width: 150px;
}

.month-select {
  width: 200px;
}

.reminder-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
  padding: 0.75rem 1rem;
  background: rgba(255, 193, 7, 0.15);
  border: 1px solid rgba(255, 193, 7, 0.5);
  border-radius: 8px;
  color: #b26a00;
  font-size: 0.95rem;
  font-weight: 500;
}

.reminder-icon {
  font-size: 1.1rem;
}

.reminder-banner.reminder-draft {
  background: rgba(30, 90, 168, 0.15);
  border-color: rgba(30, 90, 168, 0.5);
  color: #3a6ea5;
}

.auto-title {
  color: #1E5AA8;
  font-weight: 600;
  font-size: 15px;
}

.table-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 1rem;
}

.el-input__wrapper,
.el-textarea__wrapper {
  background: rgba(255, 255, 255, 0.8) !important;
  border: 1px solid rgba(30, 90, 168, 0.3) !important;
  border-radius: 8px !important;
  width: 100% !important;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.05) !important;
}

.el-input__inner,
.el-textarea__inner {
  color: #333 !important;
  font-size: 14px;
}

.el-input__placeholder,
.el-textarea__placeholder {
  color: rgba(51, 51, 51, 0.4) !important;
}

.upload-demo {
  margin-top: 0.5rem;
  width: 100%;
}

.file-item {
  position: relative;
  width: 100%;
  height: 180px;
  border-radius: 8px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid rgba(30, 90, 168, 0.3);
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.1);
}

.file-actions-bar {
  position: absolute;
  top: 4px;
  right: 4px;
  z-index: 10;
  display: flex;
  gap: 4px;
}

.file-delete {
  color: #d32f2f;
  cursor: pointer;
  font-size: 18px;
  padding: 6px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.9);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
  transition: all 0.2s;
}

.file-delete:hover {
  background: #d32f2f;
  color: #fff;
}

.file-preview-wrap {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.file-preview {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.file-icon-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px;
  text-align: center;
}

.file-type-icon {
  font-size: 48px;
  color: #1E5AA8;
}

.file-type-name {
  font-size: 12px;
  color: #666;
  word-break: break-all;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  max-width: 100%;
}

.draft-btn {
  border-radius: 8px !important;
  padding: 0.75rem 2rem !important;
  font-weight: 600 !important;
  border: 1px solid rgba(30, 90, 168, 0.6) !important;
  color: #1E5AA8 !important;
  background: rgba(255, 255, 255, 0.9) !important;
  transition: all 0.3s ease !important;
}

.draft-btn:hover {
  background: rgba(30, 90, 168, 0.1) !important;
  box-shadow: 0 4px 15px rgba(30, 90, 168, 0.2) !important;
}

.submit-btn {
  background: linear-gradient(45deg, #1E5AA8, #87CEEB) !important;
  border: none !important;
  border-radius: 8px !important;
  padding: 0.75rem 2rem !important;
  font-weight: 600 !important;
  box-shadow: 0 4px 15px rgba(30, 90, 168, 0.4) !important;
  transition: all 0.3s ease !important;
  color: #fff !important;
}

.submit-btn:hover {
  transform: translateY(-2px) !important;
  box-shadow: 0 6px 20px rgba(30, 90, 168, 0.6) !important;
}

/* 历史周报 */
.history-section {
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid rgba(30, 90, 168, 0.3);
  border-radius: 12px;
  padding: 2rem;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  cursor: pointer;
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
  backdrop-filter: blur(5px);
}

.history-section:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 25px rgba(30, 90, 168, 0.2);
  border-color: rgba(30, 90, 168, 0.5);
}

.history-section::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, transparent, rgba(30, 90, 168, 0.1), transparent);
  transform: translateX(-100%);
  transition: transform 0.6s ease;
}

.history-section:hover::before {
  transform: translateX(100%);
}

.history-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  position: relative;
  z-index: 1;
}

.history-icon {
  width: 64px;
  height: 64px;
  background: linear-gradient(45deg, #1E5AA8, #87CEEB);
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  box-shadow: 0 8px 25px rgba(30, 90, 168, 0.3);
  margin-bottom: 1.5rem;
  transition: all 0.3s ease;
}

.history-section:hover .history-icon {
  transform: scale(1.1);
  box-shadow: 0 12px 35px rgba(30, 90, 168, 0.4);
}

.history-icon svg {
  width: 32px;
  height: 32px;
}

.history-title {
  font-size: 1.5rem;
  font-weight: 600;
  color: #333;
  margin: 0 0 0.5rem 0;
  text-shadow: 0 0 10px rgba(30, 90, 168, 0.3);
}

.history-desc {
  color: rgba(51, 51, 51, 0.7);
  font-size: 1rem;
  margin: 0 0 1.5rem 0;
  max-width: 400px;
}

.history-arrow {
  width: 40px;
  height: 40px;
  background: rgba(30, 90, 168, 0.2);
  border: 1px solid rgba(30, 90, 168, 0.4);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #1E5AA8;
  transition: all 0.3s ease;
}

.history-section:hover .history-arrow {
  background: rgba(30, 90, 168, 0.3);
  transform: translateX(5px);
  box-shadow: 0 4px 15px rgba(30, 90, 168, 0.3);
}

.history-arrow svg {
  width: 20px;
  height: 20px;
}

/* 页脚 */
.footer {
  background: rgba(255, 255, 255, 0.8);
  backdrop-filter: blur(10px);
  border-top: 1px solid rgba(30, 90, 168, 0.3);
  padding: 1rem 2rem;
  text-align: center;
  color: rgba(51, 51, 51, 0.6);
  box-shadow: 0 -2px 10px rgba(0, 0, 0, 0.1);
}

.footer-content {
  display: flex;
  justify-content: center;
  align-items: center;
}

/* 滚动条样�?*/
.main-content::-webkit-scrollbar {
  width: 8px;
}

.main-content::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.6);
  border-radius: 4px;
}

.main-content::-webkit-scrollbar-thumb {
  background: rgba(30, 90, 168, 0.5);
  border-radius: 4px;
}

.main-content::-webkit-scrollbar-thumb:hover {
  background: rgba(30, 90, 168, 0.7);
}

/* 全站顶栏统一：图标+文字横排 */
.nav-icon { display:inline-flex; align-items:center; margin-right:5px; font-size:15px; line-height:1; }
.nav-label { margin-left:2px; }

/* 月报栏目摘要：只读摘要即输入框，点击直接展开大弹窗 */
.field-cell {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.field-summary {
  flex: 1;
  min-width: 0;
  max-height: 6rem;
  overflow-y: auto;
  padding: 6px 10px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: #fff;
  white-space: pre-wrap;
  word-break: break-all;
  color: #333;
  font-size: 14px;
  line-height: 1.6;
  cursor: text;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.field-summary:hover { border-color: #1E5AA8; box-shadow: 0 0 0 2px rgba(30, 90, 168, 0.12); }
.field-summary.empty { color: #a8abb2; }
</style>

<style>
/* 编辑弹窗：与项目描述弹窗尺寸一致，固定像素高度保证至少 10 行，el-dialog 挂到 body 下需全局样式 */
.mr-field-dialog .el-dialog__body { padding: 20px 24px 8px; }
.mr-field-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
}
.mr-field-quick {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.mr-field-quick > span { font-size: 12px; color: #909399; }
.mr-field-input .el-textarea__inner {
  height: 380px !important;
  min-height: 380px !important;
  padding: 14px 16px;
  font-size: 15px;
  line-height: 1.8;
}
.mr-field-counter { text-align: right; font-size: 12px; color: #909399; }
</style>
