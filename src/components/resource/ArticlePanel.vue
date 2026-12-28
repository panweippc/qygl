<template>
  <div class="article-panel">
    <div class="ap-toolbar">
      <el-input v-model="keyword" placeholder="搜索文章..." clearable size="small" style="width:300px" @clear="search" @keyup.enter="search">
        <template #prefix><span>🔍</span></template>
      </el-input>
      <el-button size="small" type="primary" @click="search">搜索</el-button>
      <el-button v-if="canWriteHere" size="small" type="primary" @click="openNewArticle">写文章</el-button>
    </div>

    <div class="article-list" v-loading="loading">
      <div v-if="articles.length === 0" class="empty-state">
        <span class="empty-icon">📭</span>
        <p>{{ props.all ? '暂无文章' : '该分类下暂无文章' }}</p>
        <el-button v-if="canWriteHere" type="primary" size="small" class="empty-cta" @click="openNewArticle">在这里写第一篇文章</el-button>
      </div>
      <div v-for="article in articles" :key="article.id" class="article-card" @click="openArticle(article)">
        <div class="article-header">
          <div class="article-title">
            <span v-if="article.permission_type && article.permission_type !== 'public'" class="perm-lock" title="权限受限">🔒</span>
            {{ article.title }}
          </div>
          <div class="article-actions" @click.stop>
            <el-tag size="small" class="cat-tag">{{ article.categoryName || '未分类' }}</el-tag>
        <el-button v-if="canManageArticle(article) && !props.all" text size="small" @click.stop="editArticle(article)">✏️</el-button>
        <el-popconfirm v-if="canManageArticle(article) && !props.all" title="确定删除此文章？" confirm-button-text="删除" @confirm="deleteArticle(article.id)">
              <template #reference>
                <el-button text size="small" type="danger">🗑️</el-button>
              </template>
            </el-popconfirm>
          </div>
        </div>
        <div class="article-summary">{{ article.summary || '暂无摘要' }}</div>
        <div class="article-meta">
          <span v-if="isManager">👤 上传人：{{ article.author || '未知' }}</span>
          <span>👁️ {{ article.views || 0 }}</span>
          <span>📅 {{ formatDate(article.createdAt) }}</span>
          <span v-if="article.files && parseFiles(article.files).length" class="file-badge">📎 {{ parseFiles(article.files).length }}</span>
          <span v-if="article.tags" class="article-tags">
            <el-tag size="small" v-for="tag in (article.tags || '').split(',')" :key="tag" style="margin-right:4px">{{ tag.trim() }}</el-tag>
          </span>
        </div>
      </div>

      <div class="pagination-bar">
        <el-pagination v-model:current-page="currentPage" v-model:page-size="pageSize" :page-sizes="[10, 20, 50, 100]" :total="totalArticles" layout="total, sizes, prev, pager, next" @size-change="onSizeChange" @current-change="fetchArticles" />
      </div>
    </div>

    <!-- 写/编辑文章 -->
    <el-dialog v-model="showArticleDialog" :title="editingArticle ? '编辑文章' : '写文章'" width="820px" :close-on-click-modal="false" :destroy-on-close="true">
      <el-form ref="formRef" :model="articleForm" label-position="top">
        <el-form-item label="标题">
          <el-input v-model="articleForm.title" placeholder="请输入文章标题" />
        </el-form-item>
        <div class="form-row">
          <el-form-item label="所属分类" style="flex:1">
            <el-select v-model="articleForm.resourceCategoryId" placeholder="选择资料分类" clearable style="width:100%">
              <el-option v-for="c in unifiedCategories" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
            <div class="form-hint">必选：文章会归入该资料分类，便于在左侧分类树中查找</div>
          </el-form-item>
          <el-form-item label="文档类型" style="flex:1">
            <el-select v-model="articleForm.categoryId" placeholder="选择类型标签" clearable style="width:100%">
              <el-option v-for="cat in knowledgeCategories" :key="cat.id" :label="cat.name" :value="cat.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="上传人" style="flex:1" v-if="isManager">
            <el-select v-model="articleForm.author" placeholder="选择上传人" clearable filterable style="width:100%">
              <el-option v-for="u in userList" :key="u.id" :label="u.name" :value="u.name" />
            </el-select>
          </el-form-item>
          <el-form-item label="上传人" style="flex:1" v-else>
            <el-input :model-value="articleForm.author || getUsername()" disabled />
          </el-form-item>
        </div>
        <el-form-item label="标签">
          <el-select v-model="articleForm.tags" placeholder="选择标签" clearable multiple filterable allow-create default-first-option style="width:100%">
            <el-option v-for="t in tagOptions" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="摘要">
          <el-input v-model="articleForm.summary" type="textarea" :rows="2" placeholder="文章摘要" />
        </el-form-item>
        <el-form-item label="内容">
          <div class="editor-container">
            <QuillEditor v-model:content="articleForm.content" content-type="html" toolbar="full" :style="{ height: '350px' }" />
          </div>
        </el-form-item>
        <el-form-item label="阅读权限">
          <el-radio-group v-model="articleForm.permission_type">
            <el-radio value="public">公开（所有人可见）</el-radio>
            <el-radio value="role">指定角色</el-radio>
            <el-radio value="user">指定用户</el-radio>
          </el-radio-group>
          <div v-if="articleForm.permission_type === 'role'" class="perm-checkboxes">
            <el-checkbox-group v-model="articleForm.permission_targets">
              <el-checkbox v-for="r in roleList" :key="r.name" :label="r.name">{{ r.name }}</el-checkbox>
            </el-checkbox-group>
          </div>
          <div v-if="articleForm.permission_type === 'user'" class="perm-checkboxes">
            <el-checkbox-group v-model="articleForm.permission_targets">
              <el-checkbox v-for="u in userList" :key="u.name" :label="u.name">{{ u.name }}</el-checkbox>
            </el-checkbox-group>
          </div>
        </el-form-item>
        <el-form-item label="附件">
          <el-upload ref="uploadRef" action="#" :auto-upload="false" :file-list="articleForm.files" :on-change="handleFileChange" list-type="picture-card">
            <el-icon><Plus /></el-icon>
            <template #file="{ file }">
              <div class="file-item">
                <div class="file-actions-bar">
                  <el-icon class="file-delete" @click="handleFileRemove(file)"><Delete /></el-icon>
                </div>
                <div class="file-preview-wrap">
                  <img v-if="file.raw && file.raw.type && file.raw.type.startsWith('image/')" :src="file.url" alt="" class="file-preview" />
                  <div v-else class="file-icon-placeholder">
                    <el-icon class="file-type-icon"><Document /></el-icon>
                    <span class="file-type-name">{{ file.name }}</span>
                  </div>
                </div>
              </div>
            </template>
          </el-upload>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showArticleDialog = false">取消</el-button>
        <el-button type="primary" @click="saveArticle" :loading="saving">保存</el-button>
      </template>
    </el-dialog>

    <!-- 文章详情 -->
    <el-dialog v-model="showDetailDialog" :title="detailArticle.title" width="820px" :close-on-click-modal="false">
      <div class="article-detail">
        <div class="detail-meta">
          <el-tag size="small">{{ detailArticle.categoryName || '未分类' }}</el-tag>
          <span v-if="isManager">👤 上传人：{{ detailArticle.author || '未知' }}</span>
          <span>👁️ {{ detailArticle.views }}</span>
          <span>📅 {{ formatDate(detailArticle.createdAt) }}</span>
        </div>
        <div v-if="detailArticle.summary" class="detail-summary">{{ detailArticle.summary }}</div>
        <div v-if="detailArticle.tags" class="detail-tags">
          <el-tag size="small" v-for="tag in (detailArticle.tags || '').split(',')" :key="tag" style="margin-right:6px">{{ tag.trim() }}</el-tag>
        </div>
        <div class="detail-content" v-html="sanitizedDetailContent"></div>
        <div v-if="detailFiles.length > 0" class="detail-files">
          <div class="detail-files-title">📎 附件 ({{ detailFiles.length }})</div>
          <div v-for="(f, i) in detailFiles" :key="i" class="detail-file-item">
            <el-icon><Document /></el-icon>
            <span class="file-name">{{ f.name }}</span>
            <span class="file-size">{{ formatSize(f.size) }}</span>
            <el-button text size="small" @click="previewFile(f)">👁️ 预览</el-button>
            <el-button text size="small" type="primary" @click="downloadFile(f)">⬇️ 下载</el-button>
          </div>
        </div>
      </div>
    </el-dialog>

    <!-- 附件预览 -->
    <el-dialog v-model="previewVisible" :title="previewFileData.name" width="800px" class="preview-dialog" :close-on-click-modal="false">
      <div class="preview-content">
        <el-image v-if="previewFileData.type && previewFileData.type.startsWith('image/')" :src="previewFileData.url" class="image-preview" fit="contain" />
        <div v-else-if="previewFileData.type && (previewFileData.type.startsWith('text/') || previewFileData.type === 'application/json' || previewFileData.type === 'application/xml')" class="text-preview">
          <pre>{{ previewFileContent }}</pre>
        </div>
        <div v-else-if="previewFileData.type === 'application/pdf'" class="iframe-preview">
          <iframe :src="previewFileData.url" frameborder="0" width="100%" height="500px"></iframe>
        </div>
        <div v-else-if="previewDocContent !== ''" class="doc-preview">
          <div class="doc-toolbar">
            <span class="doc-name">{{ previewFileData.name }}</span>
            <el-button size="small" @click="downloadFile(previewFileData)">⬇️ 下载</el-button>
          </div>
          <div class="doc-content" v-html="DOMPurify.sanitize(previewDocContent)"></div>
        </div>
        <div v-else class="other-preview">
          <div class="file-icon"><el-icon><Document /></el-icon></div>
          <p>该文件类型无法直接预览，请下载后查看</p>
          <el-button type="primary" @click="downloadFile(previewFileData)">⬇️ 下载文件</el-button>
        </div>
      </div>
      <template #footer>
        <el-button @click="previewVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRestoreRefresh } from '../../composables/useRestoreRefresh'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRoleGuard } from '@/composables/useRoleGuard'
import { Plus, Delete, Document, Download } from '@element-plus/icons-vue'
import * as mammoth from 'mammoth'
import { QuillEditor } from '@vueup/vue-quill'
import '@vueup/vue-quill/dist/vue-quill.snow.css'
import DOMPurify from 'dompurify'
import { getFileCategories } from '../../services/api'

const props = defineProps<{
  categoryId: number | null
  categoryName: string
  /** true = 跨分类「全部」视图（忽略 categoryId，展示所有文章） */
  all?: boolean
  /** 当前用户可管理的资料分类：'all'=管理员全权；否则为分类 id 列表（分类创建人） */
  managed?: number[] | 'all'
}>()

const { isManager, refresh: refreshRole } = useRoleGuard()

// ===== 内容管理权限：分类创建人拥有该分类下文章的增删改权，管理员全权，其他成员只读 + 下载 =====
const isAdminAll = computed(() => props.managed === 'all')
const managedList = computed<number[]>(() => (props.managed === 'all' ? [] : (props.managed || [])))
const canManageCatId = (catId: number | null): boolean => {
  if (isAdminAll.value) return true
  if (catId === null || catId === undefined) return false
  return managedList.value.includes(Number(catId))
}
// 文章编辑/删除：按文章所属资料分类判断（后端同口径），不再按作者判断
const canManageArticle = (article: any): boolean => canManageCatId(article?.resourceCategoryId ?? null)
// 写文章入口：管理员恒可见；非管理员仅在「自己创建的分类视图」或「全部视图且有可管理分类」时可见
const canWriteHere = computed(() => {
  if (props.all) return false // 全部视图为纯展示，隐藏写文章入口
  if (isAdminAll.value) return true
  if (props.categoryId === null) return false
  return canManageCatId(props.categoryId)
})
const loading = ref(false)
const saving = ref(false)

const uploadRef = ref<any>(null)
const formRef = ref<any>(null)
const knowledgeCategories = ref<any[]>([])
const unifiedCategories = ref<{ id: number; name: string }[]>([])
const articles = ref<any[]>([])
const totalArticles = ref(0)
const currentPage = ref(1)
const pageSize = ref(15)
const onSizeChange = () => { currentPage.value = 1; fetchArticles() }
const keyword = ref('')
const userList = ref<{ id: number; name: string }[]>([])
const roleList = ref<{ id: number; name: string }[]>([])
const tagOptions = ref<string[]>([])

const showArticleDialog = ref(false)
const showDetailDialog = ref(false)
const showImageViewer = ref(false)
const previewUrl = ref('')
const previewVisible = ref(false)
const previewFileData = ref<any>({ name: '', url: '', type: '', size: 0 })
const previewFileContent = ref('')
const previewDocContent = ref('')
const editingArticle = ref<any>(null)
const defaultEmptyContent = '<p style="color:#ccc">暂无内容</p>'
const detailArticle = ref<any>({})
const articleForm = ref({ title: '', categoryId: null, resourceCategoryId: null as number | null, author: '', tags: [] as string[], summary: '', content: '', files: [] as any[], permission_type: 'public', permission_targets: [] as string[] })
const newCategoryName = ref('')

const sanitizedDetailContent = computed(() => DOMPurify.sanitize(detailArticle.value.content || defaultEmptyContent))
const detailFiles = computed(() => {
  try { const raw = detailArticle.value.files; return raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : [] } catch { return [] }
})
const parseFiles = (files: any) => { try { return typeof files === 'string' ? JSON.parse(files) : files || [] } catch { return [] } }

const colors = ['#1E5AA8', '#F4A60', '#6B8E23', '#CD5C5C', '#20B2AA', '#BA55D3', '#FF8C00', '#2E8B57']
const catColor = (name: string) => { let h = 0; for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h); return colors[Math.abs(h) % colors.length] }
const formatDate = (d: string) => {
  if (!d) return ''
  const date = new Date(d.includes('T') ? d : d + 'Z')
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
const formatSize = (s: number) => {
  if (!s) return ''
  if (s < 1024) return s + 'B'
  if (s < 1048576) return (s / 1024).toFixed(1) + 'KB'
  return (s / 1048576).toFixed(1) + 'MB'
}

const fetchUsers = async () => {
  try { const res = await fetch('/api/employees').then(r => r.json()); if (res.success) userList.value = res.data.map((e: any) => ({ id: e.id, name: e.name })) } catch { /* ignore */ }
}
const fetchRoles = async () => {
  try { const res = await fetch('/api/roles').then(r => r.json()); if (res.success) roleList.value = res.data.map((r: any) => ({ id: r.id, name: r.name })) } catch { /* ignore */ }
}
const PRESET_TAGS = ['销售', '客户', '项目', '月报', '审批', '财务', '人事', '行政', '技术', '市场']
const fetchTags = async () => {
  try {
    const tags = new Set(PRESET_TAGS)
    const res = await fetch('/api/knowledge/articles?pageSize=200&username=' + getUsername()).then(r => r.json())
    if (res.success && res.data && res.data.list) {
      for (const a of res.data.list) if (a.tags) a.tags.split(',').forEach((t: string) => { if (t.trim()) tags.add(t.trim()) })
    }
    tagOptions.value = Array.from(tags).sort()
  } catch (e) { console.error('获取标签失败:', e) }
}
const fetchCategories = async () => {
  try { const res = await fetch('/api/knowledge/categories').then(r => r.json()); if (res.success) knowledgeCategories.value = res.data } catch { /* ignore */ }
}
const fetchUnifiedCategories = async () => {
  try { const res = await getFileCategories(); if (res.success) unifiedCategories.value = res.data } catch { /* ignore */ }
}

// 写文章弹窗的分类下拉：非管理员仅可选自己创建的分类
const selectableUnifiedCategories = computed(() => {
  if (isAdminAll.value) return unifiedCategories.value
  return unifiedCategories.value.filter(c => managedList.value.includes(c.id))
})

const fetchArticles = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({ page: String(currentPage.value), pageSize: String(pageSize.value), username: getUsername() })
    if (props.all) { /* 全部视图：不过滤分类 */ }
    else if (props.categoryId === null) params.set('uncategorized', '1')
    else params.set('resourceCategoryId', String(props.categoryId))
    if (keyword.value.trim()) params.set('keyword', keyword.value.trim())
    const res = await fetch('/api/knowledge/articles?' + params.toString()).then(r => r.json())
    if (res.success) { articles.value = res.data.list; totalArticles.value = res.data.total }
  } catch { /* ignore */ }
  loading.value = false
}
const search = () => { currentPage.value = 1; fetchArticles() }

const openNewArticle = () => {
  editingArticle.value = null
  articleForm.value = { title: '', categoryId: null, resourceCategoryId: props.categoryId, author: getUsername(), tags: [], summary: '', content: '', files: [], permission_type: 'public', permission_targets: [] }
  showArticleDialog.value = true
  formRef.value?.clearValidate()
}

const openArticle = async (article: any) => {
  try {
    const res = await fetch('/api/knowledge/articles/' + article.id + '?username=' + getUsername()).then(r => r.json())
    if (res.success) { detailArticle.value = res.data; showDetailDialog.value = true; fetchArticles() }
  } catch { /* ignore */ }
}

const editArticle = (article: any) => {
  editingArticle.value = article
  let files: any[] = []
  try { files = article.files ? (typeof article.files === 'string' ? JSON.parse(article.files) : article.files) : [] } catch { files = [] }
  let permTargets: any[] = []
  try { permTargets = article.permission_targets ? JSON.parse(article.permission_targets) : [] } catch { permTargets = [] }
  articleForm.value = {
    title: article.title,
    categoryId: article.categoryId,
    resourceCategoryId: article.resourceCategoryId ?? props.categoryId,
    author: article.author || '',
    tags: article.tags ? article.tags.split(',').map((t: string) => t.trim()).filter(Boolean) : [],
    summary: article.summary || '',
    content: article.content || '',
    files,
    permission_type: article.permission_type || 'public',
    permission_targets: Array.isArray(permTargets) ? permTargets : []
  }
  showArticleDialog.value = true
  formRef.value?.clearValidate()
}

const handleFileChange = (file: any) => { articleForm.value.files.push(file) }
const handleFileRemove = (file: any) => {
  try { uploadRef.value?.handleRemove(file) } catch {
    const idx = articleForm.value.files.findIndex(item => item.uid === file.uid)
    if (idx !== -1) articleForm.value.files.splice(idx, 1)
  }
}

const uploadFile = async (file: any): Promise<{ name: string; url: string; type: string; size: number }> => {
  if (file.raw) {
    try {
      const formData = new FormData()
      formData.append('file', file.raw, file.name)
      const response = await fetch('/api/upload?biz=resource', { method: 'POST', body: formData })
      const data = await response.json()
      if (data.success && data.data.length > 0) return { name: file.name, url: data.data[0].url, type: file.raw.type || '', size: file.raw.size || 0 }
      throw new Error(data.message || '文件上传失败')
    } catch (e: any) { throw new Error(e.message || '文件上传失败: 网络错误或服务器异常') }
  }
  return { name: file.name || '', url: file.url || '', type: file.type || '', size: file.size || 0 }
}

const getUsername = () => localStorage.getItem('username') || ''

const saveArticle = async () => {
  if (!articleForm.value.title.trim()) { ElMessage.warning('请输入标题'); return }
  if (articleForm.value.resourceCategoryId === null || articleForm.value.resourceCategoryId === undefined) { ElMessage.warning('请选择所属分类'); return }
  saving.value = true
  try {
    const uploadPromises = articleForm.value.files.filter((f: any) => f.raw).map((f: any) => uploadFile(f))
    const uploaded = await Promise.all(uploadPromises)
    const existingFiles = articleForm.value.files.filter((f: any) => !f.raw)
    const allFiles = [...existingFiles, ...uploaded]
    const tagsStr = Array.isArray(articleForm.value.tags) ? articleForm.value.tags.join(',') : ''
    const payload = {
      title: articleForm.value.title,
      categoryId: articleForm.value.categoryId,
      resourceCategoryId: articleForm.value.resourceCategoryId,
      author: articleForm.value.author,
      summary: articleForm.value.summary,
      // 等保整改 B4：富文本入库前清洗，展示层仍保留 DOMPurify 兜底（双保险）
      content: DOMPurify.sanitize(articleForm.value.content || '', { USE_PROFILES: { html: true } }),
      tags: tagsStr,
      files: allFiles,
      sort: 0,
      permission_type: articleForm.value.permission_type,
      permission_targets: articleForm.value.permission_targets.length > 0 ? JSON.stringify(articleForm.value.permission_targets) : null,
      username: getUsername()
    }
    const url = editingArticle.value ? '/api/knowledge/articles/' + editingArticle.value.id : '/api/knowledge/articles'
    const method = editingArticle.value ? 'PUT' : 'POST'
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).then(r => r.json())
    if (res.success) {
      ElMessage.success(editingArticle.value ? '文章已更新' : '文章已创建')
      showArticleDialog.value = false
      fetchArticles(); fetchTags()
    } else ElMessage.error(res.message || '保存失败')
  } catch (e: any) { ElMessage.error(e.message || '操作失败') }
  saving.value = false
}

const deleteArticle = async (id: number) => {
  try {
    await ElMessageBox.confirm('确定要删除这篇文章吗？此操作不可恢复', '删除文章', { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' })
    const res = await fetch('/api/knowledge/articles/' + id + '?username=' + getUsername(), { method: 'DELETE' }).then(r => r.json())
    if (res.success) { ElMessage.success('删除成功'); fetchArticles(); fetchTags() }
  } catch { /* ignore */ }
}

const downloadFile = (f: any) => {
  const a = document.createElement('a'); a.href = f.url; a.download = f.name; document.body.appendChild(a); a.click(); document.body.removeChild(a)
}

const inferType = (name: string): string => {
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() : ''
  const map: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', json: 'application/json', xml: 'application/xml', md: 'text/markdown', csv: 'text/csv' }
  return map[ext || ''] || ''
}
const canPreview = (file: any): boolean => {
  const type = file.type || inferType(file.name || '')
  const name = file.name || ''
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() : ''
  return type.startsWith('image/') || type.startsWith('text/') || type === 'application/pdf' || type === 'application/json' || type === 'application/xml' ||
    type === 'application/msword' || type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    name.endsWith('.doc') || name.endsWith('.docx') || ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg'].includes(ext || '') || ext === 'pdf' || ['txt', 'json', 'xml', 'md', 'csv'].includes(ext || '')
}
const previewFile = async (file: any) => {
  if (!file.url) { ElMessage.error('文件链接不存在'); return }
  if (file.url.startsWith('blob:')) { ElMessage.warning('文件未成功上传，请重新上传附件'); return }
  const realType = file.type || inferType(file.name || '')
  if (!canPreview(file)) {
    previewFileData.value = { name: file.name || '未知文件', url: file.url, type: realType, size: file.size || 0 }
    previewDocContent.value = ''; previewFileContent.value = ''; previewVisible.value = true; return
  }
  previewFileData.value = { name: file.name || '未知文件', url: file.url, type: realType, size: file.size || 0 }
  previewDocContent.value = ''
  const name = file.name || ''
  const isDoc = name.endsWith('.doc') || name.endsWith('.docx') || realType === 'application/msword' || realType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  if (isDoc) {
    try { const response = await fetch(file.url); const arrayBuffer = await response.arrayBuffer(); const result = await mammoth.convertToHtml({ arrayBuffer }); previewDocContent.value = result.value } catch (error) { console.error('文档预览失败:', error); previewDocContent.value = '<p style="color:#999">文档预览失败，请下载后查看</p>' }
  } else if (realType && (realType.startsWith('text/') || realType === 'application/json' || realType === 'application/xml')) {
    try { const resp = await fetch(file.url); if (!resp.ok) throw new Error('HTTP ' + resp.status); previewFileContent.value = await resp.text() } catch (error) { console.error('读取文件内容失败:', error); ElMessage.error('文件不存在或链接已失效，请重新上传') }
  } else previewFileContent.value = ''
  previewVisible.value = true
}

watch(() => [props.categoryId, props.all], () => { currentPage.value = 1; keyword.value = ''; fetchArticles() })

// 回收站恢复后立刻重拉知识文章列表
useRestoreRefresh(() => fetchArticles())

onMounted(() => {
  refreshRole(); fetchCategories(); fetchUnifiedCategories(); fetchUsers(); fetchRoles(); fetchTags(); fetchArticles()
})
</script>

<style scoped>
.article-panel { display: flex; flex-direction: column; gap: 1rem; padding: 0.5rem 0.25rem; }
.ap-toolbar { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
.article-list { display: flex; flex-direction: column; gap: 0.75rem; }
.article-card { background: #fff; border-radius: 10px; padding: 1rem 1.25rem; cursor: pointer; transition: all 0.2s; border: 1px solid rgba(30, 90, 168,0.15); box-shadow: 0 2px 6px rgba(0,0,0,0.04); }
.article-card:hover { box-shadow: 0 4px 16px rgba(30, 90, 168,0.2); transform: translateY(-1px); border-color: rgba(30, 90, 168,0.3); }
.article-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.4rem; }
.article-title { font-size: 1.05rem; font-weight: 600; color: #333; }
.article-actions { display: flex; align-items: center; gap: 0.25rem; flex-shrink: 0; }
.perm-lock { font-size: 0.85rem; margin-right: 4px; }
.cat-tag { margin-right: 0.5rem; }
.article-summary { color: #888; font-size: 0.85rem; margin-bottom: 0.5rem; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.article-meta { display: flex; align-items: center; gap: 1rem; font-size: 0.8rem; color: #aaa; flex-wrap: wrap; }
.file-badge { background: rgba(30, 90, 168,0.1); padding: 0 6px; border-radius: 4px; font-size: 0.8rem; }
.article-tags { display: flex; flex-wrap: wrap; gap: 0; }
.empty-state { text-align: center; padding: 3rem; color: #999; }
.empty-icon { font-size: 3rem; display: block; margin-bottom: 0.5rem; }
.empty-state p { margin: 0; }
.empty-cta { margin-top: 0.9rem; }
.pagination-bar { display: flex; justify-content: center; padding: 1rem 0; }
.form-row { display: flex; gap: 1rem; }
.form-hint { font-size: 0.72rem; color: #aaa; line-height: 1.4; margin-top: 2px; }
.editor-container { min-height: 400px; }
.perm-checkboxes { margin-top: 8px; max-height: 160px; overflow-y: auto; display: flex; flex-wrap: wrap; gap: 4px 12px; padding: 4px 0; }
.article-detail { }
.detail-meta { display: flex; align-items: center; gap: 1rem; font-size: 0.85rem; color: #888; margin-bottom: 1rem; }
.detail-summary { background: #f8f9fa; border-left: 3px solid #1E5AA8; padding: 0.75rem 1rem; border-radius: 4px; color: #666; font-size: 0.9rem; margin-bottom: 1rem; }
.detail-tags { margin-bottom: 1rem; }
.detail-content { line-height: 1.8; color: #333; font-size: 0.95rem; }
.detail-content :deep(h1), .detail-content :deep(h2), .detail-content :deep(h3) { margin-top: 1.5rem; margin-bottom: 0.75rem; color: #222; }
.detail-content :deep(p) { margin-bottom: 0.75rem; }
.detail-content :deep(img) { max-width: 100%; border-radius: 8px; margin: 1rem 0; }
.detail-content :deep(pre) { background: #f5f5f5; padding: 1rem; border-radius: 6px; overflow-x: auto; }
.detail-content :deep(code) { background: #f0f0f0; padding: 2px 6px; border-radius: 3px; font-size: 0.9em; }
.detail-content :deep(table) { width: 100%; border-collapse: collapse; margin: 1rem 0; }
.detail-content :deep(th), .detail-content :deep(td) { border: 1px solid #ddd; padding: 0.5rem; text-align: left; }
.detail-content :deep(th) { background: #f5f7fa; }
.detail-files { margin-top: 1.5rem; border-top: 1px solid #eee; padding-top: 1rem; }
.detail-files-title { font-weight: 600; color: #555; margin-bottom: 0.5rem; }
.detail-file-item { display: flex; align-items: center; gap: 0.5rem; padding: 0.4rem 0; border-bottom: 1px solid #f5f5f5; }
.detail-file-item:last-child { border-bottom: none; }
.file-name { color: #333; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-size { color: #aaa; font-size: 0.8rem; }
.file-item { position: relative; width: 100%; height: 100%; }
.file-actions-bar { position: absolute; top: 2px; right: 2px; z-index: 10; }
.file-delete { cursor: pointer; background: rgba(0,0,0,0.5); color: #fff; border-radius: 50%; padding: 2px; }
.file-preview-wrap { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.file-preview { width: 100%; height: 100%; object-fit: cover; }
.file-icon-placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; color: #999; }
.file-type-icon { font-size: 24px; }
.file-type-name { font-size: 10px; max-width: 80px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.preview-dialog .preview-content { min-height: 200px; display: flex; align-items: center; justify-content: center; }
.preview-dialog .image-preview { max-width: 100%; max-height: 500px; }
.preview-dialog .text-preview { width: 100%; max-height: 500px; overflow: auto; background: #f5f5f5; border-radius: 6px; }
.preview-dialog .text-preview pre { margin: 0; padding: 1rem; white-space: pre-wrap; word-break: break-all; }
.preview-dialog .iframe-preview { width: 100%; }
.preview-dialog .doc-preview { width: 100%; }
.preview-dialog .doc-toolbar { display: flex; align-items: center; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid #eee; margin-bottom: 0.5rem; }
.preview-dialog .doc-toolbar .doc-name { font-weight: 600; color: #333; }
.preview-dialog .doc-content { max-height: 500px; overflow-y: auto; padding: 0.5rem; line-height: 1.8; }
.preview-dialog .other-preview { text-align: center; padding: 2rem; color: #999; }
.preview-dialog .other-preview .file-icon { font-size: 3rem; margin-bottom: 0.5rem; }
</style>
