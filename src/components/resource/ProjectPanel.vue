<template>
  <div class="project-panel">
    <div class="pp-toolbar">
      <span class="pp-title">{{ all ? '全部' : (categoryId !== null ? '「' + categoryName + '」' : '未分类') }}项目信息 <span class="count-badge">{{ visibleProjects.length }}</span></span>
      <el-button v-if="canAddHere" type="primary" size="small" @click="openAddProject">新增项目</el-button>
    </div>

    <el-alert
      v-if="!all && categoryId === null && visibleProjects.length > 0"
      type="warning"
      :closable="false"
      show-icon
      title="未归入任何分类的项目"
      description="以下项目尚未分配到资料分类，请在每条记录上点击「归入分类」整理。"
      style="margin-bottom:1rem"
    />

    <div class="project-list" v-loading="loading">
      <div v-if="visibleProjects.length === 0" class="empty-state">
        <span class="empty-icon">📦</span>
        <p>{{ all ? '暂无项目信息' : '该分类下暂无项目信息' }}</p>
        <el-button v-if="canAddHere" type="primary" size="small" class="empty-cta" @click="openAddProject">在这里新增第一条项目信息</el-button>
      </div>

      <div v-for="project in visibleProjects" :key="project.id" class="project-item">
        <div class="project-content">
          <div class="project-head">
            <span class="project-name">{{ project.project_name }}</span>
            <span class="status-tag" :style="{ background: statusColor(project.status) }">{{ project.status || '未开始' }}</span>
          </div>
          <div class="project-description">{{ project.description || '暂无描述' }}</div>
          <div class="project-meta">
            <span v-if="splitManagers(project.manager).length" class="manager-line">负责人:
              <el-tag v-for="m in splitManagers(project.manager)" :key="m" size="small" class="manager-tag">{{ m }}</el-tag>
            </span>
            <span v-else-if="project.applicant_name">负责人: {{ project.applicant_name }}</span>
            <span v-if="project.start_date || project.end_date">周期: {{ project.start_date || '—' }} ~ {{ project.end_date || '—' }}</span>
          </div>
          <div class="project-progress">
            <el-progress :percentage="Math.min(100, Math.max(0, Number(project.progress) || 0))" :stroke-width="8" />
            <span class="stage-tag">{{ progressStageLabel(project.progress) }}</span>
          </div>
          <div v-if="splitLinks(project.project_link).length" class="project-link">
            <a v-for="(u, i) in splitLinks(project.project_link)" :key="i" :href="u" target="_blank" rel="noopener noreferrer">
              <el-icon><Link /></el-icon>{{ u }}
            </a>
          </div>
          <div v-if="project.category_name && (all || categoryId === null)" class="project-uncat">
            {{ all ? '归属：' : '原分类：' }}{{ project.category_name }}
          </div>
        </div>
        <div class="project-actions">
        <el-dropdown v-if="!all && categoryId === null && assignableCategories.length > 0" trigger="click" @command="(name) => assignProject(project, name)">
          <el-button size="small" class="action-btn assign">
            <el-icon><FolderOpened /></el-icon>归入分类
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="c in assignableCategories" :key="c.id" :command="c.name">{{ c.name }}</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
          <el-button v-if="canManageProject(project) && !all" size="small" @click="editProject(project)" class="action-btn">
            <el-icon><Edit /></el-icon>
          </el-button>
          <el-button v-if="canManageProject(project) && !all" size="small" @click="handleDeleteProject(project)" class="action-btn delete">
            <el-icon><Delete /></el-icon>
          </el-button>
        </div>
      </div>
    </div>

    <!-- 新增项目 -->
    <el-dialog v-model="addDialogVisible" title="新增项目" width="500px">
      <el-form :model="addForm" label-position="top">
        <el-form-item label="所属分类" v-if="categoryId === null">
          <el-select v-model="addForm.categoryName" placeholder="选择资料分类" style="width:100%">
            <el-option v-for="c in assignableCategories" :key="c.id" :label="c.name" :value="c.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="项目名称">
          <el-input v-model="addForm.name" placeholder="请输入项目名称" />
        </el-form-item>
        <el-form-item label="项目描述">
          <DescriptionEditDialog v-model="addForm.description" />
        </el-form-item>
        <el-form-item label="项目链接">
          <div class="link-list">
            <div v-for="(_, i) in addForm.links" :key="i" class="link-row">
              <el-input v-model="addForm.links[i]" placeholder="请输入项目链接" />
              <el-button v-if="addForm.links.length > 1" text class="link-remove" @click="addForm.links.splice(i, 1)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
            <el-button text type="primary" class="link-add" @click="addForm.links.push('')">+ 添加链接</el-button>
          </div>
        </el-form-item>
        <el-form-item label="负责人">
          <el-select v-model="addForm.manager" multiple filterable clearable collapse-tags collapse-tags-tooltip placeholder="选择负责人（可多选，默认当前用户）" style="width:100%">
            <el-option v-for="u in userList" :key="u.id" :label="u.name" :value="u.name" />
          </el-select>
        </el-form-item>
        <div class="form-row">
          <el-form-item label="项目状态" style="flex:1">
            <el-select v-model="addForm.status" placeholder="选择状态" style="width:100%">
              <el-option v-for="s in STATUS_OPTIONS" :key="s" :label="s" :value="s" />
            </el-select>
          </el-form-item>
          <el-form-item label="完成进度" style="flex:1">
            <el-select v-model="addForm.stage" placeholder="选择阶段" style="width:100%; margin-bottom:0.5rem" @change="(v) => addForm.progress = Number(v)">
              <el-option v-for="s in PROGRESS_STAGES" :key="s.label" :label="s.label" :value="s.value" />
            </el-select>
            <el-slider v-model="addForm.progress" :min="0" :max="100" :step="5" show-input />
          </el-form-item>
        </div>
        <el-form-item label="起止时间">
          <div class="date-range-row">
            <el-date-picker
              v-model="addForm.dateRange[0]"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="开始日期"
              :disabled-date="(d: Date) => isDateAfterRange(d, addForm.dateRange[1])"
              class="date-picker-item"
            />
            <span class="date-range-sep">至</span>
            <el-date-picker
              v-model="addForm.dateRange[1]"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="结束日期"
              :disabled-date="(d: Date) => isDateBeforeRange(d, addForm.dateRange[0])"
              class="date-picker-item"
            />
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="addDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitAddProject">确定</el-button>
      </template>
    </el-dialog>

    <!-- 编辑项目 -->
    <el-dialog v-model="editDialogVisible" title="编辑项目" width="500px">
      <el-form :model="editForm" label-position="top">
        <el-form-item label="项目名称">
          <el-input v-model="editForm.name" placeholder="请输入项目名称" />
        </el-form-item>
        <el-form-item label="项目描述">
          <DescriptionEditDialog v-model="editForm.description" />
        </el-form-item>
        <el-form-item label="项目链接">
          <div class="link-list">
            <div v-for="(_, i) in editForm.links" :key="i" class="link-row">
              <el-input v-model="editForm.links[i]" placeholder="请输入项目链接" />
              <el-button v-if="editForm.links.length > 1" text class="link-remove" @click="editForm.links.splice(i, 1)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
            <el-button text type="primary" class="link-add" @click="editForm.links.push('')">+ 添加链接</el-button>
          </div>
        </el-form-item>
        <el-form-item label="负责人">
          <el-select v-model="editForm.manager" multiple filterable clearable collapse-tags collapse-tags-tooltip placeholder="选择负责人（可多选）" style="width:100%">
            <el-option v-for="u in userList" :key="u.id" :label="u.name" :value="u.name" />
          </el-select>
        </el-form-item>
        <div class="form-row">
          <el-form-item label="项目状态" style="flex:1">
            <el-select v-model="editForm.status" placeholder="选择状态" style="width:100%">
              <el-option v-for="s in STATUS_OPTIONS" :key="s" :label="s" :value="s" />
            </el-select>
          </el-form-item>
          <el-form-item label="完成进度" style="flex:1">
            <el-select v-model="editForm.stage" placeholder="选择阶段" style="width:100%; margin-bottom:0.5rem" @change="(v) => editForm.progress = Number(v)">
              <el-option v-for="s in PROGRESS_STAGES" :key="s.label" :label="s.label" :value="s.value" />
            </el-select>
            <el-slider v-model="editForm.progress" :min="0" :max="100" :step="5" show-input />
          </el-form-item>
        </div>
        <el-form-item label="起止时间">
          <div class="date-range-row">
            <el-date-picker
              v-model="editForm.dateRange[0]"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="开始日期"
              :disabled-date="(d: Date) => isDateAfterRange(d, editForm.dateRange[1])"
              class="date-picker-item"
            />
            <span class="date-range-sep">至</span>
            <el-date-picker
              v-model="editForm.dateRange[1]"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="结束日期"
              :disabled-date="(d: Date) => isDateBeforeRange(d, editForm.dateRange[0])"
              class="date-picker-item"
            />
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitEditProject">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRestoreRefresh } from '../../composables/useRestoreRefresh'
import { Edit, Delete, Link, FolderOpened } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getCategoryProjects, addCategoryProject, updateCategoryProject, deleteCategoryProject, getFileCategories } from '../../services/api'
import { useRoleGuard } from '@/composables/useRoleGuard'
import DescriptionEditDialog from '../DescriptionEditDialog.vue'

const props = defineProps<{
  categoryId: number | null
  categoryName: string
  /** true = 跨分类「全部」视图（忽略 categoryId，展示所有项目） */
  all?: boolean
  /** 当前用户可管理的资料分类：'all'=管理员全权；否则为分类 id 列表（分类创建人） */
  managed?: number[] | 'all'
}>()

const loading = ref(false)
const projects = ref<any[]>([])
const categoryOptions = ref<{ id: number; name: string }[]>([])
const userList = ref<{ id: number; name: string }[]>([])

const { userName, refresh: refreshRole } = useRoleGuard()

const currentUsername = computed(() => userName.value || '当前用户')

// ===== 内容管理权限：分类创建人拥有该分类下项目信息的增删改权，管理员全权，其他成员只读 =====
const isAdminAll = computed(() => props.managed === 'all')
const managedList = computed<number[]>(() => (props.managed === 'all' ? [] : (props.managed || [])))
// 项目按 category_name 字符串关联分类，经 categoryOptions 映射到 id 再比对权限
const canManageProject = (project: any): boolean => {
  if (isAdminAll.value) return true
  const catId = categoryOptions.value.find(c => c.name === (project?.category_name || ''))?.id
  if (catId === undefined) return false
  return managedList.value.includes(catId)
}
// 新增项目入口：管理员恒可见；非管理员仅在自己管理的分类视图或「全部视图且有可管理分类」时可见
const canAddHere = computed(() => {
  if (props.all) return false // 全部视图为纯展示，隐藏新增项目入口
  if (isAdminAll.value) return true
  if (props.categoryId === null) return false
  return managedList.value.includes(props.categoryId)
})
// 归入分类下拉：非管理员仅可选自己创建的分类（移入未分类仅管理员）
const assignableCategories = computed(() => {
  if (isAdminAll.value) return categoryOptions.value
  return categoryOptions.value.filter(c => managedList.value.includes(c.id))
})

const STATUS_OPTIONS = ['未开始', '进行中', '已完成', '已暂停', '已取消']

// 进度文字档位：与数字进度联动（不新增数据库列，前端映射）
const PROGRESS_STAGES = [
  { label: '未开始', value: 0 },
  { label: '初期', value: 15 },
  { label: '中期', value: 50 },
  { label: '收尾', value: 85 },
  { label: '已完成', value: 100 }
]
// 数字 -> 文字阶段
const progressStageLabel = (p: any): string => {
  const v = Math.min(100, Math.max(0, Number(p) || 0))
  if (v <= 0) return '未开始'
  if (v <= 30) return '初期'
  if (v <= 70) return '中期'
  if (v < 100) return '收尾'
  return '已完成'
}
// 数字 -> 最接近的文字档位值（用于表单下拉回显）
const nearestStageValue = (p: any): number => {
  const v = Math.min(100, Math.max(0, Number(p) || 0))
  let best = PROGRESS_STAGES[0].value
  let bestDiff = Infinity
  for (const s of PROGRESS_STAGES) {
    const d = Math.abs(s.value - v)
    if (d < bestDiff) { bestDiff = d; best = s.value }
  }
  return best
}
const statusColor = (s: string) => {
  switch (s) {
    case '进行中': return '#1890ff'
    case '已完成': return '#52c41a'
    case '已暂停': return '#faad14'
    case '已取消': return '#bfbfbf'
    default: return '#8c8c8c'
  }
}
// 将逗号分隔的负责人字段拆成数组（兼容历史单值）
const splitManagers = (m: any): string[] => {
  if (!m) return []
  return String(m).split(',').map((s: string) => s.trim()).filter(Boolean)
}

// ===== 多项目链接：project_link 单字段按换行分隔存多个网址（兼容历史单链接） =====
// 展示/回填：按换行拆成数组
const splitLinks = (link: any): string[] => {
  if (!link) return []
  return String(link).split(/\n+/).map((s: string) => s.trim()).filter(Boolean)
}
// 提交：数组去空、去重后按换行合并入库
const joinLinks = (links: string[]): string => {
  const seen = new Set<string>()
  const out: string[] = []
  for (const l of links || []) {
    const t = String(l || '').trim()
    if (t && !seen.has(t)) { seen.add(t); out.push(t) }
  }
  return out.join('\n')
}

// 起止时间用两个独立日期选择器：各自可翻月翻年，天然支持跨月/跨年。
// 联动仅做「开始不晚于结束、结束不早于开始」的禁用约束。
const isDateAfterRange = (date: Date, end: string): boolean => {
  if (!end) return false
  return date.getTime() > new Date(end).getTime()
}
const isDateBeforeRange = (date: Date, start: string): boolean => {
  if (!start) return false
  return date.getTime() < new Date(start).getTime()
}

const validNames = computed(() => new Set(categoryOptions.value.map(c => c.name)))

const visibleProjects = computed(() => {
  if (props.all) return projects.value
  if (props.categoryId === null) {
    return projects.value.filter(p => !p.category_name || !validNames.value.has(p.category_name))
  }
  return projects.value.filter(p => p.category_name === props.categoryName)
})

const loadProjects = async () => {
  loading.value = true
  try {
    const res = await getCategoryProjects()
    if (res.success) projects.value = res.data || []
  } catch (e) { console.error('加载项目失败:', e) }
  finally { loading.value = false }
}
const loadCategories = async () => {
  try { const res = await getFileCategories(); if (res.success) categoryOptions.value = res.data } catch { /* ignore */ }
}
const loadMembers = async () => {
  try { const res = await fetch('/api/employees').then(r => r.json()); if (res.success) userList.value = res.data.map((e: any) => ({ id: e.id, name: e.name })) } catch { /* ignore */ }
}

const addDialogVisible = ref(false)
const addForm = ref({ name: '', description: '', links: [''] as string[], categoryName: '', manager: [] as string[], status: '未开始', progress: 0, stage: 0, dateRange: ['', ''] as string[] })
const openAddProject = () => {
  addForm.value = {
    name: '', description: '', links: [''],
    categoryName: props.categoryId !== null ? props.categoryName : '',
    manager: [currentUsername.value],
    status: '未开始', progress: 0, dateRange: ['', '']
  }
  addDialogVisible.value = true
}
const submitAddProject = async () => {
  if (!addForm.value.name) { ElMessage.warning('请输入项目名称'); return }
  const catName = props.categoryId !== null ? props.categoryName : addForm.value.categoryName
  if (!catName) { ElMessage.warning('请选择所属分类'); return }
  loading.value = true
  try {
    const res = await addCategoryProject({
      categoryId: props.categoryId !== null ? props.categoryId : 0,
      categoryName: catName,
      projectName: addForm.value.name,
      description: addForm.value.description || `${addForm.value.name}的项目描述`,
      link: joinLinks(addForm.value.links),
      manager: addForm.value.manager || currentUsername.value,
      status: addForm.value.status || '未开始',
      progress: Math.min(100, Math.max(0, Number(addForm.value.progress) || 0)),
      startDate: addForm.value.dateRange?.[0] || '',
      endDate: addForm.value.dateRange?.[1] || ''
    })
    if (res.success) { await loadProjects(); addDialogVisible.value = false; ElMessage.success('项目添加成功') }
    else ElMessage.error('添加项目失败')
  } finally { loading.value = false }
}

const editDialogVisible = ref(false)
const editForm = ref({ id: 0, name: '', description: '', links: [''] as string[], manager: [] as string[], status: '未开始', progress: 0, stage: 0, dateRange: ['', ''] as string[] })
const editProject = (project: any) => {
  const links = splitLinks(project.project_link)
  editForm.value = {
    id: project.id,
    name: project.project_name,
    description: project.description || '',
    links: links.length ? links : [''],
    manager: project.manager ? String(project.manager).split(',').map((s: string) => s.trim()).filter(Boolean) : [],
    status: project.status || '未开始',
    progress: Number(project.progress) || 0,
    stage: nearestStageValue(project.progress),
    // 起止时间拆成两个独立 date 选择器，回显恒为两元素数组；任一日期缺失时用另一端补齐，
    // 保证 v-model 绑定 dateRange[0]/[1] 有值（独立选择器各自可翻月翻年，支持跨月跨年）。
    dateRange: [
      project.start_date || project.end_date || '',
      project.end_date || project.start_date || ''
    ]
  }
  editDialogVisible.value = true
}
const submitEditProject = async () => {
  if (!editForm.value.name) { ElMessage.warning('请输入项目名称'); return }
  loading.value = true
  try {
    const res = await updateCategoryProject(editForm.value.id, {
      projectName: editForm.value.name,
      description: editForm.value.description,
      link: joinLinks(editForm.value.links),
      manager: editForm.value.manager || currentUsername.value,
      status: editForm.value.status || '未开始',
      progress: Math.min(100, Math.max(0, Number(editForm.value.progress) || 0)),
      startDate: editForm.value.dateRange?.[0] || '',
      endDate: editForm.value.dateRange?.[1] || ''
    })
    if (res.success) { await loadProjects(); editDialogVisible.value = false; ElMessage.success('项目编辑成功') }
    else ElMessage.error('编辑项目失败')
  } finally { loading.value = false }
}

const handleDeleteProject = async (project: any) => {
  try {
    await ElMessageBox.confirm(`确定要删除项目"${project.project_name}"吗？`, '确认删除', { type: 'warning' })
    loading.value = true
    const res = await deleteCategoryProject(project.id)
    if (res.success) { await loadProjects(); ElMessage.success('项目删除成功') }
    else ElMessage.error('删除项目失败')
  } catch (error: any) {
    if (error !== 'cancel') { console.error('删除项目失败:', error); ElMessage.error('删除项目失败') }
  } finally { loading.value = false }
}

const assignProject = async (project: any, categoryName: string) => {
  try {
    const target = categoryOptions.value.find(c => c.name === categoryName)
    const res = await fetch('/api/project-categories/projects/' + project.id + '/category', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryId: target ? target.id : 0, categoryName })
    }).then(r => r.json())
    if (res.success) { ElMessage.success(`已归入「${categoryName}」`); await loadProjects() }
    else ElMessage.error(res.message || '归入分类失败')
  } catch (e: any) { ElMessage.error(e.message || '归入分类失败') }
}

watch(() => [props.categoryId, props.all], () => { /* visibleProjects 自动重算 */ })

// 拖动进度滑块时，同步回显最接近的进度阶段
watch(() => addForm.value.progress, (v) => { addForm.value.stage = nearestStageValue(v) })
watch(() => editForm.value.progress, (v) => { editForm.value.stage = nearestStageValue(v) })

// 回收站恢复后立刻重拉项目信息列表
useRestoreRefresh(() => loadProjects())

onMounted(() => { refreshRole(); loadProjects(); loadCategories(); loadMembers() })
</script>

<style scoped>
.project-panel { display: flex; flex-direction: column; gap: 1rem; padding: 0.5rem 0.25rem; }
.pp-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.pp-title { font-size: 1.1rem; font-weight: 600; color: #333; display: flex; align-items: center; gap: 0.5rem; }
.count-badge { background: rgba(30, 90, 168,0.15); color: #2E6FB8; font-size: 0.8rem; padding: 0.1rem 0.55rem; border-radius: 10px; font-weight: 600; }
.project-list { display: flex; flex-direction: column; gap: 0.75rem; }
.project-item { padding: 1rem 1.25rem; background: rgba(255,255,255,0.9); border: 1px solid rgba(30, 90, 168,0.2); border-left: 3px solid rgba(30, 90, 168,0.5); border-radius: 8px; font-size: 0.9rem; transition: all 0.3s ease; display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
.project-item:hover { background: rgba(30, 90, 168,0.12); transform: translateX(4px); }
.project-content { flex: 1; min-width: 0; }
.project-name { font-weight: 600; color: #333; }
.project-head { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.4rem; flex-wrap: wrap; }
.status-tag { color: #fff; font-size: 0.72rem; padding: 0.1rem 0.5rem; border-radius: 10px; font-weight: 600; }
.project-description { color: rgba(51,51,51,0.7); font-size: 0.85rem; margin-bottom: 0.5rem; line-height: 1.4; }
.project-meta { display: flex; gap: 1rem; flex-wrap: wrap; font-size: 0.8rem; color: #1E5AA8; margin-bottom: 0.5rem; }
.manager-line { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.manager-tag { margin-left: 2px; }
.project-progress { margin-bottom: 0.5rem; max-width: 420px; display: flex; align-items: center; gap: 0.5rem; }
.stage-tag { font-size: 0.78rem; color: #fff; background: #2E6FB8; padding: 0.1rem 0.5rem; border-radius: 10px; font-weight: 600; white-space: nowrap; }
.project-manager { font-size: 0.8rem; color: #1E5AA8; margin-bottom: 0.4rem; }
.form-row { display: flex; gap: 1rem; }
.date-range-row { display: flex; align-items: center; gap: 0.5rem; width: 100%; }
.date-picker-item { flex: 1; min-width: 0; }
.date-range-sep { color: #909399; flex: none; }
.project-link { display: flex; flex-direction: column; gap: 0.25rem; }
.project-link a { color: #1E5AA8; text-decoration: none; font-size: 0.8rem; word-break: break-all; }
.project-link a:hover { text-decoration: underline; }
.link-list { width: 100%; display: flex; flex-direction: column; gap: 0.4rem; }
.link-row { display: flex; align-items: center; gap: 0.4rem; }
.link-row .el-input { flex: 1; }
.link-remove { color: #909399; }
.link-add { align-self: flex-start; padding-left: 0; }
.project-uncat { font-size: 0.78rem; color: #faad14; margin-top: 0.35rem; }
.project-actions { display: flex; gap: 0.4rem; align-items: flex-start; flex-shrink: 0; }
.action-btn { background: rgba(30, 90, 168,0.15) !important; color: #1E5AA8 !important; border: 1px solid rgba(30, 90, 168,0.3) !important; border-radius: 6px !important; width: 32px !important; height: 32px !important; padding: 0 !important; display: flex !important; align-items: center !important; justify-content: center !important; transition: all 0.3s ease !important; }
.action-btn:hover { background: rgba(30, 90, 168,0.25) !important; box-shadow: 0 0 10px rgba(30, 90, 168,0.3) !important; }
.action-btn.assign { width: auto !important; padding: 0 0.6rem !important; gap: 0.25rem; }
.action-btn.delete { background: rgba(244,67,54,0.1) !important; color: #d32f2f !important; border: 1px solid rgba(244,67,54,0.3) !important; }
.action-btn.delete:hover { background: rgba(244,67,54,0.2) !important; box-shadow: 0 0 10px rgba(244,67,54,0.2) !important; }
.empty-state { text-align: center; padding: 3rem; color: #999; }
.empty-icon { font-size: 3rem; display: block; margin-bottom: 0.5rem; }
.empty-state p { margin: 0; }
.empty-cta { margin-top: 0.9rem; }
</style>
