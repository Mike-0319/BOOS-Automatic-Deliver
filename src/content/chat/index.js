/**
 * Content Script - 聊天页自动监听
 * 注入到 zhipin.com/web/geek/chat* 页面
 * 
 * 核心功能：
 * 1. 监听新消息/新会话
 * 2. 自动发送招呼语（从多模板选择）
 * 3. 自动发送简历截图
 * 4. 自动发送附件简历（选择预设的简历）
 */

import { getStorage, setStorage } from '../../shared/storage.js'
import { MSG_TYPES, SELECTORS } from '../../shared/constants.js'
import {
  randomDelay, delay, waitForElement, findElement,
  simulateClick, simulateInput, simulateContentEditableInput,
  isBlocked
} from '../../shared/humanizer.js'
import { sendMessage, onMessage } from '../../shared/messenger.js'

// ========== 状态 ==========
let state = {
  isListening: false,
  processedConversations: new Set(), // 已处理的会话ID
  observer: null,
  processing: false,
  lastSeenContact: null, // 上次已知的最新联系人文本
}

// 从持久化存储加载已发送记录（只保留最新 5 条）
async function loadSentRecords() {
  const records = await getStorage('chatSentRecords') || {}
  const convIds = Object.keys(records)
  // 超过 5 条时，按时间排序删除最旧的
  if (convIds.length > 5) {
    convIds.sort((a, b) => {
      const latestA = Math.max(...Object.values(records[a]))
      const latestB = Math.max(...Object.values(records[b]))
      return latestB - latestA
    })
    for (const id of convIds.slice(5)) {
      delete records[id]
    }
    await setStorage('chatSentRecords', records)
  }
  state.sentRecords = records
}

// 保存发送记录到持久化存储
async function saveSentRecord(convId, type) {
  if (!state.sentRecords[convId]) state.sentRecords[convId] = {}
  state.sentRecords[convId][type] = Date.now()
  await setStorage('chatSentRecords', state.sentRecords)
}

// 检查是否已发送过
function hasSent(convId, type) {
  return !!state.sentRecords[convId]?.[type]
}

// ========== 消息监听 ==========
onMessage(async (type, data) => {
  switch (type) {
    case MSG_TYPES.START_CHAT_LISTENER:
      state.isListening = true
      startChatListener()
      return { success: true }

    case MSG_TYPES.STOP_CHAT_LISTENER:
      state.isListening = false
      stopChatListener()
      return { success: true }

    case MSG_TYPES.GET_STATUS:
      return { isListening: state.isListening }
  }
})

// ========== 聊天监听核心 ==========

function startChatListener() {
  appendLog({ type: 'info', message: '💬 聊天自动监听已启动' })

  // 启动MutationObserver监听聊天列表变化
  observeChatList()

  // 启动定时扫描
  startPeriodicScan()
}

function stopChatListener() {
  appendLog({ type: 'info', message: '💬 聊天自动监听已停止' })

  if (state.observer) {
    state.observer.disconnect()
    state.observer = null
  }
}

function observeChatList() {
  // 用多种方式查找聊天列表
  waitForChatList(15000).then(list => {
    if (!list) {
      appendLog({ type: 'warning', message: '⚠️ 未找到聊天列表，页面可能未完全加载' })
      return
    }

    state.observer = new MutationObserver((mutations) => {
      if (!state.isListening) return
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1 && node.matches?.('[class*="chat-item"]')) {
            handleNewConversation(node)
          }
        }
      }
    })

    state.observer.observe(list, { childList: true, subtree: true })
    appendLog({ type: 'success', message: '✅ 聊天列表监听已绑定' })
  })
}

function waitForChatList(timeout) {
  return new Promise((resolve) => {
    const startTime = Date.now()
    const check = () => {
      // 方法1: 标准选择器
      let list = findElement(SELECTORS.chatConversationList)
      // 方法2: 查找包含"全部"/"未读"文本的容器（聊天标签栏旁边就是列表）
      if (!list) {
        list = document.querySelector('[class*="chat-list"]')
          || document.querySelector('[class*="conversation"]')
          || document.querySelector('[class*="session-list"]')
          || document.querySelector('[class*="msg-list"]')
      }
      // 方法3: 最宽泛 - 找包含多个子项的列表容器
      if (!list) {
        const items = document.querySelectorAll('[class*="chat-item"], [class*="conversation-item"]')
        if (items.length > 0) {
          list = items[0].parentElement
        }
      }
      if (list) { resolve(list); return }
      if (Date.now() - startTime > timeout) { resolve(null); return }
      setTimeout(check, 1000)
    }
    check()
  })
}

function startPeriodicScan() {
  // 每10秒扫描一次未读消息
  setInterval(async () => {
    if (!state.isListening) return

    try {
      await scanUnreadConversations()
    } catch (err) {
      console.error('[BOSS助手] 扫描出错:', err)
    }
  }, 10000)
}

// ========== 扫描未读会话 ==========

async function scanUnreadConversations() {
  const chatItems = document.querySelectorAll('[class*="chat-item"]')
  if (!chatItems.length) return

  for (const item of chatItems) {
    if (!state.isListening) return

    // 检查是否有未读标记
    const unreadBadge = item.querySelector('[class*="unread"], [class*="badge"]')
    if (!unreadBadge) continue

    // 获取会话ID（用于去重）
    const conversationId = item.getAttribute('data-id') ||
      item.querySelector('[class*="name"]')?.textContent?.trim() || 'unknown'

    if (state.processedConversations.has(conversationId)) continue

    await handleNewConversation(item)
    state.processedConversations.add(conversationId)
  }
}

// ========== 处理新会话 ==========

async function handleNewConversation(chatItem) {
  if (!state.isListening) return

  // 获取会话信息
  const conversationData = extractConversationData(chatItem)
  await appendLog({
    type: 'info',
    message: `📨 检测到新会话: ${conversationData.name || '未知'}`
  })

  // 点击进入该会话
  simulateClick(chatItem)
  await randomDelay(1500, 3000)

  if (isBlocked()) {
    await appendLog({ type: 'error', message: '⚠️ 检测到验证，请手动处理' })
    return
  }

  // 执行自动发送流程
  await autoSendInChat(conversationData)
}

function extractConversationData(chatItem) {
  const name = chatItem.querySelector('[class*="name"]')?.textContent?.trim() || ''
  const lastMessage = chatItem.querySelector('[class*="text"], [class*="msg"]')?.textContent?.trim() || ''
  return { name, lastMessage }
}

// ========== 在聊天中自动发送 ==========

async function autoSendInChat(conversationData) {
  const convId = conversationData.name || 'current'
  if (state.processedConversations.has(convId)) {
    return
  }

  const chatSettings = await getStorage('chatSettings')
  await appendLog({ type: 'info', message: `💬 检查会话: ${convId}` })

  // 注意：每次检查前都重新查询 DOM，避免引用过期

  // 1. 检查并发送招呼语
  if (chatSettings.autoSendGreeting) {
    const templates = await getStorage('templates')
    const defaultTemplateId = await getStorage('defaultTemplateId')
    const template = templates?.find(t => t.id === defaultTemplateId) || templates?.[0]
    const greetingContent = template?.content || ''

    // 重新查询右侧面板
    const rp1 = document.querySelector('[class*="chat-main"]') ||
      document.querySelector('[class*="message-list"]') ||
      document.querySelector('[class*="chat-content"]')
    // 用完整模板内容做精确匹配（不截取子串，避免和 BOSS 默认招呼语混淆）
    const hasPluginGreeting = greetingContent && greetingContent.length > 5 &&
      (rp1?.textContent || '').includes(greetingContent)

    if (hasPluginGreeting) {
      await appendLog({ type: 'info', message: '⏭ 招呼语已发送' })
    } else {
      const sent = await sendGreeting()
      if (sent) {
        await appendLog({ type: 'success', message: '✅ 招呼语已发送' })
        await randomDelay(2500, 3500) // 等待 DOM 更新
      }
    }
  }

  // 2. 检查并发送简历截图
  if (chatSettings.autoSendResumeImg) {
    const alreadySent = hasSent(convId, 'resumeImg')
    if (alreadySent) {
      await appendLog({ type: 'info', message: '⏭ 简历截图已发送' })
    } else {
      const sent = await sendResumeImage()
      if (sent) {
        await saveSentRecord(convId, 'resumeImg')
        await randomDelay(2500, 3500)
      }
    }
  }

  // 3. 检查并发送附件简历
  if (chatSettings.autoSendAttachedResume) {
    const alreadySent = hasSent(convId, 'attachedResume')
    if (alreadySent) {
      await appendLog({ type: 'info', message: '⏭ 附件简历已发送' })
    } else {
      const sendResumeBtn = findSendResumeBtn()
      if (!sendResumeBtn) {
        await appendLog({ type: 'info', message: '⏭ 未找到发简历按钮' })
      } else {
        const btnParent = sendResumeBtn.closest('[class*="tool"], [class*="action"], [class*="footer"]')
        const tooltipText = btnParent?.textContent || ''
        const needsReply = tooltipText.includes('双方回复') || tooltipText.includes('回复后')

        if (needsReply) {
          await appendLog({ type: 'info', message: '⏭ 发简历按钮暂不可用（需双方回复后才能发送）' })
        } else {
          const sent = await sendAttachedResume()
          if (sent) await saveSentRecord(convId, 'attachedResume')
        }
      }
    }
  }

  state.processedConversations.add(convId)
  await appendLog({ type: 'success', message: `✅ 会话处理完成: ${convId}` })
}

// 查找"发简历"按钮
function findSendResumeBtn() {
  const chatArea = document.querySelector('[class*="chat-input"]') ||
    document.querySelector('[class*="editor"]') ||
    document.querySelector('[class*="chat-footer"]') ||
    document.body

  const allBtns = chatArea.querySelectorAll('button, a, [role="button"], span')
  for (const btn of allBtns) {
    const txt = btn.textContent?.trim() || ''
    if (txt === '发简历' || txt === '发送简历') {
      const rect = btn.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) return btn
    }
  }
  return null
}

// ========== 发送招呼语 ==========

async function sendGreeting() {
  const templates = await getStorage('templates')
  const defaultTemplateId = await getStorage('defaultTemplateId')

  if (!templates || templates.length === 0) {
    await appendLog({ type: 'warning', message: '⏭ 没有配置话术模板' })
    return false
  }

  let template = templates.find(t => t.id === defaultTemplateId) || templates[0]
  if (!template || !template.content) return false

  const content = template.content

  // 等待聊天输入框出现
  const chatInput = await waitForElement([
    '[contenteditable="true"]',
    '.chat-input [contenteditable]',
    '.chat-editor [contenteditable]',
    'div[contenteditable="true"]'
  ], 8000)

  if (!chatInput) {
    await appendLog({ type: 'warning', message: '⏭ 未找到聊天输入框' })
    return false
  }

  // 用 execCommand 输入（兼容 contenteditable div，触发 React 事件）
  chatInput.focus()
  // 先清空
  chatInput.textContent = ''
  document.execCommand('selectAll', false, null)
  document.execCommand('delete', false, null)
  // 插入文本
  document.execCommand('insertText', false, content)
  await randomDelay(300, 600)

  // 验证文本是否真正插入
  const inputText = chatInput.textContent?.trim() || ''
  if (!inputText || inputText.length < 3) {
    // execCommand 失败，尝试直接设置
    chatInput.textContent = content
    chatInput.dispatchEvent(new Event('input', { bubbles: true }))
    await randomDelay(300, 600)
  }

  // 查找发送按钮（不用 offsetParent，用 getBoundingClientRect）
  const allBtns = [...document.querySelectorAll('button, [role="button"], span, div')]
  let sendBtn = null
  for (const el of allBtns) {
    const txt = el.textContent?.trim() || ''
    if (txt === '发送' || txt === 'Send') {
      const rect = el.getBoundingClientRect()
      if (rect.width > 10 && rect.height > 10 && rect.top > -100) {
        sendBtn = el
        break
      }
    }
  }

  if (sendBtn) {
    sendBtn.click()
  } else {
    // 尝试按 Enter 发送
    chatInput.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true
    }))
  }

  await appendLog({ type: 'success', message: `✅ 已发送招呼语: "${content.substring(0, 30)}..."` })
  return true
}

// ========== 发送简历截图 ==========

async function sendResumeImage() {
  const allImages = await getStorage('resumeImages')
  if (!allImages || allImages.length === 0) {
    await appendLog({ type: 'warning', message: '⏭ 没有上传简历截图' })
    return false
  }

  const enabledImages = allImages.filter(img => img.enabled !== false && img.base64)
  if (enabledImages.length === 0) {
    await appendLog({ type: 'warning', message: '⏭ 没有启用的简历截图' })
    return false
  }

  await appendLog({ type: 'info', message: `📤 将发送 ${enabledImages.length} 张简历截图` })

  let successCount = 0
  for (let i = 0; i < enabledImages.length; i++) {
    const image = enabledImages[i]
    try {
      // 查找文件上传入口
      let uploadInput = document.querySelector('input[type="file"]')
      if (!uploadInput) {
        // 尝试点击图片按钮（不用 offsetParent）
        const allEls = [...document.querySelectorAll('[class*="attach"], [class*="file"], [class*="upload"], [class*="image"], [class*="pic"]')]
        for (const el of allEls) {
          const rect = el.getBoundingClientRect()
          if (rect.width > 10 && rect.height > 10 && rect.top > -100) {
            el.click()
            await delay(1500)
            break
          }
        }
        uploadInput = document.querySelector('input[type="file"]')
      }

      if (!uploadInput) {
        await appendLog({ type: 'warning', message: '⏭ 未找到文件上传入口' })
        break
      }

      const file = base64ToFile(image.base64, image.name || `resume_${i + 1}.png`, 'image/png')
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(file)
      uploadInput.files = dataTransfer.files
      uploadInput.dispatchEvent(new Event('change', { bubbles: true }))

      successCount++
      await appendLog({ type: 'success', message: `✅ 已发送简历截图 (${i + 1}/${enabledImages.length}): ${image.name}` })

      if (i < enabledImages.length - 1) {
        await randomDelay(1000, 2000)
      }
    } catch (err) {
      await appendLog({ type: 'error', message: `❌ 发送简历截图失败: ${err.message}` })
    }
  }

  return successCount > 0
}

// ========== 发送附件简历 ==========

async function sendAttachedResume() {
  const defaultResumeName = await getStorage('defaultAttachedResumeName')
  if (!defaultResumeName) {
    await appendLog({ type: 'warning', message: '⏭ 未设置默认附件简历' })
    return false
  }

  try {
    // 只在聊天输入区域查找"发简历"按钮
    const chatArea = document.querySelector('[class*="chat-input"]') ||
      document.querySelector('[class*="editor"]') ||
      document.querySelector('[class*="chat-footer"]') ||
      document.body

    const allBtns = chatArea.querySelectorAll('button, a, [role="button"], span')
    let sendResumeBtn = null

    for (const btn of allBtns) {
      const txt = btn.textContent?.trim() || ''
      // 只匹配"发简历"，不匹配"简历"（避免匹配到导航链接）
      if (txt === '发简历' || txt === '发送简历') {
        sendResumeBtn = btn
        break
      }
    }

    if (!sendResumeBtn) {
      await appendLog({ type: 'warning', message: '⏭ 未找到"发简历"按钮' })
      return false
    }

    simulateClick(sendResumeBtn)
    await randomDelay(1000, 2000)

    // 等待简历选择弹窗
    const modal = await waitForElement([
      '[class*="resume"]',
      '[class*="modal"]',
      '[class*="dialog"]',
      '[class*="popup"]'
    ], 5000)

    if (modal) {
      // 查找指定名称的简历选项
      const options = modal.querySelectorAll('div, span, li, a, button')
      for (const opt of options) {
        if (opt.textContent.includes(defaultResumeName)) {
          const rect = opt.getBoundingClientRect()
          if (rect.width > 10 && rect.height > 10) {
            simulateClick(opt)
            await randomDelay(500, 1000)

            // 点击确认
            const confirmBtn = [...modal.querySelectorAll('button, a, [role="button"]')]
              .find(b => b.textContent.includes('确认') || b.textContent.includes('发送'))
            if (confirmBtn) simulateClick(confirmBtn)

            await appendLog({ type: 'success', message: `✅ 已发送附件简历: "${defaultResumeName}"` })
            return true
          }
        }
      }
    }

    await appendLog({ type: 'warning', message: `⏭ 未找到指定简历: "${defaultResumeName}"` })
    return false
  } catch (err) {
    await appendLog({ type: 'error', message: `❌ 发送附件简历失败: ${err.message}` })
    return false
  }
}

// ========== 工具函数 ==========

function base64ToFile(base64, filename, mimeType) {
  const byteString = atob(base64.split(',')[1] || base64)
  const ab = new ArrayBuffer(byteString.length)
  const ia = new Uint8Array(ab)
  for (let i = 0; i < byteString.length; i++) {
    ia[i] = byteString.charCodeAt(i)
  }
  return new File([ab], filename, { type: mimeType })
}

// ========== 初始化 ==========

(async function init() {
  const chatSettings = await getStorage('chatSettings')

  // 无条件检测当前会话并发送招呼语（从搜索页跳转过来时必须立即响应）
  autoDetectAndSend()

  if (chatSettings && chatSettings.autoListen) {
    state.isListening = true
    startChatListener()
  }

  // 定期检查：有新会话就自动发送（无论 autoListen 是否开启）
  setInterval(async () => {
    if (state.processing) return
    await checkAndSendToNewest()
  }, 8000)

  // 注入悬浮面板
  injectChatPanel()

  // 监听聊天输入框出现（当用户或脚本点击联系人后，输入框会动态渲染）
  observeChatInput()

  console.log('[BOSS助手] Chat content script loaded')
})()

// 监听左侧列表变化，自动检测新会话并发送招呼语
function observeChatInput() {
  // 用 MutationObserver 监听左侧列表的新增条目
  const setupObserver = () => {
    // 找到左侧列表容器（包含时间戳的列表）
    const leftContainer = findLeftListContainer()
    if (!leftContainer) {
      // 还没找到，1秒后重试
      setTimeout(setupObserver, 1000)
      return
    }

    appendLog({ type: 'success', message: '✅ 左侧列表已绑定监听' })

    const observer = new MutationObserver(() => {
      if (state.processing) return
      checkAndSendToNewest()
    })
    observer.observe(leftContainer, { childList: true, subtree: true })
  }

  setTimeout(setupObserver, 2000)
}

// 找到左侧列表容器
function findLeftListContainer() {
  // 找到所有包含 "HH:MM" 格式文本的元素
  // 不限制 children.length === 0，因为时间戳可能被 span 包裹
  const allEls = [...document.querySelectorAll('*')]
  const timeEls = allEls.filter(el => {
    // 检查元素自身的直接文本节点（不含子元素的文本）
    let directText = ''
    for (const node of el.childNodes) {
      if (node.nodeType === 3) directText += node.textContent
    }
    const txt = directText.trim()
    return /^\d{1,2}:\d{2}$/.test(txt)
  })

  appendLog({ type: 'info', message: `🔍 找到 ${timeEls.length} 个时间戳元素` })

  if (timeEls.length < 2) return null

  // 找到这些时间戳元素共同的最近父容器
  let container = timeEls[0]
  for (let i = 0; i < 15; i++) {
    container = container.parentElement
    if (!container) return null
    let count = 0
    for (const t of timeEls) {
      if (container.contains(t)) count++
    }
    if (count >= Math.min(timeEls.length, 3)) {
      appendLog({ type: 'info', message: `✅ 找到列表容器，包含 ${count} 个时间戳` })
      return container
    }
  }
  return null
}

// 找到所有联系人条目
function findAllContactItems() {
  const container = findLeftListContainer()
  if (!container) return []

  const timeEls = [...container.querySelectorAll('*')].filter(el => {
    let directText = ''
    for (const node of el.childNodes) {
      if (node.nodeType === 3) directText += node.textContent
    }
    return /^\d{1,2}:\d{2}$/.test(directText.trim())
  })

  const contactItems = []
  const seen = new Set()
  for (const timeEl of timeEls) {
    let el = timeEl
    for (let i = 0; i < 10; i++) {
      el = el.parentElement
      if (!el || el === container) break
      const rect = el.getBoundingClientRect()
      if (rect.height > 50 && rect.height < 160 && rect.width > 150) {
        const hasImg = el.querySelector('img')
        if (hasImg && !seen.has(el)) {
          seen.add(el)
          contactItems.push(el)
          break
        }
      }
    }
  }

  contactItems.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
  return contactItems
}

// 检查联系人是否需要处理
// 返回 true = 需要点击并检查各项内容（招呼语/简历/附件）
function checkContactNeedsGreeting(contactItem) {
  if (!contactItem) return false
  // 始终返回 true：打开会话后由 autoSendInChat 逐项检查
  // BOSS 默认招呼语不算插件已发送
  return true
}

// 核心逻辑：检查最新联系人，有新联系人时才打开并发送
async function checkAndSendToNewest() {
  if (state.processing) return

  const allItems = findAllContactItems()
  if (allItems.length === 0) return

  // 只取最新的一个
  const newest = allItems[0]
  const name = extractContactName(newest)
  const contactText = newest.textContent?.trim() || ''

  // 与上次记录的最新联系人比较
  if (contactText === state.lastSeenContact) {
    // 没有新联系人，静默等待
    return
  }

  // 发现新联系人，开始处理
  appendLog({ type: 'success', message: `🆕 检查会话: ${name || '未知'}...` })
  state.processing = true

  // 加载该会话的发送记录
  await loadSentRecords()

  try {
    simulateClick(newest)
    await randomDelay(2500, 3500) // 增加等待时间，确保聊天面板加载

    const chatInput = await waitForElement([
      '[contenteditable="true"]',
      '.chat-input [contenteditable]',
      '.chat-editor [contenteditable]',
      'div[contenteditable="true"]'
    ], 10000) // 增加超时时间

    if (!chatInput) {
      appendLog({ type: 'warning', message: '⏭ 未找到聊天输入框' })
      return
    }

    // 等待聊天面板完全加载
    await randomDelay(1500, 2500)

    await autoSendInChat({ name: name || '新会话' })

    // 处理完成后才更新 lastSeenContact
    state.lastSeenContact = contactText
  } catch (e) {
    appendLog({ type: 'warning', message: `⚠️ 处理会话异常: ${e.message}` })
  } finally {
    state.processing = false
  }
}

// 从联系人条目中提取姓名
function extractContactName(contactItem) {
  // 尝试找包含"先生"/"女士"/"HR"/"招聘"等的文本元素
  const els = contactItem.querySelectorAll('*')
  for (const el of els) {
    if (el.children.length > 0) continue
    const txt = el.textContent?.trim() || ''
    if (txt.length > 1 && txt.length < 20 &&
      (txt.includes('先生') || txt.includes('女士') || txt.includes('HR') ||
        txt.includes('招聘') || txt.includes('经理') || txt.includes('顾问') ||
        txt.includes('助理') || txt.includes('总监'))) {
      return txt
    }
  }
  // 退路：找第一个短文本
  for (const el of els) {
    if (el.children.length > 0) continue
    const txt = el.textContent?.trim() || ''
    if (txt.length >= 2 && txt.length <= 15 && !/^\d/.test(txt) && !txt.includes('送达')) {
      return txt
    }
  }
  return null
}

async function autoDetectAndSend() {
  appendLog({ type: 'info', message: '🔍 开始检测最新联系人...' })
  await randomDelay(1500, 2500)
  await checkAndSendToNewest()
}

// ========== 聊天页悬浮面板 ==========

function injectChatPanel() {
  const panel = document.createElement('div')
  panel.id = 'boss-chat-panel'
  panel.style.cssText = `
    position: fixed; top: 10px; right: 10px; z-index: 999999;
    background: white; border-radius: 10px; box-shadow: 0 4px 16px rgba(0,0,0,0.15);
    font-family: sans-serif; font-size: 12px; min-width: 200px;
  `
  panel.innerHTML = `
    <div style="background: linear-gradient(135deg, #00beab, #00a89d); padding: 8px 12px; border-radius: 10px 10px 0 0; display: flex; justify-content: space-between; align-items: center;">
      <span style="color: white; font-weight: 600;">💬 聊天助手</span>
      <button onclick="this.closest('#boss-chat-panel').style.display='none'" style="background:none;border:none;color:white;cursor:pointer;">×</button>
    </div>
    <div id="chat-panel-log" style="padding: 8px 12px; max-height: 200px; overflow-y: auto; font-size: 11px;">
      <div style="color: #666;">等待配置...</div>
    </div>
  `
  document.body.appendChild(panel)
}

function appendLog(log) {
  const logEl = document.querySelector('#chat-panel-log')
  if (!logEl) return

  const colors = { info: '#666', success: '#00beab', warning: '#ff9800', error: '#f44336' }
  const div = document.createElement('div')
  div.style.cssText = `padding: 2px 0; color: ${colors[log.type] || '#666'};`
  div.textContent = `${new Date().toLocaleTimeString('zh-CN', {hour12: false})} ${log.message}`
  logEl.insertBefore(div, logEl.firstChild)
  while (logEl.children.length > 30) logEl.removeChild(logEl.lastChild)
}
