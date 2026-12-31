<template>
  <div class="tab-panel">
    <div class="panel-header">
      <div class="panel-title">
        <span class="title-badge">🍽️</span>
        <span>招待申请管理</span>
      </div>
      <div class="header-actions">
        <template v-if="isAdmin">
          <el-select v-model="entertainmentFilter" placeholder="筛选状态" size="default" style="width: 120px; margin-right: 8px;">
            <el-option label="全部" value="all" />
            <el-option label="审批中" value="审批中" />
            <el-option label="已批准" value="已批准" />
            <el-option label="已拒绝" value="已拒绝" />
            <el-option label="已撤回" value="已撤回" />
            <el-option label="已退回" value="已退回" />
          </el-select>
          <el-select v-model="entertainmentPersonFilter" placeholder="筛选人员" size="default" style="width: 140px; margin-right: 8px;" clearable filterable>
            <el-option label="全部人员" value="all" />
            <el-option v-for="person in entertainmentApplicants" :key="person" :label="person" :value="person" />
          </el-select>
          <el-select v-model="entertainmentDateType" placeholder="选择日期类型" size="default" style="width: 100px; margin-right: 8px;">
            <el-option label="按天" value="day" />
            <el-option label="按区间" value="range" />
            <el-option label="按月" value="month" />
            <el-option label="按年" value="year" />
          </el-select>
          <template v-if="entertainmentDateType === 'day'">
            <el-date-picker v-model="entertainmentSingleDate" type="date" placeholder="选择日期" size="default" style="width: 140px; margin-right: 8px;" @change="handleDateRangeChange" />
          </template>
          <template v-else-if="entertainmentDateType === 'range'">
            <el-date-picker v-model="entertainmentDateRange" type="daterange" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" size="default" style="width: 200px; margin-right: 8px;" @change="handleDateRangeChange" />
          </template>
          <template v-else-if="entertainmentDateType === 'month'">
            <el-date-picker v-model="entertainmentMonthDate" type="month" placeholder="选择月份" size="default" style="width: 140px; margin-right: 8px;" @change="handleDateRangeChange" />
          </template>
          <template v-else-if="entertainmentDateType === 'year'">
            <el-date-picker v-model="entertainmentYearDate" type="year" placeholder="选择年份" size="default" style="width: 140px; margin-right: 8px;" @change="handleDateRangeChange" />
          </template>
        </template>
        <el-button v-if="!isAdmin && !isLiZhiXin" type="primary" @click="goToEntertainmentApply" class="action-btn">
          <span class="btn-icon">+</span> 发起招待申请
        </el-button>
      </div>
    </div>

    <div class="sub-tabs-row">
      <div class="sub-tabs">
        <button
          v-for="tab in entertainmentSubTabs"
          :key="tab.value"
          class="sub-tab-btn"
          :class="{ active: entertainmentSubTab === tab.value }"
          @click="entertainmentSubTab = tab.value"
        >{{ tab.label }}<span v-if="tab.badge > 0" class="sub-tab-badge" :class="{ 'sub-tab-badge-red': tab.badgeType === 'red' }">{{ tab.badge }}</span></button>
      </div>
    </div>

    <div v-if="viewMode === 'list'" class="list-view">
      <el-table :data="filteredEntertainmentRecords" style="width: 100%" :header-cell-style="{ background: '#f5f7fa', color: '#606266' }" stripe fit>
        <el-table-column prop="application_code" label="编号" width="140" class-name="nowrap-cell">
          <template #default="{ row }">
            <span class="id-badge">#{{ row.application_code || row.seqNo || row.id }}</span></template>
        </el-table-column>
        <el-table-column label="申请人">
          <template #default="{ row }">{{ extractRealName(row.applicant) }}</template>
        </el-table-column>
        <el-table-column prop="guestName" label="招待对象" width="140" show-overflow-tooltip class-name="nowrap-cell" />
        <el-table-column label="招待单位">
          <template #default="{ row }">{{ row.guestUnit || '-' }}</template>
        </el-table-column>
        <el-table-column label="场　所">
          <template #default="{ row }">{{ row.location || '-' }}</template>
        </el-table-column>
        <el-table-column prop="expenseType" label="费用类型" width="100">
          <template #default="{ row }"><span class="type-tag" :class="'type-' + row.expenseType">{{ row.expenseType }}</span></template>
        </el-table-column>
        <el-table-column prop="expenseAmount" label="费用金额" width="120" class-name="nowrap-cell">
          <template #default="{ row }"><span class="amount-badge">¥{{ row.expenseAmount }}</span></template>
        </el-table-column>
        <el-table-column prop="expenseDate" label="招待日期" width="120" class-name="nowrap-cell" />
        <el-table-column prop="purpose" label="招待事由" min-width="160" show-overflow-tooltip class-name="nowrap-cell">
          <template #default="{ row }"><span class="purpose-text">{{ row.purpose || '-' }}</span></template>
        </el-table-column>
        <el-table-column prop="status" label="审批状态" width="160" class-name="nowrap-cell">
          <template #default="{ row }">
            <ApprovalStatusCell :status="row.status" :result="row.result" />
          </template>
        </el-table-column>
        <el-table-column label="补录" width="80">
          <template #default="{ row }">
            <el-tag v-if="row.is_supplementary" type="warning" size="small">补录</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="审批人" width="100">
          <template #default="{ row }">{{ extractRealName(row.approver) || '-' }}</template>
        </el-table-column>
        <el-table-column label="提交时间" width="120" class-name="nowrap-cell">
          <template #default="{ row }">{{ formatDate(row.submitDate, false) }}</template>
        </el-table-column>
        <el-table-column label="处理状态" width="100" v-if="entertainmentSubTab === 'received'">
          <template #default="{ row }">
            <span v-if="getMyDistribution(row, 'entertainment')" :class="getDistributionStatus(row, 'entertainment') === '已处理' ? 'read-status read' : 'read-status unread'">
              {{ getDistributionStatus(row, 'entertainment') }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="180" fixed="right">
          <template #default="{ row }">
            <div class="action-group">
              <el-button v-if="canApprove(row)" size="small" @click="handleApprove(row)" class="op-fill-primary">审批</el-button>
              <el-tag v-if="row.status === '已批准' && canDistribute && isDistributed(row, 'entertainment')" type="warning" size="small" effect="plain">已下发</el-tag>
              <el-button v-if="canReturn(row)" size="small" @click="returnEntertainmentAction(row)" class="op-fill-warn">退回</el-button>
              <el-button v-if="canWithdraw(row)" size="small" @click="withdrawEntertainmentAction(row)" :disabled="hasApproverActed(row)" :title="hasApproverActed(row) ? '审批人已处理该申请，无法撤回' : ''" class="op-fill-warn">撤回</el-button>
              <el-button v-if="canResubmitDelete(row)" size="small" @click="resubmitEntertainment(row)" class="op-fill-primary">重新提交</el-button>
              <el-button v-if="canResubmitDelete(row)" size="small" @click="deleteEntertainmentAction(row)" class="op-fill-danger">删除</el-button>
              <el-button v-if="entertainmentSubTab === 'received' && getMyDistribution(row, 'entertainment') && getDistributionStatus(row, 'entertainment') === '待处理'" size="small" @click="toggleRecordRead(row, 'entertainment')" class="op-fill-primary">
                标为已处理
              </el-button>
              <el-tag
                v-if="entertainmentSubTab === 'received' && getMyDistribution(row, 'entertainment') && getDistributionStatus(row, 'entertainment') === '已处理'"
                type="success"
                size="small"
                effect="plain"
              >
                已处理
              </el-tag>
              <el-button size="small" @click="$emit('view-detail', row, 'entertainment')" class="op-fill-view">详情              </el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <div v-else class="card-view">
      <div class="record-card" v-for="row in filteredEntertainmentRecords" :key="row.id">
        <div class="card-header">
          <span class="card-id">#{{ row.application_code || row.seqNo || row.id }}</span>
          <ApprovalStatusCell :status="row.status" :result="row.result" />
        </div>
        <div class="card-body">
          <div class="card-row"><span class="card-label">申请人</span><span class="card-value">{{ row.applicant }}</span></div>
          <div class="card-row"><span class="card-label">招待对象</span><span class="card-value">{{ row.guestName }}</span></div>
          <div class="card-row"><span class="card-label">费用类型</span><span class="type-tag" :class="'type-' + row.expenseType">{{ row.expenseType }}</span></div>
          <div class="card-row"><span class="card-label">费用金额</span><span class="amount-badge">¥{{ row.expenseAmount }}</span></div>
          <div class="card-row"><span class="card-label">招待日期</span><span class="card-value">{{ row.expenseDate }}</span></div>
        </div>
        <div class="card-footer">
          <span class="card-date">{{ row.submitDate }}</span>
          <div class="card-actions">
            <el-button v-if="canApprove(row)" size="small" type="primary" @click="handleApprove(row)">审批</el-button>
            <el-tag v-if="row.status === '已批准' && canDistribute && isDistributed(row, 'entertainment')" type="warning" size="small" effect="plain">已下发</el-tag>
            <el-button v-if="canReturn(row)" size="small" type="warning" @click="returnEntertainmentAction(row)">退回</el-button>
            <el-button v-if="canWithdraw(row)" size="small" @click="withdrawEntertainmentAction(row)" :disabled="hasApproverActed(row)" :title="hasApproverActed(row) ? '审批人已处理该申请，无法撤回' : ''">撤回</el-button>
            <el-button v-if="canResubmitDelete(row)" size="small" type="warning" @click="resubmitEntertainment(row)">重新提交</el-button>
            <el-button v-if="canResubmitDelete(row)" size="small" type="danger" @click="deleteEntertainmentAction(row)">删除</el-button>
            <el-button
              v-if="entertainmentSubTab === 'received' && getMyDistribution(row, 'entertainment') && getDistributionStatus(row, 'entertainment') === '待处理'"
              size="small"
              type="primary"
              @click="toggleRecordRead(row, 'entertainment')"
            >
              标为已处理
            </el-button>
            <el-tag
              v-if="entertainmentSubTab === 'received' && getMyDistribution(row, 'entertainment') && getDistributionStatus(row, 'entertainment') === '已处理'"
              type="success"
              size="small"
              effect="plain"
            >
              已处理
            </el-tag>
            <el-button size="small" @click="$emit('view-detail', row, 'entertainment')">详情</el-button>
          </div>
        </div>
      </div>
    </div>

    <el-dialog v-model="entertainmentDialogVisible" title="招待申请" width="850px" class="wide-dialog" :modal="false">
      <div class="dialog-body">
        <div class="dialog-section">
          <div class="section-title">🍽️ 招待信息</div>
          <el-form :model="entertainmentForm" :rules="entertainmentRules" ref="entertainmentFormRef" label-width="100px" class="dialog-form">
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="招待对象" prop="guestName">
                  <el-input v-model="entertainmentForm.guestName" placeholder="请输入招待对象" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="招待人数" prop="guestCount">
                  <el-input v-model.number="entertainmentForm.guestCount" type="number" placeholder="请输入人数" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="招待单位" prop="guestUnit">
                  <el-input v-model="entertainmentForm.guestUnit" placeholder="请输入招待单位" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="场　所" prop="location">
                  <el-input v-model="entertainmentForm.location" placeholder="请输入招待场所" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="费用类型" prop="expenseType">
                  <el-select v-model="entertainmentForm.expenseType" placeholder="请选择" style="width: 100%">
                    <el-option label="餐饮" value="餐饮" />
                    <el-option label="礼品" value="礼品" />
                    <el-option label="住宿" value="住宿" />
                    <el-option label="交通" value="交通" />
                    <el-option label="其他" value="其他" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="费用金额" prop="expenseAmount">
                  <el-input v-model.number="entertainmentForm.expenseAmount" type="number" placeholder="请输入金额"><template #prefix>¥</template></el-input>
                </el-form-item>
              </el-col>
            </el-row>
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="招待日期" prop="expenseDate">
                  <el-date-picker v-model="entertainmentForm.expenseDate" type="date" placeholder="选择日期" style="width: 100%" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="审批人">
                  <el-select v-model="entertainmentForm.approver" placeholder="请选择" style="width: 100%">
                    <el-option v-for="employee in approverEmployees" :key="employee.name" :label="employee.name" :value="employee.name" />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="招待事由" prop="purpose">
              <el-input v-model="entertainmentForm.purpose" type="textarea" :rows="4" placeholder="请输入招待事由" maxlength="500" show-word-limit />
            </el-form-item>
          </el-form>
        </div>
      </div>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="entertainmentDialogVisible = false">取消</el-button>
          <el-button type="primary" size="large" @click="submitEntertainmentApplication">提交申请</el-button>
        </span>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { isFinanceDirector, isTopManager } from '../utils/userCapabilities'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { WARM_COPY, softenValidation } from '../utils/warmUi'
import { getEntertainmentExpenses, addEntertainmentExpense, updateEntertainmentExpense, getDistributedRecords, markDistributedRead } from '../services/api'
import { extractRealName, formatDate, getStatusClass, getStatusText, exportToCSV, exportSingleRow, exportEntertainmentFormHTML, hasApproverActed } from '../utils/oaWorkflowUtils'
import ApprovalStatusCell from './ApprovalStatusCell.vue'
import { cnTextRule, cnNameRule, mobileRule, amountRule, codeRule } from '../utils/fieldValidators'

const props = defineProps<{
  isAdmin: boolean
  canDistribute: boolean
  currentUser: string
  searchKeyword: string
  viewMode: string
  allEmployees: any[]
  approverEmployees: any[]
  allDistributedRecords: any[]
  subTab: string
}>()

const emit = defineEmits<{
  'update:badge': [payload: { appliedTotal: number; appliedReturned: number; receivedTotal: number; receivedPendingUnread: number }]
  'stat-update': []
  'approve': [row: any, type: string]
  'terminate': [row: any, type: string]
  'view-detail': [row: any, type: string]
  'distribute': [row: any, type: string]
}>()

const isDistributed = (row: any, type: string): boolean => {
  return props.allDistributedRecords?.some(
    (r: any) => Number(r.applicationId) === Number(row.id) && r.applicationType === type
  )
}

const entertainmentFilter = ref('all')
const entertainmentPersonFilter = ref('all')
const entertainmentDateType = ref('range')
const entertainmentDateRange = ref([])
const entertainmentSingleDate = ref(null)
const entertainmentMonthDate = ref(null)
const entertainmentYearDate = ref(null)
const entertainmentDialogVisible = ref(false)
const entertainmentRecords = ref<any[]>([])

const entertainmentForm = ref({ guestName: '', guestUnit: '', location: '', guestCount: 1, expenseType: '', expenseAmount: '', expenseDate: '', purpose: '', approver: '陈东' })

const entertainmentRules = {
  guestName: [{ required: true, message: '请输入招待对象', trigger: ['blur', 'change'] }, cnTextRule('招待对象', { max: 100 })],
  guestUnit: [cnTextRule('招待单位', { max: 100 })],
  location: [cnTextRule('招待场所', { max: 100 })],
  expenseType: [{ required: true, message: '请选择费用类型', trigger: 'change' }],
  expenseAmount: [{ required: true, message: '请输入费用金额', trigger: ['blur', 'change'] }, amountRule('费用金额')],
  expenseDate: [{ required: true, message: '请选择招待日期', trigger: 'change' }],
  purpose: [{ required: true, message: '请输入招待事由', trigger: ['blur', 'change'] }, cnTextRule('招待事由', { max: 500 })]
}

const entertainmentFormRef = ref()
const currentUsername = computed(() => localStorage.getItem('username') || '当前用户')

const isLiZhiXin = computed(() => isTopManager())

// 导出按钮仅张海琼可见（财务总监负责导出 OA 办公各类申请表）
const canExport = computed(() => isFinanceDirector())

const router = useRouter()

const entertainmentApplicants = computed(() => {
  const applicants = new Set(entertainmentRecords.value.map((r: any) => extractRealName(r.applicant)).filter(Boolean))
  return Array.from(applicants).sort()
})

const entertainmentSubTab = ref(props.subTab || 'applied')
const appliedEntertainmentCount = computed(() => {
  const applied = entertainmentRecords.value.filter(isMyEntertainmentApplication)
  return { total: applied.length, pending: applied.filter(r => isPending(r)).length }
})
const receivedEntertainmentCount = computed(() => {
  const received = entertainmentRecords.value.filter((r: any) => !isMyEntertainmentApplication(r) && isReceivedEntertainment(r))
  const pending = received.filter(r => isPending(r)).length
  const unread = received.filter(r => isItemDistributedToMe(r, 'entertainment') && getDistributionStatus(r, 'entertainment') === '待处理').length
  return { total: received.length, pendingUnread: pending + unread }
})
// 角标只显示待处理数，无待办时模板直接隐藏，不再用总数占位
const entertainmentSubTabs = computed(() => [
  { label: '我申请的', value: 'applied', badge: appliedEntertainmentCount.value.pending, badgeType: 'red' },
  { label: '我收到的', value: 'received', badge: receivedEntertainmentCount.value.pendingUnread, badgeType: 'red' }
])

// 下发给我的记录（按当前用户拉取，不依赖全局 allDistributedRecords）
const myDistributedRecords = ref<any[]>([])
let myDistributedLoaded = false
const loadMyDistributedRecords = async () => {
  try {
    const res = await getDistributedRecords(extractRealName(currentUsername.value))
    if (res.success) myDistributedRecords.value = res.data || []
  } catch (e) {
    console.error('获取我的下发记录失败:', e)
  }
  myDistributedLoaded = true
}
const isItemDistributedToMe = (item: any, type: string) =>
  myDistributedRecords.value.some((d: any) =>
    Number(d.applicationId) === Number(item.id) &&
    d.applicationType === type &&
    extractRealName(d.targetUser) === extractRealName(currentUsername.value)
  )

const isMyEntertainmentApplication = (r: any) => extractRealName(r.applicant) === extractRealName(currentUsername.value)

// 张海琼收到的下发统一下沉到「下发管理」页，她的「我收到的」只保留需要自己审批的
const isZhangUser = computed(() => isFinanceDirector())

const isReceivedEntertainment = (r: any) => {
  const me = extractRealName(currentUsername.value)
  if (extractRealName(r.approver) === me) return true
  if (r.result && r.result.includes(me + ':')) return true
  if (!isZhangUser.value && isItemDistributedToMe(r, 'entertainment')) return true
  return false
}

watch(() => props.subTab, (v: string) => { if (v) entertainmentSubTab.value = v })

// 处理状态：从「下发给我的」记录中匹配对应下发记录，统一以 status 为准，旧数据兼容 read 字段
const getMyDistribution = (row: any, type: string) =>
  myDistributedRecords.value.find((d: any) =>
    Number(d.applicationId) === Number(row.id) &&
    d.applicationType === type &&
    extractRealName(d.targetUser) === extractRealName(currentUsername.value)
  ) || null
const getDistributionStatus = (row: any, type: string) => {
  const d = getMyDistribution(row, type)
  if (!d) return '待处理'
  return d.status === '已处理' || d.read === 1 ? '已处理' : '待处理'
}
const getDistributionRead = (row: any, type: string) => getDistributionStatus(row, type) === '已处理'
const toggleRecordRead = async (row: any, type: string) => {
  const d = getMyDistribution(row, type)
  if (!d) return
  const newRead = 1
  try {
    const res = await markDistributedRead(d.id, newRead)
    if (res.success) {
      d.read = newRead
      d.status = '已处理'
      ElMessage.success('已标记为已处理')
    } else {
      ElMessage.error(res.message || '操作失败')
    }
  } catch (e) {
    ElMessage.error('操作失败')
  }
}

const filteredEntertainmentRecords = computed(() => {
  let records = entertainmentRecords.value

  if (entertainmentSubTab.value === 'applied') {
    records = records.filter(isMyEntertainmentApplication)
  } else if (entertainmentSubTab.value === 'received') {
    records = records.filter((r: any) => !isMyEntertainmentApplication(r) && isReceivedEntertainment(r))
  }

  if (props.searchKeyword) {
    const keyword = props.searchKeyword.toLowerCase()
    records = records.filter((r: any) =>
      r.guestName?.toLowerCase().includes(keyword) ||
      r.purpose?.toLowerCase().includes(keyword) ||
      r.applicant?.toLowerCase().includes(keyword)
    )
  }

  if (props.isAdmin && entertainmentFilter.value !== 'all') {
    records = records.filter((r: any) => r.status === entertainmentFilter.value)
  }
  if (props.isAdmin && entertainmentPersonFilter.value !== 'all' && entertainmentPersonFilter.value) {
    records = records.filter((r: any) => extractRealName(r.applicant) === entertainmentPersonFilter.value)
  }

  if (props.isAdmin) {
    if (entertainmentDateType.value === 'day' && entertainmentSingleDate.value) {
      const targetDate = new Date(entertainmentSingleDate.value); targetDate.setHours(0, 0, 0, 0)
      const nextDay = new Date(targetDate); nextDay.setDate(targetDate.getDate() + 1); nextDay.setHours(0, 0, 0, 0)
      records = records.filter((r: any) => { const d = new Date(r.submitDate || r.createdAt); return d >= targetDate && d < nextDay })
    } else if (entertainmentDateType.value === 'range' && entertainmentDateRange.value?.length === 2) {
      const startDate = new Date(entertainmentDateRange.value[0]); const endDate = new Date(entertainmentDateRange.value[1]); endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => { const d = new Date(r.submitDate || r.createdAt); return d >= startDate && d <= endDate })
    } else if (entertainmentDateType.value === 'month' && entertainmentMonthDate.value) {
      const monthDate = new Date(entertainmentMonthDate.value)
      const startDate = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1); const endDate = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0); endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => { const d = new Date(r.submitDate || r.createdAt); return d >= startDate && d <= endDate })
    } else if (entertainmentDateType.value === 'year' && entertainmentYearDate.value) {
      const yearDate = new Date(entertainmentYearDate.value)
      const startDate = new Date(yearDate.getFullYear(), 0, 1); const endDate = new Date(yearDate.getFullYear(), 11, 31); endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => { const d = new Date(r.submitDate || r.createdAt); return d >= startDate && d <= endDate })
    }
  }

  // 申请编号统一：按提交时间倒序展示，seqNo 按申请先后自然编号（最早=1），与 LeavePanel 一致
  return records
    .slice()
    .sort((a, b) => {
      const da = new Date(a.submitDate || a.createdAt || 0).getTime()
      const db = new Date(b.submitDate || b.createdAt || 0).getTime()
      return db - da
    })
    .map((r, idx, arr) => ({ ...r, seqNo: r.application_code || 'ZD' + String(arr.length - idx).padStart(4, '0') }))
})

const loadEntertainmentRecords = async () => {
  try {
    if (!myDistributedLoaded) await loadMyDistributedRecords()
    const response = await getEntertainmentExpenses()
    if (response.success) {
      entertainmentRecords.value = response.data
        .filter((item: any) => extractRealName(item.applicant) === extractRealName(currentUsername.value) || extractRealName(item.approver) === extractRealName(currentUsername.value) || (item.result && item.result.includes(extractRealName(currentUsername.value) + ':')) || (!isZhangUser.value && isItemDistributedToMe(item, 'entertainment')))
        .map((item: any) => ({ ...item, submitDate: item.createdAt?.substring(0, 10) || '' }))
        .sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    }
  } catch (error) {
    console.error('获取招待申请记录失败:', error)
  }
}

const fetchData = async () => {
  await loadMyDistributedRecords()
  await loadEntertainmentRecords()
  emit('stat-update')
}

const goToEntertainmentApply = () => {
  router.push('/oa/entertainment-apply')
}

const submitEntertainmentApplication = async () => {
  entertainmentFormRef.value?.validate(async (valid: boolean) => {
    if (valid) {
      try {
        const data = {
          applicant: currentUsername.value,
          guestName: entertainmentForm.value.guestName,
          guestUnit: entertainmentForm.value.guestUnit,
          location: entertainmentForm.value.location,
          guestCount: entertainmentForm.value.guestCount,
          expenseType: entertainmentForm.value.expenseType,
          expenseAmount: entertainmentForm.value.expenseAmount,
          expenseDate: formatDate(entertainmentForm.value.expenseDate),
          purpose: entertainmentForm.value.purpose,
          approver: entertainmentForm.value.approver
        }
        const response = await addEntertainmentExpense(data)
        if (response.success) {
          ElMessage.success(WARM_COPY.submit.entertainment)
          entertainmentDialogVisible.value = false
          await fetchData()
        } else {
          ElMessage.error(response.message || '提交失败')
        }
      } catch (error) {
        console.error('提交招待申请失败:', error)
        ElMessage.error('提交失败')
      }
    }
  })
}

const handleApprove = (row: any) => emit('approve', row, 'entertainment')

// 撤回/退回/重新提交/删除 显示条件
const isPending = (r: any) => ['审批中', '待审批', '待审核', 'pending'].includes(r.status)
const isReturned = (r: any) => ['已退回', 'returned'].includes(r.status)
const isWithdrawnOrDraft = (r: any) => ['已撤回', '已退回', '草稿', 'withdrawn', 'draft', 'returned'].includes(r.status)
const canApprove = (row: any) => isPending(row) && (props.isAdmin || extractRealName(row.approver) === extractRealName(currentUsername.value))
const canReturn = (row: any) => isPending(row) && (props.isAdmin || extractRealName(row.approver) === extractRealName(currentUsername.value))
const canWithdraw = (row: any) => isPending(row) && !props.isAdmin && extractRealName(row.applicant) === extractRealName(currentUsername.value)
const canResubmitDelete = (row: any) => isWithdrawnOrDraft(row) && (props.isAdmin || extractRealName(row.applicant) === extractRealName(currentUsername.value))

const withdrawEntertainmentAction = async (row: any) => {
  try {
    await ElMessageBox.confirm(WARM_COPY.withdrawConfirm('招待费申请'), '撤回确认', { confirmButtonText: '确定撤回', cancelButtonText: '取消', type: 'warning' })
    const response = await withdrawEntertainment(row.id)
    if (response?.success) { ElMessage.success(WARM_COPY.withdrawOk); await fetchData() }
    else { ElMessage.error(response?.message || '撤回失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel') { console.error('撤回失败:', error); ElMessage.error(error?.response?.data?.message || error?.message || '撤回失败') } }
}

const returnEntertainmentAction = async (row: any) => {
  try {
    const { value } = await ElMessageBox.prompt('写一句退回说明，方便申请人补充～（必填）', '退回申请', { confirmButtonText: '确定退回', cancelButtonText: '取消', inputType: 'textarea', inputValidator: (val: string) => (val && val.trim() ? true : '麻烦写一句退回说明哦～'), type: 'warning' })
    const response = await returnEntertainment(row.id, value.trim())
    if (response?.success) { ElMessage.success(WARM_COPY.returnOk); await fetchData() }
    else { ElMessage.error(response?.message || '退回失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel' && error?.action !== 'cancel') { console.error('退回失败:', error); ElMessage.error('退回失败') } }
}

const deleteEntertainmentAction = async (row: any) => {
  try {
    await ElMessageBox.confirm(WARM_COPY.deleteConfirm('招待费申请'), '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    const response = await softDeleteEntertainment(row.id)
    if (response?.success) { ElMessage.success(WARM_COPY.deleteOk); await fetchData() }
    else { ElMessage.error(response?.message || '删除失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel') { console.error('删除失败:', error); ElMessage.error('删除失败') } }
}

const resubmitEntertainment = (row: any) => { router.push(`/oa/entertainment-apply?id=${row.id}`) }

const handleDateRangeChange = () => {}

const exportEntertainmentData = () => {
  const data = filteredEntertainmentRecords.value
  if (data.length === 0) { ElMessage.warning('没有数据可导出'); return }
  let fileName = '招待申请记录'
  if (entertainmentFilter.value !== 'all') fileName += `_${entertainmentFilter.value}`
  if (entertainmentPersonFilter.value !== 'all' && entertainmentPersonFilter.value) fileName += `_${entertainmentPersonFilter.value}`
  exportToCSV(
    data, fileName,
    ['编号', '申请人', '招待对象', '招待单位', '场所', '招待人数', '费用类型', '费用金额', '招待日期', '招待事由', '审批状态', '审批人', '提交时间'],
    ['application_code', 'applicant', 'guestName', 'guestUnit', 'location', 'guestCount', 'expenseType', 'expenseAmount', 'expenseDate', 'purpose', 'status', 'approver', 'submitDate']
  )
}

// 打印当前行记录（生成纸质表单并自动触发打印对话框）
const printRow = (row) => {
  if (!row) {
    ElMessage.warning('没有数据可打印')
    return
  }
  const emp = allEmployees.value?.find((e: any) => extractRealName(e.name) === extractRealName(row.applicant))
  const dept = emp?.department || ''
  exportEntertainmentFormHTML(row, dept, allEmployees, true)
}

const entertainmentBadgePayload = computed(() => ({
  appliedBadge: appliedEntertainmentCount.value.pending,
  appliedTotal: appliedEntertainmentCount.value.total,
  appliedReturned: appliedEntertainmentCount.value.returned,
  receivedTotal: receivedEntertainmentCount.value.total,
  receivedPendingUnread: receivedEntertainmentCount.value.pendingUnread
}))
watch(() => entertainmentBadgePayload.value, (v) => emit('update:badge', v), { immediate: true })

onMounted(() => { fetchData() })

defineExpose({ fetchData })
</script>

<style scoped>
.panel-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; }
.panel-title { display: flex; align-items: center; gap: 0.5rem; font-size: 1.1rem; font-weight: 600; color: #333; }
.title-badge { font-size: 1.2rem; }
.header-actions { display: flex; gap: 0.5rem; }
.action-btn { background: linear-gradient(45deg, #1E5AA8, #87CEEB) !important; border: none !important; border-radius: 8px !important; padding: 0.75rem 1.5rem !important; font-weight: 500 !important; box-shadow: 0 4px 15px rgba(30, 90, 168, 0.3) !important; }
.action-btn:hover { transform: translateY(-2px) !important; box-shadow: 0 6px 20px rgba(30, 90, 168, 0.4) !important; }
.btn-icon { margin-right: 0.25rem; font-weight: 700; }
.export-btn-small { background: linear-gradient(45deg, #4CAF50, #8BC34A) !important; border: none !important; }
.list-view { background: rgba(255, 255, 255, 0.5); border-radius: 12px; overflow: hidden; }
:deep(.el-table) { max-height: 380px; }
:deep(.el-table__body-wrapper) { overflow-y: auto; max-height: 330px; }
:deep(.nowrap-cell .cell) { white-space: nowrap; }
:deep(.el-table .cell) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.id-badge {
  white-space: nowrap; display: inline-block; background: rgba(30, 90, 168, 0.1); color: #1E5AA8; padding: 0.25rem 0.5rem; border-radius: 4px; font-size: 0.85rem; font-weight: 500; }
.type-tag { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.8rem; font-weight: 500; }
.type-tag.type-餐饮 { background: rgba(255, 152, 0, 0.1); color: #FF9800; border: 1px solid rgba(255, 152, 0, 0.3); }
.type-tag.type-礼品 { background: rgba(156, 39, 176, 0.1); color: #9C27B0; border: 1px solid rgba(156, 39, 176, 0.3); }
.type-tag.type-住宿 { background: rgba(33, 150, 243, 0.1); color: #2196F3; border: 1px solid rgba(33, 150, 243, 0.3); }
.type-tag.type-交通 { background: rgba(0, 150, 136, 0.1); color: #009688; border: 1px solid rgba(0, 150, 136, 0.3); }
.type-tag.type-其他 { background: rgba(158, 158, 158, 0.1); color: #9E9E9E; border: 1px solid rgba(158, 158, 158, 0.3); }
.amount-badge { background: linear-gradient(135deg, rgba(76, 175, 80, 0.1), rgba(139, 195, 74, 0.1)); color: #4CAF50; padding: 0.25rem 0.75rem; border-radius: 4px; font-size: 0.9rem; font-weight: 600; }
.status-tag { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.4rem 0.75rem; border-radius: 20px; font-size: 0.8rem; font-weight: 500; }
.status-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.status-tag.status-pending { background: rgba(255, 152, 0, 0.1); color: #FF9800; border: 1px solid rgba(255, 152, 0, 0.3); }
.status-tag.status-approved { background: rgba(76, 175, 80, 0.1); color: #4CAF50; border: 1px solid rgba(76, 175, 80, 0.3); }
.status-tag.status-rejected { background: rgba(244, 67, 54, 0.1); color: #f44336; border: 1px solid rgba(244, 67, 54, 0.3); }
.status-tag.status-cancelled { background: rgba(158, 158, 158, 0.1); color: #9E9E9E; border: 1px solid rgba(158, 158, 158, 0.3); }
.action-group { display: flex; gap: 0.5rem; }
.action-btn-small { background: linear-gradient(45deg, #1E5AA8, #87CEEB) !important; border: none !important; }
.terminate-btn { background: linear-gradient(45deg, #f44336, #ff5722) !important; border: none !important; }
.view-btn { background: rgba(30, 90, 168, 0.1) !important; color: #1E5AA8 !important; border: 1px solid rgba(30, 90, 168, 0.3) !important; }
.card-view { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 1rem; }
.record-card { background: rgba(255, 255, 255, 0.9); border: 1px solid rgba(30, 90, 168, 0.2); border-radius: 12px; padding: 1.25rem; transition: all 0.3s ease; }
.record-card:hover { transform: translateY(-3px); box-shadow: 0 8px 25px rgba(30, 90, 168, 0.15); border-color: rgba(30, 90, 168, 0.4); }
.card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; padding-bottom: 0.75rem; border-bottom: 1px solid rgba(30, 90, 168, 0.1); }
.card-id { font-size: 0.85rem; color: rgba(51, 51, 51, 0.5); font-weight: 500; }
.card-status { padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.75rem; font-weight: 500; }
.card-status.status-pending { background: rgba(255, 152, 0, 0.1); color: #FF9800; border: 1px solid rgba(255, 152, 0, 0.3); }
.card-status.status-approved { background: rgba(76, 175, 80, 0.1); color: #4CAF50; border: 1px solid rgba(76, 175, 80, 0.3); }
.card-status.status-rejected { background: rgba(244, 67, 54, 0.1); color: #f44336; border: 1px solid rgba(244, 67, 54, 0.3); }
.card-body { display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 1rem; }
.card-row { display: flex; justify-content: space-between; align-items: center; }
.card-label { font-size: 0.85rem; color: rgba(51, 51, 51, 0.6); }
.card-value { font-size: 0.9rem; color: #333; font-weight: 500; }
.card-footer { display: flex; justify-content: space-between; align-items: center; padding-top: 0.75rem; border-top: 1px solid rgba(30, 90, 168, 0.1); }
.card-date { font-size: 0.8rem; color: rgba(51, 51, 51, 0.5); }
.card-actions { display: flex; gap: 0.5rem; }
.wide-dialog :deep(.el-dialog__body) { padding: 0; }
.dialog-body { padding: 20px 24px; }
.dialog-section { margin-bottom: 20px; }
.section-title { font-size: 16px; font-weight: 600; color: #333; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 2px solid #1E5AA8; }
.dialog-form .el-form-item { margin-bottom: 22px; }
.dialog-footer { display: flex; justify-content: flex-end; gap: 12px; padding: 10px 0; }
.intermediate-result { font-size: 0.75rem; color: #666; margin-left: 4px; }

.print-row-btn {
  background: linear-gradient(45deg, #1E5AA8, #87CEEB) !important;
  border: none !important;
  color: #fff !important;
}
  
.status-tag.status-withdrawn,
.card-status.status-withdrawn {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
.status-tag.status-returned,
.card-status.status-returned {
  background: rgba(255, 112, 67, 0.1);
  color: #FF7043;
  border: 1px solid rgba(255, 112, 67, 0.3);
}
.status-tag.status-deleted,
.card-status.status-deleted {
  background: rgba(97, 97, 97, 0.1);
  color: #616161;
  border: 1px solid rgba(97, 97, 97, 0.3);
}

.sub-tabs-row {
  margin-bottom: 1rem;
}
.sub-tabs {
  display: inline-flex;
  gap: 0.5rem;
  background: rgba(30, 90, 168, 0.08);
  border-radius: 8px;
  padding: 0.25rem;
}
.sub-tab-btn {
  border: none;
  background: transparent;
  color: #666;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.25s ease;
}
.sub-tab-btn.active {
  background: #fff;
  color: #1E5AA8;
  box-shadow: 0 2px 8px rgba(30, 90, 168, 0.2);
  font-weight: 600;
}
.sub-tab-btn:hover:not(.active) {
  color: #333;
  background: rgba(30, 90, 168, 0.12);
}
.read-status {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
}
.read-status.read {
  background: rgba(76, 175, 80, 0.12);
  color: #4CAF50;
  border: 1px solid rgba(76, 175, 80, 0.3);
}
.read-status.unread {
  background: rgba(244, 67, 54, 0.12);
  color: #c62828;
  border: 1px solid rgba(244, 67, 54, 0.3);
}
.sub-tab-badge {
  display: inline-block;
  min-width: 18px;
  height: 18px;
  line-height: 18px;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 9px;
  background: #1E5AA8;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  text-align: center;
}
.sub-tab-badge-red {
  background: #F56C6C;
}
</style>
