<template>
  <div class="desc-edit-wrap">
    <div class="desc-edit-summary" :class="{ empty: !modelValue }" :title="placeholder" @click="openDialog">
      {{ modelValue || placeholder }}
    </div>

    <el-dialog
      v-model="dialogVisible"
      :title="title"
      width="720px"
      class="desc-large-dialog"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-input
        v-model="draftText"
        type="textarea"
        class="desc-large-input"
        :rows="14"
        :placeholder="placeholder"
        resize="none"
      />
      <div class="desc-large-counter">{{ draftText.length }} 字</div>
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
.desc-edit-wrap { width: 100%; }
.desc-edit-summary {
  width: 100%; min-height: 2.2rem; max-height: 6rem; overflow-y: auto;
  padding: 0.35rem 0.6rem;
  border: 1px solid var(--el-border-color); border-radius: 4px;
  font-size: 0.9rem; line-height: 1.6; color: #333; white-space: pre-wrap;
  word-break: break-word; cursor: text; background: #fff;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.desc-edit-summary:hover { border-color: #1E5AA8; box-shadow: 0 0 0 2px rgba(30, 90, 168, 0.12); }
.desc-edit-summary.empty { color: #a8abb2; }
</style>

<style>
/* 项目描述大弹窗：固定像素高度保证至少 10 行，弹窗高度自适应内容 */
.desc-large-dialog .el-dialog__body { padding: 16px 20px 4px; }
.desc-large-input .el-textarea__inner {
  height: 380px !important;
  min-height: 380px !important;
  padding: 14px 16px;
  font-size: 15px;
  line-height: 1.8;
}
.desc-large-counter { text-align: right; font-size: 12px; color: #909399; padding-top: 6px; }
</style>
