<template>
  <div class="popup-app">
    <!-- 顶部导航 -->
    <nav class="nav-header">
      <h1>🤖 BOSS自动投递助手</h1>
      <div class="nav-tabs">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          class="nav-tab"
          :class="{ active: currentTab === tab.key }"
          @click="currentTab = tab.key"
        >
          {{ tab.icon }} {{ tab.label }}
        </button>
      </div>
    </nav>

    <!-- 内容区 -->
    <div class="content">
      <TaskManager v-if="currentTab === 'tasks'" @save="onSave" />
      <TemplateManager v-if="currentTab === 'templates'" @save="onSave" />
      <ResumeManager v-if="currentTab === 'resume'" @save="onSave" />
      <SettingsView v-if="currentTab === 'settings'" @save="onSave" />
    </div>

    <!-- 底部启动栏 -->
    <div class="start-bar">
      <div class="start-bar-info">
        <span v-if="status.isRunning" class="status-running">
          ▶ 运行中 | 已投递 {{ status.totalApplied }}/{{ status.dailyLimit }}
        </span>
        <span v-else-if="taskCount === 0" style="color: #999;">
          请先配置搜索任务
        </span>
        <span v-else style="color: #666;">
          {{ taskCount }} 个任务就绪 | 今日 {{ status.totalApplied }}/{{ status.dailyLimit }}
        </span>
      </div>
      <button
        class="btn-start"
        :class="{ 'btn-stop': status.isRunning }"
        @click="toggleAutoApply"
        :disabled="!status.isRunning && taskCount === 0"
      >
        {{ status.isRunning ? '⏹ 停止' : '🚀 开始投递' }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { getStorage, setStorage } from '../shared/storage.js'
import { MSG_TYPES } from '../shared/constants.js'
import TaskManager from './views/TaskManager.vue'
import TemplateManager from './views/TemplateManager.vue'
import ResumeManager from './views/ResumeManager.vue'
import SettingsView from './views/SettingsView.vue'

const tabs = [
  { key: 'tasks', label: '搜索任务', icon: '📋' },
  { key: 'templates', label: '话术模板', icon: '💬' },
  { key: 'resume', label: '简历管理', icon: '📄' },
  { key: 'settings', label: '设置', icon: '⚙️' },
]

const currentTab = ref('tasks')
const taskCount = ref(0)
const status = ref({
  isRunning: false,
  totalApplied: 0,
  dailyLimit: 150,
})

onMounted(async () => {
  const s = await getStorage('status')
  status.value = { ...status.value, ...s }
  const tasks = await getStorage('tasks')
  taskCount.value = (tasks || []).filter(t => !t.disabled).length
})

function onSave() {
  // 刷新任务计数（只计算启用的）
  getStorage('tasks').then(tasks => {
    taskCount.value = (tasks || []).filter(t => !t.disabled).length
  })
  // 通知 background
  try {
    chrome.runtime.sendMessage({ type: MSG_TYPES.CONFIG_UPDATED }, () => {
      void chrome.runtime.lastError
    })
  } catch (e) { void e }
}

async function toggleAutoApply() {
  if (status.value.isRunning) {
    // 停止 — 通知所有 zhipin 标签页
    try {
      chrome.runtime.sendMessage({ type: MSG_TYPES.STOP_AUTO_APPLY }, () => {
        void chrome.runtime.lastError
      })
    } catch (e) { void e }
    status.value.isRunning = false
  } else {
    // 开始
    if (taskCount.value === 0) {
      alert('请先在"搜索任务"中配置至少一个任务')
      return
    }

    // 获取第一个启用的任务的关键词
    const allTasks = await getStorage('tasks')
    const tasks = (allTasks || []).filter(t => !t.disabled)
    if (tasks.length === 0) {
      alert('没有启用的任务')
      return
    }
    const keyword = tasks[0]?.keyword || ''

    // 打开对应搜索页
    const url = keyword
      ? `https://www.zhipin.com/web/geek/job?query=${encodeURIComponent(keyword)}`
      : 'https://www.zhipin.com/web/geek/job'

    chrome.tabs.create({ url })
    status.value.isRunning = true
  }
}
</script>
