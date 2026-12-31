/**
 * 清空各业务模块相关表的数据（仅删数据，不删表结构）。
 *
 * 作用：一键清空各业务模块的过程数据，快速把试运行环境恢复到“空业务数据”状态。
 *       仅删数据、保留表结构；默认试运行不删，必须显式 --execute 才真删。
 *
 * 两个维度解耦：
 *   ① 清理范围：默认全清 30 张表；--keep=模块名,模块名 指定保留哪些模块（其余全清）。
 *   ② 编号归 1：默认不动序列表；--reset-codes 显式把六类申请编号 next_val 归 1。
 *   两者可任意组合；另有三个快捷模式（自带强制归 1，彼此互斥）：
 *     --codes-only          = 只清审批中心 12 表 + 归 1
 *     --keep-monthly        = 只留月报，清其余 29 张 + 归 1
 *     --keep-monthly-sales  = 留月报+销售，清其余 20 张 + 归 1
 *
 * --keep 可选模块名（逗号分隔）：
 *   monthly  月报            -> weeklyreports（1 张）
 *   sales    销售相关        -> 销售漏斗 8 表 + 成交项目 closing_projects（共 9 张）
 *   customer 客户跟进/生命周期 -> customer_activities, customer_status_logs（2 张）
 *   visit    客户拜访        -> visit_records, visit_customer_aliases（2 张）
 *   例：--keep=monthly                    保留月报，清其余 29 张
 *       --keep=monthly,sales              保留月报+销售，清其余 20 张
 *       --keep=monthly,sales,customer,visit --reset-codes 保留月报+销售+客户+拜访，清其余 16 张 + 归 1
 *   不传 --keep 则全清 30 张。
 *
 * 当前清理范围（共 30 张表，按模块分组；application_code_sequences 不在表数组内）：
 *   审批中心 -> 7 张传统 OA 申请业务表 + 下发记录：
 *     leave_applications, reimbursements, meetings, business_trip_applications,
 *     office_supplies_applications, entertainment_expenses, distributed_records
 *   协同申请（project）三表（主表 + 子表，按依赖顺序级联清空）：
 *     project_collaborators（协同对象子表）、
 *     approval_logs（审批生命周期日志，含协同记录）、project_applications（主表）
 *     注：子表必须先于主表清空，且主表清空后 AUTO_INCREMENT 复位，
 *         避免“只清主表、子表残留”导致新申请自增 ID 复用时把旧子表数据串号。
 *   月报      -> weeklyreports（实际表名，Windows 下大小写不敏感）
 *   销售漏斗  -> 四表（意向/重点漏斗、成交用户）+ 大项目进展（分析/关键人/竞争对手/拜访）+ 版本快照：
 *     sales_intention_funnel, sales_key_funnel, sales_deal_customers,
 *     sales_project_analysis, sales_project_key_persons, sales_project_competitors,
 *     sales_project_visit_records, sales_table_versions
 *   成交项目  -> closing_projects
 *   消息中心  -> notifications（未读消息气泡数据源）
 *   操作日志  -> operation_logs
 *   安全档（纯过程数据，2026-12-21 按用户确认加入，不影响登录与系统配置）：
 *     知会       -> application_notices
 *     申请编号序列 -> application_code_sequences（不在表数组内，仅 --reset-codes / --codes-only 时归 1）
 *     客户活动   -> customer_activities, customer_status_logs
 *     拜访记录   -> visit_records, visit_customer_aliases
 *     聊天       -> chat_messages, chat_members, chat_conversations（子表先于主表）
 *
 * 可扩展模块清单（按需把表名加入下方 TABLES 数组，默认不加入）：
 *   【业务档——有正式业务数据，确认试运行期不需要后再加】
 *     资产：assets 及 asset_* 子表
 *     资料中心：files, knowledge_articles, recycle_bin_items, upload_sessions
 *     公告：announcements
 *     销售旧表：sales_funnel_data, sales_targets
 *   【禁区——绝不加入，删了影响登录、权限或系统运行】
 *     users, employees, employee_roles, roles, role_permissions, role_button_permissions,
 *     menus, departments, oa_approval_flows, oa_approver_configs,
 *     schema_migrations, changelogs
 *
 * 安全设计：
 *   1. 默认【试运行 DRY-RUN】：只统计每张表当前行数并打印，不做任何删除。
 *   2. 必须显式传入 --execute 才会真正删除。
 *   3. 删除前先 SET FOREIGN_KEY_CHECKS=0，删除后恢复；每张表删除后重置 AUTO_INCREMENT。
 *   4. 表名用反引号包裹，规避 MySQL 保留字（如 distributed_records 的 read 列等）。
 *   5. 编号归 1 与清表在同一脚本内完成，避免只做一半导致编号撞号。
 *
 * 用法：
 *   node scripts/clear-modules-data.js                                  # 全量试运行，不归 1
 *   node scripts/clear-modules-data.js --execute                        # 全量真删，不归 1
 *   node scripts/clear-modules-data.js --keep=monthly,sales --execute   # 保留月报+销售，清 20 张
 *   node scripts/clear-modules-data.js --keep=monthly --execute         # 只保留月报，清 29 张
 *   node scripts/clear-modules-data.js --execute --reset-codes          # 全量真删 + 编号归 1
 *   node scripts/clear-modules-data.js --keep=monthly --execute --reset-codes  # 留月报 + 归 1
 *   node scripts/clear-modules-data.js --codes-only --execute           # 只清审批中心 12 表 + 归 1
 *   node scripts/clear-modules-data.js --keep-monthly --execute          # 只留月报，清 29 张 + 归 1
 *   node scripts/clear-modules-data.js --keep-monthly-sales --execute    # 留月报+销售，清 20 张 + 归 1
 */
import 'dotenv/config'
import mysql from 'mysql2/promise'

const TABLES = [
  // —— 审批中心：7 张传统 OA 申请业务表 ——
  'leave_applications',
  'reimbursements',
  'meetings',
  'business_trip_applications',
  'office_supplies_applications',
  'entertainment_expenses',
  // —— 审批中心：协同申请三表（子表先于主表，级联清空避免自增 ID 复用串号） ——
  'project_collaborators',
  'approval_logs',
  'project_applications',
  // —— 审批中心：下发记录 ——
  'distributed_records',
  // —— 月报（实际表名 weeklyreports，Windows 下大小写不敏感） ——
  'weeklyreports',
  // —— 销售漏斗（四表 + 大项目进展 + 版本快照） ——
  'sales_intention_funnel',
  'sales_key_funnel',
  'sales_deal_customers',
  'sales_project_analysis',
  'sales_project_key_persons',
  'sales_project_competitors',
  'sales_project_visit_records',
  'sales_table_versions',
  // —— 成交项目 ——
  'closing_projects',
  // —— 消息中心：系统通知表，弹窗助手（未读消息气泡）的数据源 ——
  'notifications',
  // —— 操作日志 ——
  'operation_logs',
  // —— 安全档：纯过程数据，不影响登录与系统配置（2026-12-21 用户确认加入） ——
  // 知会
  'application_notices',
  // 客户活动 + 状态变更日志
  'customer_activities',
  'customer_status_logs',
  // 拜访记录（子表先于主表）
  'visit_records',
  'visit_customer_aliases',
  // 聊天（消息 -> 成员 -> 会话，子表先于主表）
  'chat_messages',
  'chat_members',
  'chat_conversations'
]

// —— 仅编号重置模式：只清审批中心相关表（6 类申请 + 协同子表 + 日志 + 下发 + 知会 + 通知） ——
// 子表先于主表；销售漏斗/成交项目/月报/客户活动/拜访/聊天全部保留。
const CODES_ONLY_TABLES = [
  'leave_applications',
  'reimbursements',
  'meetings',
  'business_trip_applications',
  'office_supplies_applications',
  'entertainment_expenses',
  'project_collaborators',
  'approval_logs',
  'project_applications',
  'distributed_records',
  'application_notices',
  'notifications'
]

// —— --keep 模块 -> 保留的表（其余全清） ——
const KEEP_GROUPS = {
  monthly: ['weeklyreports'],
  sales: [
    'sales_intention_funnel', 'sales_key_funnel', 'sales_deal_customers',
    'sales_project_analysis', 'sales_project_key_persons', 'sales_project_competitors',
    'sales_project_visit_records', 'sales_table_versions', 'closing_projects'
  ],
  customer: ['customer_activities', 'customer_status_logs'],
  visit: ['visit_records', 'visit_customer_aliases']
}

// 六类编号序列（与 server/utils/applicationCode.js 的 CODE_META 一致）
const CODE_TYPES = ['leave', 'reimbursement', 'entertainment', 'meeting', 'businessTrip', 'project']

const DO_EXECUTE = process.argv.includes('--execute')
const CODES_ONLY = process.argv.includes('--codes-only')
const KEEP_MONTHLY = process.argv.includes('--keep-monthly')
const KEEP_MONTHLY_SALES = process.argv.includes('--keep-monthly-sales')

// 三个快捷模式互斥
const quickModes = [CODES_ONLY, KEEP_MONTHLY, KEEP_MONTHLY_SALES].filter(Boolean)
if (quickModes.length > 1) {
  console.error('快捷模式互斥，只能选一个：--codes-only / --keep-monthly / --keep-monthly-sales')
  process.exit(1)
}

// 解析 --keep=模块名,模块名
const keepArg = process.argv.find(a => a.startsWith('--keep='))
let KEEP_MODULES = keepArg ? keepArg.slice('--keep='.length).split(',').map(s => s.trim()).filter(Boolean) : []

// 快捷模式：打包「保留范围 + 强制归 1」，覆盖 --keep=；不得与 --keep= 混用
let QUICK_ARG = ''
let QUICK_LABEL = ''
if (CODES_ONLY) {
  if (keepArg) { console.error('--codes-only 不能与 --keep= 同时使用'); process.exit(1) }
  QUICK_ARG = '--codes-only'
  QUICK_LABEL = '仅编号重置 CODES-ONLY'
} else if (KEEP_MONTHLY) {
  if (keepArg) { console.error('--keep-monthly 不能与 --keep= 同时使用'); process.exit(1) }
  KEEP_MODULES = ['monthly']
  QUICK_ARG = '--keep-monthly'
  QUICK_LABEL = '快捷 KEEP-MONTHLY'
} else if (KEEP_MONTHLY_SALES) {
  if (keepArg) { console.error('--keep-monthly-sales 不能与 --keep= 同时使用'); process.exit(1) }
  KEEP_MODULES = ['monthly', 'sales']
  QUICK_ARG = '--keep-monthly-sales'
  QUICK_LABEL = '快捷 KEEP-MONTHLY-SALES'
}

// 快捷模式自带强制归 1
const RESET_CODES = process.argv.includes('--reset-codes') || quickModes.length > 0

const invalidKeep = KEEP_MODULES.filter(m => !(m in KEEP_GROUPS))
if (invalidKeep.length) {
  console.error(`未知的 --keep 模块: ${invalidKeep.join(', ')}；可选值: ${Object.keys(KEEP_GROUPS).join(', ')}`)
  process.exit(1)
}
const KEPT_TABLES = new Set(KEEP_MODULES.flatMap(m => KEEP_GROUPS[m]))

// 范围优先级：--codes-only 快捷模式 > --keep 保留模式 > 默认全量
const TARGET_TABLES = CODES_ONLY
  ? CODES_ONLY_TABLES
  : TABLES.filter(t => !KEPT_TABLES.has(t))

const SCOPE_LABEL = CODES_ONLY
  ? `${QUICK_LABEL}：${CODES_ONLY_TABLES.length} 张申请表`
  : QUICK_LABEL
    ? `${QUICK_LABEL}：保留 ${KEEP_MODULES.join('+')}，清 ${TARGET_TABLES.length} 张`
    : KEEP_MODULES.length
      ? `保留 ${KEEP_MODULES.join('+')}，清 ${TARGET_TABLES.length} 张`
      : `全量清理 FULL：${TABLES.length} 张表`

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function main() {
  const pool = await mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 5
  })

  try {
    console.log('====================================================')
    console.log(`模式: ${DO_EXECUTE ? '【真实删除 EXECUTE】' : '【试运行 DRY-RUN，仅统计行数】'}`)
    console.log(`范围: 【${SCOPE_LABEL}】`)
    console.log(`编号: ${RESET_CODES ? '【归 1】' : '【不动，保持连续】'}`)
    console.log(`目标数据库: ${process.env.DB_NAME}`)
    console.log('====================================================')

    await pool.query('SET FOREIGN_KEY_CHECKS = 0')

    for (const t of TARGET_TABLES) {
      const [[{ cnt }]] = await pool.query(`SELECT COUNT(*) AS cnt FROM \`${t}\``)
      if (DO_EXECUTE) {
        if (cnt > 0) {
          await pool.query(`DELETE FROM \`${t}\``)
          await pool.query(`ALTER TABLE \`${t}\` AUTO_INCREMENT = 1`)
        }
        const [[{ cnt2 }]] = await pool.query(`SELECT COUNT(*) AS cnt2 FROM \`${t}\``)
        console.log(`✓ 已清空 ${t.padEnd(32)} 删除 ${cnt} 行 → 剩余 ${cnt2} 行`)
      } else {
        console.log(`· 待清空 ${t.padEnd(32)} 当前 ${cnt} 行`)
      }
      await sleep(50)
    }

    // 编号归 1：--reset-codes 或 --codes-only 时，六类申请编号 next_val 全部归 1
    if (RESET_CODES) {
      if (DO_EXECUTE) {
        const [r] = await pool.query(
          `UPDATE application_code_sequences SET next_val = 1 WHERE code_type IN (${CODE_TYPES.map(() => '?').join(',')})`,
          CODE_TYPES
        )
        console.log(`✓ 申请编号序列表已重置：${r.affectedRows} 类 next_val 全部归 1`)
      } else {
        console.log('· 待重置 application_code_sequences：6 类 next_val 将归 1')
      }
    }

    await pool.query('SET FOREIGN_KEY_CHECKS = 1')

    console.log('====================================================')
    if (DO_EXECUTE) {
      console.log(`完成：以上表数据已清空（表结构保留）${RESET_CODES ? '，申请编号已从 0001 重新起号。' : '。'}`)
    } else {
      const cmd = `node scripts/clear-modules-data.js${QUICK_ARG ? ' ' + QUICK_ARG : ''}${!QUICK_ARG && KEEP_MODULES.length ? ' --keep=' + KEEP_MODULES.join(',') : ''}${RESET_CODES && !QUICK_ARG ? ' --reset-codes' : ''} --execute`
      console.log(`以上为试运行结果。确认无误后执行：\`${cmd}\``)
    }
    console.log('====================================================')
  } finally {
    await pool.end()
  }
}

main().catch(e => {
  console.error('执行失败:', e.message)
  process.exit(1)
})
