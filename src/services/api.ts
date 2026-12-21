import axios from 'axios';
import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { ElMessage } from 'element-plus';
import type {
  ApiResponse, Employee, MonthlyReport, FileItem, FileCategory,
  Project, Customer, CustomerActivity, ClosingProject,
  LeaveApplication, Reimbursement, Meeting,
  Role, Menu, Department, DistributedRecord
} from './types';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Accept': 'application/json'
  }
});

// 请求拦截器：自动携带 token
api.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ==================== Token 自动刷新 ====================
// 401 时尝试用 refresh 接口静默续期，成功则重放原请求，失败才跳登录页
let refreshing: Promise<string | null> | null = null
const pendingQueue: Array<(token: string | null) => void> = []

// 获取当前 token（优先 localStorage，兼容前端存储）
const getStoredToken = () => localStorage.getItem('token') || ''

// 调用 refresh 接口获取新 token
async function doRefresh(): Promise<string | null> {
  const oldToken = getStoredToken()
  if (!oldToken) return null
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oldToken}` }
    })
    const json = await res.json()
    if (json.success && json.token) {
      localStorage.setItem('token', json.token)
      return json.token
    }
    return null
  } catch (e) {
    return null
  }
}

// 401 处理：先刷新，刷新成功重放，失败登出
api.interceptors.response.use(
  response => response,
  (error: AxiosError) => {
    const status = error.response ? error.response.status : null
    const config = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined
    const path = window.location.pathname

    // 仅对非登录、未重试过、且需要认证的请求做刷新
    const isLoginRequest = config?.url?.includes('/login') || config?.url?.includes('/auth/refresh')

    if (status === 401 && config && !config._retry && !isLoginRequest && path !== '/login') {
      // 同一时间只刷新一次，其余请求排队等待
      if (!refreshing) {
        refreshing = doRefresh().finally(() => { refreshing = null })
      }
      const retryPromise = new Promise((resolve, reject) => {
        pendingQueue.push((token) => {
          if (!token) {
            // 刷新失败，登出
            localStorage.clear()
            window.location.href = '/login'
            reject(error)
            return
          }
          config.headers = config.headers || {}
          config.headers.Authorization = `Bearer ${token}`
          config._retry = true
          resolve(api(config))
        })
      })
      refreshing.then(token => {
        // 分发 token 给所有排队的请求
        while (pendingQueue.length) {
          const cb = pendingQueue.shift()!
          cb(token)
        }
      })
      return retryPromise
    }

    // 其他 401（如 refresh 本身失败、登录失败）保持原逻辑
    if (status === 401 && path !== '/login') {
      localStorage.clear()
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

// ===== 全局错误提示：消除按钮"静默失败" =====
// 仅对 网络错误 / 404(路由不存在) / 5xx(服务端错误) 弹统一红条，
// 避免与组件自身的 400 校验、403 权限等提示重复；401 交由上方刷新/登出逻辑处理。
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response ? error.response.status : 0;
    if (status !== 401) {
      const data = error.response && error.response.data;
      const msg = (data && data.message) ? data.message : (error.message || '网络异常');
      if (status === 0 || status === 404 || status >= 500) {
        ElMessage.error('请求失败' + (status ? ' (' + status + ')' : '（网络异常）') + '：' + msg);
      }
    }
    return Promise.reject(error);
  }
)

// 认证相关（验证码改为服务端下发：登录需携带 captcha + captchaToken）
export const login = async (username: string, password: string, captcha?: string, captchaToken?: string) => {
  const response = await api.post('/login', { username, password, captcha, captchaToken });
  const data = response.data;
  if (data && data.user) {
    return data;
  }
  return { success: false, message: data?.message || '登录失败' };
};

// 员工管理
export const getEmployees = async (): Promise<ApiResponse<Employee[]>> => {
  const response = await api.get('/employees');
  return response.data;
};

// 通讯录目录：仅返回 姓名/部门/职位/邮箱/电话，对所有登录用户开放（不脱敏）
export const getEmployeeDirectory = async (): Promise<ApiResponse<EmployeeDirectoryEntry[]>> => {
  const response = await api.get('/employees/directory');
  return response.data;
};

// 修复 #256：adminPassword 已包含在 employee 对象中传入（前端统一通过 {...employee, adminPassword} 方式）。
// 旧实现的第二参数 adminPassword?: string 在只传一个参数时为 undefined，
// 会在展开时被覆盖为 undefined，JSON.stringify 后该字段被丢弃，导致后端永远收不到密码。
export const addEmployee = async (employee: Employee): Promise<ApiResponse> => {
  const response = await api.post('/employees', { ...employee });
  return response.data;
};

export const deleteEmployee = async (name: string, adminPassword?: string): Promise<ApiResponse> => {
  const response = await api.delete(`/employees/${name}`, { data: { adminPassword } });
  return response.data;
};

export const updateEmployee = async (employee: Employee): Promise<ApiResponse> => {
  const response = await api.put(`/employees/${employee.name}`, { ...employee });
  return response.data;
};

// 月报管理
export const getMonthlyReports = async (): Promise<ApiResponse<MonthlyReport[]>> => {
  const response = await api.get('/monthly-reports');
  return response.data;
};

export const addMonthlyReport = async (report: MonthlyReport): Promise<ApiResponse> => {
  const response = await api.post('/monthly-reports', report);
  return response.data;
};

export const updateMonthlyReport = async (report: MonthlyReport): Promise<ApiResponse> => {
  const response = await api.put(`/monthly-reports/${report.id}`, report);
  return response.data;
};

// 月报历程：按 id 拉取该月报的操作时间线
export interface MonthlyReportLog {
  id: number
  username: string
  action: string
  detail: string
  createdAt: string
}

export const getMonthlyReportLogs = async (id: number): Promise<ApiResponse<MonthlyReportLog[]>> => {
  const response = await api.get(`/monthly-reports/${id}/logs`);
  return response.data;
};

// 文件分类管理
export const getFileCategories = async (): Promise<ApiResponse<FileCategory[]>> => {
  const response = await api.get('/file-categories');
  return response.data;
};

export const addFileCategory = async (category: FileCategory): Promise<ApiResponse> => {
  const response = await api.post('/file-categories', category);
  return response.data;
};

export const deleteFileCategory = async (id: number, password?: string): Promise<ApiResponse> => {
  const response = await api.delete(`/file-categories/${id}`, { data: { password } });
  return response.data;
};

// 编辑文件分类（改名/改描述/改负责人/改共享开关）
export const renameFileCategory = async (id: number, data: { name: string; description?: string; owner?: string; is_shared?: number }): Promise<ApiResponse> => {
  const response = await api.put(`/file-categories/${id}`, data);
  return response.data;
};

// ===== 全局回收站 =====
export interface RecycleItem {
  id: number
  module: string
  module_label: string
  table_name: string
  record_id: number
  title: string
  deleted_by: string
  deleted_at: string
  expire_at: string
  restore_mode: string
  status: string
}
export interface RecycleListData {
  list: RecycleItem[]
  total: number
  page: number
  pageSize: number
  isAdmin: boolean
  keepDays: number
}
export const getRecycleBin = async (params: { module?: string; keyword?: string; page?: number; pageSize?: number } = {}): Promise<ApiResponse<RecycleListData>> =>
  (await api.get('/recycle-bin', { params })).data;
export const getRecycleModules = async (): Promise<ApiResponse<{ key: string; label: string }[]>> =>
  (await api.get('/recycle-bin/modules')).data;
export const restoreRecycleItem = async (id: number): Promise<ApiResponse<{ restoredId: number }>> =>
  (await api.post(`/recycle-bin/${id}/restore`)).data;
export const purgeRecycleItem = async (id: number): Promise<ApiResponse> =>
  (await api.delete(`/recycle-bin/${id}`)).data;

// 文件管理
export const getFiles = async (): Promise<ApiResponse<FileItem[]>> => {
  const response = await api.get('/files');
  return response.data;
};

// 资料中心上传记录（复用操作日志留痕，含已删除文件）
export interface FileUploadLog {
  id: number;
  username: string;
  action: string;
  categoryId: number | null;
  categoryName: string | null;
  targetId: number | null;
  targetName: string;
  detail: string;
  createdAt: string;
}
// categoryId: 数字=指定分类；'all'=全部（含历史无分类）；'uncategorized'=未分类
export const getFileUploadLogs = async (categoryId?: number | 'all' | 'uncategorized'): Promise<ApiResponse<FileUploadLog[]>> =>
  (await api.get('/file-upload-logs', { params: categoryId === undefined ? {} : { categoryId } })).data;

// 资料中心：统一分类（业务线）及每类的 文件/文章/项目 计数 + 未分类桶
export interface ResourceCategoryStat {
  id: number;
  name: string;
  description?: string;
  createdBy?: string;
  fileCount: number;
  articleCount: number;
  projectCount: number;
}
export interface ResourceCenterCategories {
  categories: ResourceCategoryStat[];
  uncategorized: { fileCount: number; articleCount: number; projectCount: number };
  totals: { files: number; articles: number; projects: number };
}
export const getResourceCenterCategories = async (): Promise<ApiResponse<ResourceCenterCategories>> => {
  const response = await api.get('/resource-center/categories');
  return response.data;
};

// 把文件归入/移出资料分类（整理未分类文件）
export const updateFileCategory = async (fileId: number, categoryId: number | null): Promise<ApiResponse> => {
  const response = await api.put(`/files/${fileId}/category`, { categoryId });
  return response.data;
};

export const addFile = async (file: FormData | any): Promise<ApiResponse> => {
  const response = await api.post('/files', file);
  return response.data;
};

export const deleteFile = async (id: number): Promise<ApiResponse> => {
  const response = await api.delete(`/files/${id}`);
  return response.data;
};

// 批量把多个文件归入/移出资料分类（后端逐条校验，返回成功与跳过数量）
export const batchUpdateFileCategory = async (ids: number[], categoryId: number | null): Promise<ApiResponse<{ updated: number; skipped: number }>> => {
  const response = await api.put('/files/batch/category', { ids, categoryId });
  return response.data;
};

// 批量删除文件（权限与单条删除一致）
export const batchDeleteFiles = async (ids: number[]): Promise<ApiResponse<{ deleted: number }>> => {
  const response = await api.post('/files/batch-delete', { ids });
  return response.data;
};

// 资料中心全局搜索：一次请求跨 文件 / 文章 / 项目
export interface ResourceSearchResult {
  keyword: string;
  files: any[];
  articles: any[];
  projects: any[];
  counts: { files: number; articles: number; projects: number };
}
export const searchResourceCenter = async (keyword: string, username?: string): Promise<ApiResponse<ResourceSearchResult>> => {
  const response = await api.get('/resource-center/search', { params: { keyword, username } });
  return response.data;
};

// 全局搜索：跨模块聚合（员工/通讯录、OA 申请、资料中心、客户、公告、操作日志）
export const globalSearch = async (q: string): Promise<ApiResponse<any>> => {
  const response = await api.get('/search', { params: { q } });
  return response.data;
};

// 产品分类管理
export const getProjectCategories = async (): Promise<ApiResponse<Project[]>> => {
  const response = await api.get('/project-categories');
  return response.data;
};

export const addProject = async (project: Project): Promise<ApiResponse> => {
  const response = await api.post('/project-categories', project);
  return response.data;
};

export const addProjectApplication = async (project: Project): Promise<ApiResponse> => {
  const response = await api.post('/projects', project);
  return response.data;
};

export const deleteProjectCategory = async (category: string): Promise<ApiResponse> => {
  const response = await api.delete(`/project-categories/${category}`);
  return response.data;
};

export const updateProjectCategory = async (data: any): Promise<ApiResponse> => {
  const response = await api.put('/project-categories/update-type', data);
  return response.data;
};

// 产品分类下的项目（独立接口，不进 OA 审批流 project_applications）
export const getCategoryProjects = async (params?: { category?: string }): Promise<ApiResponse<any[]>> => {
  const response = await api.get('/project-categories/projects', { params });
  return response.data;
};

// 首页资料中心卡片统计（同源：category_projects 表）
export const getProjectCategoryStats = async (): Promise<ApiResponse<{ categories: number; total: number }>> => {
  const response = await api.get('/project-categories/stats');
  return response.data;
};
export const addCategoryProject = async (data: any): Promise<ApiResponse> => {
  const response = await api.post('/project-categories/projects', data);
  return response.data;
};
export const updateCategoryProject = async (id: number, data: any): Promise<ApiResponse> => {
  const response = await api.put(`/project-categories/projects/${id}`, data);
  return response.data;
};
export const deleteCategoryProject = async (id: number): Promise<ApiResponse> => {
  const response = await api.delete(`/project-categories/projects/${id}`);
  return response.data;
};

// 协同申请管理
export const getProjects = async (params?: { applicant?: string }): Promise<ApiResponse<{ list: Project[] }>> => {
  const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : '';
  const response = await api.get(`/projects${qs}`);
  return response.data;
};

// 协同申请：当前用户作为协同对象（人员或部门成员）收到的事项
export const getCollaboratedWithMe = async (): Promise<ApiResponse<{ list: any[] }>> => {
  const response = await api.get('/projects/collaborated-with-me');
  return response.data;
};

// 协同申请：通知模式「已知晓」
export const ackCollaboration = async (id: number): Promise<ApiResponse> => {
  const response = await api.post(`/projects/${id}/ack`);
  return response.data;
};

// 协同申请：意见征集提交意见
export const submitCollaborationOpinion = async (id: number, opinion: string): Promise<ApiResponse> => {
  const response = await api.post(`/projects/${id}/opinion`, { opinion });
  return response.data;
};

// 协同申请：链式转发，追加协同对象（发起人 / 已响应参与人 可调用）
export const addProjectCollaborators = async (id: number, collaborators: any[]): Promise<ApiResponse> => {
  const response = await api.post(`/projects/${id}/collaborators`, { collaborators });
  return response.data;
};

export const updateProject = async (id: number, data: any): Promise<ApiResponse> => {
  const userStr = localStorage.getItem('user');
  const approverId = userStr ? JSON.parse(userStr).id : null;
  const response = await api.post(`/projects/${id}/approve`, {
    action: data.result === '批准' ? 'agree' : 'reject',
    comment: data.comment,
    approverId,
    operator: data.operator || null,
    forwardTo: data.forwardTo || null
  });
  return response.data;
};

export const updateProjectDetail = async (id: number, data: { project_name: string; description: string; project_link: string; applicant_name?: string }): Promise<ApiResponse> => {
  const response = await api.put(`/projects/${id}`, data);
  return response.data;
};

export const updateProjectManager = async (data: { projectType: string; manager: string }): Promise<ApiResponse> => {
  const response = await api.put('/projects/update-manager', data);
  return response.data;
};

export const deleteProject = async (id: number): Promise<ApiResponse> => {
  const response = await api.delete(`/projects/${id}`);
  return response.data;
};

// ==================== 撤回 / 退回 / 软删除（统一流程，7 类申请）====================
// 会议
export const withdrawMeeting = async (id: number): Promise<ApiResponse> => (await api.post(`/meetings/${id}/withdraw`)).data;
export const returnMeeting = async (id: number, reason: string): Promise<ApiResponse> => (await api.post(`/meetings/${id}/return`, { reason })).data;
export const softDeleteMeeting = async (id: number): Promise<ApiResponse> => (await api.post(`/meetings/${id}/soft-delete`)).data;
// 请假
export const withdrawLeave = async (id: number): Promise<ApiResponse> => (await api.post(`/leave-applications/${id}/withdraw`)).data;
export const returnLeave = async (id: number, reason: string): Promise<ApiResponse> => (await api.post(`/leave-applications/${id}/return`, { reason })).data;
export const softDeleteLeave = async (id: number): Promise<ApiResponse> => (await api.post(`/leave-applications/${id}/soft-delete`)).data;
// 报销
export const withdrawReimbursement = async (id: number): Promise<ApiResponse> => (await api.post(`/reimbursements/${id}/withdraw`)).data;
export const returnReimbursement = async (id: number, reason: string): Promise<ApiResponse> => (await api.post(`/reimbursements/${id}/return`, { reason })).data;
export const softDeleteReimbursement = async (id: number): Promise<ApiResponse> => (await api.post(`/reimbursements/${id}/soft-delete`)).data;
// 出差
export const withdrawBusinessTrip = async (id: number): Promise<ApiResponse> => (await api.post(`/business-trips/${id}/withdraw`)).data;
export const returnBusinessTrip = async (id: number, reason: string): Promise<ApiResponse> => (await api.post(`/business-trips/${id}/return`, { reason })).data;
export const softDeleteBusinessTrip = async (id: number): Promise<ApiResponse> => (await api.post(`/business-trips/${id}/soft-delete`)).data;
// 招待
export const withdrawEntertainment = async (id: number): Promise<ApiResponse> => (await api.post(`/entertainment-expenses/${id}/withdraw`)).data;
export const returnEntertainment = async (id: number, reason: string): Promise<ApiResponse> => (await api.post(`/entertainment-expenses/${id}/return`, { reason })).data;
export const softDeleteEntertainment = async (id: number): Promise<ApiResponse> => (await api.post(`/entertainment-expenses/${id}/soft-delete`)).data;
// 重新提交（撤回 / 退回后修改再提交），状态回到待审批
export const resubmitMeeting = async (id: number, data: any): Promise<ApiResponse> => (await api.post(`/meetings/${id}/resubmit`, data)).data;
export const resubmitLeave = async (id: number, data: any): Promise<ApiResponse> => (await api.post(`/leave-applications/${id}/resubmit`, data)).data;
export const resubmitReimbursement = async (id: number, data: any): Promise<ApiResponse> => (await api.post(`/reimbursements/${id}/resubmit`, data)).data;
export const resubmitBusinessTrip = async (id: number, data: any): Promise<ApiResponse> => (await api.post(`/business-trips/${id}/resubmit`, data)).data;
export const resubmitEntertainment = async (id: number, data: any): Promise<ApiResponse> => (await api.post(`/entertainment-expenses/${id}/resubmit`, data)).data;
export const resubmitProject = async (id: number, data: any): Promise<ApiResponse> => (await api.post(`/projects/${id}/resubmit`, data)).data;

// 已删除（软删除）申请统一查询，供审批中心「已删除」统计卡片使用
export const getDeletedApplications = async (): Promise<ApiResponse<any[]>> => (await api.get('/deleted-applications')).data;

// 项目
export const withdrawProject = async (id: number): Promise<ApiResponse> => (await api.post(`/projects/${id}/withdraw`)).data;
export const returnProject = async (id: number, reason: string): Promise<ApiResponse> => (await api.post(`/projects/${id}/return`, { reason })).data;
export const softDeleteProject = async (id: number): Promise<ApiResponse> => (await api.post(`/projects/${id}/soft-delete`)).data;

// 出差申请管理
export const getBusinessTrips = async (params?: any): Promise<ApiResponse<any[]>> => {
  const response = await api.get('/business-trips', { params });
  return response.data;
};

export const updateBusinessTrip = async (id: number, data: any): Promise<ApiResponse> => {
  const userStr = localStorage.getItem('user');
  const approverId = userStr ? JSON.parse(userStr).id : null;
  const response = await api.post(`/business-trips/${id}/approve`, {
    action: data.result === '批准' ? 'agree' : 'reject',
    comment: data.comment,
    approverId,
    operator: data.operator || null,
    forwardTo: data.forwardTo || null
  });
  return response.data;
};

// 资产管理
export interface Asset {
  id: number
  assetCode: string
  name: string
  assetType: 'fixed' | 'intangible' | 'consumable'
  categoryId: number | null
  quantity: number
  unit: string
  acquireDate: string
  source: string
  originalValue: number
  residualValue: number
  depMethod: string
  responsibleUser: string
  department: string
  location: string
  carrier: string
  accountKey: string
  status: string
  expireDate: string
  renewNoticeDate: string
  remark: string
  spec: string
  sn: string
  unitPrice: number | null
  supplier: string
  invoiceNo: string
  warrantyDate: string
  usefulLifeYears: number | null
  availableQuantity: number | null
  categoryName?: string
  parentType?: string
  createdAt?: string
  updatedAt?: string
}

export interface AssetLog {
  id: number
  assetId: number
  action: string
  fromStatus: string
  toStatus: string
  operator: string
  detail: string
  qty: number | null
  recipient: string
  recipientDept: string
  opDate: string | null
  planDate: string | null
  purpose: string | null
  disposal: string | null
  vendor: string | null
  assetCode: string | null
  assetName: string | null
  createdAt: string
}

export const getAssets = async (params: Record<string, any> = {}): Promise<ApiResponse<Asset[]>> => {
  const response = await api.get('/assets', { params });
  return response.data;
};

export const getAsset = async (id: number): Promise<ApiResponse<{ asset: Asset; logs: AssetLog[] }>> => {
  const response = await api.get(`/assets/${id}`);
  return response.data;
};

// 资产变动记录（领用/归还/维修/报废/恢复/入库）
export const getAssetLogs = async (action?: string): Promise<ApiResponse<AssetLog[]>> => {
  const response = await api.get('/asset-logs', { params: action ? { action } : {} });
  return response.data;
};

export const addAsset = async (asset: Partial<Asset>): Promise<ApiResponse> => {
  const response = await api.post('/assets', asset);
  return response.data;
};

export const updateAsset = async (asset: Asset): Promise<ApiResponse> => {
  const response = await api.put(`/assets/${asset.id}`, asset);
  return response.data;
};

export const deleteAsset = async (id: number): Promise<ApiResponse> => {
  const response = await api.delete(`/assets/${id}`);
  return response.data;
};

// 资产下拉选项（责任人 / 部门）
export const getAssetOptions = async (): Promise<ApiResponse<{ departments: string[]; employees: string[] }>> => {
  const response = await api.get('/assets/options');
  return response.data;
};

// 生命周期操作
export interface AssetOpPayload {
  responsibleUser?: string
  department?: string
  qty?: number
  opDate?: string | null
  planDate?: string | null
  purpose?: string | null
  disposal?: string | null
  vendor?: string | null
  location?: string | null
}
export const assetIssue = async (id: number, payload: AssetOpPayload): Promise<ApiResponse> => {
  const response = await api.post(`/assets/${id}/issue`, payload);
  return response.data;
};
export const assetReturn = async (id: number, payload: AssetOpPayload = {}): Promise<ApiResponse> => {
  const response = await api.post(`/assets/${id}/return`, payload);
  return response.data;
};
export const assetRepair = async (id: number, payload: AssetOpPayload = {}): Promise<ApiResponse> => {
  const response = await api.post(`/assets/${id}/repair`, payload);
  return response.data;
};
export const assetRestore = async (id: number, payload: AssetOpPayload = {}): Promise<ApiResponse> => {
  const response = await api.post(`/assets/${id}/restore`, payload);
  return response.data;
};
export const assetScrap = async (id: number, payload: AssetOpPayload = {}): Promise<ApiResponse> => {
  const response = await api.post(`/assets/${id}/scrap`, payload);
  return response.data;
};

// 资产调拨（独立动作：变更责任人/部门/位置，状态保持）
export const transferAsset = async (id: number, payload: { department?: string; responsibleUser?: string; location?: string; remark?: string }): Promise<ApiResponse> => {
  const response = await api.post(`/assets/${id}/transfer`, payload);
  return response.data;
};

// 资产 Excel 批量导入（multipart/form-data，字段名 file）
export const importAsset = async (file: File): Promise<ApiResponse<{ imported: number; skipped: number; errors: string[] }>> => {
  const fd = new FormData();
  fd.append('file', file);
  const response = await api.post('/assets/import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  return response.data;
};

// 下载资产导入模板（blob）
export const downloadAssetTemplate = async (): Promise<Blob> => {
  const response = await api.get('/assets/import/template', { responseType: 'blob' });
  return response.data;
};

export const getAssetCategories = async (): Promise<ApiResponse<any[]>> => {
  const response = await api.get('/asset-categories');
  return response.data;
};

export const addAssetCategory = async (cat: any): Promise<ApiResponse> => {
  const response = await api.post('/asset-categories', cat);
  return response.data;
};

// 资产概览统计
export interface AssetSummary {
  total: number
  byType: Record<string, number>
  byStatus: Record<string, number>
  depreciationTotal: number
  monthlyDepreciation: number
  expiringIntangibles: Array<{ assetCode: string; name: string; expireDate: string; daysLeft: number }>
  overdueReturns: Array<{ assetId: number; assetCode: string; name: string; recipient: string; recipientDept: string; planDate: string; daysOverdue: number }>
  idleWarnings: Array<{ assetCode: string; name: string; department: string; responsibleUser: string; status: string; inStockDate: string; idleDays: number }>
  deptStats: Array<{ department: string; total: number; inUse: number; idle: number; repair: number; scrap: number; originalSum: number; residualSum: number }>
  byCategory: Array<{ categoryName: string; count: number }>
  monthly: Array<{ month: string; count: number }>
}
export const getAssetSummary = async (): Promise<ApiResponse<AssetSummary>> => {
  const response = await api.get('/assets/summary');
  return response.data;
};

// 资产盘点
export interface AssetInventory {
  id: number
  inventoryNo: string
  title: string
  status: string
  operator: string
  createdAt: string
  updatedAt: string
  itemCount: number
  diffCount: number
}
export interface AssetInventoryItem {
  id: number
  inventoryId: number
  assetId: number | null
  bookQuantity: number
  actualQuantity: number | null
  diff: number
  note: string
  checked: number
  assetCode: string
  name: string
  assetType: string
  catName: string | null
}
export const getInventories = async (): Promise<ApiResponse<AssetInventory[]>> => {
  const response = await api.get('/asset-inventories');
  return response.data;
};
export const createInventory = async (title?: string): Promise<ApiResponse> => {
  const response = await api.post('/asset-inventories', { title });
  return response.data;
};
export const getInventory = async (id: number): Promise<ApiResponse<{ inventory: AssetInventory; items: AssetInventoryItem[] }>> => {
  const response = await api.get(`/asset-inventories/${id}`);
  return response.data;
};
export const updateInventoryItems = async (id: number, items: Array<{ id: number; bookQuantity: number; actualQuantity: number | null; note: string }>): Promise<ApiResponse> => {
  const response = await api.put(`/asset-inventories/${id}/items`, { items });
  return response.data;
};
export const completeInventory = async (id: number): Promise<ApiResponse> => {
  const response = await api.put(`/asset-inventories/${id}/complete`, {});
  return response.data;
};
export const voidInventory = async (id: number): Promise<ApiResponse> => {
  const response = await api.put(`/asset-inventories/${id}/void`, {});
  return response.data;
};
export const getInventoryDiscrepancies = async (id: number): Promise<ApiResponse<AssetInventoryDiscrepancy[]>> => {
  const response = await api.get(`/asset-inventories/${id}/discrepancies`);
  return response.data;
};
export const handleDiscrepancy = async (invId: number, did: number, data: { handleAction: string; handleNote: string }): Promise<ApiResponse> => {
  const response = await api.post(`/asset-inventories/${invId}/discrepancies/${did}/handle`, data);
  return response.data;
};
export const getInventoryCompare = async (ids: number[]): Promise<ApiResponse<{ inventories: AssetInventory[]; rows: AssetInventoryCompareRow[] }>> => {
  const response = await api.get(`/asset-inventories/compare?ids=${ids.join(',')}`);
  return response.data;
};

// 周期盘点计划
export interface AssetInventoryPlan {
  id: number
  name: string
  frequency: string
  dayOfMonth: number
  status: string
  lastRunAt: string | null
  nextRunAt: string | null
  operator: string | null
  createdAt: string
  updatedAt: string
}
export interface AssetInventoryDiscrepancy {
  id: number
  inventoryId: number
  itemId: number
  assetId: number | null
  assetCode: string | null
  name: string | null
  diffType: string
  bookQuantity: number
  actualQuantity: number | null
  diff: number
  status: string
  handleAction: string | null
  handleNote: string | null
  handledBy: string | null
  handledAt: string | null
}
export interface AssetInventoryCompareRow {
  assetId: number
  assetCode: string | null
  name: string | null
  catName: string | null
  byInv: Record<number, { bookQuantity: number; actualQuantity: number | null; diff: number }>
}
export const getInventoryPlans = async (): Promise<ApiResponse<AssetInventoryPlan[]>> => {
  const response = await api.get('/asset-inventory-plans');
  return response.data;
};
export const createInventoryPlan = async (data: { name: string; frequency?: string; dayOfMonth?: number; status?: string }): Promise<ApiResponse> => {
  const response = await api.post('/asset-inventory-plans', data);
  return response.data;
};
export const updateInventoryPlan = async (id: number, data: Partial<{ name: string; frequency: string; dayOfMonth: number; status: string }>): Promise<ApiResponse> => {
  const response = await api.put(`/asset-inventory-plans/${id}`, data);
  return response.data;
};
export const deleteInventoryPlan = async (id: number): Promise<ApiResponse> => {
  const response = await api.delete(`/asset-inventory-plans/${id}`);
  return response.data;
};
export const runInventoryPlan = async (id: number): Promise<ApiResponse> => {
  const response = await api.post(`/asset-inventory-plans/${id}/run`, {});
  return response.data;
};

// 客户管理
export const getCustomers = async (): Promise<ApiResponse<Customer[]>> => {
  const response = await api.get('/customers');
  return response.data;
};

export const addCustomer = async (customer: Customer): Promise<ApiResponse> => {
  const response = await api.post('/customers', customer);
  return response.data;
};

export const updateCustomer = async (customer: Customer): Promise<ApiResponse> => {
  const response = await api.put(`/customers/${customer.id}`, customer);
  return response.data;
};

export const deleteCustomer = async (id: number): Promise<ApiResponse> => {
  const response = await api.delete(`/customers/${id}`);
  return response.data;
};

// 客户跟进记录
export const getCustomerActivities = async (customerId: number): Promise<ApiResponse<CustomerActivity[]>> => {
  const response = await api.get(`/customer-activities/${customerId}`);
  return response.data;
};

export const addCustomerActivity = async (activity: CustomerActivity): Promise<ApiResponse> => {
  const response = await api.post('/customer-activities', activity);
  return response.data;
};

// 成交项目管理
export const getClosingProjects = async (): Promise<ApiResponse<ClosingProject[]>> => {
  const response = await api.get('/closing-projects');
  return response.data;
};

// 请假申请管理
export const getLeaveApplications = async (): Promise<ApiResponse<LeaveApplication[]>> => {
  const response = await api.get('/leave-applications');
  return response.data;
};

export const addLeaveApplication = async (application: LeaveApplication): Promise<ApiResponse> => {
  const response = await api.post('/leave-applications', application);
  return response.data;
};

export const updateLeaveApplication = async (id: number, data: Partial<LeaveApplication>): Promise<ApiResponse> => {
  const response = await api.put(`/leave-applications/${id}`, data);
  return response.data;
};

export const getPendingLeaveApplications = async (approver: string): Promise<ApiResponse<LeaveApplication[]>> => {
  const response = await api.get(`/leave-applications/pending/${approver}`);
  return response.data;
};

// 报销申请
export const getReimbursements = async (): Promise<ApiResponse<Reimbursement[]>> => {
  const response = await api.get('/reimbursements');
  return response.data;
};

export const addReimbursement = async (data: Reimbursement): Promise<ApiResponse> => {
  const response = await api.post('/reimbursements', data);
  return response.data;
};

export const updateReimbursement = async (id: number, data: Partial<Reimbursement>): Promise<ApiResponse> => {
  const response = await api.put(`/reimbursements/${id}`, data);
  return response.data;
};

export const getPendingReimbursements = async (approver: string): Promise<ApiResponse<Reimbursement[]>> => {
  const response = await api.get(`/reimbursements/pending/${approver}`);
  return response.data;
};

// 会议申请
export const getMeetings = async (): Promise<ApiResponse<Meeting[]>> => {
  const response = await api.get('/meetings');
  return response.data;
};

export const addMeeting = async (data: Meeting): Promise<ApiResponse> => {
  const response = await api.post('/meetings', data);
  return response.data;
};

export const updateMeeting = async (id: number, data: Partial<Meeting>): Promise<ApiResponse> => {
  const response = await api.put(`/meetings/${id}`, data);
  return response.data;
};

export const getPendingMeetings = async (approver: string): Promise<ApiResponse<Meeting[]>> => {
  const response = await api.get(`/meetings/pending/${approver}`);
  return response.data;
};

// 系统监控
export const getMonitorMetrics = async (hours: number = 24): Promise<ApiResponse<any[]>> => {
  const response = await api.get('/monitor/metrics', { params: { hours } });
  return response.data;
};

export const getMonitorLatest = async (): Promise<ApiResponse<any>> => {
  const response = await api.get('/monitor/latest');
  return response.data;
};

export const getMonitorHealth = async (): Promise<ApiResponse<any>> => {
  const response = await api.get('/monitor/health');
  return response.data;
};

export const getUptimeKumaStatus = async (): Promise<ApiResponse<any>> => {
  const response = await api.get('/monitor/uptime-kuma-status');
  return response.data;
};

// 角色管理
export const getRoles = async (): Promise<ApiResponse<Role[]>> => {
  const response = await api.get('/roles');
  return response.data;
};

export const getRoleById = async (id: number): Promise<ApiResponse<Role>> => {
  const response = await api.get(`/roles/${id}`);
  return response.data;
};

export const addRole = async (role: Role): Promise<ApiResponse> => {
  const response = await api.post('/roles', role);
  return response.data;
};

export const updateRole = async (id: number, role: Partial<Role>): Promise<ApiResponse> => {
  const response = await api.put(`/roles/${id}`, role);
  return response.data;
};

export const deleteRole = async (id: number): Promise<ApiResponse> => {
  const response = await api.delete(`/roles/${id}`);
  return response.data;
};

// 部门管理
export const getDepartments = async (): Promise<ApiResponse<Department[]>> => {
  const response = await api.get('/departments');
  return response.data;
};

// 菜单管理
export const getMenus = async (): Promise<ApiResponse<Menu[]>> => {
  const response = await api.get('/menus');
  return response.data;
};

export const getMenuById = async (id: number): Promise<ApiResponse<Menu>> => {
  const response = await api.get(`/menus/${id}`);
  return response.data;
};

export const addMenu = async (menu: Menu): Promise<ApiResponse> => {
  const response = await api.post('/menus', menu);
  return response.data;
};

export const updateMenu = async (id: number, menu: Partial<Menu>): Promise<ApiResponse> => {
  const response = await api.put(`/menus/${id}`, menu);
  return response.data;
};

export const deleteMenu = async (id: number): Promise<ApiResponse> => {
  const response = await api.delete(`/menus/${id}`);
  return response.data;
};

// 角色权限管理
export const getRolePermissions = async (roleId: number): Promise<ApiResponse<number[]>> => {
  const response = await api.get(`/roles/${roleId}/permissions`);
  return response.data;
};

export const assignRolePermissions = async (roleId: number, menuIds: number[]): Promise<ApiResponse> => {
  const response = await api.post(`/roles/${roleId}/permissions`, { menuIds });
  return response.data;
};

// 下发记录管理
export const getDistributedRecords = async (targetUser: string): Promise<ApiResponse<DistributedRecord[]>> => {
  const response = await api.get(`/distributed-records/user/${targetUser}`);
  return response.data;
};

export const getAllDistributedRecords = async (): Promise<ApiResponse<DistributedRecord[]>> => {
  const response = await api.get('/distributed-records');
  return response.data;
};

export const addDistributedRecord = async (data: DistributedRecord): Promise<ApiResponse> => {
  const response = await api.post('/distributed-records', data);
  return response.data;
};

export const updateDistributedRecord = async (id: number, data: Partial<DistributedRecord>): Promise<ApiResponse> => {
  const response = await api.put(`/distributed-records/${id}`, data);
  return response.data;
};

// 接收人处理自己收到的下发记录
export const processDistributedRecord = async (id: number, data: { processComment?: string }): Promise<ApiResponse> => {
  const response = await api.post(`/distributed-records/${id}/process`, data);
  return response.data;
};

// 标记下发记录已读/未读（接收人标记自己，下发人可代为标记其下发的）
export const markDistributedRead = async (id: number, read: number): Promise<ApiResponse> => {
  const response = await api.put(`/distributed-records/${id}/read`, { read });
  return response.data;
};

// 获取"我下发的"记录（下发人视角，含各接收人已读状态）
export const getDistributedByMe = async (distributedBy: string): Promise<ApiResponse<DistributedRecord[]>> => {
  const response = await api.get(`/distributed-records/by-distributor/${distributedBy}`);
  return response.data;
};

// ===== 申请知会（与下发体系分离：知会=仅告知+需确认知悉，不产生二次审批）=====
export interface ApplicationNotice {
  id?: number;
  applicationId: number;
  applicationType: string;
  applicant: string;
  notifiedBy: string;
  targetUser: string;
  noticeText?: string;
  detail?: string;
  status?: string;
  processComment?: string;
  createdAt?: string;
  processedAt?: string;
}

export const addApplicationNotice = async (data: {
  applicationId: number;
  applicationType: string;
  applicant: string;
  notifiedBy: string;
  targets: string[];
  noticeText?: string;
  detail?: string;
}): Promise<ApiResponse<{ ids: number[] }>> => {
  const response = await api.post('/application-notices', data);
  return response.data;
};

export const getMyApplicationNotices = async (): Promise<ApiResponse<ApplicationNotice[]>> => {
  const response = await api.get('/application-notices/mine');
  return response.data;
};

export const getApplicationNoticesByNotifier = async (notifiedBy: string): Promise<ApiResponse<ApplicationNotice[]>> => {
  const response = await api.get(`/application-notices/by-notifier/${notifiedBy}`);
  return response.data;
};

export const getAllApplicationNotices = async (): Promise<ApiResponse<ApplicationNotice[]>> => {
  const response = await api.get('/application-notices/all');
  return response.data;
};

export const processApplicationNotice = async (id: number, processComment?: string): Promise<ApiResponse> => {
  const response = await api.post(`/application-notices/${id}/process`, { processComment: processComment || '' });
  return response.data;
};

// 招待申请管理
export const getEntertainmentExpenses = async (): Promise<ApiResponse<any[]>> => {
  const response = await api.get('/entertainment-expenses');
  return response.data;
};

export const addEntertainmentExpense = async (data: any): Promise<ApiResponse> => {
  const response = await api.post('/entertainment-expenses', data);
  return response.data;
};

export const updateEntertainmentExpense = async (id: number, data: any): Promise<ApiResponse> => {
  const response = await api.put(`/entertainment-expenses/${id}`, data);
  return response.data;
};

// ==================== 多级 OA 审批工作流 ====================

export const getOaFlows = async (): Promise<ApiResponse<import('./types').OaFlow[]>> => {
  const response = await api.get('/oa/flows');
  return response.data;
};

export const getOaTodoList = async (userId: number): Promise<ApiResponse<import('./types').OaApprovalInstance[]>> => {
  const response = await api.get(`/oa/todo/${userId}`);
  return response.data;
};

export const getOaDoneList = async (userId: number): Promise<ApiResponse<any[]>> => {
  const response = await api.get(`/oa/done/${userId}`);
  return response.data;
};

export const getOaMyApplications = async (userId: number): Promise<ApiResponse<import('./types').OaApprovalInstance[]>> => {
  const response = await api.get(`/oa/my-applications/${userId}`);
  return response.data;
};

export const getOaDetail = async (instanceId: number): Promise<ApiResponse<{ instance: import('./types').OaApprovalInstance; history: import('./types').OaApprovalHistory[] }>> => {
  const response = await api.get(`/oa/detail/${instanceId}`);
  return response.data;
};

export const submitOaApplication = async (data: {
  flowCode: string
  applicantId: number
  applicantName: string
  applicantDept: string
  applicantPosition: string
  businessType: string
  businessData: any
}): Promise<ApiResponse<{ instanceId: number; approvalPath: any[]; currentApprover: any }>> => {
  const response = await api.post('/oa/submit', data);
  return response.data;
};

export const processOaApproval = async (data: {
  instanceId: number
  approverId: number
  approverName: string
  approverPosition: string
  action: string
  comment: string
}): Promise<ApiResponse> => {
  const response = await api.post('/oa/process', data);
  return response.data;
};

export const withdrawOaApplication = async (instanceId: number, applicantId: number): Promise<ApiResponse> => {
  const response = await api.post('/oa/withdraw', { instanceId, applicantId });
  return response.data;
};

export const getOaApproverConfigs = async (): Promise<ApiResponse<import('./types').Employee[]>> => {
  const response = await api.get('/oa/approver-configs');
  return response.data;
};

// 首页审批数据聚合（跨 7 张业务表，按姓名统计）
export interface HomeApprovalSummary {
  myTotal: number
  myPending: number
  myApproved: number
  myRejected: number
  myReturned: number
  myWithdrawn: number
  todoTotal: number
  doneTotal: number
}
export const getHomeApprovalSummary = async (): Promise<ApiResponse<HomeApprovalSummary>> => {
  const response = await api.get('/home/approval-summary');
  return response.data;
};

// 附件上传（OA申请附件）
export const uploadAttachmentFiles = async (files: File[], uploaderId?: number, biz?: string): Promise<{ success: boolean; data: { name: string; url: string; size: number }[]; message?: string }> => {
  const formData = new FormData();
  files.forEach(f => formData.append('file', f));
  // OA 业务附件（报销/请假/招待/出差/协同等）统一标记，避免被资料中心的分类权限拦截
  formData.append('attachment', '1');
  if (uploaderId) {
    formData.append('uploaderId', String(uploaderId));
  }
  try {
    // biz 决定 uploads 下的业务分类目录（reimbursement/leave/...），后端落盘时读取
    const url = biz ? `/upload?biz=${encodeURIComponent(biz)}` : '/upload';
    const response = await api.post(url, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  } catch (error: any) {
    // 回传后端中文原因，避免各页面只显示 axios 的英文错误串
    return { success: false, data: [], message: error?.response?.data?.message || error?.message || '附件上传失败' };
  }
};

// 解析attachments字段（JSON字符串或空）为附件数组
export const parseAttachments = (raw: any): { name: string; url: string; size: number }[] => {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
};

export default api;
