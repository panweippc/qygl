import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import LoginView from '../views/LoginView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: LoginView
    },
    {
      path: '/',
      name: 'home',
      component: HomeView
    },
    {
      path: '/monthly-report',
      name: 'monthly-report',
      component: () => import('../views/MonthlyReportView.vue')
    },
    {
      path: '/employee-management',
      name: 'employee-management',
      component: () => import('../views/EmployeeManagementView.vue')
    },
    {
      path: '/file-storage',
      name: 'file-storage',
      redirect: '/resource-center'
    },
    {
      path: '/resource-center',
      name: 'resource-center',
      component: () => import('../views/ResourceCenterView.vue')
    },
    {
      path: '/project-category',
      name: 'project-category',
      redirect: '/resource-center'
    },
    {
      path: '/asset-management',
      name: 'asset-management',
      component: () => import('../views/AssetManagementView.vue')
    },
    {
      path: '/monthly-report-history',
      name: 'monthly-report-history',
      component: () => import('../views/MonthlyReportHistoryView.vue')
    },
    {
      path: '/closing-project',
      name: 'closing-project',
      component: () => import('../views/ClosingProjectView.vue')
    },
    {
      path: '/sales-funnel',
      name: 'sales-funnel',
      component: () => import('../views/SalesFourTablesView.vue')
    },
    {
      path: '/customer-management',
      name: 'customer-management',
      component: () => import('../views/CustomerManagementView.vue')
    },
    {
      path: '/announcement-management',
      name: 'announcement-management',
      component: () => import('../views/AnnouncementManagementView.vue')
    },
    {
      path: '/knowledge-base',
      name: 'knowledge-base',
      redirect: '/resource-center'
    },
    {
      path: '/oa-office',
      name: 'oa-office',
      component: () => import('../views/OAWorkflowView.vue')
    },
    {
      path: '/oa-workflow',
      name: 'oa-workflow',
      component: () => import('../views/OAWorkflowView.vue')
    },
    {
      path: '/leave-application',
      name: 'leave-application',
      component: () => import('../views/LeaveApplicationView.vue')
    },
    {
      path: '/reimbursement',
      name: 'reimbursement',
      component: () => import('../views/ReimbursementView.vue')
    },
    {
      path: '/meeting-management',
      name: 'meeting-management',
      component: () => import('../views/MeetingManagementView.vue')
    },
    {
      path: '/system',
      name: 'system-management',
      component: () => import('../views/SystemManagementView.vue')
    },
    {
      path: '/project-detail/:id',
      name: 'project-detail',
      component: () => import('../views/ProjectDetailView.vue')
    },
    {
      path: '/oa/project-apply',
      name: 'project-apply',
      component: () => import('../views/ProjectApplicationView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/oa/project-apply/list',
      name: 'project-list',
      component: () => import('../views/ProjectListView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/oa/business-trip',
      name: 'business-trip',
      component: () => import('../views/BusinessTripView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/oa/business-trip/list',
      name: 'business-trip-list',
      component: () => import('../views/BusinessTripListView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/message-center',
      name: 'message-center',
      component: () => import('../views/MessageCenterView.vue')
    },
    {
      path: '/operation-log',
      name: 'operation-log',
      component: () => import('../views/OperationLogView.vue')
    },
    {
      path: '/security-alerts',
      name: 'security-alerts',
      component: () => import('../views/SecurityAlertView.vue')
    },
    {
      path: '/monitor',
      name: 'monitor',
      component: () => import('../views/MonitorDashboardView.vue')
    },
    {
      path: '/oa/leave-apply',
      name: 'leave-apply',
      component: () => import('../views/LeaveApplicationPage.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/oa/reimbursement-apply',
      name: 'reimbursement-apply',
      component: () => import('../views/ReimbursementApplicationPage.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/oa/meeting-apply',
      name: 'meeting-apply',
      component: () => import('../views/MeetingApplicationPage.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/oa/entertainment-apply',
      name: 'entertainment-apply',
      component: () => import('../views/EntertainmentApplyPage.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/ProfileView.vue')
    },
    {
      path: '/change-password',
      name: 'change-password',
      component: () => import('../views/ChangePasswordView.vue')
    }
  ]
})

// 本地解析 JWT，检查是否过期
function isTokenExpired(token: string): boolean {
  try {
    const payload = token.split('.')[1]
    if (!payload) return true
    const decoded = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    if (!decoded.exp) return false
    return Date.now() >= decoded.exp * 1000
  } catch {
    return true // 无法解析视为无效
  }
}

// 口令有效期过期判定（存量账号未记录改密时间视为不过期，避免锁死）
function isPasswordExpired(): boolean {
  const changedAt = localStorage.getItem('passwordChangedAt') || ''
  if (!changedAt) return false
  const start = new Date(String(changedAt).replace(' ', 'T'))
  if (isNaN(start.getTime())) return false
  const maxAge = Number(localStorage.getItem('passwordMaxAgeDays') || 90)
  return Date.now() - start.getTime() >= maxAge * 24 * 60 * 60 * 1000
}

router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('token')
  const isPublic = to.path === '/login'
  // 未登录或 token 已过期 → 跳转登录页
  if (!isPublic && (!token || isTokenExpired(token))) {
    // 会话安全加固：令牌失效时一并清除权限/角色缓存，避免残留的越权标识被下一账号复用
    for (const key of ['token', 'user', 'role', 'roleName', 'username', 'userId', 'permissions', 'buttonPermissions', 'capabilities', 'position', 'mustChangePassword', 'passwordChangedAt', 'passwordMaxAgeDays', 'passwordWarnDays']) {
      localStorage.removeItem(key)
    }
    next('/login')
  } else if ((localStorage.getItem('mustChangePassword') === '1' || isPasswordExpired()) && to.path !== '/change-password' && !isPublic) {
    // 首次登录/口令到期强制改密：未改密前仅允许停留在改密页，防止绕过
    next('/change-password')
  } else {
    next()
  }
})

export default router
