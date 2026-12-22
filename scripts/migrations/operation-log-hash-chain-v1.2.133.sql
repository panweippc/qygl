-- 迁移 v1.2.133：operation_logs 增加哈希链防篡改列
-- 用途：等保三级审计日志防篡改——每条记录前一条哈希(prev_hash)与本条哈希(row_hash)，形成链式校验
-- 幂等：information_schema 预检 + PREPARE，可重复执行

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'operation_logs' AND column_name = 'prev_hash') = 0,
  'ALTER TABLE operation_logs ADD COLUMN prev_hash VARCHAR(64) NULL COMMENT ''前一条日志哈希（GENESIS 表示链头）''',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'operation_logs' AND column_name = 'row_hash') = 0,
  'ALTER TABLE operation_logs ADD COLUMN row_hash VARCHAR(64) NULL COMMENT ''本条日志哈希 SHA256''',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
