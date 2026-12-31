<template>
  <div class="hds-wrap" v-if="dates.length">
    <div class="hds-rules">
      <div v-for="(r, i) in rules" :key="r.key" class="hds-rule">
        <div class="hds-rule-idx">{{ i + 1 }}</div>
        <div class="hds-rule-body">
          <div class="hds-rule-head">第 {{ i + 1 }} 条 <span>① 选择半天日期（仅限请假区间内）</span></div>
          <div class="hds-range">
            <input type="date" class="hds-date" v-model="r.date" :min="startISO" :max="endISO" @change="onDateChange(r)" />
            <span v-if="!r.period" class="hds-warn">请选上午/下午后生效</span>
            <span v-else-if="!inRange(r.date)" class="hds-warn">日期不在请假区间内</span>
          </div>
        </div>
        <div class="hds-period">
          <span class="hds-period-lbl">② 时段</span>
          <button type="button" class="hds-pbtn" :class="{ on: r.period === '上午' }" @click="togglePeriod(r, '上午')">上午</button>
          <button type="button" class="hds-pbtn" :class="{ on: r.period === '下午' }" @click="togglePeriod(r, '下午')">下午</button>
        </div>
        <button type="button" class="hds-del" @click="removeRule(i)">删除</button>
      </div>
    </div>

    <button type="button" class="hds-add" @click="addRule">+ 添加半天规则</button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { enumerateDates, toISODate, type HalfDayDate } from '../utils/halfDayDates'

type Period = '' | '上午' | '下午'
interface Rule { key: number; date: string; period: Period }

const props = defineProps<{
  startDate?: string
  endDate?: string
  modelValue: HalfDayDate[]
}>()
const emit = defineEmits<{
  (e: 'update:modelValue', val: HalfDayDate[]): void
  (e: 'change', val: HalfDayDate[]): void
}>()

let seq = 1
const dates = computed(() => enumerateDates(props.startDate, props.endDate))
const startISO = computed(() => toISODate(props.startDate))
const endISO = computed(() => toISODate(props.endDate))
const rangeSet = computed(() => new Set(dates.value))
const inRange = (d: string) => !!d && rangeSet.value.has(d)

const blankRule = (): Rule => ({ key: seq++, date: startISO.value || dates.value[0] || '', period: '' })
const rules = ref<Rule[]>([])
const internalUpdate = ref(false)

/** 把逐日半天数组还原成规则行：一个半天日期一条规则（按日期升序），无半天则 0 条 */
const fromModel = (arr: HalfDayDate[]): Rule[] =>
  (arr || [])
    .filter(h => h && h.date && (h.period === '上午' || h.period === '下午'))
    .map(h => ({ key: seq++, date: toISODate(h.date), period: h.period as Period }))
    .filter(r => r.date)
    .sort((a, b) => a.date.localeCompare(b.date))

watch(() => props.modelValue, (v) => {
  if (internalUpdate.value) return
  rules.value = fromModel(Array.isArray(v) ? v : [])
}, { immediate: true, deep: true })

// 起止日期变化时清掉落在区间外的规则，并同步天数
watch(dates, (list) => {
  if (!list.length) return
  const set = new Set(list)
  const kept = rules.value.filter(r => set.has(r.date))
  if (kept.length !== rules.value.length) {
    rules.value = kept
    emitModel()
  }
})

/** 规则按行序覆盖展开为逐日半天数组（同一日期后一条覆盖前一条；未选时段/越界不生效） */
const emitModel = () => {
  const range = rangeSet.value
  const map = new Map<string, Period>()
  for (const r of rules.value) {
    if (r.period && range.has(r.date)) map.set(r.date, r.period)
  }
  const next: HalfDayDate[] = []
  for (const d of dates.value) {
    const p = map.get(d)
    if (p) next.push({ date: d, period: p })
  }
  internalUpdate.value = true
  emit('update:modelValue', next)
  emit('change', next)
  nextTick(() => { internalUpdate.value = false })
}

const onDateChange = (r: Rule) => {
  r.date = toISODate(r.date) || startISO.value
  emitModel()
}
const togglePeriod = (r: Rule, p: '上午' | '下午') => {
  r.period = r.period === p ? '' : p // 再点一次取消，恢复全天
  emitModel()
}
const addRule = () => { rules.value.push(blankRule()) }
const removeRule = (i: number) => {
  rules.value.splice(i, 1)
  emitModel()
}

</script>

<style scoped>
.hds-wrap { width: 100%; padding: 10px 12px; background: #f7faff; border: 1px solid #d9e5f3; border-radius: 8px; }
.hds-rules { display: flex; flex-direction: column; gap: 8px; }
.hds-rules:not(:empty) { margin-bottom: 8px; }
.hds-rule { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; border: 1px solid #dce6f2; border-radius: 8px; padding: 9px 11px; background: #fff; }
.hds-rule-idx { width: 22px; height: 22px; border-radius: 50%; background: #1a5fb4; color: #fff; font-size: 11px; display: flex; align-items: center; justify-content: center; font-weight: 700; flex: none; }
.hds-rule-body { flex: 1; min-width: 240px; }
.hds-rule-head { font-size: 12px; color: #42566e; font-weight: 600; margin-bottom: 6px; }
.hds-rule-head span { font-size: 11px; color: #8297b0; font-weight: 400; margin-left: 6px; }
.hds-range { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.hds-date { height: 32px; border: 1px solid #d5e0ec; border-radius: 7px; padding: 0 9px; font-size: 12px; color: #1f2d3d; background: #fff; }
.hds-date:focus { outline: none; border-color: #9dc2f0; box-shadow: 0 0 0 3px rgba(26,95,180,.12); }
.hds-warn { font-size: 11px; color: #c2410c; }
.hds-period { display: flex; gap: 5px; align-items: center; flex-wrap: wrap; }
.hds-period-lbl { font-size: 11px; color: #8297b0; }
.hds-pbtn { border: 1px solid #d8e2ee; background: #fafcff; color: #5a7090; border-radius: 6px; padding: 5px 11px; font-size: 11px; cursor: pointer; }
.hds-pbtn.on { background: #d97706; border-color: #d97706; color: #fff; font-weight: 600; }
.hds-del { border: 1px solid #f1d3d3; background: #fff6f6; color: #c2410c; border-radius: 6px; padding: 5px 9px; font-size: 11px; cursor: pointer; flex: none; }
.hds-del:hover { background: #ffecec; }
.hds-add { width: 100%; border: 1px dashed #9dc2f0; background: #f4f9ff; color: #1a5fb4; border-radius: 7px; padding: 7px 0; font-size: 12px; font-weight: 600; cursor: pointer; }
.hds-add:hover { background: #e8f1ff; }
</style>
