/**
 * 后端通用输入校验工具
 * 提供字段类型/长度/格式校验，作为各接口入参校验的统一入口。
 * 设计原则：
 *   - 只做边界与格式校验（防超长、防类型错误、防明显非法输入）
 *   - 不改变业务逻辑，仅在不符合时返回校验错误
 *   - 依赖 SQL 参数化（pool.execute 占位符）防注入，本工具补充字段合法性校验
 */

/** 校验结果对象：{ ok: boolean, error?: string } */
export const check = {
  /** 必填字符串：非空且长度在 [min, max] 之间 */
  str(value, label, { required = true, min = 1, max = 255 } = {}) {
    if (value === undefined || value === null) {
      if (required) return { ok: false, error: `${label}不能为空` };
      return { ok: true };
    }
    if (typeof value !== 'string') {
      return { ok: false, error: `${label}格式不正确` };
    }
    const v = value.trim();
    if (required && v.length === 0) return { ok: false, error: `${label}不能为空` };
    if (v.length < min) return { ok: false, error: `${label}长度不能少于${min}个字符` };
    if (v.length > max) return { ok: false, error: `${label}长度不能超过${max}个字符` };
    return { ok: true };
  },

  /** 可选字符串：若提供则校验长度上限 */
  strOptional(value, label, max = 255) {
    if (value === undefined || value === null || value === '') return { ok: true };
    if (typeof value !== 'string') return { ok: false, error: `${label}格式不正确` };
    if (value.length > max) return { ok: false, error: `${label}长度不能超过${max}个字符` };
    return { ok: true };
  },

  /** 纯数字（字符串形式的数字或数字类型），用于 id 等 */
  id(value, label = 'ID') {
    if (value === undefined || value === null || value === '') return { ok: true };
    if (typeof value === 'number' && Number.isFinite(value)) return { ok: true };
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) return { ok: true };
    return { ok: false, error: `${label}格式不正确` };
  },

  /** 整数范围校验 */
  int(value, label, { min, max } = {}) {
    if (value === undefined || value === null || value === '') return { ok: true };
    const n = Number(value);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return { ok: false, error: `${label}必须是整数` };
    if (min !== undefined && n < min) return { ok: false, error: `${label}不能小于${min}` };
    if (max !== undefined && n > max) return { ok: false, error: `${label}不能大于${max}` };
    return { ok: true };
  },

  /** 邮箱格式（可选） */
  email(value, label = '邮箱') {
    if (value === undefined || value === null || value === '') return { ok: true };
    if (typeof value !== 'string' || value.length > 254) return { ok: false, error: `${label}格式不正确` };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return { ok: false, error: `${label}格式不正确` };
    return { ok: true };
  },

  /** 手机号（可选，宽松兼容座机/分机/历史数据，仅挡超长与明显非法类型） */
  phone(value, label = '手机号') {
    if (value === undefined || value === null || value === '') return { ok: true };
    if (typeof value !== 'string') return { ok: false, error: `${label}格式不正确` };
    if (value.length > 20) return { ok: false, error: `${label}长度不能超过20个字符` };
    return { ok: true };
  },

  /**
   * 规范联系电话（可选）：11 位手机号 / 座机 / 带分机，前后端同口径。
   * 兼容历史座机与分机写法，仅拒绝纯字母、纯重复数字等无意义值。
   */
  mobile(value, label = '联系电话') {
    if (value === undefined || value === null || value === '') return { ok: true };
    if (typeof value !== 'string') return { ok: false, error: `${label}格式不正确` };
    const v = value.trim();
    if (!v) return { ok: true };
    const mobileRe = /^1[3-9]\d{9}$/;
    const telRe = /^0\d{2,3}-?\d{7,8}(-\d{1,5})?$/;
    const extRe = /^(1[3-9]\d{9}|0\d{2,3}-?\d{7,8})(转|分机|\s*#|\s*-)\d{1,6}$/;
    if (mobileRe.test(v) || telRe.test(v) || extRe.test(v)) return { ok: true };
    return { ok: false, error: `${label}须为 11 位手机号或座机号码` };
  },

  /**
   * 18 位身份证号（可选，含 GB 11643 校验位）。
   * 校验出生日期与末位校验码，挡住 1111 / s / 随意 18 位数字。
   */
  idCard(value, label = '身份证号') {
    if (value === undefined || value === null || value === '') return { ok: true };
    if (typeof value !== 'string') return { ok: false, error: `${label}格式不正确` };
    const v = value.trim().toUpperCase();
    if (!v) return { ok: true };
    if (!/^\d{17}[\dX]$/.test(v)) return { ok: false, error: `${label}须为 18 位身份证号` };
    const y = Number(v.slice(6, 10));
    const m = Number(v.slice(10, 12));
    const d = Number(v.slice(12, 14));
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d || y < 1900 || dt > new Date()) {
      return { ok: false, error: `${label}出生日期不合法` };
    }
    const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
    const codes = '10X98765432';
    let sum = 0;
    for (let i = 0; i < 17; i++) sum += Number(v[i]) * weights[i];
    if (codes[sum % 11] !== v[17]) return { ok: false, error: `${label}校验位不正确` };
    return { ok: true };
  },

  /**
   * 规范中文文本（业务事由/标题/地点等）：须含中文，禁纯数字、单字符、连续重复。
   * 允许中文间夹带少量数字/英文字母（如「3号楼」「A座会议」），不搞一刀切全中文。
   */
  cnText(value, label, { required = true, min = 2, max = 200 } = {}) {
    if (value === undefined || value === null) {
      return required ? { ok: false, error: `${label}不能为空` } : { ok: true };
    }
    if (typeof value !== 'string') return { ok: false, error: `${label}格式不正确` };
    const v = value.trim();
    if (!v) return required ? { ok: false, error: `${label}不能为空` } : { ok: true };
    if (v.length < min) return { ok: false, error: `${label}至少${min}个字符` };
    if (v.length > max) return { ok: false, error: `${label}不能超过${max}个字符` };
    if (!/[\u4e00-\u9fa5]/.test(v)) return { ok: false, error: `${label}须包含规范中文` };
    if (/^[\d\s.,，。+\-*/]+$/.test(v)) return { ok: false, error: `${label}不能为纯数字或符号` };
    if (/(.)\1{3,}/.test(v)) return { ok: false, error: `${label}不能包含连续重复字符` };
    return { ok: true };
  },

  /** 规范中文姓名（2–20 字，可含间隔号·、·，禁纯数字/单字/重复） */
  cnName(value, label = '姓名', { required = true, min = 2, max = 20 } = {}) {
    if (value === undefined || value === null) {
      return required ? { ok: false, error: `${label}不能为空` } : { ok: true };
    }
    if (typeof value !== 'string') return { ok: false, error: `${label}格式不正确` };
    const v = value.trim();
    if (!v) return required ? { ok: false, error: `${label}不能为空` } : { ok: true };
    if (v.length < min || v.length > max) return { ok: false, error: `${label}长度需${min}–${max}个字符` };
    if (!/^[\u4e00-\u9fa5][\u4e00-\u9fa5·•\s]*[\u4e00-\u9fa5]$/.test(v)) {
      return { ok: false, error: `${label}须为中文姓名（可含间隔号）` };
    }
    if (/(.)\1{2,}/.test(v.replace(/[\s·•]/g, ''))) return { ok: false, error: `${label}不能为重复字符` };
    return { ok: true };
  },

  /** 金额（可选）：非负数字，最多两位小数，可设上下限 */
  amount(value, label = '金额', { required = false, min = 0, max } = {}) {
    if (value === undefined || value === null || value === '') {
      return required ? { ok: false, error: `${label}不能为空` } : { ok: true };
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < min) return { ok: false, error: `${label}须为不小于${min}的数字` };
    if (String(value).trim() && !/^\d+(\.\d{1,2})?$/.test(String(value).trim())) {
      return { ok: false, error: `${label}最多保留两位小数` };
    }
    if (max !== undefined && n > max) return { ok: false, error: `${label}不能超过${max}` };
    return { ok: true };
  },

  /** 编码/路径（英文为主，含数字/下划线/中划线/可选空格或斜杠），用于角色编码、菜单路径等 */
  code(value, label = '编码', { required = true, min = 2, max = 64, slash = false, space = false } = {}) {
    if (value === undefined || value === null) {
      return required ? { ok: false, error: `${label}不能为空` } : { ok: true };
    }
    if (typeof value !== 'string') return { ok: false, error: `${label}格式不正确` };
    const v = value.trim();
    if (!v) return required ? { ok: false, error: `${label}不能为空` } : { ok: true };
    if (v.length < min) return { ok: false, error: `${label}至少${min}个字符` };
    if (v.length > max) return { ok: false, error: `${label}不能超过${max}个字符` };
    const re = slash ? /^[A-Za-z0-9_\-/:. ]+$/ : (space ? /^[A-Za-z0-9_\- ]+$/ : /^[A-Za-z0-9_\-]+$/);
    if (!re.test(v)) return { ok: false, error: `${label}仅允许英文、数字及规定符号` };
    if (!/[A-Za-z]/.test(v)) return { ok: false, error: `${label}须包含英文字母` };
    return { ok: true };
  },

  /** 布尔值（0/1/true/false 兼容） */
  bool(value, label) {
    if (value === undefined || value === null || value === '') return { ok: true };
    const s = String(value);
    if (['0', '1', 'true', 'false', '是', '否'].includes(s)) return { ok: true };
    return { ok: false, error: `${label}格式不正确` };
  },
};

/** 动态列名兜底断言：非白名单列一律拒绝，防止 Object.keys(body) 拼入 SET 造成列名注入 */
export function assertColumns(keys, allowedSet) {
  const allowed = allowedSet instanceof Set ? allowedSet : new Set(allowedSet);
  const bad = [];
  for (const k of Object.keys(keys || {})) {
    if (!allowed.has(k)) bad.push(k);
  }
  if (bad.length > 0) {
    const err = new Error(`包含不允许的字段: ${bad.join(', ')}`);
    err.status = 400;
    throw err;
  }
  return true;
}

/** 列名格式兜底断言：所有列名必须为 [a-z][a-z0-9_]*，配合上游白名单函数防列名拼接注入 */
export function assertSafeColumns(keys) {
  return assertColumns(keys, Object.keys(keys || {}).filter(k => /^[a-z][a-z0-9_]*$/.test(k)));
}

/** 便捷函数：校验并返回第一个错误；全部通过返回 null */
export function firstError(...results) {
  for (const r of results) {
    if (r && !r.ok) return r.error;
  }
  return null;
}

/** 便捷函数：校验文本字段长度（纯文本，用于 name/备注等），返回错误信息或 null */
export function checkTextField(value, label, max = 255, required = false) {
  const r = required ? check.str(value, label, { max }) : check.strOptional(value, label, max);
  return r.ok ? null : r.error;
}
