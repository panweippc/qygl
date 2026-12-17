-- 迁移 v1.2.128：下发记录「已读」联动「已处理」历史数据对齐
-- 背景：接收人点「标为已读」原来只改 distributed_records.read，不改 status，
--       导致下发页/生命周期/首页统计长期停留在「待处理」。
--       本次已让后端在已读时联动 status='已处理' 并写 action='process' 生命周期日志，
--       此迁移负责把历史上 read=1 但 status<>'已处理' 的旧记录补齐，保证口径一致。
-- 幂等：可重复执行。刷 status 用条件更新；补日志用 NOT EXISTS 按 (application_type, application_id, actor, action) 去重。
-- 注意：approval_logs 为 utf8mb4_0900_ai_ci，distributed_records 为 utf8mb4_unicode_ci，
--       两表字段关联时必须显式 COLLATE，否则报错 Illegal mix of collations。

-- 1) 把历史「已读但未标已处理」的下发记录状态刷为「已处理」
UPDATE distributed_records
SET status = '已处理', updatedAt = NOW()
WHERE `read` = 1
  AND (status IS NULL OR status <> '已处理');

-- 2) 为上述历史记录补写审批生命周期 process 日志（每个「下发记录接收人」一条）
--    去重键：同申请 + 同接收人(actor) + action='process'，已存在则跳过，避免重复执行产生重复日志。
INSERT INTO approval_logs
  (application_type, application_id, actor, actor_role, action, from_status, to_status, comment, target_user, created_at)
SELECT
  d.applicationType COLLATE utf8mb4_unicode_ci,
  d.applicationId,
  d.targetUser COLLATE utf8mb4_unicode_ci,
  '接收人' COLLATE utf8mb4_unicode_ci,
  'process' COLLATE utf8mb4_unicode_ci,
  '待处理' COLLATE utf8mb4_unicode_ci,
  '已处理' COLLATE utf8mb4_unicode_ci,
  CONCAT('历史已读补齐：已确认处理下发任务（下发记录ID: ', d.id, '）') COLLATE utf8mb4_unicode_ci,
  '' COLLATE utf8mb4_unicode_ci,
  COALESCE(d.updatedAt, NOW())
FROM distributed_records d
WHERE d.`read` = 1
  AND d.status = '已处理'
  AND NOT EXISTS (
    SELECT 1 FROM approval_logs al
    WHERE al.application_type = d.applicationType COLLATE utf8mb4_unicode_ci
      AND al.application_id = d.applicationId
      AND al.actor = d.targetUser COLLATE utf8mb4_unicode_ci
      AND al.action = 'process' COLLATE utf8mb4_unicode_ci
  );
