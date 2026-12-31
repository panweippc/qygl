/**
 * 角色能力判定（权限去硬编码）
 * 统一基于数据库角色 roleName（登录时写入 localStorage.role / roleName），
 * 替代散落在各页面里「姓名 === '某某'」的权限/可见性硬编码白名单。
 *
 * 映射依据（当前组织角色）：
 *   总经理     -> 原「李智鑫」特权判定（不显示发起按钮、保留导出等）
 *   财务总监   -> 原「张海琼」导出与下发管理下沉判定
 *   业务中心经理 -> 原「陈东」可查看全部月报判定
 * 若后续同角色人员变动，无需改代码，改人员角色即可生效。
 */
function currentRole(): string {
  return String(localStorage.getItem('roleName') || localStorage.getItem('role') || '').trim()
}

function currentUsername(): string {
  return String(localStorage.getItem('username') || '').trim()
}

/** 是否为总经理（含职位为总经理的兼容） */
export function isTopManager(): boolean {
  return /总经理/.test(currentRole()) || /^总经理$/.test(String(localStorage.getItem('position') || '').trim())
}

/** 是否为财务总监 */
export function isFinanceDirector(): boolean {
  return /财务总监/.test(currentRole())
}

/** 是否为业务中心经理 */
export function isBusinessCenterManager(): boolean {
  return /业务中心经理/.test(currentRole())
}

/** 是否为系统管理员或内置管理员账号 */
export function isSystemAdmin(): boolean {
  return /系统管理员/.test(currentRole()) || currentUsername() === '管理员' || /admin/i.test(currentUsername())
}

/** 是否享有高级角色（管理员/总经理等，按钮权限默认放行） */
export function isPrivilegedRole(): boolean {
  const role = currentRole().toLowerCase()
  const privileged = ['admin', 'gm', 'ceo', 'general_manager', '系统管理员', '总经理']
  return privileged.some(r => role.includes(r)) || isSystemAdmin()
}
