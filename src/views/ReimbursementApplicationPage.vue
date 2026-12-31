<template>
  <div class="reimbursement-application">
    <div class="main-container">
      <div class="form-container">
        <el-card class="form-card">
          <template #header>
            <div class="card-header">
              <span class="title">报销申请</span>
              <el-button @click="goBack">返回</el-button>
            </div>
          </template>

          <el-alert
            v-if="returnReason"
            type="warning"
            show-icon
            :closable="false"
            style="margin-bottom: 16px;"
            title="审批人退回理由"
            :description="returnReason"
          />

<el-form ref="formRef" :model="form" :rules="rules" label-width="120px" class="application-form">
            <el-divider content-position="left">报销信息</el-divider>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="报销类型" prop="reimburseType">
                  <el-select v-model="form.reimburseType" placeholder="请选择" style="width: 100%">
                    <el-option label="差旅费" value="差旅费" />
                    <el-option label="办公用品" value="办公用品" />
                    <el-option label="餐饮费" value="餐饮费" />
                    <el-option label="交通费" value="交通费" />
                    <el-option label="其他" value="其他" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="报销日期" prop="reimburseDate">
                  <el-date-picker v-model="form.reimburseDate" type="date" placeholder="选择日期" style="width: 100%" value-format="YYYY-MM-DD" />
                </el-form-item>
              </el-col>
            </el-row>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="审批人" prop="approver">
                  <el-select v-model="form.approver" placeholder="请选择" style="width: 100%">
                    <el-option v-for="emp in approverOptions" :key="emp.name" :label="emp.name" :value="emp.name" />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>

            <el-form-item label="报销事由" prop="reason">
              <el-input v-model="form.reason" type="textarea" :rows="4" placeholder="请输入报销事由" maxlength="500" show-word-limit />
            </el-form-item>

            <template v-if="isTravelType">
            <el-divider content-position="left">出差明细（差旅费必填）</el-divider>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="项目名称">
                  <el-input v-model="form.detail.projectName" placeholder="请输入项目名称" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="人　数">
                  <el-input v-model.number="form.detail.peopleCount" type="number" placeholder="请输入人数" :min="1" />
                </el-form-item>
              </el-col>
            </el-row>

            <el-divider content-position="left">行程安排（可添加多段行程）</el-divider>

            <div v-for="(segment, index) in form.detail.segments" :key="index" class="segment-card">
              <div class="segment-header">
                <span class="segment-title">第 {{ index + 1 }} 段</span>
                <el-button
                  v-if="form.detail.segments.length > 1"
                  type="danger"
                  size="small"
                  plain
                  @click="removeSegment(index)"
                >
                  删除
                </el-button>
              </div>

              <el-row :gutter="20">
                <el-col :span="12">
                  <el-form-item label="出发日期">
                    <el-date-picker
                      v-model="segment.departureDate"
                      type="date"
                      placeholder="选择出发日期"
                      style="width: 100%"
                      value-format="YYYY-MM-DD"
                      @change="calcSegmentDays(segment)"
                    />
                  </el-form-item>
                </el-col>
                <el-col :span="12" v-if="segment.durationType === 'custom'">
                  <el-form-item label="到达日期">
                    <el-date-picker
                      v-model="segment.arrivalDate"
                      type="date"
                      placeholder="选择到达日期"
                      style="width: 100%"
                      value-format="YYYY-MM-DD"
                      :disabled-date="(time) => disabledEndDate(time, segment)"
                      @change="calcSegmentDays(segment)"
                    />
                  </el-form-item>
                </el-col>
              </el-row>

              <el-row :gutter="20">
                <el-col :span="12">
                  <el-form-item label="出差时长">
                    <el-radio-group v-model="segment.durationType" @change="calcSegmentDays(segment)">
                      <el-radio label="halfDay">半天 (0.5天)</el-radio>
                      <el-radio label="fullDay">一天 (1天)</el-radio>
                      <el-radio label="custom">自定义</el-radio>
                    </el-radio-group>
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="出发地点">
                    <el-input v-model="segment.departureLocation" placeholder="请输入出发地点" />
                  </el-form-item>
                </el-col>
              </el-row>

              <el-row :gutter="20" v-if="segment.durationType === 'halfDay'">
                <el-col :span="12">
                  <el-form-item label="上午/下午">
                    <el-radio-group v-model="segment.halfDayPeriod">
                      <el-radio label="上午">上午</el-radio>
                      <el-radio label="下午">下午</el-radio>
                    </el-radio-group>
                  </el-form-item>
                </el-col>
              </el-row>

              <el-row :gutter="20" v-if="segment.durationType === 'custom'">
                <el-col :span="24">
                  <el-form-item label="半天日期">
                    <HalfDayDateSelector
                      v-model="segment.halfDayDates"
                      :start-date="toISODate(segment.departureDate)"
                      :end-date="toISODate(segment.arrivalDate)"
                      @change="calcSegmentDays(segment)"
                    />
                  </el-form-item>
                </el-col>
              </el-row>

              <el-row :gutter="20">
                <el-col :span="8">
                  <el-form-item label="到达地点">
                    <el-input v-model="segment.arrivalLocation" placeholder="请输入到达地点" />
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
                    <el-input v-model.number="segment.transportAmount" type="number" placeholder="请输入金额">
                      <template #prefix>¥</template>
                    </el-input>
                  </el-form-item>
                </el-col>
              </el-row>

              <el-row :gutter="20">
                <el-col :span="12">
                  <el-form-item label="天数">
                    <el-input :model-value="String(segment.days)" disabled>
                      <template #append>天</template>
                    </el-input>
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="补助标准">
                    <el-input v-model.number="segment.allowanceStandard" type="number" placeholder="元/天" @change="calcSegmentDays(segment)">
                      <template #prefix>¥</template>
                    </el-input>
                  </el-form-item>
                </el-col>
              </el-row>

              <el-row :gutter="20">
                <el-col :span="8">
                  <el-form-item label="补助金额">
                    <el-input :model-value="segment.allowanceAmount ? Number(segment.allowanceAmount).toFixed(2) : ''" readonly>
                      <template #prefix>¥</template>
                      <template #append>自动</template>
                    </el-input>
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="住宿费用">
                    <el-input v-model.number="segment.lodgingAmount" type="number" placeholder="请输入金额">
                      <template #prefix>¥</template>
                    </el-input>
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="市内交通">
                    <el-input v-model.number="segment.localTransportAmount" type="number" placeholder="请输入金额">
                      <template #prefix>¥</template>
                    </el-input>
                  </el-form-item>
                </el-col>
              </el-row>

              <el-row :gutter="20">
                <el-col :span="24">
                  <div class="other-fees-block">
                    <div class="other-fees-title">
                      <span>其他费用（一段行程可填写多项）</span>
                      <el-button type="primary" link size="small" @click="addOtherFee(segment)">＋ 添加一项费用</el-button>
                    </div>
                    <div v-for="(fee, feeIdx) in segment.otherFees" :key="feeIdx" class="other-fee-row">
                      <el-select v-model="fee.type" filterable clearable placeholder="请选择或搜索费用类型" style="width:220px">
                        <el-option-group v-for="group in REIMBURSEMENT_FEE_TYPE_GROUPS" :key="group.label" :label="group.label">
                          <el-option v-for="type in group.options" :key="type" :label="type" :value="type" />
                        </el-option-group>
                      </el-select>
                      <el-input v-model.number="fee.amount" type="number" placeholder="金额" style="width:130px">
                        <template #prefix>¥</template>
                      </el-input>
                      <el-input v-if="fee.type === REIMBURSEMENT_OTHER_FEE_TYPE" v-model="fee.note" placeholder="请写明具体费用内容，便于财务审核" style="flex:1" />
                      <el-button type="danger" text size="small" @click="removeOtherFee(segment, feeIdx)">删除</el-button>
                    </div>
                    <div v-if="segment.otherFees.length === 0" class="other-fees-empty">暂无其他费用，点击右上角添加</div>
                  </div>
                </el-col>
              </el-row>
            </div>

            <el-form-item>
              <el-button type="primary" plain @click="addSegment">
                ＋ 添加行程
              </el-button>
            </el-form-item>
            </template>

            <el-divider content-position="left">资金信息</el-divider>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="预借金额">
                  <el-input v-model.number="form.detail.preBorrowedAmount" type="number" placeholder="请输入已预借金额">
                    <template #prefix>¥</template>
                  </el-input>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="退/补金额">
                  <el-input v-model.number="form.detail.refundAmount" type="number" placeholder="请输入退/补金额">
                    <template #prefix>¥</template>
                  </el-input>
                </el-form-item>
              </el-col>
            </el-row>

            <el-form-item v-if="isTravelType" label="合计金额">
              <el-input :model-value="totalAmountText" readonly>
                <template #prefix>¥</template>
                <template #append>自动计算</template>
              </el-input>
            </el-form-item>
            <el-form-item v-else label="报销金额" prop="detail.directAmount">
              <el-input v-model.number="form.detail.directAmount" type="number" placeholder="请输入本次报销金额" :min="0">
                <template #prefix>¥</template>
              </el-input>
            </el-form-item>

            <el-divider content-position="left">附件</el-divider>

            <el-form-item label="附件">
              <el-upload
                :file-list="fileList"
                :auto-upload="false"
                multiple
                :limit="5"
                :on-exceed="onFileExceed"
                :on-change="handleFileChange"
                :on-remove="handleFileChange"
                accept=".jpg,.jpeg,.png,.gif,.bmp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md"
              >
                <el-button type="primary" plain>选择文件</el-button>
                <template #file="{ file }">
                  <div class="attachment-item">
                    <span class="attachment-name" :title="file.name">{{ file.name }}</span>
                    <el-select v-model="file.category" placeholder="选择费用分类" size="small" clearable style="width:170px">
                      <el-option label="交通" value="交通" />
                      <el-option label="住宿费用" value="住宿费用" />
                      <el-option label="市内交通" value="市内交通" />
                      <el-option-group v-for="group in REIMBURSEMENT_FEE_TYPE_GROUPS" :key="group.label" :label="group.label">
                        <el-option v-for="type in group.options" :key="type" :label="type" :value="type" />
                      </el-option-group>
                    </el-select>
                    <el-button type="danger" text size="small" @click="removeAttachment(file)">移除</el-button>
                  </div>
                </template>
                <template #tip>
                  <div class="el-upload__tip">支持上传发票、行程单、收据等凭证，单个文件不超过50MB。请为每个附件选择费用分类，便于自动统计各类单据张数</div>
                </template>
              </el-upload>
            </el-form-item>

            <el-divider content-position="left">补录</el-divider>

            <el-form-item label="事后补录">
              <el-switch v-model="form.isSupplementary" />
              <span class="supplementary-tip">开启后表示本次报销为事后补录，需填写补录说明</span>
            </el-form-item>

            <el-form-item v-if="form.isSupplementary" label="补录说明" prop="supplementaryReason">
              <el-input
                v-model="form.supplementaryReason"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                placeholder="请说明为何未在费用发生时提交申请，例如：10月28日招待客户后直接返回，未及时在系统提交"
              />
            </el-form-item>

            <el-form-item>
              <el-button type="primary" @click="submitForm" :loading="submitting" size="large">提交申请</el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </div>

      <div class="scroll-container">
        <div class="scroll-content">
          <el-card class="info-card">
            <template #header><span>审批流程预览</span></template>
            <el-timeline>
              <el-timeline-item type="primary" :hollow="true">
                <template #dot><el-icon><User /></el-icon></template>
                <div class="timeline-content">
                  <h4>提交申请</h4>
                  <p class="text-gray">{{ currentUser?.name || '当前用户' }}</p>
                </div>
              </el-timeline-item>
              <el-timeline-item type="warning" :hollow="true">
                <template #dot><el-icon><UserFilled /></el-icon></template>
                <div class="timeline-content">
                  <h4>审批人审批</h4>
                  <p class="text-gray">{{ form.approver || '待选择' }}</p>
                </div>
              </el-timeline-item>
              <el-timeline-item type="success" :hollow="true">
                <template #dot><el-icon><CircleCheck /></el-icon></template>
                <div class="timeline-content">
                  <h4>报销到账</h4>
                  <p class="text-gray">审批通过后发放</p>
                </div>
              </el-timeline-item>
            </el-timeline>
          </el-card>

          <el-card class="tips-card">
            <template #header><span>温馨提示</span></template>
            <ul class="tips-list">
              <li>请上传相关发票和凭证</li>
              <li>提交后将发送通知给审批人</li>
              <li>审批进度可在审批中心查看</li>
            </ul>
          </el-card>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, UserFilled, CircleCheck } from '@element-plus/icons-vue'
import { addReimbursement, getEmployees, uploadAttachmentFiles, getReimbursements, resubmitReimbursement } from '../services/api'
import { REIMBURSEMENT_FEE_TYPE_GROUPS, REIMBURSEMENT_OTHER_FEE_TYPE } from '../utils/oaWorkflowUtils'
import { cnTextRule, cnNameRule, mobileRule, amountRule, codeRule } from '../utils/fieldValidators'
import HalfDayDateSelector from '../components/HalfDayDateSelector.vue'
import { calcDaysWithHalf, lastHalfPeriod, serializeHalfDates, parseHalfDates, fromLegacyHalfPeriod, toISODate } from '../utils/halfDayDates'

const router = useRouter()
const route = useRoute()
const formRef = ref()
const submitting = ref(false)
// 重新提交模式：携带 ?id= 进入时回填原数据，退回场景高亮退回理由
const editId = route.query.id ? Number(route.query.id) : null
const isResubmit = ref(false)
const returnReason = ref('')
const approverOptions = ref<any[]>([])
const fileList = ref<any[]>([])

const currentUser = computed(() => {
  const userStr = localStorage.getItem('user')
  return userStr ? JSON.parse(userStr) : null
})

const createSegment = () => ({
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

const createOtherFee = () => ({ type: '', amount: 0, note: '' })

// 兼容旧数据：一段一个 otherFeeType/otherAmount/otherFeeNote → otherFees 数组
const normalizeOtherFees = (seg: any) => {
  if (!seg) return
  if (!Array.isArray(seg.otherFees)) {
    seg.otherFees = (seg.otherFeeType || Number(seg.otherAmount))
      ? [{ type: String(seg.otherFeeType || ''), amount: Number(seg.otherAmount) || 0, note: String(seg.otherFeeNote || '') }]
      : []
  } else {
    seg.otherFees = seg.otherFees.map((f: any) => ({
      type: String(f?.type || ''),
      amount: Number(f?.amount) || 0,
      note: String(f?.note || '')
    }))
  }
  delete seg.otherFeeType
  delete seg.otherAmount
  delete seg.otherFeeNote
}

const addOtherFee = (seg: any) => { seg.otherFees.push(createOtherFee()) }
const removeOtherFee = (seg: any, idx: number) => { seg.otherFees.splice(idx, 1) }

// 差旅费才需要填写出差明细与行程安排，其余类型直接填写报销金额
const isTravelType = computed(() => form.reimburseType === '差旅费')

const form = reactive({
  reimburseType: '',
  reimburseDate: '',
  reason: '',
  approver: '陈东',
  isSupplementary: false,
  supplementaryReason: '',
  detail: {
    projectName: '',
    peopleCount: 1,
    segments: [createSegment()],
    preBorrowedAmount: 0,
    refundAmount: 0,
    directAmount: 0
  }
})

const rules = {
  reimburseType: [{ required: true, message: '请选择报销类型', trigger: 'change' }],
  detail: {
    directAmount: [
      amountRule('报销金额', { min: 0 }),
      {
        validator: (_rule: any, value: any, cb: any) => {
          if (!isTravelType.value && !(Number(value) > 0)) cb(new Error('请输入报销金额'))
          else cb()
        },
        trigger: ['blur', 'change']
      }
    ]
  },
  reimburseDate: [{ required: true, message: '请选择报销日期', trigger: 'change' }],
  reason: [{ required: true, message: '请输入报销事由', trigger: ['blur', 'change'] }, cnTextRule('报销事由', { max: 500 })],
  approver: [{ required: true, message: '请选择审批人', trigger: 'change' }],
  supplementaryReason: [
    {
      validator: (_rule: any, value: string, cb: any) => {
        if (form.isSupplementary && !String(value || '').trim()) cb(new Error('开启补录时必须填写补录说明'))
        else cb()
      },
      trigger: ['blur', 'change']
    },
    cnTextRule('补录说明', { max: 500 })
  ]
}

const calcSegmentDays = (segment: any) => {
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
  // 兼容旧 halfDayPeriod（X天半·上午/下午）展示，取最后一个半天时段
  if (segment.durationType === 'custom') segment.halfDayPeriod = lastHalfPeriod(segment.halfDayDates)
  segment.allowanceAmount = Math.round(segment.days * (Number(segment.allowanceStandard) || 0) * 100) / 100
}

const disabledEndDate = (time: Date, segment: any) => {
  if (!segment.departureDate) return false
  return time.getTime() < new Date(segment.departureDate).getTime()
}

const addSegment = () => {
  form.detail.segments.push(createSegment())
}

const removeSegment = (index: number) => {
  form.detail.segments.splice(index, 1)
}

const totalAmount = computed(() => {
  if (!isTravelType.value) {
    return Math.round((Number(form.detail.directAmount) || 0) * 100) / 100
  }
  const sum = form.detail.segments.reduce((acc, seg) => {
    return acc
      + (Number(seg.transportAmount) || 0)
      + (Number(seg.allowanceAmount) || 0)
      + (Number(seg.lodgingAmount) || 0)
      + (Number(seg.localTransportAmount) || 0)
      + (seg.otherFees || []).reduce((s: number, f: any) => s + (Number(f.amount) || 0), 0)
  }, 0)
  return Math.round(sum * 100) / 100
})

const totalAmountText = computed(() => totalAmount.value ? totalAmount.value.toFixed(2) : '')

const loadApprovers = async () => {
  try {
    const response = await getEmployees()
    if (response.success) {
      const managers = response.data.filter((emp: any) => {
        const position = emp.position || ''
        return position.includes('总经理') || position.includes('总监') || position.includes('经理')
      })
      approverOptions.value = managers
      const defaultMgr = managers.find((emp: any) => emp.name === '陈东') || managers[0]
      if (defaultMgr && !editId) form.approver = defaultMgr.name
    }
  } catch (error) {
    console.error('获取审批人失败:', error)
  }
}

// 重新提交：回填原申请数据，并展示审批人退回理由
const loadForEdit = async () => {
  if (!editId) return
  try {
    const response = await getReimbursements()
    if (response.success) {
      const arr = Array.isArray(response.data) ? response.data : ((response.data && response.data.list) || [])
      const rec = arr.find((r: any) => Number(r.id) === Number(editId))
      if (rec) {
        isResubmit.value = true
        // 下划线列名转驼峰后与表单字段自动匹配（detail 是 JSON 字符串，需单独解析，不能整体覆盖响应式对象）
        const camel: Record<string, any> = {}
        for (const [k, v] of Object.entries(rec)) {
          camel[k.replace(/_([a-z])/g, (_m, c) => c.toUpperCase())] = v
        }
        for (const key of Object.keys(form)) {
          if (key === 'detail') continue
          if (camel[key] !== undefined && camel[key] !== null) form[key] = camel[key]
        }
        // 审批人：下拉框 value 为员工姓名（emp.name）；兼容历史脏数据把 approver 存成员工数字 id，按 id 反查姓名
        if (rec.approver) {
          const rawApprover = String(rec.approver).trim()
          if (/^\d+$/.test(rawApprover)) {
            const emp = approverOptions.value.find((o: any) => String(o.id) === rawApprover)
            form.approver = emp ? emp.name : rawApprover
          } else {
            form.approver = rawApprover
          }
        }
        returnReason.value = rec.return_reason || ''
        // 补录开关需为布尔值，数据库返回 0/1
        form.isSupplementary = !!Number(rec.is_supplementary || 0)
        form.supplementaryReason = rec.supplementary_reason || ''
        // 解析 detail JSON 合并进响应式对象，兼容旧数据：其他费用三字段 → otherFees 数组
        try {
          const rawDetail: any = rec.detail
          const detailObj = typeof rawDetail === 'string' ? JSON.parse(rawDetail) : rawDetail
          if (detailObj && typeof detailObj === 'object') {
            Object.assign(form.detail, detailObj)
            if (Array.isArray(form.detail.segments)) {
              form.detail.segments.forEach((seg: any) => {
                normalizeOtherFees(seg)
                // 半天日期多选回填：优先 halfDayDates，兼容旧版 endHalfPeriod
                seg.halfDayDates = parseHalfDates(seg.halfDayDates)
                if (!seg.halfDayDates.length && seg.endHalfPeriod) {
                  seg.halfDayDates = fromLegacyHalfPeriod(toISODate(seg.arrivalDate), seg.endHalfPeriod)
                }
              })
            }
          }
        } catch {}
        // 非差旅费：把原合计金额回填到「报销金额」，避免重提时变成 0
        if (!isTravelType.value) {
          form.detail.directAmount = Number(rec.amount) || 0
        }
        // 附件回填（含费用分类），仅用于展示分类，重新提交仍以新上传为准
        try {
          const rawAtt: any = rec.attachments
          const attArr = typeof rawAtt === 'string' ? JSON.parse(rawAtt) : rawAtt
          if (Array.isArray(attArr)) {
            fileList.value = attArr.map((f: any, i: number) => ({
              uid: Date.now() + i,
              name: f.name,
              url: f.url,
              size: f.size,
              status: 'success',
              category: f.category || ''
            }))
          }
        } catch {}
      }
    }
  } catch (error) {
    console.error('加载原申请数据失败:', error)
  }
}

const submitForm = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid: boolean) => {
    if (valid) {
      if (totalAmount.value <= 0) {
        ElMessage.warning(isTravelType.value ? '合计金额必须大于0' : '请输入报销金额')
        return
      }
      const missingNote = isTravelType.value && form.detail.segments.some((seg: any) =>
        (seg.otherFees || []).some((f: any) => f.type === REIMBURSEMENT_OTHER_FEE_TYPE && !(f.note || '').trim())
      )
      if (missingNote) {
        ElMessage.warning('选择了「其他（请注明）」的费用项必须填写费用说明')
        return
      }
      submitting.value = true
      try {
        const username = localStorage.getItem('username') || '当前用户'
        let attachments = null
        if (fileList.value.length > 0) {
          const files = fileList.value.map((item: any) => item.raw).filter(Boolean) as File[]
          const uploadRes = files.length > 0 ? await uploadAttachmentFiles(files, currentUser.value?.id, 'reimbursement') : null
          if (uploadRes && !uploadRes.success) {
            ElMessage.error(uploadRes.message || '附件上传失败')
            return
          }
          // 已上传附件（编辑回填、无 raw）保留；新上传按选择顺序合并用户选的费用分类
          const existing = fileList.value.filter((item: any) => item.url && !item.raw)
          const newItems = fileList.value.filter((item: any) => item.raw)
          const attArr = [
            ...existing.map((item: any) => ({ name: item.name, url: item.url, size: item.size, category: item.category || '' })),
            ...((uploadRes?.data || []) as any[]).map((f: any, i: number) => ({ ...f, category: newItems[i]?.category || '' }))
          ]
          if (attArr.length > 0) attachments = JSON.stringify(attArr)
        }
        const data = {
          applicant: username,
          reimburseType: form.reimburseType,
          amount: totalAmount.value,
          reimburseDate: form.reimburseDate,
          reason: form.reason,
          approver: form.approver,
          detail: form.detail,
          attachments,
          isSupplementary: form.isSupplementary ? 1 : 0,
          supplementaryReason: form.isSupplementary ? form.supplementaryReason : ''
        }
        const response = editId
          ? await resubmitReimbursement(editId, data)
          : await addReimbursement(data)
        if (response.success) {
          ElMessage.success(editId ? '重新提交成功' : '报销申请已提交')
          router.replace('/oa-office?tab=reimbursement')
        } else {
          ElMessage.error(response.message || '提交失败')
        }
      } catch (error: any) {
        console.error('提交错误:', error)
        const msg = error?.response?.data?.message || error?.message || '提交失败'
        ElMessage.error(msg)
      } finally {
        submitting.value = false
      }
    }
  })
}

const onFileExceed = () => {
  ElMessage.warning('最多只能上传5个附件')
}

const handleFileChange = (file: any, files: any[]) => {
  fileList.value = files
}

const removeAttachment = (file: any) => {
  fileList.value = fileList.value.filter((item: any) => item.uid !== file.uid)
}

const goBack = () => { router.back() }

onMounted(async () => {
  await loadApprovers()
  await loadForEdit()
})
</script>

<style scoped>
.reimbursement-application { padding: 20px; width: 100%; box-sizing: border-box; }
.main-container { display: flex; gap: 20px; }
.form-container { flex: 1; }
.scroll-container { width: 360px; flex-shrink: 0; }
.scroll-content { position: sticky; top: 20px; max-height: calc(100vh - 80px); overflow-y: auto; padding-right: 8px; scrollbar-width: thin; scrollbar-color: #d9d9d9 #f5f5f5; }
.scroll-content::-webkit-scrollbar { width: 6px; }
.scroll-content::-webkit-scrollbar-track { background: #f5f5f5; border-radius: 3px; }
.scroll-content::-webkit-scrollbar-thumb { background: #d9d9d9; border-radius: 3px; }
.scroll-content::-webkit-scrollbar-thumb:hover { background: #bfbfbf; }
.form-card { margin-bottom: 20px; }
.card-header { display: flex; justify-content: space-between; align-items: center; }
.card-header .title { font-size: 18px; font-weight: bold; }
.application-form .el-divider { margin: 30px 0 20px; }
.supplementary-tip { margin-left: 12px; font-size: 12px; color: #909399; }
.timeline-content h4 { margin: 0 0 5px 0; font-size: 14px; }
.timeline-content p { margin: 0; font-size: 12px; }
.timeline-content .text-gray { color: #909399; }
.tips-card { margin-top: 20px; }
.tips-list { margin: 0; padding-left: 20px; }
.tips-list li { margin: 8px 0; font-size: 13px; color: #606266; line-height: 1.6; }
.segment-card {
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  padding: 16px 16px 0;
  margin-bottom: 16px;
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
.attachment-item { display: flex; align-items: center; gap: 8px; width: 100%; }
.attachment-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
</style>
