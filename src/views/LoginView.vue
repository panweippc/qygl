<template>
  <div class="login-container" :style="containerStyle">
    <!-- 科技背景：静态网格（极缓慢漂移） + 流光线条 + 缓慢浮动粒子 -->
    <div class="tech-bg">
      <div class="bg-grid"></div>
      <div class="bg-glow-slow"></div>
      <div class="bg-streams">
        <span class="stream stream-1"></span>
        <span class="stream stream-2"></span>
        <span class="stream stream-3"></span>
        <span class="stream stream-4"></span>
      </div>
      <div class="bg-particles"></div>
      <div class="bg-dots">
        <span v-for="(d, i) in bgDots" :key="'dot' + i" :style="d"></span>
      </div>
    </div>

    <!-- 左侧信息面板（方案A：深蓝品牌侧栏 + 今日生活面板） -->
    <div class="login-info-panel">
      <div class="info-content">
        <!-- 季节飘落粒子（随四季主题自动联动） -->
        <div class="season-particles" aria-hidden="true">
          <div v-if="isStorm" class="storm-flash"></div>
          <span
            v-for="(p, i) in seasonParticles"
            :key="'sp' + i"
            class="season-p"
            :class="p.cls"
            :style="p.style"
            v-html="p.html || p.char"
          ></span>
        </div>

        <!-- 今日生活面板：时段问候 + 日期天气 + 松弛一句 + 关怀 + 倒数 + 今日宜/忌/幸运色/打卡 -->
        <div class="login-greeting greet-panel" :style="greetPanelStyle">
          <div v-if="activeArt" class="greet-watermark" v-html="activeArt" @click="onWatermarkClick" title="点我有句悄悄话"></div>
          <!-- 右上角：季节角标 + 一键还原 + 抽幸运签（默认按时间自动换季，一键还原临时回默认深蓝） -->
          <div class="greet-topbar">
            <span class="season-ribbon-inline" :style="{ background: activeSkin.accent }" title="按时间自动切换季节主题">{{ activeSkin.ribbon }}</span>
            <button type="button" class="topbar-btn" @click="resetSkin">↩ 一键还原</button>
            <button type="button" class="topbar-btn topbar-btn-accent" :style="{ borderColor: activeSkin.accent + '88', color: activeSkin.accent }" @click="onDrawFortune">🎋 抽幸运签</button>
          </div>
          <div class="greet-main">
            <p class="greet-text">{{ greetText }}<span v-if="weather" class="greet-icon-inline" v-html="weatherIcon(weather.code)"></span></p>
            <p class="greet-date">{{ todayText }}<span v-if="weather" class="greet-weather"> · {{ weather.text }} {{ weather.temp }}°C</span></p>
            <p v-if="dailyQuote" class="greet-quote">{{ dailyQuote }}<span v-if="weekdayCareText" class="quote-inline-care">{{ weekdayCareText }}</span></p>
          </div>
          <div class="panel-chips">
            <span class="g-chip" :style="{ borderColor: activeSkin.accent + '66' }">{{ weatherCareText }}</span>
            <span v-if="dayTips" class="g-chip g-chip-accent" :style="{ color: activeSkin.accent, borderColor: activeSkin.accent + '66' }">{{ dayTips }}</span>
          </div>
          <div class="panel-grid">
            <div class="pbox"><span class="pk" :style="{ color: activeSkin.accent }">今日宜</span><span class="pv">{{ todayYiText }}</span></div>
            <div class="pbox"><span class="pk" :style="{ color: activeSkin.accent }">今日忌</span><span class="pv">{{ todayJiText }}</span></div>
            <div class="pbox pbox-lucky"><span class="pk" :style="{ color: activeSkin.accent }">今日幸运色</span><span class="pv"><i class="lucky-dot" :style="{ background: luckyColorInfo.hex }"></i>{{ luckyColorInfo.name }} · {{ luckyColorInfo.wish }}</span></div>
            <div class="pbox"><span class="pk" :style="{ color: activeSkin.accent }">本月打卡</span><span class="pv">第 {{ monthCheckinCount }} 次准时上线，节奏很稳 ✨</span></div>
          </div>
          <div class="panel-actions">
            <span v-if="whisperText" class="whisper-tip">{{ whisperText }}</span>
            <div v-if="fortune" class="fortune-card" :style="{ borderColor: activeSkin.accent + '88' }">
              <span class="fortune-rank" :style="{ background: activeSkin.accent }">{{ fortune.rank }}</span>
              <span>{{ fortune.text }}</span>
            </div>
          </div>
        </div>

        <!-- 动态公告 / 更新日志（Tab 切换，同一面板；版本号自动读取） -->
        <div class="announce-board">
          <div class="board-tabs">
            <button class="board-tab" :class="{ active: infoTab === 'announce' }" @click="infoTab = 'announce'">动态公告</button>
            <button class="board-tab" :class="{ active: infoTab === 'changelog' }" @click="switchToChangelog">更新日志</button>
        <span class="board-version" v-if="infoTab === 'changelog' && appStatus.version">当前版本 {{ appStatus.version }}</span>
        <button class="board-history" v-if="infoTab === 'changelog'" @click="changelogHistoryVisible = true">查看全部日志</button>
        <button class="board-manage" v-if="infoTab === 'changelog'" title="仅管理员可维护" @click="openChangelogManage">维护</button>
            <span class="board-sub" v-else>{{ todayText }}</span>
          </div>

          <!-- 更新日志列表 -->
          <div v-if="infoTab === 'changelog'" class="changelog-list">
            <div v-if="!changelogs.length" class="announce-empty">暂无更新日志</div>
            <div
              class="cl-item"
              v-for="c in changelogs"
              :key="c.id"
            >
              <div class="cl-head">
                <span class="cl-ver">{{ c.version }}</span>
                <span class="cl-type" :class="'clt-' + c.changeType">{{ c.changeType }}</span>
                <span v-if="c.isTop" class="cl-top">置顶</span>
                <span class="cl-date">{{ c.publishDate }}</span>
              </div>
              <div class="cl-title" v-if="c.title">{{ c.title }}</div>
              <div class="cl-content" v-if="c.content">
                <div class="cl-group" v-for="(g, gi) in changelogGroups(c.content)" :key="gi">
                  <div class="cl-group-head" v-if="g.details.length" @click="toggleClGroup(c.id, gi)">
                    <span class="cl-group-title">{{ g.title }}</span>
                    <span class="cl-arrow" :class="{ open: isClGroupOpen(c.id, gi) }"></span>
                  </div>
                  <div class="cl-group-plain" v-else>{{ g.title }}</div>
                  <div class="cl-group-body" v-if="g.details.length && isClGroupOpen(c.id, gi)">
                    <div class="cl-detail" v-for="(d, di) in g.details" :key="di">{{ d }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 动态公告（原有内容，仅公告 Tab 显示） -->
          <template v-if="infoTab === 'announce'">
          <!-- 置顶公告：永远固定在顶部，不参与跑马灯滚动 -->
          <div v-if="pinned.length" class="announce-pinned">
            <div
              class="announce-item"
              :class="['lv-' + levelOf(a), 'is-pinned']"
              v-for="a in pinned"
              :key="'pin_' + a.id"
              @click="openAnnouncement(a)"
            >
              <span class="announce-accent"></span>
              <div class="announce-main">
                <div class="announce-line">
                  <span class="announce-badge badge-top">置顶</span>
                  <span v-if="levelOf(a) !== 'info'" class="announce-badge" :class="'badge-' + levelOf(a)">{{ levelText(levelOf(a)) }}</span>
                  <span class="announce-badge" :class="'cat-' + levelOf(a)">{{ a.category }}</span>
                  <span v-if="isRecent(a)" class="announce-badge badge-new">NEW</span>
                  <span class="announce-title">{{ a.title }}</span>
                </div>
                <p class="announce-summary">{{ a.summary || '点击查看公告详情' }}</p>
              </div>
              <div class="announce-date">{{ fmtDate(a.publishAt) }}</div>
            </div>
          </div>
          <!-- 其余公告：多于阈值时启用跑马灯，缓慢上滚，鼠标悬停暂停 -->
          <div
            v-if="rest.length"
            class="announce-list"
            :class="{ 'is-scrolling': marqueeOn }"
          >
            <div class="announce-track" :style="marqueeOn ? marqueeStyle : {}">
              <div
                class="announce-item"
                :class="'lv-' + levelOf(a)"
                v-for="(a, idx) in restTrack"
                :key="'r_' + idx + '_' + a.id"
                @click="openAnnouncement(a)"
              >
                <span class="announce-accent"></span>
                <div class="announce-main">
                  <div class="announce-line">
                    <span v-if="levelOf(a) !== 'info'" class="announce-badge" :class="'badge-' + levelOf(a)">{{ levelText(levelOf(a)) }}</span>
                    <span class="announce-badge" :class="'cat-' + levelOf(a)">{{ a.category }}</span>
                    <span v-if="idx === 0 && isRecent(a)" class="announce-badge badge-new">新</span>
                    <span class="announce-title">{{ a.title }}</span>
                  </div>
                  <p class="announce-summary">{{ a.summary || '点击查看公告详情' }}</p>
                </div>
                <div class="announce-date">{{ fmtDate(a.publishAt) }}</div>
              </div>
            </div>
          </div>
          <div v-if="!announcements.length" class="announce-empty">暂无公告</div>
          <div v-if="announcements.length" class="announce-foot">
            {{ marqueeOn ? '滚动播报中 · 鼠标悬停可暂停' : '登录后可查看全部公告' }}
          </div>
          </template>
        </div>

      </div>
    </div>

    <!-- 公告详情（登录页动态公告点击查看） -->
    <el-dialog
      v-model="announceVisible"
      :title="activeAnnounce.title || '公告详情'"
      width="620px"
      align-center
      append-to-body
      destroy-on-close
    >
      <div style="max-height:60vh;overflow-y:auto;">
        <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#909399;margin-bottom:12px;">
          <span style="background:rgba(30,90,168,0.1);color:#1E5AA8;padding:1px 8px;border-radius:10px;">{{ activeAnnounce.category }}</span>
          <span>{{ fmtDate(activeAnnounce.publishAt) }}</span>
          <span v-if="activeAnnounce.publisher">发布人：{{ activeAnnounce.publisher }}</span>
        </div>
        <div style="white-space:pre-wrap;line-height:1.8;color:#303133;font-size:14px;">{{ announceDetail || activeAnnounce.summary }}</div>
        <div v-if="activeAnnounce.attachments && activeAnnounce.attachments.length" class="ann-detail-attach">
          <div class="ann-attach-title">附件（{{ activeAnnounce.attachments.length }}）</div>
          <div class="ann-attach-list">
            <template v-for="(f, i) in activeAnnounce.attachments" :key="i">
              <img v-if="f.group === 'image'" class="ann-attach-img" :src="f.url" :alt="f.name" @click="windowOpen(f.url)" />
              <a v-else class="ann-attach-item" :href="f.url" target="_blank" rel="noopener">
                <span class="ann-attach-ico" :class="'ico-' + (f.group || 'file')">{{ extOf(f) }}</span>
                <span class="ann-attach-name">{{ f.name }}</span>
              </a>
            </template>
          </div>
        </div>
        <!-- 已读名单：只读，默认折叠，点击展开（未登录态取登录页已填用户名记名） -->
        <AnnouncementPublicReads v-if="activeAnnounce.id" :announcement-id="activeAnnounce.id" />
      </div>
      <template #footer>
        <el-button @click="announceVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 更新日志历史记录（全屏弹窗，跳转发自登录页「查看全部日志」） -->
    <ChangelogHistoryDialog v-model="changelogHistoryVisible" />

    <!-- 更新日志维护（登录页隐藏入口：管理员账号+密码验证后 CRUD） -->
    <el-dialog
      v-model="changelogManageVisible"
      title="更新日志维护"
      width="720px"
      align-center
      append-to-body
    >
      <!-- 验证区 -->
      <div v-if="!changelogAuthed" class="cl-auth">
        <p class="forgot-lead">更新日志仅系统管理员可维护。请输入管理员账号与密码验证身份。</p>
        <el-input v-model="clAdminUser" placeholder="管理员账号（如：管理员）" style="margin-bottom:12px" />
        <el-input v-model="clAdminPwd" type="password" placeholder="管理员密码" show-password @keyup.enter="authChangelogManage" />
        <div class="cl-auth-err" v-if="clAuthError">{{ clAuthError }}</div>
      </div>
      <!-- 维护区 -->
      <div v-else class="cl-manage">
        <div class="cl-manage-bar">
          <el-button type="primary" size="small" @click="openClEdit(null)">+ 新增日志</el-button>
          <span class="cl-manage-hint">共 {{ clManageList.length }} 条 · 版本号默认带出当前版本 {{ appStatus.version || '' }}</span>
        </div>
        <div class="cl-manage-list">
          <div class="cl-manage-row" v-for="c in clManageList" :key="c.id">
            <div class="cl-mr-main">
              <span class="cl-ver">{{ c.version }}</span>
              <span class="cl-type" :class="'clt-' + c.change_type">{{ c.change_type }}</span>
              <span v-if="c.is_top" class="cl-top">置顶</span>
              <span v-if="!c.is_published" class="cl-draft">草稿</span>
              <span class="cl-mr-title">{{ c.title || (c.content || '').split('\n')[0] }}</span>
              <span class="cl-date">{{ c.publish_date }}</span>
            </div>
            <div class="cl-mr-ops">
              <el-button link type="primary" size="small" @click="openClEdit(c)">编辑</el-button>
              <el-button link type="danger" size="small" @click="deleteClItem(c)">删除</el-button>
            </div>
          </div>
          <div v-if="!clManageList.length" class="announce-empty">暂无日志，点「新增日志」创建</div>
        </div>
      </div>
      <template #footer>
        <el-button v-if="changelogAuthed" @click="changelogManageVisible = false">关闭</el-button>
        <el-button v-else @click="changelogManageVisible = false">取消</el-button>
        <el-button v-if="!changelogAuthed" type="primary" :loading="clAuthLoading" @click="authChangelogManage">验证并进入</el-button>
      </template>
    </el-dialog>

    <!-- 更新日志编辑（新增/修改） -->
    <el-dialog
      v-model="clEditVisible"
      :title="clEditForm.id ? '编辑更新日志' : '新增更新日志'"
      width="560px"
      align-center
      append-to-body
    >
      <el-form :model="clEditForm" label-width="90px">
        <el-form-item label="版本号">
          <el-input v-model="clEditForm.version" placeholder="如 v1.2.130" />
        </el-form-item>
        <el-form-item label="更新标题">
          <el-input v-model="clEditForm.title" placeholder="如：审批生命周期优化" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="clEditForm.change_type" style="width:100%">
            <el-option v-for="t in CL_TYPES" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="发布日期">
          <el-date-picker v-model="clEditForm.publish_date" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" style="width:100%" />
        </el-form-item>
        <el-form-item label="更新内容">
          <el-input v-model="clEditForm.content" type="textarea" :rows="6" placeholder="每行一条改动" />
        </el-form-item>
        <el-form-item label="置顶">
          <el-switch v-model="clEditForm.is_top" />
        </el-form-item>
        <el-form-item label="立即发布">
          <el-switch v-model="clEditForm.is_published" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="clEditVisible = false">取消</el-button>
        <el-button type="primary" :loading="clSaveLoading" @click="saveClItem">保存</el-button>
      </template>
    </el-dialog>

    <!-- 忘记密码指引 -->
    <el-dialog
      v-model="forgotVisible"
      title="忘记密码"
      width="460px"
      align-center
      append-to-body
    >
      <div class="forgot-body">
        <p class="forgot-lead">请联系本系统管理员 <b>{{ adminContactName }}</b> 进行改密并获取新密码，获取新密码后请第一时间进行改密并妥善保存。</p>
      </div>
      <template #footer>
        <el-button @click="forgotVisible = false">知道了</el-button>
      </template>
    </el-dialog>

    <!-- 右侧登录表单 -->
    <div class="login-form-wrapper">
      <!-- 背景装饰 -->
      <div class="login-bg-decoration">
        <div class="login-bg-circle login-bg-circle-1"></div>
        <div class="login-bg-circle login-bg-circle-2"></div>
      </div>

      <div class="login-header">
        <div class="logo">
          <span class="logo-text">宏友智慧办公平台</span>
          <div class="logo-glow"></div>
          <div class="logo-pulse"></div>
        </div>
        <p class="login-subtitle">科技赋能未来</p>
        <!-- 真实健康状态（取 /api/health，含版本号）：小徽章，置于系统名下方 -->
        <div class="sys-status" :class="appStatus.cls">
          <span class="status-dot"></span>
          <span class="status-text">{{ appStatus.text }}<template v-if="appStatus.version"> · {{ appStatus.version }}</template></span>
        </div>
        <!-- 输入用户名即显现专属欢迎（时段问候 + 精简短句，去图标） -->
        <div v-if="welcomeLineText.greet" class="welcome-live">
          <span class="welcome-main">{{ welcomeLineText.greet }}</span>
          <span class="welcome-tail">· {{ welcomeLineText.tail }}</span>
        </div>
      </div>

      <el-form :model="loginForm" :rules="loginRules" ref="loginFormRef" class="login-form" autocomplete="off">
        <el-form-item prop="username">
          <label class="field-label">请输入用户名</label>
          <el-input
            v-model="loginForm.username"
            prefix-icon="el-icon-user"
            class="input-field"
            :class="{ 'input-active': activeInput === 'username' }"
            @focus="activeInput = 'username'"
            @blur="activeInput = ''"
            @keyup.enter="handleEnter"
            :validate-event="false"
            autocomplete="off"
            name="qygl_username"
          />
        </el-form-item>

        <el-form-item prop="password">
          <div class="pwd-label-row">
            <label class="field-label">请输入密码</label>
            <span class="help-link" @click="forgotVisible = true">忘记密码？</span>
          </div>
          <el-input
            v-model="loginForm.password"
            type="password"
            prefix-icon="el-icon-lock"
            class="input-field"
            :class="{ 'input-active': activeInput === 'password' }"
            @focus="activeInput = 'password'"
            @blur="activeInput = ''"
            @keyup.enter="handleEnter"
            show-password
            :validate-event="false"
            autocomplete="new-password"
            name="qygl_password"
          />
        </el-form-item>

        <el-form-item prop="captcha">
          <label class="field-label">请输入验证码</label>
          <div class="captcha-container">
            <el-input
              v-model="loginForm.captcha"
              prefix-icon="el-icon-shield"
              class="input-field captcha-input"
              :class="{ 'input-active': activeInput === 'captcha' }"
              @focus="activeInput = 'captcha'"
              @blur="activeInput = ''"
              @keyup.enter="handleEnter"
              :validate-event="false"
              autocomplete="off"
              name="qygl_captcha"
            />
            <div class="captcha-box">
              <img
                v-if="captchaImage"
                :src="captchaImage"
                alt="验证码"
                class="captcha-img"
                @click="generateCaptcha"
                title="点击刷新验证码"
              />
              <span v-else class="captcha-placeholder" @click="generateCaptcha">点击获取</span>
              <button type="button" class="captcha-refresh" @click="generateCaptcha" title="刷新验证码" aria-label="刷新验证码">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M20 12a8 8 0 1 1-2.34-5.66" stroke="#1E5AA8" stroke-width="2" fill="none" stroke-linecap="round"/>
                  <path d="M20 3v4h-4" stroke="#1E5AA8" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </div>
          </div>
        </el-form-item>

        <el-form-item>
          <el-button type="primary" @click="handleLogin" class="login-btn" :loading="loading">
            <span class="btn-text">登录</span>
            <div class="btn-pulse"></div>
          </el-button>
        </el-form-item>
      </el-form>

    </div>

    <!-- 背景装饰 -->
    <div class="bg-decorations">
      <div class="bg-circle bg-circle-1"></div>
      <div class="bg-circle bg-circle-2"></div>
      <div class="bg-line bg-line-1"></div>
      <div class="bg-line bg-line-2"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { login } from '../services/api'
import { io, Socket } from 'socket.io-client'
import { reinitSocket } from '../services/socket'
import { startIdleDetector } from '../utils/idle-detector'
import { useNotificationStore } from '../stores/notifications'
import { getLunarFestivals } from '../utils/lunarFestival'
import {
  greetByHour, softQuote, todayYi, todayJi, luckyColor, monthCheckin,
  weekdayCare, weatherCare, randomWhisper, drawFortune, welcomeLine,
  SKINS, SEASON_ART, autoSkinKey, softenValidation, weatherParticle, snowflakeSvg
} from '../utils/warmUi'
import AnnouncementPublicReads from '../components/AnnouncementPublicReads.vue'
import ChangelogHistoryDialog from '../components/ChangelogHistoryDialog.vue'

const router = useRouter()
const notificationStore = useNotificationStore()
const loginFormRef = ref()
const loading = ref(false)
const activeInput = ref('')
const socket = ref<Socket | null>(null)

// ===== 登录页公共信息（免登录）：真实健康状态 / 天气 =====
// 真实健康状态：取自后端 /api/health（含 git 标签版本），替代原三个静态假指标
const appStatus = ref({ cls: 'unknown', text: '服务状态未知', version: '' })
// 天气（公开接口，失败不影响登录）
const weather = ref<{ temp: number; code: number; text: string } | null>(null)
// 忘记密码对话框
const forgotVisible = ref(false)
// 系统管理员联系人（从后端读取，避免硬编码）
const adminContactName = ref('管理员')
async function loadAdminContact() {
  try {
    const resp = await fetch('/api/public/admin-contact', { cache: 'no-store' })
    const json = await resp.json()
    // 兜底：后端返回乱码（含 U+FFFD 替换字符）时保持默认「管理员」
    const name = json.data?.name
    if (json.success && name && !String(name).includes('\uFFFD')) adminContactName.value = name
  } catch (e) { /* 失败时保持默认「管理员」 */ }
}
// 天气定位：默认呼和浩特，如需其他城市请改经纬度
const WEATHER_LOCATION = { lat: 40.8424, lon: 111.7490 }

// ===== 实时节日 / 节气提醒（公历节日 + 24 节气 + 主要农历节日静态表） =====
const SOLAR_TERMS = ['小寒','大寒','立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑','立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪','冬至']
// 寿星公式基准（1900 年起，单位：分钟）
const S_TERM_BASE = [0,21208,42467,63836,85337,107014,128867,150921,173149,195551,218072,240693,263343,285989,308563,331033,353350,375494,397447,419210,440795,462224,483532,504758]
function solarTermDate(y: number, n: number) {
  return new Date((31556925974.7 * (y - 1900) + S_TERM_BASE[n - 1] * 60000) + Date.UTC(1900, 0, 6, 2, 5))
}
const FIXED_FESTIVALS = [
  { m: 1, d: 1, name: '元旦' }, { m: 3, d: 8, name: '妇女节' }, { m: 5, d: 1, name: '劳动节' },
  { m: 6, d: 1, name: '儿童节' }, { m: 9, d: 10, name: '教师节' }, { m: 10, d: 1, name: '国庆节' },
  { m: 12, d: 1, name: '艾滋病日' },
]
// 农历节日：按农历算法动态计算公历日期（1900-2100 永久有效），不再写死到某年就失效
// 原静态表已移除；2028 端午原写 5-29（有误），算法算得正确的 5-28。
const FEST_DAY = 24 * 3600 * 1000
const festivalTip = computed(() => {
  const now = new Date()
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const y = now.getFullYear()
  const events: { date: Date; label: string }[] = []
  for (const yy of [y, y + 1]) {
    for (let n = 1; n <= 24; n++) {
      const dt = solarTermDate(yy, n)
      events.push({ date: new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()), label: SOLAR_TERMS[n - 1] })
    }
    for (const f of FIXED_FESTIVALS) events.push({ date: new Date(yy, f.m - 1, f.d), label: f.name })
    for (const f of getLunarFestivals(yy)) {
      const [ly, lm, ld] = f.date.split('-').map(Number)
      events.push({ date: new Date(ly, lm - 1, ld), label: f.name })
    }
  }
  for (const e of events) if (e.date.getTime() === t.getTime()) return `今日 ${e.label}`
  const future = events.filter((e) => e.date.getTime() > t.getTime()).sort((a, b) => a.date.getTime() - b.date.getTime())
  if (future.length) {
    const d = Math.round((future[0].date.getTime() - t.getTime()) / FEST_DAY)
    return `距离 ${future[0].label} 还有 ${d} 天`
  }
  return ''
})
// 时段问候语（动态，不固定「下午好」）
const greetText = computed(() => greetByHour())

// ===== 今日生活面板（纯前端，零统计、零后端）=====
const todayYiText = todayYi()
const todayJiText = todayJi()
const luckyColorInfo = luckyColor()
const monthCheckinCount = monthCheckin()
const weekdayCareText = weekdayCare()
const weatherCareText = computed(() => weatherCare(weather.value))
const whisperText = ref('')
const fortune = ref<{ rank: string; text: string } | null>(null)
const welcomeLineText = computed(() => welcomeLine(loginForm.username))
function onWatermarkClick() { if (activeArt.value) whisperText.value = randomWhisper() }
function onDrawFortune() {
  fortune.value = drawFortune()
  whisperText.value = ''
}

// ===== 四季换肤（默认按时间自动套用：3~5春、6~8夏、9~11秋、12~2冬）=====
// 清除旧版残留的一键还原/手动选季本地锁，进入页面始终按当前月份显示对应季节
try { localStorage.removeItem('warm_login_skin'); localStorage.removeItem('warm_skin_key') } catch { /* ignore */ }
const skinKey = ref<string>(autoSkinKey())
const activeSkin = computed(() => SKINS[skinKey.value] || SKINS.default)
// 一键还原：临时回到「默认 · 深蓝科技」，不写本地锁，刷新后仍按时间自动换季
function resetSkin() { skinKey.value = 'default' }
// 冬季不渲染雪人水印（用户反馈太丑）；其余季节正常显示
const activeArt = computed(() => skinKey.value === 'winter' ? '' : (SEASON_ART[skinKey.value] || SEASON_ART.default))
// 背景渐变随皮肤切换（默认深蓝科技，四季色系大幅联动）
const greetPanelStyle = computed(() => ({
  borderColor: activeSkin.value.accent + '55',
}))
const containerStyle = computed(() => ({
  '--skin-a': activeSkin.value.a,
  '--skin-b': activeSkin.value.b,
  '--skin-c': activeSkin.value.c,
  '--skin-glow': activeSkin.value.glow,
  '--skin-btn': activeSkin.value.btn,
}))
// 雷阵雨偶发闪光
const isStorm = computed(() => weatherParticle(weather.value?.code) === 'storm')
// 飘落粒子：季节定色系、实时天气定粒子（天气未取到时回退季节自带粒子）
const seasonParticles = computed(() => {
  const s = activeSkin.value
  const kind = weatherParticle(weather.value?.code) || s.particle
  if (kind === 'none') return []
  // 粒子密度对齐增强版预览（雷/雨最密、晴光斑与雪花次之、薄雾最少）
  const count = kind === 'rain' || kind === 'storm' ? 96
    : kind === 'sunbeam' ? 44 : kind === 'fog' ? 24 : 40
  return Array.from({ length: count }, (_, i) => {
    const seed = (n: number) => {
      const v = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453
      return v - Math.floor(v)
    }
    const size = 8 + Math.round(seed(1) * 11)
    const fast = kind === 'rain' || kind === 'storm'
    const style: Record<string, string> = {
      left: (seed(2) * 100).toFixed(1) + '%',
      animationDuration: (fast ? 1.8 + seed(3) * 1.6 : 7 + seed(3) * 9).toFixed(1) + 's',
      animationDelay: (-(fast ? 4 : 16) * seed(4)).toFixed(1) + 's',
    }
    let char = ''
    let html = ''
    let cls = ''
    if (kind === 'snow') {
      // 真实六角雪花 SVG，替代原先的白色圆点
      html = snowflakeSvg(size + 6, i % 2)
      cls = 'sp-snow'
      style.opacity = (0.55 + seed(5) * 0.4).toFixed(2)
    } else if (kind === 'rain' || kind === 'storm') {
      cls = 'sp-rain'
      style.width = '1.5px'
      style.height = (16 + Math.round(seed(1) * 16)) + 'px'
      style.background = 'linear-gradient(180deg, rgba(205,232,255,0), rgba(205,232,255,.85))'
    } else if (kind === 'sunbeam') {
      cls = 'sp-sunbeam'
      style.width = size + 'px'
      style.height = size + 'px'
      style.background = 'radial-gradient(circle, rgba(255,223,128,.9), rgba(255,215,110,0) 70%)'
      style.boxShadow = '0 0 12px rgba(255,215,110,.75)'
      style.opacity = (0.45 + seed(5) * 0.45).toFixed(2)
    } else if (kind === 'softbubble') {
      cls = 'sp-softbubble'
      style.width = (size + 4) + 'px'
      style.height = (size + 4) + 'px'
      style.border = '1px solid rgba(255,255,255,.45)'
      style.background = 'radial-gradient(circle, rgba(255,255,255,.16), rgba(255,255,255,0) 70%)'
    } else if (kind === 'fog') {
      cls = 'sp-fog'
      style.width = (70 + Math.round(seed(1) * 80)) + 'px'
      style.height = (26 + Math.round(seed(5) * 20)) + 'px'
      style.background = 'radial-gradient(ellipse, rgba(225,238,252,.3), rgba(225,238,252,0) 70%)'
      style.top = (20 + seed(2) * 60).toFixed(1) + '%'
    } else if (kind === 'lantern') {
      style.fontSize = (size + 8) + 'px'
      char = '🏮'
    } else {
      // 季节自带粒子：花瓣 / 光泡 / 落叶
      style.width = size + 'px'
      style.height = (kind === 'petal' || kind === 'leaf' ? size * 0.72 : size) + 'px'
      style.background = s.pcolor
      style.borderRadius = kind === 'petal' ? '70% 20% 70% 20%'
        : kind === 'leaf' ? '0 70% 0 70%' : '50%'
      if (kind === 'bubble') style.border = '1px solid ' + s.pcolor
    }
    return { style, char, html, cls }
  })
})
// ===== 每日鼓励语：内置寄语数组，按当天序号确定（全员当天一致），零外链 =====
const DAILY_QUOTES = [
  '把简单的事做到极致，就是不简单。',
  '今天的努力，是明天的实力。',
  '认真工作的人，运气都不会太差。',
  '每一步都算数，每一天都值得。',
  '与其担心未来，不如现在努力。',
  '成功来自坚持，坚持造就非凡。',
  '把小事做好，把大事做细。',
  '心中有目标，脚下有力量。',
  '不积跬步，无以至千里。',
  '效率源于专注，成果源于积累。',
  '用学习拥抱变化，用行动回答问题。',
  '保持热爱，奔赴山海。',
  '细节决定成败，态度决定高度。',
  '每一次全力以赴，都是对未来的投资。',
  '越努力，越幸运。',
  '同心同行，共创共赢。',
  '今日事，今日毕。',
  '灵感是勤奋的回报。',
  '你的价值，藏在你解决问题的能力里。',
  '沟通让协作更顺畅，协作让成果更出色。',
  '专注当下，静待花开。',
  '让标准成为习惯，让习惯符合标准。',
  '信任建立在每一次靠谱的交付上。',
  '进步一点点，日久见差距。',
  '微笑面对客户，用心对待工作。',
  '把困难当台阶，步步向上。',
  '守时守信，是职场最好的名片。',
  '最好的时机是现在，最好的方式是行动。',
  '热爱可抵岁月漫长。',
  '做正确的事，正确地做事。',
  '心怀感恩，脚踏实地。',
  '专业成就价值，服务赢得口碑。',
  '不懂就问，不会就学，学了就干。',
  '安全无小事，责任大于天。',
  '数据会说话，结果见真章。',
  '昨天删繁就简，今天精益求精。',
  '轻装上阵，全力以赴。',
  '靠谱，是对一个人最高的评价。',
  '聚沙成塔，滴水穿石。',
  '主动一点，机会就多一分。',
  '好习惯是高效的原动力。',
  '心怀热忱，眼里有光。',
  '把每个平凡的日子，过出不平凡的收获。',
  '认真是一种态度，更是一种能力。',
  '和优秀的人同行，与更好的自己相遇。',
  '与其羡慕别人，不如成就自己。',
  '付出不亚于任何人的努力。',
  '今天的你，要比昨天更进一步。',
  '心中有光，何惧路长。',
  '始于初心，成于坚守。',
  '坚持是普通人唯一的捷径。',
  '把复杂留给自己，把简单留给同事。',
  '一次把事情做对，就是最大的节约。',
  '向阳而生，逐光而行。',
  '凡是过往，皆为序章。',
  '千里之行，始于足下。',
  '质量是尊严，信誉是生命。',
  '有志者，事竟成。',
  '行动是治愈恐惧的良药。',
  '用结果说话，让实力证明。',
  '不驰于空想，不骛于虚声。',
  '行胜于言，实干为本。',
  '保持好奇心，永远在路上。',
  '每天进步1%，一年强大37倍。',
  '星光不问赶路人，时光不负有心人。',
]
const dailyQuote = computed(() => {
  const now = new Date()
  const start = new Date(now.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((now.getTime() - start.getTime()) / 86400000)
  return DAILY_QUOTES[dayOfYear % DAILY_QUOTES.length] || ''
})

// WMO 天气代码 → 中文文案
function weatherText(code: number) {
  if (code <= 1) return '晴'
  if (code === 2) return '多云'
  if (code === 3) return '阴'
  if (code === 45 || code === 48) return '雾'
  if (code >= 51 && code <= 67) return '小雨'
  if (code >= 71 && code <= 77) return '雪'
  if (code >= 80 && code <= 82) return '阵雨'
  if (code >= 85 && code <= 86) return '阵雪'
  if (code >= 95) return '雷阵雨'
  return '天气'
}

// 天气图标（内联 SVG，随状态切换）
function weatherIcon(code: number) {
  const sun = `<circle cx="12" cy="12" r="4.5" fill="#F2C063"/>`
  const cloud = `<path d="M7 17a4 4 0 0 1 .4-8A5 5 0 0 1 17 9a3.5 3.5 0 0 1 0 8H7z" fill="#C9DCEF"/>`
  const rays = `<g stroke="#F2C063" stroke-width="2" stroke-linecap="round"><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></g>`
  const rain = `<g stroke="#9CC3E8" stroke-width="2" stroke-linecap="round"><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/></g>`
  const bolt = `<path d="M13 16l-3 5h4l-3 5" stroke="#F2C063" stroke-width="2" fill="none" stroke-linejoin="round"/>`
  let body = cloud
  if (code <= 1) body = sun + rays
  else if (code === 2) body = sun + cloud
  else if (code >= 51 && code <= 67) body = cloud + rain
  else if (code >= 71 && code <= 77) body = cloud + `<g fill="#fff"><circle cx="9" cy="20" r="1.3"/><circle cx="13" cy="21" r="1.3"/><circle cx="17" cy="20" r="1.3"/></g>`
  else if (code >= 80 && code <= 86) body = cloud + rain
  else if (code >= 95) body = cloud + bolt
  return `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">${body}</svg>`
}

// 真实健康状态
async function loadHealth() {
  try {
    const resp = await fetch('/api/health', { cache: 'no-store' })
    const json = await resp.json()
    if (json.success) {
      const ok = json.status === 'ok'
      appStatus.value = {
        cls: ok ? 'ok' : 'warn',
        text: ok ? '系统服务正常' : '服务波动 · 请稍候',
        version: (json.version && json.version.app) || '',
      }
    }
  } catch (e) {
    appStatus.value = { cls: 'unknown', text: '服务状态未知', version: '' }
  }
}

// 天气（open-meteo，无需 key，支持 CORS）
async function loadWeather() {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER_LOCATION.lat}&longitude=${WEATHER_LOCATION.lon}&current=temperature_2m,weather_code&timezone=Asia%2FShanghai`
    const resp = await fetch(url, { cache: 'no-store' })
    const json = await resp.json()
    if (json && json.current) {
      weather.value = {
        temp: Math.round(json.current.temperature_2m),
        code: json.current.weather_code,
        text: weatherText(json.current.weather_code),
      }
    }
  } catch (e) { /* 天气失败不影响登录 */ }
}

// ===== 登录页左侧面板：动态公告（B，免鉴权公开接口） =====
const announcements = ref<any[]>([])
const announceVisible = ref(false)
const announceDetail = ref('')
const activeAnnounce = ref<any>({})

// ===== 登录页左侧面板：更新日志（免鉴权公开读取 + 登录页隐藏入口维护） =====
const infoTab = ref<'announce' | 'changelog'>('announce')
const changelogs = ref<any[]>([])
const changelogLoaded = ref(false)
const changelogHistoryVisible = ref(false)
const CL_TYPES = ['新增', '优化', '修复', '调整', '运维', '文档', '其他']

// 把更新日志正文解析为「分类标题 + 明细列表」分组，默认折叠只显示标题
function changelogGroups(content: any): { title: string, details: string[] }[] {
  const groups: { title: string, details: string[] }[] = []
  let current: { title: string, details: string[] } | null = null
  for (const raw of String(content || '').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line.endsWith('→')) {
      current = { title: line.replace(/\s*→\s*$/, ''), details: [] }
      groups.push(current)
    } else {
      const text = line.replace(/^[•·\-]\s*/, '')
      if (current) current.details.push(text)
      else groups.push({ title: text, details: [] })
    }
  }
  return groups
}
const clExpanded = ref<Record<string, boolean>>({})
function clGroupKey(id: any, gi: number) { return `${id}-${gi}` }
function isClGroupOpen(id: any, gi: number) { return !!clExpanded.value[clGroupKey(id, gi)] }
function toggleClGroup(id: any, gi: number) {
  const k = clGroupKey(id, gi)
  clExpanded.value[k] = !clExpanded.value[k]
}

async function loadChangelogs() {
  try {
    const resp = await fetch('/api/public/changelogs?limit=30', { cache: 'no-store' })
    const json = await resp.json()
    if (json.success) changelogs.value = json.data || []
  } catch (e) { /* 公开接口异常不影响登录 */ }
  finally { changelogLoaded.value = true }
}
function switchToChangelog() {
  infoTab.value = 'changelog'
  if (!changelogLoaded.value) loadChangelogs()
}

// —— 维护入口：管理员账号+密码验证 ——
const changelogManageVisible = ref(false)
const changelogAuthed = ref(false)
const clAdminUser = ref('')
const clAdminPwd = ref('')
const clAuthError = ref('')
const clAuthLoading = ref(false)
const clManageList = ref<any[]>([])

// 管理接口统一携带管理员凭据
function clCredentialBody(extra: any = {}) {
  return { adminUser: clAdminUser.value.trim(), adminPassword: clAdminPwd.value, ...extra }
}
async function clRequest(url: string, options: RequestInit = {}) {
  const resp = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  return resp.json()
}

function openChangelogManage() {
  changelogManageVisible.value = true
  clAuthError.value = ''
  if (!changelogAuthed.value) {
    clAdminUser.value = ''
    clAdminPwd.value = ''
  }
}
async function authChangelogManage() {
  if (!clAdminUser.value.trim() || !clAdminPwd.value) {
    clAuthError.value = '请输入管理员账号和密码'
    return
  }
  clAuthLoading.value = true
  clAuthError.value = ''
  try {
    // 用 list 接口做验证：账号密码正确才返回数据
    const json = await clRequest('/api/public/changelog-manage/list', {
      method: 'POST', body: JSON.stringify(clCredentialBody()),
    })
    if (json.success) {
      changelogAuthed.value = true
      clManageList.value = json.data || []
      ElMessage.success('验证通过')
    } else {
      clAuthError.value = json.message || '验证失败'
    }
  } catch (e) {
    clAuthError.value = '验证失败，请稍后重试'
  } finally {
    clAuthLoading.value = false
  }
}

// —— 编辑 / 新增 / 保存 / 删除 ——
const clEditVisible = ref(false)
const clSaveLoading = ref(false)
const clEditForm = ref<any>({ id: null, version: '', title: '', change_type: '优化', publish_date: '', content: '', is_top: false, is_published: true })
function openClEdit(item: any) {
  clEditForm.value = item
    ? { id: item.id, version: item.version || '', title: item.title || '', change_type: item.change_type || '优化', publish_date: item.publish_date || '', content: item.content || '', is_top: !!item.is_top, is_published: !!item.is_published }
    : { id: null, version: appStatus.value.version || '', title: '', change_type: '优化', publish_date: new Date().toISOString().slice(0, 10), content: '', is_top: false, is_published: true }
  clEditVisible.value = true
}
async function saveClItem() {
  if (!clEditForm.value.version.trim()) { ElMessage.warning('请填写版本号'); return }
  clSaveLoading.value = true
  try {
    const body = clCredentialBody({
      version: clEditForm.value.version.trim(),
      title: clEditForm.value.title,
      change_type: clEditForm.value.change_type,
      publish_date: clEditForm.value.publish_date,
      content: clEditForm.value.content,
      is_top: clEditForm.value.is_top,
      is_published: clEditForm.value.is_published,
    })
    const isEdit = !!clEditForm.value.id
    const json = await clRequest(
      isEdit ? `/api/public/changelog-manage/${clEditForm.value.id}` : '/api/public/changelog-manage',
      { method: isEdit ? 'PUT' : 'POST', body: JSON.stringify(body) }
    )
    if (json.success) {
      ElMessage.success(isEdit ? '已更新' : '已新增')
      clEditVisible.value = false
      // 刷新管理列表 + 公开列表
      const list = await clRequest('/api/public/changelog-manage/list', { method: 'POST', body: JSON.stringify(clCredentialBody()) })
      if (list.success) clManageList.value = list.data || []
      await loadChangelogs()
    } else {
      ElMessage.error(json.message || '保存失败')
    }
  } catch (e) {
    ElMessage.error('保存失败，请稍后重试')
  } finally {
    clSaveLoading.value = false
  }
}
async function deleteClItem(item: any) {
  try {
    await ElMessageBox.confirm(`确认删除 ${item.version} 这条更新日志？`, '提示', { type: 'warning' })
    const json = await clRequest(`/api/public/changelog-manage/${item.id}`, {
      method: 'DELETE', body: JSON.stringify(clCredentialBody()),
    })
    if (json.success) {
      ElMessage.success('已删除')
      const list = await clRequest('/api/public/changelog-manage/list', { method: 'POST', body: JSON.stringify(clCredentialBody()) })
      if (list.success) clManageList.value = list.data || []
      await loadChangelogs()
    } else {
      ElMessage.error(json.message || '删除失败')
    }
  } catch (e) { /* 用户取消 */ }
}

const todayText = (() => {
  const d = new Date()
  const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()]
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${week}`
})()

function fmtDate(v: any) {
  if (!v) return ''
  return String(v).replace('T', ' ').slice(0, 10)
}

/* ===== 公告排序与滚动播报（跑马灯） ===== */
/**
 * 置顶优先 + 发布时间倒序：置顶公告恒在最前。
 * pinned：置顶公告，固定顶部不参与滚动；rest：其余公告，多于阈值才跑马灯。
 */
const sortedAnn = computed(() => {
  const arr = [...(announcements.value || [])]
  arr.sort((a: any, b: any) => {
    const ta = a?.isTop ? 1 : 0
    const tb = b?.isTop ? 1 : 0
    if (ta !== tb) return tb - ta
    const t = (v: any) => new Date(String(v?.publishAt || 0).replace(' ', 'T')).getTime() || 0
    return t(b) - t(a)
  })
  return arr
})
const pinned = computed(() => sortedAnn.value.filter((a: any) => a?.isTop))
const rest = computed(() => sortedAnn.value.filter((a: any) => !a?.isTop))

const MARQUEE_THRESHOLD = 4
const marqueeOn = computed(() => rest.value.length > MARQUEE_THRESHOLD)
/** 其余列表复制一份尾接，配合 translateY(-50%) 实现无缝循环 */
const restTrack = computed(() =>
  marqueeOn.value ? [...rest.value, ...rest.value] : rest.value
)
/** 时长随条数增长：每条约 4 秒，滚动速度恒定不因条数忽快忽慢 */
const marqueeStyle = computed(() => ({
  animationDuration: `${Math.max(16, rest.value.length * 4)}s`,
}))

/* ===== 紧急程度视觉化：优先取管理端设置的 priority，缺省按标题/分类关键字推断 ===== */
const URGENT_RE = /紧急|安全|漏洞|补丁|故障|停服|中断|事故|风险|断电|宕机|严重|红色预警/i
const WARN_RE = /维护|升级|停机|检修|迁移|变更|调整|注意|提醒|限流|整改|排查/i
function levelOf(a: any) {
  const p = String(a?.priority || '')
  if (p === '紧急') return 'urgent'
  if (p === '重要') return 'warn'
  if (p === '普通') return 'info'
  const text = `${a?.title || ''} ${a?.category || ''}`
  if (URGENT_RE.test(text)) return 'urgent'
  if (WARN_RE.test(text)) return 'warn'
  return 'info'
}
const LEVEL_TEXT: Record<string, string> = { urgent: '紧急', warn: '重要', info: '普通' }
const levelText = (lv: string) => LEVEL_TEXT[lv] || '普通'

/** 背景粒子：一次性生成固定参数（伪随机种子），避免每次渲染跳动 */
const bgDots = Array.from({ length: 22 }, (_, i) => {
  const seed = (n: number) => {
    const v = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453
    return v - Math.floor(v)
  }
  const size = 2 + Math.round(seed(1) * 3)
  return {
    left: (seed(2) * 100).toFixed(2) + '%',
    top: (seed(3) * 100).toFixed(2) + '%',
    width: size + 'px',
    height: size + 'px',
    opacity: (0.18 + seed(6) * 0.4).toFixed(2),
    animationDuration: (22 + seed(4) * 26).toFixed(1) + 's',
    animationDelay: (-seed(5) * 45).toFixed(1) + 's',
  }
})

function extOf(f: any) {
  return (f?.ext || '').toUpperCase() || '文件'
}
function windowOpen(url: string) {
  if (url) window.open(url, '_blank')
}

function isRecent(a: any) {
  if (!a?.publishAt) return false
  const t = new Date(String(a.publishAt).replace(' ', 'T')).getTime()
  if (Number.isNaN(t)) return false
  return Date.now() - t < 7 * 24 * 3600 * 1000
}

/* ===== 假期倒计时：从后端公开接口读取（server/config/holidays.json 维护），前端内置兜底 ===== */
// 兜底表：仅当接口不可用时使用；正常情况下由 /api/public/holidays 覆盖为服务端配置
const FALLBACK_HOLIDAYS = [
  { name: '中秋国庆假期', start: '2026-09-25', end: '2026-10-07' },
  { name: '元旦假期', start: '2027-01-01', end: '2027-01-03' },
  { name: '春节假期', start: '2027-02-05', end: '2027-02-13' },
]
const holidays = ref<{ name: string; start: string; end: string }[]>([...FALLBACK_HOLIDAYS])
const DAY_MS = 24 * 3600 * 1000
function dayStart(v: string) {
  const [y, m, d] = String(v).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}
const holidayTip = computed<{ label: string; value: string } | null>(() => {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  for (const h of holidays.value) {
    const s = dayStart(h.start)
    const e = dayStart(h.end)
    // 假期进行中
    if (today.getTime() >= s.getTime() && today.getTime() <= e.getTime()) {
      const left = Math.round((e.getTime() - today.getTime()) / DAY_MS) + 1
      return { label: `${h.name}进行中`, value: `剩余 ${left} 天` }
    }
    // 下一个未开始的假期
    if (today.getTime() < s.getTime()) {
      const days = Math.round((s.getTime() - today.getTime()) / DAY_MS)
      return { label: `距离${h.name}`, value: days <= 0 ? '就是今天' : `还有 ${days} 天` }
    }
  }
  return null
})

// 合并展示：节日/节气 + 假期倒计时（一行内用 · 分隔，替代原独立假期条）
const dayTips = computed(() => {
  const parts: string[] = []
  if (festivalTip.value) parts.push(festivalTip.value)
  const h = holidayTip.value
  if (h) parts.push(`${h.label.replace(/^距离/, '')} ${h.value}`)
  return parts.join(' · ')
})

/** 登录页为未登录态：读取免鉴权公开公告接口 */
async function loadPublicData() {
  try {
    const resp = await fetch('/api/public/announcements?limit=8', { cache: 'no-store' })
    const json = await resp.json()
    if (json.success) {
      announcements.value = json.data || []
    }
  } catch (e) { /* 公开接口异常不影响登录 */ }
}

/** 假期倒计时：读取后端公开配置，失败则保留内置兜底表 */
async function loadHolidays() {
  try {
    const resp = await fetch('/api/public/holidays', { cache: 'no-store' })
    const json = await resp.json()
    if (json.success && Array.isArray(json.data) && json.data.length) {
      holidays.value = json.data
    }
  } catch (e) { /* 接口异常时保留内置兜底，不影响登录页 */ }
}

async function openAnnouncement(a: any) {
  activeAnnounce.value = a
  announceDetail.value = ''
  // 点开公告即记名：取登录页已填用户名框的值（未登录态也可记名，无需 token）
  const readerName = String(loginForm.username || '').trim()
  if (readerName && a?.id) {
    // 先记名再打开弹窗，保证展开名单时已含本人；失败也不阻断
    try {
      await fetch(`/api/public/announcements/${a.id}/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: readerName }),
      })
    } catch (e) { /* 记名失败不阻断正文阅读 */ }
  } else if (!readerName) {
    ElMessage.info('如需计入已读名单，请先在登录框填写姓名')
  }
  announceVisible.value = true
  try {
    const resp = await fetch(`/api/public/announcements/${a.id}`)
    const json = await resp.json()
    if (json.success && json.data) {
      announceDetail.value = json.data.content || ''
      activeAnnounce.value = { ...a, ...json.data }
    }
  } catch (e) { /* 详情失败则仅展示摘要 */ }
}

const loginForm = reactive({
  username: '',
  password: '',
  captcha: ''
})

const captchaToken = ref('')
const captchaImage = ref('')

// 服务端验证码：向后端 /api/captcha 取一次性 token + SVG 图片；失败时显示占位可重试
const generateCaptcha = async () => {
  try {
    const resp = await fetch('/api/captcha', { cache: 'no-store' })
    const json = await resp.json()
    if (json.success && json.svg) {
      captchaImage.value = json.svg
      captchaToken.value = json.token
    } else {
      captchaImage.value = ''
      captchaToken.value = ''
    }
  } catch (e) {
    captchaImage.value = ''
    captchaToken.value = ''
  }
}

// 校验时机：输入过程不触发（validate-event=false），仅在点击登录时统一校验
const loginRules = {
  username: [
    { required: true, message: softenValidation('请输入用户名'), trigger: ['blur', 'change'] }
  ],
  password: [
    { required: true, message: softenValidation('请输入密码'), trigger: ['blur', 'change'] }
  ],
  captcha: [
    { required: true, message: softenValidation('请输入验证码'), trigger: ['blur', 'change'] }
  ]
}

// 回车提交：中文输入法选字过程中的回车不算确认（isComposing / keyCode 229），避免误登录
function handleEnter(e: KeyboardEvent) {
  if ((e as any).isComposing || e.keyCode === 229) return
  if (loading.value) return
  handleLogin()
}

const handleLogin = async () => {
  if (loading.value) return
  try {
    // 提交时才触发表单校验，红字提示不会在输入前出现
    const valid = await loginFormRef.value?.validate().catch(() => false)
    if (!valid) return

    // 调用实际的API（携带服务端验证码 token，一次性）
    const response = await login(loginForm.username, loginForm.password, loginForm.captcha, captchaToken.value);

    if (response.success && response.user) {
      const user = response.user;

      localStorage.setItem('token', response.token || `session-${user.id}-${Date.now()}`)
      localStorage.setItem('userId', user.id.toString())
      localStorage.setItem('username', user.username)
      // 等保口令有效期：记录最近改密时间与有效期，供系统内到期前提醒实时计算
      const pwdStatus = response.passwordStatus || user.passwordStatus || {}
      localStorage.setItem('passwordChangedAt', user.password_changed_at || '')
      localStorage.setItem('passwordMaxAgeDays', String(pwdStatus.maxAgeDays || 90))
      localStorage.setItem('passwordWarnDays', String(pwdStatus.warnDays || 5))

      // 立即按新账号刷新通知（弹窗助手/消息中心角标），避免残留上一账号的未读数
      notificationStore.load()
      notificationStore.startPolling()

      // 存储用户角色信息
      let role = 'employee'
      if (user.roleName) {
        role = user.roleName
      } else if (user.username === 'admin' || user.username === '管理员') {
        role = 'admin'
      } else if (user.username === '总经理' || user.position === '总经理') {
        role = '总经理'
      }
      localStorage.setItem('role', role)

      // 存储完整的用户信息（用于协同申请等模块）
      const userInfo = {
        id: user.id,
        name: user.name || user.username,
        username: user.username,
        role: role,
        roles: [role],
        department: user.department || '',
        position: user.position || '',
        avatar: user.avatar || ''
      }
      localStorage.setItem('user', JSON.stringify(userInfo))

      // 存储用户权限信息 - 使用API返回的权限数据，无权限则为空数组
      localStorage.setItem('permissions', JSON.stringify(user.permissions || []))
      if (user.buttonPermissions) {
        localStorage.setItem('buttonPermissions', JSON.stringify(user.buttonPermissions))
      }

      // 建立 Socket 连接，维持单设备登录
      reinitSocket()
      // E8: 启用会话空闲超时检测
      startIdleDetector()

      // 首次登录强制改密：新账号/被重置密码的账号登录后先到改密页，改密成功才可进入系统
      if (response.mustChangePassword || user.mustChangePassword) {
        localStorage.setItem('mustChangePassword', '1')
        router.push('/change-password')
      } else {
        localStorage.removeItem('mustChangePassword')
        router.push('/');
      }
    } else {
      // 登录失败：验证码 token 已一次性消费，刷新并重输
      ElMessage.error(response.message || '用户名或密码错误');
      loginForm.captcha = '';
      generateCaptcha();
    }
  } catch (error: any) {
    // 提取后端返回的具体错误信息（如 429 限流提示、验证码错误等），避免被统一文案掩盖
    const msg = error?.response?.data?.message
    ElMessage.error(msg || '登录失败，请重试')
    loginForm.captcha = '';
    generateCaptcha();
  }
}

// 组件挂载时初始化
onMounted(() => {
  generateCaptcha();
  // 登录页左侧面板数据：动态公告（免鉴权公开接口）
  loadPublicData();
  // 假期倒计时配置（免鉴权公开接口，失败有兜底）
  loadHolidays();
  // 真实健康状态 + 天气（免鉴权公开接口）
  loadHealth();
  loadWeather();
  loadAdminContact();
  // E8: 若是因空闲超时被登出，提示用户
  const urlParams = new URLSearchParams(window.location.search)
  if (urlParams.get('reason') === 'idle') {
    ElMessage.warning('长时间未操作，已自动退出登录，请重新登录')
    // 清除 URL 中的原因参数
    urlParams.delete('reason')
    const qs = urlParams.toString()
    window.history.replaceState({}, '', qs ? '/login?' + qs : '/login')
  }
  // 检查是否已有token，如果有则跳转到首页
  const token = localStorage.getItem('token');
  if (token) {
    router.push('/');
  }
})
</script>

<style scoped src="../assets/login.css"></style>
