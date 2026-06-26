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

import { getStorage } from '../../shared/storage.js'
import { MSG_TYPES, SELECTORS } from '../../shared/constants.js'
import {
  randomDelay, delay, waitForElement, findElement,
  simulateClick, simulateContentEditableInput,
  isBlocked
} from '../../shared/humanizer.js'
import { sendMessage, onMessage } from '../../shared/messenger.js'

// ========== 状态 ==========
let state = {
  isListening: false,
  processedConversations: new Set(), // 已处理的会话ID
  observer: null,
  processing: false,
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
  if (state.processing) return
  state.processing = true

  const convId = conversationData.name || 'current'
  if (state.processedConversations.has(convId)) {
    state.processing = false
    return
  }

  // 检查当前会话是否已有聊天记录
  // 检测右侧面板是否有实际内容（不是默认的"新对话"提示）
  let hasExistingMessages = false
  const rightPanel = document.querySelector('[class*="chat-main"]') ||
    document.querySelector('[class*="message-list"]') ||
    document.querySelector('[class*="chat-content"]')

  if (rightPanel) {
    const text = rightPanel.textContent.trim()
    // 如果包含时间格式（如 23:26）或实际消息内容，说明已有记录
    hasExistingMessages = /\d{1,2}:\d{2}/.test(text) && text.length > 50
    // 也检查是否有"送达"标记（BOSS的消息状态标记）
    if (text.includes('送达') || text.includes('已读')) hasExistingMessages = true
  }

  // 也检查：如果整个页面有超过2条消息气泡元素
  if (!hasExistingMessages) {
    const bubbles = document.querySelectorAll('[class*="bubble"], [class*="msg-item"], [class*="message-bubble"]')
    if (bubbles.length > 2) hasExistingMessages = true
  }

  if (hasExistingMessages) {
    await appendLog({ type: 'info', message: `⏭ ${convId} 已有聊天记录，跳过` })
    state.processedConversations.add(convId)
    state.processing = false
    return
  }

  const chatSettings = await getStorage('chatSettings')
  await appendLog({ type: 'info', message: `💬 新会话: ${convId}` })

  // 1. 发送招呼语
  if (chatSettings.autoSendGreeting) {
    const sent = await sendGreeting()
    if (sent) await randomDelay(1500, 2500)
  }

  // 2. 发送简历截图
  if (chatSettings.autoSendResumeImg) {
    const sent = await sendResumeImage()
    if (sent) await randomDelay(1500, 2500)
  }

  // 3. 发送附件简历
  if (chatSettings.autoSendAttachedResume) {
    await sendAttachedResume()
  }

  state.processedConversations.add(convId)
  state.processing = false
  await appendLog({ type: 'success', message: `✅ 新会话处理完成: ${convId}` })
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

  // 输入招呼语
  chatInput.focus()
  chatInput.textContent = content
  chatInput.dispatchEvent(new Event('input', { bubbles: true }))
  await randomDelay(300, 600)

  // 查找发送按钮
  const sendBtns = [...document.querySelectorAll('button, [role="button"], span, div')]
    .filter(el => {
      const txt = el.textContent?.trim() || ''
      return (txt === '发送' || txt === 'Send') && el.offsetParent !== null
    })

  if (sendBtns.length > 0) {
    sendBtns[0].click()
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
        // 尝试点击附件按钮
        const attachBtns = [...document.querySelectorAll('[class*="attach"], [class*="file"], [class*="upload"], [class*="image"]')]
          .filter(el => el.offsetParent !== null && el.getBoundingClientRect().height > 0)
        if (attachBtns.length > 0) {
          attachBtns[0].click()
          await delay(1500)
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

    sendResumeBtn.click()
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
        if (opt.textContent.includes(defaultResumeName) && opt.offsetParent !== null) {
          opt.click()
          await randomDelay(500, 1000)

          // 点击确认
          const confirmBtn = [...modal.querySelectorAll('button, a, [role="button"]')]
            .find(b => b.textContent.includes('确认') || b.textContent.includes('发送'))
          if (confirmBtn) confirmBtn.click()

          await appendLog({ type: 'success', message: `✅ 已发送附件简历: "${defaultResumeName}"` })
          return true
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
  if (chatSettings && chatSettings.autoListen) {
    state.isListening = true
    startChatListener()
    autoDetectAndSend()
  }

  // 定期检查配置变化和新会话
  setInterval(async () => {
    const settings = await getStorage('chatSettings')

    // 检查配置变化
    if (settings && settings.autoListen && !state.isListening) {
      state.isListening = true
      startChatListener()
      autoDetectAndSend()
    }

    // 如果监听已开启，检查是否有新会话需要处理
    if (state.isListening) {
      const chatInput = document.querySelector('[contenteditable="true"]')
      if (chatInput && !state.processing) {
        // 有活跃会话且不在处理中，自动发送
        await autoSendInChat({ name: '当前会话' })
      }
    }
  }, 8000)

  // 注入悬浮面板
  injectChatPanel()

  console.log('[BOSS助手] Chat content script loaded')
})()

async function autoDetectAndSend() {
  await randomDelay(1500, 2500)

  let chatInput = document.querySelector('[contenteditable="true"]')

  if (!chatInput) {
    await appendLog({ type: 'info', message: '💬 查找新会话...' })

    // 查找联系人条目
    const nameEls = [...document.querySelectorAll('*')].filter(el => {
      const rect = el.getBoundingClientRect()
      const txt = el.textContent || ''
      return rect.left < 600 && rect.width < 300 && rect.height > 20 && rect.height < 100 &&
        (txt.includes('先生') || txt.includes('女士') || txt.includes('HR') || txt.includes('招聘') || txt.includes('经理')) &&
        el.offsetParent !== null
    })

    if (nameEls.length > 0) {
      // 遍历所有联系人，找到新会话（没有消息预览的）
      let targetEl = null
      for (const nameEl of nameEls) {
        let parent = nameEl
        for (let i = 0; i < 8; i++) {
          parent = parent.parentElement
          if (!parent) break
          const rect = parent.getBoundingClientRect()
          if (rect.height > 50 && rect.height < 120 && rect.width > 200) {
            // 检查这个条目是否有消息预览文本（如"您好"、"PDF"等）
            const text = parent.textContent || ''
            const hasPreview = text.includes('您好') || text.includes('PDF') || text.includes('简历') ||
              text.includes('发送') || text.includes('不客气') || text.includes('回复')
            if (!hasPreview) {
              targetEl = parent
              break
            }
            break
          }
        }
      }

      if (!targetEl) {
        // 所有联系人都有消息，尝试点击最后一个（可能是最新的）
        let lastParent = nameEls[0]
        for (let i = 0; i < 8; i++) {
          lastParent = lastParent.parentElement
          if (!lastParent) break
          const rect = lastParent.getBoundingClientRect()
          if (rect.height > 50 && rect.height < 120 && rect.width > 200) {
            targetEl = lastParent
            break
          }
        }
      }

      if (targetEl) {
        await appendLog({ type: 'info', message: '💬 点击联系人...' })
        const rect = targetEl.getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height / 2
        targetEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: cx, clientY: cy }))
        targetEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: cx, clientY: cy }))
        targetEl.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }))
        await randomDelay(2000, 3000)
      }
    }

    chatInput = document.querySelector('[contenteditable="true"]')
  }

  if (chatInput) {
    // 检查当前会话是否已有聊天记录
    const chatText = document.body.textContent
    const hasMsg = /\d{1,2}:\d{2}/.test(chatText) && (chatText.includes('送达') || chatText.includes('已读') || chatText.includes('您好'))

    if (hasMsg && !state.processedConversations.has('current')) {
      await appendLog({ type: 'info', message: '⏭ 当前会话已有记录，查找新会话...' })
      state.processedConversations.add('current')

      // 尝试点击列表中的下一个联系人
      const nameEls2 = [...document.querySelectorAll('*')].filter(el => {
        const rect = el.getBoundingClientRect()
        const txt = el.textContent || ''
        return rect.left < 600 && rect.width < 300 && rect.height > 20 && rect.height < 100 &&
          (txt.includes('先生') || txt.includes('女士') || txt.includes('HR') || txt.includes('招聘') || txt.includes('经理')) &&
          el.offsetParent !== null
      })

      if (nameEls2.length > 1) {
        let nextParent = nameEls2[1]
        for (let i = 0; i < 8; i++) {
          nextParent = nextParent.parentElement
          if (!nextParent) break
          const rect = nextParent.getBoundingClientRect()
          if (rect.height > 50 && rect.height < 120 && rect.width > 200) {
            await appendLog({ type: 'info', message: '💬 切换到下一个联系人...' })
            const cx = rect.left + rect.width / 2
            const cy = rect.top + rect.height / 2
            nextParent.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: cx, clientY: cy }))
            nextParent.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: cx, clientY: cy }))
            nextParent.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }))
            await randomDelay(2000, 3000)
            await autoDetectAndSend()
            return
          }
        }
      }
    } else if (!state.processedConversations.has('current')) {
      await appendLog({ type: 'success', message: '✅ 检测到新会话，发送中...' })
      await autoSendInChat({ name: 'current' })
    }
  }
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
