-- v1.2.127 操作日志增加分类归属列（资料中心上传记录按分类过滤）
-- 背景：资料中心上传记录复用 operation_logs，但该表无分类字段，
--       导致任意分类下点开「上传记录」都显示全部记录。
-- 内容：operation_logs 增加 categoryId 列（可空，历史记录为 NULL 归入「全部」视图）。
-- 幂等：information_schema 预检 + PREPARE，重复执行不报错。

SET @c = (SELECT COUNT(*) FROM information_schema.columns
          WHERE table_schema = DATABASE() AND table_name = 'operation_logs' AND column_name = 'categoryId');
SET @sql = IF(@c = 0,
  'ALTER TABLE `operation_logs` ADD COLUMN `categoryId` INT NULL COMMENT "归属资料分类ID（上传/文件类操作写入；历史为NULL）" AFTER `module`',
  'SELECT 1');
PREPARE _st FROM @sql; EXECUTE _st; DEALLOCATE PREPARE _st;

-- 检索优化：按模块+分类+时间过滤上传记录
SET @i = (SELECT COUNT(*) FROM information_schema.statistics
          WHERE table_schema = DATABASE() AND table_name = 'operation_logs' AND index_name = 'idx_oplog_module_category');
SET @sql2 = IF(@i = 0,
  'CREATE INDEX `idx_oplog_module_category` ON `operation_logs` (`module`, `categoryId`, `createdAt`)',
  'SELECT 1');
PREPARE _st2 FROM @sql2; EXECUTE _st2; DEALLOCATE PREPARE _st2;
