import express from 'express';
import { requireRole, isBuiltinAdmin } from '../middleware/auth.js';
import { CAPABILITY_ROLES } from '../utils/roleCapabilities.js';
import { createOperationLog, getOperator, verifyOperationLogChain } from '../utils/audit.js';
import { parsePagination } from '../utils/pagination.js';
const router = express.Router();

function escapeId(val) {
  return Number(val);
}

// 模块中文映射（用于筛选下拉显示）
const MODULE_LABELS = {
  auth: '登录认证',
  employee: '员工管理',
  attendance: '考勤管理',
  business_trip: '出差申请',
  reimbursement: '报销申请',
  entertainment: '业务招待',
  meeting: '会议管理',
  distribute: '任务下发',
  sales: '销售管理',
  deal: '成交管理',
  project: '项目管理',
  visit: '拜访管理',
  weekly_report: '周报',
  monthly_report: '月报',
  file: '文件管理',
  notification: '消息通知',
  tool: '工具管理', asset: '资产管理',
  system: '系统管理',
  oa_approval: 'OA审批',
  chat: '聊天室',
  customer: '客户管理',
  office_supplies: '办公用品',
  knowledge: '知识库',
  region: '区域管理',
  ai: 'AI 助手',
  announcement: '公告管理',
  leave: '请假申请',
  operation_log: '操作日志',
  user: '用户管理',
  'sales-four-tables': '销售四表'
};

// 动作中文映射（用于筛选下拉显示）
const ACTION_LABELS = {
  create: '创建',
  update: '更新',
  delete: '删除',
  login: '登录',
  login_fail: '登录失败',
  login_new_ip: '新IP登录',
  logout: '退出',
  submit: '提交',
  approve: '审批通过',
  reject: '驳回',
  forward: '转发',
  withdraw: '撤回',
  backup_create: '创建备份',
  backup_delete: '删除备份',
  backup_download: '下载备份',
  backup_download_files: '下载备份文件',
  backup_restore: '恢复备份',
  restore: '恢复',
  assign: '分配权限',
  change_password: '修改密码',
  upload: '上传',
  soft_delete: '删除',
  return: '退回',
  resubmit: '重新提交',
  export: '导出',
  import: '导入',
  ai_ask: 'AI 提问',
  claim: '认领',
  release: '释放',
  convert: '转为成交项目',
  transfer: '移交',
  batch_transfer: '批量移交',
  kick: '强制下线',
  disable_role: '停用角色'
};

// 变更详情字段中文映射（导出 CSV 用；未命中的字段保留原始字段名）
const FIELD_LABELS = {
  id: '编号', ID: '编号', name: '姓名', username: '用户名', department: '部门', position: '职位',
  email: '邮箱', phone: '手机号', address: '地址', contact: '联系人', employeeType: '员工类型',
  entryDate: '入职日期', status: '状态', roleId: '角色', is_deleted: '是否删除',
  applicant_name: '申请人', author: '作者', content: '内容', title: '标题', summary: '摘要',
  description: '描述', comment: '备注', processComment: '处理意见', plan: '计划', nextPlan: '下一步计划',
  owner: '负责人', tags: '标签', sort: '排序', pool_status: '池状态', permission_type: '权限类型',
  categoryId: '分类编号', resourceCategoryId: '资料分类编号', project_name: '项目名称',
  project_link: '项目链接', contractFeeStatus: '合同费用状态', remainingAmount: '剩余金额',
  next_followup_at: '下次跟进时间', tokenVersion: '令牌版本'
};

// 把 beforeValue/afterValue（JSON 字符串或对象）格式化为可读文本，字段用中文名
function formatChangeValue(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch (e) { return raw; }
  }
  if (typeof obj !== 'object' || obj === null) return String(obj);
  return Object.keys(obj).map(k => `${FIELD_LABELS[k] || k}：${obj[k] ?? '（空）'}`).join('；');
}

// 三权分立：可完整审计（查看全部日志）的角色白名单，统一走角色能力表
const AUDIT_VIEW_ROLES = CAPABILITY_ROLES.manageLogs;

// 获取操作日志（分页 + 筛选）
// 普通用户：仅能查看自己的操作日志（按 userId 或 username 过滤）
// 审计管理员/系统管理员/总经理/内置管理员：可查看全部，并支持按 userId 筛选
router.get('/operation-logs', async (req, res) => {
  const { pool } = req.app.locals;
  const { page = 1, pageSize = 30, module: mod, action, userId: uid, startDate, endDate } = req.query;
  const me = req.user || {};
  const roleName = me.roleName || '';
  const isGM = AUDIT_VIEW_ROLES.includes(roleName) || isBuiltinAdmin(me.username);
  try {
    const conditions = [];
    const params = [];
    if (mod) { conditions.push('module = ?'); params.push(mod); }
    if (action) { conditions.push('action = ?'); params.push(action); }
    if (startDate) { conditions.push('createdAt >= ?'); params.push(startDate); }
    if (endDate) { conditions.push('createdAt <= ?'); params.push(endDate); }
    // 普通用户只能查看自己的操作日志
    if (!isGM) {
      conditions.push('(userId = ? OR username = ?)');
      params.push(me.id || '', me.name || me.username || '');
    } else if (uid) {
      conditions.push('userId = ?'); params.push(uid);
    }
    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
    const { page: pg, pageSize: limit, offset } = parsePagination(req.query, { defaultSize: 30 });

    const [list] = await pool.query(
      `SELECT * FROM operation_logs ${where} ORDER BY createdAt DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM operation_logs ${where}`,
      params
    );
    // 解析变更前后值（存储为 JSON 字符串，解析为对象返回给前端展示）
    const listParsed = list.map(r => {
      let before = null, after = null;
      try { before = r.beforeValue ? JSON.parse(r.beforeValue) : null; } catch (e) { before = r.beforeValue || null; }
      try { after = r.afterValue ? JSON.parse(r.afterValue) : null; } catch (e) { after = r.afterValue || null; }
      return { ...r, beforeValue: before, afterValue: after };
    });
    res.success({ list: listParsed, total, page: pg, pageSize: limit });
  } catch (error) {
    console.error('获取操作日志失败:', error);
    res.fail('获取操作日志失败');
  }
});

// 校验操作日志哈希链完整性（等保三级审计防篡改，管理员/总经理可用）
router.get('/operation-logs/verify', requireRole('系统管理员', '总经理', '审计管理员'), async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const result = await verifyOperationLogChain(pool);
    res.success(result);
  } catch (error) {
    console.error('校验操作日志哈希链失败:', error);
    res.fail('校验操作日志哈希链失败');
  }
});

// 获取操作日志模块列表（用于筛选下拉，显示中文）
router.get('/operation-logs/modules', requireRole('系统管理员', '总经理', '审计管理员'), async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const [rows] = await pool.query('SELECT DISTINCT module FROM operation_logs ORDER BY module');
    res.success(rows.map(r => ({ value: r.module, label: MODULE_LABELS[r.module] || r.module })));
  } catch (error) {
    console.error('获取模块列表失败:', error);
    res.fail('获取模块列表失败');
  }
});

// 获取操作日志操作类型列表（用于筛选下拉，显示中文）
router.get('/operation-logs/actions', requireRole('系统管理员', '总经理', '审计管理员'), async (req, res) => {
  const { pool } = req.app.locals;
  try {
    const [rows] = await pool.query('SELECT DISTINCT action FROM operation_logs ORDER BY action');
    res.success(rows.map(r => ({ value: r.action, label: ACTION_LABELS[r.action] || r.action })));
  } catch (error) {
    console.error('获取操作类型列表失败:', error);
    res.fail('获取操作类型列表失败');
  }
});

// 导出操作日志（CSV 格式，管理员/总经理可用）
router.get('/operation-logs/export', requireRole('系统管理员', '总经理', '审计管理员'), async (req, res) => {
  const { pool } = req.app.locals;
  const { module: mod, action, userId: uid, username: uname, startDate, endDate } = req.query;
  try {
    const conditions = [];
    const params = [];
    if (mod) { conditions.push('module = ?'); params.push(mod); }
    if (action) { conditions.push('action = ?'); params.push(action); }
    if (uid) { conditions.push('userId = ?'); params.push(uid); }
    if (uname) { conditions.push('username = ?'); params.push(uname); }
    if (startDate) { conditions.push('createdAt >= ?'); params.push(startDate); }
    if (endDate) { conditions.push('createdAt <= ?'); params.push(endDate); }
    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const [rows] = await pool.query(
      `SELECT id, username, action, module, targetName, detail, ipAddress, createdAt, beforeValue, afterValue FROM operation_logs ${where} ORDER BY createdAt DESC`,
      params
    );

    // 生成 CSV（带 BOM 便于 Excel 正确识别中文）
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['ID', '操作人', '操作', '模块', '对象', '详情', 'IP', '时间', '变更前', '变更后'];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push([
        r.id,
        esc(r.username),
        esc(ACTION_LABELS[r.action] || r.action),
        esc(MODULE_LABELS[r.module] || r.module),
        esc(r.targetName),
        esc(r.detail),
        esc(r.ipAddress),
        esc(r.createdAt),
        esc(formatChangeValue(r.beforeValue)),
        esc(formatChangeValue(r.afterValue))
      ].join(','));
    }

    const filename = `operation_logs_${new Date().toISOString().slice(0, 10)}.csv`;
    // 审计：操作日志导出留痕
    try {
      await createOperationLog(pool, {
        username: getOperator(req),
        action: 'export',
        module: 'operation_log',
        targetName: `操作日志导出(${rows.length}条)`,
        detail: `导出操作日志${rows.length}条，筛选: 模块=${mod || '全部'}, 动作=${action || '全部'}, 操作人=${uname || uid || '全部'}`
      });
    } catch (e) { /* 日志失败不影响导出 */ }
    // 加 BOM 头 \uFEFF，Excel 打开中文不乱码
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\uFEFF' + lines.join('\n'));
  } catch (error) {
    console.error('导出操作日志失败:', error);
    res.fail('导出操作日志失败');
  }
});

export default router;
