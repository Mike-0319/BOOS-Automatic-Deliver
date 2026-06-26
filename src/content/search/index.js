/**
 * Content Script - 搜索结果页自动投递
 * 注入到 zhipin.com/web/geek/job* 页面
 * 
 * 核心流程：
 * 1. 自动填写搜索框 → 自动选择筛选条件
 * 2. 遍历结果页职位卡片 → 别名匹配岗位名称
 * 3. 匹配成功 → 点击"立即沟通" → 发送招呼语
 * 4. 翻页 → 继续 → 无更多结果 → 任务完成
 */

import { getStorage, setStorage, appendLog, get } from '../../shared/storage.js'
import { MSG_TYPES, SELECTORS, CITY_CODES, DEGREE_LEVELS } from '../../shared/constants.js'
import {
  randomDelay, delay, waitForElement, findElement,
  findAllElements, simulateClick, simulateInput,
  isBlocked, randomPick
} from '../../shared/humanizer.js'
import { sendMessage, onMessage } from '../../shared/messenger.js'

// ========== 状态 ==========
let state = {
  isRunning: false,
  isPaused: false,
  currentTask: null,
  currentPage: 1,
  processing: false,
  panelInjected: false,
}

// ========== 消息监听 ==========
onMessage(async (type, data) => {
  switch (type) {
    case MSG_TYPES.START_AUTO_APPLY:
      state.isRunning = true
      state.isPaused = false
      state.currentTask = data.task
      state.currentPage = data.page || 1
      // 启动自动投递
      startAutoApply(data.task, data.taskIndex)
      return { success: true }

    case MSG_TYPES.STOP_AUTO_APPLY:
      state.isRunning = false
      state.processing = false
      return { success: true }

    case MSG_TYPES.PAUSE_AUTO_APPLY:
      state.isPaused = true
      return { success: true }

    case MSG_TYPES.RESUME_AUTO_APPLY:
      state.isPaused = false
      state.currentTask = data.task
      return { success: true }

    case MSG_TYPES.GET_STATUS:
      return {
        ...state,
        url: window.location.href,
        pageTitle: document.title
      }

    case MSG_TYPES.CONFIG_UPDATED:
      // 配置已更新，可能需要重新加载
      return { success: true }
  }
})

// ========== 主流程 ==========

async function startAutoApply(task, taskIndex) {
  const panel = document.getElementById('boss-auto-panel')
  const logEl = panel?.querySelector('#panel-log')

  function log(msg, color = '#666') {
    if (logEl) {
      const div = document.createElement('div')
      div.style.cssText = `padding: 2px 0; color: ${color}; border-bottom: 1px solid #f0f0f0;`
      div.textContent = msg
      logEl.insertBefore(div, logEl.firstChild)
      while (logEl.children.length > 30) logEl.removeChild(logEl.lastChild)
    }
  }

  try {
    log(`📋 任务: ${task.name || '未命名'} | 关键词: ${task.keyword}`)

    // 构建完整的搜索URL
    const encoded = encodeURIComponent(task.keyword)

    // 检查URL是否是正确的搜索（关键词+城市）
    const currentUrl = window.location.href
    let targetUrl = `https://www.zhipin.com/web/geek/job?query=${encoded}`
    const cityCode = CITY_CODES[task.city] || ''
    if (cityCode) targetUrl += `&city=${cityCode}`

    // 需要检查关键词和城市是否都匹配
    const hasQuery = currentUrl.includes(`query=${encoded}`) || currentUrl.includes(`query=${task.keyword}`)
    const hasCity = !cityCode || currentUrl.includes(`city=${cityCode}`)

    if (!hasQuery || !hasCity) {
      log(`🔍 跳转: "${task.keyword}" ${task.city || '全国'}`)
      await setStorage('autoApplyPending', { task, taskIndex: 0, page: 1 })
      window.location.href = targetUrl
      return
    }

    log(`✅ 已在搜索页`)

    // 等待页面完全加载
    await randomDelay(1500, 2500)

    // 尝试设置筛选条件（薪资/经验/学历）
    // BOSS使用下拉菜单筛选：先点分类按钮打开菜单，再点具体选项
    const filterConfigs = [
      { category: '薪资待遇', value: task.salary, map: { '3K以下': '3K以下', '3-5K': '3-5K', '5-10K': '5-10K', '10-15K': '10-20K', '15-25K': '10-20K', '25-50K': '20-50K', '50K以上': '50K以上' } },
      { category: '工作经验', value: task.experience, map: {} },
      { category: '学历要求', value: task.degree, map: {} },
    ]

    for (const config of filterConfigs) {
      if (!config.value || config.value === '不限') continue
      const targetValue = config.map[config.value] || config.value

      try {
        // 步骤1: 找到并点击分类按钮（如"薪资待遇"）
        const categoryBtn = [...document.querySelectorAll('span, div, a, button')]
          .find(el => el.textContent.trim() === config.category && el.offsetParent !== null)

        if (!categoryBtn) {
          log(`⚠️ 未找到筛选按钮: ${config.category}`, '#ff9800')
          continue
        }

        simulateClick(categoryBtn)
        await randomDelay(500, 1000)

        // 步骤2: 在下拉菜单中找到并点击具体选项
        const option = [...document.querySelectorAll('span, div, a, li, dd')]
          .find(el => {
            const txt = el.textContent.trim()
            return txt === targetValue && el.offsetParent !== null &&
              el.getBoundingClientRect().height > 0
          })

        if (option) {
          simulateClick(option)
          await randomDelay(1500, 2500)
          log(`📍 已选${config.category}: ${targetValue}`, '#2196f3')
        } else {
          log(`⚠️ 未找到选项: ${targetValue}`, '#ff9800')
        }
      } catch (e) {
        log(`⚠️ 筛选${config.category}异常`, '#ff9800')
      }
    }

    // 调试：打印所有包含"沟通"的元素信息
    const chatDebug = [...document.querySelectorAll('*')]
      .filter(el => el.textContent.includes('沟通') && el.offsetParent !== null)
      .filter(el => el.textContent.length < 30)
      .map(el => `${el.tagName}[${el.className?.substring?.(0, 20) || ''}]: "${el.textContent.trim()}"`)
      .slice(0, 5)
    log(`🔍 页面含"沟通"元素: ${chatDebug.length}个`, '#999')
    chatDebug.forEach(d => log(`  ${d}`, '#999'))

    // 等待职位列表 — 直接找 job-name 元素
    log('⏳ 等待职位加载...')
    let nameElements = []
    for (let wait = 0; wait < 20; wait++) {
      nameElements = [...document.querySelectorAll('[class*="job-name"]')]
        .filter(el => el.textContent.trim().length > 1 && el.textContent.trim().length < 50)
      if (nameElements.length > 0) break
      await delay(1000)
    }

    log(`📊 找到 ${nameElements.length} 个职位`)

    if (nameElements.length === 0) {
      log('❌ 未找到职位', '#f44336')
      state.isRunning = false
      updatePanelButtons(false)
      return
    }

    // 自动滚动加载更多结果
    log('📜 正在滚动加载更多结果...')
    await autoScrollToLoadAll()
    // 重新收集所有职位
    nameElements = [...document.querySelectorAll('[class*="job-name"]')]
      .filter(el => el.textContent.trim().length > 1 && el.textContent.trim().length < 50)
    log(`📊 滚动后共 ${nameElements.length} 个职位`)

    // 逐个处理：从 job-name 元素往上找到卡片容器
    let matchCount = 0, applyCount = 0, skipCount = 0

    for (let i = 0; i < nameElements.length; i++) {
      try {
        if (!state.isRunning) { log('⏹ 已停止'); return }
        while (state.isPaused) { await delay(1000); if (!state.isRunning) return }

        // 风控检测：遇到验证码弹窗自动暂停
        if (isBlocked()) {
          log('⚠️ 检测到风控验证，已暂停，请手动完成验证后点击继续', '#f44336')
          state.isPaused = true
          while (state.isPaused) { await delay(1000); if (!state.isRunning) return }
        }

        const nameEl = nameElements[i]
        const name = nameEl.textContent.trim()

        log(`🔍 [${i + 1}/${nameElements.length}] ${name}`)

        // 滚动到当前职位
        nameEl.scrollIntoView({ behavior: 'smooth', block: 'center' })

        // 找到卡片容器并点击（模拟用户选中）
        const cardEl = nameEl.closest('li') || nameEl.closest('[class*="card"]') ||
          nameEl.closest('[class*="item"]') || nameEl.parentElement?.parentElement?.parentElement
        if (cardEl) {
          simulateClick(cardEl)
          await randomDelay(1000, 1500)
        }

        // 找最近的卡片容器
        const card = nameEl.closest('li') || nameEl.closest('[class*="card"]') || nameEl.closest('[class*="item"]') || nameEl.parentElement?.parentElement?.parentElement || nameEl.parentElement

        // 别名匹配
        const isMatch = matchByAliases(name, task.aliases || [], task.excludeWords || [])

        if (isMatch) {
          matchCount++
          log(`✅ 匹配: ${name}`, '#2196f3')

          // 先点击职位名称，展开右侧详情面板
          simulateClick(nameEl)
          await randomDelay(2000, 3000)

          // 等待"立即沟通"按钮出现（最多等5秒）
          let applyBtn = null
          for (let w = 0; w < 10; w++) {
            // 方法1: 精确选择器
            applyBtn = document.querySelector('a.op-btn.op-btn-chat') ||
              document.querySelector('[class*="op-btn-chat"]')

            // 方法2: 搜索含"立即沟通"的可见元素
            if (!applyBtn) {
              const allElements = [...document.querySelectorAll('a, button, [role="button"], span, div')]
              for (const el of allElements) {
                const txt = el.textContent?.trim() || ''
                if (txt === '立即沟通') {
                  const rect = el.getBoundingClientRect()
                  // 用 getBoundingClientRect 判断可见性（不依赖 offsetParent，兼容 fixed 定位）
                  if (rect.width > 20 && rect.height > 10 && rect.top > -100 && rect.left > -100) {
                    applyBtn = el
                    break
                  }
                }
              }
            }

            if (applyBtn) break
            await delay(500)
          }

          // 调试：输出查找结果
          if (!applyBtn) {
            log(`⚠️ ${name} - 未找到投递按钮 (尝试10次)`, '#ff9800')
            // 输出页面上所有含"沟通"的可见元素，帮助调试
            const debugEls = [...document.querySelectorAll('*')]
              .filter(el => {
                const txt = el.textContent?.trim() || ''
                return txt.includes('沟通') && el.offsetParent !== null && txt.length < 20
              })
              .map(el => `${el.tagName}[${el.className?.substring?.(0, 30) || ''}]: "${el.textContent.trim()}"`)
              .slice(0, 5)
            debugEls.forEach(d => log(`  调试: ${d}`, '#999'))
            skipCount++
          } else {
            // 点击"立即沟通"（必须用原生 click()，因为 BOSS 检查 event.isTrusted）
            applyBtn.click()
            applyCount++
            log(`🎯 已投递: ${name}`, '#00beab')

            // 等待弹窗出现
            await randomDelay(1500, 2500)

            // 点击"留在此页"继续处理下一个职位
            let stayBtn = null
            const allBtns = [...document.querySelectorAll('a, button, span, div')]
            for (const btn of allBtns) {
              const txt = btn.textContent?.trim() || ''
              if (txt === '留在此页') {
                const rect = btn.getBoundingClientRect()
                if (rect.width > 10 && rect.height > 10) {
                  stayBtn = btn
                  break
                }
              }
            }

            if (stayBtn) {
              stayBtn.click()
              await randomDelay(800, 1500)
            }

            await randomDelay(1000, 2000)
          }
        } else {
          skipCount++
        }

        // 人性化延迟：偶尔模拟阅读/思考停顿
        const roll = Math.random()
        if (roll < 0.1) {
          // 10% 概率模拟较长阅读停顿
          await randomDelay(3000, 6000)
        } else if (roll < 0.25) {
          // 15% 概率中等停顿
          await randomDelay(2000, 4000)
        } else {
          // 75% 正常间隔
          await randomDelay(1200, 2500)
        }
      } catch (e) {
        log(`⚠️ 卡片${i + 1}异常`, '#ff9800')
      }
    }

    log(`📊 完成: 匹配${matchCount} 投递${applyCount} 跳过${skipCount}`)
    state.isRunning = false
    updatePanelButtons(false)

  } catch (err) {
    log(`❌ 错误: ${err.message}`, '#f44336')
    state.isRunning = false
    updatePanelButtons(false)
  }
}

// ========== React 兼容的输入模拟 ==========

function setNativeValue(element, value) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  )?.set
  if (setter) {
    setter.call(element, value)
  } else {
    element.value = value
  }
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

// ========== 填写搜索条件 ==========

async function fillSearchCriteria(task) {
  const encoded = encodeURIComponent(task.keyword)
  const currentUrl = window.location.href

  // 步骤1：如果当前URL没有关键词，通过URL跳转（最可靠）
  if (!currentUrl.includes(`query=${encoded}`) && !currentUrl.includes(`query=${task.keyword}`)) {
    // 构建带筛选条件的URL
    const cityCode = CITY_CODES[task.city] || ''
    let url = `https://www.zhipin.com/web/geek/job?query=${encoded}`
    if (cityCode) url += `&city=${cityCode}`

    await appendLog({ type: 'info', message: `🔍 跳转搜索: "${task.keyword}" ${task.city || ''}` })
    await setStorage('autoApplyPending', { task, taskIndex: 0, page: 1 })
    window.location.href = url
    return false
  }

  await appendLog({ type: 'info', message: `🔍 已在搜索页: "${task.keyword}"` })

  // 步骤2：尝试通过点击设置额外筛选条件（薪资/经验/学历）
  // 这些不会阻塞——找不到就跳过
  const filters = [
    { value: task.salary, label: '薪资' },
    { value: task.experience, label: '经验' },
    { value: task.degree, label: '学历' },
  ]

  for (const f of filters) {
    if (!f.value || f.value === '不限') continue

    // 在整个页面中查找文本匹配的可点击元素
    const clickable = [...document.querySelectorAll('span, a, div, li, button')]
      .find(el => el.textContent.trim() === f.value &&
        el.offsetParent !== null && // 可见
        el.getBoundingClientRect().height > 0)

    if (clickable) {
      simulateClick(clickable)
      await randomDelay(500, 800)
      await appendLog({ type: 'info', message: `✅ 已选择${f.label}: ${f.value}` })
    }
    // 找不到就跳过，不阻塞
  }

  // 步骤3：等待搜索结果加载
  await randomDelay(1000, 2000)
  const resultLoaded = await waitForElement(SELECTORS.jobCard, 15000)
  if (!resultLoaded) {
    await appendLog({ type: 'warning', message: '⚠️ 搜索结果加载超时' })
    return false
  }

  await appendLog({ type: 'success', message: '✅ 搜索结果已加载' })
  return true
}

// ========== 处理当前页 ==========

async function processCurrentPage(task, taskIndex) {
  if (!state.isRunning || state.isPaused) return

  state.processing = true
  const jobCards = findAllElements(SELECTORS.jobCard)

  if (jobCards.length === 0) {
    await appendLog({ type: 'warning', message: '📭 当前页面没有职位卡片' })
    await finishCurrentPage(task, taskIndex)
    return
  }

  await appendLog({ type: 'info', message: `📊 当前页共 ${jobCards.length} 个职位` })

  let matchCount = 0
  let skipCount = 0
  let applyCount = 0

  for (let i = 0; i < jobCards.length; i++) {
    if (!state.isRunning) break
    while (state.isPaused) {
      await delay(1000)
      if (!state.isRunning) return
    }

    const card = jobCards[i]
    const jobData = extractJobData(card)

    if (!jobData || !jobData.name) {
      skipCount++
      continue
    }

    // 别名匹配
    const isMatch = matchByAliases(jobData.name, task.aliases || [], task.excludeWords || [])

    if (isMatch) {
      matchCount++
      await appendLog({
        type: 'match',
        message: `✅ 匹配: "${jobData.name}" @ ${jobData.company || '未知公司'}`
      })

      // 检查每日限额
      const status = await getStorage('status')
      if (status.totalApplied >= status.dailyLimit) {
        await appendLog({ type: 'warning', message: `⚠️ 已达到每日 ${status.dailyLimit} 次上限，停止投递` })
        state.isRunning = false
        return
      }

      // 执行投递
      const success = await applyToJob(card, task, jobData)
      if (success) {
        applyCount++
        // 更新计数
        await sendMessage(MSG_TYPES.STATUS_UPDATE, {
          totalApplied: status.totalApplied + 1,
          taskApplied: (status.taskApplied || 0) + 1,
        })
        await appendLog({
          type: 'success',
          message: `🎯 已投递: "${jobData.name}" (${status.totalApplied + 1}/${status.dailyLimit})`
        })
      }
    } else {
      skipCount++
    }

    // 人性化延迟
    const status = await getStorage('settings')
    await randomDelay(status.minDelay || 3000, status.maxDelay || 8000)
  }

  // 当前页处理完毕
  await appendLog({
    type: 'info',
    message: `📊 当前页完成: 匹配 ${matchCount} | 投递 ${applyCount} | 跳过 ${skipCount}`
  })

  await finishCurrentPage(task, taskIndex)
}

// ========== 提取职位数据 ==========

function extractJobData(card) {
  const name = findElementInCard(card, SELECTORS.jobName)?.textContent?.trim() || ''
  const company = findElementInCard(card, SELECTORS.companyName)?.textContent?.trim() || ''
  const salary = findElementInCard(card, SELECTORS.salary)?.textContent?.trim() || ''
  const area = findElementInCard(card, SELECTORS.jobArea)?.textContent?.trim() || ''
  const tags = findAllElementsInCard(card, SELECTORS.tagList).map(el => el.textContent.trim())

  return { name, company, salary, area, tags }
}

function findElementInCard(card, selectors) {
  for (const sel of selectors) {
    const el = card.querySelector(sel)
    if (el) return el
  }
  return null
}

function findAllElementsInCard(card, selectors) {
  for (const sel of selectors) {
    const els = card.querySelectorAll(sel)
    if (els.length > 0) return [...els]
  }
  return []
}

// ========== 自动滚动加载所有结果 ==========

async function autoScrollToLoadAll() {
  // 找到页面的滚动容器
  const scrollContainer = document.querySelector('[class*="search-job-result"]') ||
    document.querySelector('[class*="job-list"]') ||
    document.documentElement

  let lastCount = 0
  let stableCount = 0

  for (let i = 0; i < 30; i++) { // 最多滚动30次
    if (!state.isRunning) return

    const currentCount = document.querySelectorAll('[class*="job-name"]').length

    if (currentCount === lastCount) {
      stableCount++
      if (stableCount >= 3) break // 连续3次没有新内容，停止
    } else {
      stableCount = 0
      lastCount = currentCount
    }

    // 滚动到页面底部
    window.scrollBy(0, 800)
    await randomDelay(800, 1200)
  }

  // 滚回顶部
  window.scrollTo(0, 0)
  await randomDelay(500, 1000)
}

// ========== 别名匹配 ==========

function matchByAliases(jobName, aliases, excludeWords, keyword) {
  if (!jobName) return false

  const lowerName = jobName.toLowerCase()

  // 排除词检查
  if (excludeWords && excludeWords.length > 0) {
    for (const word of excludeWords) {
      if (lowerName.includes(word.toLowerCase())) {
        return false
      }
    }
  }

  // 别名匹配（OR逻辑：命中任一即可）
  if (!aliases || aliases.length === 0) {
    return true // 没有别名时默认匹配（已通过BOSS搜索过滤）
  }

  for (const alias of aliases) {
    if (lowerName.includes(alias.toLowerCase())) {
      return true
    }
  }

  return false
}

// ========== 投递操作 ==========

async function applyToJob(card, task, jobData) {
  try {
    // 点击"立即沟通"按钮
    const applyBtn = findElementInCard(card, SELECTORS.applyButton)
    if (!applyBtn) {
      await appendLog({ type: 'warning', message: `⏭ "${jobData.name}" 未找到投递按钮` })
      return false
    }

    simulateClick(applyBtn)
    await randomDelay(2000, 4000)

    // 检查是否打开了沟通弹窗/跳转到聊天页
    // 发送招呼语
    const templates = await getStorage('templates')
    const defaultTemplateId = await getStorage('defaultTemplateId')

    let template = null
    if (templates && templates.length > 0) {
      template = templates.find(t => t.id === defaultTemplateId) || templates[0]
    }

    if (template) {
      // 替换模板变量
      let content = template.content
        .replace(/\{\{jobName\}\}/g, jobData.name)
        .replace(/\{\{companyName\}\}/g, jobData.company)
        .replace(/\{\{salary\}\}/g, jobData.salary)

      // 等待输入框出现
      const chatInput = await waitForElement(SELECTORS.chatInput, 5000)
      if (chatInput) {
        if (chatInput.getAttribute('contenteditable') === 'true') {
          chatInput.textContent = content
          chatInput.dispatchEvent(new Event('input', { bubbles: true }))
        } else {
          simulateInput(chatInput, content)
        }
        await randomDelay(500, 1000)

        // 点击发送
        const sendBtn = findElement(SELECTORS.chatSendBtn)
        if (sendBtn) {
          simulateClick(sendBtn)
          await randomDelay(1000, 2000)
          return true
        }
      }
    }

    return true // 即使没发送招呼语，也算投递成功（已点击沟通）
  } catch (err) {
    await appendLog({ type: 'error', message: `❌ 投递异常: ${err.message}` })
    return false
  }
}

// ========== 翻页处理 ==========

async function finishCurrentPage(task, taskIndex) {
  if (!state.isRunning) return

  state.currentPage++
  state.processing = false

  // 尝试翻页
  const nextBtn = findElement(SELECTORS.paginationNext)
  if (nextBtn && !nextBtn.classList.contains('disabled')) {
    const logEl = document.querySelector('#panel-log')
    if (logEl) {
      const div = document.createElement('div')
      div.style.cssText = 'padding: 2px 0; color: #666;'
      div.textContent = `📄 翻到第 ${state.currentPage} 页...`
      logEl.insertBefore(div, logEl.firstChild)
    }

    window.scrollTo({ top: 0, behavior: 'smooth' })
    await randomDelay(1000, 2000)
    simulateClick(nextBtn)
    await randomDelay(3000, 5000)

    const loaded = await waitForElement(SELECTORS.jobCard, 15000)
    if (loaded) {
      // 继续处理下一页
      await startAutoApply(task, taskIndex)
    } else {
      await finishTask(task, taskIndex, '页面加载超时')
    }
  } else {
    await finishTask(task, taskIndex, '已到最后一页')
  }
}

// ========== 任务完成 ==========

async function finishTask(task, taskIndex, reason) {
  await appendLog({
    type: 'info',
    message: `📋 任务 "${task.name || '未命名'}" 完成 (${reason})`
  })

  state.processing = false
  state.isRunning = false

  // 通知Background任务完成
  await sendMessage(MSG_TYPES.TASK_COMPLETED, { taskIndex })
}

// ========== 注入悬浮面板 ==========

function injectFloatingPanel() {
  if (state.panelInjected) return

  const panel = document.createElement('div')
  panel.id = 'boss-auto-panel'
  panel.style.cssText = `
    position: fixed;
    top: 80px;
    right: 20px;
    z-index: 999999;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 13px;
    color: #333;
    box-shadow: 0 4px 20px rgba(0,0,0,0.15);
    border-radius: 12px;
    overflow: hidden;
    min-width: 280px;
    max-height: 500px;
    background: #fff;
    transition: all 0.3s ease;
  `

  panel.innerHTML = `
    <div id="panel-header" style="background: linear-gradient(135deg, #00beab, #00a89d); padding: 10px 15px; cursor: move; display: flex; justify-content: space-between; align-items: center;">
      <span style="color: white; font-weight: 600; font-size: 14px;">🤖 BOSS自动助手</span>
      <div>
        <button id="panel-minimize" style="background: none; border: none; color: white; cursor: pointer; font-size: 16px; padding: 0 5px;">─</button>
        <button id="panel-close" style="background: none; border: none; color: white; cursor: pointer; font-size: 16px; padding: 0 5px;">×</button>
      </div>
    </div>
    <div id="panel-body" style="padding: 12px 15px;">
      <div id="panel-status" style="margin-bottom: 10px; padding: 8px 12px; background: #f5f5f5; border-radius: 8px;">
        <div style="color: #888; font-size: 12px;">状态</div>
        <div id="status-text" style="font-weight: 600; color: #666;">⏸ 待命</div>
      </div>
      <div id="panel-task-info" style="margin-bottom: 10px; padding: 8px 12px; background: #f0faf9; border-radius: 8px; font-size: 12px; border: 1px solid #e0f5f2;">
        <div style="color: #00beab; font-weight: 600; margin-bottom: 4px;">📋 当前搜索条件</div>
        <div id="task-info-content" style="color: #666; line-height: 1.6;">等待加载...</div>
      </div>
      <div id="panel-progress" style="margin-bottom: 10px;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
          <span style="color: #888; font-size: 12px;">今日投递</span>
          <span id="progress-text" style="font-size: 12px; font-weight: 600;">0/150</span>
        </div>
        <div style="height: 6px; background: #e0e0e0; border-radius: 3px; overflow: hidden;">
          <div id="progress-bar" style="height: 100%; background: linear-gradient(90deg, #00beab, #00d4b8); border-radius: 3px; width: 0%; transition: width 0.5s ease;"></div>
        </div>
      </div>
      <div id="panel-stats" style="display: flex; gap: 10px; margin-bottom: 10px; font-size: 12px; color: #888;">
        <span>匹配: <b id="stat-match" style="color: #00beab;">0</b></span>
        <span>投递: <b id="stat-apply" style="color: #00beab;">0</b></span>
        <span>跳过: <b id="stat-skip" style="color: #999;">0</b></span>
      </div>
      <div id="panel-buttons" style="display: flex; gap: 8px; margin-bottom: 10px;">
        <button id="btn-start" style="flex: 1; padding: 8px; background: #00beab; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">▶ 开始</button>
        <button id="btn-pause" style="flex: 1; padding: 8px; background: #f0f0f0; color: #666; border: none; border-radius: 6px; cursor: pointer; display: none;">⏸ 暂停</button>
        <button id="btn-stop" style="flex: 1; padding: 8px; background: #f0f0f0; color: #666; border: none; border-radius: 6px; cursor: pointer; display: none;">⏹ 停止</button>
      </div>
      <div id="panel-log" style="max-height: 150px; overflow-y: auto; border-top: 1px solid #eee; padding-top: 8px; font-size: 11px; color: #666;">
        <div style="color: #999; text-align: center; padding: 10px;">等待操作...</div>
      </div>
    </div>
  `

  document.body.appendChild(panel)
  state.panelInjected = true

  // 绑定事件
  setupPanelEvents(panel)
}

function setupPanelEvents(panel) {
  // 最小化
  panel.querySelector('#panel-minimize').addEventListener('click', () => {
    const body = panel.querySelector('#panel-body')
    body.style.display = body.style.display === 'none' ? 'block' : 'none'
  })

  // 关闭
  panel.querySelector('#panel-close').addEventListener('click', () => {
    panel.style.display = 'none'
  })

  panel.querySelector('#btn-start').addEventListener('click', async () => {
    try {
      const statusText = panel.querySelector('#status-text')
      const logEl = panel.querySelector('#panel-log')

      // 重置状态
      state.isRunning = false
      state.isPaused = false
      state.processing = false

      statusText.textContent = '⏳ 启动中...'
      statusText.style.color = '#ff9800'
      if (logEl) logEl.innerHTML = ''

      const allTasks = await getStorage('tasks')
      const tasks = (allTasks || []).filter(t => !t.disabled)
      if (tasks.length === 0) {
        statusText.textContent = '⚠️ 没有启用的任务'
        statusText.style.color = '#ff9800'
        return
      }

      // 打印任务详情到面板
      const t = tasks[0]
      logEl.innerHTML = `<div style="padding:2px 0; color:#666;">任务: ${t.name || '未命名'}</div>`
        + `<div style="padding:2px 0; color:#666;">关键词: ${t.keyword}</div>`
        + `<div style="padding:2px 0; color:#666;">别名: ${(t.aliases||[]).join(', ') || '无'}</div>`
        + `<div style="padding:2px 0; color:#666;">城市: ${t.city || '全国'}</div>`

      state.isRunning = true
      state.currentTask = tasks[0]
      state.currentPage = 1
      updatePanelButtons(true)

      await startAutoApply(tasks[0], 0)
    } catch (err) {
      const statusText = panel.querySelector('#status-text')
      statusText.textContent = '❌ ' + err.message
      statusText.style.color = '#f44336'
      state.isRunning = false
    }
  })

  // 暂停按钮
  panel.querySelector('#btn-pause').addEventListener('click', async () => {
    state.isPaused = !state.isPaused
    const btn = panel.querySelector('#btn-pause')
    btn.textContent = state.isPaused ? '▶ 继续' : '⏸ 暂停'
    await appendLog({ type: 'info', message: state.isPaused ? '⏸ 已暂停' : '▶️ 已恢复' })
  })

  // 停止按钮
  panel.querySelector('#btn-stop').addEventListener('click', async () => {
    state.isRunning = false
    state.isPaused = false
    state.processing = false
    updatePanelButtons(false)
    await appendLog({ type: 'info', message: '⏹ 已停止' })
  })

  // 拖拽功能
  makeDraggable(panel, panel.querySelector('#panel-header'))
}

function makeDraggable(panel, handle) {
  let offsetX, offsetY, isDragging = false

  handle.addEventListener('mousedown', (e) => {
    isDragging = true
    offsetX = e.clientX - panel.getBoundingClientRect().left
    offsetY = e.clientY - panel.getBoundingClientRect().top
    panel.style.transition = 'none'
  })

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return
    panel.style.left = (e.clientX - offsetX) + 'px'
    panel.style.top = (e.clientY - offsetY) + 'px'
    panel.style.right = 'auto'
  })

  document.addEventListener('mouseup', () => {
    isDragging = false
    panel.style.transition = 'all 0.3s ease'
  })
}

// ========== 更新面板 ==========

function updatePanelButtons(running) {
  const panel = document.getElementById('boss-auto-panel')
  if (!panel) return
  panel.querySelector('#btn-start').style.display = running ? 'none' : 'block'
  panel.querySelector('#btn-pause').style.display = running ? 'block' : 'none'
  panel.querySelector('#btn-stop').style.display = running ? 'block' : 'none'
  const statusEl = panel.querySelector('#status-text')
  if (statusEl) {
    statusEl.textContent = running ? '▶ 运行中' : '⏸ 待命'
    statusEl.style.color = running ? '#00beab' : '#666'
  }
}

function updatePanel(data) {
  const panel = document.getElementById('boss-auto-panel')
  if (!panel) return

  if (data.status) {
    const statusEl = panel.querySelector('#status-text')
    if (statusEl) {
      if (data.status.isRunning) {
        statusEl.textContent = '▶ 运行中'
        statusEl.style.color = '#00beab'
        panel.querySelector('#btn-start').style.display = 'none'
        panel.querySelector('#btn-pause').style.display = 'block'
        panel.querySelector('#btn-stop').style.display = 'block'
      } else if (data.status.isPaused) {
        statusEl.textContent = '⏸ 已暂停'
        statusEl.style.color = '#ff9800'
      } else {
        statusEl.textContent = '⏸ 待命'
        statusEl.style.color = '#666'
        panel.querySelector('#btn-start').style.display = 'block'
        panel.querySelector('#btn-pause').style.display = 'none'
        panel.querySelector('#btn-stop').style.display = 'none'
      }
    }
  }

  if (data.totalApplied !== undefined) {
    const limit = data.dailyLimit || 150
    const pct = Math.min((data.totalApplied / limit) * 100, 100)
    panel.querySelector('#progress-text').textContent = `${data.totalApplied}/${limit}`
    panel.querySelector('#progress-bar').style.width = `${pct}%`
  }
}

function appendPanelLog(log) {
  const panel = document.getElementById('boss-auto-panel')
  if (!panel) return

  const logEl = panel.querySelector('#panel-log')
  if (!logEl) return

  // 清除占位文字
  if (logEl.children.length === 1 && logEl.children[0].textContent.includes('等待操作')) {
    logEl.innerHTML = ''
  }

  const entry = document.createElement('div')
  entry.style.cssText = 'padding: 2px 0; border-bottom: 1px solid #f5f5f5; line-height: 1.4;'

  const colors = {
    info: '#666',
    success: '#00beab',
    warning: '#ff9800',
    error: '#f44336',
    match: '#2196f3'
  }

  entry.innerHTML = `<span style="color: ${colors[log.type] || '#999'};">${log.timeStr || ''} ${log.message}</span>`
  logEl.insertBefore(entry, logEl.firstChild)

  // 限制显示条数
  while (logEl.children.length > 50) {
    logEl.removeChild(logEl.lastChild)
  }
}

// ========== 初始化 ==========

(async function init() {
  console.log('[BOSS助手] 正在初始化...')

  // 注入CSS样式
  const cssUrl = chrome.runtime.getURL('content.css')
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = cssUrl
  document.head.appendChild(link)

  // 注入悬浮面板
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectFloatingPanel()
      showInitStatus()
    })
  } else {
    injectFloatingPanel()
    showInitStatus()
  }
})()

async function showInitStatus() {
  const statusText = document.querySelector('#status-text')
  const logEl = document.querySelector('#panel-log')

  try {
    if (statusText) statusText.textContent = '⏳ 初始化中...'

    // 检查存储是否可用
    if (!chrome.storage || !chrome.storage.local) {
      if (statusText) {
        statusText.textContent = '❌ chrome.storage 不可用'
        statusText.style.color = '#f44336'
      }
      return
    }

    // 检查任务配置
    const allTasks = await getStorage('tasks')
    const enabledTasks = (allTasks || []).filter(t => !t.disabled)

    // 更新固定搜索条件区域
    const taskInfoEl = document.querySelector('#task-info-content')
    if (taskInfoEl && enabledTasks.length > 0) {
      const t = enabledTasks[0]
      taskInfoEl.innerHTML = `🔍 搜索: <b>${t.keyword}</b> | 🏷 别名: ${t.aliases?.join(', ') || '无'} | 📍 ${t.city || '全国'} | 💰 ${t.salary || '不限'} | 📅 ${t.experience || '不限'} | 🎓 ${t.degree || '不限'}`
    }

    if (logEl) {
      logEl.innerHTML = `<div style="color: #666;">📋 任务数: ${enabledTasks.length} / ${allTasks?.length || 0}</div>`
    }

    if (enabledTasks.length === 0) {
      if (statusText) {
        statusText.textContent = '⚠️ 请先在插件中配置任务'
        statusText.style.color = '#ff9800'
      }
      return
    }

    // 检查待执行任务
    const pending = await getStorage('autoApplyPending')
    if (pending && pending.task) {
      await setStorage('autoApplyPending', null)
      state.isRunning = true
      state.currentTask = pending.task
      state.currentPage = pending.page || 1
      updatePanelButtons(true)
      if (logEl) logEl.innerHTML += `<div style="color: #00beab;">🔄 自动恢复: ${pending.task.name || '未命名'}</div>`
      startAutoApply(pending.task, pending.taskIndex || 0)
      return
    }

    // 检查当前状态
    const status = await getStorage('status')
    updatePanel({ status })

    if (statusText) {
      statusText.textContent = `✅ 就绪 | ${enabledTasks.length} 个任务`
      statusText.style.color = '#00beab'
    }

    console.log('[BOSS助手] 初始化完成')
  } catch (err) {
    console.error('[BOSS助手] 初始化失败:', err)
    if (statusText) {
      statusText.textContent = '❌ 初始化失败: ' + err.message
      statusText.style.color = '#f44336'
    }
    if (logEl) {
      logEl.innerHTML += `<div style="color: #f44336;">❌ ${err.message}</div>`
    }
  }
}
