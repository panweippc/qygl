<template>
  <div class="resource-center">
    <PageHeaderBar title="资料中心" />

    <header class="rc-header">
      <div class="rc-spacer"></div>
      <div class="rc-totals">
        <span>文件 {{ stats.totals.files }}</span>
        <span>文章 {{ stats.totals.articles }}</span>
        <span>项目 {{ stats.totals.projects }}</span>
      </div>
      <!-- 全局搜索框：一次跨 文件 / 文章 / 项目 三类聚合 -->
      <div class="rc-search">
        <el-input
          v-model="searchKeyword"
          placeholder="搜索文件 / 文章 / 项目"
          prefix-icon="Search"
          clearable
          size="small"
          class="rc-search-input"
        />
        <el-button v-if="showSearch" size="small" text class="rc-search-clear" @click="clearSearch">退出搜索</el-button>
      </div>
      <el-button class="manage-btn" size="small" @click="showAddCatDialog = true">管理分类</el-button>
    </header>

    <div class="rc-body">
      <!-- 左侧统一分类树 -->
      <aside class="rc-sidebar">
        <div class="sidebar-title">
          资料分类
          <span class="count-hint">分类计数：文件 · 文章 · 项目信息</span>
        </div>
        <div class="cat-tree">
          <!-- 全部：跨分类聚合视图 -->
          <div
            class="cat-node all-node"
            :class="{ active: selected.id === 'all', dim: allTotal === 0 }"
            @click="selectAll"
          >
            <div class="cat-node-main">
              <span class="cat-dot all-dot"></span>
              <span class="cat-node-name">全部</span>
            </div>
            <div class="cat-node-counts">
              <span :class="{ zero: stats.totals.files === 0 }" class="cnt-item cnt-files">文件 <b>{{ stats.totals.files }}</b></span>
              <span :class="{ zero: stats.totals.articles === 0 }" class="cnt-item cnt-articles">文章 <b>{{ stats.totals.articles }}</b></span>
              <span :class="{ zero: stats.totals.projects === 0 }" class="cnt-item cnt-projects">项目 <b>{{ stats.totals.projects }}</b></span>
            </div>
          </div>

          <div
            v-for="cat in stats.categories"
            :key="cat.id"
            class="cat-node"
            :class="{ active: selected.id === cat.id, dim: (cat.fileCount + cat.articleCount + cat.projectCount) === 0 }"
            @click="selectCategory(cat.id, cat.name)"
          >
            <div class="cat-node-main">
              <span class="cat-dot"></span>
              <span class="cat-node-name">{{ cat.name }}</span>
              <el-tag v-if="cat.is_shared === 1" size="small" type="success" effect="plain" class="cat-shared-tag" title="所有登录用户均可编辑该分类下的内容">共享</el-tag>
            </div>
            <div v-if="cat.description" class="cat-node-desc">描述：{{ cat.description }}</div>
            <div class="cat-node-meta">
              <span v-if="cat.owner" class="cat-node-owner">负责人：{{ cat.owner }}</span>
              <el-button v-if="canManageCategory(cat)" text size="small" class="cat-edit-btn" title="编辑分类" @click.stop="editCategory(cat)">
                <el-icon><Edit /></el-icon>
              </el-button>
              <el-button v-if="canManageCategory(cat)" text size="small" class="cat-del-btn" title="删除分类" @click.stop="removeCategory(cat)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
            <div class="cat-node-counts">
              <span :class="{ zero: cat.fileCount === 0 }" class="cnt-item cnt-files">文件 <b>{{ cat.fileCount }}</b></span>
              <span :class="{ zero: cat.articleCount === 0 }" class="cnt-item cnt-articles">文章 <b>{{ cat.articleCount }}</b></span>
              <span :class="{ zero: cat.projectCount === 0 }" class="cnt-item cnt-projects">项目 <b>{{ cat.projectCount }}</b></span>
            </div>
          </div>

          <!-- 未分类桶已按需求移除：内容统一归入资料分类，「全部」视图仍可见未归属数据 -->
        </div>
        <div v-if="stats.categories.length === 0" class="cat-empty">
          暂无分类，点击右上角「管理分类」创建
        </div>
      </aside>

      <!-- 右侧内容区 -->
      <main class="rc-main">
        <!-- 搜索结果三段视图 -->
        <div v-if="showSearch" class="rc-search-results" v-loading="searching">
          <div class="search-summary">
            搜索「<b>{{ searchKeyword }}</b>」：文件 {{ searchResult?.counts.files || 0 }} 条 · 文章 {{ searchResult?.counts.articles || 0 }} 条 · 项目 {{ searchResult?.counts.projects || 0 }} 条
          </div>

          <section class="search-section">
            <h4 class="search-section-title">文件（{{ searchResult?.files.length || 0 }}）</h4>
            <div v-if="(searchResult?.files || []).length === 0" class="search-empty">无匹配文件</div>
            <div v-else class="search-list">
              <a v-for="f in searchResult.files" :key="'f'+f.id" class="search-item" :href="f.url" target="_blank" rel="noopener">
                <span class="si-main">{{ displayName(f.name) }}</span>
                <span class="si-sub">{{ f.categoryName || '未分类' }} · {{ formatSize(f.size) }}</span>
              </a>
            </div>
          </section>

          <section class="search-section">
            <h4 class="search-section-title">文章（{{ searchResult?.articles.length || 0 }}）</h4>
            <div v-if="(searchResult?.articles || []).length === 0" class="search-empty">无匹配文章</div>
            <div v-else class="search-list">
              <div v-for="a in searchResult.articles" :key="'a'+a.id" class="search-item" @click="openSearchArticle(a)">
                <span class="si-main">{{ a.title }}</span>
                <span class="si-sub">{{ a.author || '未知' }} · {{ a.categoryName || '未分类' }} · 浏览 {{ a.views || 0 }}</span>
              </div>
            </div>
          </section>

          <section class="search-section">
            <h4 class="search-section-title">项目（{{ searchResult?.projects.length || 0 }}）</h4>
            <div v-if="(searchResult?.projects || []).length === 0" class="search-empty">无匹配项目</div>
            <div v-else class="search-list">
              <div v-for="p in searchResult.projects" :key="'p'+p.id" class="search-item" @click="selectProjectCategory(p)">
                <span class="si-main">{{ p.project_name }}</span>
                <span class="si-sub">{{ p.category_name || '未分类' }} · {{ p.manager || p.applicant_name || '' }} · {{ p.status || '未开始' }}</span>
              </div>
            </div>
          </section>
        </div>

        <!-- 常规分类视图 -->
        <template v-else>
          <nav class="rc-segments">
            <button
              v-for="s in visibleSegments"
              :key="s.key"
              class="rc-seg-btn"
              :class="{ active: activeSegment === s.key }"
              @click="activeSegment = s.key"
            >
              {{ s.label }}
            </button>
          </nav>

          <div class="rc-content">
            <FilePanel v-if="activeSegment === 'files'" :all="scope === 'all'" :categoryId="scope === 'category' ? (selected.id as number) : null" :categoryName="selected.name" :managed="managedCats" @files-changed="loadCategories" />
            <ArticlePanel v-else-if="activeSegment === 'articles'" :all="scope === 'all'" :categoryId="scope === 'category' ? (selected.id as number) : null" :categoryName="selected.name" :managed="managedCats" />
            <ProjectPanel v-else-if="activeSegment === 'projects'" :all="scope === 'all'" :categoryId="scope === 'category' ? (selected.id as number) : null" :categoryName="selected.name" :managed="managedCats" />
            <div v-else class="rc-no-segment">当前账号无资料中心访问权限</div>
          </div>
        </template>
      </main>
    </div>

    <!-- 新增分类 -->
    <el-dialog v-model="showAddCatDialog" title="创建资料分类" width="420px">
      <el-form :model="newCat" label-width="80px">
        <el-form-item label="分类名称">
          <el-input v-model="newCat.name" placeholder="请输入分类名称" />
        </el-form-item>
        <el-form-item label="分类描述">
          <el-input v-model="newCat.description" type="textarea" :rows="3" placeholder="请输入分类描述" />
        </el-form-item>
        <el-form-item label="共享编辑">
          <el-switch v-model="newCat.is_shared" :active-value="1" :inactive-value="0" active-text="所有人可编辑内容" />
        </el-form-item>
        <div class="shared-hint">开启后，所有登录用户都可上传/修改/删除该分类下的文件、文章、项目信息；分类本身的改名与删除仍仅创建人或管理员可操作。</div>
      </el-form>
      <template #footer>
        <el-button @click="showAddCatDialog = false">取消</el-button>
        <el-button type="primary" @click="createCategory">确定</el-button>
      </template>
    </el-dialog>

    <!-- 编辑分类：改名/描述/负责人 + 共享开关 -->
    <el-dialog v-model="showEditCatDialog" title="编辑资料分类" width="460px">
      <el-form :model="editCat" label-width="80px">
        <el-form-item label="分类名称">
          <el-input v-model="editCat.name" placeholder="请输入分类名称" />
        </el-form-item>
        <el-form-item label="分类描述">
          <el-input v-model="editCat.description" type="textarea" :rows="3" placeholder="请输入分类描述" />
        </el-form-item>
        <el-form-item label="负责人">
          <el-input v-model="editCat.owner" placeholder="分类负责人（选填）" />
        </el-form-item>
        <el-form-item label="共享编辑">
          <el-switch v-model="editCat.is_shared" :active-value="1" :inactive-value="0" active-text="所有人可编辑内容" />
        </el-form-item>
        <div class="shared-hint">共享仅放开该分类下的内容编辑；分类本体的改名与删除仍仅创建人或管理员可操作。</div>
      </el-form>
      <template #footer>
        <el-button @click="showEditCatDialog = false">取消</el-button>
        <el-button type="primary" @click="submitEditCategory">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Delete, Edit } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useMenuPermission } from '@/composables/useMenuPermission'
import { getResourceCenterCategories, getFileCategories, addFileCategory, deleteFileCategory, renameFileCategory, searchResourceCenter } from '../services/api'
import type { ResourceSearchResult } from '../services/api'
import PageHeaderBar from '../components/PageHeaderBar.vue'
import FilePanel from '../components/resource/FilePanel.vue'
import ArticlePanel from '../components/resource/ArticlePanel.vue'
import ProjectPanel from '../components/resource/ProjectPanel.vue'

const route = useRoute()

const { hasMenu } = useMenuPermission()

interface CategoryStat {
  id: number
  name: string
  description: string
  createdBy?: string
  owner?: string
  is_shared?: number
  fileCount: number
  articleCount: number
  projectCount: number
}
const stats = ref<{ categories: CategoryStat[]; uncategorized: { fileCount: number; articleCount: number; projectCount: number }; totals: { files: number; articles: number; projects: number } }>({
  categories: [],
  uncategorized: { fileCount: 0, articleCount: 0, projectCount: 0 },
  totals: { files: 0, articles: 0, projects: 0 }
})

// 选中的分类节点：id 可为 数字(具体分类) / 'all'(跨分类全部) / null(未分类)
const selected = ref<{ id: number | null | string; name: string }>({ id: null, name: '未分类' })
const scope = computed<'all' | 'uncategorized' | 'category'>(() => {
  if (selected.value.id === 'all') return 'all'
  if (selected.value.id === null) return 'uncategorized'
  return 'category'
})
const allTotal = computed(() => stats.value.totals.files + stats.value.totals.articles + stats.value.totals.projects)

// 资料中心合并为单条菜单权限后，三个分段均受 /resource-center 控制
const segments = [
  { key: 'files', label: '文件', perm: '/resource-center' },
  { key: 'articles', label: '文章', perm: '/resource-center' },
  { key: 'projects', label: '项目信息', perm: '/resource-center' }
]
const visibleSegments = computed(() => segments.filter(s => hasMenu(s.perm)))
const activeSegment = ref('files')


// 分类管理权限：仅创建人或管理员（与后端 requireOwnerOrRole 口径一致）可见编辑/删除按钮
const currentUser = (localStorage.getItem('username') || '').trim()
const categoryRole = (localStorage.getItem('role') || localStorage.getItem('roleName') || '').trim()
const isCategoryManager = ['系统管理员', '总经理', '技术部经理', '销售部经理', '财务总监', 'admin'].includes(categoryRole)
const canManageCategory = (cat: CategoryStat): boolean => isCategoryManager || (cat.createdBy || '') === currentUser

// 内容管理权限：分类创建人拥有该分类下文件/文章/项目信息的增删改权，管理员全权，其他成员只读
// 下发 'all'（管理员）或可管理分类 id 列表给三个面板
const managedCats = computed<number[] | 'all'>(() => {
  if (isCategoryManager) return 'all'
  // 共享分类对所有登录用户放开内容编辑，与后端 canManageCategoryContent 口径一致
  return stats.value.categories
    .filter(c => (c.createdBy || '') === currentUser || c.is_shared === 1)
    .map(c => c.id)
})

const showAddCatDialog = ref(false)
const newCat = ref({ name: '', description: '', is_shared: 0 as number })
const showEditCatDialog = ref(false)
const editCat = ref({ id: 0, name: '', description: '', owner: '', is_shared: 0 as number })

const selectAll = () => { selected.value = { id: 'all', name: '全部' } }
const selectCategory = (id: number | null, name: string) => { selected.value = { id, name } }

// 全局搜索分类结果带 categoryId 进来时，定位到对应分段与分类
const applyCategoryQuery = () => {
  const raw = route.query.categoryId
  if (raw === undefined || raw === null || raw === '') return false
  const id = Number(raw)
  if (!Number.isFinite(id)) return false
  const tab = String(route.query.tab || 'files')
  activeSegment.value = tab === 'articles' ? 'articles' : tab === 'projects' ? 'projects' : 'files'
  if (id === -1) { selectAll(); return true }
  const cat = stats.value.categories.find(c => c.id === id)
  if (!cat) return false
  selectCategory(cat.id, cat.name)
  return true
}

const loadCategories = async () => {
  try {
    const res = await getResourceCenterCategories()
    if (res.success && res.data) stats.value = res.data
  } catch (e) { console.error('加载资料分类失败:', e) }
  // 若当前选中分类已不存在，回退到 全部
  if (typeof selected.value.id === 'number' && !stats.value.categories.some(c => c.id === selected.value.id)) {
    selectAll()
  }
}

const createCategory = async () => {
  if (!newCat.value.name.trim()) { ElMessage.warning('请输入分类名称'); return }
  // 同名分类本地预校验：已存在同名分类直接提示，不发请求
  if (stats.value.categories.some(c => c.name === newCat.value.name.trim())) {
    ElMessage.warning('该分类已存在')
    return
  }
  try {
    // 负责人不再由前端传：后端统一用 createdBy（当前登录用户姓名）兜底，避免把登录账号当姓名
    const res = await addFileCategory({ name: newCat.value.name.trim(), description: newCat.value.description.trim(), is_shared: newCat.value.is_shared })
    if (res.success) {
      await loadCategories()
      showAddCatDialog.value = false
      newCat.value = { name: '', description: '', is_shared: 0 }
      ElMessage.success('分类创建成功')
    } else ElMessage.error(res.message || '创建分类失败')
  } catch (e: any) { ElMessage.error(e.message || '创建分类失败')
  }
}

const removeCategory = async (cat: CategoryStat) => {
  try {
    // 第一步：明确告知“该分类下全部内容都会被删除且无法找回”，是否删除
    await ElMessageBox.confirm(
      `删除该分类后，该分类下的全部内容（文件、文章、项目信息）都会被删除并无法找回。是否删除？`,
      '删除分类',
      {
        confirmButtonText: '是，删除',
        cancelButtonText: '否，退出',
        type: 'warning',
        showCancelButton: true,
        closeOnClickModal: false
      }
    )
    // 第二步：输入登录密码二次确认（后端比对登录密码，避免误删）
    const { value: pwd } = await ElMessageBox.prompt('请输入登录密码以确认删除', '密码确认', {
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
      type: 'warning',
      inputType: 'password',
      inputPlaceholder: '请输入登录密码'
    })
    const res = await deleteFileCategory(cat.id, pwd)
    if (res.success) {
      await loadCategories()
      if (selected.value.id === cat.id) selectAll()
      ElMessage.success('分类已删除')
    } else ElMessage.error(res.message || '删除分类失败')
  } catch (e: any) {
    if (e !== 'cancel' && e !== 'close') ElMessage.error(e?.message || '删除分类失败')
  }
}

// 编辑分类：改名/描述/负责人 + 共享开关。改名会同步项目信息按分类名关联的行（后端已处理）。
const editCategory = (cat: CategoryStat) => {
  editCat.value = {
    id: cat.id, name: cat.name, description: cat.description || '',
    owner: cat.owner || '', is_shared: cat.is_shared === 1 ? 1 : 0
  }
  showEditCatDialog.value = true
}

const submitEditCategory = async () => {
  const c = editCat.value
  if (!c.name.trim()) { ElMessage.warning('分类名称不能为空'); return }
  if (stats.value.categories.some(x => x.id !== c.id && x.name === c.name.trim())) {
    ElMessage.warning('该分类已存在'); return
  }
  try {
    const res = await renameFileCategory(c.id, {
      name: c.name.trim(), description: c.description || '', owner: c.owner || '', is_shared: c.is_shared
    })
    if (res.success) {
      await loadCategories()
      if (selected.value.id === c.id) selected.value = { id: c.id, name: c.name.trim() }
      showEditCatDialog.value = false
      ElMessage.success('分类已更新')
    } else ElMessage.error(res.message || '更新分类失败')
  } catch (e: any) { ElMessage.error(e?.message || '更新分类失败') }
}

// ===== 全局搜索 =====
const searchKeyword = ref('')
const searchResult = ref<ResourceSearchResult | null>(null)
const searching = ref(false)
const showSearch = computed(() => searchKeyword.value.trim().length > 0)
let searchTimer: ReturnType<typeof setTimeout> | null = null
const doSearch = async () => {
  const kw = searchKeyword.value.trim()
  if (!kw) { searchResult.value = null; return }
  searching.value = true
  try {
    const res = await searchResourceCenter(kw, localStorage.getItem('username') || '')
    if (res.success) searchResult.value = res.data
  } catch (e) { console.error('搜索失败:', e) }
  finally { searching.value = false }
}
watch(searchKeyword, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(doSearch, 300)
})
const clearSearch = () => { searchKeyword.value = ''; searchResult.value = null }

const displayName = (raw: string) => {
  if (!raw) return raw
  if (!raw.includes('%')) return raw
  try { return decodeURIComponent(raw) } catch { return raw }
}
const formatSize = (s: number) => {
  if (!s) return '0 B'
  if (s < 1024) return s + ' B'
  if (s < 1048576) return (s / 1024).toFixed(1) + ' KB'
  return (s / 1048576).toFixed(1) + ' MB'
}
const openSearchArticle = (a: any) => {
  // 定位到该文章所属分类的文章分段，退出搜索态
  const name = (a.categoryName || '').trim()
  clearSearch()
  if (name && stats.value.categories.some(c => c.name === name)) {
    const cat = stats.value.categories.find(c => c.name === name)!
    selectCategory(cat.id, cat.name)
  } else {
    selectAll()
  }
  activeSegment.value = 'articles'
}
const selectProjectCategory = (p: any) => {
  const name = (p.category_name || '').trim()
  clearSearch()
  if (name && stats.value.categories.some(c => c.name === name)) {
    const cat = stats.value.categories.find(c => c.name === name)!
    selectCategory(cat.id, cat.name)
  } else {
    selectAll()
  }
  activeSegment.value = 'projects'
}

// 权限加载完成后校正可见段落与默认选中
watch(visibleSegments, (vs) => {
  if (!vs.find(s => s.key === activeSegment.value) && vs.length > 0) activeSegment.value = vs[0].key
}, { immediate: true })

onMounted(async () => {
  await loadCategories()
  if (route.query.action === 'upload') {
    enterUploadMode()
  } else if (!applyCategoryQuery()) {
    // 默认选中第一个分类（若有），否则全部
    getFileCategories().then(res => {
      if (res.success && res.data && res.data.length > 0) selected.value = { id: res.data[0].id, name: res.data[0].name }
    }).catch(() => {})
  }
})

// 首页「资料上传」快捷入口：切到文件分段并选中「全部」分类（供 onMounted 与 watch 共用）
const enterUploadMode = () => {
  activeSegment.value = 'files'
  selected.value = { id: 'all', name: '全部' }
}
// 已在资料中心页时再次从首页卡片进入（带 ?action=upload）也能正确选中「全部」
watch(
  () => route.query.action,
  (val) => { if (val === 'upload') enterUploadMode() }
)
// 已在资料中心页时再次从全局搜索进入分类结果
watch(
  () => route.query.categoryId,
  (val) => { if (val !== undefined && val !== '') applyCategoryQuery() }
)
</script>

<style scoped>
.resource-center { display: flex; flex-direction: column; height: 100vh; background: #E4EDF2; overflow: hidden; }
.rc-header { background: rgba(255,255,255,0.9); backdrop-filter: blur(10px); border-bottom: 1px solid rgba(30, 90, 168,0.3); padding: 0.6rem 1.5rem; display: flex; align-items: center; gap: 1rem; box-shadow: 0 2px 10px rgba(0,0,0,0.1); z-index: 100; flex-wrap: wrap; }
.rc-spacer { flex: 1; }
.rc-totals { display: flex; gap: 1rem; font-size: 0.85rem; color: #555; }
.rc-totals span { background: rgba(30, 90, 168,0.1); padding: 0.25rem 0.6rem; border-radius: 12px; }
.rc-search { display: flex; align-items: center; gap: 0.5rem; }
.rc-search-input { width: 240px; }
.rc-search-clear { color: #1E5AA8 !important; }
.manage-btn { background: linear-gradient(45deg,#1E5AA8,#87CEEB) !important; border: none !important; color: #fff !important; }

.rc-body { flex: 1; min-height: 0; display: flex; }
.rc-sidebar { width: 260px; flex-shrink: 0; background: rgba(255,255,255,0.85); backdrop-filter: blur(5px); border-right: 1px solid rgba(30, 90, 168,0.2); padding: 1rem 0.75rem; overflow-y: auto; }
.sidebar-title { padding: 0 0.5rem 0.75rem; font-size: 0.85rem; font-weight: 600; color: #999; text-transform: uppercase; letter-spacing: 1px; }
.count-hint { display: block; margin-top: 3px; font-size: 0.72rem; font-weight: 400; letter-spacing: 0; text-transform: none; color: #bbb; }
.cat-tree { display: flex; flex-direction: column; gap: 0.5rem; }
.cat-node { padding: 0.65rem 0.75rem; border-radius: 10px; cursor: pointer; transition: all 0.2s; border: 1px solid transparent; }
.cat-node:hover { background: rgba(30, 90, 168,0.1); }
.cat-node.active { background: rgba(30, 90, 168,0.16); border-color: rgba(30, 90, 168,0.4); }
.cat-node.dim { opacity: 0.55; }
.cat-node.dim:hover { opacity: 1; }
.cat-node-main { display: flex; align-items: flex-start; gap: 0.5rem; }
.cat-dot { width: 8px; height: 8px; border-radius: 50%; background: #1E5AA8; flex-shrink: 0; margin-top: 0.45rem; }
.cat-node.all-node { background: rgba(30, 90, 168,0.06); }
.cat-node.all-node .all-dot { background: linear-gradient(45deg,#1E5AA8,#87CEEB); }
.cat-node.uncat .uncat-dot { background: #faad14; }
.cat-node-name { font-weight: 500; color: #333; font-size: 0.95rem; flex: 1; min-width: 0; white-space: normal; word-break: break-word; line-height: 1.45; }
.cat-node-desc { margin-top: 0.3rem; padding-left: 1.1rem; font-size: 0.76rem; line-height: 1.5; color: #8a94a6; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.cat-node-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.4rem; padding-left: 1.1rem; }
.cat-del-btn { color: #d32f2f !important; opacity: 0.35; transition: opacity 0.2s; padding: 0 !important; height: auto !important; }
.cat-node:hover .cat-del-btn { opacity: 1; }
.cat-node-counts { display: flex; gap: 0.45rem; margin-top: 0.45rem; padding-left: 1.1rem; font-size: 0.74rem; flex-wrap: wrap; }
.cat-node-counts .cnt-item {
  display: inline-flex; align-items: center; gap: 3px;
  padding: 2px 7px; border-radius: 10px; font-weight: 500;
  background: rgba(30, 90, 168, 0.12); color: #1E5AA8;
}
.cat-node-counts .cnt-item b { font-size: 0.82rem; font-weight: 700; }
.cat-node-counts .cnt-articles { background: rgba(19, 148, 108, 0.13); color: #0f8a63; }
.cat-node-counts .cnt-projects { background: rgba(214, 111, 30, 0.14); color: #b65a12; }
.cat-node-counts .cnt-item.zero { opacity: 0.45; }
.cat-node-owner { font-size: 0.72rem; color: #1E5AA8; white-space: nowrap; }
.cat-empty { padding: 1.5rem 0.5rem; color: #999; font-size: 0.85rem; text-align: center; }

.rc-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.rc-segments { display: flex; gap: 0.25rem; padding: 0.75rem 1.5rem 0; background: rgba(255,255,255,0.6); border-bottom: 1px solid rgba(30, 90, 168,0.2); }
.rc-seg-btn { border: none; background: transparent; padding: 0.6rem 1.25rem; font-size: 0.95rem; color: #666; cursor: pointer; border-bottom: 2px solid transparent; transition: all 0.2s; border-radius: 6px 6px 0 0; }
.rc-seg-btn:hover { background: rgba(30, 90, 168,0.08); color: #2E6FB8; }
.rc-seg-btn.active { color: #2E6FB8; font-weight: 600; border-bottom-color: #1E5AA8; background: rgba(30, 90, 168,0.12); }
.rc-content { flex: 1; min-height: 0; overflow-y: auto; padding: 1.25rem 1.5rem; }
.rc-no-segment { color: #999; text-align: center; padding: 3rem; }

.rc-search-results { flex: 1; min-height: 0; overflow-y: auto; padding: 1.25rem 1.5rem; }
.search-summary { font-size: 0.9rem; color: #555; margin-bottom: 1rem; padding: 0.5rem 0.75rem; background: rgba(30, 90, 168,0.08); border-radius: 8px; }
.search-section { margin-bottom: 1.5rem; }
.search-section-title { font-size: 1rem; font-weight: 600; color: #333; margin: 0 0 0.6rem; border-left: 3px solid #1E5AA8; padding-left: 0.6rem; }
.search-empty { color: #999; font-size: 0.85rem; padding: 0.5rem 0; }
.search-list { display: flex; flex-direction: column; gap: 0.4rem; }
.search-item { display: flex; flex-direction: column; gap: 2px; padding: 0.6rem 0.8rem; background: #fff; border: 1px solid rgba(30, 90, 168,0.15); border-radius: 8px; cursor: pointer; transition: all 0.2s; text-decoration: none; color: inherit; }
.search-item:hover { background: rgba(30, 90, 168,0.1); border-color: rgba(30, 90, 168,0.4); }
.si-main { font-weight: 500; color: #333; font-size: 0.95rem; }
.si-sub { font-size: 0.78rem; color: #8a94a6; }
.cat-shared-tag { margin-left: 0.35rem; flex-shrink: 0; transform: scale(0.86); transform-origin: left center; }
.shared-hint { font-size: 0.76rem; line-height: 1.6; color: #8a94a6; padding: 0 0 0.4rem 80px; margin-top: -0.35rem; }
</style>
