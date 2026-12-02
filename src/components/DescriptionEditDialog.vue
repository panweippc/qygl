<template>
  <div class="desc-edit-wrap">
    <div class="desc-edit-summary" :class="{ empty: !modelValue }" @click="openDialog">
      {{ modelValue || placeholder }}
    </div>
    <el-button text size="small" class="desc-edit-btn" @click="openDialog">编辑</el-button>

    <el-dialog
      v-model="dialogVisible"
      :title="title"
      width="720px"
      class="desc-edit-dialog"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-input
        v-model="draftText"
        type="textarea"
        class="desc-edit-input"
        :placeholder="placeholder"
        resize="none"
      />
      <div class="desc-edit-counter">{{ draftText.length }} 字</div>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="confirm">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: string
  title?: string
  placeholder?: string
}>(), {
  title: '编辑项目描述',
  placeholder: '请输入项目描述'
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const dialogVisible = ref(false)
const draftText = ref('')

const openDialog = () => {
  draftText.value = String(props.modelValue || '')
  dialogVisible.value = true
}

const confirm = () => {
  emit('update:modelValue', draftText.value.trim())
  dialogVisible.value = false
}
</script>

<style scoped>
.desc-edit-wrap { display: flex; align-items: flex-start; gap: 0.5rem; width: 100%; }
.desc-edit-summary {
  flex: 1; min-width: 0; min-height: 2.2rem; padding: 0.35rem 0.6rem;
  border: 1px solid var(--el-border-color); border-radius: 4px;
  font-size: 0.9rem; line-height: 1.6; color: #333; white-space: pre-wrap;
  word-break: break-word; cursor: text; background: #fff;
  max-height: 6rem; overflow-y: auto;
}
.desc-edit-summary.empty { color: #a8abb2; }
.desc-edit-btn { flex: none; color: #1E5AA8; }
.desc-edit-dialog .el-dialog__body { padding: 16px 20px 4px; }
.desc-edit-input { min-height: 240px; }
.desc-edit-input :deep(.el-textarea__inner) { min-height: 240px; line-height: 1.7; }
.desc-edit-counter { text-align: right; font-size: 12px; color: #909399; margin-top: 6px; }
</style>
