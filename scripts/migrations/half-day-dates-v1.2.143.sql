-- 多日申请「半天日期多选」明细字段（方案D / 方案B 统一落库）
-- leave_applications、business_trip_applications 新增 halfDayDates TEXT，存 JSON 数组 [{date:'YYYY-MM-DD',period:'上午'|'下午'}]
-- 报销明细按 segment 存于 reimbursements.detail JSON 内，无需加列
-- 幂等：information_schema 预检 + PREPARE
SET @db = DATABASE();

SET @c1 = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'leave_applications' AND COLUMN_NAME = 'halfDayDates');
SET @s1 = IF(@c1 = 0, 'ALTER TABLE `leave_applications` ADD COLUMN `halfDayDates` TEXT NULL COMMENT ''半天日期多选JSON:[{date,period}]'' AFTER `halfDayPeriod`', 'SELECT 1');
PREPARE st1 FROM @s1; EXECUTE st1; DEALLOCATE PREPARE st1;

SET @c2 = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'business_trip_applications' AND COLUMN_NAME = 'halfDayDates');
SET @s2 = IF(@c2 = 0, 'ALTER TABLE `business_trip_applications` ADD COLUMN `halfDayDates` TEXT NULL COMMENT ''半天日期多选JSON:[{date,period}]'' AFTER `halfDayPeriod`', 'SELECT 1');
PREPARE st2 FROM @s2; EXECUTE st2; DEALLOCATE PREPARE st2;
