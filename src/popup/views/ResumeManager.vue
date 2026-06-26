<template>
  <div class="resume-manager">
    <!-- 简历截图管理 -->
    <div class="section">
      <div class="section-title">📄 简历截图管理</div>
      <div style="font-size: 12px; color: #888; margin-bottom: 10px;">
        上传简历截图，开启的图片会按顺序依次在聊天中发送。拖拽可调整发送顺序。
      </div>

      <div v-if="resumeImages.length === 0" class="empty-state">
        <div class="empty-state-icon">📷</div>
        <p>还没有上传简历截图</p>
      </div>

      <!-- 可拖拽排序的图片列表 -->
      <div class="resume-list" ref="listRef">
        <div
          v-for="(img, index) in resumeImages"
          :key="img.id || index"
          class="resume-item"
          :class="{
            'resume-disabled': !img.enabled,
            'resume-default': index === defaultImageIndex
          }"
          draggable="true"
          @dragstart="onDragStart($event, index)"
          @dragover.prevent="onDragOver($event, index)"
          @dragend="onDragEnd"
          @drop.prevent="onDrop($event, index)"
        >
          <div class="resume-drag-handle" title="拖拽排序">⋮⋮</div>

          <div class="resume-thumb">
            <img :src="img.base64" :alt="img.name" v-if="img.base64">
            <span v-else class="resume-thumb-placeholder">📄</span>
          </div>

          <div class="resume-info">
            <div class="resume-name">{{ img.name }}</div>
            <div class="resume-meta">
              序号 {{ index + 1 }}
              <span v-if="index === defaultImageIndex" class="resume-tag-default">默认</span>
            </div>
          </div>

          <div class="resume-actions">
            <!-- 启用/禁用开关 -->
            <label class="toggle-switch" :title="img.enabled ? '已启用' : '已禁用'">
              <input
                type="checkbox"
                :checked="img.enabled"
                @change="toggleEnabled(index)"
              >
              <span class="toggle-slider"></span>
            </label>

            <!-- 设为默认 -->
            <button
              v-if="index !== defaultImageIndex && img.enabled"
              class="btn btn-secondary btn-sm"
              @click="setDefaultImage(index)"
              title="设为默认"
            >
              ⭐
            </button>

            <!-- 删除 -->
            <button
              class="btn btn-danger btn-sm"
              @click="removeImage(index)"
              title="删除"
            >
              ✕
            </button>
          </div>
        </div>
      </div>

      <!-- 上传按钮 -->
      <div style="margin-top: 10px;">
        <label class="btn btn-secondary" style="cursor: pointer;">
          📎 上传简历截图
          <input
            type="file"
            accept="image/*"
            multiple
            style="display: none;"
            @change="handleUpload"
          >
        </label>
        <span style="font-size: 11px; color: #999; margin-left: 8px;">
          已上传 {{ resumeImages.length }} 张
          ({{ enabledCount }} 张启用中)
        </span>
      </div>
    </div>

    <!-- 发送队列预览 -->
    <div class="section" v-if="enabledCount > 0">
      <div class="section-title">📤 发送队列预览</div>
      <div class="queue-preview">
        <div
          v-for="(img, i) in enabledImages"
          :key="i"
          class="queue-item"
        >
          <span class="queue-num">{{ i + 1 }}</span>
          <span class="queue-name">{{ img.name }}</span>
          <span v-if="i === 0" class="queue-badge">最先发送</span>
        </div>
      </div>
    </div>

    <!-- BOSS附件简历 -->
    <div class="section">
      <div class="section-title">📎 BOSS附件简历</div>
      <div style="font-size: 12px; color: #888; margin-bottom: 10px;">
        在BOSS平台上已上传的简历名称，插件会自动选择发送
      </div>

      <div class="form-group">
        <label class="label">默认发送的附件简历名称</label>
        <input
          class="input"
          v-model="attachedResumeName"
          placeholder="如: 前端开发简历.pdf"
          @blur="saveAttachedResume"
        >
        <div style="font-size: 11px; color: #999; margin-top: 4px;">
          填写你在BOSS直聘上传的简历文件名（完全匹配）
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { getStorage, setStorage, generateId } from '../../shared/storage.js'

const emit = defineEmits(['save'])

const resumeImages = ref([])
const defaultImageIndex = ref(0)
const attachedResumeName = ref('')
const listRef = ref(null)

// 拖拽状态
let dragIndex = -1

const enabledCount = computed(() => resumeImages.value.filter(img => img.enabled).length)
const enabledImages = computed(() => resumeImages.value.filter(img => img.enabled))

onMounted(async () => {
  const images = await getStorage('resumeImages') || []
  // 确保每张图片有 id 和 enabled 字段
  resumeImages.value = images.map(img => ({
    ...img,
    id: img.id || generateId(),
    enabled: img.enabled !== false, // 默认启用
  }))
  defaultImageIndex.value = await getStorage('defaultResumeImageIndex') || 0
  attachedResumeName.value = await getStorage('defaultAttachedResumeName') || ''
})

// ========== 上传 ==========
function handleUpload(event) {
  const files = event.target.files
  if (!files) return

  for (const file of files) {
    const reader = new FileReader()
    reader.onload = async (e) => {
      resumeImages.value.push({
        id: generateId(),
        name: file.name,
        base64: e.target.result,
        size: file.size,
        enabled: true,
      })
      await saveData()
    }
    reader.readAsDataURL(file)
  }
  event.target.value = ''
}

// ========== 删除 ==========
async function removeImage(index) {
  if (confirm(`确定删除 "${resumeImages.value[index].name}" 吗？`)) {
    resumeImages.value.splice(index, 1)
    // 修正默认索引
    if (defaultImageIndex.value >= resumeImages.value.length) {
      defaultImageIndex.value = Math.max(0, resumeImages.value.length - 1)
    }
    await saveData()
  }
}

// ========== 设为默认 ==========
async function setDefaultImage(index) {
  defaultImageIndex.value = index
  await setStorage('defaultResumeImageIndex', index)
  emit('save')
}

// ========== 启用/禁用 ==========
async function toggleEnabled(index) {
  resumeImages.value[index].enabled = !resumeImages.value[index].enabled
  await saveData()
}

// ========== 拖拽排序 ==========
function onDragStart(event, index) {
  dragIndex = index
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', index)
  // 添加拖拽样式
  event.target.closest('.resume-item').classList.add('dragging')
}

function onDragOver(event, index) {
  event.dataTransfer.dropEffect = 'move'
  // 高亮放置位置
  const items = listRef.value?.querySelectorAll('.resume-item')
  if (items) {
    items.forEach(item => item.classList.remove('drag-over'))
    items[index]?.classList.add('drag-over')
  }
}

function onDrop(event, index) {
  if (dragIndex === -1 || dragIndex === index) return

  const item = resumeImages.value.splice(dragIndex, 1)[0]
  resumeImages.value.splice(index, 0, item)

  // 修正默认索引
  if (defaultImageIndex.value === dragIndex) {
    defaultImageIndex.value = index
  } else if (dragIndex < defaultImageIndex.value && index >= defaultImageIndex.value) {
    defaultImageIndex.value--
  } else if (dragIndex > defaultImageIndex.value && index <= defaultImageIndex.value) {
    defaultImageIndex.value++
  }

  dragIndex = -1
  saveData()
}

function onDragEnd(event) {
  dragIndex = -1
  // 清除所有拖拽样式
  const items = listRef.value?.querySelectorAll('.resume-item')
  if (items) {
    items.forEach(item => {
      item.classList.remove('dragging')
      item.classList.remove('drag-over')
    })
  }
}

// ========== 保存 ==========
async function saveData() {
  await setStorage('resumeImages', resumeImages.value)
  if (defaultImageIndex.value >= resumeImages.value.length) {
    defaultImageIndex.value = Math.max(0, resumeImages.value.length - 1)
  }
  await setStorage('defaultResumeImageIndex', defaultImageIndex.value)
  emit('save')
}

async function saveAttachedResume() {
  await setStorage('defaultAttachedResumeName', attachedResumeName.value.trim())
  emit('save')
}
</script>

<style scoped>
.resume-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.resume-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: white;
  border: 1px solid #e8e8e8;
  border-radius: 8px;
  cursor: grab;
  transition: all 0.2s;
  user-select: none;
}

.resume-item:hover {
  border-color: #00beab;
  box-shadow: 0 2px 8px rgba(0, 190, 171, 0.1);
}

.resume-item.dragging {
  opacity: 0.4;
  border-color: #00beab;
}

.resume-item.drag-over {
  border-top: 3px solid #00beab;
}

.resume-disabled {
  opacity: 0.5;
  background: #fafafa;
}

.resume-disabled:hover {
  opacity: 0.7;
}

.resume-drag-handle {
  color: #ccc;
  font-size: 14px;
  letter-spacing: 2px;
  cursor: grab;
  flex-shrink: 0;
}

.resume-drag-handle:hover {
  color: #999;
}

.resume-thumb {
  width: 40px;
  height: 40px;
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
  background: #f5f5f5;
  display: flex;
  align-items: center;
  justify-content: center;
}

.resume-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.resume-thumb-placeholder {
  font-size: 18px;
}

.resume-info {
  flex: 1;
  min-width: 0;
}

.resume-name {
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.resume-meta {
  font-size: 11px;
  color: #999;
  margin-top: 2px;
}

.resume-tag-default {
  display: inline-block;
  padding: 0 6px;
  background: #00beab;
  color: white;
  border-radius: 8px;
  font-size: 10px;
  margin-left: 4px;
}

.resume-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

/* 开关样式 */
.toggle-switch {
  position: relative;
  display: inline-block;
  width: 36px;
  height: 20px;
  cursor: pointer;
}

.toggle-switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.toggle-slider {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: #ccc;
  border-radius: 20px;
  transition: 0.3s;
}

.toggle-slider::before {
  content: '';
  position: absolute;
  height: 16px;
  width: 16px;
  left: 2px;
  bottom: 2px;
  background: white;
  border-radius: 50%;
  transition: 0.3s;
}

.toggle-switch input:checked + .toggle-slider {
  background: #00beab;
}

.toggle-switch input:checked + .toggle-slider::before {
  transform: translateX(16px);
}

/* 队列预览 */
.queue-preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.queue-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: #f0faf9;
  border-radius: 6px;
  font-size: 12px;
}

.queue-num {
  width: 20px;
  height: 20px;
  background: #00beab;
  color: white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  flex-shrink: 0;
}

.queue-name {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.queue-badge {
  font-size: 10px;
  color: #00beab;
  font-weight: 600;
  flex-shrink: 0;
}
</style>
