﻿﻿﻿﻿﻿<template>
  <div class="business-trip-application">
    <div class="main-container">
      <!-- 左侧表单区域 -->
      <div class="form-container">
        <el-card class="form-card">
          <template #header>
            <div class="card-header">
              <span class="title">出差申请</span>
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
            <!-- 基本信息 -->
            <el-divider content-position="left">基本信息</el-divider>
            
            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="出差目的地" prop="destination">
                  <el-input
                    v-model="form.destination"
                    placeholder="请输入出差目的地"
                    maxlength="100"
                  />
                </el-form-item>
              </el-col>
            </el-row>

            <el-row :gutter="20">
              <el-col :span="12">
                <el-form-item label="是否紧急">
                  <el-switch
                    v-model="form.isUrgent"
                    active-text="紧急"
                    inactive-text="普通"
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

        <!-- 时间信息 -->
        <el-divider content-position="left">时间信息</el-divider>

        <el-form-item label="出差时长">
          <el-radio-group v-model="form.durationType" @change="onDurationTypeChange">
            <el-radio label="halfDay">半天 (0.5天)</el-radio>
            <el-radio label="fullDay">一天 (1天)</el-radio>
            <el-radio label="custom">自定义</el-radio>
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
                @change="onDateChange"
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
                @change="onDateChange"
              />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="上午/下午" v-if="form.durationType === 'halfDay'">
          <el-radio-group v-model="form.halfDayPeriod">
            <el-radio label="上午">上午</el-radio>
            <el-radio label="下午">下午</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="半天日期" v-if="form.durationType === 'custom'">
          <HalfDayDateSelector
            v-model="form.halfDayDates"
            :start-date="form.startDate"
            :end-date="form.endDate"
            @change="calcDays"
          />
        </el-form-item>

        <el-form-item label="出差天数">
          <el-input v-model="form.days" disabled placeholder="自动计算" style="width: 120px">
            <template #append>天</template>
          </el-input>
        </el-form-item>

        <!-- 出差意向 -->
        <el-divider content-position="left">出差详情</el-divider>
        
        <el-form-item label="出差意向" prop="purpose">
          <el-input
            v-model="form.purpose"
            type="textarea"
            :rows="3"
            placeholder="请详细描述出差意向和预期成果"
            maxlength="500"
            show-word-limit
          />
        </el-form-item>

        <!-- 行程安排 -->
        <el-form-item label="行程安排">
          <div class="itinerary-list">
            <div
              v-for="(item, index) in form.itinerary"
              :key="index"
              class="itinerary-item"
            >
              <el-row :gutter="10">
                <el-col :span="6">
                  <el-date-picker
                    v-model="item.date"
                    type="date"
                    placeholder="日期"
                    value-format="YYYY-MM-DD"
                    style="width: 100%"
                  />
                </el-col>
                <el-col :span="6">
                  <el-input v-model="item.location" placeholder="地点" />
                </el-col>
                <el-col :span="10">
                  <el-input v-model="item.activity" placeholder="活动安排" />
                </el-col>
                <el-col :span="2">
                  <el-button type="danger" circle @click="removeItinerary(index)">
                    <el-icon><Delete /></el-icon>
                  </el-button>
                </el-col>
              </el-row>
            </div>
            <el-button type="primary" plain @click="addItinerary">
              <el-icon><Plus /></el-icon>添加行程
            </el-button>
          </div>
        </el-form-item>

        <!-- 费用明细 -->
        <el-divider content-position="left">费用明细</el-divider>
        
        <el-row :gutter="20">
          <el-col :span="8">
            <el-form-item label="交通费">
              <el-input-number
                v-model="form.costBreakdown.transport"
                :min="0"
                :precision="2"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="住宿费">
              <el-input-number
                v-model="form.costBreakdown.accommodation"
                :min="0"
                :precision="2"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="餐饮费">
              <el-input-number
                v-model="form.costBreakdown.meals"
                :min="0"
                :precision="2"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="20">
          <el-col :span="8">
            <el-form-item label="其他费用">
              <el-input-number
                v-model="form.costBreakdown.other"
                :min="0"
                :precision="2"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="16">
            <el-form-item label="费用总计">
              <el-input v-model="totalCost" disabled style="width: 200px">
                <template #append>元</template>
              </el-input>
            </el-form-item>
          </el-col>
        </el-row>

        <!-- 其他信息 -->
        <el-divider content-position="left">其他信息</el-divider>
        
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="住宿安排">
              <el-input v-model="form.accommodation" placeholder="请输入住宿安排" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="交通方式" prop="transport">
              <el-select v-model="form.transport" placeholder="请选择交通方式" style="width: 100%">
                <el-option label="飞机" value="飞机" />
                <el-option label="高铁" value="高铁" />
                <el-option label="火车" value="火车" />
                <el-option label="汽车" value="汽车" />
                <el-option label="自驾" value="自驾" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="同行人员" prop="accompanyPersons">
          <el-select
            v-model="form.accompanyPersons"
            multiple
            filterable
            remote
            :remote-method="searchEmployees"
            placeholder="请选择同行人员"
            style="width: 100%"
          >
            <el-option
              v-for="emp in employeeOptions"
              :key="emp.id"
              :label="emp.name + ' (' + emp.department + ')'"
              :value="emp.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="客户信息">
          <el-input
            v-model="form.customerInfo"
            type="textarea"
            :rows="2"
            placeholder="请填写客户名称、联系人等信息"
          />
        </el-form-item>

        <!-- 附件 -->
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
              <div class="el-upload__tip">支持上传行程单、审批单等材料，单个文件不超过50MB</div>
            </template>
          </el-upload>
        </el-form-item>

        <el-divider content-position="left">补录</el-divider>

        <el-form-item label="事后补录">
          <el-switch v-model="form.isSupplementary" />
          <span class="supplementary-tip">开启后表示本次出差为事后补录，需填写补录说明</span>
        </el-form-item>

        <el-form-item v-if="form.isSupplementary" label="补录说明" prop="supplementaryReason">
          <el-input
            v-model="form.supplementaryReason"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="请说明为何未在出差前提交申请"
          />
        </el-form-item>

        <!-- 提交按钮 -->
        <el-form-item>
          <el-button type="primary" @click="submitForm" :loading="submitting">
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
                  <h4>直接主管审批</h4>
                  <p class="text-gray">直属上级</p>
                </div>
              </el-timeline-item>

              <el-timeline-item type="warning" :hollow="true">
                <template #dot>
                  <el-icon><UserFilled /></el-icon>
                </template>
                <div class="timeline-content">
                  <h4>部门经理审批</h4>
                  <p class="text-gray">自动分配</p>
                </div>
              </el-timeline-item>



              <el-timeline-item 
                v-if="totalCost >= 5000"
                type="warning" 
                :hollow="true"
              >
                <template #dot>
                  <el-icon><UserFilled /></el-icon>
                </template>
                <div class="timeline-content">
                  <h4>财务审核</h4>
                  <p class="text-gray">费用 > 5000时触发</p>
                </div>
              </el-timeline-item>

              <el-timeline-item type="success" :hollow="true">
                <template #dot>
                  <el-icon><CircleCheck /></el-icon>
                </template>
                <div class="timeline-content">
                  <h4>审批完成</h4>
                  <p class="text-gray">出差批准</p>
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
              <li>审批进度可在个人中心查看</li>
              <li>审批完成后结果将下发到您手中</li>
            </ul>
          </el-card>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { ElMessage } from 'element-plus';
import { User, UserFilled, CircleCheck, Plus, Delete } from '@element-plus/icons-vue';
import { createBusinessTrip } from '@/services/workflow';
import { getEmployees, uploadAttachmentFiles, getBusinessTrips, resubmitBusinessTrip } from '@/services/api';
import { cnTextRule, cnNameRule, mobileRule, amountRule, codeRule } from '../utils/fieldValidators'
import HalfDayDateSelector from '../components/HalfDayDateSelector.vue'
import { calcDaysWithHalf, lastHalfPeriod, serializeHalfDates, parseHalfDates, fromLegacyHalfPeriod } from '../utils/halfDayDates'

const router = useRouter()
const route = useRoute();
const formRef = ref();
const submitting = ref(false);
// 重新提交模式：携带 ?id= 进入时回填原数据，退回场景高亮退回理由
const editId = route.query.id ? Number(route.query.id) : null
const isResubmit = ref(false)
const returnReason = ref('')
const employeeOptions = ref([]);
const approverOptions = ref([]);
const fileList = ref<any[]>([]);

const currentUser = computed(() => {
  const userStr = localStorage.getItem('user');
  return userStr ? JSON.parse(userStr) : null;
});

const selectedApprover = computed(() => {
  return approverOptions.value.find(emp => emp.id === form.approver) || null;
});

const form = reactive({
  destination: '',
  durationType: 'custom',
  isUrgent: false,
  estimatedCost: 0,
  startDate: '',
  endDate: '',
  days: '',
  halfDayPeriod: '',
  halfDayDates: [] as any[],
  purpose: '',
  itinerary: [] as any[],
  costBreakdown: {
    transport: 0,
    accommodation: 0,
    meals: 0,
    other: 0
  },
  accommodation: '',
  transport: '',
  accompanyPersons: [],
  customerInfo: '',
  approver: '',
  isSupplementary: false,
  supplementaryReason: ''
});

const rules = {
  destination: [
    { required: true, message: '请输入出差目的地', trigger: ['blur', 'change'] }, cnTextRule('出差目的地', { max: 200 })
  ],
  approver: [
    { required: true, message: '请选择审批人', trigger: 'change' }
  ],
  startDate: [
    { required: true, message: '请选择开始日期', trigger: 'change' }
  ],
  endDate: [
    { required: true, message: '请选择结束日期', trigger: 'change' }
  ],
  purpose: [
    { required: true, message: '请输入出差目的', trigger: ['blur', 'change'] }, cnTextRule('出差事由', { max: 500 })
  ],
  transport: [
    { required: true, message: '请选择交通方式', trigger: 'change' }
  ],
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
};

const onDurationTypeChange = () => {
  if (form.durationType === 'halfDay') {
    form.endDate = form.startDate
    form.days = form.startDate ? '0.5' : ''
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

const onDateChange = () => {
  if (form.durationType === 'halfDay') {
    form.endDate = form.startDate
    form.days = form.startDate ? '0.5' : ''
  } else if (form.durationType === 'fullDay') {
    form.endDate = form.startDate
    form.days = form.startDate ? '1' : ''
  } else if (form.durationType === 'custom') {
    calcDays()
  }
}

const calcDays = () => {
  const days = calcDaysWithHalf(form.startDate, form.endDate, form.halfDayDates)
  form.days = days > 0 ? String(days) : ''
}

const totalCost = computed(() => {
  const { transport, accommodation, meals, other } = form.costBreakdown;
  return (transport || 0) + (accommodation || 0) + (meals || 0) + (other || 0);
});

const disabledEndDate = (time: Date) => {
  if (!form.startDate) return false;
  return time.getTime() < new Date(form.startDate).getTime();
};

// 重新提交：回填原申请数据，并展示审批人退回理由
const loadForEdit = async () => {
  if (!editId) return
  try {
    const response = await getBusinessTrips()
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
        // 同行人员：数据库存 JSON 字符串（如 '["6","7"]'），el-select multiple 需要数字 id 数组才能回显标签
        const parseJson = (v: any, fallback: any) => {
          if (Array.isArray(v) || (v && typeof v === 'object')) return v
          if (typeof v === 'string' && v.trim()) {
            try { return JSON.parse(v) } catch (e) { return fallback }
          }
          return fallback
        }
        const companions = parseJson(rec.accompany_persons ?? camel.accompanyPersons, [])
        form.accompanyPersons = (Array.isArray(companions) ? companions : [])
          .map((x: any) => Number(x))
          .filter((x: number) => !isNaN(x))
        // 费用明细：数据库为 JSON 字符串，需解析为对象并与默认结构合并
        const cb = parseJson(rec.cost_breakdown ?? camel.costBreakdown, null)
        if (cb && typeof cb === 'object' && !Array.isArray(cb)) {
          form.costBreakdown = { ...form.costBreakdown, ...cb }
        }
        // 行程明细：数据库为 JSON 字符串，需解析为数组
        const it = parseJson(rec.itinerary ?? camel.itinerary, null)
        if (Array.isArray(it)) form.itinerary = it
        // 半天日期多选回填：优先 halfDayDates，兼容旧版「最后半天」halfDayPeriod
        form.halfDayDates = parseHalfDates(rec.halfDayDates ?? camel.halfDayDates)
        if (!form.halfDayDates.length) {
          form.halfDayDates = fromLegacyHalfPeriod(form.endDate, rec.halfDayPeriod ?? form.halfDayPeriod)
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
        form.supplementaryReason = rec.supplementary_reason || ''
      }
    }
  } catch (error) {
    console.error('加载原申请数据失败:', error)
  }
}

const submitForm = async () => {
  if (!formRef.value) return;

  await formRef.value.validate(async (valid: boolean) => {
    if (valid) {
      if (!currentUser.value?.id) {
        ElMessage.error('请先登录');
        return;
      }

      submitting.value = true;
      try {
        let attachments = null;
        if (fileList.value.length > 0) {
          const files = fileList.value.map((item: any) => item.raw).filter(Boolean) as File[];
          const uploadRes = await uploadAttachmentFiles(files, currentUser.value.id, 'business-trip');
          if (!uploadRes.success) {
            ElMessage.error(uploadRes.message || '附件上传失败');
            return;
          }
          attachments = JSON.stringify(uploadRes.data || []);
        }
        const submitData = {
          ...form,
          estimatedCost: totalCost.value,
          days: form.days || '1',
          halfDayPeriod: form.durationType === 'halfDay'
            ? form.halfDayPeriod
            : (form.durationType === 'custom' ? (lastHalfPeriod(form.halfDayDates) || null) : null),
          halfDayDates: form.durationType === 'custom' ? serializeHalfDates(form.halfDayDates) : null,
          applicantId: currentUser.value.id,
          applicantName: currentUser.value.name,
          approverId: form.approver,
          approver: selectedApprover.value?.name || '',
          attachments
        };

        const response = editId
          ? await resubmitBusinessTrip(editId, submitData)
          : await createBusinessTrip(submitData);

        if (response.success) {
          ElMessage.success(editId ? '重新提交成功' : '出差申请提交成功');
          router.replace('/oa-office?tab=businessTrip');
        } else {
          ElMessage.error(response.message || '提交失败');
        }
      } catch (error: any) {
        console.error('提交错误:', error);
        ElMessage.error(error.message || '提交失败');
      } finally {
        submitting.value = false;
      }
    }
  });
};

const addItinerary = () => {
  form.itinerary.push({
    date: '',
    location: '',
    activity: ''
  });
};

const onFileExceed = () => {
  ElMessage.warning('最多只能上传5个附件');
};

const handleFileChange = (file: any, files: any[]) => {
  fileList.value = files;
};

const removeItinerary = (index: number) => {
  form.itinerary.splice(index, 1);
};

const searchEmployees = async (query: string) => {
  try {
    const response = await getEmployees();
    if (response.success) {
      let employees = response.data;
      if (query) {
        employees = employees.filter((emp: any) =>
          emp.name.includes(query) || emp.department.includes(query)
        );
      }
      employeeOptions.value = employees;
    }
  } catch (error) {
    console.error('搜索员工失败:', error);
  }
};

const loadApprovers = async () => {
  try {
    const response = await getEmployees();
    if (response.success) {
      const managers = response.data.filter((emp: any) => {
        const position = emp.position || '';
        return position.includes('总经理') || position.includes('总监') || position.includes('经理');
      });
      approverOptions.value = managers;
      
      const defaultManager = managers.find((emp: any) => emp.name === '陈东') || managers[0];
      if (defaultManager) {
        if (!editId) form.approver = defaultManager.id;
      }
    }
  } catch (error) {
    console.error('获取审批人失败:', error);
  }
};

const goBack = () => {
  router.back();
};

searchEmployees('');
const initPage = async () => {
  await loadApprovers()
  await loadForEdit()
}
initPage()
</script>

<style scoped>
.business-trip-application {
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

.business-trip-application .form-card {
  margin-bottom: 20px;
}

.business-trip-application .card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.business-trip-application .card-header .title {
  font-size: 18px;
  font-weight: bold;
}

.business-trip-application .application-form .el-divider {
  margin: 30px 0 20px;
}

.supplementary-tip {
  margin-left: 12px;
  font-size: 12px;
  color: #909399;
}

.business-trip-application .itinerary-list .itinerary-item {
  margin-bottom: 10px;
  padding: 10px;
  background: #f5f7fa;
  border-radius: 4px;
}

.business-trip-application .process-preview .timeline-content h4 {
  margin: 0 0 5px 0;
  font-size: 14px;
}

.business-trip-application .process-preview .timeline-content p {
  margin: 0;
  font-size: 12px;
}

.business-trip-application .process-preview .timeline-content .text-gray {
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
