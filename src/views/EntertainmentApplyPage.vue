<template>
  <div class="entertainment-apply-page">
    <div class="main-container">
      <div class="form-container">
        <el-card class="form-card">
          <template #header>
            <div class="card-header">
              <span class="title">招待申请</span>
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
            <el-divider content-position="left">招待信息</el-divider>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="客户名称" prop="guestName">
                  <el-input v-model="form.guestName" placeholder="请输入客户名称" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="招待人数" prop="guestCount">
                  <el-input-number v-model="form.guestCount" :min="1" :max="100" style="width: 100%" />
                </el-form-item>
              </el-col>
            </el-row>

            <el-row :gutter="20">
              <el-col :span="12">
            <el-form-item label="招待单位" prop="guestUnit">
              <el-input v-model="form.guestUnit" placeholder="请输入招待单位" />
            </el-form-item>
              </el-col>
              <el-col :span="12">
            <el-form-item label="场　所" prop="location">
              <el-input v-model="form.location" placeholder="请输入招待场所" />
            </el-form-item>
              </el-col>
            </el-row>
            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="费用类型" prop="expenseType">
                  <el-select v-model="form.expenseType" placeholder="请选择" style="width: 100%">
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
                  <el-input v-model.number="form.expenseAmount" type="number" placeholder="请输入金额">
                    <template #prefix>¥</template>
                  </el-input>
                </el-form-item>
              </el-col>
            </el-row>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="招待日期" prop="expenseDate">
                  <el-date-picker
                    v-model="form.expenseDate"
                    type="date"
                    placeholder="选择日期"
                    style="width: 100%"
                    value-format="YYYY-MM-DD"
                  />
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

            <el-divider content-position="left">招待事由</el-divider>

            <el-form-item label="招待事由" prop="purpose">
              <el-input
                v-model="form.purpose"
                type="textarea"
                :rows="4"
                placeholder="请输入招待事由"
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
                  <div class="el-upload__tip">支持上传消费凭证、发票等材料，单个文件不超过50MB</div>
                </template>
              </el-upload>
            </el-form-item>

            <el-divider content-position="left">补录</el-divider>

            <el-form-item label="事后补录">
              <el-switch v-model="form.isSupplementary" />
              <span class="supplementary-tip">开启后表示本次招待为事后补录，需填写补录说明</span>
            </el-form-item>

            <el-form-item v-if="form.isSupplementary" label="补录说明" prop="supplementaryReason">
              <el-input
                v-model="form.supplementaryReason"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                placeholder="请说明为何未在招待发生时提交申请"
              />
            </el-form-item>

            <el-form-item>
              <el-button type="primary" @click="submitForm" :loading="submitting" size="large">
                提交申请
              </el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </div>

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
              <li>招待费用需如实填写</li>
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
import { addEntertainmentExpense, getEmployees, uploadAttachmentFiles, getEntertainmentExpenses, resubmitEntertainment } from '../services/api'
import { cnTextRule, cnNameRule, mobileRule, amountRule, codeRule } from '../utils/fieldValidators'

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
  guestName: '',
  guestUnit: '',
  location: '',
  guestCount: 1,
  expenseType: '',
  expenseAmount: null,
  expenseDate: '',
  approver: '',
  purpose: '',
  isSupplementary: false,
  supplementaryReason: ''
})

const rules = {
  guestName: [{ required: true, message: '请输入客户名称', trigger: ['blur', 'change'] }, cnTextRule('招待对象', { max: 100 })],
  guestUnit: [cnTextRule('招待单位', { max: 100 })],
  location: [cnTextRule('招待场所', { max: 100 })],
  expenseType: [{ required: true, message: '请选择费用类型', trigger: 'change' }],
  expenseAmount: [{ required: true, message: '请输入费用金额', trigger: ['blur', 'change'] }, amountRule('费用金额')],
  expenseDate: [{ required: true, message: '请选择招待日期', trigger: 'change' }],
  purpose: [{ required: true, message: '请输入招待事由', trigger: ['blur', 'change'] }, cnTextRule('招待事由', { max: 500 })],
  approver: [{ required: true, message: '请选择审批人', trigger: 'change' }],
  supplementaryReason: [
    {
      validator: (rule: any, value: string, cb: any) => {
        if (form.isSupplementary && !value) cb(new Error('开启补录时必须填写补录说明'))
        else cb()
      },
      trigger: ['blur', 'change']
    },
    cnTextRule('补录说明', { max: 500 })
  ]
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
    const response = await getEntertainmentExpenses()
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
        // 审批人：表单存员工 id，接口返回姓名（rec.approver 为姓名字符串）
        if (rec.approver) {
          const opt = approverOptions.value.find((o: any) => o.name === rec.approver)
          if (opt) form.approver = opt.id
          else if (!form.approver) form.approver = rec.approver
        }
        returnReason.value = rec.return_reason || ''
        // 补录开关需为布尔值，数据库返回 0/1
        form.isSupplementary = !!Number(rec.is_supplementary || 0)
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
      submitting.value = true
      try {
        const username = localStorage.getItem('username') || '当前用户'
        const approverName = selectedApprover.value?.name || ''
        let attachments = null
        if (fileList.value.length > 0) {
          const files = fileList.value.map((item: any) => item.raw).filter(Boolean) as File[]
          const uploadRes = await uploadAttachmentFiles(files, currentUser.value?.id, 'entertainment')
          if (!uploadRes.success) {
            ElMessage.error(uploadRes.message || '附件上传失败')
            return
          }
          attachments = JSON.stringify(uploadRes.data || [])
        }
        const data = {
          applicant: username,
          guestName: form.guestName,
          guestUnit: form.guestUnit,
          location: form.location,
          guestCount: form.guestCount,
          expenseType: form.expenseType,
          expenseAmount: form.expenseAmount,
          expenseDate: form.expenseDate,
          purpose: form.purpose,
          approver: approverName,
          attachments,
          isSupplementary: form.isSupplementary ? 1 : 0,
          supplementaryReason: form.isSupplementary ? form.supplementaryReason : ''
        }
        const response = editId
          ? await resubmitEntertainment(editId, data)
          : await addEntertainmentExpense(data)
        if (response.success) {
          ElMessage.success(editId ? '重新提交成功' : '招待费申请已提交')
          router.replace('/oa-office?tab=entertainment')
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
.entertainment-apply-page {
  padding: 20px;
  width: 100%;
  box-sizing: border-box;
}

.supplementary-tip {
  margin-left: 12px;
  font-size: 12px;
  color: #909399;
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

.entertainment-apply-page .form-card {
  margin-bottom: 20px;
}

.entertainment-apply-page .card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.entertainment-apply-page .card-header .title {
  font-size: 18px;
  font-weight: bold;
}

.entertainment-apply-page .application-form .el-divider {
  margin: 30px 0 20px;
}

.entertainment-apply-page .process-preview .timeline-content h4 {
  margin: 0 0 5px 0;
  font-size: 14px;
}

.entertainment-apply-page .process-preview .timeline-content p {
  margin: 0;
  font-size: 12px;
}

.entertainment-apply-page .process-preview .timeline-content .text-gray {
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
