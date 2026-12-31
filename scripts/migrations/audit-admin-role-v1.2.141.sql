-- v1.2.141: 等保三级三权分立——新增「审计管理员」角色，仅授予「操作日志」菜单权限
-- 幂等：NOT EXISTS 预检 + INSERT IGNORE

-- 1) 角色本身（审计日志查看/导出/完整性校验，不含业务与权限管理）
INSERT IGNORE INTO `roles` (`name`, `code`, `description`, `status`, `createdAt`, `updatedAt`)
SELECT '审计管理员', 'audit_admin', '三权分立之审计管理员：仅查看/导出/校验操作日志，不修改业务数据与权限', '启用', NOW(), NOW()
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `roles` WHERE `name` = '审计管理员' OR `code` = 'audit_admin');

-- 2) 仅授予「操作日志」菜单（/operation-log），不授予任何其它菜单
INSERT IGNORE INTO `role_permissions` (`roleId`, `menuId`, `createdAt`)
SELECT r.id, m.id, NOW()
FROM `roles` r, `menus` m
WHERE r.`name` = '审计管理员' AND m.`path` = '/operation-log'
  AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` rp WHERE rp.`roleId` = r.id AND rp.`menuId` = m.id
  );
