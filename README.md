# BOSS直聘自动投递助手

> 一款基于 Chrome Extension Manifest V3 的浏览器插件，帮助求职者在 BOSS 直聘平台上自动搜索岗位、智能匹配并批量投递简历，大幅提升求职效率。

## 📖 目录

- [功能特性](#-功能特性)
- [架构概览](#-架构概览)
- [技术栈](#-技术栈)
- [项目结构](#-项目结构)
- [快速开始](#-快速开始)
- [构建系统详解](#-构建系统详解)
- [使用指南](#-使用指南)
- [配置参考](#-配置参考)
- [通信机制](#-通信机制)
- [注意事项](#-注意事项)
- [许可证](#-许可证)

---

## ✨ 功能特性

### 🔍 搜索与筛选

| 功能 | 说明 |
|------|------|
| 自动关键词搜索 | 自动填写 BOSS 直聘搜索框并触发搜索，无需手动输入 |
| 城市筛选 | 支持 24 个热门城市（北京、上海、广州、深圳、杭州、成都等），使用城市编码精准定位 |
| 薪资范围 | 支持 7 档薪资筛选：3K以下、3-5K、5-10K、10-20K、20-50K、50K以上 |
| 经验要求 | 支持 8 档经验筛选：在校生、应届生、1年以内、1-3年、3-5年、5-10年、10年以上 |
| 学历要求 | 支持 8 档学历筛选：初中及以下到博士 |
| 岗位别名 | 为同一目标岗位配置多个别名关键词，如"前端开发"可匹配"Web前端"、"FE工程师"等 |
| 排除词过滤 | 自动跳过包含指定排除词的岗位（如"外包"、"驻场"），避免无效投递 |
| 多选择器容错 | DOM 选择器采用多候选策略，BOSS 直聘改版后仍能正常工作 |

### 💬 投递与沟通

| 功能 | 说明 |
|------|------|
| 多任务队列 | 配置多个搜索任务，系统自动依次执行，每个任务独立配置关键词、筛选条件 |
| 一键投递 | 自动点击"立即沟通"按钮，完成岗位投递 |
| 智能话术 | 多模板话术管理，在聊天中自动发送打招呼消息 |
| 变量替换 | 话术模板支持动态变量：`{jobName}`（岗位名）、`{companyName}`（公司名）、`{salary}`（薪资） |
| 图片简历 | 上传简历截图，在聊天中自动发送给 HR |
| 附件简历 | 自动发送 BOSS 平台上已上传的附件简历 |
| 聊天监听 | 可选开启聊天监听，自动处理新会话的消息发送 |

### 🤖 人性化与安全

| 功能 | 说明 |
|------|------|
| 随机延迟 | 操作间随机延迟（默认 3-8 秒），模拟真实操作节奏 |
| 贝塞尔曲线鼠标 | 模拟真实鼠标移动轨迹，避免机械式直线移动 |
| 逐字键盘输入 | 模拟真实打字速度，每字符带随机速度变化 |
| 验证码检测 | 自动检测验证码弹窗，发现后暂停操作避免触发风控 |
| 每日限额 | 默认每日投递上限 150 次（可自定义），防止过度操作 |
| 平滑滚动 | 使用 `smooth` 滚动加载更多内容，模拟用户浏览行为 |

### 📊 状态面板

| 功能 | 说明 |
|------|------|
| 悬浮面板 | 页面右侧显示悬浮操作面板，不遮挡主要内容 |
| 实时进度 | 显示当前任务进度、已投递数量、已跳过数量 |
| 运行日志 | 实时显示操作日志，支持最多 500 条（可配置） |
| 任务控制 | 支持开始、暂停、继续、停止操作 |

---

## 🏗 架构概览

```
┌─────────────────────────────────────────────────────────┐
│                     Chrome Extension                      │
├─────────────┬───────────────────┬───────────────────────┤
│   Popup     │   Background      │   Content Scripts      │
│  (Vue 3)    │  (Service Worker) │   (Vanilla JS)         │
│             │                   │                         │
│ Settings    │  消息路由中心      │  ┌─ search/index.js    │
│ Task Mgr    │  定时任务管理      │  │   搜索页自动投递     │
│ Template    │  状态协调          │  │                      │
│ Resume      │                   │  ├─ chat/index.js      │
│             │                   │  │   聊天页自动发送     │
│             │                   │  │                      │
│             │                   │  └─ panel/main.js      │
│             │                   │     悬浮状态面板        │
├─────────────┴───────────────────┴───────────────────────┤
│                   chrome.storage.local                    │
│              (任务配置、话术模板、简历、日志)                │
└─────────────────────────────────────────────────────────┘
```

**数据流：**
1. **Popup** 中配置任务、话术、简历 → 写入 `chrome.storage.local`
2. **Content Script（搜索页）** 读取任务配置 → 自动搜索、匹配、投递 → 通过 Messenger 更新状态
3. **Content Script（聊天页）** 读取话术模板和简历 → 自动发送消息和简历
4. **Background（Service Worker）** 作为消息中转站，协调各模块通信，管理定时任务
5. **状态面板** 实时接收状态更新，展示投递进度和日志

---

## 🛠 技术栈

| 类别 | 技术 | 版本 | 说明 |
|------|------|------|------|
| 前端框架 | Vue 3 | ^3.4.21 | Popup 页面 UI 框架 |
| 构建工具 | Vite | ^5.2.0 | 开发/生产构建 |
| Vue 插件 | @vitejs/plugin-vue | ^5.0.4 | Vue SFC 编译支持 |
| 浏览器扩展 | Chrome Extension MV3 | — | 最新清单规范 |
| 打包工具 | archiver | ^6.0.1 | ZIP 发布包生成 |
| 样式 | 原生 CSS | — | 无额外 CSS 框架 |
| 运行时 | ES Modules | — | 使用 `type: "module"` |

---

## 📁 项目结构

```
boos-ai/
├── manifest.json                    # Chrome 扩展清单文件（MV3）
├── package.json                     # 项目依赖与 npm 脚本
├── package-lock.json                # 依赖锁定文件
├── vite.config.js                   # Vite 构建配置（ZIP 打包用）
├── popup.html                       # 弹出页 HTML 入口
├── README.md                        # 项目说明文档
│
├── scripts/
│   ├── build.js                     # 自定义构建脚本（核心）
│   └── zip.js                       # ZIP 打包脚本
│
├── public/
│   └── icons/
│       ├── icon16.png               # 扩展图标 16×16
│       ├── icon48.png               # 扩展图标 48×48
│       └── icon128.png              # 扩展图标 128×128
│
├── src/
│   ├── background/
│   │   └── index.js                 # Service Worker 后台脚本
│   │                                #   - 消息路由与转发
│   │                                #   - 定时任务管理（Chrome Alarms）
│   │                                #   - 标签页状态协调
│   │
│   ├── content/
│   │   ├── search/
│   │   │   └── index.js             # 搜索页内容脚本（~34KB）
│   │   │                            #   - 自动填写搜索条件
│   │   │                            #   - 岗位卡片解析与匹配
│   │   │                            #   - 自动投递操作
│   │   │                            #   - 分页翻页控制
│   │   │                            #   - 悬浮面板注入
│   │   │
│   │   ├── chat/
│   │   │   └── index.js             # 聊天页内容脚本（~21KB）
│   │   │                            #   - 聊天会话监听
│   │   │                            #   - 自动发送话术消息
│   │   │                            #   - 自动发送图片/附件简历
│   │   │                            #   - contenteditable 编辑器操作
│   │   │
│   │   └── panel/
│   │       └── main.js              # 悬浮状态面板注入脚本
│   │
│   ├── popup/
│   │   ├── index.html               # Popup 页面模板
│   │   ├── main.js                  # Vue 应用入口
│   │   ├── App.vue                  # 根组件（Tab 导航）
│   │   └── views/
│   │       ├── SettingsView.vue     # ⚙️ 设置页面
│   │       │                        #   - 延迟配置
│   │       │                        #   - 每日限额
│   │       │                        #   - 聊天监听开关
│   │       │
│   │       ├── TaskManager.vue      # 📋 任务管理
│   │       │                        #   - 任务 CRUD
│   │       │                        #   - 搜索关键词/别名/排除词
│   │       │                        #   - 城市/薪资/经验/学历筛选
│   │       │
│   │       ├── TemplateManager.vue  # 💬 话术模板管理
│   │       │                        #   - 多模板 CRUD
│   │       │                        #   - 变量替换预览
│   │       │                        #   - 默认模板选择
│   │       │
│   │       └── ResumeManager.vue    # 📄 简历管理
│   │                                #   - 图片简历上传/预览
│   │                                #   - 附件简历名称配置
│   │                                #   - 默认简历选择
│   │
│   ├── shared/
│   │   ├── constants.js             # 常量定义
│   │   │                            #   - URL 页面模式匹配
│   │   │                            #   - DOM 选择器（多候选容错）
│   │   │                            #   - 城市编码映射（24 城市）
│   │   │                            #   - 学历/薪资/经验选项
│   │   │                            #   - 消息类型枚举
│   │   │
│   │   ├── humanizer.js             # 人性化操作工具
│   │   │                            #   - 随机延迟（randomDelay）
│   │   │                            #   - DOM 元素等待（waitForElement）
│   │   │                            #   - 多选择器查找（findElement）
│   │   │                            #   - 贝塞尔曲线鼠标模拟（simulateClick）
│   │   │                            #   - 逐字键盘输入（simulateInput）
│   │   │                            #   - 平滑滚动（simulateScroll）
│   │   │                            #   - 验证码检测（isBlocked）
│   │   │
│   │   ├── messenger.js             # 消息通信封装
│   │   │                            #   - sendMessage（→ Background）
│   │   │                            #   - sendToContent（→ Content Script）
│   │   │                            #   - onMessage（消息监听）
│   │   │                            #   - broadcastToTabs（标签页广播）
│   │   │
│   │   └── storage.js               # 存储管理模块
│   │                                #   - chrome.storage.local 封装
│   │                                #   - 默认值管理
│   │                                #   - 日志追加/清空
│   │                                #   - ID 生成器
│   │
│   └── styles/
│       ├── content.css              # 内容脚本样式（悬浮面板）
│       └── popup.css                # 弹出页样式（完整 UI）
│
└── dist/                            # 构建输出目录（已 gitignore）
```

---

## 🚀 快速开始

### 环境要求

- **Node.js** >= 16（推荐 18+）
- **Chrome 浏览器** >= 88（需支持 MV3）
- **操作系统**：Windows / macOS / Linux

### 1. 克隆项目

```bash
git clone https://github.com/Mike-0319/BOOS-Automatic-Deliver.git
cd BOOS-Automatic-Deliver
```

### 2. 安装依赖

```bash
npm install
```

### 3. 构建项目

```bash
npm run build
```

### 4. 加载到 Chrome

1. 打开 Chrome 浏览器，地址栏输入 `chrome://extensions`
2. 开启右上角 **"开发者模式"** 开关
3. 点击左上角 **"加载已解压的扩展程序"**
4. 选择项目根目录下的 `dist` 文件夹
5. 扩展图标将出现在浏览器工具栏中

---

## 🔧 构建系统详解

本项目采用**自定义多阶段构建**策略，而非单一 Vite 构建，原因如下：

### 为什么需要特殊构建？

Chrome Extension 的 Content Script 运行在网页上下文中，**不支持 ES Module 的 `import` 语句**。因此必须将所有 Content Script 的依赖打包为单文件。

### 构建流程（`scripts/build.js`）

```
阶段 1: 构建 Popup + Background
  ├── 输入: popup.html, src/background/index.js
  ├── 输出: dist/popup.js, dist/background.js, dist/popup.html
  ├── 特点: 允许代码分割（chunks/）
  └── 依赖: Vue 3 会被正确 chunk

阶段 2: 构建 content-search
  ├── 输入: src/content/search/index.js
  ├── 输出: dist/content-search.js
  ├── 特点: lib 模式，内联所有依赖为单文件
  └── 验证: 检查无 chunk 引用

阶段 3: 构建 content-chat
  ├── 输入: src/content/chat/index.js
  ├── 输出: dist/content-chat.js
  ├── 特点: lib 模式，内联所有依赖为单文件
  └── 验证: 检查无 chunk 引用

阶段 4: 复制静态资源
  ├── manifest.json → dist/manifest.json
  └── src/styles/content.css → dist/content.css

阶段 5: 构建验证
  ├── 检查所有必需文件存在
  ├── 输出各文件大小
  └── 验证 Content Script 无外部 import
```

### npm 脚本

| 命令 | 说明 | 适用场景 |
|------|------|----------|
| `npm run dev` | 运行 `scripts/build.js` 构建 | 开发（当前无 watch 模式） |
| `npm run build` | 同上，运行 `scripts/build.js` | 生产构建 |
| `npm run zip` | Vite 构建 + ZIP 打包 | 发布到 Chrome Web Store |

---

## 📖 使用指南

### 第一步：配置任务

1. 点击浏览器工具栏中的扩展图标，打开 Popup 设置页
2. 切换到 **「任务管理」** 标签
3. 点击 **「添加任务」**，填写：
   - **搜索关键词**：如 `前端开发`
   - **岗位别名**（每行一个）：如 `Web前端`、`FE工程师`、`前端`
   - **排除词**（每行一个）：如 `外包`、`驻场`、`外派`
   - **筛选条件**：选择城市、薪资范围、经验要求、学历要求
4. 可添加多个任务，系统将按顺序依次执行

### 第二步：配置话术

1. 切换到 **「话术模板」** 标签
2. 编辑话术内容，支持以下变量：
   - `{jobName}` — 当前岗位名称
   - `{companyName}` — 当前公司名称
   - `{salary}` — 当前薪资范围
3. 示例话术：
   ```
   您好！我对贵公司的{jobName}岗位非常感兴趣，我有相关经验，期待与您进一步沟通！
   ```
4. 选择一个模板作为默认话术

### 第三步：配置简历（可选）

1. 切换到 **「简历管理」** 标签
2. **图片简历**：上传简历截图（支持多张，投递时随机选择）
3. **附件简历**：填写 BOSS 平台上已上传附件简历的名称

### 第四步：调整设置（可选）

1. 切换到 **「设置」** 标签
2. 调整参数：
   - **最小延迟**：操作间最小等待时间（默认 3000ms）
   - **最大延迟**：操作间最大等待时间（默认 8000ms）
   - **翻页延迟**：翻页时的等待时间（默认 5000ms）
   - **每日限额**：每日最大投递次数（默认 150 次）
   - **聊天监听**：是否自动监听新聊天会话
   - **自动发送问候**：投递后是否自动在聊天中发送话术
   - **自动发送简历图片**：是否自动发送简历截图
   - **自动发送附件简历**：是否自动发送附件简历

### 第五步：开始投递

1. 打开 BOSS 直聘搜索页面（`zhipin.com/web/geek/job*`）
2. 页面右侧将自动出现 **悬浮操作面板**
3. 面板显示当前任务信息和操作按钮
4. 点击 **「开始」** 启动自动投递
5. 随时可通过面板 **暂停** 或 **停止**
6. 所有操作日志实时显示在面板中

---

## 📋 配置参考

### 存储数据结构

所有配置存储在 `chrome.storage.local` 中：

```javascript
{
  // 搜索任务列表
  tasks: [
    {
      id: "id_xxx",
      keyword: "前端开发",           // 搜索关键词
      aliases: ["Web前端", "FE"],    // 岗位别名
      excludes: ["外包", "驻场"],     // 排除词
      city: "101010100",             // 城市编码
      salary: "10-20K",              // 薪资范围
      experience: "3-5年",           // 经验要求
      degree: "本科",                // 学历要求
      enabled: true                  // 是否启用
    }
  ],

  // 话术模板列表
  templates: [
    {
      id: "id_xxx",
      name: "默认话术",
      content: "您好！我对{jobName}岗位感兴趣...",
      enabled: true
    }
  ],
  defaultTemplateId: "id_xxx",       // 默认话术模板 ID

  // 简历配置
  resumeImages: [],                  // Base64 简历图片数组
  defaultResumeImageIndex: 0,        // 默认简历图片索引
  defaultAttachedResumeName: "",     // 附件简历名称

  // 聊天设置
  chatSettings: {
    autoListen: false,               // 自动监听新聊天
    autoSendGreeting: true,          // 自动发送问候
    autoSendResumeImg: true,         // 自动发送简历图片
    autoSendAttachedResume: true     // 自动发送附件简历
  },

  // 全局设置
  settings: {
    minDelay: 3000,                  // 最小延迟 (ms)
    maxDelay: 8000,                  // 最大延迟 (ms)
    pageDelay: 5000,                 // 翻页延迟 (ms)
    maxLogs: 500                     // 最大日志条数
  },

  // 运行状态
  status: {
    isRunning: false,
    currentTaskIndex: -1,
    currentPage: 1,
    totalApplied: 0,
    dailyLimit: 150,
    taskApplied: 0,
    taskSkipped: 0
  },

  // 日志
  logs: []
}
```

### 支持的城市

全国、北京、上海、广州、深圳、杭州、成都、南京、武汉、西安、苏州、长沙、郑州、重庆、天津、厦门、青岛、大连、宁波、合肥、福州、无锡、东莞、佛山

---

## 📡 通信机制

各模块之间通过 Chrome Extension Message API 进行通信：

```
Popup ←→ Background ←→ Content Scripts
              ↕
        chrome.storage.local
```

### 消息类型

| 类型 | 方向 | 说明 |
|------|------|------|
| `start_auto_apply` | Popup → Background → Content | 启动自动投递 |
| `stop_auto_apply` | Popup → Background → Content | 停止自动投递 |
| `pause_auto_apply` | Popup → Background → Content | 暂停自动投递 |
| `resume_auto_apply` | Popup → Background → Content | 恢复自动投递 |
| `status_update` | Content → Background → Popup | 状态更新推送 |
| `append_log` | Content → Background | 追加运行日志 |
| `config_updated` | Popup → Content | 配置变更通知 |
| `task_completed` | Content → Background | 单任务完成 |
| `all_tasks_completed` | Content → Background | 所有任务完成 |
| `start_chat_listener` | Background → Content | 启动聊天监听 |
| `stop_chat_listener` | Background → Content | 停止聊天监听 |

---

## ⚠️ 注意事项

### 使用建议

- **操作间隔**：建议保持默认延迟设置（3-8 秒），过快可能触发 BOSS 直聘的反爬机制
- **每日限额**：BOSS 直聘平台对每日投递有数量限制，建议不超过 150 次/天
- **验证码处理**：插件会自动检测验证码弹窗并暂停，需手动完成验证后继续
- **网络环境**：建议在网络稳定的环境下使用，避免因网络问题导致操作中断

### 技术说明

- 插件通过 **DOM 操作** 模拟用户行为，而非调用 BOSS 直聘 API
- 利用已登录的浏览器会话，无需额外输入账号密码
- Content Script 使用**多选择器容错策略**，适应 BOSS 直聘页面的小幅改版
- 所有操作模拟真实用户行为（鼠标轨迹、键盘输入、随机延迟）

### 免责声明

> **本插件仅供学习交流和技术研究使用。**
> 
> 使用者应遵守 BOSS 直聘平台的用户协议和相关规定。因使用本插件产生的任何后果（包括但不限于账号限制、封禁等），由使用者自行承担。开发者不对因使用本插件造成的任何损失负责。

---

## 📄 许可证

[MIT License](https://opensource.org/licenses/MIT)

Copyright (c) 2024 BOOS-Automatic-Deliver
