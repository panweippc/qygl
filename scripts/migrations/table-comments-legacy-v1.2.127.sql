-- v1.2.127 补齐历史新增表的表级注释
-- 背景：upload_sessions 及 5 张 asset/sales_deal 子表建表时未同步《数据库表说明.md》，
--       导致部署机这些表在 information_schema 中 TABLE_COMMENT 为空。
-- 内容：为这 6 张表补表注释；注释文本与《数据库表说明.md》标题说明一致。
-- 幂等：information_schema 预检（表存在 + 当前注释为空）才 ALTER，重复执行不报错、不覆盖已有注释。

SET @c1 = (SELECT COUNT(*) FROM information_schema.tables T WHERE T.table_schema = DATABASE() AND T.table_name = 'upload_sessions' AND (T.table_comment IS NULL OR T.table_comment = ''));
SET @s1 = IF(@c1 > 0, 'ALTER TABLE `upload_sessions` COMMENT = ''分片上传会话表''', 'SELECT 1');
PREPARE _s1 FROM @s1; EXECUTE _s1; DEALLOCATE PREPARE _s1;

SET @c2 = (SELECT COUNT(*) FROM information_schema.tables T WHERE T.table_schema = DATABASE() AND T.table_name = 'sales_deal_service_records' AND (T.table_comment IS NULL OR T.table_comment = ''));
SET @s2 = IF(@c2 > 0, 'ALTER TABLE `sales_deal_service_records` COMMENT = ''成交客户服务记录''', 'SELECT 1');
PREPARE _s2 FROM @s2; EXECUTE _s2; DEALLOCATE PREPARE _s2;

SET @c3 = (SELECT COUNT(*) FROM information_schema.tables T WHERE T.table_schema = DATABASE() AND T.table_name = 'sales_deal_purchase_records' AND (T.table_comment IS NULL OR T.table_comment = ''));
SET @s3 = IF(@c3 > 0, 'ALTER TABLE `sales_deal_purchase_records` COMMENT = ''成交客户采购记录''', 'SELECT 1');
PREPARE _s3 FROM @s3; EXECUTE _s3; DEALLOCATE PREPARE _s3;

SET @c4 = (SELECT COUNT(*) FROM information_schema.tables T WHERE T.table_schema = DATABASE() AND T.table_name = 'sales_deal_aftersales_records' AND (T.table_comment IS NULL OR T.table_comment = ''));
SET @s4 = IF(@c4 > 0, 'ALTER TABLE `sales_deal_aftersales_records` COMMENT = ''成交客户售后记录''', 'SELECT 1');
PREPARE _s4 FROM @s4; EXECUTE _s4; DEALLOCATE PREPARE _s4;

SET @c5 = (SELECT COUNT(*) FROM information_schema.tables T WHERE T.table_schema = DATABASE() AND T.table_name = 'asset_inventory_plans' AND (T.table_comment IS NULL OR T.table_comment = ''));
SET @s5 = IF(@c5 > 0, 'ALTER TABLE `asset_inventory_plans` COMMENT = ''盘点计划''', 'SELECT 1');
PREPARE _s5 FROM @s5; EXECUTE _s5; DEALLOCATE PREPARE _s5;

SET @c6 = (SELECT COUNT(*) FROM information_schema.tables T WHERE T.table_schema = DATABASE() AND T.table_name = 'asset_inventory_discrepancies' AND (T.table_comment IS NULL OR T.table_comment = ''));
SET @s6 = IF(@c6 > 0, 'ALTER TABLE `asset_inventory_discrepancies` COMMENT = ''盘点差异记录''', 'SELECT 1');
PREPARE _s6 FROM @s6; EXECUTE _s6; DEALLOCATE PREPARE _s6;
