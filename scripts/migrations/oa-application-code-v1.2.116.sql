-- v1.2.116 OA 申请按类型生成持久化独立编号（方案C）
-- 背景：6 类 OA 申请此前无持久化业务编号，列表用前端按查询结果临时合成的 seqNo
--       （每次查询重算、增删记录会漂移），卡片/详情用数据库自增 id，打印件用 #row.id，
--       三套口径并存，同一条申请在不同位置显示不同编号，容易混乱。
-- 内容：
--   1) 新建序列表 application_code_sequences，按类型原子取号（避免并发重复）；
--   2) 6 张申请表统一加 application_code 列（请假Q/报销B/招待E/会议M/出差T/协同P + 4位序号）；
--   3) 历史数据按 id 升序回填连续编号，并同步推进序列表，保证新申请不撞号；
--   4) 出差 trip_code / 协同 project_code 保留不动（仍有唯一索引与查询依赖），新列并存。
-- 幂等：information_schema 预检 + PREPARE；回填只处理 application_code IS NULL 的行；
--       序列表用 INSERT IGNORE 初始化，已有记录不覆盖。

-- 1) 序列表
SET @t = (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'application_code_sequences');
SET @sql = IF(@t = 0, 'CREATE TABLE `application_code_sequences` (`code_type` VARCHAR(24) NOT NULL COMMENT ''申请类型标识: leave/reimbursement/entertainment/meeting/businessTrip/project'', `prefix` VARCHAR(4) NOT NULL COMMENT ''编号前缀: Q/B/E/M/T/P'', `next_val` INT NOT NULL DEFAULT 1 COMMENT ''下一个可用序号'', PRIMARY KEY (`code_type`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=''OA申请编号序列表''', 'SELECT 1');
PREPARE _st FROM @sql; EXECUTE _st; DEALLOCATE PREPARE _st;

-- 初始化 6 种类型的序号（已存在则不动）
INSERT IGNORE INTO `application_code_sequences` (`code_type`, `prefix`, `next_val`) VALUES
  ('leave', 'Q', 1), ('reimbursement', 'B', 1), ('entertainment', 'E', 1),
  ('meeting', 'M', 1), ('businessTrip', 'T', 1), ('project', 'P', 1);

-- 2) 6 张表加 application_code 列
SET @c1 = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'leave_applications' AND column_name = 'application_code');
SET @s1 = IF(@c1 = 0, 'ALTER TABLE `leave_applications` ADD COLUMN `application_code` VARCHAR(16) NULL COMMENT ''申请编号 Q0001''', 'SELECT 1');
PREPARE _s1 FROM @s1; EXECUTE _s1; DEALLOCATE PREPARE _s1;

SET @c2 = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'reimbursements' AND column_name = 'application_code');
SET @s2 = IF(@c2 = 0, 'ALTER TABLE `reimbursements` ADD COLUMN `application_code` VARCHAR(16) NULL COMMENT ''申请编号 B0001''', 'SELECT 1');
PREPARE _s2 FROM @s2; EXECUTE _s2; DEALLOCATE PREPARE _s2;

SET @c3 = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'entertainment_expenses' AND column_name = 'application_code');
SET @s3 = IF(@c3 = 0, 'ALTER TABLE `entertainment_expenses` ADD COLUMN `application_code` VARCHAR(16) NULL COMMENT ''申请编号 E0001''', 'SELECT 1');
PREPARE _s3 FROM @s3; EXECUTE _s3; DEALLOCATE PREPARE _s3;

SET @c4 = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'meetings' AND column_name = 'application_code');
SET @s4 = IF(@c4 = 0, 'ALTER TABLE `meetings` ADD COLUMN `application_code` VARCHAR(16) NULL COMMENT ''申请编号 M0001''', 'SELECT 1');
PREPARE _s4 FROM @s4; EXECUTE _s4; DEALLOCATE PREPARE _s4;

SET @c5 = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'business_trip_applications' AND column_name = 'application_code');
SET @s5 = IF(@c5 = 0, 'ALTER TABLE `business_trip_applications` ADD COLUMN `application_code` VARCHAR(16) NULL COMMENT ''申请编号 T0001''', 'SELECT 1');
PREPARE _s5 FROM @s5; EXECUTE _s5; DEALLOCATE PREPARE _s5;

SET @c6 = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'project_applications' AND column_name = 'application_code');
SET @s6 = IF(@c6 = 0, 'ALTER TABLE `project_applications` ADD COLUMN `application_code` VARCHAR(16) NULL COMMENT ''申请编号 P0001''', 'SELECT 1');
PREPARE _s6 FROM @s6; EXECUTE _s6; DEALLOCATE PREPARE _s6;

-- 3) 历史回填：按 id 升序生成连续编号，只补 NULL 行
SET @n = 0;
UPDATE `leave_applications` SET application_code = CONCAT('Q', LPAD((@n := @n + 1), 4, '0')) WHERE application_code IS NULL ORDER BY id;
UPDATE `application_code_sequences` s JOIN (SELECT MAX(CAST(SUBSTRING(application_code, 2) AS UNSIGNED)) AS mx FROM `leave_applications`) m SET s.next_val = GREATEST(s.next_val, COALESCE(m.mx, 0) + 1) WHERE s.code_type = 'leave';

SET @n = 0;
UPDATE `reimbursements` SET application_code = CONCAT('B', LPAD((@n := @n + 1), 4, '0')) WHERE application_code IS NULL ORDER BY id;
UPDATE `application_code_sequences` s JOIN (SELECT MAX(CAST(SUBSTRING(application_code, 2) AS UNSIGNED)) AS mx FROM `reimbursements`) m SET s.next_val = GREATEST(s.next_val, COALESCE(m.mx, 0) + 1) WHERE s.code_type = 'reimbursement';

SET @n = 0;
UPDATE `entertainment_expenses` SET application_code = CONCAT('E', LPAD((@n := @n + 1), 4, '0')) WHERE application_code IS NULL ORDER BY id;
UPDATE `application_code_sequences` s JOIN (SELECT MAX(CAST(SUBSTRING(application_code, 2) AS UNSIGNED)) AS mx FROM `entertainment_expenses`) m SET s.next_val = GREATEST(s.next_val, COALESCE(m.mx, 0) + 1) WHERE s.code_type = 'entertainment';

SET @n = 0;
UPDATE `meetings` SET application_code = CONCAT('M', LPAD((@n := @n + 1), 4, '0')) WHERE application_code IS NULL ORDER BY id;
UPDATE `application_code_sequences` s JOIN (SELECT MAX(CAST(SUBSTRING(application_code, 2) AS UNSIGNED)) AS mx FROM `meetings`) m SET s.next_val = GREATEST(s.next_val, COALESCE(m.mx, 0) + 1) WHERE s.code_type = 'meeting';

SET @n = 0;
UPDATE `business_trip_applications` SET application_code = CONCAT('T', LPAD((@n := @n + 1), 4, '0')) WHERE application_code IS NULL ORDER BY id;
UPDATE `application_code_sequences` s JOIN (SELECT MAX(CAST(SUBSTRING(application_code, 2) AS UNSIGNED)) AS mx FROM `business_trip_applications`) m SET s.next_val = GREATEST(s.next_val, COALESCE(m.mx, 0) + 1) WHERE s.code_type = 'businessTrip';

SET @n = 0;
UPDATE `project_applications` SET application_code = CONCAT('P', LPAD((@n := @n + 1), 4, '0')) WHERE application_code IS NULL ORDER BY id;
UPDATE `application_code_sequences` s JOIN (SELECT MAX(CAST(SUBSTRING(application_code, 2) AS UNSIGNED)) AS mx FROM `project_applications`) m SET s.next_val = GREATEST(s.next_val, COALESCE(m.mx, 0) + 1) WHERE s.code_type = 'project';

-- 4) 查询用索引（幂等）
SET @i1 = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'leave_applications' AND index_name = 'idx_oac_leave');
SET @si1 = IF(@i1 = 0, 'ALTER TABLE `leave_applications` ADD INDEX `idx_oac_leave` (`application_code`)', 'SELECT 1');
PREPARE _si1 FROM @si1; EXECUTE _si1; DEALLOCATE PREPARE _si1;

SET @i2 = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'reimbursements' AND index_name = 'idx_oac_reimburse');
SET @si2 = IF(@i2 = 0, 'ALTER TABLE `reimbursements` ADD INDEX `idx_oac_reimburse` (`application_code`)', 'SELECT 1');
PREPARE _si2 FROM @si2; EXECUTE _si2; DEALLOCATE PREPARE _si2;

SET @i3 = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'entertainment_expenses' AND index_name = 'idx_oac_entertain');
SET @si3 = IF(@i3 = 0, 'ALTER TABLE `entertainment_expenses` ADD INDEX `idx_oac_entertain` (`application_code`)', 'SELECT 1');
PREPARE _si3 FROM @si3; EXECUTE _si3; DEALLOCATE PREPARE _si3;

SET @i4 = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'meetings' AND index_name = 'idx_oac_meeting');
SET @si4 = IF(@i4 = 0, 'ALTER TABLE `meetings` ADD INDEX `idx_oac_meeting` (`application_code`)', 'SELECT 1');
PREPARE _si4 FROM @si4; EXECUTE _si4; DEALLOCATE PREPARE _si4;

SET @i5 = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'business_trip_applications' AND index_name = 'idx_oac_trip');
SET @si5 = IF(@i5 = 0, 'ALTER TABLE `business_trip_applications` ADD INDEX `idx_oac_trip` (`application_code`)', 'SELECT 1');
PREPARE _si5 FROM @si5; EXECUTE _si5; DEALLOCATE PREPARE _si5;

SET @i6 = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'project_applications' AND index_name = 'idx_oac_project');
SET @si6 = IF(@i6 = 0, 'ALTER TABLE `project_applications` ADD INDEX `idx_oac_project` (`application_code`)', 'SELECT 1');
PREPARE _si6 FROM @si6; EXECUTE _si6; DEALLOCATE PREPARE _si6;
