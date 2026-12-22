-- 迁移 v1.2.133：公告阅读回执表 announcement_reads
-- 用途：记录登录用户首次阅读公告的时间，支持「已读/未读」统计，全员查看公告时可看谁看了谁没看
-- 幂等：CREATE TABLE IF NOT EXISTS，可重复执行

CREATE TABLE IF NOT EXISTS announcement_reads (
  id INT AUTO_INCREMENT PRIMARY KEY,
  announcement_id INT NOT NULL COMMENT '公告ID',
  username VARCHAR(50) NOT NULL COMMENT '阅读人真实姓名（与 employees.name 对应）',
  read_at DATETIME NOT NULL COMMENT '首次阅读时间',
  UNIQUE KEY uk_ann_read (announcement_id, username),
  INDEX idx_ann (announcement_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='公告阅读回执';
