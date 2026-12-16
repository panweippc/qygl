<template>
  <header class="header">
    <div class="logo">
      <span class="logo-text">宏友智慧办公平台</span>
      <div class="logo-glow"></div>
    </div>
    <nav class="nav">
      <router-link to="/" class="nav-item">
        <span class="nav-icon">🏠</span><span>首页</span>
        <div class="nav-item-indicator"></div>
      </router-link>
      <router-link to="/message-center" class="nav-item notification-btn">
        <span class="bell-icon">🔔</span><span class="nav-label">消息</span>
        <span v-if="unreadCount > 0" class="badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
        <div class="nav-item-indicator"></div>
      </router-link>

      <button type="button" class="nav-item search-btn" @click="openGlobalSearch">
        <span class="search-icon">⌕</span>
        <span>搜索</span>
        <span class="kbd-hint">Ctrl K</span>
        <div class="nav-item-indicator"></div>
      </button>

      <button type="button" class="nav-item search-btn" @click="openRecycleBin" title="回收站：恢复近 30 天删除的记录">
        <span class="search-icon">♻</span>
        <span>回收站</span>
        <div class="nav-item-indicator"></div>
      </button>

      <el-dropdown trigger="click" placement="bottom-end" @command="handleCommand">
        <div class="user-info">
          <el-avatar :size="32" :src="avatarUrl">
            <span class="avatar-placeholder">{{ avatarText }}</span>
          </el-avatar>
          <span class="username">{{ currentUser }}</span>
          <el-icon class="dropdown-icon"><arrow-down /></el-icon>
        </div>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="profile">
              <el-icon><user /></el-icon>个人中心
            </el-dropdown-item>
            <el-dropdown-item command="changePassword">
              <el-icon><lock /></el-icon>修改密码
            </el-dropdown-item>
            <el-dropdown-item divided command="logout">
              <el-icon><switch-button /></el-icon>退出登录
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </nav>
  </header>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowDown, User, Lock, SwitchButton } from '@element-plus/icons-vue'
import { disconnectSocket } from '../services/socket'
import { useNotificationStore } from '../stores/notifications'
import { useGlobalSearch } from '../composables/useGlobalSearch'
import { useRecycleBin } from '../composables/useRecycleBin'

const router = useRouter()
const { open: openGlobalSearch } = useGlobalSearch()
const { open: openRecycleBin } = useRecycleBin()
const currentUser = ref('用户')
const currentUsername = ref('')
const avatarUrl = ref('')
const unreadCount = ref(0)
let refreshInterval: ReturnType<typeof setInterval> | null = null

// ===== 浏览器后台提示：title 闪烁 + favicon 红点 + 系统通知 =====
const originalTitle = ref<string>(document.title)
let titleFlashTimer: ReturnType<typeof setInterval> | null = null
let lastNotifiedCount = -1

function startTitleFlash() {
  if (titleFlashTimer) return
  let flag = false
  titleFlashTimer = setInterval(() => {
    document.title = flag ? `【新消息 ${unreadCount.value} 条】${originalTitle.value}` : originalTitle.value
    flag = !flag
  }, 1000)
}

function stopTitleFlash() {
  if (titleFlashTimer) {
    clearInterval(titleFlashTimer)
    titleFlashTimer = null
  }
  document.title = originalTitle.value
}

function drawRedDotFavicon() {
  const link = document.querySelector("link[rel*='icon']") as HTMLLinkElement | null
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#f56c6c'
  ctx.beginPath()
  ctx.arc(32, 32, 28, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 24px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const text = unreadCount.value > 99 ? '99+' : String(unreadCount.value)
  ctx.fillText(text, 32, 32)
  const url = canvas.toDataURL('image/png')
  if (!link) {
    const newLink = document.createElement('link')
    newLink.rel = 'icon'
    newLink.type = 'image/png'
    newLink.href = url
    document.head.appendChild(newLink)
  } else {
    if (!link.dataset.originalHref) link.dataset.originalHref = link.href
    link.href = url
  }
}

function restoreFavicon() {
  const link = document.querySelector("link[rel*='icon']") as HTMLLinkElement | null
  if (link && link.dataset.originalHref) link.href = link.dataset.originalHref
}

function notifySystem() {
  if (!('Notification' in window)) return
  if (Notification.permission === 'granted') {
    new Notification('您有新消息', {
      body: `当前有 ${unreadCount.value} 条未读消息`,
      icon: '/favicon.ico'
    })
  } else if (Notification.permission !== 'denied') {
    Notification.requestPermission().then((p) => {
      if (p === 'granted') {
        new Notification('您有新消息', {
          body: `当前有 ${unreadCount.value} 条未读消息`,
          icon: '/favicon.ico'
        })
      }
    })
  }
}

function handleVisibilityChange() {
  if (document.hidden) {
    if (unreadCount.value > 0) {
      startTitleFlash()
      drawRedDotFavicon()
      if (lastNotifiedCount !== unreadCount.value) {
        notifySystem()
        lastNotifiedCount = unreadCount.value
      }
    }
  } else {
    stopTitleFlash()
    restoreFavicon()
    lastNotifiedCount = -1
  }
}

watch(unreadCount, (count) => {
  if (document.hidden && count > 0) {
    startTitleFlash()
    drawRedDotFavicon()
    if (lastNotifiedCount !== count) {
      notifySystem()
      lastNotifiedCount = count
    }
  } else if (count === 0) {
    stopTitleFlash()
    restoreFavicon()
  }
})

const avatarText = computed(() => {
  return currentUser.value.charAt(0).toUpperCase()
})

const fetchUnreadCount = async () => {
  const userId = localStorage.getItem('username')
  if (!userId) return
  try {
    const res = await fetch(`/api/notifications/unread-count?userId=${encodeURIComponent(userId)}`)
    const json = await res.json()
    if (json.success) unreadCount.value = json.data.count
  } catch { /* ignore */ }
}

const loadCurrentUser = () => {
  const username = localStorage.getItem('username') || ''
  currentUsername.value = username
  if (!username) {
    currentUser.value = '用户'
    return
  }
  if (username === 'admin') {
    currentUser.value = '系统管理员'
  } else {
    const match = username.match(/^emp_(.+?)_\d+$/)
    if (match) {
      currentUser.value = match[1]
    } else {
      currentUser.value = username
    }
  }
}

const loadAvatar = async () => {
  const username = currentUsername.value
  if (!username) return
  try {
    const res = await fetch(`/api/user/avatar/${encodeURIComponent(username)}`)
    const json = await res.json()
    if (json.success && json.data.avatar) {
      avatarUrl.value = json.data.avatar
    } else {
      const userStr = localStorage.getItem('user')
      if (userStr) {
        try {
          const userInfo = JSON.parse(userStr)
          if (userInfo.avatar) avatarUrl.value = userInfo.avatar
        } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
}

const handleCommand = (command: string) => {
  if (command === 'logout') {
    handleLogout()
  } else if (command === 'changePassword') {
    router.push('/change-password')
  } else if (command === 'profile') {
    router.push('/profile')
  }
}

const handleLogout = () => {
  // 0) 退出审计（等保整改 B1）：趁 token 还在，fire-and-forget 通知后端写日志。
  //    失败不影响本地登出，不阻塞主流程。
  try {
    const t = localStorage.getItem('token') || ''
    fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {})
  } catch (e) { /* ignore */ }
  // 1) 核心动作：先断开 Socket、清理登录态、跳转登录页。
  //    这些步骤绝不能被后续的通知清理中断，否则会卡在"已登录"状态。
  disconnectSocket()
  localStorage.removeItem('token')
  localStorage.removeItem('userId')
  localStorage.removeItem('username')
  localStorage.removeItem('role')
  localStorage.removeItem('user')
  localStorage.removeItem('permissions')
  localStorage.removeItem('buttonPermissions')
  if (refreshInterval) {
    clearInterval(refreshInterval)
    refreshInterval = null
  }
  router.push('/login')
  // 2) 清空通知/弹窗助手数据并停止轮询（容错处理，失败不影响退出登录）
  try {
    const ns = useNotificationStore()
    ns.clearAll()
    ns.stopPolling()
  } catch (e) {
    // 退出登录优先：通知清理失败可忽略，下一账号登录时会重新加载
    console.warn('[logout] 通知数据清理失败（已忽略）:', e)
  }
}

onMounted(() => {
  loadCurrentUser()
  loadAvatar()
  fetchUnreadCount()
  refreshInterval = setInterval(fetchUnreadCount, 30000)
  const link = document.querySelector("link[rel*='icon']") as HTMLLinkElement | null
  if (link && !link.dataset.originalHref) link.dataset.originalHref = link.href
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onUnmounted(() => {
  if (refreshInterval) {
    clearInterval(refreshInterval)
    refreshInterval = null
  }
  stopTitleFlash()
  restoreFavicon()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<style scoped>
.header {
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid rgba(30, 90, 168, 0.3);
  padding: 0 2rem;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: relative;
  z-index: 100;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
  animation: headerSlideDown 0.5s ease-out;
}

@keyframes headerSlideDown {
  from { opacity: 0; transform: translateY(-20px); }
  to { opacity: 1; transform: translateY(0); }
}

.logo {
  display: flex;
  align-items: center;
  position: relative;
  z-index: 1;
}

.logo-text {
  font-size: 1.5rem;
  font-weight: bold;
  color: #333;
  text-shadow: 0 0 10px rgba(30, 90, 168, 0.3);
  position: relative;
  z-index: 2;
  transition: all 0.3s ease;
}

.logo-text:hover {
  transform: scale(1.05);
  text-shadow: 0 0 20px rgba(30, 90, 168, 0.6);
}

.logo-glow {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 120%;
  height: 120%;
  background: radial-gradient(circle, rgba(30, 90, 168, 0.4), transparent 70%);
  filter: blur(20px);
  opacity: 0;
  transition: opacity 0.3s ease;
  z-index: 1;
}

.logo:hover .logo-glow {
  opacity: 1;
}

.nav {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
  max-width: 720px;
}

.nav-item { white-space:nowrap; flex-shrink:0;
  color: rgba(51, 51, 51, 0.8);
  text-decoration: none;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
  position: relative;
  overflow: hidden;
  border: none;
  background: none;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
}

.nav-item::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(30, 90, 168, 0.2), transparent);
  transition: left 0.3s ease;
}

.nav-item:hover::before,
.nav-item.active::before {
  left: 100%;
}

.nav-item:hover,
.nav-item.active {
  color: #333;
  background: rgba(30, 90, 168, 0.2);
  box-shadow: 0 4px 15px rgba(30, 90, 168, 0.4);
  transform: translateY(-2px);
}

.nav-item-indicator {
  position: absolute;
  bottom: -2px;
  left: 50%;
  transform: translateX(-50%) scaleX(0);
  width: 80%;
  height: 2px;
  background: linear-gradient(90deg, #1E5AA8, #5B8FC9);
  border-radius: 1px;
  transition: transform 0.3s ease;
}

.nav-item:hover .nav-item-indicator,
.nav-item.active .nav-item-indicator {
  transform: translateX(-50%) scaleX(1);
}

.user-info {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px 4px 4px;
  border-radius: 20px;
  cursor: pointer;
  transition: all 0.3s;
  background: rgba(30, 90, 168, 0.1);
  border: 1px solid rgba(30, 90, 168, 0.2);
}

.user-info:hover {
  background: rgba(30, 90, 168, 0.2);
  box-shadow: 0 2px 12px rgba(30, 90, 168, 0.3);
}

.user-info .username {
  font-size: 14px;
  font-weight: 500;
  color: #333;
}

.dropdown-icon {
  font-size: 12px;
  color: #999;
  transition: transform 0.3s;
}

.user-info:hover .dropdown-icon {
  transform: rotate(180deg);
}

.avatar-placeholder {
  color: #fff;
  font-weight: bold;
}

.notification-btn { position: relative; }
.bell-icon { font-size: 20px; line-height: 1; }

.search-btn { gap: 6px; }
.search-icon { font-size: 18px; line-height: 1; font-weight: bold; }
.kbd-hint {
  font-size: 11px;
  color: #888;
  background: rgba(0, 0, 0, 0.05);
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 4px;
  padding: 1px 5px;
  margin-left: 2px;
  white-space: nowrap;
}
.search-btn:hover .kbd-hint { color: #1E5AA8; border-color: rgba(30, 90, 168, 0.4); }

.badge {
  position: absolute; top: 2px; right: 2px; background: #f44336; color: #fff;
  font-size: 10px; min-width: 16px; height: 16px; border-radius: 8px;
  display: flex; align-items: center; justify-content: center;
  padding: 0 4px; font-weight: 600; box-shadow: 0 2px 6px rgba(244,67,54,0.4);
}

@media (max-width: 768px) {
  .header { padding: 0 1rem; }
}

@media (max-width: 480px) {
  .header { padding: 0 0.8rem; }
  .logo-text { font-size: 1.2rem; }
}

/* 全站顶栏统一：图标+文字横排 */
.nav-icon { display:inline-flex; align-items:center; margin-right:5px; font-size:15px; line-height:1; }
.nav-label { margin-left:2px; }
</style>
