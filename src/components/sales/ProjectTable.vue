<template>
  <div class="ft-panel">
    <div class="ft-toolbar">
      <div class="ft-filters">
        <el-input v-model="filter.keyword" placeholder="客户名称" clearable style="width:200px" @keyup.enter="load" />
        <el-input v-model="filter.month" placeholder="申报月份 如 2024-07" clearable style="width:160px" @keyup.enter="load" />
        <el-select v-model="visitMonthModel" placeholder="拜访月份：全部" clearable style="width:170px">
          <el-option v-for="m in visitMonths" :key="m" :label="monthLabel(m)" :value="m" />
        </el-select>
        <el-button type="primary" @click="load">查询</el-button>
        <el-button @click="refreshAll">刷新</el-button>
      </div>
      <div class="ft-actions">
        <el-button v-if="perm.canWrite" type="primary" @click="openEdit()">+ 新增</el-button>
        <el-button v-if="perm.canWrite" @click="importVisible = true">导入 Excel</el-button>
      </div>
    </div>

    <div class="ft-table-wrapper">
      <el-table :data="list" v-loading="loading" stripe style="width:100%" :row-class-name="rowCls">
        <el-table-column type="index" label="序号" width="96" :index="indexMethod" align="center">
          <template #default="{ row, $index }">
            <span>{{ indexMethod($index) }}</span>
            <span v-if="rowBadge(row)" class="sft-badge" :class="rowBadge(row) === '新增' ? 'sft-badge-new' : 'sft-badge-upd'">{{ rowBadge(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="customer_name" label="客户名称" min-width="260" :resizable="true" show-overflow-tooltip>
          <template #default="{ row }">
            <el-button link size="small" @click.stop="emit('customer-click', row.customer_name)">{{ row.customer_name }}</el-button>
          </template>
        </el-table-column>
        <el-table-column prop="unit_nature" label="单位性质" width="120" />
        <el-table-column prop="report_date" label="日期" width="110" />
        <el-table-column prop="project_owner" label="项目负责人" width="120" />
        <el-table-column prop="project_budget" label="项目预算" width="120" />
        <el-table-column prop="report_month" label="申报月份" width="100" />
        <el-table-column label="拜访记录" width="90" class-name="cell-visit">
          <template #default="{ row }">
            <el-button link :type="Number(row.visit_count || 0) > 0 ? 'primary' : 'info'" size="small" @click.stop="onVisitClick(row)">{{ Number(row.visit_count || 0) }} 条</el-button>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="210" fixed="right">
          <template #default="{ row }">
            <div class="op-cell">
              <el-button v-if="perm.canWrite" size="small" @click="openEdit(row)" class="op-fill-primary">编辑</el-button>
              <el-button size="small" @click="openVersions(row)" class="op-fill-view">版本</el-button>
              <el-button v-if="perm.canWrite" size="small" @click="openTransfer(row)" class="op-fill-primary">转交</el-button>
              <el-button v-if="perm.canWrite" size="small" @click="remove(row)" class="op-fill-danger">删除</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-pagination
      v-model:current-page="page"
      :page-size="pageSize"
      :page-sizes="[10, 20, 50, 100]"
      :total="total"
      layout="total, sizes, prev, pager, next"
      class="ft-pagination"
      @current-change="load"
      @size-change="onSizeChange"
    />

    <el-dialog v-model="editVisible" :title="editForm.id ? '编辑大项目进展' : '新增大项目进展'" width="1000px" align-center destroy-on-close>
      <div class="dialog-body">
        <el-tabs v-model="projectTab">
        <el-tab-pane label="客户全貌" name="base">
          <el-form :model="editForm" label-width="130px">
            <el-form-item label="客户名称"><el-input v-model="editForm.customer_name" /></el-form-item>
            <el-form-item label="申报日期"><el-date-picker v-model="editForm.report_date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
            <el-form-item label="单位性质"><el-input v-model="editForm.unit_nature" /></el-form-item>
            <el-form-item label="人员规模"><el-input v-model="editForm.staff_size" /></el-form-item>
            <el-form-item label="资金状况"><el-input v-model="editForm.financial_status" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="现有网络覆盖"><el-input v-model="editForm.network_coverage" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="服务器及机房"><el-input v-model="editForm.server_room" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="是否用友老客户"><el-input v-model="editForm.is_uf_customer" /></el-form-item>
            <el-form-item label="信息化规划"><el-input v-model="editForm.informatization_plan" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="3-5年规划"><el-input v-model="editForm.plan_3_5_years" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="信息化项目预算"><el-input v-model="editForm.project_budget" /></el-form-item>
            <el-form-item label="客户其他情况"><el-input v-model="editForm.other_intro" type="textarea" :rows="3" /></el-form-item>
          </el-form>
        </el-tab-pane>
        <el-tab-pane label="关键人物" name="persons">
          <div v-for="(p, idx) in editForm.key_persons" :key="idx" class="sub-section">
            <div class="sub-title">{{ p.role_type }} <el-button text size="small" type="danger" @click="editForm.key_persons.splice(idx,1)">删除</el-button></div>
            <el-form label-width="100px">
              <el-form-item label="角色"><el-input v-model="p.role_type" /></el-form-item>
              <el-form-item label="职务"><el-input v-model="p.position" /></el-form-item>
              <el-form-item label="姓名"><el-input v-model="p.name" /></el-form-item>
              <el-form-item label="电话"><el-input v-model="p.phone" /></el-form-item>
              <el-form-item label="办公室"><el-input v-model="p.office" /></el-form-item>
              <el-form-item label="支持度"><el-input v-model="p.support_level" /></el-form-item>
              <el-form-item label="受谁影响"><el-input v-model="p.influenced_by" /></el-form-item>
              <el-form-item label="能影响谁"><el-input v-model="p.can_influence" /></el-form-item>
              <el-form-item label="关注焦点"><el-input v-model="p.focus" type="textarea" :rows="2" /></el-form-item>
              <el-form-item label="关系"><el-input v-model="p.relationship" type="textarea" :rows="2" /></el-form-item>
              <el-form-item label="私人喜好"><el-input v-model="p.personal_hobby" type="textarea" :rows="2" /></el-form-item>
            </el-form>
          </div>
          <el-button type="primary" size="small" @click="addPerson">+ 添加关键人物</el-button>
        </el-tab-pane>
        <el-tab-pane label="项目背景/需求" name="bg">
          <el-form :model="editForm" label-width="150px">
            <el-form-item label="项目立项时间"><el-input v-model="editForm.project_start_time" /></el-form-item>
            <el-form-item label="项目负责人"><el-input v-model="editForm.project_owner" /></el-form-item>
            <el-form-item label="领导是否重视"><el-input v-model="editForm.leader_attention" /></el-form-item>
            <el-form-item label="准备上线模块"><el-input v-model="editForm.planned_online_modules" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="是否招投标"><el-input v-model="editForm.is_bidding" /></el-form-item>
            <el-form-item label="可扩展模块"><el-input v-model="editForm.expandable_modules" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="项目价值"><el-input v-model="editForm.project_value" type="textarea" :rows="3" /></el-form-item>
            <el-form-item label="客户对功能需求"><el-input v-model="editForm.func_requirements" type="textarea" :rows="3" /></el-form-item>
            <el-form-item label="最重要功能需求"><el-input v-model="editForm.key_func_requirement" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="迫切需要解决"><el-input v-model="editForm.urgent_problems" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="是否认可产品化"><el-input v-model="editForm.accept_product_delivery" /></el-form-item>
            <el-form-item label="是否需要二次开发"><el-input v-model="editForm.need_secondary_dev" /></el-form-item>
            <el-form-item label="功能偏差"><el-input v-model="editForm.func_deviation" type="textarea" :rows="2" /></el-form-item>
          </el-form>
        </el-tab-pane>
        <el-tab-pane label="商务/竞争/风险" name="biz">
          <el-form :model="editForm" label-width="150px">
            <el-form-item label="当前进展情况"><el-input v-model="editForm.current_progress" type="textarea" :rows="3" /></el-form-item>
            <el-form-item label="客户对我们的评价"><el-input v-model="editForm.customer_evaluation" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="我们的优劣势"><el-input v-model="editForm.our_pros_cons" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="目前困难"><el-input v-model="editForm.current_difficulties" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="售前支持内容"><el-input v-model="editForm.pre_support_content" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="需求风险"><el-input v-model="editForm.risk_customer_demand" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="商务关系风险"><el-input v-model="editForm.risk_business_relationship" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="竞争对手风险"><el-input v-model="editForm.risk_competitor" type="textarea" :rows="2" /></el-form-item>
            <el-form-item label="项目上线风险"><el-input v-model="editForm.risk_project_online" type="textarea" :rows="2" /></el-form-item>
          </el-form>
        </el-tab-pane>
        <el-tab-pane label="竞争对手" name="competitors">
          <div v-for="(c, idx) in editForm.competitors" :key="idx" class="sub-section">
            <div class="sub-title">竞争对手 {{ idx+1 }} <el-button text size="small" type="danger" @click="editForm.competitors.splice(idx,1)">删除</el-button></div>
            <el-form label-width="100px">
              <el-form-item label="名称"><el-input v-model="c.name" /></el-form-item>
              <el-form-item label="客户认可度"><el-input v-model="c.recognition" /></el-form-item>
              <el-form-item label="报价情况"><el-input v-model="c.price" type="textarea" :rows="2" /></el-form-item>
              <el-form-item label="客户关系"><el-input v-model="c.relationship" type="textarea" :rows="2" /></el-form-item>
              <el-form-item label="优势"><el-input v-model="c.advantage" type="textarea" :rows="2" /></el-form-item>
              <el-form-item label="劣势"><el-input v-model="c.disadvantage" type="textarea" :rows="2" /></el-form-item>
            </el-form>
          </div>
          <el-button type="primary" size="small" @click="addCompetitor">+ 添加竞争对手</el-button>
        </el-tab-pane>
        <el-tab-pane label="拜访记录" name="visits">
          <div v-for="(v, idx) in editForm.visit_records" :key="idx" class="sub-section">
            <div class="sub-title">拜访记录 {{ idx+1 }} <el-button text size="small" type="danger" @click="editForm.visit_records.splice(idx,1)">删除</el-button></div>
            <el-form label-width="100px">
              <el-form-item label="时间"><el-input v-model="v.visit_time" /></el-form-item>
              <el-form-item label="沟通纪录"><el-input v-model="v.communication_record" type="textarea" :rows="3" /></el-form-item>
              <el-form-item label="下一步策略"><el-input v-model="v.next_strategy" type="textarea" :rows="2" /></el-form-item>
            </el-form>
          </div>
          <el-button type="primary" size="small" @click="addVisit">+ 添加拜访记录</el-button>
        </el-tab-pane>
      </el-tabs>
      </div>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="editVisible = false">取消</el-button>
          <el-button type="primary" :loading="saving" @click="save">保存</el-button>
        </span>
      </template>
    </el-dialog>

    <DiffDialog v-model="diffVisible" type="project" :record-id="diffRecordId" />
    <ImportDialog v-model="importVisible" type="project" @success="onImportSuccess" />
    <TransferDialog v-model="transferVisible" mode="single" type="project" :id="transferRow?.id ?? null" :current-owner="transferRow?.owner || ''" @done="onTransferDone" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { salesFetchJSON } from './salesApi'
import DiffDialog from './DiffDialog.vue'
import ImportDialog from './ImportDialog.vue'
import TransferDialog from './TransferDialog.vue'
import { useSalesRowHighlight } from './useSalesRowHighlight'
import './salesRowHighlight.css'

const props = defineProps<{ perm: any, visitMonth?: string, visitMonths?: string[] }>()
const emit = defineEmits(['customer-click', 'refresh-stats', 'open-visit-records', 'update:visitMonth'])
const { rowCls, rowBadge, markSeen } = useSalesRowHighlight('project', () => { list.value = [...list.value] })
const visitMonthModel = computed({
  get: () => props.visitMonth || '',
  set: (v: string) => emit('update:visitMonth', v)
})
const monthLabel = (m: string) => { const [y, mm] = String(m).split('-'); return `${y}年${Number(mm)}月` }
watch(() => props.visitMonth, () => { page.value = 1; load() })
const onVisitClick = (row: any) => { markSeen(row); emit('open-visit-records', row.customer_name, props.visitMonth || '') }
const list = ref<any[]>([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const indexMethod = (index: number) => (page.value - 1) * pageSize.value + index + 1
const filter = ref({ keyword: '', month: '' })
// 刷新=清空所有搜索条件（含拜访月份）并回到第一页，展示全部数据
function refreshAll() {
  filter.value = { keyword: '', month: '' }
  page.value = 1
  if (props.visitMonth) emit('update:visitMonth', '')
  else load()
}
const editVisible = ref(false)
const diffVisible = ref(false)
const diffRecordId = ref<number | null>(null)
const transferVisible = ref(false)
const transferRow = ref<any>(null)
const saving = ref(false)
const projectTab = ref('base')
const importVisible = ref(false)

const emptyForm = () => ({
  customer_name: '', report_date: '', unit_nature: '', staff_size: '', financial_status: '', network_coverage: '',
  server_room: '', is_uf_customer: '', informatization_plan: '', plan_3_5_years: '', project_budget: '', other_intro: '',
  project_start_time: '', project_owner: '', leader_attention: '', planned_online_modules: '', is_bidding: '',
  expandable_modules: '', project_value: '', current_progress: '', customer_evaluation: '', our_pros_cons: '',
  current_difficulties: '', pre_support_content: '', risk_customer_demand: '', risk_business_relationship: '',
  risk_competitor: '', risk_project_online: '', action_plan_business: '', action_plan_product: '',
  action_plan_solution: '', action_plan_meeting: '', support_time: '', sales_plan: '', next_plan_arrangement: '',
  filler: '', func_requirements: '', key_func_requirement: '', urgent_problems: '', accept_product_delivery: '',
  need_secondary_dev: '', func_deviation: '', key_persons: [], competitors: [], visit_records: []
})
const editForm = ref<any>(emptyForm())
// 详情接口真正加载成功，才允许在保存时替换三张子表；
// 接口被权限拦截(403)时表单只剩列表行，子表为空，若照旧提交会清空客户的历史拜访记录。
const childrenLoaded = ref(true)

async function load() {
  loading.value = true
  try {
    const qs = new URLSearchParams()
    if (filter.value.keyword) qs.set('keyword', filter.value.keyword)
    if (filter.value.month) qs.set('month', filter.value.month)
    if (props.visitMonth) qs.set('visitMonth', props.visitMonth)
    qs.set('page', String(page.value))
    qs.set('pageSize', String(pageSize.value))
    const json = await salesFetchJSON(`/api/sales-four-tables/project?${qs.toString()}`)
    if (json.success) { list.value = json.data.list; total.value = json.data.total }
  } catch (e: any) { ElMessage.error('加载失败: ' + e.message) }
  finally { loading.value = false }
}

async function openEdit(row?: any) {
  if (row) markSeen(row)
  if (row?.id) {
    try {
      const json = await salesFetchJSON(`/api/sales-four-tables/project/${row.id}`)
      if (json.success && json.data) {
        editForm.value = { ...emptyForm(), ...json.data }
        childrenLoaded.value = true
      } else {
        // 无权限查看完整详情：仍允许改主表字段，但本次保存绝不替换子表
        editForm.value = { ...emptyForm(), ...row }
        childrenLoaded.value = false
        ElMessage.warning('完整详情加载失败，本次保存不会改动拜访记录等子表')
      }
    } catch (e: any) {
      editForm.value = { ...emptyForm(), ...row }
      childrenLoaded.value = false
      ElMessage.warning('完整详情加载失败，本次保存不会改动拜访记录等子表')
    }
  } else {
    editForm.value = emptyForm()
    childrenLoaded.value = true
  }
  editVisible.value = true
  projectTab.value = 'base'
}

function addPerson() { editForm.value.key_persons.push({ role_type: '', position: '', name: '', phone: '', office: '', support_level: '', influenced_by: '', can_influence: '', focus: '', relationship: '', personal_hobby: '' }) }
function addCompetitor() { editForm.value.competitors.push({ name: '', recognition: '', price: '', relationship: '', advantage: '', disadvantage: '' }) }
function addVisit() { editForm.value.visit_records.push({ visit_time: '', communication_record: '', next_strategy: '' }) }

async function save() {
  saving.value = true
  try {
    const url = '/api/sales-four-tables/project' + (editForm.value.id ? `/${editForm.value.id}` : '')
    const method = editForm.value.id ? 'PUT' : 'POST'
    // 只有详情加载成功才声明「可以替换子表」，避免空表单把历史拜访记录删光
    const payload = { ...editForm.value, replace_children: childrenLoaded.value }
    const json = await salesFetchJSON(url, { method, body: JSON.stringify(payload) })
    if (json.success) { ElMessage.success('保存成功'); editVisible.value = false; load(); emit('refresh-stats') }
    else ElMessage.error(json.message || '保存失败')
  } catch (e: any) { ElMessage.error('保存失败: ' + e.message) }
  finally { saving.value = false }
}

async function remove(row: any) {
  try {
    await ElMessageBox.confirm('确定删除该记录吗？', '提示', { type: 'warning' })
    const json = await salesFetchJSON(`/api/sales-four-tables/project/${row.id}`, { method: 'DELETE' })
    if (json.success) { ElMessage.success('删除成功'); load(); emit('refresh-stats') }
    else ElMessage.error(json.message || '删除失败')
  } catch {}
}

function openTransfer(row: any) { transferRow.value = row; transferVisible.value = true }
function onTransferDone() { load() }
function openVersions(row: any) { markSeen(row); diffRecordId.value = row.id; diffVisible.value = true }
function onImportSuccess() { load(); emit('refresh-stats') }
function onSizeChange(s: number) { pageSize.value = s; page.value = 1; load() }
onMounted(load)
defineExpose({ load })
</script>

<style scoped>
.ft-panel { background: #fff; border-radius: 8px; padding: 1rem; }
.ft-toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; gap: 1rem; flex-wrap: wrap; }
.ft-filters { display: flex; gap: 0.5rem; }
.ft-actions { display: flex; gap: 0.5rem; }
.ft-pagination { margin-top: 1rem; justify-content: flex-end; }
.sub-section { border: 1px solid #eee; border-radius: 8px; padding: 1rem; margin-bottom: 1rem; }
.sub-title { font-weight: 600; margin-bottom: 0.5rem; display: flex; justify-content: space-between; align-items: center; }
.dialog-body { max-height: 60vh; overflow-y: auto; padding-right: 0.5rem; }
.dialog-footer { display: flex; justify-content: flex-end; gap: 0.5rem; }
.ft-table-wrapper { width: 100%; border: 1px solid #ebeef5; border-radius: 4px; }
.op-cell { display: flex; flex-wrap: nowrap; align-items: center; gap: 4px; white-space: nowrap; }
.op-cell :deep(.el-button) { padding: 0 4px; margin-left: 0 !important; margin-right: 0; }
</style>
