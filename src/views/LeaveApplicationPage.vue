<template>
  <div class="leave-application-page">
    <div class="main-container">
      <!-- 左侧表单区域 -->
      <div class="form-container">
        <el-card class="form-card">
          <template #header>
            <div class="card-header">
              <span class="title">请假申请</span>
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

<el-form
            ref="formRef"
            :model="form"
            :rules="rules"
            label-width="120px"
            class="application-form"
          >
            <el-divider content-position="left">基本信息</el-divider>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="请假类型" prop="leaveType">
                  <el-select v-model="form.leaveType" placeholder="请选择" style="width: 100%">
                    <el-option label="事假" value="事假" />
                    <el-option label="病假" value="病假" />
                    <el-option label="年假" value="年假" />
                    <el-option label="婚假" value="婚假" />
                    <el-option label="产假" value="产假" />
                    <el-option label="其他" value="其他" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="审批人" prop="approver">
                  <el-select v-model="form.approver" placeholder="请选择审批人" style="width: 100%">
                    <el-option
                      v-for="emp in approverOptions"
                      :key="emp.id"
                      :label="emp.name"
                      :value="emp.id"
                    />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>

            <el-divider content-position="left">时间信息</el-divider>

            <el-form-item label="请假时长">
              <el-radio-group v-model="form.durationType" @change="onDurationTypeChange">
                <el-radio label="halfDay">半天 (0.5天)</el-radio>
                <el-radio label="fullDay">一天 (1天)</el-radio>
                <el-radio label="custom">自定义</el-radio>
              </el-radio-group>
            </el-form-item>

            <el-form-item label="上午/下午" v-if="form.durationType === 'halfDay'">
              <el-radio-group v-model="form.halfDayPeriod">
                <el-radio label="上午">上午</el-radio>
                <el-radio label="下午">下午</el-radio>
              </el-radio-group>
            </el-form-item>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="开始日期" prop="startDate">
                  <el-date-picker
                    v-model="form.startDate"
                    type="date"
                    placeholder="选择开始日期"
                    style="width: 100%"
                    value-format="YYYY-MM-DD"
                    @change="calcDays"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="12" v-if="form.durationType === 'custom'">
                <el-form-item label="结束日期" prop="endDate">
                  <el-date-picker
                    v-model="form.endDate"
                    type="date"
                    placeholder="选择结束日期"
                    style="width: 100%"
                    value-format="YYYY-MM-DD"
                    :disabled-date="disabledEndDate"
                    @change="calcDays"
                  />
                </el-form-item>
              </el-col>
            </el-row>

            <el-form-item label="半天日期" v-if="form.durationType === 'custom'">
              <HalfDayDateSelector
                v-model="form.halfDayDates"
                :start-date="form.startDate"
                :end-date="form.endDate"
                @change="calcDays"
              />
            </el-form-item>

            <el-form-item label="请假天数">
              <el-input v-model="form.days" disabled style="width: 140px">
                <template #append">天</template>
              </el-input>
            </el-form-item>

            <el-divider content-position="left">请假原因</el-divider>

            <el-form-item label="请假原因" prop="reason">
              <el-input
                v-model="form.reason"
                type="textarea"
                :rows="4"
                placeholder="请输入请假原因"
                maxlength="500"
                show-word-limit
              />
            </el-form-item>

            <el-divider content-position="left">补录信息（突发请假事后补录）</el-divider>

            <el-form-item label="事后补录">
              <el-switch
                v-model="form.isSupplementary"
                active-text="是"
                inactive-text="否"
                :active-value="true"
                :inactive-value="false"
              />
              <span class="form-hint">突发请假先口头报备、事后回系统补正式记录时开启</span>
            </el-form-item>

            <el-form-item
              label="补录说明"
              prop="supplementaryReason"
              v-if="form.isSupplementary"
            >
              <el-input
                v-model="form.supplementaryReason"
                type="textarea"
                :rows="3"
                placeholder="请说明口头报备时间、对象及原因（开启补录时必填）"
                maxlength="500"
                show-word-limit
              />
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
                <template #tip>
                  <div class="el-upload__tip">支持上传诊断证明、请假单等材料，单个文件不超过50MB</div>
                </template>
              </el-upload>
            </el-form-item>

            <el-form-item>
              <el-button type="primary" @click="submitForm" :loading="submitting" size="large">
                提交申请
              </el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </div>

      <!-- 右侧滚动区域 -->
      <div class="scroll-container">
        <div class="scroll-content">
          <el-card class="process-preview">
            <template #header>
              <span>审批流程预览</span>
            </template>
            <el-timeline>
              <el-timeline-item type="primary" :hollow="true">
                <template #dot>
                  <el-icon><User /></el-icon>
                </template>
                <div class="timeline-content">
                  <h4>提交申请</h4>
                  <p class="text-gray">{{ currentUser?.name || '当前用户' }}</p>
                </div>
              </el-timeline-item>

              <el-timeline-item type="warning" :hollow="true">
                <template #dot>
                  <el-icon><UserFilled /></el-icon>
                </template>
                <div class="timeline-content">
                  <h4>审批人审批</h4>
                  <p class="text-gray">{{ selectedApprover?.name || '待选择' }}</p>
                </div>
              </el-timeline-item>

              <el-timeline-item type="success" :hollow="true">
                <template #dot>
                  <el-icon><CircleCheck /></el-icon>
                </template>
                <div class="timeline-content">
                  <h4>审批完成</h4>
                  <p class="text-gray">结果将通知申请人</p>
                </div>
              </el-timeline-item>
            </el-timeline>
          </el-card>

          <el-card class="info-card">
            <template #header>
              <span>审批人信息</span>
            </template>
            <div v-if="selectedApprover" class="approver-info">
              <el-avatar :size="60" class="approver-avatar">
                {{ selectedApprover.name?.charAt(0) || '?' }}
              </el-avatar>
              <div class="approver-details">
                <h4>{{ selectedApprover.name }}</h4>
                <p>职位: {{ selectedApprover.position }}</p>
                <p>部门: {{ selectedApprover.department }}</p>
              </div>
            </div>
            <div v-else class="empty-state">
              <el-icon size="48" class="empty-icon"><UserFilled /></el-icon>
              <p>请选择审批人</p>
            </div>
          </el-card>

          <el-card class="tips-card">
            <template #header>
              <span>温馨提示</span>
            </template>
            <ul class="tips-list">
              <li>审批人默认为陈东</li>
              <li>提交后将发送通知给审批人</li>
              <li>审批进度可在审批中心查看</li>
              <li>请假天数根据日期自动计算</li>
            </ul>
          </el-card>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, UserFilled, CircleCheck } from '@element-plus/icons-vue'
import { addLeaveApplication, getEmployees, uploadAttachmentFiles, getLeaveApplications, resubmitLeave, parseAttachments } from '../services/api'
import { cnTextRule } from '../utils/fieldValidators'
import HalfDayDateSelector from '../components/HalfDayDateSelector.vue'
import { calcDaysWithHalf, lastHalfPeriod, serializeHalfDates, parseHalfDates, fromLegacyHalfPeriod } from '../utils/halfDayDates'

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

const selectedApprover = computed(() => {
  return approverOptions.value.find(emp => emp.id === form.approver) || null
})

const form = reactive({
  leaveType: '',
  durationType: 'custom',
  startDate: '',
  endDate: '',
  days: '',
  reason: '',
  halfDayPeriod: '',
  halfDayDates: [] as any[],
  approver: '',
  isSupplementary: false,
  supplementaryReason: ''
})

const rules = {
  leaveType: [{ required: true, message: '请选择请假类型', trigger: 'change' }],
  startDate: [{ required: true, message: '请选择开始日期', trigger: 'change' }],
  endDate: [{ required: true, message: '请选择结束日期', trigger: 'change' }],
  reason: [{ required: true, message: '请输入请假原因', trigger: ['blur', 'change'] }, cnTextRule('请假原因', { max: 500 })],
  approver: [{ required: true, message: '请选择审批人', trigger: 'change' }],
  supplementaryReason: [{
    validator: (rule: any, value: string, cb: any) => {
      if (form.isSupplementary && !value) cb(new Error('开启补录时必须填写补录说明'))
      else cb()
    },
    trigger: ['blur', 'change']
  }, cnTextRule('补录说明', { max: 500 })]
}

const onDurationTypeChange = () => {
  if (form.durationType === 'halfDay') {
    form.endDate = form.startDate
    form.days = '0.5'
  } else if (form.durationType === 'fullDay') {
    form.endDate = form.startDate
    calcDays()
  } else {
    form.endDate = ''
    form.days = ''
  }
  if (form.durationType !== 'halfDay') form.halfDayPeriod = ''
  if (form.durationType !== 'custom') form.halfDayDates = []
}

const calcDays = () => {
  if (form.durationType === 'halfDay') {
    form.endDate = form.startDate
    form.days = form.startDate ? '0.5' : ''
  } else if (form.durationType === 'fullDay') {
    form.endDate = form.startDate
    form.days = form.startDate ? '1' : ''
  } else {
    const days = calcDaysWithHalf(form.startDate, form.endDate, form.halfDayDates)
    form.days = days > 0 ? String(days) : ''
  }
  if (form.durationType !== 'halfDay') form.halfDayPeriod = ''
  if (form.durationType !== 'custom') form.halfDayDates = []
}

const disabledEndDate = (time: Date) => {
  if (!form.startDate) return false
  return time.getTime() < new Date(form.startDate).getTime()
}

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
      if (defaultMgr && !editId) form.approver = defaultMgr.id
    }
  } catch (error) {
    console.error('获取审批人失败:', error)
  }
}

// 重新提交：回填原申请数据，并展示审批人退回理由
const loadForEdit = async () => {
  if (!editId) return
  try {
    const response = await getLeaveApplications()
    if (response.success) {
      const arr = Array.isArray(response.data) ? response.data : ((response.data && response.data.list) || [])
      const rec = arr.find((r: any) => Number(r.id) === Number(editId))
      if (rec) {
        isResubmit.value = true
        // 下划线列名转驼峰后与表单字段自动匹配
        const camel: Record<string, any> = {}
        for (const [k, v] of Object.entries(rec)) {
          camel[k.replace(/_([a-z])/g, (_m, c) => c.toUpperCase())] = v
        }
        for (const key of Object.keys(form)) {
          if (camel[key] !== undefined && camel[key] !== null) form[key] = camel[key]
        }
        // 半天日期多选回填：优先 halfDayDates，兼容旧版「最后半天」halfDayPeriod
        form.halfDayDates = parseHalfDates(rec.halfDayDates ?? camel.halfDayDates)
        if (!form.halfDayDates.length) {
          form.halfDayDates = fromLegacyHalfPeriod(form.endDate, rec.halfDayPeriod ?? form.halfDayPeriod)
        }
        // 审批人：表单存员工 id，接口返回姓名（rec.approver 为姓名字符串）
        // 注意：无论当前 form.approver 为何类型，都按姓名匹配回显，避免退回/撤回后下拉不显示默认值
        if (rec.approver) {
          const opt = approverOptions.value.find((o: any) => o.name === rec.approver)
          if (opt) form.approver = opt.id
          else if (!form.approver) form.approver = rec.approver
        }
        // 历史附件回填：已上传过的附件以 url 形式还原到 fileList，标记为历史项，提交时无需重传
        const oldAttachments = parseAttachments(rec.attachments ?? camel.attachments)
        fileList.value = oldAttachments.map((a: any, idx: number) => ({
          name: a.name,
          url: a.url,
          size: a.size,
          uid: -1 - idx,
          __history: true
        }))
        returnReason.value = rec.return_reason || ''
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
      if (form.durationType === 'halfDay' && !form.halfDayPeriod) {
        ElMessage.error('请选择上午或下午')
        return
      }
      submitting.value = true
      try {
        const username = localStorage.getItem('username') || '当前用户'
        const approverName = selectedApprover.value?.name || ''
        // 历史附件（已带 url，无 raw）直接保留，仅新选文件才上传，避免重提后原附件丢失
        const historyAttachments = fileList.value
          .filter((item: any) => item.__history || (!item.raw && item.url))
          .map((item: any) => ({ name: item.name, url: item.url, size: item.size }))
        const newFiles = fileList.value
          .filter((item: any) => !item.__history && item.raw)
          .map((item: any) => item.raw) as File[]
        let finalAttachments: any[] = [...historyAttachments]
        if (newFiles.length > 0) {
          const uploadRes = await uploadAttachmentFiles(newFiles, currentUser.value?.id, 'leave')
          if (!uploadRes.success) {
            ElMessage.error(uploadRes.message || '附件上传失败')
            return
          }
          finalAttachments = finalAttachments.concat(uploadRes.data || [])
        }
        const attachments = finalAttachments.length > 0 ? JSON.stringify(finalAttachments) : null
        const data = {
          applicant: username,
          leaveType: form.leaveType,
          startDate: form.startDate,
          endDate: form.endDate,
          days: form.days,
          reason: form.reason,
          approver: approverName,
          halfDayPeriod: form.durationType === 'halfDay'
            ? form.halfDayPeriod
            : (form.durationType === 'custom' ? (lastHalfPeriod(form.halfDayDates) || null) : null),
          halfDayDates: form.durationType === 'custom' ? serializeHalfDates(form.halfDayDates) : null,
          attachments,
          isSupplementary: form.isSupplementary ? 1 : 0,
          supplementaryReason: form.isSupplementary ? form.supplementaryReason : ''
        }
        const response = editId
          ? await resubmitLeave(editId, data)
          : await addLeaveApplication(data)
        if (response.success) {
          ElMessage.success(editId ? '重新提交成功' : '请假申请已提交')
          router.replace('/oa-office?tab=leave')
        } else {
          ElMessage.error(response.message || '提交失败')
        }
      } catch (error: any) {
        console.error('提交错误:', error)
        ElMessage.error(error.message || '提交失败')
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

const goBack = () => {
  router.back()
}

const initPage = async () => {
  await loadApprovers()
  await loadForEdit()
}
initPage()
</script>

<style scoped>
.leave-application-page {
  padding: 20px;
  width: 100%;
  box-sizing: border-box;
}

.main-container {
  display: flex;
  gap: 20px;
}

.form-container {
  flex: 1;
}

.scroll-container {
  width: 360px;
  flex-shrink: 0;
}

.scroll-content {
  position: sticky;
  top: 20px;
  max-height: calc(100vh - 80px);
  overflow-y: auto;
  overflow-x: hidden;
  padding-right: 8px;
  scrollbar-width: thin;
  scrollbar-color: #d9d9d9 #f5f5f5;
}

.scroll-content::-webkit-scrollbar {
  width: 6px;
}

.scroll-content::-webkit-scrollbar-track {
  background: #f5f5f5;
  border-radius: 3px;
}

.scroll-content::-webkit-scrollbar-thumb {
  background: #d9d9d9;
  border-radius: 3px;
}

.scroll-content::-webkit-scrollbar-thumb:hover {
  background: #bfbfbf;
}

.leave-application-page .form-card {
  margin-bottom: 20px;
}

.leave-application-page .card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.leave-application-page .card-header .title {
  font-size: 18px;
  font-weight: bold;
}

.leave-application-page .application-form .el-divider {
  margin: 30px 0 20px;
}

.leave-application-page .form-hint {
  margin-left: 10px;
  font-size: 12px;
  color: #909399;
}

.leave-application-page .process-preview .timeline-content h4 {
  margin: 0 0 5px 0;
  font-size: 14px;
}

.leave-application-page .process-preview .timeline-content p {
  margin: 0;
  font-size: 12px;
}

.leave-application-page .process-preview .timeline-content .text-gray {
  color: #909399;
}

.info-card {
  margin-top: 20px;
}

.approver-info {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 0;
}

.approver-avatar {
  flex-shrink: 0;
}

.approver-details h4 {
  margin: 0 0 8px 0;
  font-size: 16px;
  font-weight: bold;
}

.approver-details p {
  margin: 4px 0;
  font-size: 13px;
  color: #606266;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  color: #909399;
}

.empty-icon {
  margin-bottom: 10px;
  opacity: 0.5;
}

.tips-card {
  margin-top: 20px;
}

.tips-list {
  margin: 0;
  padding-left: 20px;
}

.tips-list li {
  margin: 8px 0;
  font-size: 13px;
  color: #606266;
  line-height: 1.6;
}
</style>
