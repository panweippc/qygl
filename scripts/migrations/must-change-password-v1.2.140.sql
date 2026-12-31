-- 迁移 v1.2.140：users 增加首次登录强制改密标记与口令更新时间
-- 用途：等保三级——新账号/管理员重置密码后首次登录强制改密；口令过期（可选策略）依据 password_changed_at
-- 幂等：information_schema 预检 + PREPARE，可重复执行；存量账号默认 0 不受影响

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'must_change_password') = 0,
  'ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''首次登录/重置密码后强制改密标记（0=否，1=是）''',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'password_changed_at') = 0,
  'ALTER TABLE users ADD COLUMN password_changed_at DATETIME NULL COMMENT ''最近一次修改密码时间（用于口令过期策略）''',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
