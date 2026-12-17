-- v1.2.126 月报增加「报告类型」字段（年中总结 / 年终总结）
-- 背景：月报新增年中总结(每年7月填报)、年终总结(每年12月填报)，与工作月报共用填报入口与5栏结构。
-- 内容：weeklyReports 增加 reportType 字段，取值 monthly(工作月报,默认) / midyear(年中总结) / annual(年终总结)；
--       历史数据默认 monthly，不受影响。去重键由「用户+月份」扩展为「用户+类型+周期」。
-- 幂等：information_schema 预检列/索引 + PREPARE，重复执行不报错。
-- 注：字段含义见根目录《数据库表说明.md》。

SET @col = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'weeklyReports' AND column_name = 'reportType');
SET @sql = IF(@col = 0, 'ALTER TABLE `weeklyReports` ADD COLUMN `reportType` VARCHAR(20) NOT NULL DEFAULT "monthly"', 'SELECT 1');
PREPARE _st_col FROM @sql; EXECUTE _st_col; DEALLOCATE PREPARE _st_col;

SET @idx = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'weeklyReports' AND index_name = 'idx_weekly_user_type_date');
SET @sql2 = IF(@idx = 0, 'ALTER TABLE `weeklyReports` ADD INDEX `idx_weekly_user_type_date` (`userId`, `reportType`, `date`)', 'SELECT 1');
PREPARE _st_idx FROM @sql2; EXECUTE _st_idx; DEALLOCATE PREPARE _st_idx;
