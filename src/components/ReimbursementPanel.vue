<template>
  <div class="tab-panel">
    <div class="panel-header">
      <div class="panel-title">
        <span class="title-badge">💰</span>
        <span>报销申请管理</span>
      </div>
      <div class="header-actions">
        <template v-if="isAdmin">
          <el-select v-model="reimbursementFilter" placeholder="筛选状态" size="default" style="width: 120px; margin-right: 8px;">
            <el-option label="全部" value="all" />
            <el-option label="审批中" value="审批中" />
            <el-option label="已批准" value="已批准" />
            <el-option label="已拒绝" value="已拒绝" />
            <el-option label="已撤回" value="已撤回" />
            <el-option label="已退回" value="已退回" />
          </el-select>
          <el-select v-model="reimbursementPersonFilter" placeholder="筛选人员" size="default" style="width: 140px; margin-right: 8px;" clearable filterable>
            <el-option label="全部人员" value="all" />
            <el-option v-for="person in reimbursementApplicants" :key="person" :label="person" :value="person" />
          </el-select>
          <el-select v-model="reimbursementDateType" placeholder="选择日期类型" size="default" style="width: 100px; margin-right: 8px;">
            <el-option label="按天" value="day" />
            <el-option label="按区间" value="range" />
            <el-option label="按月" value="month" />
            <el-option label="按年" value="year" />
          </el-select>
          <template v-if="reimbursementDateType === 'day'">
            <el-date-picker
              v-model="reimbursementSingleDate"
              type="date"
              placeholder="选择日期"
              size="default"
              style="width: 140px; margin-right: 8px;"
              @change="handleDateRangeChange"
            />
          </template>
          <template v-else-if="reimbursementDateType === 'range'">
            <el-date-picker
              v-model="reimbursementDateRange"
              type="daterange"
              range-separator="至"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              size="default"
              style="width: 200px; margin-right: 8px;"
              @change="handleDateRangeChange"
            />
          </template>
          <template v-else-if="reimbursementDateType === 'month'">
            <el-date-picker
              v-model="reimbursementMonthDate"
              type="month"
              placeholder="选择月份"
              size="default"
              style="width: 140px; margin-right: 8px;"
              @change="handleDateRangeChange"
            />
          </template>
          <template v-else-if="reimbursementDateType === 'year'">
            <el-date-picker
              v-model="reimbursementYearDate"
              type="year"
              placeholder="选择年份"
              size="default"
              style="width: 140px; margin-right: 8px;"
              @change="handleDateRangeChange"
            />
          </template>
        </template>
        <el-button v-if="!isAdmin && !isLiZhiXin" type="primary" @click="goToReimbursementApply" class="action-btn">
          <span class="btn-icon">+</span>
          发起报销申请
        </el-button>
      </div>
    </div>

    <div class="sub-tabs-row">
      <div class="sub-tabs">
        <button
          v-for="tab in reimbursementSubTabs"
          :key="tab.value"
          class="sub-tab-btn"
          :class="{ active: reimbursementSubTab === tab.value }"
          @click="reimbursementSubTab = tab.value"
        >{{ tab.label }}<span v-if="tab.badge > 0" class="sub-tab-badge" :class="{ 'sub-tab-badge-red': tab.badgeType === 'red' }">{{ tab.badge }}</span></button>
      </div>
    </div>

    <div v-if="viewMode === 'list'" class="list-view">
      <el-table
        :data="filteredReimbursementRecords"
        style="width: 100%"
        :header-cell-style="{ background: '#f5f7fa', color: '#606266' }"
        stripe
        fit
      >
        <el-table-column prop="application_code" label="报销编号" width="140" class-name="nowrap-cell">
          <template #default="{ row }">
            <span class="id-badge">#{{ row.application_code || row.seqNo || row.id }}</span>
          </template>
        </el-table-column>
        <el-table-column label="申请人">
          <template #default="{ row }">
            {{ extractRealName(row.applicant) }}
          </template>
        </el-table-column>
        <el-table-column prop="reimburseType" label="报销类型" min-width="90" class-name="nowrap-cell">
          <template #default="{ row }">
            <span class="type-tag" :class="getReimburseTypeClass(row.reimburseType)">
              {{ row.reimburseType }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="amount" label="合计金额" min-width="105" class-name="nowrap-cell">
          <template #default="{ row }">
            <span class="amount-badge">¥{{ row.amount }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="reimburseDate" label="报销日期" width="120" class-name="nowrap-cell"></el-table-column>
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
          <template #default="{ row }">
            {{ displayApproverName(row.approver) }}
          </template>
        </el-table-column>
        <el-table-column label="处理状态" width="100" v-if="reimbursementSubTab === 'received'">
          <template #default="{ row }">
            <span v-if="getMyDistribution(row, 'reimbursement')" :class="getDistributionStatus(row, 'reimbursement') === '已处理' ? 'read-status read' : 'read-status unread'">
              {{ getDistributionStatus(row, 'reimbursement') }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="180" fixed="right">
          <template #default="{ row }">
            <div class="action-group">
              <el-button v-if="canApprove(row)" size="small" @click="handleApprove(row)" class="op-fill-primary">
                审批
              </el-button>
              <el-tag
                v-if="row.status === '已批准' && canDistribute && isDistributed(row, 'reimbursement')"
                type="warning"
                size="small"
                effect="plain"
              >
                已下发
              </el-tag>
              <el-button v-if="canReturn(row)" size="small" @click="returnReimbursementAction(row)" class="op-fill-warn">
                退回
              </el-button>
              <el-button v-if="canWithdraw(row)" size="small" @click="withdrawReimbursementAction(row)" :disabled="hasApproverActed(row)" :title="hasApproverActed(row) ? '审批人已处理该申请，无法撤回' : ''" class="op-fill-warn">
                撤回
              </el-button>
              <el-button v-if="canResubmitDelete(row)" size="small" @click="resubmitReimbursement(row)" class="op-fill-primary">
                重新提交
              </el-button>
              <el-button v-if="canResubmitDelete(row)" size="small" @click="deleteReimbursementAction(row)" class="op-fill-danger">
                删除
              </el-button>
              <el-button size="small" @click="$emit('view-detail', row, 'reimbursement')" class="op-fill-view">
                详情
              </el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <div v-else class="card-view">
      <div class="record-card" v-for="row in filteredReimbursementRecords" :key="row.id">
        <div class="card-header">
          <span class="card-id">#{{ row.application_code || row.seqNo || row.id }}</span>
          <ApprovalStatusCell :status="row.status" :result="row.result" />
        </div>
        <div class="card-body">
          <div class="card-row">
            <span class="card-label">申请人</span>
            <span class="card-value">{{ row.applicant || currentUser }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">报销类型</span>
            <span class="type-tag" :class="getReimburseTypeClass(row.reimburseType)">{{ row.reimburseType }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">合计金额</span>
            <span class="amount-badge">¥{{ row.amount }}</span>
          </div>
          <div class="card-row">
            <span class="card-label">报销日期</span>
            <span class="card-value">{{ row.reimburseDate }}</span>
          </div>
        </div>
        <div class="card-footer">
          <span class="card-date">{{ row.submitDate }}</span>
          <div class="card-actions">
            <el-button
              v-if="canApprove(row)"
              size="small"
              type="primary"
              @click="handleApprove(row)"
            >
              审批
            </el-button>
            <el-tag v-if="row.status === '已批准' && canDistribute && isDistributed(row, 'reimbursement')" type="warning" size="small" effect="plain" style="margin-right:6px;">已下发</el-tag>
            <el-button v-if="canReturn(row)" size="small" type="warning" @click="returnReimbursementAction(row)">退回</el-button>
            <el-button v-if="canWithdraw(row)" size="small" @click="withdrawReimbursementAction(row)" :disabled="hasApproverActed(row)" :title="hasApproverActed(row) ? '审批人已处理该申请，无法撤回' : ''">撤回</el-button>
            <el-button v-if="canResubmitDelete(row)" size="small" type="warning" @click="resubmitReimbursement(row)">重新提交</el-button>
            <el-button v-if="canResubmitDelete(row)" size="small" type="danger" @click="deleteReimbursementAction(row)">删除</el-button>
            <el-button
              v-if="reimbursementSubTab === 'received' && getMyDistribution(row, 'reimbursement') && getDistributionStatus(row, 'reimbursement') === '待处理'"
              size="small"
              type="primary"
              @click="toggleRecordRead(row, 'reimbursement')"
            >
              标为已处理
            </el-button>
            <el-tag
              v-if="reimbursementSubTab === 'received' && getMyDistribution(row, 'reimbursement') && getDistributionStatus(row, 'reimbursement') === '已处理'"
              type="success"
              size="small"
              effect="plain"
            >
              已处理
            </el-tag>
            <el-button size="small" @click="$emit('view-detail', row, 'reimbursement')">详情</el-button>
          </div>
        </div>
      </div>
    </div>

    <el-dialog v-model="reimbursementDialogVisible" title="报销申请" width="850px" class="wide-dialog" :modal="false">
      <div class="dialog-body">
        <div class="dialog-section">
          <div class="section-title">💰 报销信息</div>
          <el-form :model="reimbursementForm" :rules="reimbursementRules" ref="reimbursementFormRef" label-width="100px" class="dialog-form">
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="报销类型" prop="reimburseType">
                  <el-select v-model="reimbursementForm.reimburseType" placeholder="请选择" style="width: 100%">
                    <el-option label="差旅费" value="差旅费"></el-option>
                    <el-option label="办公用品" value="办公用品"></el-option>
                    <el-option label="餐饮费" value="餐饮费"></el-option>
                    <el-option label="交通费" value="交通费"></el-option>
                    <el-option label="其他" value="其他"></el-option>
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="报销日期" prop="reimburseDate">
                  <el-date-picker v-model="reimbursementForm.reimburseDate" type="date" placeholder="选择日期" style="width: 100%"></el-date-picker>
                </el-form-item>
              </el-col>
            </el-row>
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="审批人">
                  <el-select v-model="reimbursementForm.approver" placeholder="请选择" style="width: 100%">
                    <el-option v-for="employee in approverEmployees" :key="employee.name" :label="employee.name" :value="employee.name" />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="报销事由" prop="reason">
              <el-input v-model="reimbursementForm.reason" type="textarea" :rows="4" placeholder="请输入报销事由" maxlength="500" show-word-limit></el-input>
            </el-form-item>
            <template v-if="isTravelReimbursement">
            <el-divider content-position="left">出差明细（差旅费填写）</el-divider>
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="项目名称">
                  <el-input v-model="reimbursementForm.detail.projectName" placeholder="请输入项目名称"></el-input>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="人　数">
                  <el-input v-model.number="reimbursementForm.detail.peopleCount" type="number" placeholder="人数" :min="1"></el-input>
                </el-form-item>
              </el-col>
            </el-row>
            <el-divider content-position="left">行程安排（可添加多段行程）</el-divider>
            <div v-for="(segment, index) in reimbursementForm.detail.segments" :key="index" class="segment-card">
              <div class="segment-header">
                <span class="segment-title">第 {{ index + 1 }} 段</span>
                <el-button
                  v-if="reimbursementForm.detail.segments.length > 1"
                  type="danger"
                  size="small"
                  plain
                  @click="reimbursementForm.detail.segments.splice(index, 1)"
                >
                  删除
                </el-button>
              </div>
              <el-row :gutter="24">
                <el-col :span="12">
                  <el-form-item label="出发日期">
                    <el-date-picker v-model="segment.departureDate" type="date" placeholder="选择出发日期" style="width: 100%" value-format="YYYY-MM-DD" @change="calcReimbursementSegmentDays(segment)"></el-date-picker>
                  </el-form-item>
                </el-col>
                <el-col :span="12" v-if="segment.durationType === 'custom'">
                  <el-form-item label="到达日期">
                    <el-date-picker v-model="segment.arrivalDate" type="date" placeholder="选择到达日期" style="width: 100%" value-format="YYYY-MM-DD" :disabled-date="(time) => disabledReimbursementEndDate(time, segment)" @change="calcReimbursementSegmentDays(segment)"></el-date-picker>
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="24">
                <el-col :span="12">
                  <el-form-item label="出差时长">
                    <el-radio-group v-model="segment.durationType" @change="calcReimbursementSegmentDays(segment)">
                      <el-radio label="halfDay">半天 (0.5天)</el-radio>
                      <el-radio label="fullDay">一天 (1天)</el-radio>
                      <el-radio label="custom">自定义</el-radio>
                    </el-radio-group>
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="出发地点">
                    <el-input v-model="segment.departureLocation" placeholder="出发地点"></el-input>
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="24" v-if="segment.durationType === 'halfDay'">
                <el-col :span="12">
                  <el-form-item label="上午/下午">
                    <el-radio-group v-model="segment.halfDayPeriod">
                      <el-radio label="上午">上午</el-radio>
                      <el-radio label="下午">下午</el-radio>
                    </el-radio-group>
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="24" v-if="segment.durationType === 'custom'">
                <el-col :span="24">
                  <el-form-item label="半天日期">
                    <HalfDayDateSelector
                      v-model="segment.halfDayDates"
                      :start-date="toISODate(segment.departureDate)"
                      :end-date="toISODate(segment.arrivalDate)"
                      @change="calcReimbursementSegmentDays(segment)"
                    />
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="24">
                <el-col :span="8">
                  <el-form-item label="到达地点">
                    <el-input v-model="segment.arrivalLocation" placeholder="到达地点"></el-input>
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="交通工具">
                    <el-select v-model="segment.transport" placeholder="请选择" style="width: 100%">
                      <el-option label="火车" value="火车" />
                      <el-option label="高铁" value="高铁" />
                      <el-option label="飞机" value="飞机" />
                      <el-option label="汽车" value="汽车" />
                      <el-option label="公司车" value="公司车" />
                      <el-option label="其他" value="其他" />
                    </el-select>
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="交通金额">
                    <el-input v-model.number="segment.transportAmount" type="number" placeholder="金额"><template #prefix>¥</template></el-input>
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="24">
                <el-col :span="12">
                  <el-form-item label="天数">
                    <el-input :model-value="String(segment.days)" disabled><template #append>天</template></el-input>
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="补助标准">
                    <el-input v-model.number="segment.allowanceStandard" type="number" placeholder="元/天" @change="calcReimbursementSegmentDays(segment)"><template #prefix>¥</template></el-input>
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="24">
                <el-col :span="8">
                  <el-form-item label="补助金额">
                    <el-input :model-value="segment.allowanceAmount ? Number(segment.allowanceAmount).toFixed(2) : ''" readonly><template #prefix>¥</template><template #append>自动</template></el-input>
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="住宿费用">
                    <el-input v-model.number="segment.lodgingAmount" type="number" placeholder="金额"><template #prefix>¥</template></el-input>
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="市内交通">
                    <el-input v-model.number="segment.localTransportAmount" type="number" placeholder="金额"><template #prefix>¥</template></el-input>
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="24">
                <el-col :span="24">
                  <div class="other-fees-block">
                    <div class="other-fees-title">
                      <span>其他费用（一段行程可填写多项）</span>
                      <el-button type="primary" link size="small" @click="addPanelOtherFee(segment)">＋ 添加一项费用</el-button>
                    </div>
                    <div v-for="(fee, feeIdx) in segment.otherFees" :key="feeIdx" class="other-fee-row">
                      <el-select v-model="fee.type" filterable clearable placeholder="请选择或搜索费用类型" style="width:220px">
                        <el-option-group v-for="group in REIMBURSEMENT_FEE_TYPE_GROUPS" :key="group.label" :label="group.label">
                          <el-option v-for="type in group.options" :key="type" :label="type" :value="type" />
                        </el-option-group>
                      </el-select>
                      <el-input v-model.number="fee.amount" type="number" placeholder="金额" style="width:130px"><template #prefix>¥</template></el-input>
                      <el-input v-if="fee.type === REIMBURSEMENT_OTHER_FEE_TYPE" v-model="fee.note" placeholder="请写明具体费用内容，便于财务审核" style="flex:1" />
                      <el-button type="danger" text size="small" @click="removePanelOtherFee(segment, feeIdx)">删除</el-button>
                    </div>
                    <div v-if="segment.otherFees.length === 0" class="other-fees-empty">暂无其他费用，点击右上角添加</div>
                  </div>
                </el-col>
              </el-row>
            </div>
            <el-form-item>
              <el-button type="primary" plain @click="reimbursementForm.detail.segments.push(createReimbursementSegment())">＋ 添加行程</el-button>
            </el-form-item>
            </template>
            <el-divider content-position="left">资金信息</el-divider>
            <el-row :gutter="24">
              <el-col :span="12">
                <el-form-item label="预借金额">
                  <el-input v-model.number="reimbursementForm.detail.preBorrowedAmount" type="number" placeholder="请输入已预借金额"><template #prefix>¥</template></el-input>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="退/补金额">
                  <el-input v-model.number="reimbursementForm.detail.refundAmount" type="number" placeholder="请输入退/补金额"><template #prefix>¥</template></el-input>
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item v-if="isTravelReimbursement" label="合计金额">
              <el-input :model-value="reimbursementTotalAmountText" readonly><template #prefix>¥</template><template #append>自动计算</template></el-input>
            </el-form-item>
            <el-form-item v-else label="报销金额" prop="detail.directAmount">
              <el-input v-model.number="reimbursementForm.detail.directAmount" type="number" placeholder="请输入本次报销金额" :min="0"><template #prefix>¥</template></el-input>
            </el-form-item>
          </el-form>
        </div>
      </div>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="reimbursementDialogVisible = false">取消</el-button>
          <el-button type="primary" size="large" @click="submitReimbursementApplication">提交申请</el-button>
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
import {
  getReimbursements,
  getDistributedRecords,
  markDistributedRead,
  addReimbursement,
  updateReimbursement,
  withdrawReimbursement,
  returnReimbursement,
  softDeleteReimbursement
} from '../services/api'
import {
  extractRealName,
  formatDate,
  getStatusClass,
  getStatusText,
  getReimburseTypeClass,
  exportToCSV,
  exportSingleRow,
  exportReimbursementFormHTML,
  hasApproverActed,
  REIMBURSEMENT_FEE_TYPE_GROUPS,
  REIMBURSEMENT_OTHER_FEE_TYPE
} from '../utils/oaWorkflowUtils'
import ApprovalStatusCell from './ApprovalStatusCell.vue'
import { cnTextRule, cnNameRule, mobileRule, amountRule, codeRule } from '../utils/fieldValidators'
import HalfDayDateSelector from './HalfDayDateSelector.vue'
import { calcDaysWithHalf, lastHalfPeriod, toISODate } from '../utils/halfDayDates'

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

const reimbursementFilter = ref('all')
const reimbursementPersonFilter = ref('all')
const reimbursementDateType = ref('range')
const reimbursementDateRange = ref([])
const reimbursementSingleDate = ref(null)
const reimbursementMonthDate = ref(null)
const reimbursementYearDate = ref(null)
const reimbursementDialogVisible = ref(false)
const reimbursementRecords = ref<any[]>([])
const allReimbursementRecords = ref<any[]>([])

const createReimbursementSegment = () => ({
  departureDate: '',
  departureLocation: '',
  durationType: 'fullDay',
  halfDayPeriod: '',
  halfDayDates: [] as any[],
  arrivalDate: '',
  arrivalLocation: '',
  transport: '',
  transportAmount: 0,
  days: 0,
  allowanceStandard: 0,
  allowanceAmount: 0,
  lodgingAmount: 0,
  localTransportAmount: 0,
  otherFees: [] as { type: string; amount: number; note: string }[]
})

const addPanelOtherFee = (seg: any) => { seg.otherFees.push({ type: '', amount: 0, note: '' }) }
const removePanelOtherFee = (seg: any, idx: number) => { seg.otherFees.splice(idx, 1) }

// 差旅费才需要填写出差明细与行程安排，其余类型直接填写报销金额
const isTravelReimbursement = computed(() => reimbursementForm.value.reimburseType === '差旅费')

const reimbursementForm = ref({
  reimburseType: '',
  reimburseDate: '',
  reason: '',
  approver: '陈东',
  detail: {
    projectName: '',
    peopleCount: 1,
    segments: [createReimbursementSegment()],
    preBorrowedAmount: 0,
    refundAmount: 0,
    directAmount: 0
  }
})

const calcReimbursementSegmentDays = (segment: any) => {
  if (segment.durationType === 'halfDay') {
    segment.arrivalDate = segment.departureDate
    segment.days = segment.departureDate ? 0.5 : 0
  } else if (segment.durationType === 'fullDay') {
    segment.arrivalDate = segment.departureDate
    segment.days = segment.departureDate ? 1 : 0
  } else if (segment.departureDate && segment.arrivalDate) {
    segment.days = calcDaysWithHalf(toISODate(segment.departureDate), toISODate(segment.arrivalDate), segment.halfDayDates)
  } else {
    segment.days = 0
  }
  if (segment.durationType !== 'halfDay') segment.halfDayPeriod = ''
  if (segment.durationType !== 'custom') segment.halfDayDates = []
  if (segment.durationType === 'custom') segment.halfDayPeriod = lastHalfPeriod(segment.halfDayDates)
  segment.allowanceAmount = Math.round(segment.days * (Number(segment.allowanceStandard) || 0) * 100) / 100
}

const disabledReimbursementEndDate = (time: Date, segment: any) => {
  if (!segment.departureDate) return false
  return time.getTime() < new Date(segment.departureDate).getTime()
}

const reimbursementTotalAmount = computed(() => {
  if (!isTravelReimbursement.value) {
    return Math.round((Number(reimbursementForm.value.detail.directAmount) || 0) * 100) / 100
  }
  const sum = reimbursementForm.value.detail.segments.reduce((acc: number, seg: any) => {
    return acc
      + (Number(seg.transportAmount) || 0)
      + (Number(seg.allowanceAmount) || 0)
      + (Number(seg.lodgingAmount) || 0)
      + (Number(seg.localTransportAmount) || 0)
      + (seg.otherFees || []).reduce((s: number, f: any) => s + (Number(f.amount) || 0), 0)
  }, 0)
  return Math.round(sum * 100) / 100
})

const reimbursementTotalAmountText = computed(() => reimbursementTotalAmount.value ? reimbursementTotalAmount.value.toFixed(2) : '')

const reimbursementRules = {
  reimburseType: [{ required: true, message: '请选择报销类型', trigger: 'change' }],
  reimburseDate: [{ required: true, message: '请选择报销日期', trigger: 'change' }],
  reason: [{ required: true, message: '请输入报销事由', trigger: ['blur', 'change'] }, cnTextRule('报销事由', { max: 500 })],
  detail: {
    directAmount: [
      amountRule('报销金额', { min: 0 }),
      {
        validator: (_rule: any, value: any, cb: any) => {
          if (!isTravelReimbursement.value && !(Number(value) > 0)) cb(new Error('请输入报销金额'))
          else cb()
        },
        trigger: ['blur', 'change']
      }
    ]
  }
}

const reimbursementFormRef = ref()
const router = useRouter()

const currentUsername = computed(() => {
  return localStorage.getItem('username') || '当前用户'
})

// 审批人显示：兼容历史脏数据把 approver 存成员工数字 id，按 id 反查姓名
const displayApproverName = (approver: any): string => {
  const raw = String(approver ?? '').trim()
  if (!raw) return '-'
  if (/^\d+$/.test(raw)) {
    const emp = props.allEmployees.find((e: any) => String(e.id) === raw)
    return emp ? extractRealName(emp.name) : raw
  }
  return extractRealName(raw)
}

const isLiZhiXin = computed(() => isTopManager())

// 导出按钮仅张海琼可见（财务总监负责导出 OA 办公各类申请表）
const canExport = computed(() => isFinanceDirector())

const reimbursementApplicants = computed(() => {
  const applicants = new Set(
    allReimbursementRecords.value
      .map((r: any) => extractRealName(r.applicant))
      .filter(Boolean)
  )
  return Array.from(applicants).sort()
})

const reimbursementSubTab = ref(props.subTab || 'applied')
const appliedReimbursementCount = computed(() => {
  const base = props.isAdmin ? allReimbursementRecords.value : reimbursementRecords.value
  const applied = base.filter(isMyReimbursementApplication)
  return { total: applied.length, pending: applied.filter(r => isPending(r)).length, returned: applied.filter(r => isReturned(r)).length }
})
const receivedReimbursementCount = computed(() => {
  const base = props.isAdmin ? allReimbursementRecords.value : reimbursementRecords.value
  const received = base.filter((r: any) => !isMyReimbursementApplication(r) && isReceivedReimbursement(r))
  const pending = received.filter(r => isPending(r)).length
  const unread = received.filter(r => isItemDistributedToMe(r, 'reimbursement') && getDistributionStatus(r, 'reimbursement') === '待处理').length
  return { total: received.length, pendingUnread: pending + unread }
})
// 角标只显示待处理数，无待办时模板直接隐藏，不再用总数占位
const reimbursementSubTabs = computed(() => [
  { label: '我申请的', value: 'applied', badge: appliedReimbursementCount.value.pending, badgeType: 'red' },
  { label: '我收到的', value: 'received', badge: receivedReimbursementCount.value.pendingUnread, badgeType: 'red' }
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

const isMyReimbursementApplication = (r: any) => extractRealName(r.applicant) === extractRealName(currentUsername.value)

// 张海琼收到的下发统一下沉到「下发管理」页，她的「我收到的」只保留需要自己审批的
const isZhangUser = computed(() => isFinanceDirector())

const isReceivedReimbursement = (r: any) => {
  const me = extractRealName(currentUsername.value)
  if (extractRealName(r.approver) === me) return true
  if (r.result && r.result.includes(me + ':')) return true
  if (!isZhangUser.value && isItemDistributedToMe(r, 'reimbursement')) return true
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

watch(() => props.subTab, (v: string) => { if (v) reimbursementSubTab.value = v })

const filteredReimbursementRecords = computed(() => {
  let records = props.isAdmin ? allReimbursementRecords.value : reimbursementRecords.value

  if (reimbursementSubTab.value === 'applied') {
    records = records.filter(isMyReimbursementApplication)
  } else if (reimbursementSubTab.value === 'received') {
    records = records.filter((r: any) => !isMyReimbursementApplication(r) && isReceivedReimbursement(r))
  }

  if (props.searchKeyword) {
    const keyword = props.searchKeyword.toLowerCase()
    records = records.filter((r: any) =>
      r.reimburseType?.toLowerCase().includes(keyword) ||
      r.reason?.toLowerCase().includes(keyword) ||
      r.applicant?.toLowerCase().includes(keyword)
    )
  }

  if (props.isAdmin && reimbursementFilter.value !== 'all') {
    records = records.filter((r: any) => r.status === reimbursementFilter.value)
  }

  if (props.isAdmin && reimbursementPersonFilter.value !== 'all' && reimbursementPersonFilter.value) {
    records = records.filter((r: any) => extractRealName(r.applicant) === reimbursementPersonFilter.value)
  }

  if (props.isAdmin) {
    if (reimbursementDateType.value === 'day' && reimbursementSingleDate.value) {
      const targetDate = new Date(reimbursementSingleDate.value)
      targetDate.setHours(0, 0, 0, 0)
      const nextDay = new Date(targetDate)
      nextDay.setDate(targetDate.getDate() + 1)
      nextDay.setHours(0, 0, 0, 0)
      records = records.filter((r: any) => {
        const submitDate = new Date(r.submitDate || r.createdAt)
        return submitDate >= targetDate && submitDate < nextDay
      })
    } else if (reimbursementDateType.value === 'range' && reimbursementDateRange.value && reimbursementDateRange.value.length === 2) {
      const startDate = new Date(reimbursementDateRange.value[0])
      const endDate = new Date(reimbursementDateRange.value[1])
      endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => {
        const submitDate = new Date(r.submitDate || r.createdAt)
        return submitDate >= startDate && submitDate <= endDate
      })
    } else if (reimbursementDateType.value === 'month' && reimbursementMonthDate.value) {
      const monthDate = new Date(reimbursementMonthDate.value)
      const startDate = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)
      const endDate = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0)
      endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => {
        const submitDate = new Date(r.submitDate || r.createdAt)
        return submitDate >= startDate && submitDate <= endDate
      })
    } else if (reimbursementDateType.value === 'year' && reimbursementYearDate.value) {
      const yearDate = new Date(reimbursementYearDate.value)
      const startDate = new Date(yearDate.getFullYear(), 0, 1)
      const endDate = new Date(yearDate.getFullYear(), 11, 31)
      endDate.setHours(23, 59, 59, 999)
      records = records.filter((r: any) => {
        const submitDate = new Date(r.submitDate || r.createdAt)
        return submitDate >= startDate && submitDate <= endDate
      })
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
    .map((r, idx, arr) => ({ ...r, seqNo: r.application_code || 'BX' + String(arr.length - idx).padStart(4, '0') }))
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

const loadReimbursementRecords = async () => {
  try {
    if (!myDistributedLoaded) await loadMyDistributedRecords()
    const response = await getReimbursements()
    if (response.success) {
      reimbursementRecords.value = response.data
        .filter((item: any) => extractRealName(item.applicant) === extractRealName(currentUsername.value) || extractRealName(item.approver) === extractRealName(currentUsername.value) || (item.result && item.result.includes(extractRealName(currentUsername.value) + ':')) || (!isZhangUser.value && isItemDistributedToMe(item, 'reimbursement')))
        .map((item: any) => ({
          ...item,
          submitDate: item.createdAt?.substring(0, 10) || ''
        }))
    }
  } catch (error) {
    console.error('获取报销记录失败:', error)
  }
}

const loadAllReimbursementRecords = async () => {
  try {
    const response = await getReimbursements()
    if (response.success) {
      allReimbursementRecords.value = response.data.map((item: any) => ({
        ...item,
        submitDate: item.createdAt?.substring(0, 10) || '',
        distributedUsers: []
      }))
      allReimbursementRecords.value = allReimbursementRecords.value.map((item: any) => ({
        ...item,
        distributedUsers: getDistributedUsersForApplication(item.id, 'reimbursement')
      }))
    }
  } catch (error) {
    console.error('获取所有报销记录失败:', error)
  }
}

const fetchData = async () => {
  await loadMyDistributedRecords()
  await loadReimbursementRecords()
  if (props.isAdmin) {
    await loadAllReimbursementRecords()
  }
  emit('stat-update')
}

const goToReimbursementApply = () => {
  router.push('/oa/reimbursement-apply')
}

const submitReimbursementApplication = async () => {
  reimbursementFormRef.value?.validate(async (valid: boolean) => {
    if (valid) {
      if (reimbursementTotalAmount.value <= 0) {
        ElMessage.warning(softenValidation(isTravelReimbursement.value ? '合计金额必须大于0' : '请输入报销金额'))
        return
      }
      const missingNote = isTravelReimbursement.value && reimbursementForm.value.detail.segments.some((seg: any) =>
        (seg.otherFees || []).some((f: any) => f.type === REIMBURSEMENT_OTHER_FEE_TYPE && !(f.note || '').trim())
      )
      if (missingNote) {
        ElMessage.warning(softenValidation('选择了「其他（请注明）」的费用项必须填写费用说明'))
        return
      }
      try {
        const data = {
          applicant: currentUsername.value,
          reimburseType: reimbursementForm.value.reimburseType,
          amount: reimbursementTotalAmount.value,
          reimburseDate: formatDate(reimbursementForm.value.reimburseDate),
          reason: reimbursementForm.value.reason,
          approver: reimbursementForm.value.approver,
          detail: reimbursementForm.value.detail
        }
        const response = await addReimbursement(data)
        if (response.success) {
          ElMessage.success(WARM_COPY.submit.reimbursement)
          reimbursementDialogVisible.value = false
          await fetchData()
        } else {
          ElMessage.error(response.message || '提交失败')
        }
      } catch (error) {
        console.error('提交报销申请失败:', error)
        ElMessage.error('提交失败')
      }
    }
  })
}

const handleApprove = (row: any) => {
  emit('approve', row, 'reimbursement')
}

// 撤回/退回/重新提交/删除 显示条件
const isPending = (r: any) => ['审批中', '待审批', '待审核', 'pending'].includes(r.status)
const isReturned = (r: any) => ['已退回', 'returned'].includes(r.status)
const isWithdrawnOrDraft = (r: any) => ['已撤回', '已退回', '草稿', 'withdrawn', 'draft', 'returned'].includes(r.status)
const canApprove = (row: any) => isPending(row) && (props.isAdmin || extractRealName(row.approver) === extractRealName(currentUsername.value))
const canReturn = (row: any) => isPending(row) && (props.isAdmin || extractRealName(row.approver) === extractRealName(currentUsername.value))
const canWithdraw = (row: any) => isPending(row) && !props.isAdmin && extractRealName(row.applicant) === extractRealName(currentUsername.value)
const canResubmitDelete = (row: any) => isWithdrawnOrDraft(row) && (props.isAdmin || extractRealName(row.applicant) === extractRealName(currentUsername.value))

const withdrawReimbursementAction = async (row: any) => {
  try {
    await ElMessageBox.confirm(WARM_COPY.withdrawConfirm('报销申请'), '撤回确认', { confirmButtonText: '确定撤回', cancelButtonText: '取消', type: 'warning' })
    const response = await withdrawReimbursement(row.id)
    if (response?.success) { ElMessage.success(WARM_COPY.withdrawOk); await fetchData() }
    else { ElMessage.error(response?.message || '撤回失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel') { console.error('撤回失败:', error); ElMessage.error(error?.response?.data?.message || error?.message || '撤回失败') } }
}

const returnReimbursementAction = async (row: any) => {
  try {
    const { value } = await ElMessageBox.prompt('写一句退回说明，方便申请人补充～（必填）', '退回申请', { confirmButtonText: '确定退回', cancelButtonText: '取消', inputType: 'textarea', inputValidator: (val: string) => (val && val.trim() ? true : '麻烦写一句退回说明哦～'), type: 'warning' })
    const response = await returnReimbursement(row.id, value.trim())
    if (response?.success) { ElMessage.success(WARM_COPY.returnOk); await fetchData() }
    else { ElMessage.error(response?.message || '退回失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel' && error?.action !== 'cancel') { console.error('退回失败:', error); ElMessage.error('退回失败') } }
}

const deleteReimbursementAction = async (row: any) => {
  try {
    await ElMessageBox.confirm(WARM_COPY.deleteConfirm('报销申请'), '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    const response = await softDeleteReimbursement(row.id)
    if (response?.success) { ElMessage.success(WARM_COPY.deleteOk); await fetchData() }
    else { ElMessage.error(response?.message || '删除失败') }
  } catch (error: any) { if (error !== 'cancel' && error?.type !== 'cancel') { console.error('删除失败:', error); ElMessage.error('删除失败') } }
}

const resubmitReimbursement = (row: any) => { router.push(`/oa/reimbursement-apply?id=${row.id}`) }

const handleDateRangeChange = () => {}

const exportReimbursementData = () => {
  const data = filteredReimbursementRecords.value
  if (data.length === 0) {
    ElMessage.warning('没有数据可导出')
    return
  }
  let fileName = '报销申请记录'
  if (reimbursementFilter.value !== 'all') {
    fileName += `_${reimbursementFilter.value}`
  }
  if (reimbursementPersonFilter.value !== 'all' && reimbursementPersonFilter.value) {
    fileName += `_${reimbursementPersonFilter.value}`
  }
  exportToCSV(
    data,
    fileName,
    ['报销编号', '申请人', '报销类型', '合计金额', '报销日期', '报销事由', '审批状态', '审批人', '提交时间'],
    ['application_code', 'applicant', 'reimburseType', 'amount', 'reimburseDate', 'reason', 'status', 'approver', 'submitDate']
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
  exportReimbursementFormHTML(row, dept, allEmployees, true)
}

const reimbursementBadgePayload = computed(() => ({
  appliedBadge: appliedReimbursementCount.value.pending,
  appliedTotal: appliedReimbursementCount.value.total,
  appliedReturned: appliedReimbursementCount.value.returned,
  receivedTotal: receivedReimbursementCount.value.total,
  receivedPendingUnread: receivedReimbursementCount.value.pendingUnread
}))
watch(() => reimbursementBadgePayload.value, (v) => emit('update:badge', v), { immediate: true })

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
:deep(.nowrap-cell .cell) { white-space: nowrap; }
:deep(.el-table .cell) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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
.type-tag.type-travel {
  background: rgba(33, 150, 243, 0.1);
  color: #2196F3;
  border: 1px solid rgba(33, 150, 243, 0.3);
}
.type-tag.type-office {
  background: rgba(156, 39, 176, 0.1);
  color: #9C27B0;
  border: 1px solid rgba(156, 39, 176, 0.3);
}
.type-tag.type-meal {
  background: rgba(255, 87, 34, 0.1);
  color: #FF5722;
  border: 1px solid rgba(255, 87, 34, 0.3);
}
.type-tag.type-transport {
  background: rgba(0, 150, 136, 0.1);
  color: #009688;
  border: 1px solid rgba(0, 150, 136, 0.3);
}
.type-tag.type-other,
.type-tag.type-default {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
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
.segment-card {
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  padding: 14px 14px 0;
  margin-bottom: 14px;
  background: #fafcff;
}
.segment-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.segment-title {
  font-size: 14px;
  font-weight: 600;
  color: #1E5AA8;
}
.other-fees-block { border: 1px dashed #d0d7e5; border-radius: 6px; padding: 10px 12px; background: #fff; }
.other-fees-title { display: flex; align-items: center; justify-content: space-between; font-size: 13px; color: #606266; font-weight: 600; margin-bottom: 6px; }
.other-fee-row { display: flex; align-items: center; gap: 8px; margin: 6px 0; }
.other-fees-empty { font-size: 12px; color: #b0b6c0; padding: 4px 0; }
.days-input {
  display: flex;
  align-items: center;
  gap: 8px;
}
.days-quick {
  flex-shrink: 0;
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
