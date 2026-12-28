<template>
  <div class="tab-panel">
    <div class="panel-header">
      <div class="panel-title">
        <span class="title-badge">✈️</span>
        <span>出差申请管理</span>
      </div>
      <div class="header-actions">
        <template v-if="isAdmin">
          <el-select v-model="businessTripFilter" placeholder="筛选状态" size="default" style="width: 120px; margin-right: 8px;">
            <el-option label="全部" value="all" />
            <el-option label="审批中" value="审批中" />
            <el-option label="已批准" value="已批准" />
            <el-option label="已拒绝" value="已拒绝" />
          </el-select>
        </template>
        <el-button v-if="!isAdmin && !isLiZhiXin" type="primary" @click="goToBusinessTripApply" class="action-btn">
          <span class="btn-icon">+</span>
          发起出差申请
        </el-button>
      </div>
    </div>

    <div class="sub-tabs-row">
      <div class="sub-tabs">
        <button
          v-for="tab in businessTripSubTabs"
          :key="tab.value"
          class="sub-tab-btn"
          :class="{ active: businessTripSubTab === tab.value }"
          @click="businessTripSubTab = tab.value"
        >{{ tab.label }}<span v-if="tab.badge > 0" class="sub-tab-badge" :class="{ 'sub-tab-badge-red': tab.badgeType === 'red' }">{{ tab.badge }}</span></button>
      </div>
    </div>

    <div v-if="viewMode === 'list'" class="list-view">
      <el-table
        :data="filteredBusinessTripRecords"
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
        <el-table-column prop="destination" label="目的地" min-width="150">
          <template #default="{ row }">
            <span class="destination">{{ row.destination }}</span>
          </template>
        </el-table-column>
        <el-table-column label="同行人员" min-width="120">
          <template #default="{ row }">
            <span>{{ row.companion || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="出差意向" min-width="120">
          <template #default="{ row }">
            <span>{{ row.purpose || row.reason || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="days" label="天数" width="100" class-name="nowrap-cell">
          <template #default="{ row }">
            <span class="days-badge">{{ Number(row.days) === Math.floor(Number(row.days)) ? Math.floor(Number(row.days)) + '天' : row.days + '天' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="estimatedCost" label="预估费用" width="120">
          <template #default="{ row }">
            <span class="amount-badge">¥{{ row.estimatedCost }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="审批状态" width="120">
          <template #default="{ row }">
            <span :class="['status-tag', getStatusClass(row.status)]">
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
        <el-table-column label="处理状态" width="100" v-if="businessTripSubTab === 'received'">
          <template #default="{ row }">
            <span v-if="getMyDistribution(row, 'businessTrip')" :class="getDistributionStatus(row, 'businessTrip') === '已处理' ? 'read-status read' : 'read-status unread'">
              {{ getDistributionStatus(row, 'businessTrip') }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="340" fixed="right">
          <template #default="{ row }">
            <div class="action-group">
              <el-button
                v-if="(row.status === '审批中' || row.status === 'pending') && (isAdmin || extractRealName(row.approver) === extractRealName(currentUsername))"
                size="small"
                type="primary"
                @click="handleApprove(row)"
                class="action-btn-small"
              >
                审批
              </el-button>
              <el-tag
                v-if="(row.status === '已批准' || row.status === 'approved') && canDistribute && isDistributed(row, 'businessTrip')"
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
                @click="returnBusinessTripAction(row)"
              >
                退回
              </el-button>
              <el-button
                v-if="canWithdraw(row)"
                size="small"
                @click="withdrawBusinessTripAction(row)"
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
                @click="resubmitBusinessTrip(row)"
              >
                重新提交
              </el-button>
              <el-button
                v-if="canResubmitDelete(row)"
                size="small"
                type="danger"
                @click="deleteBusinessTripAction(row)"
              >
                删除
              </el-button>
              <el-button
                size="small"
                @click="$emit('view-detail', row, 'businessTrip')"
                class="view-btn"
              >
                详情
              </el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <div v-else class="card-view">
      <div class="record-card" v-for="row in filteredBusinessTripRecords" :key="row.id">
        <div class="card-header">
          <span class="card-id">#{{ row.application_code || row.seqNo || row.id }}</span>
          <span :class="['card-status', getStatusClass(row.status)]">{{ getStatusText(row.status) }}<span v-if="row.result && row.result.includes(':') && row.status === '审批中'" class="intermediate-result">({{ row.result }})</span></span>
        </div>
        <div class="card-body">
          <div class="card-row">
            <span class="card-label">申请人</span>
            <span class="card-value">{{ row.applicant || currentUser }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">目的地</span>
            <span class="card-value highlight">{{ row.destination }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">出差天数</span>
            <span class="days-badge">{{ Number(row.days) === Math.floor(Number(row.days)) ? Math.floor(Number(row.days)) + '天' : row.days + '天' }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">预估费用</span>
            <span class="amount-badge">¥{{ row.estimatedCost }}</span>
          </div>
        </div>
        <div class="card-footer">
          <span class="card-date">{{ row.submitDate }}</span>
          <div class="card-actions">
            <el-button
              v-if="(row.status === '审批中' || row.status === 'pending') && (isAdmin || extractRealName(row.approver) === extractRealName(currentUsername))"
              size="small"
              type="primary"
              @click="handleApprove(row)"
            >
              审批
            </el-button>
            <el-tag
              v-if="(row.status === '已批准' || row.status === 'approved') && canDistribute && isDistributed(row, 'businessTrip')"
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
              @click="returnBusinessTripAction(row)"
            >
              退回
            </el-button>
            <el-button
              v-if="canWithdraw(row)"
              size="small"
              @click="withdrawBusinessTripAction(row)"
              :disabled="hasApproverActed(row)"
              :title="hasApproverActed(row) ? '审批人已处理该申请，无法撤回' : ''"
            >
              撤回
            </el-button>
            <el-button
              v-if="canResubmitDelete(row)"
              size="small"
              type="warning"
              @click="resubmitBusinessTrip(row)"
            >
              重新提交
            </el-button>
            <el-button
              v-if="canResubmitDelete(row)"
              size="small"
              type="danger"
              @click="deleteBusinessTripAction(row)"
            >
              删除
            </el-button>
            <el-button
              v-if="businessTripSubTab === 'received' && getMyDistribution(row, 'businessTrip') && getDistributionStatus(row, 'businessTrip') === '待处理'"
              size="small"
              type="primary"
              @click="toggleRecordRead(row, 'businessTrip')"
            >
              标为已处理
            </el-button>
            <el-tag
              v-if="businessTripSubTab === 'received' && getMyDistribution(row, 'businessTrip') && getDistributionStatus(row, 'businessTrip') === '已处理'"
              type="success"
              size="small"
              effect="plain"
            >
              已处理
            </el-tag>
            <el-button size="small" @click="$emit('view-detail', row, 'businessTrip')">详情</el-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { WARM_COPY, softenValidation } from '../utils/warmUi'
import {
  getBusinessTrips,
  getDistributedRecords,
  markDistributedRead,
  updateBusinessTrip,
  withdrawBusinessTrip,
  returnBusinessTrip,
  softDeleteBusinessTrip
} from '../services/api'
import {
  extractRealName,
  formatDate,
  getStatusClass,
  getStatusText,
  getTripTypeClass,
  exportToCSV,
  exportSingleRow,
  exportBusinessTripFormHTML,
  hasApproverActed
} from '../utils/oaWorkflowUtils'

const router = useRouter()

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
  'distribute': [row: any, type: string]
  'view-detail': [row: any, type: string]
}>()

const businessTripFilter = ref('all')
const businessTripSubTab = ref(props.subTab || 'applied')
const appliedBusinessTripCount = computed(() => {
  const base = props.isAdmin ? allBusinessTripRecords.value : businessTripRecords.value
  const applied = base.filter(isMyBusinessTripApplication)
  return { total: applied.length, pending: applied.filter(r => isPending(r)).length, returned: applied.filter(r => isReturned(r)).length }
})
const receivedBusinessTripCount = computed(() => {
  const base = props.isAdmin ? allBusinessTripRecords.value : businessTripRecords.value
  const received = base.filter((r: any) => !isMyBusinessTripApplication(r) && isReceivedBusinessTrip(r))
  const pending = received.filter(r => isPending(r)).length
  const unread = received.filter(r => isItemDistributedToMe(r, 'businessTrip') && getDistributionStatus(r, 'businessTrip') === '待处理').length
  return { total: received.length, pendingUnread: pending + unread }
})
// 角标只显示待处理数，无待办时模板直接隐藏，不再用总数占位
const businessTripSubTabs = computed(() => [
  { label: '我申请的', value: 'applied', badge: appliedBusinessTripCount.value.pending, badgeType: 'red' },
  { label: '我收到的', value: 'received', badge: receivedBusinessTripCount.value.pendingUnread, badgeType: 'red' }
])
const businessTripRecords = ref<any[]>([])
const allBusinessTripRecords = ref<any[]>([])

const currentUsername = computed(() => {
  return localStorage.getItem('username') || '当前用户'
})

const isLiZhiXin = computed(() => extractRealName(currentUsername.value) === '李智鑫')

// 导出按钮仅张海琼可见（财务总监负责导出 OA 办公各类申请表）
const canExport = computed(() => extractRealName(currentUsername.value) === '张海琼')

const isMyBusinessTripApplication = (r: any) => {
  return extractRealName(r.applicant) === extractRealName(currentUsername.value)
}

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

// 张海琼收到的下发统一下沉到「下发管理」页，她的「我收到的」只保留需要自己审批的
const isZhangUser = computed(() => extractRealName(currentUsername.value) === '张海琼')

const isReceivedBusinessTrip = (r: any) => {
  const me = extractRealName(currentUsername.value)
  if (extractRealName(r.approver) === me) return true
  if (r.result && r.result.includes(me + ':')) return true
  if (!isZhangUser.value && isItemDistributedToMe(r, 'businessTrip')) return true
  return false
}

watch(() => props.subTab, (v: string) => { if (v) businessTripSubTab.value = v })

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

const filteredBusinessTripRecords = computed(() => {
  let records = props.isAdmin ? allBusinessTripRecords.value : businessTripRecords.value

  if (businessTripSubTab.value === 'applied') {
    records = records.filter(isMyBusinessTripApplication)
  } else if (businessTripSubTab.value === 'received') {
    records = records.filter((r: any) => !isMyBusinessTripApplication(r) && isReceivedBusinessTrip(r))
  }

  if (props.searchKeyword) {
    const keyword = props.searchKeyword.toLowerCase()
    records = records.filter((r: any) =>
      r.destination?.toLowerCase().includes(keyword) ||
      r.applicant?.toLowerCase().includes(keyword)
    )
  }

  if (props.isAdmin && businessTripFilter.value !== 'all') {
    const statusMap: Record<string, string[]> = {
      '审批中': ['审批中', 'pending'],
      '已批准': ['已批准', 'approved'],
      '已拒绝': ['已拒绝', 'rejected']
    }
    const statusValues = statusMap[businessTripFilter.value] || [businessTripFilter.value]
    records = records.filter((r: any) => statusValues.includes(r.status))
  }

  // 申请编号统一：按提交时间倒序展示，seqNo 按申请先后自然编号（最早=1），与 LeavePanel 一致
  return records
    .slice()
    .sort((a, b) => {
      const da = new Date(a.submitDate || a.createdAt || 0).getTime()
      const db = new Date(b.submitDate || b.createdAt || 0).getTime()
      return db - da
    })
    .map((r, idx, arr) => ({ ...r, seqNo: r.application_code || 'CC' + String(arr.length - idx).padStart(4, '0') }))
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

const loadBusinessTripRecords = async () => {
  try {
    if (!myDistributedLoaded) await loadMyDistributedRecords()
    const response = await getBusinessTrips({ pageSize: 9999 })
    if (response.success && response.data && response.data.list) {
      const me = extractRealName(currentUsername.value)
      const filteredData = response.data.list.filter((item: any) => {
        // comment 字段："陈东: 意见\n---\n李智鑫: 意见" 中包含操作过的审批人
        let inComment = false
        try {
          if (item.comment) {
            inComment = String(item.comment).split('\n---\n').some((seg: string) => {
              const idx = seg.indexOf(':')
              return idx > 0 && extractRealName(seg.substring(0, idx).trim()) === me
            })
          }
        } catch {}
        // 审批历史中包含当前用户
        let inHistory = false
        try {
          const ah = item.approval_history
          if (ah) {
            const list = typeof ah === 'string' ? JSON.parse(ah) : ah
            if (Array.isArray(list)) {
              inHistory = list.some((h: any) => extractRealName(h.approverName || h.approver_name || h.approver || '') === me)
            }
          }
        } catch {}
        return extractRealName(item.applicant_name || item.applicant) === me ||
          extractRealName(item.approver) === me ||
          (item.result && item.result.includes(me + ':')) ||
          inComment ||
          inHistory ||
          (!isZhangUser.value && isItemDistributedToMe(item, 'businessTrip'))
      })
      businessTripRecords.value = filteredData.map((item: any) => {
        let destination = item.destination ? String(item.destination) : ''
        try {
          if (destination.includes('?') && destination.length > 1) {
            destination = decodeURIComponent(escape(destination))
          }
        } catch (e) {
          console.error('编码转换失败:', e)
        }
        if (destination.includes('????') || /^\?+$/.test(destination)) {
          destination = '未知目的地'
        }
        return {
          ...item,
          applicant: item.applicant_name,
          destination: destination,
          companion: (() => { try { const d = item.accompany_persons || item.accompanyPersons || ''; const p = typeof d === 'string' ? JSON.parse(d) : d; if (Array.isArray(p)) return p.map((id: any) => { const e = props.allEmployees.find((x: any) => String(x.id) === String(id)); return e ? extractRealName(e.name) : String(id) }).join('、'); return String(d) } catch { return '' } })(),
          purpose: item.purpose || item.reason || '',
          startDate: item.start_date || item.startDate || '',
          endDate: item.end_date || item.endDate || '',
          submitDate: item.created_at?.substring(0, 10) || '',
          estimatedCost: item.estimated_cost || item.estimatedCost || 0,
          approver: item.approver || '',
          distributedUsers: getDistributedUsersForApplication(item.id, 'businessTrip')
        }
      }).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    }
  } catch (error) {
    console.error('获取出差记录失败:', error)
  }
}

const loadAllBusinessTripRecords = async () => {
  try {
    const response = await getBusinessTrips({ pageSize: 9999 })
    if (response.success && response.data && response.data.list) {
      allBusinessTripRecords.value = response.data.list.map((item: any) => {
        let destination = item.destination ? String(item.destination) : ''
        try {
          if (destination.includes('?') && destination.length > 1) {
            destination = decodeURIComponent(escape(destination))
          }
        } catch (e) {
          console.error('编码转换失败:', e)
        }
        if (destination.includes('????') || /^\?+$/.test(destination)) {
          destination = '未知目的地'
        }
        return {
          ...item,
          applicant: item.applicant_name,
          destination: destination,
          companion: (() => { try { const d = item.accompany_persons || item.accompanyPersons || ''; const p = typeof d === 'string' ? JSON.parse(d) : d; if (Array.isArray(p)) return p.map((id: any) => { const e = props.allEmployees.find((x: any) => String(x.id) === String(id)); return e ? extractRealName(e.name) : String(id) }).join('、'); return String(d) } catch { return '' } })(),
          purpose: item.purpose || item.reason || '',
          startDate: item.start_date || item.startDate || '',
          endDate: item.end_date || item.endDate || '',
          submitDate: item.created_at?.substring(0, 10) || '',
          estimatedCost: item.estimated_cost || item.estimatedCost || 0,
          distributedUsers: [],
          approver: item.approver || ''
        }
      }).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
      allBusinessTripRecords.value = allBusinessTripRecords.value.map((item: any) => ({
        ...item,
        distributedUsers: getDistributedUsersForApplication(item.id, 'businessTrip')
      }))
    }
  } catch (error) {
    console.error('获取所有出差记录失败:', error)
  }
}

const fetchData = async () => {
  await loadMyDistributedRecords()
  await loadBusinessTripRecords()
  if (props.isAdmin) {
    await loadAllBusinessTripRecords()
  }
  emit('stat-update')
}

const handleApprove = (row: any) => {
  emit('approve', row, 'businessTrip')
}

// 撤回/退回/重新提交/删除 显示条件
const isPending = (r: any) => ['审批中', '待审批', '待审核', 'pending'].includes(r.status)
const isReturned = (r: any) => ['已退回', 'returned'].includes(r.status)
const isWithdrawnOrDraft = (r: any) => ['已撤回', '已退回', '草稿', 'withdrawn', 'draft', 'returned'].includes(r.status)
const canApprove = (row: any) => isPending(row) && (props.isAdmin || extractRealName(row.approver) === extractRealName(currentUsername.value))
const canReturn = (row: any) => isPending(row) && (props.isAdmin || extractRealName(row.approver) === extractRealName(currentUsername.value))
const canWithdraw = (row: any) => isPending(row) && !props.isAdmin && extractRealName(row.applicant_name || row.applicant) === extractRealName(currentUsername.value)
const canResubmitDelete = (row: any) => isWithdrawnOrDraft(row) && (props.isAdmin || extractRealName(row.applicant_name || row.applicant) === extractRealName(currentUsername.value))

const withdrawBusinessTripAction = async (row: any) => {
  try {
    await ElMessageBox.confirm(WARM_COPY.withdrawConfirm('出差申请'), '撤回确认', { confirmButtonText: '确定撤回', cancelButtonText: '取消', type: 'warning' })
    const response = await withdrawBusinessTrip(row.id)
    if (response?.success) { ElMessage.success(WARM_COPY.withdrawOk); await fetchData() }
    else { ElMessage.error(response?.message || '撤回失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel') { console.error('撤回失败:', error); ElMessage.error('撤回失败') } }
}

const returnBusinessTripAction = async (row: any) => {
  try {
    const { value } = await ElMessageBox.prompt('写一句退回说明，方便申请人补充～（必填）', '退回申请', { confirmButtonText: '确定退回', cancelButtonText: '取消', inputType: 'textarea', inputValidator: (val: string) => (val && val.trim() ? true : '麻烦写一句退回说明哦～'), type: 'warning' })
    const response = await returnBusinessTrip(row.id, value.trim())
    if (response?.success) { ElMessage.success(WARM_COPY.returnOk); await fetchData() }
    else { ElMessage.error(response?.message || '退回失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel' && error?.action !== 'cancel') { console.error('退回失败:', error); ElMessage.error('退回失败') } }
}

const deleteBusinessTripAction = async (row: any) => {
  try {
    await ElMessageBox.confirm(WARM_COPY.deleteConfirm('出差申请'), '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    const response = await softDeleteBusinessTrip(row.id)
    if (response?.success) { ElMessage.success(WARM_COPY.deleteOk); await fetchData() }
    else { ElMessage.error(response?.message || '删除失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel') { console.error('删除失败:', error); ElMessage.error('删除失败') } }
}

const resubmitBusinessTrip = (row: any) => { router.push(`/oa/business-trip?id=${row.id}`) }

const goToBusinessTripApply = () => {
  router.push('/oa/business-trip')
}

const exportBusinessTripData = () => {
  const data = filteredBusinessTripRecords.value
  if (data.length === 0) {
    ElMessage.warning('没有数据可导出')
    return
  }
  let fileName = '出差申请记录'
  if (businessTripFilter.value !== 'all') {
    fileName += `_${businessTripFilter.value}`
  }
  exportToCSV(
    data,
    fileName,
    ['申请编号', '申请人', '目的地', '出差天数', '预估费用', '审批状态', '提交时间'],
    ['application_code', 'applicant', 'destination', 'days', 'estimatedCost', 'status', 'submitDate']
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
  exportBusinessTripFormHTML(row, dept, allEmployees, true)
}

const businessTripBadgePayload = computed(() => ({
  appliedTotal: appliedBusinessTripCount.value.total,
  appliedReturned: appliedBusinessTripCount.value.returned,
  receivedTotal: receivedBusinessTripCount.value.total,
  receivedPendingUnread: receivedBusinessTripCount.value.pendingUnread
}))
watch(() => businessTripBadgePayload.value, (v) => emit('update:badge', v), { immediate: true })

onMounted(() => {
  fetchData()
})

defineExpose({ fetchData })
</script>

<style scoped>
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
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
.type-tag.type-domestic {
  background: rgba(76, 175, 80, 0.1);
  color: #4CAF50;
  border: 1px solid rgba(76, 175, 80, 0.3);
}
.type-tag.type-international {
  background: rgba(33, 150, 243, 0.1);
  color: #2196F3;
  border: 1px solid rgba(33, 150, 243, 0.3);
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
.amount-badge {
  background: linear-gradient(135deg, rgba(76, 175, 80, 0.1), rgba(139, 195, 74, 0.1));
  color: #4CAF50;
  padding: 0.25rem 0.75rem;
  border-radius: 4px;
  font-size: 0.9rem;
  font-weight: 600;
}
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
  gap: 0.5rem;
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
.card-value.highlight {
  color: #1E5AA8;
  font-weight: 600;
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
.destination {
  color: #333;
  font-weight: 500;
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
</style>
