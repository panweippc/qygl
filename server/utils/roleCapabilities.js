/**
 * 后端统一角色能力判定（与前端 src/utils/userCapabilities.ts 口径对齐）
 * 目标：把散落在各路由的「角色名数组 / 姓名正则 / 职位正则」收口为按「能力」判定。
 * 安全口径：角色一律以数据库 roles 表为准，isBuiltinAdmin 为唯一超级账号入口。
 * 注意：审计管理员仅具备日志审计能力，不具备业务数据查看能力（三权分立）。
 */
import { isBuiltinAdmin, resolveIdentity } from '../middleware/auth.js';

/** 能力 → 角色集合（不含内置管理员，内置管理员通过 isBuiltinAdmin 统一放行） */
export const CAPABILITY_ROLES = {
  // 查看全部业务数据（不含审计管理员）
  viewAll: ['系统管理员', '总经理'],
  // 查看员工敏感信息明文（脱敏白名单）
  viewSensitive: [
    '系统管理员', '总经理', '财务总监', '财务经理',
    '人事经理', '人事专员', '业务中心经理', '技术部经理', '销售部经理'
  ],
  // 财务/招待数据与管理
  manageFinance: ['财务总监', '财务经理', '总经理', '系统管理员'],
  // 业务中心管理
  manageBusinessCenter: ['业务中心经理', '系统管理员', '总经理'],
  // 操作日志查看/导出/校验（三权分立：审计管理员专属 + 系统管理员/总经理/内置管理员）
  manageLogs: ['系统管理员', '总经理', '审计管理员'],
  // 分类/资料管理
  manageCategory: ['系统管理员', '总经理', '技术部经理', '销售部经理', '财务总监'],
  // 请假（考勤）查看全部
  viewAllAttendance: ['系统管理员', '总经理', '人事经理', '人事专员', '部门经理'],
  // 出差 / 回收站查看全部
  viewAllBusinessTrip: ['系统管理员', '总经理', '业务中心经理', '技术部经理'],
  // 客户管理（对应原 /管理员|经理|GM|admin/i 宽松口径）
  manageCustomer: [
    '系统管理员', '总经理', '业务中心经理', '技术部经理', '销售部经理',
    '财务总监', '财务经理', '人事经理', '人事专员', '部门经理'
  ],
  // 会议审批/管理（对应原 meetings.js 的管理角色数组）
  manageMeetings: ['系统管理员', '总经理', '行政经理', '办公室主任'],
};

/** 判断角色名（或职位兜底）是否具备某能力 */
export function hasCapability(capability, roleName = '', username = '', position = '') {
  if (isBuiltinAdmin(username)) return true;
  const roles = CAPABILITY_ROLES[capability] || [];
  if (roles.includes(roleName)) return true;
  // 兼容：职位为总经理视为最高管理权限（与原有 /总经理/.test(position) 口径一致）
  if (position && /总经理/.test(position)) {
    return true;
  }
  return false;
}

/** 便捷判定：从 req.user 同步判定（JWT 含 role / roleName，供不查库的轻量判定） */
export function canByReq(capability, req) {
  const u = req.user || {};
  const username = u.username || u.name || '';
  const role = u.roleName || u.role || '';
  const position = u.position || '';
  return hasCapability(capability, role, username, position);
}

/** 异步判定：以数据库 roles 表为准（涉及权限边界的写/查看接口统一调用） */
export async function can(pool, req, capability) {
  const identity = await resolveIdentity(pool, req);
  if (!identity) return false;
  return hasCapability(capability, identity.roleName, identity.username, identity.position || '');
}

export { isBuiltinAdmin };
