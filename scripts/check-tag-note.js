// scripts/check-tag-note.js
// 打标签前校验注解是否符合 v1.2.137 分组格式，避免再出现 v1.2.139 平铺注解。
// 用法：
//   node scripts/check-tag-note.js "release v1.2.142: 分类A→明细1/明细2 || 分类B→明细1"
//   不传参时读取当前最新 tag 的注解进行校验
// 退出码：0 通过；1 不符合分组格式（应阻止打标签）
import { execFileSync } from 'node:child_process';

function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    return '';
  }
}

function check(raw) {
  const errors = [];
  let summary = String(raw || '').replace(/^release\s+v?[\d.]+\s*[:：]\s*/i, '').trim();
  if (!summary) errors.push('注解为空');
  if (/^•\s/m.test(summary)) errors.push('含旧平铺标记「• 」，请改用分组格式');
  if (!summary.includes('→')) errors.push('缺少分组箭头「→」，请按「分类标题→明细1/明细2」编写');
  if (!summary.includes('||')) errors.push('缺少分类分隔符「||」，须至少 2 个分类以严格匹配 v1.2.137 分组格式');

  const groups = summary.split(/\s*\|\|\s*/).map(s => s.trim()).filter(Boolean);
  if (!groups.length) errors.push('未解析到任何分类');
  let detailCount = 0;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const arrow = g.indexOf('→');
    if (arrow < 0) {
      errors.push(`第 ${i + 1} 组「${g.slice(0, 30)}」缺少「→」`);
      continue;
    }
    const heading = g.slice(0, arrow).trim();
    const details = g.slice(arrow + 1).trim();
    if (!heading) errors.push(`第 ${i + 1} 组分类标题为空`);
    const items = details.split(/[\/、,，]/).map(s => s.trim()).filter(Boolean);
    if (!items.length) errors.push(`第 ${i + 1} 组「${heading}」下无明细`);
    detailCount += items.length;
  }
  return { errors, groupCount: groups.length, detailCount };
}

const input = process.argv.slice(2).join(' ').trim();
const raw = input || (() => {
  const version = git(['describe', '--tags', '--abbrev=0']);
  return version ? git(['tag', '-l', '--format=%(contents)', version]) : '';
})();

const { errors, groupCount, detailCount } = check(raw);
if (errors.length) {
  console.error('[tag-note] 不符合 v1.2.137 分组格式：');
  errors.forEach(e => console.error('  - ' + e));
  console.error('[tag-note] 正确示例：release v1.2.142: 分类A→明细1/明细2 || 分类B→明细1/明细2');
  process.exit(1);
}
console.log(`[tag-note] 通过：${groupCount} 个分类，${detailCount} 条明细`);
