<template>
  <div class="ft-panel">
    <div class="ft-toolbar">
      <div class="ft-filters">
        <el-input v-model="filter.keyword" placeholder="客户/客户所属/合作伙伴/owner" clearable style="width:220px" @keyup.enter="load" />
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
      <el-table :data="list" v-loading="loading" stripe style="width:100%" :row-class-name="rowCls" @row-click="(_, __, e) => (e && perm.canWrite) && openEdit(_)">
        <el-table-column type="index" label="序号" width="96" :index="indexMethod" align="center">
          <template #default="{ row, $index }">
            <span>{{ indexMethod($index) }}</span>
            <span v-if="rowBadge(row)" class="sft-badge" :class="rowBadge(row) === '新增' ? 'sft-badge-new' : 'sft-badge-upd'">{{ rowBadge(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="owner" label="owner" width="100" />
        <el-table-column prop="customer_name" label="客户名单" min-width="260" :resizable="true" show-overflow-tooltip>
          <template #default="{ row }">
            <el-button link size="small" class="customer-cell" @click.stop="emit('customer-click', row.customer_name)">{{ row.customer_name }}</el-button>
          </template>
        </el-table-column>
        <el-table-column prop="partner_name" label="客户所属" min-width="140" :resizable="true" show-overflow-tooltip />
        <el-table-column label="拜访记录" width="90" class-name="cell-visit">
          <template #default="{ row }">
            <el-button link :type="Number(row.visit_count || 0) > 0 ? 'primary' : 'info'" size="small" @click.stop="onVisitClick(row)">{{ Number(row.visit_count || 0) }} 条</el-button>
          </template>
        </el-table-column>
        <el-table-column prop="contact" label="联系人" width="100" show-overflow-tooltip />
        <el-table-column prop="phone" label="电话" width="120" show-overflow-tooltip />
        <el-table-column prop="opportunity_assessment" label="主管机会度" width="110" show-overflow-tooltip />
        <el-table-column prop="success_or_giveup" label="成功/放弃" width="110" show-overflow-tooltip />
        <el-table-column prop="report_date" label="申报日期" width="110" />
        <el-table-column prop="product_type" label="产品类型" min-width="120" show-overflow-tooltip />
        <el-table-column prop="estimated_total" label="预计总额" width="110">
          <template #default="{ row }">{{ Number(row.estimated_total || 0).toLocaleString() }}</template>
        </el-table-column>
        <el-table-column prop="sales_status" label="销售状态" width="100" />
        <el-table-column label="归属" width="110">
          <template #default="{ row }">
            <el-tag :type="row.progress_percent >= 100 ? 'success' : (row.progress_percent >= 41 ? 'warning' : 'info')" size="small" effect="light">{{ progressBandLabel(row.progress_percent) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="report_month" label="申报月份" width="100" />
        <el-table-column label="操作" width="210" fixed="right">
          <template #default="{ row }">
            <div class="op-cell">
              <el-button v-if="perm.canWrite" size="small" @click.stop="openEdit(row)" class="op-fill-primary">编辑</el-button>
              <el-button size="small" @click.stop="openVersions(row)" class="op-fill-view">版本</el-button>
              <el-button v-if="perm.canWrite" size="small" @click.stop="openTransfer(row)" class="op-fill-primary">转交</el-button>
              <el-button v-if="perm.canWrite" size="small" @click.stop="remove(row)" class="op-fill-danger">删除</el-button>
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

    <el-dialog v-model="editVisible" :title="editForm.id ? '编辑' + title : '新增' + title" width="1000px" align-center destroy-on-close>
      <div class="dialog-body">
        <el-form :model="editForm" label-width="120px" class="two-col-form">
          <el-form-item label="负责人"><el-input v-model="editForm.owner" /></el-form-item>
          <el-form-item label="销售类型">
            <el-select v-model="editForm.sales_type" placeholder="请选择" style="width:100%">
              <el-option v-for="s in SALES_TYPE_OPTIONS" :key="s" :label="s" :value="s" />
            </el-select>
          </el-form-item>
          <el-form-item label="代理类型">
            <el-select v-model="editForm.revenue_type" placeholder="请选择" style="width:100%">
              <el-option v-for="s in REVENUE_TYPE_OPTIONS" :key="s" :label="s" :value="s" />
            </el-select>
          </el-form-item>
          <el-form-item label="申报日期"><el-date-picker v-model="editForm.report_date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
          <el-form-item label="产品类型"><el-input v-model="editForm.product_type" /></el-form-item>
          <el-form-item label="客户所属"><el-input v-model="editForm.partner_name" /></el-form-item>
          <el-form-item label="合作伙伴"><el-input v-model="editForm.partner" /></el-form-item>
          <el-form-item label="主要竞争对手"><el-input v-model="editForm.competitor" /></el-form-item>
          <el-form-item label="客户名单"><el-input v-model="editForm.customer_name" /></el-form-item>
          <el-form-item label="联系人"><el-input v-model="editForm.contact" /></el-form-item>
          <el-form-item label="电话"><el-input v-model="editForm.phone" /></el-form-item>
          <el-form-item label="站点数"><el-input-number v-model="editForm.site_count" :min="0" style="width:100%" /></el-form-item>
          <el-form-item label="本月回款金额"><el-input-number v-model="editForm.monthly_repayment" :min="0" style="width:100%" /></el-form-item>
          <el-form-item label="本月回款把握度"><el-input v-model="editForm.monthly_confidence" /></el-form-item>
          <el-form-item label="预计总回款额"><el-input-number v-model="editForm.estimated_total" :min="0" style="width:100%" /></el-form-item>
          <el-form-item label="进展状态%">
            <el-input-number v-model="editForm.progress_percent" :min="0" :max="100" style="width:100%" />
          </el-form-item>
          <el-alert
            v-if="predictedDest"
            class="dest-hint"
            :title="`保存后将归入：${DEST_TYPE_LABEL[predictedDest]}`"
            :description="predictedDest === 'deal' ? '迁入成交用户后，合同额、实际金额、回款金额、约定回款日期需在成交用户页签点「待补录」补齐' : ''"
            :type="willMigrate ? 'warning' : 'info'"
            :closable="false"
            show-icon
          />
          <el-form-item label="销售状态">
            <el-select v-model="editForm.sales_status" placeholder="请选择" style="width:100%">
              <el-option v-for="s in salesStatusOptions" :key="s" :label="s" :value="s" />
            </el-select>
          </el-form-item>
          <el-form-item label="预计回款月份"><el-input v-model="editForm.estimated_repay_month" /></el-form-item>
          <el-form-item label="主观机会度"><el-input v-model="editForm.opportunity_assessment" /></el-form-item>
          <el-form-item label="成功/放弃"><el-input v-model="editForm.success_or_giveup" /></el-form-item>
          <el-form-item label="公司级支持"><el-input v-model="editForm.company_support" type="textarea" :rows="2" /></el-form-item>
          <el-form-item label="备注"><el-input v-model="editForm.remark" type="textarea" :rows="2" /></el-form-item>
        </el-form>
      </div>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="editVisible = false">取消</el-button>
          <el-button type="primary" :loading="saving" @click="save">保存</el-button>
        </span>
      </template>
    </el-dialog>

    <ImportDialog v-model="importVisible" :type="type" @success="onImportSuccess" />
    <DiffDialog v-model="diffVisible" :type="type" :record-id="diffRecordId" />
    <TransferDialog v-model="transferVisible" mode="single" :type="type" :id="transferRow?.id ?? null" :current-owner="transferRow?.owner || ''" @done="onTransferDone" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { salesFetch, salesFetchJSON } from './salesApi'
import ImportDialog from './ImportDialog.vue'
import DiffDialog from './DiffDialog.vue'
import TransferDialog from './TransferDialog.vue'
import { SALES_TYPE_OPTIONS, REVENUE_TYPE_OPTIONS, SALES_STATUS_BY_TYPE, destTypeByProgress, progressBandLabel, DEST_TYPE_LABEL } from './salesConstants'
import { useSalesRowHighlight } from './useSalesRowHighlight'
import './salesRowHighlight.css'

const props = defineProps<{ type: 'intention' | 'key', title: string, perm: any, visitMonth?: string, visitMonths?: string[] }>()
const emit = defineEmits(['customer-click', 'progress-jump', 'refresh-stats', 'open-visit-records', 'update:visitMonth'])
const { rowCls, rowBadge, markSeen } = useSalesRowHighlight(props.type, () => { list.value = [...list.value] })
const visitMonthModel = computed({
  get: () => props.visitMonth || '',
  set: (v: string) => emit('update:visitMonth', v)
})
const monthLabel = (m: string) => { const [y, mm] = String(m).split('-'); return `${y}年${Number(mm)}月` }
watch(() => props.visitMonth, () => { page.value = 1; load() })
const onVisitClick = (row: any) => { markSeen(row); emit('open-visit-records', row.customer_name, props.visitMonth || '') }

const salesStatusOptions = computed(() => SALES_STATUS_BY_TYPE[props.type] || [])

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
const importVisible = ref(false)
const diffVisible = ref(false)
const diffRecordId = ref<number | null>(null)
const transferVisible = ref(false)
const transferRow = ref<any>(null)
const saving = ref(false)
const emptyForm = () => ({
  owner: '', sales_type: '', revenue_type: '', report_date: '', product_type: '', partner_name: '', partner: '', competitor: '',
  customer_name: '', contact: '', phone: '', site_count: 0, monthly_repayment: 0, monthly_confidence: '',
  estimated_total: 0, progress_percent: 0, sales_status: '', estimated_repay_month: '', opportunity_assessment: '',
  success_or_giveup: '', company_support: '', remark: ''
})
const editForm = ref<any>(emptyForm())

// 跨表归属透明度：根据进展百分比预测保存后将归入的表，编辑跨表记录时二次确认
const predictedDest = computed(() => destTypeByProgress(editForm.value.progress_percent))
const willMigrate = computed(() => !!editForm.value.id && predictedDest.value !== props.type)

async function load() {
  loading.value = true
  try {
    const qs = new URLSearchParams()
    if (filter.value.keyword) qs.set('keyword', filter.value.keyword)
    if (filter.value.month) qs.set('month', filter.value.month)
    if (props.visitMonth) qs.set('visitMonth', props.visitMonth)
    qs.set('page', String(page.value))
    qs.set('pageSize', String(pageSize.value))
    const json = await salesFetchJSON(`/api/sales-four-tables/${props.type}?${qs.toString()}`)
    if (json.success) {
      list.value = json.data.list
      total.value = json.data.total
    }
  } catch (e: any) { ElMessage.error('加载失败: ' + e.message) }
  finally { loading.value = false }
}

function openEdit(row?: any) {
  if (row) markSeen(row)
  editForm.value = row ? { ...row } : emptyForm()
  editVisible.value = true
}

async function save() {
  // 跨表归属透明度：编辑已有记录且保存后会跨表迁移时，二次确认
  if (editForm.value.id && predictedDest.value !== props.type) {
    try {
      const dealTip = predictedDest.value === 'deal'
        ? ' 注意：漏斗表单不含成交金额字段，迁入后请在成交用户页签点「待补录」补齐合同额、实际金额、回款金额、约定回款日期。'
        : ''
      await ElMessageBox.confirm(
        `保存后该记录将从「${DEST_TYPE_LABEL[props.type]}」迁移到「${DEST_TYPE_LABEL[predictedDest.value]}」（按进展状态 ${editForm.value.progress_percent}% 判定）。${dealTip}是否继续？`,
        '跨表归属确认',
        { type: 'warning', confirmButtonText: '确认迁移', cancelButtonText: '取消' }
      )
    } catch {
      return // 用户取消，不保存
    }
  }
  saving.value = true
  try {
    const url = `/api/sales-four-tables/${props.type}` + (editForm.value.id ? `/${editForm.value.id}` : '')
    const method = editForm.value.id ? 'PUT' : 'POST'
    const json = await salesFetchJSON(url, { method, body: JSON.stringify(editForm.value) })
    if (json.success) {
      const dest = json.data?.destType
      // 同步结果回显（大项目进展 / 客户档案）
      const sync = json.data?.sync
      let msg = '保存成功'
      if (sync) {
        const parts: string[] = []
        if (sync.project?.created) parts.push('已自动带出大项目进展')
        else if (sync.project?.analysisId) parts.push('已同步大项目进展')
        if (sync.customer?.customerId) parts.push('已同步客户档案')
        if (sync.project?.error) parts.push('大项目进展同步失败: ' + sync.project.error)
        if (sync.customer?.error) parts.push('客户档案同步失败: ' + sync.customer.error)
        if (parts.length) msg += '（' + parts.join('；') + '）'
      }
      editVisible.value = false
      load()
      emit('refresh-stats')
      if (dest && dest !== props.type) {
        emit('progress-jump', dest)
        ElMessage.success(`保存成功，记录已归入「${DEST_TYPE_LABEL[dest]}」`)
      } else {
        ElMessage.success(msg)
      }
    } else { ElMessage.error(json.message || '保存失败') }
  } catch (e: any) { ElMessage.error('保存失败: ' + e.message) }
  finally { saving.value = false }
}

function onSizeChange(s: number) { pageSize.value = s; page.value = 1; load() }

async function remove(row: any) {
  try {
    await ElMessageBox.confirm('确定删除该记录吗？', '提示', { type: 'warning' })
    const json = await salesFetchJSON(`/api/sales-four-tables/${props.type}/${row.id}`, { method: 'DELETE' })
    if (json.success) { ElMessage.success('删除成功'); load(); emit('refresh-stats') }
    else ElMessage.error(json.message || '删除失败')
  } catch {}
}

function openTransfer(row: any) { transferRow.value = row; transferVisible.value = true }
function onTransferDone() { load() }
function openVersions(row: any) {
  markSeen(row)
  diffRecordId.value = row.id
  diffVisible.value = true
}

function onImportSuccess() {
  load()
  emit('refresh-stats')
}

onMounted(load)
watch(() => props.type, load)
defineExpose({ load })
</script>

<style scoped>
.ft-panel { background: #fff; border-radius: 8px; padding: 1rem; }
.ft-toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; gap: 1rem; flex-wrap: wrap; }
.ft-filters { display: flex; gap: 0.5rem; }
.ft-actions { display: flex; gap: 0.5rem; }
.ft-pagination { margin-top: 1rem; justify-content: flex-end; }
.dialog-body { max-height: 60vh; overflow-y: auto; padding-right: 0.5rem; }
.dest-hint { margin-bottom: 0.75rem; }
.dialog-footer { display: flex; justify-content: flex-end; gap: 0.5rem; }
.ft-table-wrapper { width: 100%; border: 1px solid #ebeef5; border-radius: 4px; }
.ft-table-wrapper :deep(.customer-cell) { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: middle; }
.op-cell { display: flex; flex-wrap: nowrap; align-items: center; gap: 4px; white-space: nowrap; }
.op-cell :deep(.el-button) { padding: 0 4px; margin-left: 0 !important; margin-right: 0; }
.two-col-form { display: grid; grid-template-columns: 1fr 1fr; column-gap: 24px; }
.two-col-form :deep(.dest-hint) { grid-column: 1 / -1; }
</style>
