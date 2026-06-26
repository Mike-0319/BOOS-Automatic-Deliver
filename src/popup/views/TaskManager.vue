<template>
  <div class="task-manager">
    <div class="section">
      <div class="section-title">
        📋 搜索任务队列
        <button class="btn btn-primary btn-sm" style="margin-left: auto;" @click="addTask">
          + 新建任务
        </button>
      </div>

      <!-- 任务列表 -->
      <div v-if="tasks.length === 0" class="empty-state">
        <div class="empty-state-icon">📭</div>
        <p>还没有搜索任务</p>
        <p style="font-size: 11px; margin-top: 4px;">点击"新建任务"开始配置</p>
      </div>

      <div
        v-for="(task, index) in tasks"
        :key="task.id"
        class="task-card"
        :style="{ opacity: task.disabled ? 0.5 : 1 }"
      >
        <div class="task-card-header">
          <span class="task-card-title">
            {{ task.name || `任务 ${index + 1}` }}
            <span v-if="task.disabled" style="color: #999; font-size: 11px; font-weight: normal;">(已禁用)</span>
          </span>
          <div class="task-card-actions">
            <label class="toggle-switch" :title="task.disabled ? '点击启用' : '点击禁用'">
              <input type="checkbox" :checked="!task.disabled" @change="toggleTask(index)">
              <span class="toggle-slider"></span>
            </label>
            <button class="btn btn-secondary btn-sm" @click="editTask(index)">编辑</button>
            <button class="btn btn-danger btn-sm" @click="removeTask(index)">删除</button>
          </div>
        </div>
        <div class="task-card-info">
          🔍 搜索: <b>{{ task.keyword || '未设置' }}</b><br>
          🏷 别名: <span v-if="task.aliases?.length">{{ task.aliases.join(', ') }}</span>
                    <span v-else style="color: #ccc;">未设置</span><br>
          🚫 排除: <span v-if="task.excludeWords?.length">{{ task.excludeWords.join(', ') }}</span>
                    <span v-else style="color: #ccc;">无</span><br>
          📍 {{ task.city || '全国' }} | 💰 {{ task.salary || '不限' }} | 📅 {{ task.experience || '不限' }} | 🎓 {{ task.degree || '不限' }}
        </div>
      </div>
    </div>

    <!-- 编辑弹窗 -->
    <div v-if="showEditor" class="modal-overlay" @click.self="cancelEdit">
      <div class="modal" style="width: 380px; max-height: 85vh; overflow-y: auto;">
        <div class="modal-title" style="margin-bottom: 8px;">{{ editingIndex >= 0 ? '编辑任务' : '新建任务' }}</div>

        <div class="form-row" style="margin-bottom: 8px;">
          <div class="form-group" style="margin-bottom: 0;">
            <label class="label">任务名称</label>
            <input class="input" v-model="editForm.name" placeholder="如: 前端开发投递" style="padding: 6px 10px;">
          </div>
          <div class="form-group" style="margin-bottom: 0;">
            <label class="label">搜索关键词 *</label>
            <input class="input" v-model="editForm.keyword" placeholder="如: 前端开发" style="padding: 6px 10px;">
          </div>
        </div>

        <div class="form-group" style="margin-bottom: 8px;">
          <label class="label">岗位别名 <span style="color: #bbb;">(回车/空格添加)</span></label>
          <div class="tag-input-container" style="min-height: 32px; padding: 4px 6px;">
            <span class="tag" v-for="(alias, i) in editForm.aliases" :key="i" style="margin: 1px;">
              {{ alias }}
              <span class="tag-remove" @click="editForm.aliases.splice(i, 1)">×</span>
            </span>
            <input
              v-model="aliasInput"
              @keydown.enter.prevent="addAlias"
              @keydown.comma.prevent="addAlias"
              @keydown.space.prevent="addAlias"
              placeholder="如: Vue开发 Web前端"
              style="font-size: 12px;"
            >
            <button class="tag-add-btn" @click="addAlias" v-show="aliasInput.trim()" style="width: 18px; height: 18px; font-size: 12px;">+</button>
          </div>
          <div style="font-size: 10px; color: #aaa; margin-top: 2px;">匹配搜索结果中包含任一别名的岗位</div>
        </div>

        <div class="form-group" style="margin-bottom: 8px;">
          <label class="label">排除词 <span style="color: #bbb;">(命中即跳过)</span></label>
          <div class="tag-input-container" style="min-height: 32px; padding: 4px 6px;">
            <span class="tag" v-for="(word, i) in editForm.excludeWords" :key="i" style="background: #fff0f0; color: #f44336; margin: 1px;">
              {{ word }}
              <span class="tag-remove" @click="editForm.excludeWords.splice(i, 1)">×</span>
            </span>
            <input
              v-model="excludeInput"
              @keydown.enter.prevent="addExcludeWord"
              @keydown.comma.prevent="addExcludeWord"
              @keydown.space.prevent="addExcludeWord"
              placeholder="如: 实习 兼职"
              style="font-size: 12px;"
            >
            <button class="tag-add-btn" @click="addExcludeWord" v-show="excludeInput.trim()" style="width: 18px; height: 18px; font-size: 12px;">+</button>
          </div>
        </div>

        <div class="form-row" style="margin-bottom: 6px;">
          <div class="form-group" style="margin-bottom: 0;">
            <label class="label">城市</label>
            <select class="select" v-model="editForm.city" style="padding: 6px 8px; font-size: 12px;">
              <option v-for="(code, name) in cities" :key="code" :value="name">{{ name }}</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom: 0;">
            <label class="label">薪资</label>
            <select class="select" v-model="editForm.salary" style="padding: 6px 8px; font-size: 12px;">
              <option v-for="s in salaryRanges" :key="s" :value="s">{{ s }}</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom: 0;">
            <label class="label">经验</label>
            <select class="select" v-model="editForm.experience" style="padding: 6px 8px; font-size: 12px;">
              <option v-for="e in experienceOptions" :key="e" :value="e">{{ e }}</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom: 0;">
            <label class="label">学历</label>
            <select class="select" v-model="editForm.degree" style="padding: 6px 8px; font-size: 12px;">
              <option v-for="d in degreeLevels" :key="d" :value="d">{{ d }}</option>
            </select>
          </div>
        </div>

        <div class="modal-actions">
          <button class="btn btn-secondary" @click="cancelEdit">取消</button>
          <button class="btn btn-primary" @click="saveEdit">保存</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, nextTick } from 'vue'
import { getStorage, setStorage, generateId } from '../../shared/storage.js'
import { CITY_CODES, SALARY_RANGES, EXPERIENCE_OPTIONS, DEGREE_LEVELS } from '../../shared/constants.js'

const emit = defineEmits(['save'])

const tasks = ref([])
const showEditor = ref(false)
const editingIndex = ref(-1)
const aliasInput = ref('')
const excludeInput = ref('')

const cities = CITY_CODES
const salaryRanges = SALARY_RANGES
const experienceOptions = EXPERIENCE_OPTIONS
const degreeLevels = DEGREE_LEVELS

const editForm = reactive({
  name: '',
  keyword: '',
  aliases: [],
  excludeWords: [],
  city: '全国',
  salary: '不限',
  experience: '不限',
  degree: '不限',
})

onMounted(async () => {
  tasks.value = await getStorage('tasks') || []
})

function resetForm() {
  editForm.name = ''
  editForm.keyword = ''
  editForm.aliases = []
  editForm.excludeWords = []
  editForm.city = '全国'
  editForm.salary = '不限'
  editForm.experience = '不限'
  editForm.degree = '不限'
  aliasInput.value = ''
  excludeInput.value = ''
}

function addTask() {
  editingIndex.value = -1
  resetForm()
  showEditor.value = true
}

function editTask(index) {
  editingIndex.value = index
  const task = tasks.value[index]
  editForm.name = task.name || ''
  editForm.keyword = task.keyword || ''
  editForm.aliases = [...(task.aliases || [])]
  editForm.excludeWords = [...(task.excludeWords || [])]
  editForm.city = task.city || '全国'
  editForm.salary = task.salary || '不限'
  editForm.experience = task.experience || '不限'
  editForm.degree = task.degree || '不限'
  aliasInput.value = ''
  excludeInput.value = ''
  showEditor.value = true
}

function toggleTask(index) {
  tasks.value[index].disabled = !tasks.value[index].disabled
  saveTasks()
}

function removeTask(index) {
  if (confirm(`确定删除任务 "${tasks.value[index].name || '未命名'}" 吗？`)) {
    tasks.value.splice(index, 1)
    saveTasks()
  }
}

function cancelEdit() {
  showEditor.value = false
}

function addAlias() {
  const val = aliasInput.value.trim().replace(/,/g, '')
  if (val && !editForm.aliases.includes(val)) {
    editForm.aliases.push(val)
  }
  aliasInput.value = ''
}

function addExcludeWord() {
  const val = excludeInput.value.trim().replace(/,/g, '')
  if (val && !editForm.excludeWords.includes(val)) {
    editForm.excludeWords.push(val)
  }
  excludeInput.value = ''
}

async function saveEdit() {
  if (!editForm.keyword.trim()) {
    alert('请输入搜索关键词')
    return
  }

  const taskData = {
    name: editForm.name.trim() || editForm.keyword.trim(),
    keyword: editForm.keyword.trim(),
    aliases: [...editForm.aliases],
    excludeWords: [...editForm.excludeWords],
    city: editForm.city,
    salary: editForm.salary,
    experience: editForm.experience,
    degree: editForm.degree,
  }

  if (editingIndex.value >= 0) {
    taskData.id = tasks.value[editingIndex.value].id
    tasks.value[editingIndex.value] = taskData
  } else {
    taskData.id = generateId()
    tasks.value.push(taskData)
  }

  await saveTasks()
  // 无论存储是否成功，都关闭弹窗
  resetForm()
  await nextTick()
  showEditor.value = false
}

async function saveTasks() {
  await setStorage('tasks', tasks.value)
  emit('save')
}
</script>
