import express from 'express';
import { createOperationLog, getRecordBefore, logDataChange, getOperator } from '../utils/audit.js';
import { getRealName } from '../utils/identity.js';
const router = express.Router();

function calcServiceFeeStatus(serviceEndTime) {
  if (!serviceEndTime) return '待确认';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(serviceEndTime);
  end.setHours(0, 0, 0, 0);
  return end < today ? '未支付' : '已支付';
}

router.get('/closing-projects', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    const [projects] = await pool.execute('SELECT * FROM closing_projects WHERE is_deleted = 0 OR is_deleted IS NULL');
    const enriched = projects.map(p => ({
      ...p,
      nextYearFeeStatus: calcServiceFeeStatus(p.serviceEndTime)
    }));
    res.json({ success: true, data: enriched });
  } catch (error) {
    console.error('获取成交项目数据失败:', error);
    res.status(500).json({ success: false, message: '获取成交项目数据失败' });
  }
});

// 方案A：按客户下钻其全部成交项目（供客户管理详情 Tab 调用）
router.get('/closing-projects/by-customer/:customerId', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    const { customerId } = req.params;
    const [projects] = await pool.execute('SELECT * FROM closing_projects WHERE customerId = ? AND (is_deleted = 0 OR is_deleted IS NULL)', [customerId]);
    const enriched = projects.map(p => ({
      ...p,
      nextYearFeeStatus: calcServiceFeeStatus(p.serviceEndTime)
    }));
    res.json({ success: true, data: enriched });
  } catch (error) {
    console.error('按客户查询成交项目失败:', error);
    res.status(500).json({ success: false, message: '按客户查询成交项目失败' });
  }
});

router.post('/closing-projects', async (req, res) => {
  try {
    const { pool } = req.app.locals;
    const { name, description, status, dealTime, price, serviceEndTime, nextYearFeeStatus, contractFeeStatus, remainingAmount, provinceId, cityId, countyId, customerId } = req.body;
    // 安全加固：申请人身份一律从 JWT token 解析，忽略请求体 applicant，防伪造
    const applicant = getRealName(req) || '';

    console.log('接收到的请求数据:', req.body);

    function formatDate(dateString) {
      if (!dateString) return null;
      const date = new Date(dateString);
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    const todayStr = () => new Date().toISOString().split('T')[0];
    const formattedDealTime = formatDate(dealTime) || todayStr();
    const formattedServiceEndTime = formatDate(serviceEndTime) || todayStr();
    const formattedStartDate = formattedDealTime;

    const computedFeeStatus = calcServiceFeeStatus(formattedServiceEndTime);
    const query = `INSERT INTO closing_projects (name, description, status, startDate, dealTime, price, serviceEndTime, nextYearFeeStatus, contractFeeStatus, remainingAmount, provinceId, cityId, countyId, customerId, applicant, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const values = [name, description ?? '', status ?? '进行中', formattedStartDate, formattedDealTime, price, formattedServiceEndTime, computedFeeStatus, contractFeeStatus || '未结', remainingAmount || 0, provinceId ?? null, cityId ?? null, countyId ?? null, customerId ?? null, applicant || '', new Date().toISOString().replace('T', ' ').replace('Z', '')];

    console.log('SQL查询:', query);
    console.log('SQL参数:', values);

    await pool.execute(query, values);
    await createOperationLog(pool, {
      username: getOperator(req),
      action: 'create',
      module: 'deal',
      targetName: `成交项目"${name}"`,
      afterValue: { 项目名称: name, 状态: status ?? '进行中', 金额: price ?? null, 客户ID: customerId ?? null },
    });
    res.json({ success: true, message: '成交项目添加成功' });
  } catch (error) {
    console.error('添加成交项目失败:', error);
    res.status(500).json({ success: false, message: '添加成交项目失败' });
  }
});

router.put('/closing-projects/:id', async (req, res) => {
  const { id } = req.params;
  const { name, description, status, dealTime, price, serviceEndTime, nextYearFeeStatus, contractFeeStatus, remainingAmount, provinceId, cityId, countyId, customerId, applicant } = req.body;
  try {
    const { pool } = req.app.locals;
    const [old] = await pool.execute('SELECT name FROM closing_projects WHERE id = ?', [id]);
    const projectName = name || (old.length > 0 ? old[0].name : id);
    const formatDate = (dateString) => {
      if (!dateString) return null;
      return new Date(dateString).toISOString().split('T')[0];
    };

    const computedFeeStatus = calcServiceFeeStatus(formatDate(serviceEndTime));
    const beforeValue = await getRecordBefore(pool, 'closing_projects', id, { name: 1, description: 1, status: 1, price: 1, contractFeeStatus: 1, remainingAmount: 1 });
    const setClauses = ['name = ?', 'description = ?', 'status = ?', 'startDate = ?', 'dealTime = ?', 'price = ?', 'serviceEndTime = ?', 'nextYearFeeStatus = ?', 'contractFeeStatus = ?', 'remainingAmount = ?', 'provinceId = ?', 'cityId = ?', 'countyId = ?', 'applicant = ?'];
    const setValues = [name, description, status, formatDate(dealTime), formatDate(dealTime), price, formatDate(serviceEndTime), computedFeeStatus, contractFeeStatus || '未结', remainingAmount || 0, provinceId, cityId, countyId, applicant || ''];
    if (customerId !== undefined) { setClauses.push('customerId = ?'); setValues.push(customerId); }
    await pool.execute(
      'UPDATE closing_projects SET ' + setClauses.join(', ') + ' WHERE id = ?',
      [...setValues, id]
    );
    const opUser = getOperator(req);
    await createOperationLog(pool, {
      username: opUser,
      action: 'update',
      module: 'deal',
      targetName: `成交项目"${projectName}"`,
      targetId: parseInt(id),
    });
    await logDataChange(pool, {
      module: 'deal', username: opUser, targetId: parseInt(id), targetName: `成交项目"${projectName}"`,
      beforeValue, afterValue: { name, description, status, price, contractFeeStatus: contractFeeStatus || '未结', remainingAmount: remainingAmount || 0 },
      ipAddress: req.ip
    });
    res.json({ success: true, message: '成交项目更新成功' });
  } catch (error) {
    console.error('更新成交项目失败:', error);
    res.status(500).json({ success: false, message: '更新成交项目失败' });
  }
});

router.delete('/closing-projects/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const { pool } = req.app.locals;
    const [rows] = await pool.execute('SELECT name FROM closing_projects WHERE id = ? AND (is_deleted = 0 OR is_deleted IS NULL)', [id]);
    if (rows.length === 0) return res.status(400).json({ success: false, message: '该成交项目已删除或不存在' });
    const projectName = rows[0].name;
    await pool.execute('UPDATE closing_projects SET is_deleted = 1 WHERE id = ?', [id]);
    await createOperationLog(pool, {
      username: getOperator(req),
      action: 'soft_delete',
      module: 'deal',
      targetName: `成交项目"${projectName}"`,
      targetId: parseInt(id),
      beforeValue: { 项目名称: rows[0].name },
      afterValue: null,
    });
    res.json({ success: true, message: '成交项目删除成功' });
  } catch (error) {
    console.error('删除成交项目失败:', error);
    res.status(500).json({ success: false, message: '删除成交项目失败' });
  }
});

router.get('/closing-projects/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const { pool } = req.app.locals;
    const [projects] = await pool.execute('SELECT * FROM closing_projects WHERE id = ?', [id]);
    if (projects.length > 0) {
      const p = projects[0];
      p.nextYearFeeStatus = calcServiceFeeStatus(p.serviceEndTime);
      res.json({ success: true, data: p });
    } else {
      res.json({ success: false, message: '项目不存在' });
    }
  } catch (error) {
    console.error('获取成交项目详情失败:', error);
    res.status(500).json({ success: false, message: '获取成交项目详情失败' });
  }
});

export default router;
