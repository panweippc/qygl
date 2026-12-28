<template>
  <div class="asset-mgmt-container">
    <!-- 顶部导航 -->
    <header class="header">
      <div class="logo">
        <span class="logo-text">宏友智慧办公平台</span>
        <div class="logo-glow"></div>
      </div>
      <nav class="nav">
        <router-link to="/asset-management" class="nav-item active"><span class="nav-icon">📦</span>资产管理</router-link>
        <button class="nav-item logout-btn" @click="handleBack"><span class="nav-icon">↩</span>返回</button>
      </nav>
    </header>

    <!-- 主内容区 -->
    <main class="main-content">
      <div class="content-wrapper">
        <el-tabs v-model="activeTab" class="asset-tabs">
          <!-- ============ 概览 ============ -->
          <el-tab-pane label="概览" name="overview">
            <div class="kpi-row">
              <div class="kpi-card" v-for="k in kpiCards" :key="k.label" :style="{ borderTopColor: k.color }" @click="drillKpi(k)" title="点击查看对应台账">
                <div class="kpi-value">{{ k.value }}</div>
                <div class="kpi-label">{{ k.label }}</div>
              </div>
            </div>
            <div class="chart-row">
              <el-card class="chart-card" shadow="never">
                <template #header><span class="chart-title">资产状态分布</span></template>
                <div ref="statusChart" class="chart-box"></div>
              </el-card>
              <el-card class="chart-card" shadow="never">
                <template #header><span class="chart-title">资产类型分布</span></template>
                <div ref="typeChart" class="chart-box"></div>
              </el-card>
            </div>
            <el-card class="warn-card" shadow="never">
              <template #header>
                <span class="chart-title">无形资产到期预警（30 天内）</span>
                <span class="warn-count">{{ summary.expiringIntangibles.length }}</span>
              </template>
              <el-table :data="summary.expiringIntangibles" v-loading="summaryLoading" empty-text="暂无临近到期资产">
                <el-table-column prop="assetCode" label="资产编号" width="140" />
                <el-table-column prop="name" label="名称" />
                <el-table-column prop="expireDate" label="到期日" width="130" />
                <el-table-column label="剩余天数" width="120">
                  <template #default="{ row }">
                    <el-tag :type="row.daysLeft <= 7 ? 'danger' : 'warning'" size="small">{{ row.daysLeft }} 天</el-tag>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
            <el-card class="warn-card" shadow="never">
              <template #header>
                <span class="chart-title">逾期未还预警（领用超期未归还）</span>
                <span class="warn-count">{{ summary.overdueReturns.length }}</span>
              </template>
              <el-table :data="summary.overdueReturns" v-loading="summaryLoading" empty-text="暂无逾期未还资产">
                <el-table-column prop="assetCode" label="资产编号" width="140" />
                <el-table-column prop="name" label="名称" />
                <el-table-column prop="recipient" label="领用人" width="100" />
                <el-table-column prop="recipientDept" label="部门" width="100" />
                <el-table-column prop="planDate" label="应还日" width="130" />
                <el-table-column label="逾期天数" width="110">
                  <template #default="{ row }"><el-tag type="danger" size="small">{{ row.daysOverdue }} 天</el-tag></template>
                </el-table-column>
              </el-table>
            </el-card>
            <el-card class="warn-card" shadow="never">
              <template #header>
                <span class="chart-title">闲置资产预警（入库超 180 天未动用）</span>
                <span class="warn-count">{{ summary.idleWarnings.length }}</span>
              </template>
              <el-table :data="summary.idleWarnings" v-loading="summaryLoading" empty-text="暂无长期闲置资产">
                <el-table-column prop="assetCode" label="资产编号" width="140" />
                <el-table-column prop="name" label="名称" />
                <el-table-column prop="department" label="部门" width="100" />
                <el-table-column prop="responsibleUser" label="责任人" width="100" />
                <el-table-column prop="inStockDate" label="入库日" width="130" />
                <el-table-column label="闲置天数" width="110">
                  <template #default="{ row }"><el-tag type="warning" size="small">{{ row.idleDays }} 天</el-tag></template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-tab-pane>

          <!-- ============ 资产台账 ============ -->
          <el-tab-pane label="资产台账" name="ledger">
            <div class="section-header">
              <el-radio-group v-model="ledgerType" @change="onLedgerTypeChange">
                <el-radio label="fixed">固定资产</el-radio>
                <el-radio label="intangible">无形资产</el-radio>
                <el-radio label="consumable">耗材库存</el-radio>
              </el-radio-group>
              <el-button type="primary" @click="openAddDialog" class="add-btn">新增资产</el-button>
            </div>

            <div class="search-filter">
              <el-input v-model="ledgerKeyword" placeholder="搜索名称/编号/责任人" prefix-icon="Search" class="search-input" />
              <el-select v-model="ledgerStatus" placeholder="全部状态" clearable style="width:130px" @change="currentPage = 1">
                <el-option label="闲置" value="闲置" />
                <el-option label="在用" value="在用" />
                <el-option label="维修" value="维修" />
                <el-option label="报废" value="报废" />
              </el-select>
              <el-select v-model="ledgerDept" placeholder="全部部门" clearable filterable style="width:150px" @change="currentPage = 1">
                <el-option v-for="d in options.departments" :key="d" :label="d" :value="d" />
              </el-select>
              <el-select v-model="ledgerCat" placeholder="全部分类" clearable style="width:150px" @change="currentPage = 1">
                <el-option v-for="c in ledgerCatOptions" :key="c.id" :label="c.name" :value="c.id" />
              </el-select>
              <el-switch v-model="showScrap" inline-prompt active-text="显示报废" inactive-text="隐藏报废" @change="currentPage = 1" style="margin-left:8px" />
            </div>

            <el-table :data="assets" style="width:100%" class="asset-table" v-loading="loading" :row-class-name="ledgerRowClass">
              <el-table-column label="序号" width="60">
                <template #default="{ $index }">{{ (currentPage - 1) * pageSize + $index + 1 }}</template>
              </el-table-column>
              <el-table-column prop="assetCode" label="资产编号" width="130" />
              <el-table-column prop="name" label="名称" />
              <el-table-column prop="categoryName" label="分类" width="110" />
              <el-table-column prop="spec" label="规格型号" width="120" />
              <el-table-column prop="responsibleUser" label="责任人" width="90" />
              <el-table-column prop="department" label="部门" width="90" />
              <el-table-column label="状态" width="90">
                <template #default="{ row }"><el-tag :type="statusTag(row.status)" size="small">{{ row.status }}</el-tag></template>
              </el-table-column>
              <!-- 固定资产：位置/原值 -->
              <template v-if="ledgerType === 'fixed'">
                <el-table-column prop="location" label="位置" width="120" />
                <el-table-column label="原值(元)" width="110">
                  <template #default="{ row }">{{ row.originalValue }}</template>
                </el-table-column>
              </template>
              <!-- 无形资产：到期/续费提醒 -->
              <template v-else-if="ledgerType === 'intangible'">
                <el-table-column label="到期日" width="120">
                  <template #default="{ row }">
                    <span :class="expireClass(row.expireDate)">{{ row.expireDate || '—' }}</span>
                  </template>
                </el-table-column>
                <el-table-column prop="carrier" label="载体/账号" width="160" />
              </template>
              <!-- 耗材库存：数量/可用/预警 -->
              <template v-else>
                <el-table-column label="数量" width="100">
                  <template #default="{ row }">
                    <span>{{ row.quantity }} {{ row.unit }}</span>
                    <el-tag v-if="row.quantity <= lowStockThreshold" type="danger" size="small" style="margin-left:6px">预警</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="可用" width="80">
                  <template #default="{ row }">{{ row.availableQuantity == null ? row.quantity : row.availableQuantity }} {{ row.unit }}</template>
                </el-table-column>
              </template>
              <el-table-column label="操作" width="380" fixed="right">
                <template #default="{ row }">
                  <el-button size="small" @click="viewDetail(row)" class="op-fill-view">详情</el-button>
                  <el-button v-if="row.status === '闲置' && (row.assetType !== 'consumable' || (row.availableQuantity == null ? row.quantity : row.availableQuantity) > 0)" size="small" @click="quickOp(row, '领用')" class="op-fill-primary">领用</el-button>
                  <el-button v-if="row.status === '在用'" size="small" @click="quickOp(row, '归还')" class="op-fill-primary">归还</el-button>
                  <el-button size="small" @click="editAsset(row)" :disabled="row.status === '报废'" :title="row.status === '报废' ? '已报废资产不可编辑' : ''" class="op-fill-primary">编辑</el-button>
                  <el-button size="small" @click="openTransfer(row)" :disabled="row.status === '报废' || hasOngoingInventory" :title="hasOngoingInventory ? '盘点冻结中不可调拨' : '调拨责任人/部门/位置'" class="op-fill-primary">调拨</el-button>
                  <el-button size="small" @click="removeAsset(row)" class="op-fill-danger">删除</el-button>
                </template>
              </el-table-column>
            </el-table>

            <div class="pagination">
              <el-pagination v-model:current-page="currentPage" v-model:page-size="pageSize"
                :page-sizes="[10, 20, 50, 100]" layout="total, sizes, prev, pager, next"
                :total="total" @size-change="handleSizeChange" @current-change="handleCurrentChange" />
            </div>
          </el-tab-pane>

          <!-- ============ 资产盘点 ============ -->
          <el-tab-pane label="资产盘点" name="inventory">
            <el-alert v-if="hasOngoingInventory" type="warning" :closable="false" show-icon
              title="盘点进行中：资产库存已冻结" description="领用 / 归还 / 报废 / 编辑数量等改动库存的操作已锁定，完成或作废盘点后自动解冻。" style="margin-bottom:12px" />
            <div class="section-header">
              <h2 class="section-title"><span class="title-icon"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 2H4C2.9 2 2 2.9 2 4V22L6 18H20C21.1 18 22 17.1 22 16V4C22 2.9 21.1 2 20 2ZM16 14H8V12H16V14ZM16 10H8V8H16V10Z"/></svg></span>资产盘点</h2>
              <el-radio-group v-model="invStatusFilter" size="small" class="inv-filter">
                <el-radio-button label="active">进行中/已完成</el-radio-button>
                <el-radio-button label="all">全部</el-radio-button>
                <el-radio-button label="进行中">进行中</el-radio-button>
                <el-radio-button label="已完成">已完成</el-radio-button>
                <el-radio-button label="已作废">已作废</el-radio-button>
              </el-radio-group>
              <el-button @click="openPlanDialog" class="add-btn">周期计划</el-button>
              <el-button @click="openCompareDialog" class="add-btn">历史对比</el-button>
              <el-button type="primary" @click="createInventorySheet" class="add-btn" :disabled="hasOngoingInventory">新建盘点单</el-button>
            </div>
            <el-table :data="filteredInventories" style="width:100%" class="asset-table" v-loading="invLoading">
              <el-table-column prop="inventoryNo" label="盘点单号" width="160" />
              <el-table-column prop="title" label="标题" />
              <el-table-column prop="status" label="状态" width="100">
                <template #default="{ row }"><el-tag :type="row.status==='已完成'?'success':(row.status==='已作废'?'info':'warning')" size="small">{{ row.status }}</el-tag></template>
              </el-table-column>
              <el-table-column prop="itemCount" label="明细数" width="90" />
              <el-table-column prop="diffCount" label="差异数" width="90">
                <template #default="{ row }"><span :class="row.diffCount>0?'diff-red':'diff-ok'">{{ row.diffCount }}</span></template>
              </el-table-column>
              <el-table-column prop="operator" label="盘点人" width="100" />
              <el-table-column prop="createdAt" label="创建时间" width="170" />
              <el-table-column label="操作" width="220" fixed="right">
                <template #default="{ row }">
                  <el-button size="small" @click="openInventory(row)" class="op-fill-primary">盘点</el-button>
                  <el-button v-if="row.status==='进行中'" size="small" @click="completeInv(row)" class="op-fill-primary">完成</el-button>
                  <el-button v-if="row.status==='进行中'" size="small" @click="voidInv(row)" class="op-fill-warn">作废</el-button>
                  <span v-if="row.status==='已作废'" style="color:#999;font-size:12px">已作废</span>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <!-- ============ 统计分析 ============ -->
          <el-tab-pane label="统计分析" name="stats">
            <div class="section-header">
              <h2 class="section-title">部门资产统计</h2>
              <el-button type="primary" @click="importVisible = true" class="add-btn">导入 Excel</el-button>
              <el-button type="primary" @click="exportExcel" class="add-btn">导出 Excel</el-button>
            </div>
            <el-table :data="summary.deptStats" style="width:100%" class="asset-table" v-loading="loading" @row-click="(row: any) => drillToLedger({ department: row.department })" :row-style="{ cursor: 'pointer' }">
              <el-table-column prop="department" label="部门" />
              <el-table-column prop="total" label="数量" width="90" />
              <el-table-column prop="inUse" label="在用" width="80" />
              <el-table-column prop="idle" label="闲置" width="80" />
              <el-table-column prop="repair" label="维修" width="80" />
              <el-table-column prop="scrap" label="报废" width="80" />
              <el-table-column label="原值合计(元)" width="150">
                <template #default="{ row }">{{ Number(row.originalSum || 0).toFixed(2) }}</template>
              </el-table-column>
              <el-table-column label="残值合计(元)" width="150">
                <template #default="{ row }">{{ Number(row.residualSum || 0).toFixed(2) }}</template>
              </el-table-column>
            </el-table>
            <div class="chart-row" style="margin-top:16px">
              <el-card class="chart-card" shadow="never">
                <template #header><span class="chart-title">分类分布</span></template>
                <div ref="categoryChart" class="chart-box"></div>
              </el-card>
              <el-card class="chart-card" shadow="never">
                <template #header><span class="chart-title">月度入库趋势</span></template>
                <div ref="trendChart" class="chart-box"></div>
              </el-card>
            </div>
          </el-tab-pane>

          <!-- ============ 变动记录 ============ -->
          <el-tab-pane label="变动记录" name="logs">
            <div class="section-header">
              <el-select v-model="logAction" placeholder="全部动作" clearable style="width:160px" @change="loadLogs">
                <el-option label="领用" value="领用" />
                <el-option label="归还" value="归还" />
                <el-option label="维修" value="维修" />
                <el-option label="恢复" value="恢复" />
                <el-option label="报废" value="报废" />
                <el-option label="入库" value="入库" />
                <el-option label="盘点调整" value="盘点调整" />
              </el-select>
              <el-button type="primary" @click="exportLogs" class="add-btn">导出 Excel</el-button>
            </div>
            <el-table :data="logList" style="width:100%" class="asset-table" v-loading="logLoading" empty-text="暂无变动记录">
              <el-table-column label="时间" width="160">
                <template #default="{ row }">{{ row.opDate || row.createdAt }}</template>
              </el-table-column>
              <el-table-column label="动作" width="90">
                <template #default="{ row }"><el-tag size="small" :type="logTag(row.action)">{{ row.action }}</el-tag></template>
              </el-table-column>
              <el-table-column prop="assetCode" label="资产编号" width="140" />
              <el-table-column prop="assetName" label="名称" />
              <el-table-column label="数量" width="70">
                <template #default="{ row }">{{ row.qty && row.qty !== 1 ? row.qty : (row.qty ? 1 : '—') }}</template>
              </el-table-column>
              <el-table-column label="领用/处置" width="160">
                <template #default="{ row }">
                  <span v-if="row.recipient">{{ row.recipient }}{{ row.recipientDept ? '(' + row.recipientDept + ')' : '' }}</span>
                  <span v-else-if="row.disposal">{{ row.disposal }}</span>
                  <span v-else>—</span>
                </template>
              </el-table-column>
              <el-table-column prop="operator" label="操作人" width="100" />
              <el-table-column label="事由/说明" min-width="180">
                <template #default="{ row }">
                  <span>{{ row.purpose || row.detail || '—' }}</span>
                  <span v-if="row.vendor" style="color:#888"> · {{ row.vendor }}</span>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </div>
    </main>

    <!-- 页脚 -->
    <footer class="footer">
      <div class="footer-content"><p>© 2026 企业管理系统 | 科技赋能未来</p></div>
    </footer>

    <!-- 新增/编辑 -->
    <el-dialog v-model="formVisible" :title="form.id ? '编辑资产' : '新增资产'" width="680px" class="dialog">
      <el-form :model="form" label-position="top">
        <el-alert v-if="!form.id" type="info" :closable="false" show-icon
          title="新增资产默认状态为「闲置（在库）」，领用 / 报废等操作请在资产详情中执行" style="margin-bottom:14px" />
        <el-form-item label="资产名称"><el-input v-model="form.name" placeholder="请输入资产名称" /></el-form-item>
        <div class="asset-type-row">
          <el-form-item label="资产类型" class="asset-type-col">
            <el-select v-model="form.assetType" placeholder="请选择资产类型" @change="onTypeChange" style="width:100%">
              <el-option label="固定资产" value="fixed" />
              <el-option label="无形资产" value="intangible" />
              <el-option label="耗材库存" value="consumable" />
            </el-select>
          </el-form-item>
          <el-form-item label="分类" class="asset-type-col">
            <el-select v-model="form.categoryId" placeholder="请选择分类" filterable allow-create default-first-option style="width:100%">
              <el-option v-for="c in filteredCategories" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="规格型号"><el-input v-model="form.spec" placeholder="型号 / 规格" /></el-form-item>

        <!-- 固定资产 -->
        <template v-if="form.assetType === 'fixed'">
          <div style="display:flex;gap:12px">
            <el-form-item label="批量入库数量" style="flex:1">
              <el-input v-model.number="form.batchCount" type="number" :min="1" />
            </el-form-item>
            <el-form-item label="单位" style="flex:1"><el-input v-model="form.unit" placeholder="台/套" /></el-form-item>
          </div>
          <el-form-item label="序列号(SN)"><el-input v-model="form.sn" placeholder="单台序列号（批量入库时可留空）" /></el-form-item>
          <div style="display:flex;gap:12px">
            <el-form-item label="单价(元)" style="flex:1"><el-input v-model.number="form.unitPrice" type="number" /></el-form-item>
            <el-form-item label="原值(元)" style="flex:1"><el-input v-model.number="form.originalValue" type="number" /></el-form-item>
          </div>
          <div style="display:flex;gap:12px">
            <el-form-item label="残值(元)" style="flex:1"><el-input v-model.number="form.residualValue" type="number" /></el-form-item>
            <el-form-item label="折旧方式" style="flex:1"><el-input v-model="form.depMethod" placeholder="如：直线法" /></el-form-item>
          </div>
          <el-form-item label="折旧年限(年)"><el-input v-model.number="form.usefulLifeYears" type="number" placeholder="如：5" /></el-form-item>
          <div style="display:flex;gap:12px">
            <el-form-item label="供应商" style="flex:1"><el-input v-model="form.supplier" /></el-form-item>
            <el-form-item label="发票号" style="flex:1"><el-input v-model="form.invoiceNo" /></el-form-item>
          </div>
          <el-form-item label="保修到期日"><el-date-picker v-model="form.warrantyDate" type="date" style="width:100%" value-format="YYYY-MM-DD" /></el-form-item>
          <el-form-item label="存放位置"><el-input v-model="form.location" /></el-form-item>
        </template>

        <!-- 无形资产 -->
        <template v-else-if="form.assetType === 'intangible'">
          <el-form-item label="载体/账号"><el-input v-model="form.carrier" placeholder="证书路径 / 授权账号等" /></el-form-item>
          <el-form-item label="账号密钥"><el-input v-model="form.accountKey" type="textarea" :rows="2" placeholder="账号 / 密钥信息" /></el-form-item>
          <div style="display:flex;gap:12px">
            <el-form-item label="到期日" style="flex:1"><el-date-picker v-model="form.expireDate" type="date" style="width:100%" value-format="YYYY-MM-DD" /></el-form-item>
            <el-form-item label="续费提醒日" style="flex:1"><el-date-picker v-model="form.renewNoticeDate" type="date" style="width:100%" value-format="YYYY-MM-DD" /></el-form-item>
          </div>
          <div style="display:flex;gap:12px">
            <el-form-item label="原值(元)" style="flex:1"><el-input v-model.number="form.originalValue" type="number" /></el-form-item>
            <el-form-item label="摊销方式" style="flex:1"><el-input v-model="form.depMethod" placeholder="如：直线法" /></el-form-item>
          </div>
          <el-form-item label="摊销年限(年)"><el-input v-model.number="form.usefulLifeYears" type="number" placeholder="如：3" /></el-form-item>
          <div style="display:flex;gap:12px">
            <el-form-item label="供应商" style="flex:1"><el-input v-model="form.supplier" /></el-form-item>
            <el-form-item label="发票号" style="flex:1"><el-input v-model="form.invoiceNo" /></el-form-item>
          </div>
        </template>

        <!-- 耗材库存 -->
        <template v-else>
          <div style="display:flex;gap:12px">
            <el-form-item label="数量" style="flex:1"><el-input v-model.number="form.quantity" type="number" :min="1" @change="syncAvail" /></el-form-item>
            <el-form-item label="单位" style="flex:1"><el-input v-model="form.unit" placeholder="个/盒/包" /></el-form-item>
          </div>
          <div style="display:flex;gap:12px">
            <el-form-item label="单价(元)" style="flex:1"><el-input v-model.number="form.unitPrice" type="number" /></el-form-item>
            <el-form-item label="原值合计(元)" style="flex:1"><el-input v-model.number="form.originalValue" type="number" /></el-form-item>
          </div>
          <el-form-item label="可用数量（默认=数量，可调整）"><el-input v-model.number="form.availableQuantity" type="number" :min="0" /></el-form-item>
          <div style="display:flex;gap:12px">
            <el-form-item label="供应商" style="flex:1"><el-input v-model="form.supplier" /></el-form-item>
            <el-form-item label="发票号" style="flex:1"><el-input v-model="form.invoiceNo" /></el-form-item>
          </div>
          <el-form-item label="存放位置"><el-input v-model="form.location" /></el-form-item>
        </template>

        <!-- 通用 -->
        <div style="display:flex;gap:12px">
          <el-form-item label="责任人" style="flex:1">
            <el-select v-model="form.responsibleUser" filterable allow-create default-first-option placeholder="选择或输入责任人">
              <el-option v-for="e in options.employees" :key="e" :label="e" :value="e" />
            </el-select>
          </el-form-item>
          <el-form-item label="使用部门" style="flex:1">
            <el-select v-model="form.department" filterable allow-create default-first-option placeholder="选择或输入部门">
              <el-option v-for="d in options.departments" :key="d" :label="d" :value="d" />
            </el-select>
          </el-form-item>
        </div>
        <div style="display:flex;gap:12px">
          <el-form-item label="获取日期" style="flex:1"><el-date-picker v-model="form.acquireDate" type="date" style="width:100%" value-format="YYYY-MM-DD" /></el-form-item>
          <el-form-item label="来源" style="flex:1"><el-input v-model="form.source" placeholder="采购/赠送/自建/调拨" /></el-form-item>
        </div>
        <el-form-item label="备注"><el-input v-model="form.remark" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="formVisible = false">取消</el-button>
          <el-button type="primary" @click="saveAsset">确定</el-button>
        </span>
      </template>
    </el-dialog>

    <!-- 详情 + 生命周期 + 二维码 -->
    <el-dialog v-model="detailVisible" title="资产详情" width="720px" class="dialog detail-dialog">
      <template v-if="detail">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="资产编号">
            <span>{{ detail.asset.assetCode }}</span>
            <el-button size="small" text type="primary" style="margin-left:8px" @click="copyCode">复制</el-button>
          </el-descriptions-item>
          <el-descriptions-item label="名称">{{ detail.asset.name }}</el-descriptions-item>
          <el-descriptions-item label="类型">{{ typeLabel(detail.asset.assetType) }}</el-descriptions-item>
          <el-descriptions-item label="分类">{{ detail.asset.categoryName }}</el-descriptions-item>
          <el-descriptions-item label="规格型号">{{ detail.asset.spec || '—' }}</el-descriptions-item>
          <el-descriptions-item label="序列号">{{ detail.asset.sn || '—' }}</el-descriptions-item>
          <el-descriptions-item label="责任人">{{ detail.asset.responsibleUser || '—' }}</el-descriptions-item>
          <el-descriptions-item label="部门">{{ detail.asset.department || '—' }}</el-descriptions-item>
          <el-descriptions-item label="状态"><el-tag :type="statusTag(detail.asset.status)" size="small">{{ detail.asset.status }}</el-tag></el-descriptions-item>
          <el-descriptions-item label="数量">{{ detail.asset.quantity }} {{ detail.asset.unit }}</el-descriptions-item>
          <el-descriptions-item v-if="detail.asset.assetType === 'consumable'" label="可用数量">{{ detail.asset.availableQuantity == null ? detail.asset.quantity : detail.asset.availableQuantity }} {{ detail.asset.unit }}</el-descriptions-item>
          <el-descriptions-item label="原值">{{ detail.asset.originalValue }}</el-descriptions-item>
          <el-descriptions-item label="残值">{{ detail.asset.residualValue }}</el-descriptions-item>
          <el-descriptions-item label="折旧/摊销方式">{{ detail.asset.depMethod || '—' }}</el-descriptions-item>
          <el-descriptions-item label="折旧/摊销年限">{{ detail.asset.usefulLifeYears || '—' }}</el-descriptions-item>
          <el-descriptions-item label="供应商">{{ detail.asset.supplier || '—' }}</el-descriptions-item>
          <el-descriptions-item label="发票号">{{ detail.asset.invoiceNo || '—' }}</el-descriptions-item>
          <el-descriptions-item label="获取日期">{{ detail.asset.acquireDate || '—' }}</el-descriptions-item>
          <el-descriptions-item label="保修到期日">{{ detail.asset.warrantyDate || '—' }}</el-descriptions-item>
          <el-descriptions-item label="载体">{{ detail.asset.carrier || '—' }}</el-descriptions-item>
          <el-descriptions-item label="账号密钥">{{ detail.asset.accountKey || '—' }}</el-descriptions-item>
          <el-descriptions-item label="到期日">{{ detail.asset.expireDate || '—' }}</el-descriptions-item>
          <el-descriptions-item label="续费提醒日">{{ detail.asset.renewNoticeDate || '—' }}</el-descriptions-item>
          <el-descriptions-item label="存放位置">{{ detail.asset.location || '—' }}</el-descriptions-item>
          <el-descriptions-item label="备注">{{ detail.asset.remark || '—' }}</el-descriptions-item>
        </el-descriptions>
        <div style="margin-top:18px">
          <div style="font-weight:600;margin-bottom:10px">生命周期轨迹</div>
          <el-timeline>
            <el-timeline-item v-for="log in detail.logs" :key="log.id" :timestamp="log.opDate || log.createdAt" placement="top">
              <div><b>{{ log.action }}</b> <span v-if="log.fromStatus && log.fromStatus !== log.toStatus">（{{ log.fromStatus }} → {{ log.toStatus }}）</span> <span v-if="log.qty && log.qty !== 1">×{{ log.qty }}</span></div>
              <div style="color:#888;font-size:12px">
                {{ log.operator }}
                <span v-if="log.recipient"> · 领用：{{ log.recipient }}({{ log.recipientDept }})</span>
                <span v-if="log.purpose"> · {{ log.purpose }}</span>
                <span v-if="log.disposal"> · 处置：{{ log.disposal }}</span>
                <span v-if="log.vendor"> · {{ log.vendor }}</span>
                <span v-if="log.planDate"> · 预计：{{ log.planDate }}</span>
              </div>
              <div v-if="log.detail" style="color:#888;font-size:12px">· {{ log.detail }}</div>
            </el-timeline-item>
          </el-timeline>
          <el-empty v-if="!detail.logs.length" description="暂无轨迹" />
        </div>
        <div style="margin-top:14px">
          <span style="font-weight:600;margin-right:8px">资产操作：</span>
          <!-- 领用 / 归还为高频操作，已上提到列表行内快捷按钮；详情只保留低频操作，按状态显示 -->
          <template v-if="detail.asset.status !== '报废'">
            <el-button v-if="detail.asset.status === '闲置' || detail.asset.status === '在用'" size="small" @click="openOp('维修')">维修</el-button>
            <el-button v-if="detail.asset.status === '维修'" size="small" type="primary" @click="openOp('恢复')">恢复</el-button>
            <el-button size="small" type="danger" @click="openOp('报废')">报废</el-button>
          </template>
          <span v-else style="color:#888;font-size:12px">该资产已报废，无可用操作</span>
        </div>
      </template>
    </el-dialog>

    <!-- 资产操作（领用 / 归还 / 维修 / 恢复 / 报废） -->
    <el-dialog v-model="opVisible" :title="'资产' + opForm.action" width="480px" class="dialog">
      <el-form label-position="top">
        <template v-if="opForm.action === '领用'">
          <el-form-item label="责任人">
            <el-select v-model="opForm.responsibleUser" filterable allow-create default-first-option placeholder="选择或输入责任人">
              <el-option v-for="e in options.employees" :key="e" :label="e" :value="e" />
            </el-select>
          </el-form-item>
          <el-form-item label="使用部门">
            <el-select v-model="opForm.department" filterable allow-create default-first-option placeholder="选择或输入部门">
              <el-option v-for="d in options.departments" :key="d" :label="d" :value="d" />
            </el-select>
          </el-form-item>
          <el-form-item label="领用日期"><el-date-picker v-model="opForm.opDate" type="date" value-format="YYYY-MM-DD" placeholder="默认今天" style="width:100%" /></el-form-item>
          <el-form-item label="预计归还日期"><el-date-picker v-model="opForm.planDate" type="date" value-format="YYYY-MM-DD" placeholder="借用场景填写，长期领用可留空" style="width:100%" /></el-form-item>
          <el-form-item label="用途 / 事由"><el-input v-model="opForm.purpose" placeholder="领用用途或事由" /></el-form-item>
          <el-form-item label="领用后存放位置"><el-input v-model="opForm.location" placeholder="留空则沿用当前位置" /></el-form-item>
          <el-form-item v-if="detail && detail.asset.assetType === 'consumable'" label="领用数量">
            <el-input v-model.number="opForm.qty" type="number" :min="1" />
          </el-form-item>
        </template>
        <template v-else-if="opForm.action === '归还'">
          <el-form-item v-if="detail && detail.asset.assetType === 'consumable'" label="归还数量">
            <el-input v-model.number="opForm.qty" type="number" :min="1" />
          </el-form-item>
          <el-form-item label="归还日期"><el-date-picker v-model="opForm.opDate" type="date" value-format="YYYY-MM-DD" placeholder="默认今天" style="width:100%" /></el-form-item>
          <el-form-item label="归还后存放位置"><el-input v-model="opForm.location" placeholder="留空则沿用当前位置" /></el-form-item>
          <el-form-item label="备注"><el-input v-model="opForm.purpose" placeholder="可选" /></el-form-item>
          <span v-if="!(detail && detail.asset.assetType === 'consumable')" style="color:#888">固定资产归还后将恢复为「闲置（在库）」状态</span>
        </template>
        <template v-else-if="opForm.action === '维修'">
          <el-form-item label="故障描述"><el-input v-model="opForm.purpose" type="textarea" :rows="2" placeholder="故障现象 / 维修原因" /></el-form-item>
          <el-form-item label="送修日期"><el-date-picker v-model="opForm.opDate" type="date" value-format="YYYY-MM-DD" placeholder="默认今天" style="width:100%" /></el-form-item>
          <el-form-item label="预计完成日期"><el-date-picker v-model="opForm.planDate" type="date" value-format="YYYY-MM-DD" placeholder="可选" style="width:100%" /></el-form-item>
          <el-form-item label="维修供应商"><el-input v-model="opForm.vendor" placeholder="送修单位 / 联系人，可选" /></el-form-item>
        </template>
        <template v-else-if="opForm.action === '报废'">
          <el-form-item v-if="detail && detail.asset.assetType === 'consumable'" label="报废数量">
            <el-input v-model.number="opForm.qty" type="number" :min="1" />
          </el-form-item>
          <el-form-item label="报废原因"><el-input v-model="opForm.purpose" type="textarea" :rows="2" placeholder="报废原因说明" /></el-form-item>
          <el-form-item label="处置方式">
            <el-select v-model="opForm.disposal" placeholder="选择处置方式" style="width:100%">
              <el-option label="变卖" value="变卖" />
              <el-option label="销毁" value="销毁" />
              <el-option label="回收" value="回收" />
              <el-option label="捐赠" value="捐赠" />
              <el-option label="其他" value="其他" />
            </el-select>
          </el-form-item>
          <el-form-item label="报废日期"><el-date-picker v-model="opForm.opDate" type="date" value-format="YYYY-MM-DD" placeholder="默认今天" style="width:100%" /></el-form-item>
          <el-form-item label="处置方"><el-input v-model="opForm.vendor" placeholder="回收 / 处置单位，可选" /></el-form-item>
          <span style="color:#c0504d">确认将该资产{{ detail && detail.asset.assetType === 'consumable' ? '的对应数量' : '' }}标记为报废？此操作会记录到生命周期轨迹。</span>
        </template>
        <template v-else-if="opForm.action === '恢复'">
          <el-form-item label="恢复日期"><el-date-picker v-model="opForm.opDate" type="date" value-format="YYYY-MM-DD" placeholder="默认今天" style="width:100%" /></el-form-item>
          <el-form-item label="备注"><el-input v-model="opForm.purpose" placeholder="可选" /></el-form-item>
        </template>
        <span v-else style="color:#888">确认执行「{{ opForm.action }}」操作？</span>
      </el-form>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="opVisible = false">取消</el-button>
          <el-button type="primary" @click="submitOp">确定</el-button>
        </span>
      </template>
    </el-dialog>

    <!-- 资产调拨（独立动作） -->
    <el-dialog v-model="transferVisible" title="资产调拨" width="420px" class="dialog">
      <el-form label-width="80px">
        <el-form-item label="资产">
          <span>{{ transferForm.name }}（{{ transferForm.assetCode }}）</span>
        </el-form-item>
        <el-form-item label="部门">
          <el-select v-model="transferForm.department" filterable allow-create default-first-option clearable placeholder="选择或输入部门" style="width:100%">
            <el-option v-for="d in options.departments" :key="d" :label="d" :value="d" />
          </el-select>
        </el-form-item>
        <el-form-item label="责任人">
          <el-select v-model="transferForm.responsibleUser" filterable allow-create default-first-option clearable placeholder="选择或输入责任人" style="width:100%">
            <el-option v-for="e in options.employees" :key="e" :label="e" :value="e" />
          </el-select>
        </el-form-item>
        <el-form-item label="位置">
          <el-input v-model="transferForm.location" placeholder="可留空沿用原位置" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="transferForm.remark" type="textarea" :rows="2" placeholder="可选" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="transferVisible = false">取消</el-button>
        <el-button type="primary" :loading="transferring" @click="submitTransfer">确认调拨</el-button>
      </template>
    </el-dialog>

    <!-- 资产 Excel 批量导入 -->
    <el-dialog v-model="importVisible" title="导入资产 Excel" width="460px" class="dialog">
      <div style="margin-bottom:12px">
        <el-button link type="primary" @click="downloadTemplate">下载导入模板</el-button>
        <span style="color:#999;font-size:12px">（按模板表头填写后上传，首行表头需一致）</span>
      </div>
      <el-upload ref="uploadRef" :auto-upload="false" :limit="1" accept=".xlsx,.xls"
        :on-change="onImportFileChange" :on-exceed="() => ElMessage.warning('只能上传一个文件')">
        <el-button>选择 Excel 文件</el-button>
        <template #tip><div class="el-upload__tip">支持 .xlsx / .xls，单次仅一个文件</div></template>
      </el-upload>
      <template #footer>
        <el-button @click="importVisible = false">取消</el-button>
        <el-button type="primary" :loading="importing" @click="submitImport">开始导入</el-button>
      </template>
    </el-dialog>

    <!-- 盘点明细（单据式） -->
    <el-dialog v-model="invVisible" :title="invDetail.inventory ? invDetail.inventory.inventoryNo + ' 盘点明细' : '盘点明细'" width="860px" class="dialog inventory-dialog">
      <template v-if="invDetail.inventory">
        <!-- 单据抬头 -->
        <div class="sheet-head">
          <div class="sheet-title">{{ invDetail.inventory.title || '资产盘点单' }}</div>
          <div class="sheet-meta">
            <span>盘点单号：{{ invDetail.inventory.inventoryNo }}</span>
            <span>盘点人：{{ invDetail.inventory.operator || '—' }}</span>
            <span>创建日期：{{ invDetail.inventory.createdAt ? invDetail.inventory.createdAt.slice(0, 10) : '—' }}</span>
            <span>状态：
              <el-tag size="small" :type="invDetail.inventory.status === '已完成' ? 'success' : 'warning'">{{ invDetail.inventory.status }}</el-tag>
            </span>
          </div>
        </div>
        <!-- 明细表（带框单据式） -->
        <table class="sheet-table">
          <thead>
            <tr>
              <th style="width:48px">序号</th>
              <th style="width:130px">资产编号</th>
              <th>名称</th>
              <th style="width:120px">分类</th>
              <th style="width:64px">账面</th>
              <th style="width:110px">实盘</th>
              <th style="width:60px">差异</th>
              <th>备注</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in invDetail.items" :key="row.id">
              <td>{{ i + 1 }}</td>
              <td>{{ row.assetCode || '—' }}</td>
              <td>{{ row.name || '—' }}</td>
              <td>{{ row.catName || '—' }}</td>
              <td>{{ row.bookQuantity }}</td>
              <td>
                <el-input v-if="invDetail.inventory.status !== '已完成'" v-model.number="row.actualQuantity" type="number" size="small" placeholder="未盘" @change="recalcDiff(row)" />
                <span v-else>{{ row.actualQuantity }}</span>
              </td>
              <td><span :class="row.diff > 0 ? 'diff-red' : (row.diff < 0 ? 'diff-blue' : 'diff-ok')">{{ row.diff }}</span></td>
              <td>
                <el-input v-if="invDetail.inventory.status !== '已完成'" v-model="row.note" size="small" />
                <span v-else>{{ row.note || '—' }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <!-- 汇总 -->
        <div class="sheet-summary">
          应盘 <b>{{ invDetail.items.length }}</b> 项 ｜ 实盘 <b>{{ actualCount }}</b> 项 ｜ 盘盈 <b class="diff-red">{{ profitCount }}</b> ｜ 盘亏 <b class="diff-blue">{{ lossCount }}</b>
        </div>
        <!-- 差异处理闭环（仅已完成盘点单显示） -->
        <div v-if="invDetail.inventory.status === '已完成' && invDetail.discrepancies.length" class="disc-block">
          <div class="disc-title">差异处理（{{ invDetail.discrepancies.filter((d:any)=>d.status==='待处理').length }} 项待处理 / 共 {{ invDetail.discrepancies.length }} 项）</div>
          <table class="sheet-table disc-table">
            <thead>
              <tr><th style="width:130px">资产编号</th><th>名称</th><th style="width:70px">类型</th><th style="width:70px">差异</th><th style="width:90px">状态</th><th>处置 / 说明</th></tr>
            </thead>
            <tbody>
              <tr v-for="d in invDetail.discrepancies" :key="d.id">
                <td>{{ d.assetCode || '—' }}</td>
                <td>{{ d.name || '—' }}</td>
                <td><el-tag size="small" :type="d.diffType==='盘盈'?'success':'danger'">{{ d.diffType }}</el-tag></td>
                <td><span :class="d.diff>0?'diff-red':'diff-blue'">{{ d.diff>0?'+':'' }}{{ d.diff }}</span></td>
                <td><el-tag size="small" :type="d.status==='已处理'?'success':'warning'">{{ d.status }}</el-tag></td>
                <td>
                  <template v-if="d.status==='已处理'">
                    <span>{{ d.handleAction || '—' }}</span>
                    <span v-if="d.handleNote" style="color:#888"> · {{ d.handleNote }}</span>
                  </template>
                  <template v-else>
                    <el-button size="small" type="success" @click="handleDisc(d,'盘盈入库')" v-if="d.diffType==='盘盈'">盘盈入库</el-button>
                    <el-button size="small" type="danger" @click="handleDisc(d,'盘亏报废')" v-if="d.diffType==='盘亏'">盘亏报废</el-button>
                    <el-button size="small" @click="handleDisc(d,'备注说明')">备注说明</el-button>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <!-- 落款 -->
        <div class="sheet-sign">
          <span>盘点人（签字）：____________</span>
          <span>监盘人（签字）：____________</span>
          <span>日期：____ 年 ____ 月 ____ 日</span>
        </div>
      </template>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="invVisible = false">关闭</el-button>
          <el-button @click="printInventory">打印盘点单</el-button>
          <el-button v-if="invDetail.inventory && invDetail.inventory.status !== '已完成'" type="primary" @click="saveInvItems">保存盘点</el-button>
        </span>
      </template>
    </el-dialog>

    <!-- 周期盘点计划 -->
    <el-dialog v-model="planVisible" title="周期盘点计划" width="820px" class="dialog">
      <el-form :inline="true" class="plan-form">
        <el-form-item label="计划名称" required>
          <el-input v-model="planForm.name" placeholder="如：月度全盘" style="width:160px" />
        </el-form-item>
        <el-form-item label="频率">
          <el-select v-model="planForm.frequency" style="width:110px">
            <el-option label="每月" value="每月" />
            <el-option label="每季度" value="每季度" />
            <el-option label="每年" value="每年" />
          </el-select>
        </el-form-item>
        <el-form-item label="执行日(日)">
          <el-input-number v-model="planForm.dayOfMonth" :min="1" :max="28" style="width:110px" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="savePlan">新增计划</el-button>
        </el-form-item>
      </el-form>
      <el-table :data="plans" style="width:100%" class="asset-table" v-loading="planLoading" empty-text="暂无计划">
        <el-table-column prop="name" label="计划名称" />
        <el-table-column prop="frequency" label="频率" width="90" />
        <el-table-column prop="dayOfMonth" label="执行日" width="80" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }"><el-tag size="small" :type="row.status==='启用'?'success':'info'">{{ row.status }}</el-tag></template>
        </el-table-column>
        <el-table-column prop="nextRunAt" label="下次执行" width="160" />
        <el-table-column prop="lastRunAt" label="上次生成" width="160" />
        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button size="small" @click="runPlan(row)" :disabled="row.status!=='启用'" class="op-fill-primary">立即生成</el-button>
            <el-button size="small" @click="togglePlan(row)" class="op-fill-primary">{{ row.status==='启用'?'停用':'启用' }}</el-button>
            <el-button size="small" @click="removePlan(row)" class="op-fill-danger">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="plan-tip">说明：计划用于约定周期性盘点；点击「立即生成」可手动生成盘点单，系统同时计算下次执行时间。周期自动执行可在部署端配置定时任务调用后端 <code>/asset-inventory-plans/auto</code>。</div>
    </el-dialog>

    <!-- 历史对比 -->
    <el-dialog v-model="compareVisible" title="历史盘点对比" width="900px" class="dialog">
      <div class="compare-bar">
        <span>选择已完成盘点单（至少 2 期）：</span>
        <el-select v-model="compareIds" multiple collapse-tags style="width:520px" placeholder="选择盘点单">
          <el-option v-for="inv in completedInventories" :key="inv.id" :label="`${inv.inventoryNo}（${inv.createdAt ? inv.createdAt.slice(0,10) : ''}）`" :value="inv.id" />
        </el-select>
        <el-button type="primary" @click="doCompare" :disabled="compareIds.length<2">对比</el-button>
      </div>
      <div v-if="compareLoading" v-loading="true" style="height:200px" />
      <template v-else-if="compareData">
        <div class="compare-head">
          <span v-for="inv in compareData.inventories" :key="inv.id" class="compare-col-label">{{ inv.inventoryNo }}（{{ inv.createdAt?inv.createdAt.slice(0,10):'' }}）</span>
        </div>
        <el-table :data="compareData.rows" style="width:100%" class="asset-table" max-height="420">
          <el-table-column prop="assetCode" label="资产编号" width="140" />
          <el-table-column prop="name" label="名称" />
          <el-table-column v-for="inv in compareData.inventories" :key="inv.id" :label="`${inv.inventoryNo} 实盘`">
            <template #default="{ row }">
              <span v-if="row.byInv[inv.id]">{{ row.byInv[inv.id].actualQuantity == null ? '未盘' : row.byInv[inv.id].actualQuantity }}
                <small :class="row.byInv[inv.id].diff>0?'diff-red':(row.byInv[inv.id].diff<0?'diff-blue':'')">{{ row.byInv[inv.id].diff>0?'(+'+row.byInv[inv.id].diff+')':(row.byInv[inv.id].diff<0?'('+row.byInv[inv.id].diff+')':'') }}</small>
              </span>
              <span v-else>—</span>
            </template>
          </el-table-column>
        </el-table>
      </template>
      <el-empty v-else description="请选择盘点单后点击对比" />
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch, nextTick } from 'vue'
import { useRestoreRefresh } from '../composables/useRestoreRefresh'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAiStore } from '../stores/ai'
import * as echarts from 'echarts'
import * as XLSX from 'xlsx'
import {
  getAssets, getAsset, addAsset, updateAsset, deleteAsset as apiDeleteAsset, getAssetCategories,
  getAssetSummary, getInventories, createInventory, getInventory, updateInventoryItems, completeInventory, voidInventory,
  getInventoryDiscrepancies, handleDiscrepancy, getInventoryCompare, getInventoryPlans, createInventoryPlan,
  updateInventoryPlan, deleteInventoryPlan, runInventoryPlan,
  getAssetOptions, assetIssue, assetReturn, assetRepair, assetRestore, assetScrap, getAssetLogs,
  transferAsset, importAsset, downloadAssetTemplate,
  type Asset, type AssetLog, type AssetSummary, type AssetInventory, type AssetInventoryItem,
  type AssetInventoryDiscrepancy, type AssetInventoryPlan, type AssetInventoryCompareRow
} from '../services/api'

const router = useRouter()
const route = useRoute()
const handleBack = () => router.back()

const STATUS_LIST = ['在用', '闲置', '维修', '报废']
const typeLabel = (t: string) => ({ fixed: '固定资产', intangible: '无形资产', consumable: '耗材库存' }[t] || t)
const statusTag = (s: string): any => ({ '在用': 'success', '闲置': 'info', '维修': 'warning', '报废': 'danger' }[s] || 'info')
const lowStockThreshold = 5
const expireClass = (d: string) => {
  if (!d) return ''
  const days = Math.ceil((new Date(d).getTime() - Date.now()) / 86400000)
  if (days <= 7) return 'expire-red'
  if (days <= 30) return 'expire-orange'
  return 'expire-normal'
}

const activeTab = ref('overview')
const assets = ref<Asset[]>([])
const categories = ref<any[]>([])
const options = reactive<{ departments: string[]; employees: string[] }>({ departments: [], employees: [] })
const loading = ref(false)
const summary = reactive<AssetSummary>({
  total: 0, byType: {}, byStatus: {}, depreciationTotal: 0, monthlyDepreciation: 0, expiringIntangibles: [], overdueReturns: [], idleWarnings: [],
  deptStats: [], byCategory: [], monthly: []
})
const summaryLoading = ref(false)

const ledgerType = ref('fixed')
const ledgerKeyword = ref('')
const ledgerStatus = ref('')
const ledgerDept = ref('')
const ledgerCat = ref<number | ''>('')
const showScrap = ref(false)
const currentPage = ref(1)
const pageSize = ref(10)
const total = ref(0)

// 资产调拨 / 导入 状态
const transferVisible = ref(false)
const transferring = ref(false)
const transferForm = reactive<{ id: number; name: string; assetCode: string; department: string; responsibleUser: string; location: string; remark: string }>({ id: 0, name: '', assetCode: '', department: '', responsibleUser: '', location: '', remark: '' })
const importVisible = ref(false)
const importing = ref(false)
const importFile = ref<File | null>(null)
const uploadRef = ref<any>(null)

// 变动记录
const logAction = ref('')
const logList = ref<AssetLog[]>([])
const logLoading = ref(false)

const inventories = ref<AssetInventory[]>([])
const invLoading = ref(false)
const hasOngoingInventory = computed(() => inventories.value.some(i => i.status === '进行中'))
const invStatusFilter = ref<'active' | 'all' | '进行中' | '已完成' | '已作废'>('active')
const filteredInventories = computed(() => {
  if (invStatusFilter.value === 'all') return inventories.value
  if (invStatusFilter.value === 'active') return inventories.value.filter(i => i.status === '进行中' || i.status === '已完成')
  return inventories.value.filter(i => i.status === invStatusFilter.value)
})
const invDetail = reactive<{ inventory: AssetInventory | null; items: AssetInventoryItem[]; discrepancies: AssetInventoryDiscrepancy[] }>({ inventory: null, items: [], discrepancies: [] })
const invVisible = ref(false)

const formVisible = ref(false)
const detailVisible = ref(false)
const detail = ref<{ asset: Asset; logs: AssetLog[] } | null>(null)
const opVisible = ref(false)
const opForm = reactive<{ action: string; responsibleUser: string; department: string; qty: number; opDate: string; planDate: string; purpose: string; disposal: string; vendor: string; location: string }>({ action: '', responsibleUser: '', department: '', qty: 1, opDate: '', planDate: '', purpose: '', disposal: '', vendor: '', location: '' })

const statusChart = ref<HTMLElement | null>(null)
const typeChart = ref<HTMLElement | null>(null)
const categoryChart = ref<HTMLElement | null>(null)
const trendChart = ref<HTMLElement | null>(null)

interface AssetForm {
  id: number; assetCode: string; name: string; assetType: string; categoryId: number | null
  quantity: number; unit: string; acquireDate: string; source: string; originalValue: number
  residualValue: number; depMethod: string; responsibleUser: string; department: string
  location: string; carrier: string; accountKey: string; status: string; expireDate: string
  renewNoticeDate: string; remark: string; spec: string; sn: string; unitPrice: number | null
  supplier: string; invoiceNo: string; warrantyDate: string; usefulLifeYears: number | null
  availableQuantity: number | null; batchCount: number
}
const emptyForm = (): AssetForm => ({
  id: 0, assetCode: '', name: '', assetType: 'fixed', categoryId: null, quantity: 1, unit: '台',
  acquireDate: '', source: '', originalValue: 0, residualValue: 0, depMethod: '', responsibleUser: '',
  department: '', location: '', carrier: '', accountKey: '', status: '闲置', expireDate: '', renewNoticeDate: '',
  remark: '', spec: '', sn: '', unitPrice: null, supplier: '', invoiceNo: '', warrantyDate: '',
  usefulLifeYears: null, availableQuantity: null, batchCount: 1
})
const form = ref<AssetForm>(emptyForm())

// 分类按资产类型联动
const filteredCategories = computed(() => categories.value.filter(c => c.parentType === form.value.assetType))
const onTypeChange = () => {
  // 切换类型后，若已选分类不属于新类型则清空
  if (form.value.categoryId != null) {
    const ok = categories.value.some(c => c.id === form.value.categoryId && c.parentType === form.value.assetType)
    if (!ok) form.value.categoryId = null
  }
  if (form.value.assetType === 'fixed') form.value.unit = '台'
  if (form.value.assetType === 'consumable' && form.value.availableQuantity == null) form.value.availableQuantity = form.value.quantity
}
const syncAvail = () => {
  if (form.value.assetType === 'consumable' && form.value.availableQuantity == null) form.value.availableQuantity = form.value.quantity
}

// ============ 数据加载 ============
// 组装台账查询参数；withPage=false 时返回全部匹配行（用于导出）
const buildLedgerParams = (withPage = true): Record<string, any> => {
  const p: Record<string, any> = {
    type: ledgerType.value,
    status: ledgerStatus.value || undefined,
    department: ledgerDept.value || undefined,
    categoryId: ledgerCat.value || undefined,
    keyword: ledgerKeyword.value.trim() || undefined,
    includeScrap: showScrap.value ? 'true' : 'false'
  }
  if (withPage) { p.page = currentPage.value; p.pageSize = pageSize.value }
  return p
}
const loadAssets = async () => {
  loading.value = true
  try {
    const res = await getAssets(buildLedgerParams(true))
    if (res.success) { assets.value = res.data; total.value = res.total ?? res.data.length }
    else ElMessage.error('加载资产失败')
  } catch (e) { console.error(e); ElMessage.error('加载资产失败') }
  finally { loading.value = false }
}
const loadCategories = async () => {
  try { const r = await getAssetCategories(); if (r.success) categories.value = r.data } catch (e) { console.error(e) }
}
const loadOptions = async () => {
  try { const r = await getAssetOptions(); if (r.success) { options.departments = r.data.departments; options.employees = r.data.employees } } catch (e) { console.error(e) }
}
const loadSummary = async () => {
  summaryLoading.value = true
  try { const r = await getAssetSummary(); if (r.success) Object.assign(summary, r.data) } catch (e) { console.error(e) }
  finally { summaryLoading.value = false }
}
const loadInventories = async () => {
  invLoading.value = true
  try { const r = await getInventories(); if (r.success) inventories.value = r.data } catch (e) { console.error(e) }
  finally { invLoading.value = false }
}

// 回收站恢复后立刻重拉资产、盘点计划与统计
useRestoreRefresh(() => { loadAssets(); loadSummary(); loadPlans() })

onMounted(async () => {
  await Promise.all([loadAssets(), loadCategories(), loadOptions(), loadSummary(), loadInventories()])
  // 仅当从首页「新增资产」卡片进入（带 ?action=add）才自动弹出新增弹窗；
  // 普通点击「资产管理」菜单进入时不弹窗，正常展示页面。
  if (route.query.action === 'add') openAddFromQuery()
})

// 已在资产页时再次从首页卡片进入（带 ?action=add）也能重开新增弹窗
watch(
  () => route.query.action,
  (val) => { if (val === 'add') openAddFromQuery() }
)

// ============ 概览 KPI + 图表 ============
const kpiCards = computed(() => [
  { label: '资产总数', value: summary.total, color: '#1E5AA8' },
  { label: '固定资产', value: summary.byType.fixed || 0, color: '#5B8FC9' },
  { label: '无形资产', value: summary.byType.intangible || 0, color: '#7C6BD6' },
  { label: '耗材库存', value: summary.byType.consumable || 0, color: '#3FA796' },
  { label: '临近到期(30天)', value: summary.expiringIntangibles.length, color: '#E08A3C' },
  { label: '累计折旧(元)', value: summary.depreciationTotal.toFixed(2), color: '#C0504D' },
  { label: '月折旧(元)', value: summary.monthlyDepreciation.toFixed(2), color: '#A64B8C' },
  { label: '闲置预警(>180天)', value: summary.idleWarnings.length, color: '#D98324' }
])

const renderCharts = () => {
  if (!statusChart.value || !typeChart.value) return
  const statusPie = echarts.init(statusChart.value)
  const statusData = Object.entries(summary.byStatus).map(([k, v]) => ({ name: k, value: v }))
  statusPie.setOption({
    tooltip: { trigger: 'item' }, legend: { bottom: 0 },
    series: [{ type: 'pie', radius: ['40%', '65%'], data: statusData.length ? statusData : [{ name: '暂无', value: 1 }] }]
  })
  statusPie.on('click', (p: any) => { if (p && p.name && p.name !== '暂无') drillToLedger({ status: p.name }) })
  const typeBar = echarts.init(typeChart.value)
  const typeKeys = ['fixed', 'intangible', 'consumable']
  typeBar.setOption({
    tooltip: { trigger: 'axis' }, grid: { left: 40, right: 20, top: 20, bottom: 30 },
    xAxis: { type: 'category', data: typeKeys.map(typeLabel) },
    yAxis: { type: 'value' },
    series: [{ type: 'bar', data: typeKeys.map(k => summary.byType[k] || 0), itemStyle: { color: '#1E5AA8' } }]
  })
  typeBar.on('click', (p: any) => {
    const idx = typeKeys.findIndex(k => typeLabel(k) === (p && p.name))
    if (idx >= 0) drillToLedger({ type: typeKeys[idx] })
  })
}

const renderStatsCharts = () => {
  if (!categoryChart.value || !trendChart.value) return
  const pie = echarts.init(categoryChart.value)
  const catData = summary.byCategory.map(c => ({ name: c.categoryName, value: c.count }))
  pie.setOption({
    tooltip: { trigger: 'item' }, legend: { bottom: 0, type: 'scroll' },
    series: [{ type: 'pie', radius: ['40%', '65%'], data: catData.length ? catData : [{ name: '暂无', value: 1 }] }]
  })
  pie.on('click', (p: any) => {
    const cat = categories.value.find(c => c.name === (p && p.name))
    if (cat) drillToLedger({ type: cat.parentType, categoryId: cat.id })
  })
  const line = echarts.init(trendChart.value)
  const months = summary.monthly.map(m => m.month)
  const counts = summary.monthly.map(m => m.count)
  line.setOption({
    tooltip: { trigger: 'axis' }, grid: { left: 40, right: 20, top: 20, bottom: 40 },
    xAxis: { type: 'category', data: months.length ? months : ['无数据'] },
    yAxis: { type: 'value' },
    series: [{ type: 'line', smooth: true, data: counts, itemStyle: { color: '#7C6BD6' }, areaStyle: { opacity: 0.15 } }]
  })
}

const drillKpi = (k: { label: string }) => {
  const map: Record<string, string> = { '固定资产': 'fixed', '无形资产': 'intangible', '耗材库存': 'consumable' }
  if (map[k.label]) drillToLedger({ type: map[k.label] })
  else if (k.label === '资产总数') drillToLedger({})
}

watch(activeTab, async (t) => {
  await nextTick()
  if (t === 'overview') renderCharts()
  if (t === 'stats') renderStatsCharts()
  if (t === 'logs') loadLogs()
})
watch([() => summary.byStatus, () => summary.byType], async () => {
  if (activeTab.value === 'overview') { await nextTick(); renderCharts() }
})
watch([() => summary.deptStats, () => summary.byCategory, () => summary.monthly], async () => {
  if (activeTab.value === 'stats') { await nextTick(); renderStatsCharts() }
})

// ============ 台账 ============
// 台账分类下拉（随类型联动）
const ledgerCatOptions = computed(() => categories.value.filter(c => c.parentType === ledgerType.value))
// 筛选/分页变化即向后端重新拉取（服务端分页）
watch([ledgerType, ledgerStatus, ledgerDept, ledgerCat, showScrap], () => {
  currentPage.value = 1
  loadAssets()
})
let kwTimer: any = null
watch(ledgerKeyword, () => {
  if (kwTimer) clearTimeout(kwTimer)
  kwTimer = setTimeout(() => { currentPage.value = 1; loadAssets() }, 300)
})
const onLedgerTypeChange = () => { ledgerCat.value = ''; currentPage.value = 1 }
const ledgerRowClass = ({ row }: { row: Asset }): string => row.status === '报废' ? 'asset-scraped-row' : ''

// 资产调拨
const openTransfer = (row: Asset) => {
  transferForm.id = row.id
  transferForm.name = row.name
  transferForm.assetCode = row.assetCode
  transferForm.department = row.department || ''
  transferForm.responsibleUser = row.responsibleUser || ''
  transferForm.location = row.location || ''
  transferForm.remark = ''
  transferVisible.value = true
}
const submitTransfer = async () => {
  transferring.value = true
  try {
    const res = await transferAsset(transferForm.id, {
      department: transferForm.department,
      responsibleUser: transferForm.responsibleUser,
      location: transferForm.location,
      remark: transferForm.remark
    })
    if (res.success) { ElMessage.success('调拨成功'); transferVisible.value = false; await Promise.all([loadAssets(), loadSummary()]) }
    else ElMessage.error(res.message || '调拨失败')
  } catch (e) { console.error(e); ElMessage.error('调拨失败') }
  finally { transferring.value = false }
}

// 资产 Excel 导入
const onImportFileChange = (file: any) => { importFile.value = file && file.raw ? file.raw : null }
const downloadTemplate = async () => {
  try {
    const blob = await downloadAssetTemplate()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'asset_import_template.xlsx'; a.click()
    URL.revokeObjectURL(url)
  } catch (e) { console.error(e); ElMessage.error('下载模板失败') }
}
const submitImport = async () => {
  if (!importFile.value) { ElMessage.warning('请先选择 Excel 文件'); return }
  importing.value = true
  try {
    const res = await importAsset(importFile.value)
    if (res.success) {
      const d = res.data || {}
      let msg = `导入完成：成功 ${d.imported ?? 0} 条，跳过 ${d.skipped ?? 0} 条`
      if (d.errors && d.errors.length) msg += `；部分失败：${d.errors.slice(0, 3).join('；')}`
      ElMessage.success(msg)
      importVisible.value = false
      importFile.value = null
      if (uploadRef.value) uploadRef.value.clearFiles()
      await Promise.all([loadAssets(), loadSummary()])
    } else ElMessage.error(res.message || '导入失败')
  } catch (e) { console.error(e); ElMessage.error('导入失败') }
  finally { importing.value = false }
}

// 概览 / 统计 下钻到台账：根据筛选条件切换并定位
const drillToLedger = (opt: { type?: string; status?: string; department?: string; categoryId?: number | '' }) => {
  if (opt.type) ledgerType.value = opt.type
  ledgerStatus.value = opt.status || ''
  ledgerDept.value = opt.department || ''
  ledgerCat.value = opt.categoryId !== undefined ? opt.categoryId : ''
  currentPage.value = 1
  activeTab.value = 'ledger'
}

const openAddDialog = () => { form.value = emptyForm(); formVisible.value = true }
// 首页「新增资产」卡片入口：落到资产台账页签并弹出新增框
const aiStore = useAiStore()
const openAddFromQuery = () => { activeTab.value = 'ledger'; openAddDialog(); applyAiPrefill() }

// 宏小助「帮我填好」：若有待填充指令则写入表单默认值（须在 openAddDialog 重置之后）
const applyAiPrefill = () => {
  const p = aiStore.pendingPrefill
  if (p && p.target === 'asset') {
    const d = p.data || {}
    if (d.acquireDate) form.value.acquireDate = d.acquireDate
    if (d.status) form.value.status = d.status
    if (d.department) form.value.department = d.department
    aiStore.clearPrefill()
  }
}
const editAsset = (a: Asset) => {
  form.value = { ...emptyForm(), ...a, categoryId: a.categoryId ?? null, availableQuantity: a.availableQuantity ?? null } as AssetForm
  formVisible.value = true
}
const saveAsset = async () => {
  if (!form.value.name) { ElMessage.warning('请输入资产名称'); return }
  // 规范化：固定资产数量恒为 1（由批量入库数量控制）；耗材可用数量默认=数量
  if (form.value.assetType === 'fixed') form.value.quantity = 1
  if (form.value.assetType === 'consumable' && (form.value.availableQuantity == null)) form.value.availableQuantity = form.value.quantity
  loading.value = true
  try {
    const payload = { ...form.value }
    const res = form.value.id ? await updateAsset(payload as any) : await addAsset(payload)
    if (res.success) {
      await Promise.all([loadAssets(), loadSummary()])
      formVisible.value = false
      ElMessage.success(form.value.id ? '更新成功' : '新增成功')
    } else ElMessage.error(res.message || '保存失败')
  } catch (e) { console.error(e); ElMessage.error('保存失败') }
  finally { loading.value = false }
}
const removeAsset = async (row: Asset) => {
  try {
    const isScrap = row.status === '报废'
    const msg = isScrap
      ? `该资产已报废，删除后将连同其全部生命周期轨迹一并永久移除，且不可恢复。确认删除「${row.assetCode} ${row.name}」吗？`
      : '确定要删除该资产吗？相关轨迹也会一并删除。'
    await ElMessageBox.confirm(msg, isScrap ? '报废资产删除确认' : '警告', { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' })
    const res = await apiDeleteAsset(row.id)
    if (res.success) { await Promise.all([loadAssets(), loadSummary()]); ElMessage.success('删除成功') }
    else ElMessage.error('删除失败')
  } catch (e) { if (e !== 'cancel') console.error(e) }
}
const viewDetail = async (a: Asset) => {
  try {
    const res = await getAsset(a.id)
    if (res.success) { detail.value = res.data; detailVisible.value = true }
    else ElMessage.error('获取详情失败')
  } catch (e) { console.error(e); ElMessage.error('获取详情失败') }
}
const quickOp = async (row: Asset, action: string) => {
  await viewDetail(row)
  detailVisible.value = false
  openOp(action)
}
const copyCode = async () => {
  if (!detail.value) return
  try {
    await navigator.clipboard.writeText(detail.value.asset.assetCode)
    ElMessage.success('资产编号已复制')
  } catch (e) { console.error(e); ElMessage.error('复制失败，请手动选择复制') }
}

// ============ 生命周期操作 ============
const todayStr = () => new Date().toISOString().slice(0, 10)
const openOp = (action: string) => {
  if (!detail.value) return
  opForm.action = action
  opForm.responsibleUser = detail.value.asset.responsibleUser || ''
  opForm.department = detail.value.asset.department || ''
  opForm.qty = 1
  opForm.opDate = todayStr()
  opForm.planDate = ''
  opForm.purpose = ''
  opForm.disposal = ''
  opForm.vendor = ''
  opForm.location = detail.value.asset.location || ''
  opVisible.value = true
}
const submitOp = async () => {
  if (!detail.value) return
  const id = detail.value.asset.id
  const a = detail.value.asset
  if (opForm.action === '报废') {
    try {
      await ElMessageBox.confirm(`确认将资产「${a.name}」${a.assetType === 'consumable' ? `的 ${opForm.qty} ${a.unit}` : ''}标记为报废？`, '报废确认', { type: 'warning', confirmButtonText: '确认报废', cancelButtonText: '取消' })
    } catch (e) { if (e === 'cancel') return }
  }
  loading.value = true
  try {
    let res
    const base = { opDate: opForm.opDate || null, purpose: opForm.purpose || null, location: opForm.location || null }
    if (opForm.action === '领用') res = await assetIssue(id, { responsibleUser: opForm.responsibleUser, department: opForm.department, qty: opForm.qty, planDate: opForm.planDate || null, ...base })
    else if (opForm.action === '归还') res = await assetReturn(id, { qty: opForm.qty, ...base })
    else if (opForm.action === '维修') res = await assetRepair(id, { planDate: opForm.planDate || null, vendor: opForm.vendor || null, ...base })
    else if (opForm.action === '恢复') res = await assetRestore(id, base)
    else if (opForm.action === '报废') res = await assetScrap(id, { qty: opForm.qty, disposal: opForm.disposal || null, vendor: opForm.vendor || null, ...base })
    else res = { success: false, message: '未知操作' }
    if (res.success) {
      await Promise.all([loadAssets(), loadSummary()])
      const r = await getAsset(id)
      if (r.success) detail.value = r.data
      opVisible.value = false
      ElMessage.success(`「${opForm.action}」操作成功`)
    } else ElMessage.error(res.message || '操作失败')
  } catch (e) { console.error(e); ElMessage.error('操作失败') }
  finally { loading.value = false }
}

// ============ 盘点 ============
const createInventorySheet = async () => {
  try {
    const res = await createInventory()
    if (res.success) { await loadInventories(); ElMessage.success('盘点单已创建') }
    else ElMessage.error(res.message || '创建失败')
  } catch (e) { console.error(e); ElMessage.error('创建失败') }
}
const openInventory = async (inv: AssetInventory) => {
  try {
    const res = await getInventory(inv.id)
    if (res.success) {
      invDetail.inventory = res.data.inventory
      invDetail.items = res.data.items.map((it: any) => ({ ...it, actualQuantity: it.actualQuantity === null ? null : it.actualQuantity }))
      invDetail.discrepancies = res.data.discrepancies || []
      invVisible.value = true
    } else ElMessage.error('获取盘点明细失败')
  } catch (e) { console.error(e); ElMessage.error('获取盘点明细失败') }
}
const recalcDiff = (row: any) => {
  const actual = (row.actualQuantity === '' || row.actualQuantity === null || row.actualQuantity === undefined) ? null : Number(row.actualQuantity)
  row.diff = actual === null ? 0 : actual - Number(row.bookQuantity || 0)
}
const saveInvItems = async () => {
  if (!invDetail.inventory) return
  try {
    const items = invDetail.items.map(it => ({ id: it.id, bookQuantity: it.bookQuantity, actualQuantity: it.actualQuantity, note: it.note || '' }))
    const res = await updateInventoryItems(invDetail.inventory.id, items)
    if (res.success) { await loadInventories(); invVisible.value = false; ElMessage.success('盘点明细已保存') }
    else ElMessage.error(res.message || '保存失败')
  } catch (e) { console.error(e); ElMessage.error('保存失败') }
}
const completeInv = async (inv: AssetInventory) => {
  try {
    await ElMessageBox.confirm(`确定完成盘点单 ${inv.inventoryNo} 吗？完成后不可再修改。`, '提示', { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' })
    const res = await completeInventory(inv.id)
    if (res.success) { await loadInventories(); invVisible.value = false; ElMessage.success('盘点已完成') }
    else ElMessage.error(res.message || '完成失败')
  } catch (e) { if (e !== 'cancel') { console.error(e); ElMessage.error('完成失败，请检查网络或后端是否已更新到含「完成/作废」接口的版本') } }
}
const voidInv = async (inv: AssetInventory) => {
  try {
    await ElMessageBox.confirm(`确定作废盘点单 ${inv.inventoryNo} 吗？作废后该单不可再盘点，且不可恢复。`, '作废确认', { confirmButtonText: '确定作废', cancelButtonText: '取消', type: 'warning' })
    const res = await voidInventory(inv.id)
    if (res.success) { await loadInventories(); ElMessage.success('盘点单已作废') }
    else ElMessage.error(res.message || '作废失败')
  } catch (e) { if (e !== 'cancel') { console.error(e); ElMessage.error('作废失败，请检查网络或后端是否已更新到含「完成/作废」接口的版本') } }
}
const actualCount = computed(() => (invDetail.items || []).filter(r => r.actualQuantity != null && r.actualQuantity !== '').length)
const profitCount = computed(() => (invDetail.items || []).reduce((s, r) => s + (Number(r.actualQuantity || 0) > Number(r.bookQuantity || 0) ? Number(r.actualQuantity) - Number(r.bookQuantity) : 0), 0))
const lossCount = computed(() => (invDetail.items || []).reduce((s, r) => s + (Number(r.actualQuantity || 0) < Number(r.bookQuantity || 0) ? Number(r.bookQuantity) - Number(r.actualQuantity) : 0), 0))
const printInventory = () => {
  if (!invDetail.inventory) return
  const inv = invDetail.inventory
  const items = invDetail.items || []
  const rows = items.map((r, i) => `<tr>
    <td>${i + 1}</td><td>${r.assetCode || ''}</td><td>${r.name || ''}</td><td>${r.catName || ''}</td>
    <td>${Number(r.bookQuantity || 0)}</td><td>${r.actualQuantity == null || r.actualQuantity === '' ? '' : Number(r.actualQuantity)}</td>
    <td>${Number(r.diff || 0)}</td><td>${r.note || ''}</td></tr>`).join('')
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
    <title>盘点单 ${inv.inventoryNo}</title>
    <style>
      body{font-family:"Microsoft YaHei",sans-serif;padding:32px;color:#222}
      h1{text-align:center;font-size:22px;margin:0 0 4px}
      .meta{display:flex;justify-content:space-between;font-size:13px;margin:6px 0 16px;color:#555}
      table{width:100%;border-collapse:collapse;font-size:13px}
      th,td{border:1px solid #333;padding:6px 8px;text-align:center}
      th{background:#f2f2f2}
      td:nth-child(3){text-align:left}
      .sum{margin-top:14px;font-size:14px}
      .sign{display:flex;justify-content:space-between;margin-top:40px;font-size:14px}
      @media print{.noprint{display:none}}
    </style></head><body>
    <h1>${inv.title || '资产盘点单'}</h1>
    <div class="meta"><span>盘点单号：${inv.inventoryNo}</span><span>盘点人：${inv.operator || ''}</span><span>创建日期：${inv.createdAt ? inv.createdAt.slice(0, 10) : ''}</span><span>状态：${inv.status}</span></div>
    <table><thead><tr><th>序号</th><th>资产编号</th><th>名称</th><th>分类</th><th>账面</th><th>实盘</th><th>差异</th><th>备注</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <div class="sum">应盘 ${items.length} 项 ｜ 实盘 ${actualCount.value} 项 ｜ 盘盈 ${profitCount.value} ｜ 盘亏 ${lossCount.value}</div>
    <div class="sign"><span>盘点人（签字）：____________</span><span>监盘人（签字）：____________</span><span>日期：____ 年 ____ 月 ____ 日</span></div>
    <script>window.onload=function(){window.print()}<\/script>
    </body></html>`
  const w = window.open('', '_blank')
  if (!w) { ElMessage.error('浏览器拦截了打印窗口，请允许弹出窗口'); return }
  w.document.write(html)
  w.document.close()
}

// ============ 统计 ============
const exportExcel = async () => {
  try {
    // 导出全量台账（忽略分页；含报废，与历史行为一致）
    const res = await getAssets({ includeScrap: 'true' })
    if (!res.success) { ElMessage.error('导出数据获取失败'); return }
    const rows = (res.data || []).map(a => ({
      资产编号: a.assetCode, 名称: a.name, 类型: typeLabel(a.assetType), 分类: a.categoryName || '',
      规格型号: a.spec || '', 责任人: a.responsibleUser, 部门: a.department, 状态: a.status,
      数量: a.quantity, 单位: a.unit,
      可用数量: a.availableQuantity == null ? a.quantity : a.availableQuantity,
      原值: a.originalValue, 残值: a.residualValue, 供应商: a.supplier || '', 发票号: a.invoiceNo || '',
      获取日期: a.acquireDate, 到期日: a.expireDate || ''
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '资产台账')
    XLSX.writeFile(wb, `资产台账_${new Date().toISOString().slice(0, 10)}.xlsx`)
    ElMessage.success('导出成功')
  } catch (e) { console.error(e); ElMessage.error('导出失败') }
}

// ============ 差异处理闭环 ============
const handleDisc = async (d: AssetInventoryDiscrepancy, action: string) => {
  try {
    let note = ''
    if (action === '备注说明') {
      const { value } = await ElMessageBox.prompt('请输入差异说明', '差异处理', { confirmButtonText: '确定', cancelButtonText: '取消', inputType: 'textarea' })
      note = value || ''
    } else {
      await ElMessageBox.confirm(`确认将差异「${d.assetCode} ${d.name}」标记为「${action}」？`, '差异处理', { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' })
    }
    if (!invDetail.inventory) return
    const res = await handleDiscrepancy(invDetail.inventory.id, d.id, { handleAction: action, handleNote: note })
    if (res.success) {
      const r = await getInventory(invDetail.inventory.id)
      if (r.success) { invDetail.discrepancies = r.data.discrepancies || []; invDetail.inventory = r.data.inventory; invDetail.items = r.data.items }
      ElMessage.success('差异已处置')
    } else ElMessage.error(res.message || '处置失败')
  } catch (e) { if (e !== 'cancel') { console.error(e); ElMessage.error('处置失败') } }
}

// ============ 周期盘点计划 ============
const planVisible = ref(false)
const plans = ref<AssetInventoryPlan[]>([])
const planLoading = ref(false)
const planForm = reactive<{ name: string; frequency: string; dayOfMonth: number }>({ name: '', frequency: '每月', dayOfMonth: 1 })
const openPlanDialog = async () => { planVisible.value = true; await loadPlans() }
const loadPlans = async () => {
  planLoading.value = true
  try {
    const res = await getInventoryPlans()
    if (res.success) plans.value = res.data
    else ElMessage.error('加载计划失败')
  } catch (e) { console.error(e); ElMessage.error('加载计划失败') }
  finally { planLoading.value = false }
}
const savePlan = async () => {
  if (!planForm.name.trim()) { ElMessage.warning('请填写计划名称'); return }
  try {
    const res = await createInventoryPlan({ name: planForm.name.trim(), frequency: planForm.frequency, dayOfMonth: planForm.dayOfMonth, status: '启用' })
    if (res.success) { planForm.name = ''; await loadPlans(); ElMessage.success('计划已创建') }
    else ElMessage.error(res.message || '创建失败')
  } catch (e) { console.error(e); ElMessage.error('创建失败') }
}
const runPlan = async (p: AssetInventoryPlan) => {
  try {
    await ElMessageBox.confirm(`立即按「${p.name}」生成一张盘点单？`, '生成盘点单', { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' })
    const res = await runInventoryPlan(p.id)
    if (res.success) { await Promise.all([loadPlans(), loadInventories()]); ElMessage.success(res.message || '已生成') }
    else ElMessage.error(res.message || '生成失败')
  } catch (e) { if (e !== 'cancel') { console.error(e); ElMessage.error('生成失败') } }
}
const togglePlan = async (p: AssetInventoryPlan) => {
  try {
    const res = await updateInventoryPlan(p.id, { status: p.status === '启用' ? '停用' : '启用' })
    if (res.success) { await loadPlans(); ElMessage.success('已更新') }
    else ElMessage.error(res.message || '更新失败')
  } catch (e) { console.error(e); ElMessage.error('更新失败') }
}
const removePlan = async (p: AssetInventoryPlan) => {
  try {
    await ElMessageBox.confirm(`确认删除计划「${p.name}」？`, '删除计划', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    const res = await deleteInventoryPlan(p.id)
    if (res.success) { await loadPlans(); ElMessage.success('已删除') }
    else ElMessage.error(res.message || '删除失败')
  } catch (e) { if (e !== 'cancel') { console.error(e); ElMessage.error('删除失败') } }
}

// ============ 历史对比 ============
const compareVisible = ref(false)
const compareIds = ref<number[]>([])
const compareData = ref<{ inventories: AssetInventory[]; rows: AssetInventoryCompareRow[] } | null>(null)
const compareLoading = ref(false)
const completedInventories = computed(() => inventories.value.filter(i => i.status === '已完成'))
const openCompareDialog = () => { compareVisible.value = true; compareIds.value = []; compareData.value = null }
const doCompare = async () => {
  if (compareIds.value.length < 2) { ElMessage.warning('请至少选择两期盘点单'); return }
  compareLoading.value = true
  try {
    const res = await getInventoryCompare(compareIds.value)
    if (res.success) compareData.value = res.data
    else ElMessage.error(res.message || '对比失败')
  } catch (e) { console.error(e); ElMessage.error('对比失败') }
  finally { compareLoading.value = false }
}

// ============ 变动记录 ============
const logTag = (action: string): any => ({ '领用': 'warning', '归还': 'success', '维修': 'warning', '恢复': 'success', '报废': 'danger', '入库': 'info', '盘点调整': 'danger' }[action] || 'info')
const loadLogs = async () => {
  logLoading.value = true
  try {
    const res = await getAssetLogs(logAction.value || undefined)
    if (res.success) logList.value = res.data
    else ElMessage.error('加载变动记录失败')
  } catch (e) { console.error(e); ElMessage.error('加载变动记录失败') }
  finally { logLoading.value = false }
}
const exportLogs = () => {
  try {
    const rows = logList.value.map(l => ({
      时间: l.opDate || l.createdAt, 动作: l.action, 资产编号: l.assetCode || '', 名称: l.assetName || '',
      数量: l.qty && l.qty !== 1 ? l.qty : (l.qty ? 1 : ''),
      领用_处置: l.recipient ? `${l.recipient}${l.recipientDept ? '(' + l.recipientDept + ')' : ''}` : (l.disposal || ''),
      操作人: l.operator, 事由_说明: l.purpose || l.detail || ''
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '变动记录')
    XLSX.writeFile(wb, `资产变动记录_${new Date().toISOString().slice(0, 10)}.xlsx`)
    ElMessage.success('导出成功')
  } catch (e) { console.error(e); ElMessage.error('导出失败') }
}

const handleSizeChange = (s: number) => { pageSize.value = s; currentPage.value = 1; loadAssets() }
const handleCurrentChange = (c: number) => { currentPage.value = c; loadAssets() }
</script>

<style scoped>
.asset-mgmt-container { width:100%; height:100vh; display:flex; flex-direction:column; position:relative; overflow:hidden; background:#E4EDF2; }
.header { background:rgba(255,255,255,0.9); backdrop-filter:blur(10px); border-bottom:1px solid rgba(30,90,168,0.3); padding:0 2rem; height:60px; display:flex; align-items:center; justify-content:space-between; position:relative; z-index:100; box-shadow:0 2px 10px rgba(0,0,0,0.1); }
.logo { position:relative; display:flex; align-items:center; }
.logo-text { font-size:1.5rem; font-weight:bold; color:#333; text-shadow:0 0 10px rgba(30,90,168,0.3); }
.logo-glow { position:absolute; top:-50%; left:-20%; width:140%; height:200%; background:linear-gradient(45deg, transparent, rgba(30,90,168,0.3), transparent); filter:blur(20px); animation:glow 3s ease-in-out infinite; }
@keyframes glow { 0%,100%{opacity:0.3} 50%{opacity:0.6} }
.nav { display:flex; gap:1rem; align-items:center; justify-content:flex-end; width:100%; max-width:720px; }
.nav-item { white-space:nowrap; flex-shrink:0; color:rgba(51,51,51,0.8); text-decoration:none; padding:0.5rem 1rem; border-radius:6px; transition:all 0.3s ease; position:relative; overflow:hidden; border:none; background:none; cursor:pointer; font-size:14px; font-weight:500; }
.nav-item::before { content:''; position:absolute; top:0; left:-100%; width:100%; height:100%; background:linear-gradient(90deg, transparent, rgba(30,90,168,0.2), transparent); transition:left 0.3s ease; }
.nav-item:hover::before, .nav-item.active::before { left:100%; }
.nav-item:hover, .nav-item.active { color:#333; background:rgba(30,90,168,0.2); box-shadow:0 0 15px rgba(30,90,168,0.3); }
.logout-btn { white-space:nowrap; flex-shrink:0; background:rgba(244,67,54,0.1); color:#f44336; border:1px solid rgba(244,67,54,0.3); border-radius:6px; padding:0.5rem 1rem; cursor:pointer; transition:all 0.3s ease; position:relative; overflow:hidden; font-size:14px; font-weight:500; }
.logout-btn::before { content:''; position:absolute; top:0; left:-100%; width:100%; height:100%; background:linear-gradient(90deg, transparent, rgba(244,67,54,0.2), transparent); transition:left 0.3s ease; }
.logout-btn:hover::before { left:100%; }
.logout-btn:hover { background:rgba(244,67,54,0.2); box-shadow:0 0 15px rgba(244,67,54,0.2); }
.main-content { flex:1; overflow-y:auto; padding:2rem; }
.content-wrapper { max-width:1200px; margin:0 auto; }
.asset-tabs { background:rgba(255,255,255,0.8); border:1px solid rgba(30,90,168,0.3); border-radius:12px; padding:1rem 1.5rem; box-shadow:0 4px 12px rgba(0,0,0,0.1); backdrop-filter:blur(5px); }
.kpi-row { display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:1rem; margin-bottom:1.5rem; }
.kpi-card { background:rgba(255,255,255,0.95); border:1px solid rgba(30,90,168,0.2); border-top:3px solid #1E5AA8; border-radius:10px; padding:1rem 1.2rem; box-shadow:0 2px 8px rgba(0,0,0,0.06); cursor:pointer; transition:transform .15s, box-shadow .15s; }
.kpi-card:hover { transform:translateY(-3px); box-shadow:0 6px 16px rgba(30,90,168,0.18); }
.kpi-value { font-size:1.8rem; font-weight:700; color:#1E5AA8; }
.kpi-label { font-size:0.85rem; color:rgba(51,51,51,0.6); margin-top:0.3rem; }
.chart-row { display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin-bottom:1.5rem; }
.chart-card { border-radius:10px; }
.chart-title { font-weight:600; color:#333; }
.warn-count { margin-left:10px; background:#E08A3C; color:#fff; border-radius:10px; padding:1px 10px; font-size:12px; }
.chart-box { height:240px; }
.warn-card { border-radius:10px; margin-bottom:1rem; }
.section-header { display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:1rem; }
.title-icon { width:30px; height:30px; background:linear-gradient(45deg,#1E5AA8,#5B8FC9); border-radius:8px; display:flex; align-items:center; justify-content:center; color:#fff; }
.title-icon svg { width:16px; height:16px; }
.add-btn { background:linear-gradient(45deg,#1E5AA8,#5B8FC9)!important; border:none!important; border-radius:8px!important; padding:0.5rem 1.5rem!important; font-weight:600!important; box-shadow:0 4px 15px rgba(30,90,168,0.4)!important; }
.add-btn:hover { transform:translateY(-2px)!important; box-shadow:0 6px 20px rgba(30,90,168,0.6)!important; }
.search-filter { display:flex; gap:1rem; margin-bottom:1.2rem; flex-wrap:wrap; }
.search-input { flex:1; min-width:280px; }
.asset-table { background:rgba(255,255,255,0.9)!important; border-radius:8px!important; overflow:hidden!important; box-shadow:0 2px 5px rgba(0,0,0,0.1)!important; }
.asset-table th { background:rgba(30,90,168,0.2)!important; color:#333!important; font-weight:600!important; }
.asset-table td { color:rgba(51,51,51,0.8)!important; }
.asset-table tr:hover { background:rgba(30,90,168,0.1)!important; }
.asset-table .asset-scraped-row { opacity:0.55; background:rgba(180,180,180,0.12)!important; }
.asset-table .asset-scraped-row:hover { opacity:0.7; }
.diff-red { color:#f44336; font-weight:600; }
.diff-blue { color:#1E5AA8; font-weight:600; }
.diff-ok { color:#3FA796; }
.expire-red { color:#f44336; font-weight:600; }
.expire-orange { color:#E08A3C; font-weight:600; }
.expire-normal { color:#333; }
.edit-btn { background:rgba(30,90,168,0.2)!important; color:#1E5AA8!important; border:1px solid rgba(30,90,168,0.4)!important; border-radius:6px!important; margin-right:8px!important; }
.edit-btn:hover { background:rgba(30,90,168,0.3)!important; }
.delete-btn { background:rgba(244,67,54,0.2)!important; color:#f44336!important; border:1px solid rgba(244,67,54,0.4)!important; border-radius:6px!important; }
.delete-btn:hover { background:rgba(244,67,54,0.3)!important; }
.pagination { display:flex; justify-content:flex-end; margin-top:1.2rem; }
.footer { background:rgba(255,255,255,0.9); backdrop-filter:blur(10px); border-top:1px solid rgba(30,90,168,0.3); padding:1rem 2rem; text-align:center; color:rgba(51,51,51,0.6); }
.dialog { background:rgba(255,255,255,0.95)!important; border:1px solid rgba(30,90,168,0.3)!important; border-radius:12px!important; box-shadow:0 8px 32px rgba(0,0,0,0.1)!important; }
.dialog .el-dialog__title { color:#333!important; font-weight:600!important; }
.dialog .el-form-item__label { color:rgba(51,51,51,0.8)!important; font-weight:500!important; }
/* 新增/编辑资产：资产类型与分类强制同一行、两列等宽，避免被全局样式或窄视口挤成上下两行 */
.asset-type-row { display:flex!important; flex-direction:row!important; flex-wrap:nowrap!important; align-items:flex-start!important; gap:12px; }
.asset-type-col { flex:1 1 0!important; min-width:0!important; }
.detail-dialog .el-descriptions__label { color:rgba(51,51,51,0.7)!important; background:rgba(30,90,168,0.08)!important; }
.detail-dialog .el-descriptions__content { color:#333!important; }
.main-content::-webkit-scrollbar { width:8px; }
.main-content::-webkit-scrollbar-thumb { background:rgba(30,90,168,0.5); border-radius:4px; }

/* 盘点单据式 */
.sheet-head { border-bottom:2px solid #1E5AA8; padding-bottom:10px; margin-bottom:14px; }
.sheet-title { text-align:center; font-size:20px; font-weight:700; color:#1E5AA8; margin-bottom:8px; }
.sheet-meta { display:flex; flex-wrap:wrap; gap:16px; font-size:13px; color:#555; justify-content:center; }
.sheet-table { width:100%; border-collapse:collapse; font-size:13px; }
.sheet-table th, .sheet-table td { border:1px solid #bbb; padding:7px 8px; text-align:center; }
.sheet-table th { background:#eef3f9; color:#333; font-weight:600; }
.sheet-table td:nth-child(3) { text-align:left; }
.sheet-summary { margin-top:14px; font-size:14px; color:#333; }
.sheet-sign { display:flex; justify-content:space-between; margin-top:38px; font-size:13px; color:#555; flex-wrap:wrap; gap:12px; }
.diff-red { color:#c0504d; font-weight:600; }
.diff-blue { color:#2e7d32; font-weight:600; }
.diff-ok { color:#888; }
/* 差异处理闭环 */
.disc-block { margin-top:18px; border:1px solid #e3e8ef; border-radius:8px; padding:12px 14px; background:#fafbfc; }
.disc-title { font-size:14px; font-weight:600; color:#333; margin-bottom:10px; }
.disc-table { font-size:12px; }
.disc-table th, .disc-table td { padding:5px 6px; }
.disc-table td:nth-child(2) { text-align:left; }
/* 周期计划 / 历史对比 */
.plan-form { margin-bottom:12px; }
.plan-tip { margin-top:12px; font-size:12px; color:#888; line-height:1.6; }
.plan-tip code { background:#f0f3f7; padding:1px 5px; border-radius:4px; color:#1E5AA8; }
.compare-bar { display:flex; align-items:center; gap:12px; margin-bottom:14px; flex-wrap:wrap; }
.compare-head { display:none; }
.compare-col-label { font-size:13px; color:#555; }

/* 全站顶栏统一：图标+文字横排 */
.nav-icon { display:inline-flex; align-items:center; margin-right:5px; font-size:15px; line-height:1; }
.nav-label { margin-left:2px; }
</style>
