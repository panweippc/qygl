-- 迁移 v1.2.130：更新日志表 changelogs
-- 用途：登录页「更新日志」Tab 展示，管理员在登录页隐藏入口维护（不挂菜单）
-- 版本号由前端从 /api/health 自动读取；维护时默认带出当前版本
-- 幂等：CREATE TABLE IF NOT EXISTS，可重复执行

CREATE TABLE IF NOT EXISTS changelogs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  version VARCHAR(30) NOT NULL COMMENT '版本号，如 v1.2.130',
  title VARCHAR(200) NOT NULL DEFAULT '' COMMENT '本次更新标题',
  content TEXT COMMENT '更新内容，每行一条',
  change_type VARCHAR(20) NOT NULL DEFAULT '优化' COMMENT '类型：新增/优化/修复/调整/运维/文档/其他',
  publish_date DATE NULL COMMENT '发布日期',
  is_published TINYINT NOT NULL DEFAULT 1 COMMENT '是否发布：0 草稿 1 已发布',
  is_top TINYINT NOT NULL DEFAULT 0 COMMENT '是否置顶：0 否 1 是',
  created_by VARCHAR(50) NOT NULL DEFAULT '' COMMENT '创建人',
  created_at DATETIME NOT NULL COMMENT '创建时间',
  updated_at DATETIME NOT NULL COMMENT '更新时间',
  INDEX idx_pub (is_published, is_top, publish_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统更新日志';
