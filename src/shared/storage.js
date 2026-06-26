/**
 * 存储管理模块
 * 封装 chrome.storage.local 的读写操作
 */

const DEFAULT_VALUES = {
  tasks: [],
  status: {
    isRunning: false,
    currentTaskIndex: -1,
    currentPage: 1,
    totalApplied: 0,
    dailyLimit: 150,
    taskApplied: 0,
    taskSkipped: 0,
  },
  templates: [],
  defaultTemplateId: '',
  resumeImages: [],
  defaultResumeImageIndex: 0,
  defaultAttachedResumeName: '',
  autoApplyPending: null,
  chatSettings: {
    autoListen: false,
    autoSendGreeting: true,
    autoSendResumeImg: true,
    autoSendAttachedResume: true,
  },
  logs: [],
  settings: {
    minDelay: 3000,
    maxDelay: 8000,
    pageDelay: 5000,
    maxLogs: 500,
  }
}

/**
 * 获取存储数据
 */
export async function getStorage(keys = null) {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get(keys, (result) => {
        if (chrome.runtime.lastError) {
          console.error('[BOSS助手] 存储读取失败:', chrome.runtime.lastError.message)
          resolve(keys === null ? { ...DEFAULT_VALUES } : DEFAULT_VALUES[keys])
          return
        }
        if (keys === null) {
          resolve({ ...DEFAULT_VALUES, ...result })
        } else if (typeof keys === 'string') {
          resolve(result[keys] ?? DEFAULT_VALUES[keys])
        } else {
          resolve(result)
        }
      })
    } catch (err) {
      console.error('[BOSS助手] 存储读取异常:', err)
      resolve(keys === null ? { ...DEFAULT_VALUES } : (typeof keys === 'string' ? DEFAULT_VALUES[keys] : {}))
    }
  })
}

/**
 * 设置存储数据
 * 接受 { key: value } 格式或单个 key + value
 */
export async function setStorage(dataOrKey, value) {
  let items
  if (typeof dataOrKey === 'string' && value !== undefined) {
    // setStorage('key', value) 模式
    items = { [dataOrKey]: value }
  } else if (typeof dataOrKey === 'object' && dataOrKey !== null) {
    items = dataOrKey
  } else {
    console.error('[BOSS助手] setStorage 参数无效:', dataOrKey)
    return
  }

  // 深拷贝去除所有代理
  items = JSON.parse(JSON.stringify(items))

  return new Promise((resolve) => {
    chrome.storage.local.set(items, () => {
      if (chrome.runtime.lastError) {
        console.error('[BOSS助手] 存储写入失败:', chrome.runtime.lastError.message, items)
      } else {
        console.log('[BOSS助手] 存储写入成功:', Object.keys(items).join(', '))
      }
      resolve()
    })
  })
}

/**
 * 获取单个键值
 */
export async function get(key) {
  return getStorage(key)
}

/**
 * 设置单个键值
 */
export async function set(key, value) {
  return setStorage(key, value)
}

/**
 * 追加日志
 */
export async function appendLog(log) {
  const logs = await get('logs')
  const maxLogs = (await get('settings')).maxLogs || 500
  const newLogs = [...logs, {
    ...log,
    time: Date.now(),
    timeStr: new Date().toLocaleTimeString('zh-CN', { hour12: false })
  }]
  if (newLogs.length > maxLogs) {
    newLogs.splice(0, newLogs.length - maxLogs)
  }
  await set('logs', newLogs)
}

/**
 * 清空日志
 */
export async function clearLogs() {
  await set('logs', [])
}

/**
 * 生成唯一ID
 */
export function generateId() {
  return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6)
}

export { DEFAULT_VALUES }
