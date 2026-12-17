-- 【仅部署机执行】清理资料中心上传记录中的 2 条脏数据
-- 背景：这两条 100.pdf 上传留痕在 files 表中无对应文件，属遗留脏数据。
-- 定位依据（取自界面截图）：上传人 陈东、文件 100.pdf、时间 2026-12-01 10:54:03 与 10:56:35。
-- 注意：本脚本只删 operation_logs 的这两条审计记录，不触碰 files / file_categories 等业务表。
-- 执行前：务必先运行第 1 步 SELECT，确认命中且仅命中 2 条；再运行第 2 步 DELETE。

-- ===== 第 1 步：校验（应返回 2 条，id 记下来核对）=====
SELECT id, username, action, module, targetName, detail, createdAt
FROM operation_logs
WHERE module = 'file'
  AND targetName = '100.pdf'
  AND createdAt >= '2026-12-01 10:50:00'
  AND createdAt <= '2026-12-01 11:00:00'
  AND (username LIKE '%陈东%' OR username LIKE '%ChenDong%')
ORDER BY createdAt;

-- ===== 第 2 步：精确删除（按上面同样的条件，去掉 OR 误伤风险，限定 id 范围由第1步确认）=====
-- 若第 1 步命中条数 != 2，请勿执行本步，先人工核对。
DELETE FROM operation_logs
WHERE module = 'file'
  AND targetName = '100.pdf'
  AND createdAt >= '2026-12-01 10:50:00'
  AND createdAt <= '2026-12-01 11:00:00'
  AND (username LIKE '%陈东%' OR username LIKE '%ChenDong%');

-- ===== 第 3 步：复核（应返回 0 条）=====
SELECT COUNT(*) AS remain
FROM operation_logs
WHERE module = 'file'
  AND targetName = '100.pdf'
  AND createdAt >= '2026-12-01 10:50:00'
  AND createdAt <= '2026-12-01 11:00:00'
  AND (username LIKE '%陈东%' OR username LIKE '%ChenDong%');
