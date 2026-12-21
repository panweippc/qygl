-- 迁移 v1.2.131：申请知会记录表 application_notices
-- 用途：审批人（如部门经理陈东）审批后知会相关人员（如总经理李智鑫），与下发体系 distributed_records 完全分离
-- 知会语义：仅告知 + 需对方确认知悉，不产生二次审批；被知会人处理后 status 置「已处理」
-- 幂等：CREATE TABLE IF NOT EXISTS，可重复执行

CREATE TABLE IF NOT EXISTS application_notices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  applicationId INT NOT NULL COMMENT '关联申请ID',
  applicationType VARCHAR(30) NOT NULL COMMENT '申请类型：leave/reimbursement/meeting/project/businessTrip/entertainment',
  applicant VARCHAR(50) NOT NULL DEFAULT '' COMMENT '申请人',
  notifiedBy VARCHAR(50) NOT NULL DEFAULT '' COMMENT '知会人（审批人）',
  targetUser VARCHAR(50) NOT NULL COMMENT '被知会人',
  noticeText TEXT COMMENT '知会须知（知会人填写的文字说明）',
  detail TEXT COMMENT '申请详情JSON，用于处理页展示申请具体内容',
  status VARCHAR(20) NOT NULL DEFAULT '待处理' COMMENT '处理状态：待处理/已处理',
  processComment TEXT COMMENT '被知会人的处理意见',
  createdAt DATETIME NOT NULL COMMENT '知会时间',
  processedAt DATETIME NULL COMMENT '处理时间',
  INDEX idx_target (targetUser, status),
  INDEX idx_notifier (notifiedBy),
  INDEX idx_app (applicationId, applicationType)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='申请知会记录';
