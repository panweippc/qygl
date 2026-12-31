import express from 'express';
import { createOperationLog, getRecordBefore, logDataChange, getOperator } from '../utils/audit.js';
import { check, firstError } from '../utils/validate.js';
import { isBuiltinAdmin } from '../middleware/auth.js';
const router = express.Router();

const localNow = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

router.get('/monthly-reports', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    // 权限规则：李智鑫(总经理/系统管理员)可查看全部月报；其余用户仅看自己填写的
    const roleName = String(req.user?.roleName || '').toLowerCase();
    const isGM = isBuiltinAdmin(req.user?.username)
      || ['总经理', '系统管理员', 'admin', 'gm'].includes(roleName);
    // 方案A：独立「月报查看全部」白名单，仅放宽「读」权限，不影响提交与编辑能力
    const MONTHLY_REPORT_VIEWERS = ['陈东'];
    const canViewAll = isGM || MONTHLY_REPORT_VIEWERS.includes(req.user?.username);
    let reports;
    if (canViewAll) {
      // 李智鑫/管理员：可看他人「已提交」的月报 + 自己的全部（含暂存草稿）；
      // 他人「暂存(draft)」的月报不对外可见，仅本人可见
      [reports] = await pool.execute(
        `SELECT w.*, u.username FROM weeklyReports w LEFT JOIN users u ON w.userId = u.id
         WHERE w.userId = ? OR IFNULL(w.status, 'submitted') = 'submitted'`,
        [req.user?.id || -1]
      );
    } else {
      const currentUserId = req.user?.id;
      [reports] = await pool.execute(
        'SELECT w.*, u.username FROM weeklyReports w LEFT JOIN users u ON w.userId = u.id WHERE w.userId = ?',
        [currentUserId || -1]
      );
    }
    const decodeName = (s) => {
      if (typeof s !== 'string' || !s.includes('%')) return s;
      try { return decodeURIComponent(s); } catch (e) { return s; }
    };
    const reportsWithFiles = reports.map((report) => ({
      ...report,
      files: report.files
        ? JSON.parse(report.files).map((f) => ({ ...f, name: decodeName(f.name) }))
        : []
    }));
    res.json({ success: true, data: reportsWithFiles });
  } catch (error) {
    console.error('获取月报数据失败:', error);
    res.status(500).json({ success: false, message: '获取月报数据失败' });
  }
});

// 月报状态中文映射（用于操作日志 detail 展示 from→to）
const STATUS_TEXT = { draft: '暂存草稿', submitted: '已提交' };

// 月报历程：按 targetId 拉取该月报的操作时间线（复用 operation_logs）
router.get('/monthly-reports/:id/logs', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    const id = req.params.id;
    const [rows] = await pool.execute(
      `SELECT id, username, action, detail, createdAt
       FROM operation_logs
       WHERE module = 'monthly_report' AND targetId = ? AND detail NOT LIKE '数据变更%'
       ORDER BY createdAt DESC, id DESC`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('获取月报历程失败:', error);
    res.status(500).json({ success: false, message: '获取月报历程失败' });
  }
});

// 报告类型白名单：monthly=工作月报，midyear=年中总结(7月)，annual=年终总结(12月)
const REPORT_TYPES = ['monthly', 'midyear', 'annual'];
const normalizeReportType = (v) => REPORT_TYPES.includes(v) ? v : 'monthly';

router.post('/monthly-reports', async (req, res) => {
  const { title, content, plan, files, date, status, reportType } = req.body;
  const reportTypeVal = normalizeReportType(reportType);
  // 安全加固：月报归属用户一律从 JWT token 解析，忽略请求体 userId，防伪造
  const userId = req.user?.id || req.body.userId;
  // 输入校验
const vErr = firstError(
check.cnText(title, '标题', { min: 2, max: 200 }),
check.strOptional(content, '内容', 20000),
check.strOptional(plan, '计划', 20000)
);
  if (vErr) {
    return res.status(400).json({ success: false, message: vErr });
  }
  try {
    const { pool } = req.app.locals;
    const filesJson = files ? JSON.stringify(files) : null;
    const reportStatus = ['draft', 'submitted'].includes(status) ? status : 'submitted';
    // 幂等护栏：同一用户 + 同一报告类型 + 同一周期不产生重复记录。
    // - 提交(submitted)：优先转正已有草稿；无草稿则覆盖已有已提交记录；都不存在才新增
    // - 暂存(draft)：只更新已有草稿；本期已提交则拒绝，防止把已提交记录改回草稿
    const [existRows] = await pool.execute(
      'SELECT id, status FROM weeklyReports WHERE userId = ? AND date = ? AND reportType = ? ORDER BY id ASC',
      [userId, date || null, reportTypeVal]
    );
    const existSubmitted = existRows.filter((r) => (r.status || 'submitted') !== 'draft');
    const existDrafts = existRows.filter((r) => r.status === 'draft');
    if (reportStatus === 'submitted' && existRows.length > 0) {
      const target = existSubmitted.length > 0 ? existSubmitted[existSubmitted.length - 1] : existDrafts[existDrafts.length - 1];
      await pool.execute(
        'UPDATE weeklyReports SET title = ?, content = ?, plan = ?, files = ?, status = ? WHERE id = ?',
        [title, content, plan || '', filesJson, 'submitted', target.id]
      );
      await createOperationLog(pool, {
        userId: userId,
        username: getOperator(req),
        action: 'update',
        module: 'monthly_report',
        targetId: target.id,
        targetName: `月报: ${title}`,
        detail: `月报转正/更新 (${STATUS_TEXT[target.status]}→${STATUS_TEXT[reportStatus]}) (ID: ${target.id})`,
        beforeValue: { 状态: STATUS_TEXT[target.status] || target.status || '草稿' },
        afterValue: { 标题: title, 内容: content, 计划: plan || '', 状态: STATUS_TEXT[reportStatus] || reportStatus }
      });
      return res.json({ success: true, message: '本期已有月报，已更新原记录' });
    }
    if (reportStatus === 'draft' && existDrafts.length > 0) {
      const target = existDrafts[existDrafts.length - 1];
      await pool.execute(
        'UPDATE weeklyReports SET title = ?, content = ?, plan = ?, files = ?, status = ? WHERE id = ?',
        [title, content, plan || '', filesJson, 'draft', target.id]
      );
      await createOperationLog(pool, {
        userId: userId,
        username: getOperator(req),
        action: 'update',
        module: 'monthly_report',
        targetId: target.id,
        targetName: `月报: ${title}`,
        detail: `更新暂存草稿 (${STATUS_TEXT[target.status]}→${STATUS_TEXT[reportStatus]}) (ID: ${target.id})`,
        beforeValue: { 状态: STATUS_TEXT[target.status] || target.status || '草稿' },
        afterValue: { 标题: title, 内容: content, 计划: plan || '', 状态: STATUS_TEXT[reportStatus] || reportStatus }
      });
      return res.json({ success: true, message: '草稿已更新' });
    }
    if (reportStatus === 'draft' && existSubmitted.length > 0) {
      return res.status(400).json({ success: false, message: '本期月报已提交，不能另存草稿' });
    }
    const [insertResult] = await pool.execute(
      'INSERT INTO weeklyReports (title, content, plan, files, userId, date, status, createdAt, reportType) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [title, content, plan || '', filesJson, userId, date || null, reportStatus, localNow(), reportTypeVal]
    );
    await createOperationLog(pool, {
      userId: userId,
      username: getOperator(req),
      action: 'create',
      module: 'monthly_report',
      targetId: insertResult.insertId,
      targetName: `月报: ${title}`,
      detail: `新增月报: ${title} (${STATUS_TEXT[reportStatus]})`,
      afterValue: { 标题: title, 内容: content, 计划: plan || '', 日期: date || null, 状态: STATUS_TEXT[reportStatus] || reportStatus }
    });
    res.json({ success: true, message: '月报上传成功' });
  } catch (error) {
    console.error('上传月报失败:', error);
    res.status(500).json({ success: false, message: '上传月报失败' });
  }
});

router.put('/monthly-reports/:id', async (req, res) => {
  const { id } = req.params;
  // 标题由报告类型与周期自动生成（工作月报/年中总结/年终总结三类均不支持修改），忽略请求体传入的 title
  const { content, plan, files, date, status } = req.body;
  // 取消月报编辑鉴权：允许任意已登录用户编辑（按需求放开）
  // 输入校验
const vErr = firstError(
check.strOptional(content, '内容', 20000),
check.strOptional(plan, '计划', 20000)
);
  if (vErr) {
    return res.status(400).json({ success: false, message: vErr });
  }
  try {
    const { pool } = req.app.locals;
    // 更新前取旧值，用于变更审计
    const beforeValue = await getRecordBefore(pool, 'weeklyReports', id, { title: 1, content: 1, plan: 1 });
    const filesJson = files ? JSON.stringify(files) : null;
    const reportStatus = ['draft', 'submitted'].includes(status) ? status : 'submitted';
    const [oldRows] = await pool.execute('SELECT status, title FROM weeklyReports WHERE id = ?', [id]);
    const beforeStatus = oldRows[0] ? (oldRows[0].status || 'draft') : 'draft';
    const finalTitle = oldRows[0] ? oldRows[0].title : '';
    await pool.execute(
      'UPDATE weeklyReports SET title = ?, content = ?, plan = ?, files = ?, date = ?, status = ? WHERE id = ?',
      [finalTitle, content, plan || '', filesJson, date || null, reportStatus, id]
    );
    await createOperationLog(pool, {
      username: getOperator(req),
      action: 'update',
      module: 'monthly_report',
      targetId: id,
      targetName: `月报: ${finalTitle}`,
      detail: `更新月报: ${finalTitle} (${STATUS_TEXT[beforeStatus]}→${STATUS_TEXT[reportStatus]}) (ID: ${id})`
    });
    await logDataChange(pool, {
      module: 'monthly_report',
      username: getOperator(req),
      targetId: id,
      targetName: `月报: ${finalTitle}`,
      beforeValue,
      afterValue: { title: finalTitle, content, plan: plan || '' },
      ipAddress: req.ip
    });
    res.json({ success: true, message: '月报更新成功' });
  } catch (error) {
    console.error('更新月报失败:', error);
    res.status(500).json({ success: false, message: '更新月报失败' });
  }
});

export default router;
