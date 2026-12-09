-- v1.2.121 资料中心分片上传会话表
-- 背景：单个请求上传大文件受 nginx / 网络稳定性限制，断网即全量重传。
-- 内容：新建 upload_sessions 表，记录文件 MD5、分片进度、目标分类、上传人；
--       支持 MD5 秒传（completed 会话直接返回已合并文件）、断点续传（uploaded_chunks 增量补片）、
--       过期清理（expires_at + 索引）。
-- 幂等：information_schema 预检 + PREPARE，重复执行不报错。
-- 注：字段含义见根目录《数据库表说明.md》，此处不写列注释以规避嵌套引号转义问题。

SET @t = (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'upload_sessions');
SET @sql = IF(@t = 0, 'CREATE TABLE `upload_sessions` (
  `session_key` CHAR(32) NOT NULL,
  `file_md5` CHAR(32) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `file_size` BIGINT NOT NULL,
  `chunk_size` INT NOT NULL,
  `total_chunks` INT NOT NULL,
  `uploaded_chunks` TEXT NULL,
  `biz` VARCHAR(32) NOT NULL DEFAULT "resource",
  `category_id` INT NULL,
  `uploader_id` INT NULL,
  `uploader_name` VARCHAR(100) NULL,
  `storage_key` VARCHAR(255) NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT "uploading",
  `created_at` DATETIME NOT NULL,
  `updated_at` DATETIME NOT NULL,
  `expires_at` DATETIME NOT NULL,
  PRIMARY KEY (`session_key`),
  KEY `idx_upload_sessions_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4', 'SELECT 1');
PREPARE _st FROM @sql; EXECUTE _st; DEALLOCATE PREPARE _st;
