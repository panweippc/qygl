-- 迁移 v1.2.140：employees 敏感字段列宽扩展以容纳 AES-256-GCM 密文
-- 用途：等保三级字段级加密——加密后带 enc:v1: 前缀的 base64 串约 60+ 字符，
--       原 idCard varchar(18)/emergencyPhone varchar(50)/emergencyContact varchar(100) 不足
-- 幂等：information_schema 预检 + PREPARE，可重复执行

SET @sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'employees'
      AND column_name = 'idCard' AND CHARACTER_MAXIMUM_LENGTH < 255
  ),
  'ALTER TABLE employees MODIFY COLUMN idCard VARCHAR(255) NULL COMMENT ''身份证号（AES-256-GCM 加密存储，enc:v1: 前缀）''',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'employees'
      AND column_name = 'emergencyPhone' AND CHARACTER_MAXIMUM_LENGTH < 255
  ),
  'ALTER TABLE employees MODIFY COLUMN emergencyPhone VARCHAR(255) NULL COMMENT ''紧急联系电话（AES-256-GCM 加密存储，enc:v1: 前缀）''',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'employees'
      AND column_name = 'emergencyContact' AND CHARACTER_MAXIMUM_LENGTH < 255
  ),
  'ALTER TABLE employees MODIFY COLUMN emergencyContact VARCHAR(255) NULL COMMENT ''紧急联系人（AES-256-GCM 加密存储，enc:v1: 前缀）''',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
