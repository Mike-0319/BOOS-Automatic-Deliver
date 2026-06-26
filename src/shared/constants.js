/**
 * 常量定义
 */

// BOSS直聘页面URL模式
export const URL_PATTERNS = {
  SEARCH_PAGE: /zhipin\.com\/web\/geek\/job/,
  CHAT_PAGE: /zhipin\.com\/web\/geek\/chat/,
  HOME_PAGE: /zhipin\.com\/web\/geek(?!\/job|\/chat|\/recommend)/,
  RECOMMEND_PAGE: /zhipin\.com\/web\/geek\/recommend/,
}

// DOM选择器（多选择器容错策略）
export const SELECTORS = {
  // === 搜索结果页 ===
  jobCard: [
    '.job-card-wrapper',
    '[class*="job-card-wrapper"]',
    '.search-job-result li',
    '.job-list-box > div'
  ],
  jobName: [
    '.job-name',
    '[class*="job-name"]',
    '.job-title .name'
  ],
  companyName: [
    '.company-name',
    '[class*="company-name"]'
  ],
  salary: [
    '.salary',
    '[class*="salary"]'
  ],
  jobArea: [
    '.job-area',
    '[class*="job-area"]',
    '.job-area-wrapper'
  ],
  tagList: [
    '.tag-list span',
    '[class*="tag-plain"]'
  ],
  // 搜索输入框
  searchInput: [
    '.search-input input',
    '[class*="search-input"] input',
    '#search-input',
    'input[placeholder*="搜索"]',
    'input[placeholder*="职位"]'
  ],
  // 搜索按钮
  searchButton: [
    '.search-btn',
    '[class*="search-btn"]',
    'button[class*="search"]'
  ],
  // 投递/沟通按钮
  applyButton: [
    '.btn-startchat',
    '[class*="btn-startchat"]',
    '.op-btn-chat',
    '[class*="op-btn-chat"]'
  ],
  // 分页
  pagination: [
    '.pagination',
    '[class*="pagination"]',
    '.job-list-box + div'
  ],
  paginationNext: [
    '.pagination-next',
    '[class*="pagination"] .next',
    'a[ka="next"]'
  ],
  paginationActive: [
    '.pagination .active',
    '[class*="pagination"] [class*="active"]'
  ],
  // 筛选条件区域
  filterArea: [
    '.filter-box',
    '[class*="filter-box"]',
    '.search-filter'
  ],

  // === 聊天页 ===
  chatInput: [
    '.chat-input',
    '[class*="chat-input"] [contenteditable]',
    '.chat-editor [contenteditable]',
    'div[contenteditable="true"]'
  ],
  chatSendBtn: [
    '.btn-send',
    '[class*="btn-send"]',
    '[class*="chat-send"]'
  ],
  chatResumeBtn: [
    // "发送简历"相关按钮
    '[class*="resume"]',
    'button[class*="resume"]',
  ],
  chatAttachBtn: [
    // 附件按钮
    '[class*="attach"]',
    '[class*="file"]',
    '[class*="upload"]'
  ],
  chatConversationList: [
    '.chat-list',
    '[class*="chat-list"]',
    '.conversation-list'
  ],
  chatConversationItem: [
    '.chat-item',
    '[class*="chat-item"]',
    '.conversation-item'
  ],
  chatMessageList: [
    '.chat-message',
    '[class*="chat-message"]',
    '.message-list'
  ],
  // BOSS直聘附件简历选择弹窗
  resumeSelectModal: [
    '[class*="resume-select"]',
    '[class*="resume-modal"]',
    '[class*="resume-list"]'
  ],
}

// 城市代码映射
export const CITY_CODES = {
  '全国': '100010000',
  '北京': '101010100',
  '上海': '101020100',
  '广州': '101280100',
  '深圳': '101280600',
  '杭州': '101210100',
  '成都': '101270100',
  '南京': '101190100',
  '武汉': '101200100',
  '西安': '101110100',
  '苏州': '101190400',
  '长沙': '101250100',
  '郑州': '101180100',
  '重庆': '101040100',
  '天津': '101030100',
  '厦门': '101230200',
  '青岛': '101120200',
  '大连': '101070200',
  '宁波': '101210400',
  '合肥': '101220100',
  '福州': '101230100',
  '无锡': '101190200',
  '东莞': '101281600',
  '佛山': '101280800',
}

// 学历等级
export const DEGREE_LEVELS = [
  '不限',
  '初中及以下',
  '中专/中技',
  '高中',
  '大专',
  '本科',
  '硕士',
  '博士'
]

// 薪资范围选项
export const SALARY_RANGES = [
  '不限',
  '3K以下',
  '3-5K',
  '5-10K',
  '10-20K',
  '20-50K',
  '50K以上'
]

// 经验要求选项
export const EXPERIENCE_OPTIONS = [
  '不限',
  '在校生',
  '应届生',
  '1年以内',
  '1-3年',
  '3-5年',
  '5-10年',
  '10年以上'
]

// 消息类型（用于 Background ↔ Content Script 通信）
export const MSG_TYPES = {
  // 启动/停止
  START_AUTO_APPLY: 'start_auto_apply',
  STOP_AUTO_APPLY: 'stop_auto_apply',
  PAUSE_AUTO_APPLY: 'pause_auto_apply',
  RESUME_AUTO_APPLY: 'resume_auto_apply',
  // 状态
  GET_STATUS: 'get_status',
  STATUS_UPDATE: 'status_update',
  // 日志
  APPEND_LOG: 'append_log',
  GET_LOGS: 'get_logs',
  // 聊天
  START_CHAT_LISTENER: 'start_chat_listener',
  STOP_CHAT_LISTENER: 'stop_chat_listener',
  // 配置更新
  CONFIG_UPDATED: 'config_updated',
  // 任务完成
  TASK_COMPLETED: 'task_completed',
  ALL_TASKS_COMPLETED: 'all_tasks_completed',
}

// 学历等级数值比较
export function degreeToNum(degree) {
  return DEGREE_LEVELS.indexOf(degree)
}
