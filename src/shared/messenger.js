/**
 * 消息通信模块
 * Background ↔ Content Script ↔ Popup 之间的消息传递
 */

/**
 * 向 Background 发送消息
 */
export function sendMessage(type, data = {}) {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({ type, ...data }, (response) => {
        if (chrome.runtime.lastError) {
          void chrome.runtime.lastError
          resolve(null) // 不抛错，content script 中 background 可能不可用
        } else {
          resolve(response)
        }
      })
    } catch (e) {
      // 在非扩展上下文中调用时忽略
      resolve(null)
    }
  })
}

/**
 * 向 Content Script 发送消息（当前标签页）
 */
export async function sendToContent(type, data = {}) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab) throw new Error('No active tab found')

  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tab.id, { type, ...data }, (response) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError)
      } else {
        resolve(response)
      }
    })
  })
}

/**
 * 监听消息（Background中使用）
 * @param {Function} handler - 消息处理函数 (type, data, sender) => response
 */
export function onMessage(handler) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const { type, ...data } = message
    const result = handler(type, data, sender)
    // 支持 Promise 返回
    if (result instanceof Promise) {
      result.then(sendResponse).catch(err => sendResponse({ error: err.message }))
      return true // 保持消息通道开启
    }
    sendResponse(result)
  })
}

/**
 * 向所有匹配的标签页广播消息
 */
export async function broadcastToTabs(urlPattern, type, data = {}) {
  const tabs = await chrome.tabs.query({ url: urlPattern })
  const promises = tabs.map(tab => {
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tab.id, { type, ...data }, (response) => {
        resolve({ tabId: tab.id, response })
      })
    })
  })
  return Promise.allSettled(promises)
}
