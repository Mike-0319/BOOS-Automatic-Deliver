<template>
  <div class="template-manager">
    <div class="section">
      <div class="section-title">
        💬 话术模板
        <button class="btn btn-primary btn-sm" style="margin-left: auto;" @click="addTemplate">
          + 新建模板
        </button>
      </div>

      <div v-if="templates.length === 0" class="empty-state">
        <div class="empty-state-icon">💬</div>
        <p>还没有话术模板</p>
        <p style="font-size: 11px; margin-top: 4px;">创建模板来自动发送招呼语</p>
      </div>

      <div
        v-for="(tpl, index) in templates"
        :key="tpl.id"
        class="template-card"
        :class="{ active: tpl.id === defaultTemplateId }"
      >
        <div class="task-card-header">
          <span class="task-card-title" style="font-size: 13px;">
            {{ tpl.name }}
            <span v-if="tpl.id === defaultTemplateId" class="tag" style="margin-left: 6px;">默认</span>
          </span>
          <div class="task-card-actions">
            <button
              v-if="tpl.id !== defaultTemplateId"
              class="btn btn-secondary btn-sm"
              @click="setDefault(tpl.id)"
            >
              设为默认
            </button>
            <button class="btn btn-secondary btn-sm" @click="editTemplate(index)">编辑</button>
            <button class="btn btn-danger btn-sm" @click="removeTemplate(index)">删除</button>
          </div>
        </div>
        <div class="template-content">{{ tpl.content }}</div>
        <div class="task-card-info" style="margin-top: 6px;">
          支持变量: {{jobName}}=岗位名, {{companyName}}=公司名, {{salary}}=薪资
        </div>
      </div>
    </div>

    <!-- 编辑弹窗 -->
    <div v-if="showEditor" class="modal-overlay" @click.self="cancelEdit">
      <div class="modal" style="width: 380px;">
        <div class="modal-title">{{ editingIndex >= 0 ? '编辑模板' : '新建模板' }}</div>

        <div class="form-group">
          <label class="label">模板名称</label>
          <input class="input" v-model="editForm.name" placeholder="如: 前端通用招呼语">
        </div>

        <div class="form-group">
          <label class="label">模板内容</label>
          <textarea
            class="input"
            v-model="editForm.content"
            rows="5"
            placeholder="您好，我对贵司的{{jobName}}岗位非常感兴趣..."
            style="resize: vertical; line-height: 1.5;"
          ></textarea>
          <div style="font-size: 11px; color: #999; margin-top: 4px;">
            可用变量: <code>{{jobName}}</code> <code>{{companyName}}</code> <code>{{salary}}</code>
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

const emit = defineEmits(['save'])

const templates = ref([])
const defaultTemplateId = ref('')
const showEditor = ref(false)
const editingIndex = ref(-1)

const editForm = reactive({
  name: '',
  content: '',
})

onMounted(async () => {
  templates.value = await getStorage('templates') || []
  defaultTemplateId.value = await getStorage('defaultTemplateId') || ''
})

function addTemplate() {
  editingIndex.value = -1
  editForm.name = ''
  editForm.content = ''
  showEditor.value = true
}

function editTemplate(index) {
  editingIndex.value = index
  const tpl = templates.value[index]
  editForm.name = tpl.name || ''
  editForm.content = tpl.content || ''
  showEditor.value = true
}

function removeTemplate(index) {
  if (confirm(`确定删除模板 "${templates.value[index].name}" 吗？`)) {
    const removedId = templates.value[index].id
    templates.value.splice(index, 1)
    if (defaultTemplateId.value === removedId) {
      defaultTemplateId.value = templates.value[0]?.id || ''
    }
    saveData()
  }
}

function cancelEdit() {
  showEditor.value = false
}

async function saveEdit() {
  if (!editForm.name.trim()) {
    alert('请输入模板名称')
    return
  }
  if (!editForm.content.trim()) {
    alert('请输入模板内容')
    return
  }

  if (editingIndex.value >= 0) {
    templates.value[editingIndex.value].name = editForm.name.trim()
    templates.value[editingIndex.value].content = editForm.content.trim()
  } else {
    const newTpl = {
      id: generateId(),
      name: editForm.name.trim(),
      content: editForm.content.trim(),
    }
    templates.value.push(newTpl)
    if (templates.value.length === 1) {
      defaultTemplateId.value = newTpl.id
    }
  }

  await saveData()
  editForm.name = ''
  editForm.content = ''
  await nextTick()
  showEditor.value = false
}

async function setDefault(id) {
  defaultTemplateId.value = id
  await setStorage('defaultTemplateId', id)
  emit('save')
}

async function saveData() {
  await setStorage('templates', templates.value)
  if (!defaultTemplateId.value && templates.value.length > 0) {
    defaultTemplateId.value = templates.value[0].id
    await setStorage('defaultTemplateId', defaultTemplateId.value)
  }
  emit('save')
}
</script>
