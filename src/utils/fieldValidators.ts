/**
 * 前端统一字段格式校验工具（与后端 server/utils/validate.js 同口径）
 * 按「字段类型分层」校验，非一刀切全中文：
 *   - cnText：事由/标题/地点等业务文本，须含中文，禁纯数字/单字符/连续重复
 *   - cnName：中文姓名/联系人，可含间隔号
 *   - mobile：11 位手机号 / 座机 / 带分机
 *   - idCard：18 位身份证号（含 GB 11643 校验位）
 *   - amount：非负数字，最多两位小数
 *   - code：英文为主的编码/路径
 * 选填字段空值一律放行；必填由各表单原有 required 规则负责，本工具只补「格式」。
 */

export type Rule = { validator: (_rule: any, value: any, cb: any) => void; trigger: string };

export function checkCnText(value: any, label: string, { min = 2, max = 200 } = {}): string | null {
  if (value === undefined || value === null || value === '') return null;
  const v = String(value).trim();
  if (!v) return null;
  if (v.length < min) return `${label}至少${min}个字符`;
  if (v.length > max) return `${label}不能超过${max}个字符`;
  if (!/[\u4e00-\u9fa5]/.test(v)) return `${label}须包含规范中文`;
  if (/^[\d\s.,，。+\-*/]+$/.test(v)) return `${label}不能为纯数字或符号`;
  if (/(.)\1{3,}/.test(v)) return `${label}不能包含连续重复字符`;
  return null;
}

export function checkCnName(value: any, label: string, { min = 2, max = 20 } = {}): string | null {
  if (value === undefined || value === null || value === '') return null;
  const v = String(value).trim();
  if (!v) return null;
  if (v.length < min || v.length > max) return `${label}长度需${min}–${max}个字符`;
  if (!/^[\u4e00-\u9fa5][\u4e00-\u9fa5·•\s]*[\u4e00-\u9fa5]$/.test(v)) return `${label}须为中文姓名（可含间隔号）`;
  if (/(.)\1{2,}/.test(v.replace(/[\s·•]/g, ''))) return `${label}不能为重复字符`;
  return null;
}

export function checkMobile(value: any, label: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  const v = String(value).trim();
  if (!v) return null;
  const mobileRe = /^1[3-9]\d{9}$/;
  const telRe = /^0\d{2,3}-?\d{7,8}(-\d{1,5})?$/;
  const extRe = /^(1[3-9]\d{9}|0\d{2,3}-?\d{7,8})(转|分机|\s*#|\s*-)\d{1,6}$/;
  if (mobileRe.test(v) || telRe.test(v) || extRe.test(v)) return null;
  return `${label}须为 11 位手机号或座机号码`;
}

export function checkIdCard(value: any, label: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  const v = String(value).trim().toUpperCase();
  if (!v) return null;
  if (!/^\d{17}[\dX]$/.test(v)) return `${label}须为 18 位身份证号`;
  const y = Number(v.slice(6, 10));
  const m = Number(v.slice(10, 12));
  const d = Number(v.slice(12, 14));
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d || y < 1900 || dt > new Date()) {
    return `${label}出生日期不合法`;
  }
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const codes = '10X98765432';
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += Number(v[i]) * weights[i];
  if (codes[sum % 11] !== v[17]) return `${label}校验位不正确`;
  return null;
}

export function checkAmount(value: any, label: string, { min = 0, max }: { min?: number; max?: number } = {}): string | null {
  if (value === undefined || value === null || value === '') return null;
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return `${label}须为不小于${min}的数字`;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return `${label}最多保留两位小数`;
  if (max !== undefined && n > max) return `${label}不能超过${max}`;
  return null;
}

export function checkCode(value: any, label: string, { min = 2, max = 64, slash = false, space = false } = {}): string | null {
  if (value === undefined || value === null || value === '') return null;
  const v = String(value).trim();
  if (!v) return null;
  if (v.length < min) return `${label}至少${min}个字符`;
  if (v.length > max) return `${label}不能超过${max}个字符`;
  const re = slash ? /^[A-Za-z0-9_\-/:. ]+$/ : (space ? /^[A-Za-z0-9_\- ]+$/ : /^[A-Za-z0-9_\-]+$/);
  if (!re.test(v)) return `${label}仅允许英文、数字及规定符号`;
  if (!/[A-Za-z]/.test(v)) return `${label}须包含英文字母`;
  return null;
}

function toRule(fn: (v: any) => string | null): Rule {
  return {
    validator: (_rule: any, value: any, cb: any) => {
      const err = fn(value);
      if (err) cb(new Error(err));
      else cb();
    },
    // el-input 在 modelValue 变化（含输入与 textarea）时以 change 触发校验，配合 blur 实现边输入边提示
    trigger: ['blur', 'change'],
  };
}

export const cnTextRule = (label: string, opts?: { min?: number; max?: number }) => toRule(v => checkCnText(v, label, opts));
export const cnNameRule = (label: string, opts?: { min?: number; max?: number }) => toRule(v => checkCnName(v, label, opts));
export const mobileRule = (label: string) => toRule(v => checkMobile(v, label));
export const idCardRule = (label: string) => toRule(v => checkIdCard(v, label));
export const amountRule = (label: string, opts?: { min?: number; max?: number }) => toRule(v => checkAmount(v, label, opts));
export const codeRule = (label: string, opts?: { min?: number; max?: number; slash?: boolean; space?: boolean }) => toRule(v => checkCode(v, label, opts));
