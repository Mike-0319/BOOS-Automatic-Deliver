/**
 * Background Service Worker
 * 全局调度中心 - 管理自动投递和聊天监听的状态
 */

import { getStorage, setStorage, appendLog, get } from '../shared/storage.js'
import { MSG_TYPES, URL_PATTERNS } from '../shared/constants.js'
import { onMessage, broadcastToTabs } from '../shared/messenger.js'

// ========== 状态管理 ==========
let autoApplyState = {
  isRunning: false,
  isPaused: false,
  currentTaskIndex: -1,
  currentPage: 1,
}

// ========== 消息处理 ==========
onMessage(async (type, data, sender) => {
  switch (type) {
    // --- 自动投递控制 ---
    case MSG_TYPES.START_AUTO_APPLY:
      return handleStartAutoApply(data)

    case MSG_TYPES.STOP_AUTO_APPLY:
      return handleStopAutoApply()

    case MSG_TYPES.PAUSE_AUTO_APPLY:
      return handlePauseAutoApply()

    case MSG_TYPES.RESUME_AUTO_APPLY:
      return handleResumeAutoApply()

    // --- 状态查询 ---
    case MSG_TYPES.GET_STATUS:
      return handleGetStatus()

    case MSG_TYPES.STATUS_UPDATE:
      return handleStatusUpdate(data)

    // --- 日志 ---
    case MSG_TYPES.APPEND_LOG:
      await appendLog(data)
      // 广播日志更新到 popup
      broadcastToTabs(null, MSG_TYPES.APPEND_LOG, data)
      return { success: true }

    case MSG_TYPES.GET_LOGS:
      return await getStorage('logs')

    // --- 聊天监听 ---
    case MSG_TYPES.START_CHAT_LISTENER:
      return handleStartChatListener()

    case MSG_TYPES.STOP_CHAT_LISTENER:
      return handleStopChatListener()

    // --- 配置变更 ---
    case MSG_TYPES.CONFIG_UPDATED:
      return handleConfigUpdated(data)

    // --- 任务完成 ---
    case MSG_TYPES.TASK_COMPLETED:
      return handleTaskCompleted(data)

    case MSG_TYPES.ALL_TASKS_COMPLETED:
      return handleAllTasksCompleted()

    default:
      return { error: `Unknown message type: ${type}` }
  }
})

// ========== 自动投递控制 ==========

async function handleStartAutoApply() {
  const status = await getStorage('status')
  const tasks = await getStorage('tasks')

  if (!tasks || tasks.length === 0) {
    return { success: false, error: '没有配置搜索任务' }
  }

  autoApplyState = {
    isRunning: true,
    isPaused: false,
    currentTaskIndex: status.currentTaskIndex >= 0 ? status.currentTaskIndex : 0,
    currentPage: 1,
  }

  await setStorage('status', {
    ...status,
    isRunning: true,
    currentTaskIndex: autoApplyState.currentTaskIndex,
    currentPage: 1,
  })

  await appendLog({ type: 'info', message: '🚀 开始自动投递' })

  // 通知搜索页Content Script开始工作
  await broadcastToTabs(
    '*://*.zhipin.com/web/geek/job*',
    MSG_TYPES.START_AUTO_APPLY,
    {
      task: tasks[autoApplyState.currentTaskIndex],
      taskIndex: autoApplyState.currentTaskIndex,
      page: 1
    }
  )

  return { success: true }
}

async function handleStopAutoApply() {
  autoApplyState.isRunning = false
  autoApplyState.isPaused = false

  const status = await getStorage('status')
  await setStorage('status', { ...status, isRunning: false })

  await appendLog({ type: 'info', message: '⏹ 自动投递已停止' })

  // 通知Content Script停止
  await broadcastToTabs('*://*.zhipin.com/*', MSG_TYPES.STOP_AUTO_APPLY)

  return { success: true }
}

async function handlePauseAutoApply() {
  autoApplyState.isPaused = true

  const status = await getStorage('status')
  await setStorage('status', { ...status, isPaused: true })

  await appendLog({ type: 'info', message: '⏸ 自动投递已暂停' })

  return { success: true }
}

async function handleResumeAutoApply() {
  autoApplyState.isPaused = false

  const status = await getStorage('status')
  await setStorage('status', { ...status, isPaused: false })

  await appendLog({ type: 'info', message: '▶️ 自动投递已恢复' })

  // 通知Content Script恢复
  const tasks = await getStorage('tasks')
  await broadcastToTabs(
    '*://*.zhipin.com/web/geek/job*',
    MSG_TYPES.RESUME_AUTO_APPLY,
    { task: tasks[autoApplyState.currentTaskIndex] }
  )

  return { success: true }
}

// ========== 状态管理 ==========

async function handleGetStatus() {
  const status = await getStorage('status')
  return {
    ...status,
    ...autoApplyState
  }
}

async function handleStatusUpdate(data) {
  const status = await getStorage('status')
  await setStorage('status', { ...status, ...data })
  return { success: true }
}

// ========== 聊天监听 ==========

async function handleStartChatListener() {
  const chatSettings = await getStorage('chatSettings')
  await setStorage('chatSettings', { ...chatSettings, autoListen: true })

  // 通知聊天Content Script
  await broadcastToTabs(
    '*://*.zhipin.com/web/geek/chat*',
    MSG_TYPES.START_CHAT_LISTENER
  )

  await appendLog({ type: 'info', message: '💬 聊天自动监听已开启' })
  return { success: true }
}

async function handleStopChatListener() {
  const chatSettings = await getStorage('chatSettings')
  await setStorage('chatSettings', { ...chatSettings, autoListen: false })

  await broadcastToTabs(
    '*://*.zhipin.com/web/geek/chat*',
    MSG_TYPES.STOP_CHAT_LISTENER
  )

  await appendLog({ type: 'info', message: '💬 聊天自动监听已关闭' })
  return { success: true }
}

// ========== 任务完成处理 ==========

async function handleTaskCompleted({ taskIndex }) {
  const tasks = await getStorage('tasks')
  const status = await getStorage('status')

  await appendLog({
    type: 'success',
    message: `✅ 任务 "${tasks[taskIndex]?.name || '未命名'}" 已完成`
  })

  // 检查是否还有下一个任务
  if (taskIndex + 1 < tasks.length) {
    // 自动开始下一个任务
    autoApplyState.currentTaskIndex = taskIndex + 1
    await setStorage('status', {
      ...status,
      currentTaskIndex: taskIndex + 1,
      currentPage: 1,
      taskApplied: 0,
      taskSkipped: 0,
    })

    await appendLog({
      type: 'info',
      message: `📋 自动切换到任务 "${tasks[taskIndex + 1]?.name || '未命名'}"`
    })

    // 通知搜索页开始新任务
    await broadcastToTabs(
      '*://*.zhipin.com/web/geek/job*',
      MSG_TYPES.START_AUTO_APPLY,
      {
        task: tasks[taskIndex + 1],
        taskIndex: taskIndex + 1,
        page: 1
      }
    )
  } else {
    // 所有任务完成
    handleAllTasksCompleted()
  }

  return { success: true }
}

async function handleAllTasksCompleted() {
  autoApplyState.isRunning = false
  autoApplyState.currentTaskIndex = -1

  const status = await getStorage('status')
  await setStorage('status', {
    ...status,
    isRunning: false,
    currentTaskIndex: -1,
  })

  await appendLog({
    type: 'success',
    message: `🎉 所有任务已完成！今日共投递 ${status.totalApplied} 次`
  })

  return { success: true }
}

// ========== 配置变更 ==========

async function handleConfigUpdated({ section }) {
  // 通知所有Content Script配置已更新
  await broadcastToTabs(
    '*://*.zhipin.com/*',
    MSG_TYPES.CONFIG_UPDATED,
    { section }
  )
  return { success: true }
}

// ========== 定时检查 ==========

// 每天凌晨重置计数器
chrome.alarms.create('resetDaily', {
  periodInMinutes: 60 // 每小时检查一次
})

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'resetDaily') {
    const now = new Date()
    if (now.getHours() === 0) {
      const status = await getStorage('status')
      await setStorage('status', {
        ...status,
        totalApplied: 0,
        taskApplied: 0,
        taskSkipped: 0,
      })
      await appendLog({ type: 'info', message: '🔄 每日计数器已重置' })
    }
  }
})

// ========== Service Worker 初始化 ==========
console.log('[BOSS助手] Background service worker loaded')
