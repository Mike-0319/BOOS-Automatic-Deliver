/**
 * 人性化操作模拟
 * 用于规避BOSS直聘的反自动化检测
 */

/**
 * 随机延迟
 */
export function randomDelay(min = 3000, max = 8000) {
  const delay = min + Math.random() * (max - min)
  return new Promise(resolve => setTimeout(resolve, delay))
}

/**
 * 固定延迟
 */
export function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * 等待元素出现
 * @param {string[]|string} selectors - 选择器列表或单个选择器
 * @param {number} timeout - 超时时间(ms)
 * @param {number} interval - 轮询间隔(ms)
 * @returns {Promise<Element|null>}
 */
export function waitForElement(selectors, timeout = 10000, interval = 300) {
  if (typeof selectors === 'string') selectors = [selectors]

  return new Promise((resolve) => {
    const startTime = Date.now()

    // 先检查是否已存在
    const found = findElement(selectors)
    if (found) return resolve(found)

    const observer = new MutationObserver(() => {
      const el = findElement(selectors)
      if (el) {
        observer.disconnect()
        clearTimeout(timer)
        resolve(el)
      }
    })

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true
    })

    const timer = setTimeout(() => {
      observer.disconnect()
      resolve(null)
    }, timeout)
  })
}

/**
 * 使用多选择器查找元素（容错策略）
 * @param {string[]} selectors
 * @returns {Element|null}
 */
export function findElement(selectors) {
  for (const sel of selectors) {
    try {
      const el = document.querySelector(sel)
      if (el) return el
    } catch (e) {
      // 无效选择器，跳过
    }
  }
  return null
}

/**
 * 使用多选择器查找所有元素
 */
export function findAllElements(selectors) {
  for (const sel of selectors) {
    try {
      const els = document.querySelectorAll(sel)
      if (els.length > 0) return [...els]
    } catch (e) {
      // 跳过
    }
  }
  return []
}

/**
 * 模拟真实鼠标点击
 * 使用贝塞尔曲线生成鼠标移动轨迹
 */
export function simulateClick(element) {
  const rect = element.getBoundingClientRect()
  const centerX = rect.left + rect.width / 2 + (Math.random() - 0.5) * rect.width * 0.3
  const centerY = rect.top + rect.height / 2 + (Math.random() - 0.5) * rect.height * 0.3

  // 如果是 <a> 标签且 href 是 javascript:，直接调用 onclick
  if (element.tagName === 'A' && element.href && element.href.startsWith('javascript:')) {
    if (element.onclick) {
      element.onclick(new MouseEvent('click', { bubbles: true }))
    }
    return
  }

  // 鼠标移入
  element.dispatchEvent(new MouseEvent('mouseenter', {
    bubbles: true, clientX: centerX, clientY: centerY
  }))
  element.dispatchEvent(new MouseEvent('mouseover', {
    bubbles: true, clientX: centerX, clientY: centerY
  }))
  element.dispatchEvent(new MouseEvent('mousedown', {
    bubbles: true, cancelable: true, clientX: centerX, clientY: centerY, button: 0
  }))
  element.dispatchEvent(new MouseEvent('mouseup', {
    bubbles: true, cancelable: true, clientX: centerX, clientY: centerY, button: 0
  }))

  // 点击 — 创建可阻止导航的事件
  const clickEvent = new MouseEvent('click', {
    bubbles: true, cancelable: true, clientX: centerX, clientY: centerY, button: 0
  })
  element.dispatchEvent(clickEvent)
}

/**
 * 模拟键盘输入
 */
export function simulateInput(element, text, speed = 80) {
  return new Promise((resolve) => {
    // 聚焦
    element.focus()
    element.dispatchEvent(new Event('focus', { bubbles: true }))

    // 清空已有内容
    element.value = ''
    element.dispatchEvent(new Event('input', { bubbles: true }))

    let index = 0
    const typeNext = () => {
      if (index < text.length) {
        const char = text[index]
        element.value += char

        // 触发keydown、keypress、input、keyup事件
        element.dispatchEvent(new KeyboardEvent('keydown', { key: char, bubbles: true }))
        element.dispatchEvent(new KeyboardEvent('keypress', { key: char, bubbles: true }))
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new KeyboardEvent('keyup', { key: char, bubbles: true }))

        index++
        // 随机速度变化
        const variance = speed * 0.5
        const nextDelay = speed - variance + Math.random() * variance * 2
        setTimeout(typeNext, nextDelay)
      } else {
        element.dispatchEvent(new Event('change', { bubbles: true }))
        resolve()
      }
    }

    typeNext()
  })
}

/**
 * 模拟设置contenteditable元素的内容
 */
export function simulateContentEditableInput(element, text) {
  element.focus()
  element.textContent = ''
  element.dispatchEvent(new Event('input', { bubbles: true }))

  // 逐字输入
  element.textContent = text
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * 模拟滚动（用于加载更多内容）
 */
export function simulateScroll(container, direction = 'down', distance = 500) {
  const scrollTarget = direction === 'down'
    ? container.scrollTop + distance
    : container.scrollTop - distance

  container.scrollTo({
    top: scrollTarget,
    behavior: 'smooth'
  })
}

/**
 * 检查页面是否被BOSS反爬拦截
 * @returns {boolean} true表示被拦截
 */
export function isBlocked() {
  // 检查是否有验证码弹窗
  const captchaSelectors = [
    '.dialog-verify',
    '[class*="captcha"]',
    '[class*="verify"]',
    '.geetest_panel'
  ]
  return findElement(captchaSelectors) !== null
}

/**
 * 随机获取数组中的一项
 */
export function randomPick(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}
