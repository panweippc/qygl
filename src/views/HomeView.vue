<template>
  <div class="home-container">
    <DashboardHeader />

    <div class="main-container">
      <DashboardSidebar />

      <main class="content">
        <div class="dashboard">
          <!-- 个人化欢迎横幅：独立一行、纯问候不放数字（计数仍由下方统计卡片展示），不塞进顶部导航条 -->
          <div class="warm-hero">
            <div class="warm-hero-main">
              <span class="warm-hero-ico" v-html="WELCOME_SVG"></span>
              <div>
                <h2>{{ homeGreetText }}</h2>
                <p>{{ homeCareText }}</p>
              </div>
            </div>
            <span class="warm-hero-weather">{{ homeWeatherEmoji }}</span>
          </div>

          <!-- 待办清零庆祝：仅当所有待办统计为 0 时展示，不显示数字 -->
          <div v-if="allTodosZero" class="warm-zero">
            🎉 今日事今日毕！所有待办已清零，给自己点个赞吧～
          </div>

          <!-- 待办概览：按角色分流（员工无「待我审批/已审批」），等宽卡片网格 -->
          <section class="section-block">
            <div class="section-title">
              {{ isApprover ? '审批概览' : '我的申请' }}
              <span class="todo-view-sub">{{ tierLabel }}视角</span>
            </div>
            <div class="todo-grid">
              <div
                v-for="t in todoStats"
                :key="t.label"
                class="todo-card"
                :class="{ 'todo-strong': (t.label === '待我审批' || t.label === '待处理的') && t.value > 0 }"
                @click="goOa(t.label)"
              >
                <span class="todo-value">{{ t.value }}</span>
                <span class="todo-label">{{ t.label }}</span>
              </div>
            </div>
          </section>

          <!-- 常用操作：按角色固定映射，4 列等宽网格 -->
          <section class="section-block">
            <div class="section-title">常用操作</div>
            <div class="quick-grid">
              <router-link
                v-for="a in quickActions"
                :key="a.path"
                :to="a.path"
                class="quick-tile"
              >
                <span class="quick-icon" v-html="a.icon"></span>
                <span class="quick-label">{{ a.label }}</span>
              </router-link>
            </div>
          </section>

          <!-- 通讯录：左侧部门筛选 + 右侧人员卡片（每行 5 人，横向） -->
          <section class="section-block" ref="directorySectionRef">
            <div class="section-title">通讯录<span class="section-count">（{{ contactsStats.total }} 人）</span></div>
            <div class="contacts-layout">
              <aside v-show="showDeptFilter" class="dept-filter">
                <div class="dept-filter-title">
                  <span>部门筛选</span>
                  <button type="button" class="dept-close" @click="showDeptFilter = false">×</button>
                </div>
                <button
                  v-for="d in deptOptions"
                  :key="d.name"
                  type="button"
                  class="dept-item"
                  :class="{ active: selectedDept === d.name }"
                  @click="selectedDept = d.name"
                >
                  <span>{{ d.name || '全部' }}</span>
                  <span class="dept-count">{{ d.count }}</span>
                </button>
              </aside>
              <div class="contacts-main">
                <div class="contacts-toolbar">
                  <input
                    v-model="deptSearch"
                    class="dept-search"
                    placeholder="搜索姓名 / 职位…"
                  />
                  <span class="contacts-result">显示：{{ selectedDept || '全部' }}{{ deptSearch ? ' + 搜索' : '' }} · {{ filteredContacts.length }} 人</span>
                  <button
                    v-if="!showDeptFilter"
                    type="button"
                    class="dept-toggle"
                    @click="showDeptFilter = true"
                  >
                    部门筛选
                  </button>
                </div>
                <div class="contacts-grid">
                  <div
                    v-for="c in filteredContacts"
                    :key="c.name + '|' + c.department"
                    class="contact-tile"
                    @click="openContact(c)"
                  >
                    <span class="contact-tile-name">{{ c.name }}</span>
                    <span class="contact-tile-dept">{{ c.department }} · {{ c.position }}</span>
                    <span class="contact-tile-meta">
                      <span class="ct-line"><span class="ct-label">邮箱</span><span class="ct-value">{{ c.email || '—' }}</span></span>
                      <span class="ct-line"><span class="ct-label">电话</span><span class="ct-value">{{ c.phone || '—' }}</span></span>
                      <span v-if="c.projects && c.projects.length" class="ct-line ct-projects"><span class="ct-label">项目</span><span class="ct-value">{{ c.projects.map(p => p.name).join('、') }}</span></span>
                    </span>
                  </div>
                  <div v-if="filteredContacts.length === 0" class="contact-empty">暂无符合条件的人员</div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>

    <!-- 通讯录个人详情弹窗 -->
    <el-dialog v-model="contactDialogVisible" :title="selectedContact ? (selectedContact.name + ' · 详细信息') : '通讯录详情'" width="640px" align-center destroy-on-close @closed="clearDirectoryQuery">
      <div v-if="selectedContact" class="contact-detail">
        <div class="cd-section">
          <div class="cd-row"><span class="cd-label">姓名</span><span class="cd-value">{{ selectedContact.name }}</span></div>
          <div class="cd-row"><span class="cd-label">部门</span><span class="cd-value">{{ selectedContact.department || '—' }}</span></div>
          <div class="cd-row"><span class="cd-label">职位</span><span class="cd-value">{{ selectedContact.position || '—' }}</span></div>
          <div class="cd-row"><span class="cd-label">邮箱</span><span class="cd-value">{{ selectedContact.email || '—' }}</span></div>
          <div class="cd-row"><span class="cd-label">电话</span><span class="cd-value">{{ selectedContact.phone || '—' }}</span></div>
        </div>
        <div class="cd-subtitle">负责项目（{{ selectedContact.projects?.length || 0 }}）</div>
        <div v-if="selectedContact.projects && selectedContact.projects.length" class="cd-projects">
          <div v-for="p in selectedContact.projects" :key="p.id" class="cd-project">
            <div class="cd-project-head">
              <span class="cd-project-name">{{ p.name }}</span>
              <el-tag size="small" :type="progressTagType(p.progress)">{{ progressStageText(p.progress) }}</el-tag>
            </div>
            <div class="cd-project-meta">
              <span>分类：{{ p.category || '未分类' }}</span>
              <span>负责人：{{ p.manager || '—' }}</span>
              <span>状态：{{ p.status }}</span>
              <span>进度：{{ p.progress }}%</span>
              <span v-if="p.startDate || p.endDate">周期：{{ p.startDate || '—' }} ~ {{ p.endDate || '—' }}</span>
              <span v-if="p.applicant">申请人：{{ p.applicant }}</span>
            </div>
            <div v-if="p.description" class="cd-project-desc">{{ p.description }}</div>
            <div v-if="p.link" class="cd-project-link">
              <a v-for="(u, i) in splitHomeLinks(p.link)" :key="i" :href="u" target="_blank" rel="noopener">项目链接{{ splitHomeLinks(p.link).length > 1 ? ` ${i + 1}` : '' }}</a>
            </div>
          </div>
        </div>
        <div v-else class="contact-empty">暂无负责项目</div>
      </div>
    </el-dialog>

    <!-- 时段温柔提醒：到点弹一条轻量浮层，可关闭，不占固定版面（按当天时段去重，不打扰） -->
    <transition name="warm-fade">
      <div v-if="softReminder" class="warm-reminder" role="status">
        <span class="warm-reminder-ico">{{ softReminder.ico }}</span>
        <span class="warm-reminder-text">{{ softReminder.text }}</span>
        <button type="button" class="warm-reminder-close" @click="dismissSoftReminder">×</button>
      </div>
    </transition>

    <DashboardFooter />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { greetByHour, WELCOME_SVG, softQuote } from '../utils/warmUi'
import { useRouter, useRoute } from 'vue-router'
import DashboardHeader from '../components/DashboardHeader.vue'
import DashboardSidebar from '../components/DashboardSidebar.vue'
import DashboardFooter from '../components/DashboardFooter.vue'
import { useRoleGuard } from '../composables/useRoleGuard'
import {
  getEmployeeDirectory,
  getHomeApprovalSummary
} from '../services/api'

const router = useRouter()
const route = useRoute()
const guard = useRoleGuard()

// 项目链接多网址：project_link/link 单字段按换行分隔存多个网址（兼容历史单链接）
const splitHomeLinks = (link: any): string[] => {
  if (!link) return []
  return String(link).split(/\n+/).map((s: string) => s.trim()).filter(Boolean)
}
const roleTier = guard.roleTier
const isApprover = computed(() => roleTier.value !== 'employee')

const TIER_LABELS: Record<string, string> = {
  gm: '总经理 / 管理员',
  finance: '财务总监',
  biz: '业务中心经理',
  employee: '普通员工'
}
const tierLabel = computed(() => TIER_LABELS[roleTier.value] || '普通员工')

// ---------- 情绪价值：个人化欢迎横幅 / 待办清零 / 时段温柔提醒（纯前端，不碰统计） ----------
const currentUserName = computed(() => {
  try {
    const u = JSON.parse(localStorage.getItem('user') || 'null')
    return (u && (u.name || u.username)) || localStorage.getItem('username') || ''
  } catch { return localStorage.getItem('username') || '' }
})
const homeGreetText = computed(() => {
  const name = currentUserName.value
  return name ? `${greetByHour()}，${name}` : greetByHour()
})
// 关怀语结合时段（不暗示必须加班），放在横幅下方，与统计卡片无任何数字重叠
const homeCareText = computed(() => {
  const h = new Date().getHours()
  if (h >= 18) return '忙完手头的事，记得早点收工，晚霞和家人在等你～'
  if (h < 11) return '先把水杯倒满，从容开启今天～'
  if (h >= 11 && h < 13) return '到饭点啦，好好吃顿饭再继续，别凑合～'
  return softQuote()
})
const homeWeatherEmoji = computed(() => {
  const h = new Date().getHours()
  return h >= 18 ? '🌙' : h < 11 ? '☀️' : '🌤️'
})
const allTodosZero = computed(() => todoStats.value.every(t => !t.value))

// 时段温柔提醒：11:30 饭点 / 18:00 收工，到点轻弹一次，按当天+时段去重，可关闭
const softReminder = ref<{ ico: string; text: string } | null>(null)
const REMINDER_KEY = 'warm_home_reminder'
function checkSoftReminder() {
  try {
    const now = new Date()
    const h = now.getHours(), m = now.getMinutes()
    const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
    let shown: Record<string, string> = {}
    try { shown = JSON.parse(localStorage.getItem(REMINDER_KEY) || '{}') || {} } catch { /* ignore */ }
    let key = '', ico = '', text = ''
    if (h === 11 && m >= 30 && m <= 59) {
      key = day + '_noon'; ico = '🍚'
      text = '到饭点啦，先放下手头的事，好好吃顿饭再继续～'
    } else if (h >= 18 && h <= 20) {
      key = day + '_eve'; ico = '🌆'
      text = '辛苦了一天，忙完记得早点收工，适当休息～'
    }
    if (key && shown[key] !== '1') {
      shown[key] = '1'
      localStorage.setItem(REMINDER_KEY, JSON.stringify(shown))
      softReminder.value = { ico, text }
      setTimeout(() => { if (softReminder.value) softReminder.value = null }, 12000)
    }
  } catch { /* 提醒失败不影响首页 */ }
}
function dismissSoftReminder() { softReminder.value = null }

// ---------- 待办概览（对接真实业务审批数据） ----------
const summary = ref({
  myTotal: 0, myPending: 0, myApproved: 0, myRejected: 0,
  myReturned: 0, myWithdrawn: 0, todoTotal: 0, doneTotal: 0,
  pendingDistributedTotal: 0
})

const todoStats = computed(() => {
  if (roleTier.value === 'finance') {
    return [
      { label: '待我审批', value: summary.value.todoTotal },
      { label: '待处理的', value: summary.value.pendingDistributedTotal },
      { label: '已审批', value: summary.value.doneTotal }
    ]
  }
  if (isApprover.value) {
    return [
      { label: '我发起的', value: summary.value.myTotal },
      { label: '待我审批', value: summary.value.todoTotal },
      { label: '已审批', value: summary.value.doneTotal }
    ]
  }
  return [
    { label: '我发起的', value: summary.value.myTotal },
    { label: '审批中', value: summary.value.myPending },
    { label: '已通过', value: summary.value.myApproved }
  ]
})

// 待办卡片跳转审批中心：待我审批 → 我收到的；我发起的 → 我申请的；待处理的 → 下发单据；其余默认
const goOa = (label?: string) => {
  if (label === '待处理的') {
    router.push('/oa-office?tab=distributed')
    return
  }
  const subTab = label === '待我审批' ? 'received' : label === '我发起的' ? 'applied' : ''
  router.push(subTab ? `/oa-office?subTab=${subTab}` : '/oa-office')
}

// ---------- 常用操作：按角色固定映射 ----------
interface HomeOperation {
  label: string
  path: string
  icon: string
}

const opIcon = (d: string) => `<svg viewBox="0 0 24 24" fill="currentColor"><path d="${d}"/></svg>`

const ROLE_OPERATIONS: Record<string, HomeOperation[]> = {
  employee: [
    { label: '请假申请', path: '/oa/leave-apply', icon: opIcon('M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z') },
    { label: '报销申请', path: '/oa/reimbursement-apply', icon: opIcon('M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z') },
    { label: '会议申请', path: '/oa/meeting-apply', icon: opIcon('M17 12h-5v5h5v-5zM16 1v4H8V1H6v4H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z') },
    { label: '出差申请', path: '/oa/business-trip', icon: opIcon('M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z') },
    { label: '招待申请', path: '/oa/entertainment-apply', icon: opIcon('M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-5.5-2.5l7.51-3.22-7.52-3.22 7.52 3.22zM12 6c-3.31 0-6 2.69-6 6h2c0-2.21 1.79-4 4-4s4 1.79 4 4h2c0-3.31-2.69-6-6-6z') },
    { label: '协同申请', path: '/oa/project-apply', icon: opIcon('M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM11 17H7V10H11V17ZM17 17H13V7H17V17Z') },
    { label: '资料上传', path: '/resource-center?action=upload', icon: opIcon('M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2zm0 4h8v2h-8V8zm0 3h8v2h-8v-2zm0 3h5v2h-5v-2z') }
  ],
  biz: [
    { label: '销售漏斗', path: '/sales-funnel', icon: opIcon('M3 4h18l-7 8v6l-4 2v-8L3 4z') },
    { label: '新增资产', path: '/asset-management?action=add', icon: opIcon('M19 3h-1V2h-2v1H8V2H6v1H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v10zM13 11h-2v2H9v2h2v2h2v-2h2v-2h-2z') },
    { label: '资料上传', path: '/resource-center?action=upload', icon: opIcon('M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2zm0 4h8v2h-8V8zm0 3h8v2h-8v-2zm0 3h5v2h-5v-2z') }
  ],
  finance: [
    { label: '添加员工', path: '/employee-management?action=add', icon: opIcon('M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z') },
    { label: '新增资产', path: '/asset-management?action=add', icon: opIcon('M19 3h-1V2h-2v1H8V2H6v1H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v10zM13 11h-2v2H9v2h2v2h2v-2h2v-2h-2z') },
    { label: '资料上传', path: '/resource-center?action=upload', icon: opIcon('M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2zm0 4h8v2h-8V8zm0 3h8v2h-8v-2zm0 3h5v2h-5v-2z') }
  ],
  gm: [
    { label: '月报筛选', path: '/monthly-report', icon: opIcon('M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z') },
    { label: '全部申请', path: '/oa-office', icon: opIcon('M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z') },
    { label: '添加员工', path: '/employee-management?action=add', icon: opIcon('M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z') },
    { label: '添加公告', path: '/announcement-management?action=add', icon: opIcon('M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 9H6V9h12v2zm0-4H6V5h12v2z') },
    { label: '权限修改', path: '/system?tab=permissions', icon: opIcon('M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z') },
    { label: '销售漏斗', path: '/sales-funnel', icon: opIcon('M3 4h18l-7 8v6l-4 2v-8L3 4z') },
    { label: '新增资产', path: '/asset-management?action=add', icon: opIcon('M19 3h-1V2h-2v1H8V2H6v1H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v10zM13 11h-2v2H9v2h2v2h2v-2h2v-2h-2z') },
    { label: '资料上传', path: '/resource-center?action=upload', icon: opIcon('M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2zm0 4h8v2h-8V8zm0 3h8v2h-8v-2zm0 3h5v2h-5v-2z') }
  ]
}

// 除「普通员工」外所有角色均可发起公告（与后端 requireAnnounceAdmin 口径一致）
const ANNOUNCE_OP: HomeOperation = {
  label: '添加公告',
  path: '/announcement-management?action=add',
  icon: opIcon('M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 9H6V9h12v2zm0-4H6V5h12v2z')
}

const quickActions = computed<HomeOperation[]>(() => {
  const base = ROLE_OPERATIONS[roleTier.value] || ROLE_OPERATIONS.employee
  const role = (localStorage.getItem('role') || localStorage.getItem('roleName') || '').trim()
  if (role && role !== '普通员工' && !base.some(a => a.path.startsWith('/announcement-management'))) {
    return [...base, ANNOUNCE_OP]
  }
  return base
})

// ---------- 通讯录 ----------
const directorySectionRef = ref<HTMLElement | null>(null)
const contactsList = ref<any[]>([])
const contactsStats = computed(() => ({
  total: contactsList.value.length
}))

// 部门筛选 + 搜索（纯前端，无需后端改动；department 字段已随通讯录接口返回）
const showDeptFilter = ref(false) // 默认隐藏，点击工具栏按钮展开
const selectedDept = ref('')
const deptSearch = ref('')

// 部门列表（含「全部」与各部门人数），按人数降序、部门名升序
const deptOptions = computed(() => {
  const map = new Map<string, number>()
  for (const c of contactsList.value) {
    const d = c.department || '未分组'
    map.set(d, (map.get(d) || 0) + 1)
  }
  const items = Array.from(map.entries()).map(([name, count]) => ({ name, count }))
  items.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'))
  return [{ name: '', count: contactsList.value.length }, ...items]
})

// 按部门 + 关键字过滤后的人员
const filteredContacts = computed(() => {
  const q = deptSearch.value.trim().toLowerCase()
  return contactsList.value.filter(c => {
    const okDept = !selectedDept.value || (c.department || '未分组') === selectedDept.value
    const okQ = !q || (c.name + ' ' + (c.department || '') + ' ' + (c.position || '')).toLowerCase().includes(q)
    return okDept && okQ
  })
})

const loadSummary = async () => {
  try {
    const res = await getHomeApprovalSummary()
    if (res.success && res.data) {
      summary.value = { ...summary.value, ...res.data }
    }
  } catch (error) {
    console.error('加载首页审批聚合数据失败:', error)
  }
}

let reminderTimer: ReturnType<typeof setInterval> | null = null
onMounted(async () => {
  // 校正角色（登录流程可能漏写 role），再加载角色化数据
  await guard.refresh()
  loadContactsData()
  loadSummary()
  // 时段温柔提醒：进入即查一次，之后每分钟检查（不占版面、按当天时段去重）
  checkSoftReminder()
  reminderTimer = setInterval(checkSoftReminder, 60000)
})
// 离开首页清理定时器
onUnmounted(() => { if (reminderTimer) clearInterval(reminderTimer) })

const loadContactsData = async () => {
  try {
    const res = await getEmployeeDirectory()
    if (res.success && Array.isArray(res.data)) {
      contactsList.value = res.data
    }
  } catch { /* 忽略：不影响主面板 */ }
  applyDirectoryQuery()
}

// 通讯录个人详情弹窗
const selectedContact = ref<any>(null)
const contactDialogVisible = ref(false)
function openContact(c: any) {
  selectedContact.value = c
  contactDialogVisible.value = true
}

// 全局搜索「员工 / 通讯录」无管理权限时跳到这里：定位通讯录并打开对应人员详情
// 兼容 contactId（驼峰）与 contactid（全小写）两种写法：部署机上曾出现全小写参数，
// 后端/前端历史版本不一致时也能定位到人。
const readContactId = () => Number(route.query.contactId ?? route.query.contactid)
async function applyDirectoryQuery() {
  if (route.query.panel !== 'directory') return
  await nextTick()
  // 不再调用 scrollIntoView：它会连带滚动整个外层页面容器，导致顶部导航、
  // 左侧菜单被滚出视口、底部露出空白。详情弹窗本身居中显示，无需滚动定位。
  const contactId = readContactId()
  if (!contactId) return
  const target = contactsList.value.find(c => Number(c.id) === contactId)
  if (target) openContact(target)
}
watch([() => route.query.contactId, () => route.query.contactid], applyDirectoryQuery)

// 关闭详情弹窗后清掉定位参数，避免 URL 残留 ?panel=directory&contactid=xx
// 用 replace 不留历史记录，用户点浏览器返回不会再次弹出详情。
function clearDirectoryQuery() {
  if (route.query.panel !== 'directory') return
  const query = { ...route.query }
  delete query.panel
  delete query.contactId
  delete query.contactid
  router.replace({ path: route.path, query })
}

function progressStageText(p: number): string {
  if (!p || p <= 0) return '未开始'
  if (p <= 30) return '初期'
  if (p <= 70) return '中期'
  if (p < 100) return '收尾'
  return '已完成'
}
function progressTagType(p: number): 'info' | 'warning' | 'success' {
  if (!p || p <= 0) return 'info'
  if (p < 100) return 'warning'
  return 'success'
}
</script>

<style scoped>
.home-container {
  width: 100%;
  height: 100vh;
  display: flex;
  flex-direction: column;
  color: #333;
  position: relative;
  background: linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%);
  overflow: hidden;
  animation: pageFadeIn 0.8s ease-out;
}

@keyframes pageFadeIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.home-container::before {
  content: '';
  position: absolute;
  top: -50%;
  left: -50%;
  width: 200%;
  height: 200%;
  background: radial-gradient(circle, rgba(30, 90, 168, 0.1) 0%, transparent 70%);
  animation: float 20s ease-in-out infinite;
  z-index: 0;
}

@keyframes float {
  0% { transform: translate(0, 0) rotate(0deg); }
  50% { transform: translate(5%, 5%) rotate(180deg); }
  100% { transform: translate(0, 0) rotate(360deg); }
}

.main-container {
  flex: 1;
  display: flex;
  position: relative;
  z-index: 1;
  overflow: hidden;
  animation: mainContainerFadeIn 0.6s ease-out 0.2s both;
}

@keyframes mainContainerFadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

.content {
  flex: 1;
  padding: 2rem;
  overflow-y: auto;
  position: relative;
  animation: contentFadeIn 0.6s ease-out 0.4s both;
}

@keyframes contentFadeIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.dashboard {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

/* 区块通用 */
.section-block {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}
.section-title {
  font-size: 1.05rem;
  font-weight: 700;
  color: #1E5AA8;
  position: relative;
  padding-left: 0.7rem;
}
.section-title::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 1.05rem;
  background: #1E5AA8;
  border-radius: 2px;
}

/* 待办概览：等宽卡片网格（与常用操作风格统一） */
.todo-view-sub {
  margin-left: 0.5rem;
  font-size: 0.8rem;
  font-weight: 500;
  color: rgba(51, 51, 51, 0.55);
}
.todo-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.75rem;
}
.todo-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  padding: 0.9rem 0.5rem;
  background: #fff;
  border: 1px solid rgba(30, 90, 168, 0.15);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s;
}
.todo-card:hover {
  border-color: #1E5AA8;
  box-shadow: 0 4px 14px rgba(30, 90, 168, 0.15);
  transform: translateY(-2px);
}
.todo-value { font-size: 1.6rem; font-weight: 800; color: #1E5AA8; line-height: 1.1; }
.todo-label { font-size: 0.82rem; color: rgba(51, 51, 51, 0.7); }
.todo-strong .todo-value { color: #c0392b; }
.todo-strong:hover { border-color: #c0392b; }

/* 常用操作：4 列等宽网格 */
.quick-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.75rem;
}
.quick-tile {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.75rem 0.4rem;
  background: #fff;
  border: 1px solid rgba(30, 90, 168, 0.15);
  border-radius: 12px;
  text-decoration: none;
  color: #333;
  font-size: 0.85rem;
  font-weight: 600;
  transition: all 0.2s;
}
.quick-tile:hover {
  border-color: #1E5AA8;
  box-shadow: 0 4px 14px rgba(30, 90, 168, 0.15);
  transform: translateY(-2px);
}
.quick-tile .quick-icon {
  width: 22px;
  height: 22px;
  color: #1E5AA8;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.quick-tile .quick-icon :deep(svg) { width: 20px; height: 20px; }
.quick-tile .quick-label { white-space: nowrap; }

/* 通讯录：左侧部门筛选 + 右侧人员卡片（每行 5 人） */
.contacts-layout {
  display: flex;
  gap: 1.2rem;
  align-items: flex-start;
}
.dept-filter {
  flex: 0 0 168px;
  border-right: 0.5px solid rgba(30, 90, 168, 0.15);
  padding-right: 1rem;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dept-filter-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: rgba(51, 51, 51, 0.6);
  margin-bottom: 6px;
}
.dept-close {
  background: transparent;
  border: none;
  color: rgba(51, 51, 51, 0.4);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}
.dept-close:hover { color: #f44336; }
.dept-toggle {
  margin-left: auto;
  font-size: 13px;
  color: #1E5AA8;
  background: rgba(30, 90, 168, 0.08);
  border: 0.5px solid rgba(30, 90, 168, 0.25);
  border-radius: 8px;
  padding: 6px 12px;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.2s;
}
.dept-toggle:hover {
  background: rgba(30, 90, 168, 0.15);
  border-color: rgba(30, 90, 168, 0.4);
}
.dept-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  text-align: left;
  font-size: 13px;
  color: #333;
  background: transparent;
  border: 0.5px solid transparent;
  border-radius: 8px;
  padding: 7px 10px;
  cursor: pointer;
  font-family: inherit;
}
.dept-item:hover { background: #f5f7fa; }
.dept-item.active {
  background: rgba(30, 90, 168, 0.1);
  color: #1E5AA8;
  border-color: rgba(30, 90, 168, 0.3);
}
.dept-count { font-size: 12px; color: rgba(51, 51, 51, 0.5); }
.dept-item.active .dept-count { color: #1E5AA8; }

.contacts-main { flex: 1; min-width: 0; }
.contacts-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.dept-search {
  flex: 1;
  max-width: 280px;
  font-size: 13px;
  padding: 7px 10px;
  border: 0.5px solid rgba(30, 90, 168, 0.2);
  border-radius: 8px;
  background: #fff;
  color: #333;
  font-family: inherit;
}
.contacts-result {
  font-size: 13px;
  color: rgba(51, 51, 51, 0.6);
  white-space: nowrap;
}
.contacts-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.9rem;
}
.contact-tile {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 1rem 1.1rem;
  background: #fff;
  border: 1px solid rgba(30, 90, 168, 0.15);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s;
}
.contact-tile:hover {
  border-color: #1E5AA8;
  box-shadow: 0 4px 14px rgba(30, 90, 168, 0.15);
  transform: translateY(-2px);
}
.contact-tile-name { font-size: 1rem; font-weight: 700; color: #333; }
.contact-tile-dept { font-size: 0.8rem; color: rgba(51, 51, 51, 0.6); }
.contact-tile-meta { display: flex; flex-direction: column; gap: 0.12rem; margin-top: 0.2rem; font-size: 0.8rem; color: rgba(51, 51, 51, 0.8); }
.ct-line { display: flex; gap: 0.4rem; }
.ct-label { flex: 0 0 32px; color: #1E5AA8; font-weight: 600; }
.ct-value { word-break: break-all; }

.contact-empty {
  text-align: center;
  color: rgba(51, 51, 51, 0.5);
  font-size: 0.85rem;
  padding: 1rem 0;
  width: 100%;
}

/* 通讯录详情弹窗 */
.contact-detail { display: flex; flex-direction: column; gap: 1rem; }
.cd-section { display: flex; flex-direction: column; gap: 0.5rem; }
.cd-row { display: flex; gap: 0.75rem; font-size: 0.92rem; }
.cd-label { flex: 0 0 48px; color: #1E5AA8; font-weight: 600; }
.cd-value { color: #333; word-break: break-all; }
.cd-subtitle { font-size: 0.98rem; font-weight: 600; color: #333; border-top: 1px dashed rgba(30, 90, 168,0.3); padding-top: 0.75rem; }
.cd-projects { display: flex; flex-direction: column; gap: 0.75rem; }
.cd-project { background: rgba(30, 90, 168,0.06); border: 1px solid rgba(30, 90, 168,0.2); border-radius: 10px; padding: 0.6rem 0.8rem; }
.cd-project-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.4rem; }
.cd-project-name { font-weight: 600; color: #333; font-size: 0.95rem; }
.cd-project-meta { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; font-size: 0.82rem; color: rgba(51,51,51,0.75); }
.cd-project-desc { margin-top: 0.4rem; font-size: 0.82rem; color: rgba(51,51,51,0.7); line-height: 1.5; }
.cd-project-link { margin-top: 0.3rem; font-size: 0.82rem; display: flex; flex-direction: column; gap: 0.15rem; align-items: flex-start; }
.cd-project-link a { color: #2E6FB8; }

/* 区块标题计数后缀 */
.section-count { font-size: 0.82rem; font-weight: 500; color: rgba(51, 51, 51, 0.55); }

.content::-webkit-scrollbar { width: 8px; }
.content::-webkit-scrollbar-track { background: rgba(15, 23, 42, 0.6); border-radius: 4px; }
.content::-webkit-scrollbar-thumb { background: rgba(59, 130, 246, 0.5); border-radius: 4px; }
.content::-webkit-scrollbar-thumb:hover { background: rgba(59, 130, 246, 0.7); }

/* ===== 情绪价值：个人化欢迎横幅 / 待办清零 / 时段温柔提醒 ===== */
.warm-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1.15rem 1.5rem;
  border-radius: 14px;
  background: linear-gradient(120deg, #0e4b8a, #1668dc);
  color: #fff;
  box-shadow: 0 6px 20px rgba(22, 104, 220, .18);
  margin-bottom: 1rem;
}
.warm-hero-main { display: flex; align-items: center; gap: 0.85rem; }
.warm-hero-ico { display: inline-flex; width: 34px; height: 34px; flex: 0 0 auto; }
.warm-hero-ico svg { width: 34px; height: 34px; display: block; }
.warm-hero h2 { font-size: 1.25rem; font-weight: 700; margin: 0; letter-spacing: .5px; }
.warm-hero p { font-size: 0.85rem; opacity: .92; margin: 0.3rem 0 0; line-height: 1.5; }
.warm-hero-weather { font-size: 30px; opacity: .92; }

.warm-zero {
  display: flex;
  align-items: center;
  padding: 0.75rem 1.1rem;
  border-radius: 12px;
  background: linear-gradient(90deg, #eafaf0, #d6f5e3);
  color: #1b7a48;
  font-size: 0.88rem;
  font-weight: 600;
  margin-bottom: 1rem;
  border: 1px solid #cdeed9;
}

.warm-reminder {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 3000;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  max-width: 340px;
  padding: 0.75rem 0.9rem;
  background: #0b2f59;
  color: #fff;
  border: 1px solid rgba(255, 255, 255, .2);
  border-radius: 12px;
  box-shadow: 0 10px 32px rgba(6, 28, 58, .35);
  font-size: 0.85rem;
  line-height: 1.5;
}
.warm-reminder-ico { font-size: 20px; flex: 0 0 auto; }
.warm-reminder-text { flex: 1; }
.warm-reminder-close {
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, .75);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}
.warm-reminder-close:hover { color: #fff; }
.warm-fade-enter-active, .warm-fade-leave-active { transition: opacity .3s, transform .3s; }
.warm-fade-enter-from, .warm-fade-leave-to { opacity: 0; transform: translateY(12px); }
</style>
