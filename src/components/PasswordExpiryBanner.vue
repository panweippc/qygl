<template>
  <el-alert
    v-if="visible"
    type="warning"
    :closable="false"
    show-icon
    class="pwd-expiry-banner"
  >
    <template #title>
      <span>您的登录密码将在 {{ daysLeft }} 天后到期，请及时修改。</span>
      <el-button link type="warning" class="pwd-expiry-link" @click="goChangePassword">立即修改</el-button>
    </template>
  </el-alert>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'

const router = useRouter()
const route = useRoute()

const daysLeft = computed(() => {
  const changedAt = localStorage.getItem('passwordChangedAt') || ''
  if (!changedAt) return null
  const start = new Date(String(changedAt).replace(' ', 'T'))
  if (isNaN(start.getTime())) return null
  const maxAge = Number(localStorage.getItem('passwordMaxAgeDays') || 90)
  const warn = Number(localStorage.getItem('passwordWarnDays') || 5)
  const elapsed = (Date.now() - start.getTime()) / (24 * 60 * 60 * 1000)
  const left = Math.floor(maxAge - elapsed)
  return left > 0 && left <= warn ? left : null
})

const visible = computed(() => {
  if (route.path === '/login' || route.path === '/change-password') return false
  if (localStorage.getItem('mustChangePassword') === '1') return false
  return daysLeft.value !== null
})

function goChangePassword() {
  router.push('/change-password')
}
</script>

<style scoped>
.pwd-expiry-banner {
  position: sticky;
  top: 0;
  z-index: 20;
  border-radius: 0;
  border-left: none;
  border-right: none;
  padding: 6px 16px;
}
.pwd-expiry-link {
  margin-left: 8px;
  font-weight: 500;
}
</style>
