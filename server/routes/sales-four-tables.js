import express from 'express';
import xlsx from 'xlsx';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { createHash } from 'crypto';
import { createOperationLog, getOperator, getRecordBefore } from '../utils/audit.js';
import { captureSnapshot, recordDeletion, resolveModule } from '../utils/recycleBin.js';
import { ensureCustomerColumns, archiveCustomerById, LIFECYCLE } from './customers.js';
import { isBuiltinAdmin } from '../middleware/auth.js';
import { assertSafeColumns } from '../utils/validate.js';
import { parsePagination } from '../utils/pagination.js';
import { recordVisitRename, resolveVisitNames, resolveVisitNamesBatch, visitNameIn } from '../utils/visitAlias.js';
import { rowCustomerId, linkRowCustomerId, resolveCustomerId, resolveCustomerIds } from '../utils/customerLink.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();
const upload = multer({ dest: path.join(__dirname, '../../uploads/temp') });

// multer 按 latin1 解码 multipart 里的中文文件名，UTF-8 字节会被当成 latin1 字符，
// 变成「é..å..」这类乱码。把 latin1 字符串还原回 UTF-8；已是正确中文或纯 ASCII 的原样返回。
function decodeUploadFilename(name) {
  if (!name) return '';
  const s = String(name);
  // 含码位 > 0xFF 的字符说明已是正常 Unicode，直接返回，避免二次破坏
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 0xFF) return s;
  }
  try {
    const fixed = Buffer.from(s, 'latin1').toString('utf8');
    // 还原结果含替换符说明不是合法 UTF-8（多为纯 ASCII 或异常串），保留原值
    if (fixed && !fixed.includes('\uFFFD')) return fixed;
  } catch (e) { /* 忽略，返回原值 */ }
  return s;
}

const SALES_ROLES = ['系统管理员', '总经理', '销售部经理', '业务中心经理'];
const VIEW_ROLES = ['系统管理员', '总经理', '销售部经理', '业务中心经理'];

// 判断是否是销售数据写入者（总经理仅查看）
async function getSalesPermission(pool, username) {
  if (!username) return { canWrite: false, canView: false };
  if (isBuiltinAdmin(username)) {
    return { canWrite: true, canView: true, isAdmin: true };
  }
  const [employees] = await pool.execute(
    'SELECT r.name AS roleName FROM employees e LEFT JOIN roles r ON e.roleId = r.id WHERE e.name = ?',
    [username]
  );
  if (employees.length === 0) return { canWrite: false, canView: false };
  const roleName = employees[0].roleName || '';
  return {
    canWrite: SALES_ROLES.includes(roleName),
    canView: VIEW_ROLES.includes(roleName),
    isAdmin: roleName === '系统管理员'
  };
}

const requireSalesWriter = async (req, res, next) => {
  try {
    const { pool } = req.app.locals;
    let username = req.user?.username || null;
    if (username && /^emp_/.test(username)) {
      const parts = String(username).split('_');
      if (parts.length >= 2) username = parts[1];
    }
    const perm = await getSalesPermission(pool, username);
    if (!perm.canWrite) return res.status(403).json({ success: false, message: '无权限写入销售数据' });
    req.salesPerm = perm;
    next();
  } catch (error) {
    return res.status(500).json({ success: false, message: '权限验证失败' });
  }
};

const requireSalesView = async (req, res, next) => {
  try {
    const { pool } = req.app.locals;
    let username = req.user?.username || null;
    if (username && /^emp_/.test(username)) {
      const parts = String(username).split('_');
      if (parts.length >= 2) username = parts[1];
    }
    const perm = await getSalesPermission(pool, username);
    if (!perm.canView) {
      // 非管理角色：允许查看自己创建的数据，通过 controller 再过滤
      req.salesPerm = { canWrite: false, canView: false, isOwnerFilter: true, username };
      return next();
    }
    req.salesPerm = perm;
    next();
  } catch (error) {
    return res.status(500).json({ success: false, message: '权限验证失败' });
  }
};

const TABLE_META = {
  intention: {
    table: 'sales_intention_funnel',
    label: '意向漏斗',
    headers: ['owner', '销售类型', '收入类型', '申报日期', '产品类型', '客户所属', '主要竞争对手', '客户名单', '联系人', '电话', '站点数', '本月回款金额', '本月回款把握度', '预计总回款额', '进展状态百分比', '销售状态', '预计回款月份', '主观机会度判断', '成功/放弃', '公司级支持需求', '备注']
  },
  key: {
    table: 'sales_key_funnel',
    label: '重点漏斗',
    headers: ['owner', '销售类型', '收入类型', '申报日期', '产品类型', '客户所属', '主要竞争对手', '客户名单', '联系人', '电话', '站点数', '本月回款金额', '本月回款把握度', '预计总回款额', '进展状态百分比', '销售状态', '预计回款月份', '主观机会度判断', '成功/放弃', '公司级支持需求', '备注']
  },
  deal: {
    table: 'sales_deal_customers',
    label: '成交用户',
    headers: ['owner', '销售类型', '收入类型', '申报日期', '产品类型', '客户名单', '联系人', '电话', '站点数', '合同额', '实际金额', '回款金额', '未回款金额', '约定回款日期', '备注']
  }
};

// 给四表/项目列表行补 visit_count。
// 关键：客户名单被改过后，历史拜访记录仍挂在旧名下，按「当前名字精确匹配」会把 1 条显示成 0 条。
// 这里按 visit_customer_aliases 的连通分量展开等价名一起统计；有 customer_id 时优先按标识关联，
// 名称集合作为兜底，二者取并集去重（不会重复计数）。只做查询，绝不改动拜访记录数据。
async function attachVisitCounts(pool, rows, visitMonth) {
  if (!rows || !rows.length) return rows || [];
  const nameMap = await resolveVisitNamesBatch(pool, rows.map(r => r.customer_name));
  const allNames = [...new Set([...nameMap.values()].flat())];
  const cond = visitNameIn(allNames, 'customerName');
  const customerIds = [...new Set(rows.map(rowCustomerId).filter(v => v != null && v !== ''))];
  const idCond = customerIds.length
    ? ` OR customer_id IN (${customerIds.map(() => '?').join(',')})`
    : '';
  // 拜访月份过滤（格式 YYYY-MM）：列表「拜访记录 N 条」与弹窗按月口径一致
  const monthCond = visitMonth ? ' AND LEFT(visitDate, 7) = ?' : '';
  const monthParams = visitMonth ? [visitMonth] : [];
  const [counts] = await pool.execute(
    `SELECT id, TRIM(customerName) AS name, customer_id, is_deleted FROM visit_records
     WHERE (${cond.sql}${idCond}) AND is_deleted = 0${monthCond}`,
    [...cond.params, ...customerIds, ...monthParams]
  );
  const byName = new Map();
  for (const c of counts) byName.set(String(c.name).trim(), (byName.get(String(c.name).trim()) || 0) + 1);
  for (const r of rows) {
    const key = String(r.customer_name || '').trim();
    const group = new Set(nameMap.get(key) || [key]);
    const ridRaw = rowCustomerId(r);
    const rid = ridRaw != null ? String(ridRaw) : null;
    const hitIds = new Set();
    for (const c of counts) {
      const byId = rid && String(c.customer_id ?? '') === rid;
      if (byId || group.has(String(c.name).trim())) hitIds.add(c.id);
    }
    r.visit_count = hitIds.size;
  }
  return rows;
}

// Excel 表头别名：历史模板列名（代理类型/合作伙伴/进展状态…）与现模板不一致，
// 识别表头时统一归一化，避免整张表被静默跳过（成功 0 条、跳过 0 条）。
// 原「合作伙伴」列已更名为「客户所属」（partner_name 保留原名存历史值），
// 因此两种旧列名都归一化到「客户所属」；新模板另有一列「合作伙伴」对应新增 partner 字段，
// 逐行取值时按表头是否含「客户所属/合作伙伴名称」区分新旧语义，见导入逻辑。
const HEADER_ALIASES = {
  '代理类型': '收入类型',
  '收入类型(代理类型)': '收入类型',
  '合作伙伴': '客户所属',
  '合作伙伴名称': '客户所属',
  '进展状态': '进展状态百分比',
  '主观机会度': '主观机会度判断',
  '公司级支持': '公司级支持需求'
};
function normalizeHeader(h) {
  const s = String(h).trim();
  return HEADER_ALIASES[s] || s;
}

// 大项目进展 Excel 导入表头（与 PROJECT_FIELD_LABELS 一致，排除系统字段）
const PROJECT_IMPORT_HEADERS = [
  '客户名称', '申报日期', '单位性质', '人员规模', '资金状况', '现有网络覆盖', '服务器及机房',
  '是否用友老客户', '信息化规划', '3-5年规划', '项目预算', '客户其他情况', '项目启动时间',
  '项目负责人', '领导关注', '准备上线模块', '是否招标', '可扩展模块', '项目价值', '当前进展',
  '客户评价', '我们的优劣势', '当前困难', '售前支持内容', '风险-客户需求', '风险-商务关系',
  '风险-竞争对手', '风险-项目上线', '行动计划-商务', '行动计划-产品', '行动计划-方案',
  '行动计划-会议', '支持时间', '销售计划', '下步安排', '填写人'
];

// 漏斗类（意向/重点/成交）DB 字段 → 中文标签
const FUNNEL_FIELD_LABELS = {
  owner: '负责人',
  sales_type: '销售类型',
  revenue_type: '收入类型',
  report_date: '申报日期',
  product_type: '产品类型',
  partner_name: '客户所属',
  partner: '合作伙伴',
  competitor: '主要竞争对手',
  customer_name: '客户名单',
  contact: '联系人',
  phone: '电话',
  site_count: '站点数',
  monthly_repayment: '本月回款金额',
  monthly_confidence: '本月回款把握度',
  estimated_total: '预计总回款额',
  progress_percent: '进展状态百分比',
  sales_status: '销售状态',
  estimated_repay_month: '预计回款月份',
  opportunity_assessment: '主观机会度判断',
  success_or_giveup: '成功/放弃',
  company_support: '公司级支持需求',
  remark: '备注',
  report_month: '申报月份',
  contract_amount: '合同额',
  actual_amount: '实际金额',
  received_amount: '已回款金额',
  unreceived_amount: '未回款金额',
  expected_payment_date: '约定回款日期',
  payment_status: '回款状态',
  is_overdue: '是否超期',
  created_by: '提交人',
  created_at: '创建时间',
  updated_at: '更新时间',
  id: '记录ID'
};

// 大项目进展 DB 字段 → 中文标签
const PROJECT_FIELD_LABELS = {
  customer_name: '客户名称',
  report_date: '申报日期',
  unit_nature: '单位性质',
  staff_size: '人员规模',
  financial_status: '资金状况',
  network_coverage: '现有网络覆盖',
  server_room: '服务器及机房',
  is_uf_customer: '是否用友老客户',
  informatization_plan: '信息化规划',
  plan_3_5_years: '3-5年规划',
  project_budget: '项目预算',
  other_intro: '客户其他情况',
  project_start_time: '项目启动时间',
  project_owner: '项目负责人',
  leader_attention: '领导关注',
  planned_online_modules: '计划上线模块',
  is_bidding: '是否招标',
  expandable_modules: '可扩展模块',
  project_value: '项目价值',
  current_progress: '当前进展',
  customer_evaluation: '客户评价',
  our_pros_cons: '我方优劣势',
  current_difficulties: '当前困难',
  pre_support_content: '前期支持内容',
  risk_customer_demand: '风险-客户需求',
  risk_business_relationship: '风险-商务关系',
  risk_competitor: '风险-竞争对手',
  risk_project_online: '风险-项目上线',
  action_plan_business: '行动计划-商务',
  action_plan_product: '行动计划-产品',
  action_plan_solution: '行动计划-方案',
  action_plan_meeting: '行动计划-会议',
  support_time: '支持时间',
  sales_plan: '销售计划',
  next_plan_arrangement: '下步安排',
  filler: '填写人',
  report_month: '申报月份',
  created_by: '提交人',
  created_at: '创建时间',
  updated_at: '更新时间'
};

function fieldLabelOf(type, key) {
  const map = type === 'project' ? PROJECT_FIELD_LABELS : FUNNEL_FIELD_LABELS;
  return map[key] || key;
}

// 系统/审计字段不参与业务版本对比，避免把 id/提交人/创建时间/更新时间等噪声误判为"变更"
const DIFF_IGNORE_FIELDS = new Set([
  'id', 'created_by', 'created_at', 'updated_at',
  'version', 'record_id', 'table_type', 'is_deleted', 'deleted_at'
]);

function normalizeDiffVal(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  return String(v).trim();
}

function buildDiff(oldData, newData, type) {
  const diffs = [];
  const keys = new Set([...Object.keys(oldData || {}), ...Object.keys(newData || {})]);
  for (const k of keys) {
    if (DIFF_IGNORE_FIELDS.has(k)) continue;
    const ov = normalizeDiffVal(oldData?.[k]);
    const nv = normalizeDiffVal(newData?.[k]);
    if (ov === nv) continue;
    // 一方为空、另一方为数字默认值（0/-），视为未变更，避免新增/缺省字段误报
    const isEmpty = (x) => x === '' || x === null || x === undefined;
    const isZeroLike = (x) => x === '0' || x === '0.0' || x === '0.00' || x === '-';
    if (isEmpty(ov) && isZeroLike(nv)) continue;
    if (isEmpty(nv) && isZeroLike(ov)) continue;
    diffs.push({ field: k, label: fieldLabelOf(type, k), old: ov || '(空)', new: nv || '(空)' });
  }
  return diffs;
}

function safeParseJSON(str) {
  try { return str ? JSON.parse(str) : {}; } catch { return {}; }
}


// ============================================================
// 幂等补列：兼容部署机 MySQL 5.7
// 说明：CREATE TABLE IF NOT EXISTS 只建新表、不改旧表结构。当部署机已有旧表、
//      而代码后续新增了字段时，旧表缺列会导致查询 500。此处在建表后做【列对齐】，
//      对每张表对照 SCHEMA 期望列，缺失则 ALTER TABLE ADD COLUMN（已存在列报
//      1060/ER_DUP_FIELDNAME 静默跳过）。所有 DDL 仅用 MySQL 5.7 兼容类型
//      （无 JSON 类型；TEXT/VARCHAR/DATETIME 等），新增字段务必沿用此清单。
// ============================================================
const CS = ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci';
const col = (name, ddl) => ({ name, ddl });

// 意向漏斗 / 重点漏斗 共用列（与 ensureSchema 内 commonCols 一致）
const COMMON_COLS = [
  col('owner', `VARCHAR(255)${CS} DEFAULT ''`),
  col('sales_type', `VARCHAR(50)${CS} DEFAULT ''`),
  col('revenue_type', `VARCHAR(50)${CS} DEFAULT ''`),
  col('report_date', `DATE`),
  col('product_type', `VARCHAR(255)${CS} DEFAULT ''`),
  col('partner_name', `VARCHAR(255)${CS} DEFAULT ''`),
  col('partner', `VARCHAR(255)${CS} DEFAULT ''`),
  col('competitor', `VARCHAR(255)${CS} DEFAULT ''`),
  col('customer_name', `VARCHAR(255)${CS} DEFAULT ''`),
  col('contact', `VARCHAR(255)${CS} DEFAULT ''`),
  col('phone', `VARCHAR(255)${CS} DEFAULT ''`),
  col('site_count', `INT DEFAULT 0`),
  col('monthly_repayment', `DECIMAL(18,2) DEFAULT 0`),
  col('monthly_confidence', `VARCHAR(50)${CS} DEFAULT ''`),
  col('estimated_total', `DECIMAL(18,2) DEFAULT 0`),
  col('progress_percent', `INT DEFAULT 0`),
  col('sales_status', `VARCHAR(50)${CS} DEFAULT ''`),
  col('estimated_repay_month', `VARCHAR(50)${CS} DEFAULT ''`),
  col('opportunity_assessment', `VARCHAR(50)${CS} DEFAULT ''`),
  col('success_or_giveup', `VARCHAR(50)${CS} DEFAULT ''`),
  col('company_support', `TEXT${CS}`),
  col('remark', `TEXT${CS}`),
  col('report_month', `VARCHAR(20)${CS} DEFAULT ''`),
  col('created_by', `VARCHAR(255)${CS} DEFAULT ''`),
  col('created_at', `DATETIME DEFAULT CURRENT_TIMESTAMP`),
  col('updated_at', `DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  col('is_deleted', 'TINYINT(1) NOT NULL DEFAULT 0')
];

// 成交用户（common 去 company_support/competitor/partner_name 等 + 4 个金额列）
const DEAL_COLS = [
  col('owner', `VARCHAR(255)${CS} DEFAULT ''`),
  col('sales_type', `VARCHAR(50)${CS} DEFAULT ''`),
  col('revenue_type', `VARCHAR(50)${CS} DEFAULT ''`),
  col('report_date', `DATE`),
  col('product_type', `VARCHAR(255)${CS} DEFAULT ''`),
  col('partner', `VARCHAR(255)${CS} DEFAULT ''`),
  col('customer_name', `VARCHAR(255)${CS} DEFAULT ''`),
  col('contact', `VARCHAR(255)${CS} DEFAULT ''`),
  col('phone', `VARCHAR(255)${CS} DEFAULT ''`),
  col('site_count', `INT DEFAULT 0`),
  col('contract_amount', `DECIMAL(18,2) DEFAULT 0`),
  col('actual_amount', `DECIMAL(18,2) DEFAULT 0`),
  col('received_amount', `DECIMAL(18,2) DEFAULT 0`),
  col('unreceived_amount', `DECIMAL(18,2) DEFAULT 0`),
  col('expected_payment_date', `DATE`),
  col('remark', `TEXT${CS}`),
  // 方案A+：由漏斗迁入时留存的参考值 JSON（预计总回款额/本月回款金额/预计回款月份/来源），
  // 仅作补录核对参照，不参与财务计算；非空即代表「由漏斗自动迁入」。
  col('funnel_reference', `TEXT${CS}`),
  col('customerId', 'INT DEFAULT NULL'),
  col('report_month', `VARCHAR(20)${CS} DEFAULT ''`),
  col('created_by', `VARCHAR(255)${CS} DEFAULT ''`),
  col('created_at', `DATETIME DEFAULT CURRENT_TIMESTAMP`),
  col('updated_at', `DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  col('is_deleted', 'TINYINT(1) NOT NULL DEFAULT 0')
];

// 大项目进展
const PROJECT_COLS = [
  col('customer_name', `VARCHAR(255)${CS} DEFAULT ''`),
  col('report_date', `DATE`),
  col('unit_nature', `VARCHAR(255)${CS} DEFAULT ''`),
  col('staff_size', `VARCHAR(255)${CS} DEFAULT ''`),
  col('financial_status', `TEXT${CS}`),
  col('network_coverage', `TEXT${CS}`),
  col('server_room', `TEXT${CS}`),
  col('is_uf_customer', `VARCHAR(50)${CS} DEFAULT ''`),
  col('informatization_plan', `TEXT${CS}`),
  col('plan_3_5_years', `TEXT${CS}`),
  col('project_budget', `VARCHAR(255)${CS} DEFAULT ''`),
  col('other_intro', `TEXT${CS}`),
  col('project_start_time', `VARCHAR(255)${CS} DEFAULT ''`),
  col('project_owner', `VARCHAR(255)${CS} DEFAULT ''`),
  col('leader_attention', `VARCHAR(255)${CS} DEFAULT ''`),
  col('planned_online_modules', `TEXT${CS}`),
  col('is_bidding', `VARCHAR(50)${CS} DEFAULT ''`),
  col('expandable_modules', `TEXT${CS}`),
  col('project_value', `TEXT${CS}`),
  col('current_progress', `TEXT${CS}`),
  col('customer_evaluation', `TEXT${CS}`),
  col('our_pros_cons', `TEXT${CS}`),
  col('current_difficulties', `TEXT${CS}`),
  col('pre_support_content', `TEXT${CS}`),
  col('risk_customer_demand', `TEXT${CS}`),
  col('risk_business_relationship', `TEXT${CS}`),
  col('risk_competitor', `TEXT${CS}`),
  col('risk_project_online', `TEXT${CS}`),
  col('action_plan_business', `TEXT${CS}`),
  col('action_plan_product', `TEXT${CS}`),
  col('action_plan_solution', `TEXT${CS}`),
  col('action_plan_meeting', `TEXT${CS}`),
  col('support_time', `VARCHAR(255)${CS} DEFAULT ''`),
  col('sales_plan', `TEXT${CS}`),
  col('next_plan_arrangement', `TEXT${CS}`),
  col('filler', `VARCHAR(255)${CS} DEFAULT ''`),
  col('report_month', `VARCHAR(20)${CS} DEFAULT ''`),
  col('created_by', `VARCHAR(255)${CS} DEFAULT ''`),
  col('created_at', `DATETIME DEFAULT CURRENT_TIMESTAMP`),
  col('updated_at', `DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  col('is_deleted', 'TINYINT(1) NOT NULL DEFAULT 0')
];

const KEY_PERSONS_COLS = [
  col('analysis_id', `INT NOT NULL`),
  col('role_type', `VARCHAR(50)${CS} DEFAULT ''`),
  col('position', `VARCHAR(255)${CS} DEFAULT ''`),
  col('name', `VARCHAR(255)${CS} DEFAULT ''`),
  col('phone', `VARCHAR(255)${CS} DEFAULT ''`),
  col('office', `VARCHAR(255)${CS} DEFAULT ''`),
  col('support_level', `VARCHAR(50)${CS} DEFAULT ''`),
  col('influenced_by', `VARCHAR(255)${CS} DEFAULT ''`),
  col('can_influence', `VARCHAR(255)${CS} DEFAULT ''`),
  col('focus', `TEXT${CS}`),
  col('relationship', `TEXT${CS}`),
  col('personal_hobby', `TEXT${CS}`)
];

const COMPETITORS_COLS = [
  col('analysis_id', `INT NOT NULL`),
  col('seq', `INT DEFAULT 1`),
  col('name', `VARCHAR(255)${CS} DEFAULT ''`),
  col('recognition', `VARCHAR(255)${CS} DEFAULT ''`),
  col('price', `TEXT${CS}`),
  col('relationship', `TEXT${CS}`),
  col('advantage', `TEXT${CS}`),
  col('disadvantage', `TEXT${CS}`)
];

const VISIT_REC_COLS = [
  col('analysis_id', `INT NOT NULL`),
  col('seq', `INT DEFAULT 1`),
  col('visit_time', `VARCHAR(255)${CS} DEFAULT ''`),
  col('communication_record', `TEXT${CS}`),
  col('next_strategy', `TEXT${CS}`)
];

const VERSIONS_COLS = [
  col('table_type', `VARCHAR(50)${CS} NOT NULL`),
  col('record_id', `INT NOT NULL`),
  col('version', `INT NOT NULL`),
  col('data_json', `LONGTEXT${CS}`),
  col('created_by', `VARCHAR(255)${CS} DEFAULT ''`),
  col('created_at', `DATETIME DEFAULT CURRENT_TIMESTAMP`)
];

// 期望列清单（与 CREATE TABLE 完全一致；未来新增字段须同步更新此处）
const SCHEMA = {
  sales_intention_funnel: COMMON_COLS,
  sales_key_funnel: COMMON_COLS,
  sales_deal_customers: DEAL_COLS,
  sales_project_analysis: PROJECT_COLS,
  sales_project_key_persons: KEY_PERSONS_COLS,
  sales_project_competitors: COMPETITORS_COLS,
  sales_project_visit_records: VISIT_REC_COLS,
  sales_table_versions: VERSIONS_COLS
};

// 模块级缓存：补列只需在首次成功执行后生效一次（结构变更极少）
let columnsEnsured = false;

async function ensureMissingColumns(pool) {
  if (columnsEnsured) return;
  let db = null;
  try {
    const [[dbRow]] = await pool.execute('SELECT DATABASE() AS db');
    db = dbRow && dbRow.db;
  } catch (e) {
    console.error('[ensureMissingColumns] 获取数据库名失败:', e.message);
    return;
  }
  if (!db) {
    console.error('[ensureMissingColumns] 无法获取数据库名，跳过补列');
    return;
  }
  for (const [table, cols] of Object.entries(SCHEMA)) {
    try {
      const [rows] = await pool.execute(
        'SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = ? AND table_name = ?',
        [db, table]
      );
      const existing = new Set(rows.map(r => r.COLUMN_NAME));
      for (const c of cols) {
        if (existing.has(c.name)) continue;
        try {
          await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${c.name}\` ${c.ddl}`);
          console.log(`[ensureMissingColumns] ${table} 补列 ${c.name}`);
        } catch (e) {
          // 1060 = ER_DUP_FIELDNAME（列已存在/并发竞态），静默忽略
          if (e.code === 'ER_DUP_FIELDNAME' || e.errno === 1060) continue;
          console.error(`[ensureMissingColumns] ${table}.${c.name} 补列失败:`, e.message);
        }
      }
    } catch (e) {
      console.error(`[ensureMissingColumns] 读取 ${table} 列信息失败:`, e.message);
    }
  }
  columnsEnsured = true;
}

async function ensureSchema(pool) {
  const commonCols = `
    id INT AUTO_INCREMENT PRIMARY KEY,
    owner VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    sales_type VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    revenue_type VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    report_date DATE,
    product_type VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    partner_name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    partner VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    competitor VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    customer_name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    contact VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    phone VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    site_count INT DEFAULT 0,
    monthly_repayment DECIMAL(18,2) DEFAULT 0,
    monthly_confidence VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    estimated_total DECIMAL(18,2) DEFAULT 0,
    progress_percent INT DEFAULT 0,
    sales_status VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    estimated_repay_month VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    opportunity_assessment VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    success_or_giveup VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    company_support TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    remark TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    report_month VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    created_by VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_owner (owner),
    INDEX idx_report_month (report_month)
  `;

  const tables = [
    `CREATE TABLE IF NOT EXISTS sales_intention_funnel (${commonCols}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_key_funnel (${commonCols}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_deal_customers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      owner VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      sales_type VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      revenue_type VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      report_date DATE,
      product_type VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      partner VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      customer_name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      contact VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      phone VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      site_count INT DEFAULT 0,
      contract_amount DECIMAL(18,2) DEFAULT 0,
      actual_amount DECIMAL(18,2) DEFAULT 0,
      received_amount DECIMAL(18,2) DEFAULT 0,
      unreceived_amount DECIMAL(18,2) DEFAULT 0,
      expected_payment_date DATE,
      remark TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      report_month VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      created_by VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_owner (owner),
      INDEX idx_report_month (report_month)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_project_analysis (
      id INT AUTO_INCREMENT PRIMARY KEY,
      customer_name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      report_date DATE,
      unit_nature VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      staff_size VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      financial_status TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      network_coverage TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      server_room TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      is_uf_customer VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      informatization_plan TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      plan_3_5_years TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      project_budget VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      other_intro TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      project_start_time VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      project_owner VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      leader_attention VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      planned_online_modules TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      is_bidding VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      expandable_modules TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      project_value TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      current_progress TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      customer_evaluation TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      our_pros_cons TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      current_difficulties TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      pre_support_content TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      risk_customer_demand TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      risk_business_relationship TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      risk_competitor TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      risk_project_online TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      action_plan_business TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      action_plan_product TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      action_plan_solution TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      action_plan_meeting TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      support_time VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      sales_plan TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      next_plan_arrangement TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      filler VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      report_month VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      created_by VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_customer (customer_name),
      INDEX idx_report_month (report_month)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_project_key_persons (
      id INT AUTO_INCREMENT PRIMARY KEY,
      analysis_id INT NOT NULL,
      role_type VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      position VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      phone VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      office VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      support_level VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      influenced_by VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      can_influence VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      focus TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      relationship TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      personal_hobby TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      INDEX idx_analysis (analysis_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_project_competitors (
      id INT AUTO_INCREMENT PRIMARY KEY,
      analysis_id INT NOT NULL,
      seq INT DEFAULT 1,
      name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      recognition VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      price TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      relationship TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      advantage TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      disadvantage TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      INDEX idx_analysis (analysis_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_project_visit_records (
      id INT AUTO_INCREMENT PRIMARY KEY,
      analysis_id INT NOT NULL,
      seq INT DEFAULT 1,
      visit_time VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      communication_record TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      next_strategy TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      INDEX idx_analysis (analysis_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_table_versions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      table_type VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
      record_id INT NOT NULL,
      version INT NOT NULL,
      data_json LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      created_by VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_type_record (table_type, record_id),
      INDEX idx_created_at (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_deal_service_records (
      id INT AUTO_INCREMENT PRIMARY KEY,
      deal_id INT NOT NULL,
      service_date VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      service_type VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      content TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      handler VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_deal (deal_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_deal_purchase_records (
      id INT AUTO_INCREMENT PRIMARY KEY,
      deal_id INT NOT NULL,
      purchase_date VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      product VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      amount DECIMAL(14,2) DEFAULT 0,
      remark TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_deal (deal_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS sales_deal_aftersales_records (
      id INT AUTO_INCREMENT PRIMARY KEY,
      deal_id INT NOT NULL,
      title VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      ticket_type VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      status VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      content TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
      handler VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_deal (deal_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci`
  ];

  for (const sql of tables) {
    try {
      await pool.execute(sql);
    } catch (error) {
      console.error('销售四表建表失败:', error.message);
    }
  }
  // 部署机旧表补列（MySQL 5.7 兼容）：CREATE TABLE IF NOT EXISTS 不会改旧表结构，
  // 旧表缺列会导致查询 500。幂等补列，已存在列 ALTER 报 1060 静默跳过。
  try {
    await ensureMissingColumns(pool);
  } catch (error) {
    console.error('销售四表补列失败:', error.message);
  }
}

function cleanOwner(username) {
  if (!username) return '';
  let name = String(username);
  if (/^emp_/.test(name)) {
    const parts = name.split('_');
    if (parts.length >= 2) name = parts[1];
  }
  return name;
}

function parseDate(v) {
  if (!v && v !== 0) return null;
  if (v instanceof Date) {
    const d = new Date(v);
    if (isNaN(d.getTime())) return null;
    const year = d.getFullYear();
    if (year < 1900 || year > 2100) return null;
    return d.toISOString().slice(0, 10);
  }
  // Excel 日期序列号：cellDates:true 会把日期转成受时区+闰年补偿影响的 Date，
  // 直接 toISOString() 会少一天；改用 1900 日期系统按序列号还原日历日
  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 80000) {
    const p = xlsx.SSF.parse_date_code(v);
    if (p && p.y >= 1900 && p.y <= 2100) {
      return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
    }
    return null;
  }
  const s = String(v).trim();
  if (!s) return null;
  // 2024-01-01 / 2024/01/01
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return null;
}

function parseNum(v) {
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  const s = String(v).replace(/,/g, '').trim();
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

// ===== 导入去重 =====
// 指纹列顺序必须与各分支 INSERT 的业务列顺序一致（不含末尾 created_by）
const FP_FUNNEL_COLS = ['sales_type','revenue_type','report_date','product_type','partner_name','competitor','customer_name','contact','phone','site_count','monthly_repayment','monthly_confidence','estimated_total','progress_percent','sales_status','estimated_repay_month','opportunity_assessment','success_or_giveup','company_support','remark','report_month'];
const FP_DEAL_COLS = ['sales_type','revenue_type','report_date','product_type','customer_name','contact','phone','site_count','contract_amount','actual_amount','received_amount','unreceived_amount','expected_payment_date','remark','report_month'];
const FP_PROJECT_COLS = Object.keys(PROJECT_FIELD_LABELS).filter(c => !['id','created_at','updated_at','created_by'].includes(c));

// 归一化：把 Excel 值与库里的 DECIMAL/Date 值收敛成同一文本，避免格式差异导致漏判
function normFpVal(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    const y = v.getFullYear(), m = String(v.getMonth() + 1).padStart(2, '0'), d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof v === 'number') return String(v);
  const str = String(v).trim();
  if (/^-?[0-9]+([.][0-9]+)?$/.test(str) && !/^0[0-9]/.test(str)) return String(Number(str));
  return str;
}
function makeImportFingerprint(table, values) {
  return createHash('md5').update(table + '|~|' + values.map(normFpVal).join('|~|')).digest('hex');
}
function fingerprintColsFor(table) {
  if (table === 'sales_deal_customers') return FP_DEAL_COLS;
  if (table === 'sales_project_analysis') return FP_PROJECT_COLS;
  return FP_FUNNEL_COLS;
}
// 一次性载入相关表已有记录的业务指纹，文件内重复行与历史重复行都会命中
async function loadExistingFingerprints(pool, type) {
  const groups = type === 'project'
    ? [['sales_project_analysis', FP_PROJECT_COLS]]
    : [['sales_intention_funnel', FP_FUNNEL_COLS], ['sales_key_funnel', FP_FUNNEL_COLS], ['sales_deal_customers', FP_DEAL_COLS]];
  const set = new Set();
  for (const [table, cols] of groups) {
    try {
      const [rows] = await pool.execute('SELECT ' + cols.map(c => '`' + c + '`').join(', ') + ' FROM ' + table + ' WHERE is_deleted = 0');
      for (const r of rows) set.add(makeImportFingerprint(table, cols.map(c => r[c])));
    } catch (e) {
      console.error('加载导入去重指纹失败', table, e.message);
    }
  }
  return set;
}

function getReportMonth(reportDate) {
  const d = parseDate(reportDate);
  if (!d) return '';
  return d.slice(0, 7);
}

// 按进展状态百分比归属到对应表：10-40%意向漏斗 / 41-99%重点漏斗 / 100%成交用户
// 方案A+：91-99% 只是主观赢单把握度，不是签约事实；提前落入成交表会产生
// 「已成交但合同额/回款全空」的脏记录，并把客户档案误标为已成交。
function destTypeByProgress(p) {
  if (p >= 100) return 'deal';
  if (p >= 41 && p <= 99) return 'key';
  return 'intention'; // 0-40 或无效值默认归意向漏斗
}

// 导入时按行判定归属表：归属列 > 进展状态百分比 > 进展状态文本 > URL type
// 漏斗模板（意向/重点）不含成交金额字段，故即便判定为成交也回落到重点漏斗，
// 否则会拿漏斗列去 INSERT 成交表导致整批导入失败（方案A+ 阈值调整后的连带一致性修复）。
function importDestType(obj, urlType) {
  const belong = String(obj['归属'] || obj['漏斗类型'] || obj['归属漏斗'] || '').trim();
  if (belong) {
    if (/成交|deal/i.test(belong)) return urlType === 'deal' ? 'deal' : 'key';
    if (/重点|key/i.test(belong)) return 'key';
    if (/意向|intention/i.test(belong)) return 'intention';
  }
  const p = parseNum(obj['进展状态百分比']);
  if (p > 0) {
    const byP = destTypeByProgress(p);
    return (byP === 'deal' && urlType !== 'deal') ? 'key' : byP;
  }
  const st = String(obj['进展状态'] || obj['销售状态'] || '').trim();
  if (st) {
    if (/成交|合同|实施|交付/.test(st)) return urlType === 'deal' ? 'deal' : 'key';
    if (/提案|方案|商务|谈判|招标|重点|赢得认可/.test(st)) return 'key';
    if (/意向|初步|需求|接触|确认|引导|立项/.test(st)) return 'intention';
  }
  return urlType;
}

// 导入枚举常用值（与前端 salesConstants 下拉一致）：仅用于提示，不拦截行。
// 历史 Excel 常出现下拉之外的业务值（如「新购」「扩容」），硬拦截会让整批数据被静默丢弃
// 字段键为 DB 列名，值为常用值集合；Excel 中文表头通过映射读取
const SALES_ENUM_WHITELIST = {
  sales_type: ['渠道', '直销', '服务'],
  revenue_type: ['代理', '直销']
}
const ENUM_LABEL_MAP = { sales_type: '销售类型', revenue_type: '收入类型' }

// 导入/导出记录：销售四表页面内直接查看，免跳转操作日志页
// 必须注册在 /sales-four-tables/:type 之前，否则会被 :type 抢匹配
router.get('/sales-four-tables/import-export-logs', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const { action, keyword, limit } = req.query;
  try {
    const where = ["module = 'sales-four-tables'", "action IN ('import', 'export')"];
    const params = [];
    if (action === 'import' || action === 'export') { where.push('action = ?'); params.push(action); }
    const kw = String(keyword || '').trim();
    if (kw) {
      where.push('(username LIKE ? OR targetName LIKE ? OR detail LIKE ?)');
      params.push(`%${kw}%`, `%${kw}%`, `%${kw}%`);
    }
    const lim = Math.min(Math.max(parseInt(limit) || 100, 1), 500);
    const [rows] = await pool.execute(
      `SELECT id, username, action, targetName, detail, ipAddress, createdAt FROM operation_logs WHERE ${where.join(' AND ')} ORDER BY createdAt DESC, id DESC LIMIT ${lim}`,
      params
    );
    // 从详情里拆出文件名单独成列，方便用户直接确认「这个文件导过没有」
    // 同时兼容历史日志里 latin1 解码造成的中文文件名乱码，保证「文件名」「详情」两列都能看
    const data = rows.map(r => {
      let detail = String(r.detail || '');
      const m = detail.match(/文件=([^，,]+)/);
      const fileName = m ? decodeUploadFilename(m[1]) : (r.action === 'import' ? '（早期记录未记文件名）' : '');
      if (m) {
        detail = detail.replace(/文件=([^，,]+)/, () => '文件=' + fileName);
      }
      return { ...r, detail, fileName };
    });
    return res.json({ success: true, data });
  } catch (e) {
    console.error('查询导入导出记录失败', e);
    return res.status(500).json({ success: false, message: '查询失败' });
  }
});

// 当前用户销售四表权限（供前端统一判断）
router.get('/sales-four-tables/permission', requireSalesView, async (req, res) => {
  res.json({ success: true, data: req.salesPerm });
});

// 按客户名称跨四表联查（必须在 /:type 之前）
router.get('/sales-four-tables/cross-reference', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const customer = String(req.query.customer || '').trim();
  if (!customer) return res.status(400).json({ success: false, message: '缺少 customer 参数' });
  try {
    await ensureSchema(pool);
    const ownerFilter = req.salesPerm.isOwnerFilter ? 'AND created_by = ?' : '';
    const ownerParam = req.salesPerm.isOwnerFilter ? [req.salesPerm.username] : [];
    const like = `%${customer}%`;
    const results = {};
    for (const [type, meta] of Object.entries(TABLE_META)) {
      const [rows] = await pool.execute(
        `SELECT id, customer_name, owner, sales_type, product_type, report_date, report_month, created_by, created_at
         FROM ${meta.table} WHERE customer_name LIKE ? ${ownerFilter} ORDER BY updated_at DESC LIMIT 20`,
        [like, ...ownerParam]
      );
      results[type] = rows;
    }
    // 大项目进展
    const [projectRows] = await pool.execute(
      `SELECT id, customer_name, project_owner, unit_nature, project_budget, report_date, report_month, created_by, created_at
       FROM sales_project_analysis WHERE customer_name LIKE ? ${ownerFilter} ORDER BY updated_at DESC LIMIT 20`,
      [like, ...ownerParam]
    );
    results.project = projectRows;
    res.json({ success: true, data: results });
  } catch (error) {
    console.error('客户联查失败:', error);
    res.status(500).json({ success: false, message: '客户联查失败' });
  }
});

// 销售漏斗统计指标（必须在 /:type 之前）
router.get('/sales-four-tables/stats', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureSchema(pool);
    const ownerCond = req.salesPerm.isOwnerFilter ? 'WHERE created_by = ? AND is_deleted = 0' : 'WHERE is_deleted = 0';
    const ownerParam = req.salesPerm.isOwnerFilter ? [req.salesPerm.username] : [];
    const stats = {};
    for (const [type, meta] of Object.entries(TABLE_META)) {
      const [[countRow]] = await pool.execute(`SELECT COUNT(*) AS total FROM ${meta.table} ${ownerCond}`, ownerParam);
      stats[type] = { total: countRow.total };
    }
    // 各表金额汇总
    const buildSum = (table, sums) =>
      `SELECT ${sums.map(s => `COALESCE(SUM(${s.col}),0) AS ${s.alias}`).join(', ')} FROM ${table} ${ownerCond}`;
    const [[intentionMoney]] = await pool.execute(
      buildSum('sales_intention_funnel', [{ col: 'monthly_repayment', alias: 'monthly' }, { col: 'estimated_total', alias: 'estimated' }]),
      ownerParam
    );
    const [[keyMoney]] = await pool.execute(
      buildSum('sales_key_funnel', [{ col: 'monthly_repayment', alias: 'monthly' }, { col: 'estimated_total', alias: 'estimated' }]),
      ownerParam
    );
    const [[dealMoney]] = await pool.execute(
      buildSum('sales_deal_customers', [{ col: 'contract_amount', alias: 'contract' }, { col: 'received_amount', alias: 'received' }, { col: 'unreceived_amount', alias: 'unreceived' }]),
      ownerParam
    );
    const [[projectCount]] = await pool.execute(`SELECT COUNT(*) AS total FROM sales_project_analysis ${ownerCond}`, ownerParam);
    stats.intention = { ...stats.intention, ...intentionMoney };
    stats.key = { ...stats.key, ...keyMoney };
    stats.deal = { ...stats.deal, ...dealMoney };
    stats.project = { total: projectCount.total };
    res.json({ success: true, data: stats });
  } catch (error) {
    console.error('统计失败:', error);
    res.status(500).json({ success: false, message: '统计失败' });
  }
});

// 版本快照清理（防 sales_table_versions 膨胀）：保留每记录最新 keep 版（默认 20）
router.post('/sales-four-tables/cleanup-versions', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  try {
    await ensureSchema(pool);
    const keep = Math.max(1, parseInt(req.body.keep) || 20);
    const tableType = req.body.tableType || null;
    const recordId = req.body.recordId != null ? parseInt(req.body.recordId) : null;
    const result = await cleanupVersions(pool, { keep, tableType, recordId });
    createOperationLog(pool, { username: getOperator(req), action: 'delete', module: 'sales-four-tables', targetName: '版本快照清理', detail: `保留每记录最新${keep}版，清理${result.totalDeleted}条旧快照` });
    res.json({ success: true, message: `清理完成，共删除 ${result.totalDeleted} 条旧版本快照`, data: result });
  } catch (error) {
    console.error('清理版本快照失败:', error);
    res.status(500).json({ success: false, message: '清理失败' });
  }
});

// 回款状态派生（合同额/已回款/未回款）：未回款/部分回款/已全额回款/无合同额
const PAYMENT_STATUS_CASE = `(CASE WHEN contract_amount <= 0 THEN 'norevenue' WHEN received_amount >= contract_amount THEN 'full' WHEN received_amount > 0 THEN 'partial' ELSE 'unreceived' END)`;
// 回款超期判定：有未回款金额 且 约定回款日期早于今天
const IS_OVERDUE_CASE = `(CASE WHEN unreceived_amount > 0 AND expected_payment_date IS NOT NULL AND expected_payment_date < CURDATE() THEN 1 ELSE 0 END)`;

// 回款超期预警：未回款且约定回款日期早于今天
router.get('/sales-four-tables/deal/overdue', requireSalesView, async (req, res) => {
  try {
    const { pool } = req.app.locals;
    await ensureSchema(pool);
    const ownerFilter = req.salesPerm.isOwnerFilter ? 'AND owner = ? AND is_deleted = 0' : 'AND is_deleted = 0';
    const ownerParam = req.salesPerm.isOwnerFilter ? [req.salesPerm.username] : [];
    const [rows] = await pool.execute(
      `SELECT id, owner, customer_name, contract_amount, received_amount, unreceived_amount, expected_payment_date, report_month, DATEDIFF(CURDATE(), expected_payment_date) AS overdue_days
       FROM sales_deal_customers
       WHERE unreceived_amount > 0 AND expected_payment_date IS NOT NULL AND expected_payment_date < CURDATE()
       ${ownerFilter}
       ORDER BY expected_payment_date ASC`,
      ownerParam
    );
    const totalUnreceived = rows.reduce((sum, r) => sum + Number(r.unreceived_amount || 0), 0);
    res.json({ success: true, data: { list: rows, count: rows.length, totalUnreceived } });
  } catch (e) {
    console.error('回款超期查询失败:', e);
    res.status(500).json({ success: false, message: '查询失败' });
  }
});


// 通用列表查询
// 导出当前表为 Excel（销售漏斗四表导出增强）
router.get('/sales-four-tables/:type/export', requireSalesView, async (req, res) => {
  try {
    const { type } = req.params
    const isProject = type === 'project'
    const meta = TABLE_META[type]
    if (!meta && !isProject) return res.status(400).json({ success: false, message: '未知表类型' })
    const table = isProject ? 'sales_project_analysis' : meta.table
    const labels = isProject ? PROJECT_FIELD_LABELS : FUNNEL_FIELD_LABELS
    const { pool } = req.app.locals
    const { month, owner, keyword, sales_type, revenue_type, sales_status, payment_status } = req.query
    const where = []
    const params = []
    where.push('is_deleted = 0')
    if (month) { where.push('report_month = ?'); params.push(month) }
    if (owner) { where.push('owner = ?'); params.push(owner) }
    if (sales_type) { where.push('sales_type = ?'); params.push(sales_type) }
    if (revenue_type) { where.push('revenue_type = ?'); params.push(revenue_type) }
    if (sales_status) { where.push('sales_status = ?'); params.push(sales_status) }
    // 回款状态表达式引用成交表专属金额列，只能用于 deal，意向/重点漏斗拼进去会直接 500
    if (payment_status && type === 'deal') { where.push(`${PAYMENT_STATUS_CASE} = ?`); params.push(payment_status) }
    if (keyword) {
      if (isProject) { where.push('(customer_name LIKE ? OR project_owner LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }
      else if (type === 'deal') { where.push('(customer_name LIKE ? OR owner LIKE ? OR partner LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`) }
      else { where.push('(customer_name LIKE ? OR owner LIKE ? OR partner_name LIKE ? OR partner LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`, `%${keyword}%`) }
    }
    const dealCols = type === 'deal' ? `, ${PAYMENT_STATUS_CASE} AS payment_status, ${IS_OVERDUE_CASE} AS is_overdue` : ''
    const sql = `SELECT *${dealCols} FROM ${table}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY updated_at DESC`
    const [rows] = await pool.execute(sql, params)
    // funnel_reference 是补录核对用的内部 JSON，不导出给用户
    const cols = (rows.length ? Object.keys(rows[0]) : Object.keys(labels)).filter(c => c !== 'funnel_reference')
    const header = cols.map(c => labels[c] || c)
    const data = rows.map(r => cols.map(c => (r[c] === null || r[c] === undefined) ? '' : r[c]))
    const ws = xlsx.utils.aoa_to_sheet([header, ...data])
    const wb = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(wb, ws, isProject ? '大项目进展' : meta.label)
    const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' })
    const fname = encodeURIComponent((isProject ? '大项目进展' : meta.label) + '-' + new Date().toISOString().slice(0, 10) + '.xlsx')
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fname}`)
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    await createOperationLog(pool, {
      username: getOperator(req), action: 'export', module: 'sales-four-tables',
      targetName: `${isProject ? '大项目进展' : meta.label} Excel导出`,
      detail: `导出 ${rows.length} 条，筛选=${JSON.stringify({ month, owner, keyword, sales_type, revenue_type, sales_status, payment_status })}，文件=${decodeURIComponent(fname)}`,
      ipAddress: req.ip
    })
    return res.send(buf)
  } catch (e) {
    console.error('销售四表导出失败', e)
    return res.status(500).json({ success: false, message: '导出失败' })
  }
})


// 方案B/D：按 customerId 反查其成交用户记录（销售漏斗·成交阶段，供客户详情下钻）
// 必须注册在 /sales-four-tables/:type 之前，否则会被 :type 路由抢匹配
router.get('/sales-four-tables/by-customer/:customerId', async (req, res) => {
  const { pool } = req.app.locals;
  const { customerId } = req.params;
  try {
    const [rows] = await pool.execute(
      'SELECT id, customer_name, contact, phone, owner, contract_amount, actual_amount, received_amount, unreceived_amount, expected_payment_date, report_month, is_deleted FROM sales_deal_customers WHERE customerId = ? AND is_deleted = 0 ORDER BY created_at DESC',
      [customerId]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('按客户查询成交用户失败:', error);
    res.status(500).json({ success: false, message: '按客户查询成交用户失败' });
  }
});

router.get('/sales-four-tables/:type', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const { type } = req.params;
  const meta = TABLE_META[type];
  if (!meta && type !== 'project') return res.status(400).json({ success: false, message: '未知表类型' });
  try {
    await ensureSchema(pool);
    const { month, visitMonth, owner, keyword, sales_type, revenue_type, sales_status, payment_status, page = 1, pageSize = 20 } = req.query;
    const table = meta ? meta.table : 'sales_project_analysis';
    const conditions = [];
    const params = [];
    conditions.push('is_deleted = 0');
    if (month) { conditions.push('report_month = ?'); params.push(month); }
    if (owner) { conditions.push('owner = ?'); params.push(owner); }
    if (sales_type) { conditions.push('sales_type = ?'); params.push(sales_type); }
    if (revenue_type) { conditions.push('revenue_type = ?'); params.push(revenue_type); }
    if (sales_status) { conditions.push('sales_status = ?'); params.push(sales_status); }
    if (payment_status && type === 'deal') { conditions.push(`${PAYMENT_STATUS_CASE} = ?`); params.push(payment_status); }
    if (keyword) {
      if (type === 'project') {
        conditions.push('(customer_name LIKE ? OR filler LIKE ?)');
        params.push(`%${keyword}%`, `%${keyword}%`);
      } else if (type === 'deal') {
        // 成交表没有 partner_name 列，条件里不能带它，否则关键词搜索直接 500
        conditions.push('(customer_name LIKE ? OR partner LIKE ? OR owner LIKE ?)');
        params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
      } else {
        conditions.push('(customer_name LIKE ? OR partner_name LIKE ? OR partner LIKE ? OR owner LIKE ?)');
        params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
      }
    }
    // 非管理角色仅查看自己
    if (req.salesPerm.isOwnerFilter) {
      conditions.push('created_by = ?');
      params.push(req.salesPerm.username);
    }
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
const { page: pageNum, pageSize: sizeNum, offset } = parsePagination(req.query, { defaultSize: 20 });
    // MySQL 5.7 在 prepared statement 中对 LIMIT/OFFSET 占位符校验严格，这里直接拼接整数
    const dealCols = type === 'deal' ? `, ${PAYMENT_STATUS_CASE} AS payment_status, ${IS_OVERDUE_CASE} AS is_overdue` : '';
    let list, total;
    if (visitMonth) {
      // 按拜访月份查询：只保留该月有拜访记录的行（visit_count > 0），再分页
      // 需先查出满足筛选的全量行、挂上该月条数，过滤掉 0 条后再算 total 与切片
      const [allRows] = await pool.execute(
        `SELECT *${dealCols} FROM ${table} ${where} ORDER BY updated_at DESC`,
        params
      );
      await attachVisitCounts(pool, allRows, visitMonth);
      const hit = allRows.filter(r => Number(r.visit_count || 0) > 0);
      total = hit.length;
      list = hit.slice(offset, offset + sizeNum);
    } else {
      // 未查询（拜访月份=全部）：正常返回所有行，拜访记录列显示真实条数（含 0 条）
      const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM ${table} ${where}`, params);
      total = countRows[0].total;
      const [rows] = await pool.execute(
        `SELECT *${dealCols} FROM ${table} ${where} ORDER BY updated_at DESC LIMIT ${sizeNum} OFFSET ${offset}`,
        params
      );
      await attachVisitCounts(pool, rows, visitMonth);
      list = rows;
    }
    res.json({ success: true, data: { list, total, page: pageNum, pageSize: sizeNum } });
  } catch (error) {
    console.error('查询销售四表失败:', error);
    res.status(500).json({ success: false, message: '查询失败' });
  }
});

// 单条详情
router.get('/sales-four-tables/:type/:id', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const { type, id } = req.params;
  const meta = TABLE_META[type];
  if (!meta && type !== 'project') return res.status(400).json({ success: false, message: '未知表类型' });
  try {
    await ensureSchema(pool);
    const table = meta ? meta.table : 'sales_project_analysis';
    const [rows] = await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '记录不存在' });
    const record = rows[0];
    if (req.salesPerm.isOwnerFilter && record.created_by !== req.salesPerm.username) {
      return res.status(403).json({ success: false, message: '无权限查看' });
    }
    if (type === 'project') {
      const [persons] = await pool.execute('SELECT * FROM sales_project_key_persons WHERE analysis_id = ? ORDER BY id', [id]);
      const [competitors] = await pool.execute('SELECT * FROM sales_project_competitors WHERE analysis_id = ? ORDER BY seq', [id]);
      const [visits] = await pool.execute('SELECT * FROM sales_project_visit_records WHERE analysis_id = ? ORDER BY seq', [id]);
      record.key_persons = persons;
      record.competitors = competitors;
      record.visit_records = visits;
    }
    if (type === 'deal' && meta && meta.table === 'sales_deal_customers') {
      const contract = Number(record.contract_amount || 0);
      const received = Number(record.received_amount || 0);
      record.payment_status = contract <= 0 ? 'norevenue' : received >= contract ? 'full' : received > 0 ? 'partial' : 'unreceived';
      const exp = record.expected_payment_date ? String(record.expected_payment_date) : null;
      record.is_overdue = (Number(record.unreceived_amount || 0) > 0 && exp && exp < new Date().toISOString().slice(0, 10)) ? 1 : 0;
    }
    res.json({ success: true, data: record });
  } catch (error) {
    console.error('查询详情失败:', error);
    res.status(500).json({ success: false, message: '查询失败' });
  }
});

function extractFunnelBody(req, type) {
  const b = req.body;
  return {
    owner: b.owner || cleanOwner(req.user?.username) || '',
    sales_type: b.sales_type || '',
    revenue_type: b.revenue_type || '',
    report_date: parseDate(b.report_date),
    product_type: b.product_type || '',
    partner_name: b.partner_name || '',
    partner: b.partner || '',
    competitor: b.competitor || '',
    customer_name: b.customer_name || '',
    contact: b.contact || '',
    phone: b.phone || '',
    site_count: parseNum(b.site_count),
    monthly_repayment: parseNum(b.monthly_repayment),
    monthly_confidence: b.monthly_confidence || '',
    estimated_total: parseNum(b.estimated_total),
    progress_percent: parseNum(b.progress_percent),
    sales_status: b.sales_status || '',
    estimated_repay_month: b.estimated_repay_month || '',
    opportunity_assessment: b.opportunity_assessment || '',
    success_or_giveup: b.success_or_giveup || '',
    company_support: b.company_support || '',
    remark: b.remark || '',
    report_month: getReportMonth(b.report_date) || b.report_month || '',
  };
}

// 方案A+：漏斗迁入成交时，把漏斗侧的「预计值」留成一条只读参考，
// 供补录弹窗灰色展示核对；这些值绝不自动写入成交金额字段，避免财务数据失真。
// 编辑成交用户时沿用已存参考值，避免补录保存后丢失。
function buildFunnelReference(req) {
  const b = req.body || {};
  const existing = String(b.funnel_reference || '').trim();
  if (existing) return existing;
  const hasFunnel = b.progress_percent !== undefined || b.estimated_total !== undefined ||
    b.monthly_repayment !== undefined || b.estimated_repay_month !== undefined;
  if (!hasFunnel) return '';
  return JSON.stringify({
    estimated_total: parseNum(b.estimated_total),
    monthly_repayment: parseNum(b.monthly_repayment),
    estimated_repay_month: String(b.estimated_repay_month || ''),
    from: req.params?.type || '',
    at: new Date().toISOString().slice(0, 19).replace('T', ' ')
  });
}

function extractDealBody(req) {
  const b = req.body;
  const contractAmount = parseNum(b.contract_amount);
  const receivedAmount = parseNum(b.received_amount);
  return {
    owner: b.owner || cleanOwner(req.user?.username) || '',
    sales_type: b.sales_type || '',
    revenue_type: b.revenue_type || '',
    report_date: parseDate(b.report_date),
    product_type: b.product_type || '',
    partner: b.partner || '',
    customer_name: b.customer_name || '',
    contact: b.contact || '',
    phone: b.phone || '',
    site_count: parseNum(b.site_count),
    contract_amount: contractAmount,
    actual_amount: parseNum(b.actual_amount),
    received_amount: receivedAmount,
    // 方案A+：未回款金额统一由后端按「合同额 − 回款金额」推导，不再取表单手填值
    unreceived_amount: Math.max(0, contractAmount - receivedAmount),
    expected_payment_date: parseDate(b.expected_payment_date),
    remark: b.remark || '',
    report_month: getReportMonth(b.report_date) || b.report_month || '',
    funnel_reference: buildFunnelReference(req),
  };
}

function extractProjectBody(req) {
  const b = req.body;
  return {
    customer_name: b.customer_name || '',
    report_date: parseDate(b.report_date),
    unit_nature: b.unit_nature || '',
    staff_size: b.staff_size || '',
    financial_status: b.financial_status || '',
    network_coverage: b.network_coverage || '',
    server_room: b.server_room || '',
    is_uf_customer: b.is_uf_customer || '',
    informatization_plan: b.informatization_plan || '',
    plan_3_5_years: b.plan_3_5_years || '',
    project_budget: b.project_budget || '',
    other_intro: b.other_intro || '',
    project_start_time: b.project_start_time || '',
    project_owner: b.project_owner || '',
    leader_attention: b.leader_attention || '',
    planned_online_modules: b.planned_online_modules || '',
    is_bidding: b.is_bidding || '',
    expandable_modules: b.expandable_modules || '',
    project_value: b.project_value || '',
    current_progress: b.current_progress || '',
    customer_evaluation: b.customer_evaluation || '',
    our_pros_cons: b.our_pros_cons || '',
    current_difficulties: b.current_difficulties || '',
    pre_support_content: b.pre_support_content || '',
    risk_customer_demand: b.risk_customer_demand || '',
    risk_business_relationship: b.risk_business_relationship || '',
    risk_competitor: b.risk_competitor || '',
    risk_project_online: b.risk_project_online || '',
    action_plan_business: b.action_plan_business || '',
    action_plan_product: b.action_plan_product || '',
    action_plan_solution: b.action_plan_solution || '',
    action_plan_meeting: b.action_plan_meeting || '',
    support_time: b.support_time || '',
    sales_plan: b.sales_plan || '',
    next_plan_arrangement: b.next_plan_arrangement || '',
    filler: b.filler || '',
    report_month: getReportMonth(b.report_date) || b.report_month || '',
  };
}

// 把全局拜访记录镜像到大项目进展的拜访记录子表。
// 三个关键改动：
//   1. 不再先 DELETE 整张子表 —— 原实现按「当前客户名」查，改名后查不到就会把已有镜像全部清空；
//   2. 按等价名集合 + 客户标识查询，改名后仍能带出旧名下的历史拜访；
//   3. 只补缺失行（按来源标识 / 内容去重），天然幂等，重复保存不会新增也不会删除。
async function mirrorVisitsToProject(pool, customerName, analysisId, customerId = null) {
  const names = await resolveVisitNames(pool, customerName);
  const cond = visitNameIn(names, 'customerName');
  const idCond = customerId != null && customerId !== '' ? ' OR customer_id = ?' : '';
  const [visits] = await pool.execute(
    `SELECT id, visitDate, visitContent, nextPlan FROM visit_records
     WHERE (${cond.sql}${idCond}) AND is_deleted = 0 ORDER BY visitDate DESC, id DESC`,
    [...cond.params, ...(customerId != null && customerId !== '' ? [customerId] : [])]
  );
  const [existing] = await pool.execute(
    'SELECT seq, source_visit_id, visit_time, communication_record, next_strategy FROM sales_project_visit_records WHERE analysis_id = ?',
    [analysisId]
  );
  const linkedIds = new Set(existing.map(c => String(c.source_visit_id ?? '')));
  // 历史手工录入的镜像行没有来源标识，按内容比对避免重复补入
  const contentKeys = new Set(existing.map(c =>
    `${String(c.visit_time ?? '')}|${String(c.communication_record ?? '')}|${String(c.next_strategy ?? '')}`
  ));
  let seq = existing.reduce((m, c) => Math.max(m, Number(c.seq) || 0), 0);
  for (const v of visits) {
    if (linkedIds.has(String(v.id))) continue;
    const key = `${String(v.visitDate ?? '')}|${String(v.visitContent ?? '')}|${String(v.nextPlan ?? '')}`;
    if (contentKeys.has(key)) continue;
    await pool.execute(
      'INSERT INTO sales_project_visit_records (analysis_id, seq, visit_time, communication_record, next_strategy, source_visit_id) VALUES (?, ?, ?, ?, ?, ?)',
      [analysisId, ++seq, v.visitDate || '', v.visitContent || '', v.nextPlan || '', v.id]
    );
    linkedIds.add(String(v.id));
    contentKeys.add(key);
  }
}

// 漏斗保存后：按 customer_name 自动带出/同步大项目进展记录 + 拜访记录
// 返回 { analysisId, created, skipped, error }。失败不再吞掉，error 回显给前端。
async function ensureProjectForFunnel(pool, funnelBody, createdBy, customerId = null) {
  const customerName = String(funnelBody.customer_name || '').trim();
  if (!customerName) return { analysisId: null, created: false, skipped: true, error: null };
  try {
    // 方案7：按等价名集合 + 客户标识找已有项目。原实现只按「当前名字精确匹配」，
    // 客户一改名就认为项目不存在，于是另建一个空壳骨架，旧骨架连同拜访记录全部变成孤儿。
    const names = await resolveVisitNames(pool, customerName);
    const cond = visitNameIn(names, 'customer_name');
    const idCond = customerId ? ' OR customer_id = ?' : '';
    const [existing] = await pool.execute(
      `SELECT id, customer_name FROM sales_project_analysis WHERE (${cond.sql}${idCond}) AND is_deleted = 0 ORDER BY id LIMIT 1`,
      [...cond.params, ...(customerId ? [customerId] : [])]
    );
    const resolvedCid = customerId || await resolveCustomerId(pool, customerName, names);
    let analysisId;
    let created = false;
    let nameChanged = false;
    if (existing.length === 0) {
      // 新建：带出客户名/负责人/申报日期/申报月份，其余项目字段留空待用户在「大项目进展」补充
      const cols = ['customer_name', 'report_date', 'project_owner', 'report_month'];
      const vals = [customerName, funnelBody.report_date || null, funnelBody.owner || '', funnelBody.report_month || ''];
      if (resolvedCid) { cols.push('customer_id'); vals.push(resolvedCid); }
      const sql = `INSERT INTO sales_project_analysis (${cols.join(', ')}, created_by) VALUES (${cols.map(() => '?').join(', ')}, ?)`;
      const [r] = await pool.execute(sql, [...vals, createdBy]);
      analysisId = r.insertId;
      created = true;
    } else {
      analysisId = existing[0].id;
      nameChanged = String(existing[0].customer_name || '').trim() !== customerName;
      // 轻量同步漏斗派生字段：仅覆盖项目_owner/report_date/report_month，不触碰项目自身丰富字段；
      // 改名时同步项目名，标识保持不变，不再另建骨架。
      await pool.execute(
        'UPDATE sales_project_analysis SET customer_name = ?, project_owner = COALESCE(NULLIF(?, ""), project_owner), report_date = COALESCE(NULLIF(?, ""), report_date), report_month = COALESCE(NULLIF(?, ""), report_month) WHERE id = ?',
        [customerName, funnelBody.owner || '', funnelBody.report_date || '', funnelBody.report_month || '', analysisId]
      );
      if (resolvedCid) await linkRowCustomerId(pool, 'sales_project_analysis', analysisId, customerName, resolvedCid);
    }
    // 只在新建或改名时补镜像（幂等、只补不删），避免用户手动删掉的镜像行被日常保存反复补回
    if (created || nameChanged) {
      await mirrorVisitsToProject(pool, customerName, analysisId, resolvedCid);
    }
    return { analysisId, created, skipped: false, error: null };
  } catch (e) {
    console.error('同步大项目进展失败:', e);
    return { analysisId: null, created: false, skipped: false, error: e.message };
  }
}

// 销售漏斗 ↔ 客户管理 双向关联 + 成交联动
// 返回 { customerId, skipped, status, error }。失败不再吞掉，error 回显给前端。
async function syncCustomerFromFunnel(pool, { customerName, contact, phone, isDeal, givenUp = false, operator, existingCustomerId = null }) {
  const name = String(customerName || '').trim();
  if (!name) return { customerId: null, skipped: true, status: null, error: null };
  try {
    await ensureCustomerColumns(pool);
    const now = new Date().toISOString().replace('T', ' ').replace('Z', '');
    // 方案7：编辑改名时优先沿用原客户标识，只把客户档案的名字改成新名，
    // 不再按新名另建一份客户档案 —— 从源头消除「改一次名字多一套孤儿数据」。
    let exist = [];
    if (existingCustomerId) {
      const [r] = await pool.execute('SELECT id, name, status, tags FROM customers WHERE id = ? AND is_deleted = 0 LIMIT 1', [existingCustomerId]);
      exist = r;
    }
    if (!exist.length) {
      const [r] = await pool.execute('SELECT id, name, status, tags FROM customers WHERE TRIM(name) = ? AND is_deleted = 0 LIMIT 1', [name]);
      exist = r;
    }
    if (exist.length) {
      const cid = exist[0].id;
      const sets = [];
      const vals = [];
      // 客户档案跟随改名，标识保持不变：拜访记录、四表行都还挂在同一个 id 上
      if (String(exist[0].name || '').trim() !== name) { sets.push('name = ?'); vals.push(name); }
      if (contact) { sets.push('contact = ?'); vals.push(contact); }
      if (phone) { sets.push('phone = ?'); vals.push(phone); }
      // 成交联动：漏斗标记成交时置客户状态为「已成交」（仅置位不回退，避免误改）
      if (isDeal) { sets.push('status = ?'); vals.push(LIFECYCLE.DEAL); }
      const tags = exist[0].tags || '';
      if (!tags.includes('来源:销售漏斗')) { sets.push('tags = ?'); vals.push((tags ? tags + ',' : '') + '来源:销售漏斗'); }
      sets.push('source = ?'); vals.push('销售漏斗');
      vals.push(cid);
      await pool.execute(`UPDATE customers SET ${sets.join(', ')} WHERE id = ?`, vals);
      if (isDeal) {
        await pool.execute(
          'INSERT INTO customer_activities (customerId, content, followUpMethod, followUpTime, createdAt) VALUES (?, ?, ?, ?, ?)',
          [cid, '销售漏斗标记成交', '成交', now, now]
        );
      }
      // 单向联动：四表「成功/放弃」标为放弃 → 客户归档；反过来不自动复活，必须显式点「重新跟进」
      if (givenUp && !isDeal) {
        await archiveCustomerById(pool, { id: cid, reason: '销售四表「成功/放弃」标记为放弃', operator, source: '销售四表' });
      }
      return { customerId: cid, skipped: false, status: isDeal ? LIFECYCLE.DEAL : (givenUp ? LIFECYCLE.ARCHIVED : null), error: null };
    }
    // 同步新建的客户一律进公海：若落私海且负责人为空，前端操作按钮的「公海或负责人=当前用户」
    // 条件永远不成立，该客户会变成谁都认领不了、分配不了、编辑不了的孤儿记录。
    const [result] = await pool.execute(
      'INSERT INTO customers (name, contact, phone, email, address, status, tags, source, pool_status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [name, contact || '', phone || '', '', '', isDeal ? LIFECYCLE.DEAL : LIFECYCLE.ACTIVE, '来源:销售漏斗', '销售漏斗', 'public', now]
    );
    if (isDeal) {
      await pool.execute(
        'INSERT INTO customer_activities (customerId, content, followUpMethod, followUpTime, createdAt) VALUES (?, ?, ?, ?, ?)',
        [result.insertId, '销售漏斗标记成交', '成交', now, now]
      );
    } else if (givenUp) {
      await archiveCustomerById(pool, { id: result.insertId, reason: '销售四表「成功/放弃」标记为放弃', operator, source: '销售四表' });
    }
    return { customerId: result.insertId, skipped: false, status: isDeal ? LIFECYCLE.DEAL : (givenUp ? LIFECYCLE.ARCHIVED : LIFECYCLE.ACTIVE), error: null };
  } catch (e) {
    console.error('同步客户档案失败(不影响销售主流程):', e);
    return { customerId: null, skipped: false, status: null, error: e.message };
  }
}

// 方案B：将同步得到的客户ID回写到成交用户记录（销售四表↔客户 双向绑定）
// 仅对 sales_deal_customers 生效；其余漏斗表无该列，安全跳过
async function linkCustomerToDeal(pool, { table, recordId, customerId }) {
  if (!customerId || table !== 'sales_deal_customers') return;
  try {
    await pool.execute('UPDATE sales_deal_customers SET customerId = ? WHERE id = ?', [customerId, recordId]);
  } catch (e) {
    console.error('[linkCustomerToDeal] 回写成交用户 customerId 失败:', e.message);
  }
}

async function insertVersion(pool, tableType, recordId, data, createdBy) {
  try {
    const [max] = await pool.execute(
      'SELECT COALESCE(MAX(version), 0) AS v FROM sales_table_versions WHERE table_type = ? AND record_id = ?',
      [tableType, recordId]
    );
    const version = (max[0].v || 0) + 1;
    await pool.execute(
      'INSERT INTO sales_table_versions (table_type, record_id, version, data_json, created_by) VALUES (?, ?, ?, ?, ?)',
      [tableType, recordId, version, JSON.stringify(data), createdBy]
    );
    // 硬上限：每记录最多保留 50 版，超出按 version 升序删除最旧，防止 sales_table_versions 失控膨胀
    const HARD_CAP = 50;
    const [cnt] = await pool.execute(
      'SELECT COUNT(*) AS c FROM sales_table_versions WHERE table_type = ? AND record_id = ?',
      [tableType, recordId]
    );
    if (cnt[0].c > HARD_CAP) {
      const exceed = cnt[0].c - HARD_CAP;
      await pool.execute(
        'DELETE FROM sales_table_versions WHERE table_type = ? AND record_id = ? ORDER BY version ASC LIMIT ?',
        [tableType, recordId, exceed]
      );
    }
  } catch (error) {
    console.error('版本快照失败:', error);
  }
}

// 清理版本快照：保留每记录最新的 keep 版（默认 20），删除更早的。可按 tableType/recordId 收敛范围。
async function cleanupVersions(pool, { keep = 20, tableType = null, recordId = null } = {}) {
  const where = [];
  const params = [];
  if (tableType) { where.push('table_type = ?'); params.push(tableType); }
  if (recordId != null) { where.push('record_id = ?'); params.push(recordId); }
  const cond = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const [groups] = await pool.execute(
    `SELECT table_type, record_id, COUNT(*) AS cnt, MAX(version) AS maxv FROM sales_table_versions ${cond} GROUP BY table_type, record_id`,
    params
  );
  let totalDeleted = 0;
  for (const g of groups) {
    const excess = g.cnt - keep;
    if (excess <= 0) continue;
    const threshold = g.maxv - keep; // 保留 version > threshold 的 keep 条
    const [r] = await pool.execute(
      'DELETE FROM sales_table_versions WHERE table_type = ? AND record_id = ? AND version <= ?',
      [g.table_type, g.record_id, threshold]
    );
    totalDeleted += r.affectedRows;
  }
  return { totalDeleted, groups: groups.length };
}

// 新增
router.post('/sales-four-tables/:type', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { type } = req.params;
  const meta = TABLE_META[type];
  if (!meta && type !== 'project') return res.status(400).json({ success: false, message: '未知表类型' });
  try {
    await ensureSchema(pool);
    const createdBy = cleanOwner(req.user?.username);
    let table, body, columns, values, params;
    let destType = type;
    if (type === 'project') {
      table = 'sales_project_analysis';
      body = extractProjectBody(req);
    } else if (type === 'deal') {
      table = meta.table;
      body = extractDealBody(req);
    } else {
      // 意向/重点漏斗：按进展百分比自动归属到对应表（10-40%意向 / 41-99%重点 / 100%成交）
      const progress = parseNum(req.body.progress_percent);
      destType = destTypeByProgress(progress);
      if (destType === 'deal') {
        table = 'sales_deal_customers';
        body = extractDealBody(req);
      } else {
        table = TABLE_META[destType].table;
        body = extractFunnelBody(req, destType);
      }
    }
assertSafeColumns(body);
columns = Object.keys(body);
values = columns.map(() => '?');
    params = Object.values(body);
    const sql = `INSERT INTO ${table} (${columns.join(', ')}, created_by) VALUES (${values.join(', ')}, ?)`;
    const [result] = await pool.execute(sql, [...params, createdBy]);
    const recordId = result.insertId;
    await insertVersion(pool, destType, recordId, { ...body, created_by: createdBy }, createdBy);

    // 大项目进展骨架只由「实际归属为重点/成交」的漏斗带出；四类表统一单向同步到客户管理。
    // 判定用实际归属 destType 而非网址表类型：漏斗会按进展百分比自动迁移，只有迁移结果才算数，
    // 这样成交用户始终会带出骨架，跨表迁移进重点/成交时也不会漏建。
    const sync = { project: null, customer: null };
    if (destType === 'key' || destType === 'deal') {
      sync.project = await ensureProjectForFunnel(pool, body, createdBy);
    }
    if (type === 'intention' || type === 'key' || type === 'deal' || type === 'project') {
      sync.customer = await syncCustomerFromFunnel(pool, {
        customerName: body.customer_name,
        contact: body.contact || '',
        phone: body.phone || '',
        isDeal: destType === 'deal',
        givenUp: String(body.success_or_giveup || '').includes('放弃'),
        operator: createdBy
      });
    }

    // 方案B：回写成交用户 customerId（销售四表↔客户 双向绑定）
    await linkCustomerToDeal(pool, { table, recordId, customerId: sync.customer?.customerId });
    // 方案7：新增行同样落稳定客户标识，后续改名不再影响关联
    await linkRowCustomerId(pool, table, recordId, body.customer_name, sync.customer?.customerId);

    // 大项目子表
    if (type === 'project') {
      const { key_persons = [], competitors = [], visit_records = [] } = req.body;
      for (const p of key_persons) {
        await pool.execute(
          'INSERT INTO sales_project_key_persons (analysis_id, role_type, position, name, phone, office, support_level, influenced_by, can_influence, focus, relationship, personal_hobby) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [recordId, p.role_type || '', p.position || '', p.name || '', p.phone || '', p.office || '', p.support_level || '', p.influenced_by || '', p.can_influence || '', p.focus || '', p.relationship || '', p.personal_hobby || '']
        );
      }
      let seq = 1;
      for (const c of competitors) {
        await pool.execute(
          'INSERT INTO sales_project_competitors (analysis_id, seq, name, recognition, price, relationship, advantage, disadvantage) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [recordId, seq++, c.name || '', c.recognition || '', c.price || '', c.relationship || '', c.advantage || '', c.disadvantage || '']
        );
      }
      seq = 1;
      for (const v of visit_records) {
        await pool.execute(
          'INSERT INTO sales_project_visit_records (analysis_id, seq, visit_time, communication_record, next_strategy) VALUES (?, ?, ?, ?, ?)',
          [recordId, seq++, v.visit_time || '', v.communication_record || '', v.next_strategy || '']
        );
      }
    }

    createOperationLog(pool, { username: getOperator(req), action: 'create', module: 'sales-four-tables', targetId: recordId, targetName: `${type} 数据`, detail: `创建${type}记录`, afterValue: { 客户名称: body.customer_name ?? null, 表类型: type, 归属类型: destType, 记录ID: recordId } });
    res.json({ success: true, message: '创建成功', data: { id: recordId, destType, sync } });
  } catch (error) {
    console.error('创建销售数据失败:', error);
    res.status(500).json({ success: false, message: '创建失败' });
  }
});

// 更新
router.put('/sales-four-tables/:type/:id', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { type, id } = req.params;
  const meta = TABLE_META[type];
  if (!meta && type !== 'project') return res.status(400).json({ success: false, message: '未知表类型' });
  try {
    await ensureSchema(pool);
    const createdBy = cleanOwner(req.user?.username);
    let table, body;
    if (type === 'project') {
      table = 'sales_project_analysis';
      body = extractProjectBody(req);
    } else if (type === 'deal') {
      table = meta.table;
      body = extractDealBody(req);
    } else {
      table = meta.table;
      body = extractFunnelBody(req, type);
    }
    const [check] = await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [id]);
    if (check.length === 0) return res.status(404).json({ success: false, message: '记录不存在' });

    // 改了「客户名单」：立即登记旧名↔新名等价关系，且必须放在下面的项目/客户同步之前，
    // 这样本次保存触发的拜访镜像就能沿着等价名带出旧名下的历史拜访，不会生成空壳项目。
    const oldCustomerName = String(check[0].customer_name || '').trim();
    const newCustomerName = String(body.customer_name || '').trim();
    // 客户标识是稳定锚点：改名时沿用同一个 id，拜访记录与客户档案都不会另起炉灶
    const oldCustomerId = rowCustomerId(check[0]);
    if (oldCustomerName && newCustomerName && oldCustomerName !== newCustomerName) {
      await recordVisitRename(pool, oldCustomerName, newCustomerName);
    }

    // 意向/重点漏斗：按进展百分比重新归属到对应表
    let destType = type;
    let recordId = parseInt(id);
    if ((type === 'intention' || type === 'key') && req.body.progress_percent !== undefined) {
      destType = destTypeByProgress(parseNum(req.body.progress_percent));
    }

    // 大项目进展骨架只由「实际归属为重点/成交」的漏斗带出；四类表统一单向同步到客户管理。
    // 判定用实际归属 destType 而非网址表类型：漏斗会按进展百分比自动迁移，只有迁移结果才算数，
    // 这样成交用户始终会带出骨架，跨表迁移进重点/成交时也不会漏建。
    const sync = { project: null, customer: null };
    if (destType === 'key' || destType === 'deal') {
      sync.project = await ensureProjectForFunnel(pool, body, createdBy, oldCustomerId);
    }
    if (type === 'intention' || type === 'key' || type === 'deal' || type === 'project') {
      sync.customer = await syncCustomerFromFunnel(pool, {
        customerName: body.customer_name,
        contact: body.contact || '',
        phone: body.phone || '',
        isDeal: destType === 'deal',
        givenUp: String(body.success_or_giveup || '').includes('放弃'),
        operator: createdBy,
        existingCustomerId: oldCustomerId
      });
    }

    await linkCustomerToDeal(pool, { table, recordId, customerId: sync.customer?.customerId });
    // 回写稳定标识：即使客户之后改名，列表统计与拜访弹窗仍按 id 找到历史拜访
    await linkRowCustomerId(pool, table, recordId, newCustomerName, sync.customer?.customerId || oldCustomerId);

    if (destType !== type) {
      // 迁移到目标表
      const destTable = destType === 'deal' ? 'sales_deal_customers' : TABLE_META[destType].table;
      const destBody = destType === 'deal' ? extractDealBody(req) : extractFunnelBody(req, destType);
      const destColumns = Object.keys(destBody);
      const destValues = destColumns.map(() => '?');
      const originalCreator = check[0].created_by || createdBy;
      const insertSql = `INSERT INTO ${destTable} (${destColumns.join(', ')}, created_by) VALUES (${destValues.join(', ')}, ?)`;
      const [insertResult] = await pool.execute(insertSql, [...Object.values(destBody), originalCreator]);
      recordId = insertResult.insertId;
      await linkCustomerToDeal(pool, { table: destTable, recordId, customerId: sync.customer?.customerId });
      await linkRowCustomerId(pool, destTable, recordId, newCustomerName, sync.customer?.customerId || oldCustomerId);

      // 迁移历史版本快照到新记录
      await pool.execute(
        'UPDATE sales_table_versions SET table_type = ?, record_id = ? WHERE table_type = ? AND record_id = ?',
        [destType, recordId, type, id]
      );
      // 追加当前状态版本
      await insertVersion(pool, destType, recordId, { ...destBody, id: recordId, created_by: originalCreator }, createdBy);
      // 软删除原表记录
      await pool.execute(`UPDATE ${table} SET is_deleted = 1 WHERE id = ?`, [id]);

      createOperationLog(pool, { username: getOperator(req), action: 'update', module: 'sales-four-tables', targetId: recordId, targetName: `${type} 数据`, detail: `更新${type}记录并迁移到${destType}(原id=${id})`, beforeValue: { 客户名称: check[0].customer_name ?? null, 负责人: check[0].owner ?? null, 表类型: type }, afterValue: { 客户名称: body.customer_name ?? null, 负责人: body.owner ?? null, 表类型: destType, 记录ID: recordId } });
      return res.json({ success: true, message: '更新成功', data: { id: recordId, destType, sync } });
    }

    assertSafeColumns(body);
const sets = Object.keys(body).map(k => `${k} = ?`).join(', ');
    const params = [...Object.values(body), id];
    await pool.execute(`UPDATE ${table} SET ${sets} WHERE id = ?`, params);
    await insertVersion(pool, type, id, { ...body, created_by: check[0].created_by }, createdBy);

    if (type === 'project') {
      // 子表全量替换必须由前端显式声明（只有详情接口真的加载成功才带 replace_children=true）。
      // 原实现无条件 DELETE 三张子表再按请求体重建：详情接口因权限返回 403 时，
      // 前端回退成只含列表行的空表单，一次保存就把客户的拜访记录物理删除。
      // 这里加护栏：没带标记就完全不碰子表，宁可少改也不能丢历史数据。
      const replaceChildren = req.body.replace_children === true;
      if (!replaceChildren) {
        console.warn(`[sales-four-tables] 项目 ${id} 保存未带 replace_children，跳过子表同步以保护已有数据`);
      } else {
        const { key_persons = [], competitors = [], visit_records = [] } = req.body;
        await pool.execute('DELETE FROM sales_project_key_persons WHERE analysis_id = ?', [id]);
        await pool.execute('DELETE FROM sales_project_competitors WHERE analysis_id = ?', [id]);
        await pool.execute('DELETE FROM sales_project_visit_records WHERE analysis_id = ?', [id]);
        for (const p of key_persons) {
          await pool.execute(
            'INSERT INTO sales_project_key_persons (analysis_id, role_type, position, name, phone, office, support_level, influenced_by, can_influence, focus, relationship, personal_hobby) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, p.role_type || '', p.position || '', p.name || '', p.phone || '', p.office || '', p.support_level || '', p.influenced_by || '', p.can_influence || '', p.focus || '', p.relationship || '', p.personal_hobby || '']
          );
        }
        let seq = 1;
        for (const c of competitors) {
          await pool.execute(
            'INSERT INTO sales_project_competitors (analysis_id, seq, name, recognition, price, relationship, advantage, disadvantage) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [id, seq++, c.name || '', c.recognition || '', c.price || '', c.relationship || '', c.advantage || '', c.disadvantage || '']
          );
        }
        seq = 1;
        for (const v of visit_records) {
          // 保留来源标识：否则重建后的镜像行在删除全局拜访记录时无法被精确定位
          await pool.execute(
            'INSERT INTO sales_project_visit_records (analysis_id, seq, visit_time, communication_record, next_strategy, source_visit_id) VALUES (?, ?, ?, ?, ?, ?)',
            [id, seq++, v.visit_time || '', v.communication_record || '', v.next_strategy || '', v.source_visit_id || null]
          );
        }
      }
    }

    createOperationLog(pool, { username: getOperator(req), action: 'update', module: 'sales-four-tables', targetId: id, targetName: `${type} 数据`, detail: `更新${type}记录(id=${id})`, beforeValue: { 客户名称: check[0].customer_name ?? null, 负责人: check[0].owner ?? null, 表类型: type }, afterValue: { 客户名称: body.customer_name ?? null, 负责人: body.owner ?? null, 表类型: type } });
    res.json({ success: true, message: '更新成功', data: { id: parseInt(id), destType, sync } });
  } catch (error) {
    console.error('更新销售数据失败:', error);
    res.status(500).json({ success: false, message: '更新失败' });
  }
});

// 删除
router.delete('/sales-four-tables/:type/:id', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { type, id } = req.params;
  const meta = TABLE_META[type];
  if (!meta && type !== 'project') return res.status(400).json({ success: false, message: '未知表类型' });
  try {
    await ensureSchema(pool);
    const table = meta ? meta.table : 'sales_project_analysis';
    // 回收站登记：删前抓主记录整行 + 项目子表整组（子表随后会被物理删除）
    const recycleModule = { intention: 'sales-intention', key: 'sales-key', deal: 'sales-deal', project: 'sales-project' }[type];
    const snap = await captureSnapshot(pool, resolveModule(recycleModule), id);
    const __auditBefore = await getRecordBefore(pool, table, id);
    await pool.execute(`UPDATE ${table} SET is_deleted = 1 WHERE id = ?`, [id]);
    if (type === 'project') {
      await pool.execute('DELETE FROM sales_project_key_persons WHERE analysis_id = ?', [id]);
      await pool.execute('DELETE FROM sales_project_competitors WHERE analysis_id = ?', [id]);
      await pool.execute('DELETE FROM sales_project_visit_records WHERE analysis_id = ?', [id]);
    }
    await recordDeletion(pool, req, { module: recycleModule, recordId: id, snapshot: snap });
    createOperationLog(pool, { username: getOperator(req), action: 'soft_delete', module: 'sales-four-tables', targetId: id, targetName: `${type} 数据`, detail: `软删除${type}记录(id=${id})`, beforeValue: __auditBefore, afterValue: null });
    res.json({ success: true, message: '删除成功' });
  } catch (error) {
    console.error('删除销售数据失败:', error);
    res.status(500).json({ success: false, message: '删除失败' });
  }
});

// 负责人转交（单条）：将某条销售记录的负责人变更为 newOwner，并写入操作日志（含原→新、原因）
router.post('/sales-four-tables/:type/:id/transfer', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { type, id } = req.params;
  const meta = TABLE_META[type];
  if (!meta && type !== 'project') return res.status(400).json({ success: false, message: '未知表类型' });
  const { newOwner, reason } = req.body || {};
  if (!newOwner || !String(newOwner).trim()) return res.status(400).json({ success: false, message: '请填写新负责人' });
  try {
    await ensureSchema(pool);
    const table = meta ? meta.table : 'sales_project_analysis';
    const [rows] = await pool.execute(`SELECT id, owner, customer_name FROM ${table} WHERE id = ?`, [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '记录不存在' });
    const oldOwner = rows[0].owner || '';
    const target = cleanOwner(newOwner);
    if (oldOwner === target) return res.json({ success: true, message: '负责人未变化', data: { owner: oldOwner } });
    await pool.execute(`UPDATE ${table} SET owner = ? WHERE id = ?`, [target, id]);
    createOperationLog(pool, {
      username: getOperator(req), action: 'transfer', module: 'sales-four-tables', targetId: parseInt(id),
      targetName: `${type} ${rows[0].customer_name || ''}`,
      detail: `负责人转交：${oldOwner || '(空)'} → ${target}；原因：${reason || '(未填写)'}`,
      beforeValue: { owner: oldOwner }, afterValue: { owner: target }
    });
    res.json({ success: true, message: '已转交', data: { owner: target, oldOwner } });
  } catch (error) {
    console.error('负责人转交失败:', error);
    res.status(500).json({ success: false, message: '转交失败' });
  }
});

// 批量转交（离职交接）：将某负责人的全部销售记录（意向/重点/成交/大项目）统一转交给新负责人
router.post('/sales-four-tables/batch-transfer', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { oldOwner, newOwner, reason } = req.body || {};
  if (!oldOwner || !String(oldOwner).trim()) return res.status(400).json({ success: false, message: '请填写原负责人' });
  if (!newOwner || !String(newOwner).trim()) return res.status(400).json({ success: false, message: '请填写新负责人' });
  try {
    await ensureSchema(pool);
    const from = cleanOwner(oldOwner);
    const to = cleanOwner(newOwner);
    if (from === to) return res.json({ success: true, message: '原负责人与新负责人相同', data: { total: 0 } });
    const tables = [
      { type: 'intention', table: 'sales_intention_funnel' },
      { type: 'key', table: 'sales_key_funnel' },
      { type: 'deal', table: 'sales_deal_customers' },
      { type: 'project', table: 'sales_project_analysis' }
    ];
    let total = 0;
    const perTable = {};
    for (const t of tables) {
      const [r] = await pool.execute(`UPDATE ${t.table} SET owner = ? WHERE owner = ?`, [to, from]);
      perTable[t.type] = r.affectedRows;
      total += r.affectedRows;
    }
    createOperationLog(pool, {
      username: getOperator(req), action: 'batch_transfer', module: 'sales-four-tables', targetId: null,
      targetName: '离职/交接批量转交',
      detail: `将 ${from} 的全部销售记录负责人转交给 ${to}；原因：${reason || '(未填写)'}；共 ${total} 条（意向${perTable.intention}/重点${perTable.key}/成交${perTable.deal}/大项目${perTable.project}）`,
      beforeValue: { owner: from }, afterValue: { owner: to }
    });
    res.json({ success: true, message: `已转交 ${total} 条记录`, data: { total, perTable } });
  } catch (error) {
    console.error('批量转交失败:', error);
    res.status(500).json({ success: false, message: '批量转交失败' });
  }
});

// 负责人变更历史（单条记录）：返回该记录的 transfer 操作日志，供详情页时间线展示
router.get('/sales-four-tables/:type/:id/owner-history', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const { type, id } = req.params;
  try {
    await ensureSchema(pool);
    const [rows] = await pool.execute(
      `SELECT id, username, action, detail, createdAt FROM operation_logs
       WHERE module = 'sales-four-tables' AND action = 'transfer'
         AND targetId = ? AND targetName LIKE ?
       ORDER BY createdAt DESC, id DESC`,
      [parseInt(id), `${type}%`]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('查询负责人变更历史失败:', error);
    res.status(500).json({ success: false, message: '查询失败' });
  }
});

// 成交项目关联子记录类型配置（服务记录 / 后续购买记录 / 售后运维工单）
const DEAL_SUB_KINDS = {
  service: { table: 'sales_deal_service_records', label: '服务记录', fields: ['service_date', 'service_type', 'content', 'handler'] },
  purchase: { table: 'sales_deal_purchase_records', label: '后续购买记录', fields: ['purchase_date', 'product', 'amount', 'remark'] },
  aftersales: { table: 'sales_deal_aftersales_records', label: '售后运维工单', fields: ['title', 'ticket_type', 'status', 'content', 'handler'] }
};

// 方案E 配套：单条成交用户详情（供 DealDetailDialog 基本信息区加载，含 closing_project_id 转正标记）
router.get('/sales-four-tables/deal/:id', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  try {
    await ensureSchema(pool);
    const [rows] = await pool.execute('SELECT * FROM sales_deal_customers WHERE id = ? AND is_deleted = 0', [id]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: '成交用户不存在' });
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('查询成交用户详情失败:', error);
    res.status(500).json({ success: false, message: '查询成交用户详情失败' });
  }
});

// 方案E：成交用户一键转正为成交项目（原子事务：生成 closing_projects + 回绑 customerId + 标记 closing_project_id）
router.post('/sales-four-tables/deal/:id/convert-to-project', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { name, customerId, price, dealTime, status, description } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ success: false, message: '项目名称不能为空' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [dealRows] = await conn.execute('SELECT * FROM sales_deal_customers WHERE id = ? AND is_deleted = 0', [id]);
    if (dealRows.length === 0) { await conn.rollback(); return res.status(404).json({ success: false, message: '成交用户不存在' }); }
    const deal = dealRows[0];
    if (deal.closing_project_id) {
      await conn.rollback();
      return res.status(400).json({ success: false, message: '该成交用户已转为成交项目', data: { closingProjectId: deal.closing_project_id } });
    }
    const todayStr = () => new Date().toISOString().split('T')[0];
    const fmtDate = (s) => (s ? new Date(s).toISOString().split('T')[0] : null);
    const formattedDealTime = fmtDate(dealTime) || todayStr();
    const applicant = deal.owner || deal.customer_name || '';
    const finalCustomerId = customerId != null ? customerId : (deal.customerId != null ? deal.customerId : null);
    const insertSql = `INSERT INTO closing_projects
      (name, description, status, startDate, dealTime, price, serviceEndTime, nextYearFeeStatus, contractFeeStatus, remainingAmount, provinceId, cityId, countyId, customerId, applicant, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const [ins] = await conn.execute(insertSql, [
      String(name).trim(), description ?? '', status || '进行中', formattedDealTime, formattedDealTime, price || 0,
      formattedDealTime, '待定', '未结', 0, null, null, null, finalCustomerId, applicant,
      new Date().toISOString().replace('T', ' ').replace('Z', '')
    ]);
    const closingProjectId = ins.insertId;
    await conn.execute('UPDATE sales_deal_customers SET customerId = ?, closing_project_id = ? WHERE id = ?', [finalCustomerId, closingProjectId, id]);
    await conn.commit();
    try {
      await createOperationLog(pool, {
        username: getOperator(req), action: 'convert', module: 'sales-four-tables',
        targetId: closingProjectId, targetName: `成交用户转正: ${deal.customer_name || ''} → 成交项目"${String(name).trim()}"`,
        beforeValue: { 客户名称: deal.customer_name ?? null, 负责人: deal.owner ?? null, 成交用户ID: id },
        afterValue: { 项目名称: String(name).trim(), 项目ID: closingProjectId, 客户ID: finalCustomerId ?? null }
      });
    } catch (e) { /* 操作日志失败不影响主流程 */ }
    res.json({ success: true, message: '已转为成交项目', data: { closingProjectId } });
  } catch (error) {
    await conn.rollback();
    console.error('成交用户转正失败:', error);
    res.status(500).json({ success: false, message: '转正失败' });
  } finally {
    conn.release();
  }
});

// 子记录列表
router.get('/sales-four-tables/deal/:id/sub-records', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { kind } = req.query;
  const conf = DEAL_SUB_KINDS[kind];
  if (!conf) return res.status(400).json({ success: false, message: '未知子记录类型' });
  try {
    await ensureSchema(pool);
    const [rows] = await pool.execute(`SELECT * FROM ${conf.table} WHERE deal_id = ? ORDER BY created_at DESC, id DESC`, [id]);
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('查询子记录失败:', error);
    res.status(500).json({ success: false, message: '查询失败' });
  }
});

// 新增子记录
router.post('/sales-four-tables/deal/:id/sub-records', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { id } = req.params;
  const { kind } = req.body || {};
  const conf = DEAL_SUB_KINDS[kind];
  if (!conf) return res.status(400).json({ success: false, message: '未知子记录类型' });
  try {
    await ensureSchema(pool);
    const vals = conf.fields.map((f) => req.body[f] ?? '');
    const sql = `INSERT INTO ${conf.table} (${conf.fields.join(', ')}, deal_id, created_at) VALUES (${conf.fields.map(() => '?').join(', ')}, ?, NOW())`;
    const [r] = await pool.execute(sql, [...vals, id]);
    createOperationLog(pool, { username: getOperator(req), action: 'create', module: 'sales-deal-sub', targetId: r.insertId, targetName: conf.label, detail: `新增${conf.label}(deal=${id})`, afterValue: { 记录ID: r.insertId, 成交ID: id, 明细: conf.fields.map((f) => `${f}=${req.body[f] ?? ''}`).join('; ') } });
    res.json({ success: true, message: '已添加', data: { id: r.insertId } });
  } catch (error) {
    console.error('新增子记录失败:', error);
    res.status(500).json({ success: false, message: '新增失败' });
  }
});

// 修改子记录
router.put('/sales-four-tables/deal/:id/sub-records/:rid', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { id, rid } = req.params;
  const { kind } = req.body || {};
  const conf = DEAL_SUB_KINDS[kind];
  if (!conf) return res.status(400).json({ success: false, message: '未知子记录类型' });
  try {
    await ensureSchema(pool);
    const sets = conf.fields.map((f) => `${f} = ?`).join(', ');
    const vals = conf.fields.map((f) => req.body[f] ?? '');
    const __auditBefore = await getRecordBefore(pool, conf.table, rid);
    await pool.execute(`UPDATE ${conf.table} SET ${sets} WHERE id = ? AND deal_id = ?`, [...vals, rid, id]);
    createOperationLog(pool, { username: getOperator(req), action: 'update', module: 'sales-deal-sub', targetId: parseInt(rid), targetName: conf.label, detail: `更新${conf.label}(deal=${id})`, beforeValue: __auditBefore, afterValue: { 记录ID: parseInt(rid), 成交ID: id, 明细: conf.fields.map((f) => `${f}=${req.body[f] ?? ''}`).join('; ') } });
    res.json({ success: true, message: '已更新' });
  } catch (error) {
    console.error('更新子记录失败:', error);
    res.status(500).json({ success: false, message: '更新失败' });
  }
});

// 删除子记录
router.delete('/sales-four-tables/deal/:id/sub-records/:rid', requireSalesWriter, async (req, res) => {
  const { pool } = req.app.locals;
  const { id, rid } = req.params;
  const { kind } = req.query;
  const conf = DEAL_SUB_KINDS[kind];
    if (!conf) return res.status(400).json({ success: false, message: '未知子记录类型' });
  try {
    await ensureSchema(pool);
    const subMeta = resolveModule('sales-deal-sub', {
      table: conf.table, label: conf.label, title: 'id', mode: 'reinsert', soft: false, children: []
    });
    const snap = await captureSnapshot(pool, subMeta, rid);
    const __auditBefore = await getRecordBefore(pool, conf.table, rid);
    await pool.execute(`DELETE FROM ${conf.table} WHERE id = ? AND deal_id = ?`, [rid, id]);
    await recordDeletion(pool, req, {
      module: 'sales-deal-sub', recordId: rid, snapshot: snap,
      overrides: { table: conf.table, label: conf.label, title: 'id', mode: 'reinsert', soft: false, children: [] }
    });
    createOperationLog(pool, { username: getOperator(req), action: 'delete', module: 'sales-deal-sub', targetId: parseInt(rid), targetName: conf.label, detail: `删除${conf.label}(deal=${id})`, beforeValue: __auditBefore, afterValue: null });
    res.json({ success: true, message: '已删除' });
  } catch (error) {
    console.error('删除子记录失败:', error);
    res.status(500).json({ success: false, message: '删除失败' });
  }
});

// 版本列表
router.get('/sales-four-tables/:type/:id/versions', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const { type, id } = req.params;
  try {
    await ensureSchema(pool);
    let [rows] = await pool.execute(
      'SELECT id, version, created_by, created_at FROM sales_table_versions WHERE table_type = ? AND record_id = ? ORDER BY version DESC',
      [type, id]
    );
    // 无版本快照时自动补一个初始版本（从当前记录行生成），保证「新增/上传都有版本信息」
    if (rows.length === 0) {
      const table = type === 'project' ? 'sales_project_analysis' : (TABLE_META[type] ? TABLE_META[type].table : null);
      if (table) {
        const [[rec]] = await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [id]);
        if (rec) {
          await insertVersion(pool, type, parseInt(id), rec, rec.created_by || '系统');
          [rows] = await pool.execute(
            'SELECT id, version, created_by, created_at FROM sales_table_versions WHERE table_type = ? AND record_id = ? ORDER BY version DESC',
            [type, id]
          );
        }
      }
    }
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('获取版本失败:', error);
    res.status(500).json({ success: false, message: '获取版本失败' });
  }
});

// diff 对比：支持 mode=chain（每次提交与上一版链式差异）与显式 oldVersion/newVersion 任意两版对比
router.get('/sales-four-tables/:type/:id/diff', requireSalesView, async (req, res) => {
  const { pool } = req.app.locals;
  const { type, id } = req.params;
  const { oldVersion, newVersion, mode } = req.query;
  try {
    await ensureSchema(pool);
    const [rows] = await pool.execute(
      'SELECT version, data_json, created_by, created_at FROM sales_table_versions WHERE table_type = ? AND record_id = ? ORDER BY version ASC',
      [type, id]
    );
    if (rows.length === 0) return res.json({ success: true, data: [], chain: [] });
    const versionsData = rows.map(r => ({
      version: r.version,
      created_by: r.created_by,
      created_at: r.created_at,
      data: safeParseJSON(r.data_json)
    }));

    // 链式对比：返回每个版本相对上一版的差异（覆盖每一次提交）
    if (mode === 'chain') {
      const chain = [];
      for (let i = 0; i < versionsData.length; i++) {
        const cur = versionsData[i];
        const prev = i > 0 ? versionsData[i - 1] : null;
        const changes = prev ? buildDiff(prev.data, cur.data, type) : [];
        chain.push({
          version: cur.version,
          created_by: cur.created_by,
          created_at: cur.created_at,
          prevVersion: prev ? prev.version : null,
          changedCount: changes.length,
          changes
        });
      }
      return res.json({ success: true, chain });
    }

    // 显式两版对比：oldVersion → 旧值，newVersion → 新值（方向由调用方决定）
    let a, b;
    if (oldVersion != null && newVersion != null) {
      const pick = (v) => versionsData.find(x => x.version === parseInt(v));
      a = pick(oldVersion);
      b = pick(newVersion);
      if (!a || !b) return res.json({ success: true, data: [] });
    } else {
      // 默认：最新两版（次新为旧值，最新为新值）
      if (versionsData.length < 2) return res.json({ success: true, data: [] });
      a = versionsData[versionsData.length - 2];
      b = versionsData[versionsData.length - 1];
    }
    const data = buildDiff(a.data, b.data, type);
    res.json({ success: true, data });
  } catch (error) {
    console.error('diff 失败:', error);
    res.status(500).json({ success: false, message: '对比失败' });
  }
});

// Excel 导入
router.post('/sales-four-tables/:type/import', requireSalesWriter, upload.single('file'), async (req, res) => {
  const { pool } = req.app.locals;
  const { type } = req.params;
  const meta = TABLE_META[type];
  if (!meta && type !== 'project') return res.status(400).json({ success: false, message: '该类型暂不支持导入' });
  if (!req.file) return res.status(400).json({ success: false, message: '请上传 Excel 文件' });
  try {
    await ensureSchema(pool);
    // 导入去重：一次性载入四表已有记录的业务指纹，避免重复文件/重复行再次入库
    const existingFingerprints = await loadExistingFingerprints(pool, type);
    // 日期保留 Excel 序列号，由 parseDate 按 1900 日期系统还原，避免时区导致入库少一天
    const workbook = xlsx.readFile(req.file.path, { cellDates: false });
    const createdBy = cleanOwner(req.user?.username);
    const headersRef = type === 'project' ? PROJECT_IMPORT_HEADERS : meta.headers;
    let imported = 0;
    let skipped = 0;
    let duplicated = 0;
    let projectCreated = 0;
    let projectSynced = 0;
    const errors = [];
    const destTypeNote = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const raw = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '' });
      // 查找表头行（历史模板列名先归一化，避免「代理类型」等别名导致整表漏识别）
      let headerIdx = -1;
      for (let i = 0; i < Math.min(10, raw.length); i++) {
        const row = raw[i].map(c => String(c).trim());
        // 大项目进展表头字段多（36 列），放宽匹配：只需含「客户名称」「申报日期」即可识别；
        // 漏斗/成交仍要求表头全匹配（与既有模板一致）
        const matched = type === 'project'
          ? (row.includes('客户名称') && row.includes('申报日期'))
          : headersRef.every(h => row.map(normalizeHeader).includes(h));
        if (matched) { headerIdx = i; break; }
      }
      if (headerIdx === -1) {
        const firstRow = (raw[0] || []).map(c => String(c).trim()).map(normalizeHeader);
        const missing = type === 'project' ? [] : headersRef.filter(h => !firstRow.includes(h));
        errors.push('工作表「' + sheetName + '」未识别到表头行' + (missing.length ? '，缺少列：' + missing.join('、') : ''));
        continue;
      }
      const headers = raw[headerIdx].map(c => String(c).trim());
      const dataRows = raw.slice(headerIdx + 1).filter(r => r.some(c => String(c).trim() !== ''));
      // 新旧模板区分：新模板同时有「客户所属」(或旧的「合作伙伴名称」) 与新增的「合作伙伴」两列；
      // 历史模板只有「合作伙伴」一列，其含义是客户所属（partner_name），不能写进新的 partner 字段。
      const hasBelongHeader = headers.some(h => h === '客户所属' || h === '合作伙伴名称');
      for (const row of dataRows) {
        const obj = {};
        // 同时保留原始表头与归一化表头，兼容 importDestType 等读取旧列名的逻辑；
        // 新模板下「合作伙伴」是独立字段，不能再归一化成「客户所属」，否则会覆盖客户所属的值。
        headers.forEach((h, i) => {
          obj[h] = row[i];
          const nh = (hasBelongHeader && h === '合作伙伴') ? h : normalizeHeader(h);
          if (nh !== h) obj[nh] = row[i];
        });
        const belongVal = obj['客户所属'] || obj['合作伙伴名称'] || obj['合作伙伴'] || '';
        const partnerVal = (hasBelongHeader || type === 'deal') ? (obj['合作伙伴'] || '') : '';
        const rowNo = headerIdx + 2 + dataRows.indexOf(row);
        // owner 列若被误填成序号（纯数字），回退为当前导入人，避免负责人变成 1/2/3
        const ownerRaw = String(obj['owner'] ?? '').trim();
        const ownerVal = ownerRaw && !/^\d+(\.\d+)?$/.test(ownerRaw) ? ownerRaw : createdBy;
        const reportDate = parseDate(obj['申报日期']);
        const reportMonth = reportDate ? reportDate.slice(0, 7) : '';
        if (!reportDate) { errors.push(`第${rowNo}行 申报日期为空或无法识别，已跳过`); skipped++; continue; }
        // 枚举取值仅提示、不丢行：历史 Excel 常见下拉外的业务值（如「新购」），
        // 原先硬跳过会让用户只看到「跳过 N 条」却查不到原因；现按原值入库并给出行号提示
        for (const [field, allowed] of Object.entries(SALES_ENUM_WHITELIST)) {
          const label = ENUM_LABEL_MAP[field];
          const rawVal = String(obj[label] ?? '').trim();
          if (rawVal && !allowed.includes(rawVal)) {
            errors.push(`第${rowNo}行 ${label}="${rawVal}" 不在常用值[${allowed.join('/')}]内，已按原值导入`);
          }
        }
        try {
          let sql, params;
          let destType = type;
          // 提到外层作用域：后面 linkCustomerToDeal 需要实际落库表名
          // （project 类型不在 TABLE_META 中，用兜底值）
          let destTable = meta ? meta.table : 'sales_project_analysis';
          if (type === 'deal') {
            sql = `INSERT INTO ${meta.table}
              (owner, sales_type, revenue_type, report_date, product_type, customer_name, contact, phone, site_count, contract_amount, actual_amount, received_amount, unreceived_amount, expected_payment_date, remark, report_month, partner, created_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
            params = [
              ownerVal, obj['销售类型'] || '', obj['收入类型'] || '', reportDate, obj['产品类型'] || '',
              obj['客户名单'] || '', obj['联系人'] || '', obj['电话'] || '', parseNum(obj['站点数']),
              parseNum(obj['合同额']), parseNum(obj['实际金额']), parseNum(obj['回款金额']),
              // 方案A+：与在线新增/编辑口径一致，未回款金额按合同额 − 回款金额推导
              Math.max(0, parseNum(obj['合同额']) - parseNum(obj['回款金额'])),
              parseDate(obj['约定回款日期']), obj['备注'] || '', reportMonth, partnerVal, createdBy
            ];
          } else if (type === 'project') {
            // 大项目进展导入：仅主表字段（关键人物/竞争对手/拜访记录仍走手动录入）
            const pCustomer = String(obj['客户名称'] || '').trim()
            const pReportDate = parseDate(obj['申报日期'])
            if (!pCustomer || !pReportDate) { skipped++; continue }
            const pReportMonth = pReportDate.slice(0, 7)
            const pCols = [], pParams = []
            for (const [db, label] of Object.entries(PROJECT_FIELD_LABELS)) {
              if (['id', 'created_at', 'updated_at', 'created_by'].includes(db)) continue
              let v = obj[label] ?? ''
              if (db === 'report_date') v = pReportDate
              else if (db === 'report_month') v = pReportMonth
              pCols.push(db)
              pParams.push(String(v ?? ''))
            }
            sql = `INSERT INTO sales_project_analysis (${pCols.join(', ')}, created_by) VALUES (${pCols.map(() => '?').join(', ')}, ?)`
            params = [...pParams, createdBy]
          } else {
            // 漏斗模板（意向/重点）按行归属自动分表：归属列/进展百分比/进展状态文本 → intention/key
            destType = importDestType(obj, type);
            destTable = destType === 'deal' ? 'sales_deal_customers' : TABLE_META[destType].table;
            sql = `INSERT INTO ${destTable}
              (owner, sales_type, revenue_type, report_date, product_type, partner_name, competitor, customer_name, contact, phone, site_count, monthly_repayment, monthly_confidence, estimated_total, progress_percent, sales_status, estimated_repay_month, opportunity_assessment, success_or_giveup, company_support, remark, report_month, partner, created_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
            params = [
              ownerVal, obj['销售类型'] || '', obj['收入类型'] || '', reportDate, obj['产品类型'] || '',
              belongVal, obj['主要竞争对手'] || '', obj['客户名单'] || '', obj['联系人'] || '', obj['电话'] || '',
              parseNum(obj['站点数']), parseNum(obj['本月回款金额']), obj['本月回款把握度'] || '', parseNum(obj['预计总回款额']),
              parseNum(obj['进展状态百分比']), obj['销售状态'] || '', obj['预计回款月份'] || '', obj['主观机会度判断'] || '',
              obj['成功/放弃'] || '', obj['公司级支持需求'] || '', obj['备注'] || '', reportMonth, partnerVal, createdBy
            ];
            // 记录实际归属，供响应回显
            if (destType !== type) destTypeNote.push({ customer: obj['客户名单'] || '', from: type, to: destType });
          }
          // 去重：业务字段完全一致视为同一条数据，已入库则禁止重复上传
          const fpCols = fingerprintColsFor(destTable);
          // 漏斗/成交的 params 首位是 owner（会因导入账号不同而变化），判重时跳过，
          // 保证换账号重复上传同一份数据仍能被拦住；大项目进展 params 首位就是业务字段
          const fpOffset = destTable === 'sales_project_analysis' ? 0 : 1;
          const fpValues = fpCols.map((_, i) => params[fpOffset + i]);
          const fp = makeImportFingerprint(destTable, fpValues);
          if (existingFingerprints.has(fp)) {
            errors.push(`第${rowNo}行 该数据已上传，禁止重复上传`);
            duplicated++;
            continue;
          }
          existingFingerprints.add(fp);
          const [result] = await pool.execute(sql, params);
          // 漏斗导入可能按行归属落到与 url type 不同的表（如从 intention 导入却归到 key），
          // 版本快照的 table_type 必须与记录实际所在表一致，否则详情页按 :type 查不到该版本
          await insertVersion(pool, destType, result.insertId, { ...obj, created_by: createdBy }, createdBy);
          imported++;
          // 方案7：导入行同样回填客户标识，与在线新增保持一致
          const rowCustomerName = String(obj['客户名单'] || obj['客户名称'] || '').trim();
          await linkRowCustomerId(pool, destTable, result.insertId, rowCustomerName);

          // 大项目进展导入后，把该客户已有的全局拜访记录带出到项目子表
          if (type === 'project') {
            try { await mirrorVisitsToProject(pool, String(obj['客户名称'] || '').trim(), result.insertId); }
            catch (e) { errors.push('拜访记录带出失败(' + (obj['客户名称'] || '') + '): ' + e.message); }
            // 方案A：大项目进展导入同样单向同步到客户管理，反向不做自动建骨架
            try {
              await syncCustomerFromFunnel(pool, {
                customerName: String(obj['客户名称'] || '').trim(),
                contact: '',
                phone: '',
                isDeal: false,
                operator: createdBy
              });
            } catch (e) { errors.push('客户档案同步失败(' + (obj['客户名称'] || '') + '): ' + e.message); }
          }

          // 与在线「新增/保存」保持一致：导入同样按客户名自动带出「大项目进展」记录。
          // 按该行实际归属表判定（导入每行可能落到不同表），仅重点/成交带出骨架。
          const customerName = String(obj['客户名单'] || '').trim();
          if ((destType === 'key' || destType === 'deal') && customerName) {
            try {
              const syncRes = await ensureProjectForFunnel(pool, {
                customer_name: customerName,
                owner: String(ownerVal).trim(),
                report_date: reportDate,
                report_month: reportMonth
              }, createdBy);
              if (syncRes?.created) projectCreated++;
              else if (syncRes?.analysisId) projectSynced++;
              // 双向关联：同步到客户管理
              const sc = await syncCustomerFromFunnel(pool, {
                customerName,
                contact: String(obj['联系人'] || '').trim(),
                phone: String(obj['电话'] || '').trim(),
                isDeal: destType === 'deal',
                givenUp: String(obj['成功/放弃'] || '').includes('放弃'),
                operator: createdBy
              });
              await linkCustomerToDeal(pool, { table: destTable, recordId: result.insertId, customerId: sc?.customerId });
            } catch (e) {
              // 大项目进展/客户同步失败不影响导入主流程，但要在响应里留痕
              errors.push('大项目进展同步失败(' + customerName + '): ' + e.message);
            }
          }
        } catch (e) {
          skipped++;
          errors.push('该行数据写入失败');
        }
      }
    }
    fs.unlink(req.file.path, () => {});
    const isFunnel = type === 'intention' || type === 'key' || type === 'deal';
    const projTip = isFunnel ? `，带出大项目进展 ${projectCreated} 条（同步 ${projectSynced} 条）` : '';
    const dupTip = duplicated ? `，重复 ${duplicated} 条（禁止重复上传）` : '';
    await createOperationLog(pool, {
      username: getOperator(req), action: 'import', module: 'sales-four-tables',
      targetName: `${type} Excel导入`,
      detail: `文件=${decodeUploadFilename(req.file.originalname) || '-'}，成功${imported}条，跳过${skipped}条，重复${duplicated}条${projTip}`,
      ipAddress: req.ip
    });
    res.json({ success: true, message: `导入完成：成功 ${imported} 条，跳过 ${skipped} 条${dupTip}${projTip}`, data: { imported, skipped, duplicated, projectCreated, projectSynced, destTypeNote, errors: errors } });
  } catch (error) {
    console.error('导入失败:', error);
    res.status(500).json({ success: false, message: '导入失败' });
  }
});

export { ensureSchema };
export default router;
