-- v1.2.141: 等保三级口令策略——历史口令记录表
-- 用途：改密时禁止复用最近 5 次使用过的登录密码；口令有效期依据 users.password_changed_at（v1.2.140 已建）
-- 幂等：CREATE TABLE IF NOT EXISTS
CREATE TABLE IF NOT EXISTS `password_history` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(255) NOT NULL COMMENT '登录账号（users.username）',
  `passwordHash` varchar(255) NOT NULL COMMENT '历史口令哈希（bcrypt）',
  `createdAt` datetime NOT NULL COMMENT '记录时间',
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `idx_password_history_username`(`username` ASC) USING BTREE,
  INDEX `idx_password_history_created`(`createdAt` ASC) USING BTREE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;
