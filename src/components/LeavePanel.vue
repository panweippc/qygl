<template>
  <div class="tab-panel">
    <div class="panel-header">
      <div class="panel-title">
        <span class="title-badge">📝</span>
        <span>请假申请管理</span>
      </div>
      <div class="header-actions">
        <template v-if="isAdmin">
          <el-select v-model="leaveFilter" placeholder="筛选状态" size="default" style="width: 120px; margin-right: 8px;">
            <el-option label="全部" value="all" />
            <el-option label="审批中" value="审批中" />
            <el-option label="已批准" value="已批准" />
            <el-option label="已拒绝" value="已拒绝" />
            <el-option label="已撤回" value="已撤回" />
            <el-option label="已退回" value="已退回" />
          </el-select>
          <el-select v-model="leavePersonFilter" placeholder="筛选人员" size="default" style="width: 140px; margin-right: 8px;" clearable filterable>
            <el-option label="全部人员" value="all" />
            <el-option v-for="person in leaveApplicants" :key="person" :label="person" :value="person" />
          </el-select>
          <el-select v-model="leaveDateType" placeholder="选择日期类型" size="default" style="width: 100px; margin-right: 8px;">
            <el-option label="按天" value="day" />
            <el-option label="按区间" value="range" />
            <el-option label="按月" value="month" />
            <el-option label="按年" value="year" />
          </el-select>
          <template v-if="leaveDateType === 'day'">
            <el-date-picker
              v-model="leaveSingleDate"
              type="date"
              placeholder="选择日期"
              size="default"
              style="width: 140px; margin-right: 8px;"
              @change="handleDateRangeChange"
            />
          </template>
          <template v-else-if="leaveDateType === 'range'">
            <el-date-picker
              v-model="leaveDateRange"
              type="daterange"
              range-separator="至"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              size="default"
              style="width: 200px; margin-right: 8px;"
              @change="handleDateRangeChange"
            />
          </template>
          <template v-else-if="leaveDateType === 'month'">
            <el-date-picker
              v-model="leaveMonthDate"
              type="month"
              placeholder="选择月份"
              size="default"
              style="width: 140px; margin-right: 8px;"
              @change="handleDateRangeChange"
            />
          </template>
          <template v-else-if="leaveDateType === 'year'">
            <el-date-picker
              v-model="leaveYearDate"
              type="year"
              placeholder="选择年份"
              size="default"
              style="width: 140px; margin-right: 8px;"
              @change="handleDateRangeChange"
            />
          </template>
        </template>
        <el-button v-if="!isAdmin && !isLiZhiXin" type="primary" @click="goToLeaveApply" class="action-btn">
          <span class="btn-icon">+</span>
          发起请假申请
        </el-button>
      </div>
    </div>

    <div class="sub-tabs-row">
      <div class="sub-tabs">
        <button
          v-for="tab in leaveSubTabs"
          :key="tab.value"
          class="sub-tab-btn"
          :class="{ active: leaveSubTab === tab.value }"
          @click="leaveSubTab = tab.value"
        >{{ tab.label }}<span v-if="tab.badge > 0" class="sub-tab-badge" :class="{ 'sub-tab-badge-red': tab.badgeType === 'red' }">{{ tab.badge }}</span></button>
      </div>
    </div>

    <div v-if="viewMode === 'list'" class="list-view">
      <el-table
        :data="filteredLeaveRecords"
        style="width: 100%"
        :header-cell-style="{ background: '#f5f7fa', color: '#606266' }"
        stripe
        fit
      >
        <el-table-column prop="application_code" label="申请编号" width="140" class-name="nowrap-cell">
          <template #default="{ row }">
            <span class="id-badge">#{{ row.application_code || row.seqNo || row.id }}</span>
          </template>
        </el-table-column>
        <el-table-column label="申请人">
          <template #default="{ row }">
            {{ extractRealName(row.applicant) }}
          </template>
        </el-table-column>
        <el-table-column prop="leaveType" label="请假类型">
          <template #default="{ row }">
            <span class="type-tag" :class="getLeaveTypeClass(row.leaveType)">
              {{ getLeaveTypeText(row.leaveType) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="开始日期" width="120" class-name="nowrap-cell">
          <template #default="{ row }">
            {{ formatDate(row.startDate, false) }}
          </template>
        </el-table-column>
        <el-table-column label="结束日期" width="120" class-name="nowrap-cell">
          <template #default="{ row }">
            {{ formatDate(row.endDate, false) }}
          </template>
        </el-table-column>
        <el-table-column prop="days" label="天数" width="110" class-name="nowrap-cell">
          <template #default="{ row }">
            <span class="days-badge">{{ formatDays(row.days, row.halfDayPeriod) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="审批状态" width="120">
          <template #default="{ row }">
            <span v-if="isNoticeRow(row)" class="status-tag status-notice">
              <span class="status-dot"></span>
              知会
            </span>
            <span v-else :class="['status-tag', getStatusClass(row.status)]">
              <span class="status-dot"></span>
              {{ getStatusText(row.status) }}
              <span v-if="row.result && row.result.includes(':') && row.status === '审批中'" class="intermediate-result">({{ row.result }})</span>
            </span>
          </template>
        </el-table-column>
        <el-table-column label="补录" width="80">
          <template #default="{ row }">
            <el-tag v-if="row.is_supplementary" type="warning" size="small">补录</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="处理状态" width="100" v-if="leaveSubTab === 'received'">
          <template #default="{ row }">
            <span v-if="getReceivedProcessStatus(row)" :class="getReceivedProcessStatus(row) === '已处理' ? 'read-status read' : 'read-status unread'">
              {{ getReceivedProcessStatus(row) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="审批人" width="100">
          <template #default="{ row }">
            {{ row.approver || '-' }}
          </template>
        </el-table-column>
        <el-table-column label="提交时间" width="120" class-name="nowrap-cell">
          <template #default="{ row }">
            {{ formatDate(row.submitDate, false) }}
          </template>
        </el-table-column>
        <el-table-column label="下发人员" width="120" v-if="isAdmin">
          <template #default="{ row }">
            <div class="distributed-users">
              <template v-if="row.distributedUsers && row.distributedUsers.length > 0">
                <el-tooltip :content="row.distributedUsers.join('，')" placement="top">
                  <span class="distributed-tag">
                    {{ row.distributedUsers.length }}人
                  </span>
                </el-tooltip>
              </template>
              <span v-else class="no-distributed">-</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="260" align="center" header-align="center" fixed="right">
          <template #default="{ row }">
            <div class="action-group">
              <!-- 知会行：处理/已处理 + 知会详情，不复用审批/下发按钮 -->
              <template v-if="isNoticeRow(row)">
                <el-button
                  v-if="getNoticeStatus(row) !== '已处理'"
                  size="small"
                  type="primary"
                  @click="$emit('process-notice', row._notice)"
                  class="action-btn-small"
                >
                  处理
                </el-button>
                <el-tag v-else type="success" size="small" effect="plain">已处理</el-tag>
                <el-button size="small" @click="$emit('view-notice-detail', row._notice)" class="view-btn">详情</el-button>
              </template>
              <template v-else>
              <el-button
                v-if="row.status === '审批中' && (isAdmin || extractRealName(row.approver) === extractRealName(currentUsername))"
                size="small"
                type="primary"
                @click="handleApprove(row)"
                class="action-btn-small"
              >
                审批
              </el-button>
              <el-tag
                v-if="row.status === '已批准' && canDistribute && isDistributed(row, 'leave')"
                type="warning"
                size="small"
                effect="plain"
              >
                已下发
              </el-tag>
              <el-button
                v-if="canReturn(row)"
                size="small"
                type="warning"
                @click="returnLeaveAction(row)"
              >
                退回
              </el-button>
              <el-button
                v-if="canWithdraw(row)"
                size="small"
                @click="withdrawLeaveAction(row)"
                class="cancel-btn"
                :disabled="hasApproverActed(row)"
                :title="hasApproverActed(row) ? '审批人已处理该申请，无法撤回' : ''"
              >
                撤回
              </el-button>
              <el-button
                v-if="canResubmitDelete(row)"
                size="small"
                type="warning"
                @click="resubmitLeave(row)"
              >
                重新提交
              </el-button>
              <el-button
                v-if="canResubmitDelete(row)"
                size="small"
                type="danger"
                @click="deleteLeaveAction(row)"
              >
                删除
              </el-button>
              <el-button
                size="small"
                @click="$emit('view-detail', row, 'leave')"
                class="view-btn"
              >
                详情
              </el-button>
              </template>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <div v-else class="card-view">
      <div class="record-card" v-for="row in filteredLeaveRecords" :key="row.id">
        <div class="card-header">
          <span class="card-id">#{{ row.application_code || row.seqNo || row.id }}</span>
          <span v-if="isNoticeRow(row)" class="card-status status-notice">知会</span>
          <span v-else :class="['card-status', getStatusClass(row.status)]">{{ getStatusText(row.status) }}<span v-if="row.result && row.result.includes(':') && row.status === '审批中'" class="intermediate-result">({{ row.result }})</span></span>
        </div>
        <div class="card-body">
          <div class="card-row">
            <span class="card-label">申请人</span>
            <span class="card-value">{{ row.applicant || currentUser }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">请假类型</span>
            <span class="type-tag" :class="getLeaveTypeClass(row.leaveType)">{{ getLeaveTypeText(row.leaveType) }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">请假时间</span>
            <span class="card-value">{{ formatDate(row.startDate, false) }} 至 {{ formatDate(row.endDate, false) }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">请假天数</span>
            <span class="days-badge">{{ formatDays(row.days, row.halfDayPeriod) }}</span>
          </div>
        </div>
        <div class="card-footer">
          <span class="card-date">{{ row.submitDate }}</span>
          <div class="card-actions">
            <template v-if="isNoticeRow(row)">
              <el-button
                v-if="getNoticeStatus(row) !== '已处理'"
                size="small"
                type="primary"
                @click="$emit('process-notice', row._notice)"
              >
                处理
              </el-button>
              <el-tag v-else type="success" size="small" effect="plain">已处理</el-tag>
              <el-button size="small" @click="$emit('view-notice-detail', row._notice)">详情</el-button>
            </template>
            <template v-else>
            <el-button
              v-if="row.status === '审批中' && (isAdmin || extractRealName(row.approver) === extractRealName(currentUsername))"
              size="small"
              type="primary"
              @click="handleApprove(row)"
            >
              审批
            </el-button>
            <el-button
              v-if="canReturn(row)"
              size="small"
              type="warning"
              @click="returnLeaveAction(row)"
            >
              退回
            </el-button>
            <el-button
              v-if="canWithdraw(row)"
              size="small"
              @click="withdrawLeaveAction(row)"
              :disabled="hasApproverActed(row)"
              :title="hasApproverActed(row) ? '审批人已处理该申请，无法撤回' : ''"
            >
              撤回
            </el-button>
            <el-button
              v-if="canResubmitDelete(row)"
              size="small"
              type="warning"
              @click="resubmitLeave(row)"
            >
              重新提交
            </el-button>
            <el-button
              v-if="canResubmitDelete(row)"
              size="small"
              type="danger"
              @click="deleteLeaveAction(row)"
            >
              删除
            </el-button>
            <el-button
              v-if="leaveSubTab === 'received' && getMyDistribution(row, 'leave') && getDistributionStatus(row, 'leave') === '待处理'"
              size="small"
              type="primary"
              @click="toggleRecordRead(row, 'leave')"
            >
              标为已处理
            </el-button>
            <el-tag
              v-if="leaveSubTab === 'received' && getMyDistribution(row, 'leave') && getDistributionStatus(row, 'leave') === '已处理'"
              type="success"
              size="small"
              effect="plain"
            >
              已处理
            </el-tag>
            <el-button size="small" @click="$emit('view-detail', row, 'leave')">详情</el-button>
            </template>
          </div>
        </div>
      </div>
    </div>

    <el-dialog v-model="leaveDialogVisible" title="请假申请" width="850px" class="wide-dialog" :modal="false">
      <div class="dialog-body">
        <div class="dialog-section">
          <div class="section-title">📋 请假信息</div>
          <el-form :model="leaveForm" :rules="leaveRules" ref="leaveFormRef" label-width="100px" class="dialog-form">
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="请假类型" prop="leaveType">
                  <el-select v-model="leaveForm.leaveType" placeholder="请选择" style="width: 100%">
                    <el-option label="事假" value="事假"></el-option>
                    <el-option label="病假" value="病假"></el-option>
                    <el-option label="年假" value="年假"></el-option>
                    <el-option label="婚假" value="婚假"></el-option>
                    <el-option label="产假" value="产假"></el-option>
                    <el-option label="其他" value="其他"></el-option>
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="审批人">
                  <el-select v-model="leaveForm.approver" placeholder="请选择" style="width: 100%">
                    <el-option v-for="employee in approverEmployees" :key="employee.name" :label="employee.name" :value="employee.name" />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="请假时长">
              <el-radio-group v-model="leaveForm.durationType" @change="onLeaveDurationChange">
                <el-radio label="halfDay">半天 (0.5天)</el-radio>
                <el-radio label="fullDay">一天 (1天)</el-radio>
                <el-radio label="custom">自定义</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-form-item label="上午/下午" v-if="leaveForm.durationType === 'halfDay'">
              <el-radio-group v-model="leaveForm.halfDayPeriod">
                <el-radio label="上午">上午</el-radio>
                <el-radio label="下午">下午</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="开始日期" prop="startDate">
                  <el-date-picker v-model="leaveForm.startDate" type="date" placeholder="选择开始日期" style="width: 100%" @change="onLeaveDateChange"></el-date-picker>
                </el-form-item>
              </el-col>
              <el-col :span="12" v-if="leaveForm.durationType === 'custom'">
                <el-form-item label="结束日期" prop="endDate">
                  <el-date-picker v-model="leaveForm.endDate" type="date" placeholder="选择结束日期" style="width: 100%" @change="onLeaveDateChange"></el-date-picker>
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="最后半天" v-if="leaveForm.durationType === 'custom'">
              <el-radio-group v-model="leaveForm.endHalfPeriod" @change="calcLeaveDays">
                <el-radio label="">整天结束</el-radio>
                <el-radio label="上午">最后半天（上午）</el-radio>
                <el-radio label="下午">最后半天（下午）</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="请假天数" prop="days">
                  <el-input v-model="leaveForm.days" disabled placeholder="自动计算">
                    <template #append>天</template>
                  </el-input>
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="请假原因" prop="reason">
              <el-input v-model="leaveForm.reason" type="textarea" :rows="4" placeholder="请输入请假原因" maxlength="500" show-word-limit></el-input>
            </el-form-item>
          </el-form>
        </div>
      </div>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="leaveDialogVisible = false">取消</el-button>
          <el-button type="primary" size="large" @click="submitLeaveApplication">提交申请</el-button>
        </span>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { WARM_COPY, softenValidation } from '../utils/warmUi'
import {
  getLeaveApplications,
  getDistributedRecords,
  markDistributedRead,
  addLeaveApplication,
  updateLeaveApplication,
  withdrawLeave,
  returnLeave,
  softDeleteLeave
} from '../services/api'
import {
  extractRealName,
  formatDate,
  getStatusClass,
  getStatusText,
  getLeaveTypeText,
  getLeaveTypeClass,
  exportToCSV,
  exportSingleRow,
  exportLeaveFormHTML,
  formatDays,
  hasApproverActed
} from '../utils/oaWorkflowUtils'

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
  noticeRecords: any[]
}>()

const emit = defineEmits<{
  'update:badge': [payload: { appliedTotal: number; appliedReturned: number; receivedTotal: number; receivedPendingUnread: number }]
  'stat-update': []
  'approve': [row: any, type: string]
  'terminate': [row: any, type: string]
  'distribute': [row: any, type: string]
  'view-detail': [row: any, type: string]
  'process-notice': [row: any]
  'view-notice-detail': [row: any]
}>()

const leaveFilter = ref('all')
const leavePersonFilter = ref('all')
const leaveDateType = ref('range')
const leaveDateRange = ref([])
const leaveSingleDate = ref(null)
const leaveMonthDate = ref(null)
const leaveYearDate = ref(null)
const leaveDialogVisible = ref(false)
const leaveRecords = ref<any[]>([])
const allLeaveRecords = ref<any[]>([])

const leaveForm = ref({
  leaveType: '',
  durationType: 'custom',
  startDate: '',
  endDate: '',
  days: '',
  reason: '',
  halfDayPeriod: '',
  endHalfPeriod: '',
  approver: '陈东'
})

const leaveRules = {
  leaveType: [{ required: true, message: '请选择请假类型', trigger: 'change' }],
  startDate: [{ required: true, message: '请选择开始日期', trigger: 'change' }],
  endDate: [{ required: true, message: '请选择结束日期', trigger: 'change' }],
  days: [{ required: true, message: '请选择开始和结束日期自动计算', trigger: 'change' }],
  reason: [{ required: true, message: '请输入请假原因', trigger: 'blur' }]
}

const leaveFormRef = ref()
const router = useRouter()

const currentUsername = computed(() => {
  return localStorage.getItem('username') || '当前用户'
})

const isLiZhiXin = computed(() => extractRealName(currentUsername.value) === '李智鑫')

// 导出按钮仅张海琼可见（财务总监负责导出 OA 办公各类申请表）
const canExport = computed(() => extractRealName(currentUsername.value) === '张海琼')

const leaveApplicants = computed(() => {
  const applicants = new Set(
    allLeaveRecords.value
      .map((r: any) => extractRealName(r.applicant))
      .filter(Boolean)
  )
  return Array.from(applicants).sort()
})

const leaveSubTab = ref(props.subTab || 'applied')

// ===== 知会虚拟行：把「知会给我的」请假记录转成与请假行同结构的虚拟行，注入「我收到的」=====
// 知会与下发彻底分离：知会=仅告知+确认知悉；操作列按 _source 区分，不复用审批/下发按钮
const parseNoticeDetail = (detail: any): any => {
  if (!detail) return {}
  if (typeof detail === 'object') return detail
  try { return JSON.parse(detail) } catch { return {} }
}
const noticeVirtualRows = computed(() =>
  (props.noticeRecords || [])
    .filter((n: any) => n.applicationType === 'leave')
    .map((n: any) => {
      const d = parseNoticeDetail(n.detail)
      return {
        id: 'notice-' + n.id,
        seqNo: n.applicationId,
        application_code: n.applicationId,
        applicant: n.applicant,
        leaveType: d.leaveType || '',
        startDate: d.startDate || '',
        endDate: d.endDate || '',
        days: d.days || '',
        halfDayPeriod: d.halfDayPeriod || '',
        reason: d.reason || '',
        status: '已批准',
        approver: n.notifiedBy,
        submitDate: (n.createdAt || '').substring(0, 10),
        _source: 'notice',
        _notice: n
      }
    })
)
const isNoticeRow = (row: any) => row?._source === 'notice'
const getNoticeStatus = (row: any) => isNoticeRow(row)
  ? (row._notice?.status === '已处理' ? '已处理' : '待处理')
  : ''
// 「我收到的」处理状态统一口径：知会→知会状态；下发→下发状态；
// 待我审批/我参与审批的普通申请→审批中为「待处理」、终态为「已处理」。
const getReceivedProcessStatus = (row: any): string => {
  if (isNoticeRow(row)) return getNoticeStatus(row)
  if (getMyDistribution(row, 'leave')) return getDistributionStatus(row, 'leave')
  const me = extractRealName(currentUsername.value)
  const isMyApproval = extractRealName(row.approver) === me || !!(row.result && row.result.includes(me + ':'))
  if (isMyApproval) return isPending(row) ? '待处理' : '已处理'
  return ''
}

const appliedLeaveCount = computed(() => {
  const base = props.isAdmin ? allLeaveRecords.value : leaveRecords.value
  const applied = base.filter(isMyLeaveApplication)
  return {
    total: applied.length,
    pending: applied.filter(r => isPending(r)).length,
    returned: applied.filter(r => isReturned(r)).length
  }
})
const receivedLeaveCount = computed(() => {
  const base = props.isAdmin ? allLeaveRecords.value : leaveRecords.value
  const received = base.filter((r: any) => !isMyLeaveApplication(r) && isReceivedLeave(r))
  const pending = received.filter(r => isPending(r)).length
  const unread = received.filter(r => isItemDistributedToMe(r, 'leave') && getDistributionStatus(r, 'leave') === '待处理').length
  // 第三路：待我知会（请假类型未处理知会数），与待审批/待处理下发合并为统一红色角标
  const noticePending = noticeVirtualRows.value.filter(r => getNoticeStatus(r) === '待处理').length
  return { total: received.length + noticeVirtualRows.value.length, pendingUnread: pending + unread + noticePending }
})
// 角标只显示待处理数：「我申请的」为已退回待重提，「我收到的」为待审批/未处理下发；无待办时模板直接隐藏
const leaveSubTabs = computed(() => [
  { label: '我申请的', value: 'applied', badge: appliedLeaveCount.value.returned, badgeType: 'red' },
  { label: '我收到的', value: 'received', badge: receivedLeaveCount.value.pendingUnread, badgeType: 'red' }
])

// 向父组件同步徽标口径，用于顶部主页签计数
const leaveBadgePayload = computed(() => ({
  appliedTotal: appliedLeaveCount.value.total,
  appliedReturned: appliedLeaveCount.value.returned,
  receivedTotal: receivedLeaveCount.value.total,
  receivedPendingUnread: receivedLeaveCount.value.pendingUnread
}))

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

const isMyLeaveApplication = (r: any) => extractRealName(r.applicant) === extractRealName(currentUsername.value)

// 张海琼收到的下发统一下沉到「下发管理」页，她的「我收到的」只保留需要自己审批的
const isZhangUser = computed(() => extractRealName(currentUsername.value) === '张海琼')

const isReceivedLeave = (r: any) => {
  const me = extractRealName(currentUsername.value)
  if (extractRealName(r.approver) === me) return true
  if (r.result && r.result.includes(me + ':')) return true
  if (!isZhangUser.value && isItemDistributedToMe(r, 'leave')) return true
  return false
}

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

watch(() => props.subTab, (v: string) => { if (v) leaveSubTab.value = v })

const filteredLeaveRecords = computed(() => {
  let records = props.isAdmin ? allLeaveRecords.value : leaveRecords.value

  if (leaveSubTab.value === 'applied') {
    records = records.filter(isMyLeaveApplication)
  } else if (leaveSubTab.value === 'received') {
    records = records.filter((r: any) => !isMyLeaveApplication(r) && isReceivedLeave(r))
    // 合并我收到的知会虚拟行（与申请行同列表，靠 _source 区分操作列）
    records = [...records, ...noticeVirtualRows.value]
  }

  if (props.searchKeyword) {
    const keyword = props.searchKeyword.toLowerCase()
    records = records.filter((r: any) =>
      r.leaveType?.toLowerCase().includes(keyword) ||
      r.reason?.toLowerCase().includes(keyword) ||
      r.applicant?.toLowerCase().includes(keyword)
    )
  }

  if (props.isAdmin && leaveFilter.value !== 'all') {
    records = records.filter((r: any) => r.status === leaveFilter.value)
  }

  if (props.isAdmin && leavePersonFilter.value !== 'all' && leavePersonFilter.value) {
    records = records.filter((r: any) => extractRealName(r.applicant) === leavePersonFilter.value)
  }

  if (props.isAdmin) {
    if (leaveDateType.value === 'day' && leaveSingleDate.value) {
      const targetDate = new Date(leaveSingleDate.value)
      targetDate.setHours(0, 0, 0, 0)
      const nextDay = new Date(targetDate)
      nextDay.setDate(targetDate.getDate() + 1)
      nextDay.setHours(0, 0, 0, 0)
      records = records.filter((r: any) => {
        const submitDate = new Date(r.submitDate || r.createdAt)
        return submitDate >= targetDate && submitDate < nextDay
      })
    } else if (leaveDateType.value === 'range' && leaveDateRange.value && leaveDateRange.value.length === 2) {
      const startDate = new Date(leaveDateRange.value[0])
      const endDate = new Date(leaveDateRange.value[1])
      endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => {
        const submitDate = new Date(r.submitDate || r.createdAt)
        return submitDate >= startDate && submitDate <= endDate
      })
    } else if (leaveDateType.value === 'month' && leaveMonthDate.value) {
      const monthDate = new Date(leaveMonthDate.value)
      const startDate = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)
      const endDate = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0)
      endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => {
        const submitDate = new Date(r.submitDate || r.createdAt)
        return submitDate >= startDate && submitDate <= endDate
      })
    } else if (leaveDateType.value === 'year' && leaveYearDate.value) {
      const yearDate = new Date(leaveYearDate.value)
      const startDate = new Date(yearDate.getFullYear(), 0, 1)
      const endDate = new Date(yearDate.getFullYear(), 11, 31)
      endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => {
        const submitDate = new Date(r.submitDate || r.createdAt)
        return submitDate >= startDate && submitDate <= endDate
      })
    }
  }

  // 展示顺序：按提交时间倒序（最新申请排第一）；编号 seqNo：按申请先后自然编号
  // （最早创建的申请编号最小=1，最新申请编号最大），与展示顺序相反（#263 体验优化）
  return records
    .slice()
    .sort((a, b) => {
      const da = new Date(a.submitDate || a.createdAt || 0).getTime()
      const db = new Date(b.submitDate || b.createdAt || 0).getTime()
      return db - da
    })
    .map((r, idx, arr) => ({ ...r, seqNo: r.application_code || 'QJ' + String(arr.length - idx).padStart(4, '0') }))
})

const getDistributedUsersForApplication = (applicationId: number, applicationType: string) => {
  const records = props.allDistributedRecords.filter(
    (r: any) => Number(r.applicationId) === Number(applicationId) && r.applicationType === applicationType
  )
  return [...new Set(records.map((r: any) => r.targetUser))]
}

const isDistributed = (row: any, type: string): boolean => {
  return props.allDistributedRecords?.some(
    (r: any) => Number(r.applicationId) === Number(row.id) && r.applicationType === type
  )
}

const loadLeaveRecords = async () => {
  try {
    if (!myDistributedLoaded) await loadMyDistributedRecords()
    const response = await getLeaveApplications()
    if (response.success) {
      leaveRecords.value = response.data
        .filter((item: any) => extractRealName(item.applicant) === extractRealName(currentUsername.value) || extractRealName(item.approver) === extractRealName(currentUsername.value) || (item.result && item.result.includes(extractRealName(currentUsername.value) + ':')) || (!isZhangUser.value && isItemDistributedToMe(item, 'leave')))
        .map((item: any) => ({
          ...item,
          submitDate: item.createdAt?.substring(0, 10) || ''
        }))
    }
  } catch (error) {
    console.error('获取请假记录失败:', error)
  }
}

const loadAllLeaveRecords = async () => {
  try {
    const response = await getLeaveApplications()
    if (response.success) {
      allLeaveRecords.value = response.data.map((item: any) => ({
        ...item,
        submitDate: item.createdAt?.substring(0, 10) || '',
        distributedUsers: []
      }))
      allLeaveRecords.value = allLeaveRecords.value.map((item: any) => ({
        ...item,
        distributedUsers: getDistributedUsersForApplication(item.id, 'leave')
      }))
    }
  } catch (error) {
    console.error('获取所有请假记录失败:', error)
  }
}

const fetchData = async () => {
  await loadMyDistributedRecords()
  await loadLeaveRecords()
  if (props.isAdmin) {
    await loadAllLeaveRecords()
  }
  emit('stat-update')
}

const goToLeaveApply = () => {
  router.push('/oa/leave-apply')
}

const submitLeaveApplication = async () => {
  leaveFormRef.value?.validate(async (valid: boolean) => {
    if (valid) {
      try {
        if (leaveForm.value.durationType === 'halfDay' && !leaveForm.value.halfDayPeriod) {
          ElMessage.warning(softenValidation('请选择上午或下午'))
          return
        }
        const data = {
          applicant: currentUsername.value,
          leaveType: leaveForm.value.leaveType,
          startDate: formatDate(leaveForm.value.startDate),
          endDate: formatDate(leaveForm.value.endDate),
          days: leaveForm.value.days,
          reason: leaveForm.value.reason,
          approver: leaveForm.value.approver,
          halfDayPeriod: leaveForm.value.durationType === 'halfDay'
            ? leaveForm.value.halfDayPeriod
            : (leaveForm.value.durationType === 'custom' && leaveForm.value.endHalfPeriod ? leaveForm.value.endHalfPeriod : null)
        }
        const response = await addLeaveApplication(data)
        if (response.success) {
          ElMessage.success(WARM_COPY.submit.leave)
          leaveDialogVisible.value = false
          await fetchData()
        } else {
          ElMessage.error(response.message || '提交失败')
        }
      } catch (error) {
        console.error('提交请假申请失败:', error)
        ElMessage.error('提交失败')
      }
    }
  })
}

const onLeaveDurationChange = () => {
  if (leaveForm.value.durationType === 'halfDay') {
    leaveForm.value.endDate = leaveForm.value.startDate
    leaveForm.value.days = '0.5'
  } else if (leaveForm.value.durationType === 'fullDay') {
    leaveForm.value.endDate = leaveForm.value.startDate
    calcLeaveDays()
  } else {
    leaveForm.value.endDate = ''
    leaveForm.value.days = ''
  }
  if (leaveForm.value.durationType !== 'halfDay') leaveForm.value.halfDayPeriod = ''
  if (leaveForm.value.durationType !== 'custom') leaveForm.value.endHalfPeriod = ''
}

const onLeaveDateChange = () => {
  if (leaveForm.value.durationType === 'halfDay') {
    leaveForm.value.endDate = leaveForm.value.startDate
    leaveForm.value.days = leaveForm.value.startDate ? '0.5' : ''
  } else if (leaveForm.value.durationType === 'fullDay') {
    leaveForm.value.endDate = leaveForm.value.startDate
    leaveForm.value.days = leaveForm.value.startDate ? '1' : ''
  } else if (leaveForm.value.durationType === 'custom') {
    calcLeaveDays()
  }
  if (leaveForm.value.durationType !== 'halfDay') leaveForm.value.halfDayPeriod = ''
  if (leaveForm.value.durationType !== 'custom') leaveForm.value.endHalfPeriod = ''
}

const calcLeaveDays = () => {
  if (leaveForm.value.startDate && leaveForm.value.endDate) {
    const startD = new Date(leaveForm.value.startDate)
    const endD = new Date(leaveForm.value.endDate)
    let days = Math.ceil((endD.getTime() - startD.getTime()) / (1000 * 60 * 60 * 24)) + 1
    // 自定义时段支持"X天半"：最后半天扣 0.5 天（如 9/7~9/10 + 最后半天下午 = 3.5 天）
    if (leaveForm.value.endHalfPeriod) days -= 0.5
    leaveForm.value.days = days > 0 ? String(days) : ''
  }
}

const handleApprove = (row: any) => {
  emit('approve', row, 'leave')
}

// 撤回/退回/重新提交/删除 显示条件
const isPending = (r: any) => ['审批中', '待审批', '待审核', 'pending'].includes(r.status)
const isReturned = (r: any) => ['已退回', 'returned'].includes(r.status)
const isWithdrawnOrDraft = (r: any) => ['已撤回', '已退回', '草稿', 'withdrawn', 'draft', 'returned'].includes(r.status)
const canApprove = (row: any) => isPending(row) && (props.isAdmin || extractRealName(row.approver) === extractRealName(currentUsername.value))
const canReturn = (row: any) => isPending(row) && (props.isAdmin || extractRealName(row.approver) === extractRealName(currentUsername.value))
const canWithdraw = (row: any) => isPending(row) && !props.isAdmin && extractRealName(row.applicant) === extractRealName(currentUsername.value)
const canResubmitDelete = (row: any) => isWithdrawnOrDraft(row) && (props.isAdmin || extractRealName(row.applicant) === extractRealName(currentUsername.value))

const withdrawLeaveAction = async (row: any) => {
  try {
    await ElMessageBox.confirm(WARM_COPY.withdrawConfirm('请假申请'), '撤回确认', { confirmButtonText: '确定撤回', cancelButtonText: '取消', type: 'warning' })
    const response = await withdrawLeave(row.id)
    if (response?.success) { ElMessage.success(WARM_COPY.withdrawOk); await fetchData() }
    else { ElMessage.error(response?.message || '撤回失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel') { console.error('撤回失败:', error); ElMessage.error('撤回失败') } }
}

const returnLeaveAction = async (row: any) => {
  try {
    const { value } = await ElMessageBox.prompt('写一句退回说明，方便申请人补充～（必填）', '退回申请', { confirmButtonText: '确定退回', cancelButtonText: '取消', inputType: 'textarea', inputValidator: (val: string) => (val && val.trim() ? true : '麻烦写一句退回说明哦～'), type: 'warning' })
    const response = await returnLeave(row.id, value.trim())
    if (response?.success) { ElMessage.success(WARM_COPY.returnOk); await fetchData() }
    else { ElMessage.error(response?.message || '退回失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel' && error?.action !== 'cancel') { console.error('退回失败:', error); ElMessage.error('退回失败') } }
}

const deleteLeaveAction = async (row: any) => {
  try {
    await ElMessageBox.confirm(WARM_COPY.deleteConfirm('请假申请'), '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    const response = await softDeleteLeave(row.id)
    if (response?.success) { ElMessage.success(WARM_COPY.deleteOk); await fetchData() }
    else { ElMessage.error(response?.message || '删除失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel') { console.error('删除失败:', error); ElMessage.error('删除失败') } }
}

const resubmitLeave = (row: any) => { router.push(`/oa/leave-apply?id=${row.id}`) }

const handleDateRangeChange = () => {}

const exportLeaveData = () => {
  const data = filteredLeaveRecords.value
  if (data.length === 0) {
    ElMessage.warning('没有数据可导出')
    return
  }
  let fileName = '请假申请记录'
  if (leaveFilter.value !== 'all') {
    fileName += `_${leaveFilter.value}`
  }
  if (leavePersonFilter.value !== 'all' && leavePersonFilter.value) {
    fileName += `_${leavePersonFilter.value}`
  }
  exportToCSV(
    data,
    fileName,
    ['申请编号', '申请人', '请假类型', '开始日期', '结束日期', '请假天数', '请假原因', '审批状态', '审批人', '提交时间'],
    ['application_code', 'applicant', 'leaveType', 'startDate', 'endDate', 'days', 'reason', 'status', 'approver', 'submitDate']
  )
}

// 打印当前行记录（生成纸质表单并自动触发打印对话框）
const printRow = (row) => {
  if (!row) {
    ElMessage.warning('没有数据可打印')
    return
  }
  const emp = allEmployees.find((e: any) => extractRealName(e.name) === extractRealName(row.applicant))
  const dept = emp?.department || ''
  exportLeaveFormHTML(row, dept, true)
}

onMounted(() => {
  fetchData()
})

// 向父组件回传徽标口径：置于所有 helper(const 箭头)定义之后，避免 setup 期 TDZ 使 emit 抛错整页白屏
watch(() => leaveBadgePayload.value, (v) => emit('update:badge', v), { immediate: true })

defineExpose({ fetchData })
</script>

<style scoped>
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
}
.panel-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.1rem;
  font-weight: 600;
  color: #333;
}
.title-badge {
  font-size: 1.2rem;
}
.header-actions {
  display: flex;
  gap: 0.5rem;
}
.action-btn {
  background: linear-gradient(45deg, #1E5AA8, #87CEEB) !important;
  border: none !important;
  border-radius: 8px !important;
  padding: 0.75rem 1.5rem !important;
  font-weight: 500 !important;
  box-shadow: 0 4px 15px rgba(30, 90, 168, 0.3) !important;
}
.action-btn:hover {
  transform: translateY(-2px) !important;
  box-shadow: 0 6px 20px rgba(30, 90, 168, 0.4) !important;
}
.btn-icon {
  margin-right: 0.25rem;
  font-weight: 700;
}
.export-btn-small {
  background: linear-gradient(45deg, #4CAF50, #8BC34A) !important;
  border: none !important;
}
.list-view {
  background: rgba(255, 255, 255, 0.5);
  border-radius: 12px;
  overflow: hidden;
}
:deep(.el-table) {
  max-height: 380px;
}
:deep(.el-table__body-wrapper) {
  overflow-y: auto;
  max-height: 330px;
}
.id-badge {
  white-space: nowrap; display: inline-block;
  background: rgba(30, 90, 168, 0.1);
  color: #1E5AA8;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  font-size: 0.85rem;
  font-weight: 500;
}
.type-tag {
  display: inline-block;
  padding: 0.25rem 0.75rem;
  border-radius: 20px;
  font-size: 0.8rem;
  font-weight: 500;
}
.type-tag.type-personal {
  background: rgba(255, 152, 0, 0.1);
  color: #FF9800;
  border: 1px solid rgba(255, 152, 0, 0.3);
}
.type-tag.type-sick {
  background: rgba(244, 67, 54, 0.1);
  color: #f44336;
  border: 1px solid rgba(244, 67, 54, 0.3);
}
.type-tag.type-annual {
  background: rgba(76, 175, 80, 0.1);
  color: #4CAF50;
  border: 1px solid rgba(76, 175, 80, 0.3);
}
.type-tag.type-wedding,
.type-tag.type-maternity {
  background: rgba(233, 30, 99, 0.1);
  color: #E91E63;
  border: 1px solid rgba(233, 30, 99, 0.3);
}
.type-tag.type-other,
.type-tag.type-default {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
.days-badge {
  background: rgba(30, 90, 168, 0.1);
  color: #1E5AA8;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  font-size: 0.85rem;
  font-weight: 500;
  white-space: nowrap;
}
:deep(.nowrap-cell .cell) { white-space: nowrap; }
.status-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.75rem;
  border-radius: 20px;
  font-size: 0.8rem;
  font-weight: 500;
}
.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.status-tag.status-pending {
  background: rgba(255, 152, 0, 0.1);
  color: #FF9800;
  border: 1px solid rgba(255, 152, 0, 0.3);
}
.status-tag.status-approved {
  background: rgba(76, 175, 80, 0.1);
  color: #4CAF50;
  border: 1px solid rgba(76, 175, 80, 0.3);
}
/* 知会状态标签：蓝色系，与审批状态区分 */
.status-tag.status-notice,
.card-status.status-notice {
  background: rgba(64, 158, 255, 0.1);
  color: #409EFF;
  border: 1px solid rgba(64, 158, 255, 0.3);
}
.status-tag.status-rejected {
  background: rgba(244, 67, 54, 0.1);
  color: #f44336;
  border: 1px solid rgba(244, 67, 54, 0.3);
}
.status-tag.status-cancelled {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
.status-tag.status-default {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
.action-group {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.action-btn-small {
  background: linear-gradient(45deg, #1E5AA8, #87CEEB) !important;
  border: none !important;
}
.terminate-btn {
  background: linear-gradient(45deg, #f44336, #ff5722) !important;
  border: none !important;
}
.distribute-btn {
  background: linear-gradient(45deg, #4CAF50, #8BC34A) !important;
  border: none !important;
}
.view-btn,
.cancel-btn {
  background: rgba(30, 90, 168, 0.1) !important;
  color: #1E5AA8 !important;
  border: 1px solid rgba(30, 90, 168, 0.3) !important;
}
.card-view {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 1rem;
}
.record-card {
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(30, 90, 168, 0.2);
  border-radius: 12px;
  padding: 1.25rem;
  transition: all 0.3s ease;
}
.record-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 25px rgba(30, 90, 168, 0.15);
  border-color: rgba(30, 90, 168, 0.4);
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid rgba(30, 90, 168, 0.1);
}
.card-id {
  font-size: 0.85rem;
  color: rgba(51, 51, 51, 0.5);
  font-weight: 500;
}
.card-status {
  padding: 0.25rem 0.75rem;
  border-radius: 20px;
  font-size: 0.75rem;
  font-weight: 500;
}
.card-status.status-pending {
  background: rgba(255, 152, 0, 0.1);
  color: #FF9800;
  border: 1px solid rgba(255, 152, 0, 0.3);
}
.card-status.status-approved {
  background: rgba(76, 175, 80, 0.1);
  color: #4CAF50;
  border: 1px solid rgba(76, 175, 80, 0.3);
}
.card-status.status-rejected {
  background: rgba(244, 67, 54, 0.1);
  color: #f44336;
  border: 1px solid rgba(244, 67, 54, 0.3);
}
.card-status.status-cancelled {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
.card-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1rem;
}
.card-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.card-label {
  font-size: 0.85rem;
  color: rgba(51, 51, 51, 0.6);
}
.card-value {
  font-size: 0.9rem;
  color: #333;
  font-weight: 500;
}
.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 0.75rem;
  border-top: 1px solid rgba(30, 90, 168, 0.1);
}
.card-date {
  font-size: 0.8rem;
  color: rgba(51, 51, 51, 0.5);
}
.card-actions {
  display: flex;
  gap: 0.5rem;
}
.distributed-users {
  display: flex;
  align-items: center;
}
.distributed-tag {
  background: linear-gradient(135deg, rgba(30, 90, 168, 0.1), rgba(135, 206, 235, 0.1));
  color: #1E5AA8;
  padding: 0.25rem 0.75rem;
  border-radius: 20px;
  font-size: 0.85rem;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid rgba(30, 90, 168, 0.3);
}
.no-distributed {
  color: #999;
  font-size: 0.9rem;
}

/* 新增弹窗样式 */
.wide-dialog :deep(.el-dialog__body) {
  padding: 0;
}
.dialog-body {
  padding: 20px 24px;
}
.dialog-section {
  margin-bottom: 20px;
}
.section-title {
  font-size: 16px;
  font-weight: 600;
  color: #333;
  margin-bottom: 20px;
  padding-bottom: 12px;
  border-bottom: 2px solid #1E5AA8;
}
.dialog-form .el-form-item {
  margin-bottom: 22px;
}
.days-hint {
  color: #909399;
  font-size: 13px;
  line-height: 32px;
}
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding: 10px 0;
}
.dialog-footer .el-button--primary {
  padding: 12px 32px;
  font-size: 15px;
}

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
</style>
