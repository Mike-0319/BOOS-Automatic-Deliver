<template>
  <div class="settings-view">
    <!-- 延迟设置 -->
    <div class="section">
      <div class="section-title">⏱ 操作延迟</div>
      <div style="font-size: 12px; color: #888; margin-bottom: 10px;">
        调整操作间的随机延迟，避免被检测
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="label">最小延迟 (ms)</label>
          <input
            class="input"
            type="number"
            v-model.number="settings.minDelay"
            min="1000"
            max="30000"
            step="500"
          >
        </div>
        <div class="form-group">
          <label class="label">最大延迟 (ms)</label>
          <input
            class="input"
            type="number"
            v-model.number="settings.maxDelay"
            min="1000"
            max="60000"
            step="500"
          >
        </div>
      </div>

      <div class="form-group">
        <label class="label">翻页延迟 (ms)</label>
        <input
          class="input"
          type="number"
          v-model.number="settings.pageDelay"
          min="2000"
          max="30000"
          step="1000"
        >
      </div>
    </div>

    <!-- 每日限额 -->
    <div class="section">
      <div class="section-title">📊 投递限额</div>
      <div class="form-group">
        <label class="label">每日投递上限</label>
        <input
          class="input"
          type="number"
          v-model.number="status.dailyLimit"
          min="1"
          max="150"
        >
        <div style="font-size: 11px; color: #999; margin-top: 4px;">
          BOSS直聘每日最多150次招呼
        </div>
      </div>
    </div>

    <!-- 聊天设置 -->
    <div class="section">
      <div class="section-title">💬 聊天自动设置</div>

      <div class="form-group" style="display: flex; align-items: center; gap: 8px;">
        <input type="checkbox" id="autoSendGreeting" v-model="chatSettings.autoSendGreeting">
        <label for="autoSendGreeting" style="cursor: pointer;">自动发送招呼语</label>
      </div>

      <div class="form-group" style="display: flex; align-items: center; gap: 8px;">
        <input type="checkbox" id="autoSendResumeImg" v-model="chatSettings.autoSendResumeImg">
        <label for="autoSendResumeImg" style="cursor: pointer;">自动发送简历截图</label>
      </div>

      <div class="form-group" style="display: flex; align-items: center; gap: 8px;">
        <input type="checkbox" id="autoSendAttached" v-model="chatSettings.autoSendAttachedResume">
        <label for="autoSendAttached" style="cursor: pointer;">自动发送附件简历</label>
      </div>
    </div>

    <!-- 聊天监听 -->
    <div class="section">
      <div class="section-title">👁 聊天监听</div>
      <div style="display: flex; gap: 8px;">
        <button
          class="btn btn-primary"
          @click="toggleChatListener"
        >
          {{ chatSettings.autoListen ? '⏸ 停止监听' : '▶ 开启监听' }}
        </button>
      </div>
      <div style="font-size: 12px; color: #888; margin-top: 6px;">
        开启后，插件会自动监听聊天页面的新消息并执行自动发送
      </div>
    </div>

    <!-- 日志管理 -->
    <div class="section">
      <div class="section-title">📋 日志管理</div>
      <div style="display: flex; gap: 8px;">
        <button class="btn btn-secondary" @click="viewLogs">查看日志 ({{ logCount }})</button>
        <button class="btn btn-danger btn-sm" @click="clearLogs">清空日志</button>
      </div>
    </div>

    <!-- 保存 -->
    <div style="padding: 10px 0; border-top: 1px solid #eee; margin-top: 10px;">
      <button class="btn btn-primary" style="width: 100%;" @click="saveAll">
        💾 保存设置
      </button>
    </div>

    <!-- 日志弹窗 -->
    <div v-if="showLogs" class="modal-overlay" @click.self="showLogs = false">
      <div class="modal" style="width: 380px; max-height: 400px;">
        <div class="modal-title">📋 运行日志</div>
        <div style="max-height: 300px; overflow-y: auto; font-size: 11px; font-family: monospace;">
          <div
            v-for="(log, i) in logs"
            :key="i"
            style="padding: 3px 0; border-bottom: 1px solid #f5f5f5;"
          >
            <span style="color: #999;">{{ log.timeStr }}</span>
            <span :style="{ color: logColor(log.type) }">{{ log.message }}</span>
          </div>
          <div v-if="logs.length === 0" style="text-align: center; padding: 20px; color: #999;">
            暂无日志
          </div>
        </div>
        <div class="modal-actions" style="margin-top: 10px;">
          <button class="btn btn-secondary" @click="showLogs = false">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { getStorage, setStorage, clearLogs as clearStorageLogs } from '../../shared/storage.js'
import { MSG_TYPES } from '../../shared/constants.js'

const emit = defineEmits(['save'])

const settings = reactive({
  minDelay: 3000,
  maxDelay: 8000,
  pageDelay: 5000,
  maxLogs: 500,
})

const status = reactive({
  dailyLimit: 150,
})

const chatSettings = reactive({
  autoListen: false,
  autoSendGreeting: true,
  autoSendResumeImg: true,
  autoSendAttachedResume: true,
})

const logs = ref([])
const logCount = ref(0)
const showLogs = ref(false)

onMounted(async () => {
  const s = await getStorage('settings')
  Object.assign(settings, s)
  const st = await getStorage('status')
  Object.assign(status, st)
  const cs = await getStorage('chatSettings')
  Object.assign(chatSettings, cs)
  const allLogs = await getStorage('logs') || []
  logCount.value = allLogs.length
})

async function saveAll() {
  await setStorage('settings', { ...settings })
  await setStorage('status', { ...(await getStorage('status')), dailyLimit: status.dailyLimit })
  await setStorage('chatSettings', { ...chatSettings })
  alert('设置已保存!')
  emit('save')
}

async function toggleChatListener() {
  const type = chatSettings.autoListen
    ? MSG_TYPES.STOP_CHAT_LISTENER
    : MSG_TYPES.START_CHAT_LISTENER
  chatSettings.autoListen = !chatSettings.autoListen
  await setStorage('chatSettings', { ...chatSettings })
  try {
    chrome.runtime.sendMessage({ type }, () => { void chrome.runtime.lastError })
  } catch (e) {}
  emit('save')
}

async function viewLogs() {
  logs.value = await getStorage('logs') || []
  showLogs.value = true
}

async function clearLogs() {
  if (confirm('确定清空所有日志吗？')) {
    await clearStorageLogs()
    logs.value = []
    logCount.value = 0
  }
}

function logColor(type) {
  const colors = {
    info: '#666',
    success: '#00beab',
    warning: '#ff9800',
    error: '#f44336',
    match: '#2196f3',
  }
  return colors[type] || '#999'
}
</script>
