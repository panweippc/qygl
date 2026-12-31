<template>
  <div class="approval-center-container">
    <header class="header">
      <div class="logo">
        <span class="logo-text">宏友智慧办公平台</span>
        <div class="logo-glow"></div>
      </div>
      <nav class="nav">
        <router-link to="/" class="nav-item"><span class="nav-icon">🏠</span>首页</router-link>
        <router-link to="/oa-office" class="nav-item active"><span class="nav-icon">📋</span>审批中心</router-link>
        <button class="nav-item logout-btn" @click="handleBack"><span class="nav-icon">↩</span>返回</button>
      </nav>
    </header>

    <main class="main-content">
      <div class="content-wrapper">
        <div class="page-header">
          <div class="header-left">
            <h2 class="section-title">
              <span class="title-icon">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM11 17H7V10H11V17ZM17 17H13V7H17V17Z"/>
                </svg>
              </span>
              审批中心
            </h2>
            <p class="page-subtitle">请假、报销、会议申请统一管理平台</p>
          </div>
          <div class="header-right">
            <div class="search-box">
              <el-input
                v-model="searchKeyword"
                placeholder="搜索申请..."
                prefix-icon="Search"
                clearable
                @input="handleSearch"
              />
            </div>
          </div>
        </div>

        <div class="stats-bar">
          <div class="stat-item" v-for="stat in approvalStats" :key="stat.key" :class="stat.key" @click="openStatDetail(stat.key)">
            <div class="stat-icon-wrapper" :style="{ background: stat.gradient }">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path :d="stat.icon"/>
              </svg>
            </div>
            <div class="stat-content">
              <span class="stat-number">{{ stat.value }}</span>
              <span class="stat-name">{{ stat.label }}</span>
            </div>
            <div class="stat-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg></div>
          </div>
        </div>

        <div class="tabs-container">
          <div class="tabs-header">
            <div class="custom-tabs">
              <div
                v-for="tab in tabs"
                :key="tab.name"
                class="tab-item"
                :class="{ active: activeTab === tab.name }"
                @click="activeTab = tab.name"
              >
                <span class="tab-icon">{{ tab.icon }}</span>
                <span class="tab-label">{{ tab.label }}</span>
                <span v-if="tab.badge > 0" class="tab-badge" :class="tab.badgeType === 'gray' ? 'tab-badge-gray' : ''">{{ tab.badge }}</span>
              </div>
            </div>
            <div class="view-toggle">
              <button
                class="toggle-btn active"
                title="表格视图"
              >
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/></svg>
              </button>
            </div>
          </div>

          <div class="tab-content">
            <div v-show="activeTab === 'leave'" class="tab-panel">
              <LeavePanel
                ref="leavePanelRef"
                @update:badge="(p) => onPanelBadge('leave', p)"
                :isAdmin="isAdminComputed"
                :canDistribute="canDistribute"
                :currentUser="currentUsername"
                :searchKeyword="searchKeyword"
                :viewMode="viewMode"
                :allEmployees="allEmployees"
                :approverEmployees="approverEmployees"
                :allDistributedRecords="allDistributedRecords"
                :subTab="defaultSubTab"
                :noticeRecords="noticeRecords"
                @approve="openApprovalDialog"
                @terminate="terminateProcess"
                @view-detail="viewDetail"
                @stat-update="updateStats"
                @process-notice="openNoticeProcess"
                @view-notice-detail="viewNoticeDetail"
              />
            </div>

            <div v-show="activeTab === 'reimbursement'" class="tab-panel">
              <ReimbursementPanel
                ref="reimbursementPanelRef"
                @update:badge="(p) => onPanelBadge('reimbursement', p)"
                :isAdmin="isAdminComputed"
                :canDistribute="canDistribute"
                :currentUser="currentUsername"
                :searchKeyword="searchKeyword"
                :viewMode="viewMode"
                :allEmployees="allEmployees"
                :approverEmployees="approverEmployees"
                :allDistributedRecords="allDistributedRecords"
                :subTab="defaultSubTab"
                @approve="openApprovalDialog"
                @terminate="terminateProcess"
                @view-detail="viewDetail"
                @stat-update="updateStats"
              />
            </div>

            <div v-show="activeTab === 'meeting'" class="tab-panel">
              <MeetingPanel
                ref="meetingPanelRef"
                @update:badge="(p) => onPanelBadge('meeting', p)"
                :isAdmin="isAdminComputed"
                :canDistribute="canDistribute"
                :currentUser="currentUsername"
                :searchKeyword="searchKeyword"
                :viewMode="viewMode"
                :allEmployees="allEmployees"
                :approverEmployees="approverEmployees"
                :allDistributedRecords="allDistributedRecords"
                :subTab="defaultSubTab"
                @approve="openApprovalDialog"
                @terminate="terminateProcess"
                @view-detail="viewDetail"
                @stat-update="updateStats"
              />
            </div>

            <div v-show="activeTab === 'project'" class="tab-panel">
              <CollaborationPanel
                ref="projectPanelRef"
                @update:badge="(p) => onPanelBadge('project', p)"
                :isAdmin="isAdminComputed"
                :canDistribute="canDistribute"
                :currentUser="currentUsername"
                :searchKeyword="searchKeyword"
                :viewMode="viewMode"
                :allEmployees="allEmployees"
                :approverEmployees="approverEmployees"
                :allDistributedRecords="allDistributedRecords"
                :subTab="defaultSubTab"
                @approve="openApprovalDialog"
                @terminate="terminateProcess"
                @view-detail="viewDetail"
                @stat-update="updateStats"
              />
            </div>

            <div v-show="activeTab === 'businessTrip'" class="tab-panel">
              <BusinessTripPanel
                ref="businessTripPanelRef"
                @update:badge="(p) => onPanelBadge('businessTrip', p)"
                :isAdmin="isAdminComputed"
                :canDistribute="canDistribute"
                :currentUser="currentUsername"
                :searchKeyword="searchKeyword"
                :viewMode="viewMode"
                :allEmployees="allEmployees"
                :approverEmployees="approverEmployees"
                :allDistributedRecords="allDistributedRecords"
                :subTab="defaultSubTab"
                @approve="openApprovalDialog"
                @terminate="terminateProcess"
                @view-detail="viewDetail"
                @stat-update="updateStats"
              />
            </div>

            <div v-show="activeTab === 'entertainment'" class="tab-panel">
              <EntertainmentPanel
                ref="entertainmentPanelRef"
                @update:badge="(p) => onPanelBadge('entertainment', p)"
                :isAdmin="isAdminComputed"
                :canDistribute="canDistribute"
                :currentUser="currentUsername"
                :searchKeyword="searchKeyword"
                :viewMode="viewMode"
                :allEmployees="allEmployees"
                :approverEmployees="approverEmployees"
                :allDistributedRecords="allDistributedRecords"
                :subTab="defaultSubTab"
                @approve="openApprovalDialog"
                @terminate="terminateProcess"
                @view-detail="viewDetail"
                @stat-update="updateStats"
              />
            </div>

            <div v-show="activeTab === 'distributed'" class="tab-panel">
              <div class="panel-header">
                <div class="panel-title">
                  <span class="title-badge">📨</span>
                  <span class="title-text">下发申请管理</span>
                </div>
                <div class="header-actions">
                  <el-checkbox v-model="distributedShowUnreadOnly" class="unreadonly-check">仅看待处理</el-checkbox>
                  <el-button v-if="isCurrentUserZhang" type="danger" @click="exportDistributedData" class="export-btn-small">
                    导出
                  </el-button>
                  <el-button type="primary" @click="loadDistributedRecords" class="refresh-btn">
                    <el-icon><Refresh /></el-icon> 刷新
                  </el-button>
                </div>
              </div>
              <div class="distributed-sub-tabs">
                <div
                  v-for="st in distributedSubTabs"
                  :key="st.name"
                  class="sub-tab-item"
                  :class="{ active: distributedActiveSubTab === st.name }"
                  @click="distributedActiveSubTab = st.name"
                >
                  <span class="sub-tab-icon">{{ st.icon }}</span>
                  <span class="sub-tab-label">{{ st.label }}</span>
                  <span v-if="st.badge > 0" class="sub-tab-badge" :class="st.badgeType === 'gray' ? 'sub-tab-badge-gray' : ''">{{ st.badge }}</span>
                </div>
              </div>
              <div class="panel-content">
                <div class="table-container">
                  <el-table
                    :data="filteredDistributedRecords"
                    style="width: 100%"
                    :header-cell-style="{ background: '#f5f7fa', color: '#606266', fontWeight: '600' }"
                    v-loading="loading"
                    stripe
                    fit
                  >
                    <el-table-column prop="id" label="下发编号" width="100">
                      <template #default="{ row }">
                        <span class="id-badge">{{ formatDistributeCode(row.id) }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column prop="applicationType" label="申请类型" width="120">
                      <template #default="{ row }">
                        <span class="type-tag" :class="row.applicationType">{{ getApplicationTypeLabel(row.applicationType) }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column prop="applicationId" label="原申请编号" width="100">
                      <template #default="{ row }">
                        <span class="id-badge">#{{ row.applicationId }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column prop="applicant" label="原申请人" width="120"></el-table-column>
                    <el-table-column prop="distributedBy" label="下发人" width="120"></el-table-column>
                    <el-table-column prop="distributeDate" label="下发时间" width="150"></el-table-column>
                    <el-table-column label="处理状态" width="100">
                      <template #default="{ row }">
                        <span :class="row.status === '已处理' ? 'read-status read' : 'read-status unread'">
                          {{ row.status === '已处理' ? '已处理' : '待处理' }}
                        </span>
                      </template>
                    </el-table-column>
                    <el-table-column label="申请详情" min-width="180">
                      <template #default="{ row }">
                        <span class="distributed-detail-text">{{ getDistributedDetail(row) }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column label="操作" width="200" fixed="right">
                      <template #default="{ row }">
                        <div class="action-group">
                          <el-button v-if="row.status !== '已处理'" size="small" @click="toggleDistributedRead(row)" class="op-fill-primary">
                            标为已处理
                          </el-button>
                          <el-tag
                            v-else
                            type="success"
                            size="small"
                            effect="plain"
                            class="read-tag"
                          >
                            已处理
                          </el-tag>
                          <el-button size="small" @click="viewDistributedDetail(row)" class="op-fill-view">
                            详情
                          </el-button>
                          <el-button v-if="row.applicationType !== 'reimbursement' && !(isCurrentUserZhang && (row.applicationType === 'meeting' || row.applicationType === 'project'))" size="small" @click="printRow(row)" class="op-fill-view">打印</el-button>
                        </div>
                      </template>
                    </el-table-column>
                  </el-table>
                </div>
              </div>
            </div>

            <!-- 知会给我的：仅告知+确认知悉，不进入审批流程 -->
            <div v-show="activeTab === 'distributedByMe'" class="tab-panel">
              <div class="panel-header">
                <div class="panel-title">
                  <span class="title-badge">📤</span>
                  <span class="title-text">我下发的</span>
                </div>
                <div class="header-actions">
                  <el-button type="primary" @click="loadMyDistributedRecords" class="refresh-btn">
                    <el-icon><Refresh /></el-icon> 刷新
                  </el-button>
                </div>
              </div>
              <div class="panel-content">
                <div class="table-container">
                    <el-table
                    :data="myDistributedGroups"
                    style="width: 100%"
                    :header-cell-style="{ background: '#f5f7fa', color: '#606266', fontWeight: '600' }"
                    v-loading="loading"
                    row-key="key"
                    :expand-row-keys="expandedGroupKeys"
                    stripe
                    fit
                  >
                    <el-table-column type="expand" width="46">
                      <template #default="{ row }">
                        <div class="group-expand">
                          <div class="group-expand-hint">逐人明细：每条下发记录的编号与处理状态</div>
                          <el-table
                            :data="row.records"
                            size="small"
                            style="width: 100%"
                            :header-cell-style="{ background: '#fafbfc', color: '#909399', fontWeight: '600' }"
                          >
                            <el-table-column label="下发编号" width="110">
                              <template #default="{ row: sub }">
                                <span class="id-badge">{{ formatDistributeCode(sub.id) }}</span>
                              </template>
                            </el-table-column>
                            <el-table-column prop="targetUser" label="接收人" width="140"></el-table-column>
                            <el-table-column prop="distributeDate" label="下发时间" width="170"></el-table-column>
                            <el-table-column label="处理状态" width="120">
                              <template #default="{ row: sub }">
                                <span :class="sub.status === '已处理' ? 'read-status read' : 'read-status unread'">
                                  {{ sub.status === '已处理' ? '已处理' : '待处理' }}
                                </span>
                              </template>
                            </el-table-column>
                            <el-table-column label="申请详情" min-width="200">
                              <template #default="{ row: sub }">
                                <span class="distributed-detail-text">{{ getDistributedDetail(sub) }}</span>
                              </template>
                            </el-table-column>
                            <el-table-column label="操作" width="100" fixed="right">
                              <template #default="{ row: sub }">
                                <el-button size="small" @click="viewDistributedDetail(sub)" class="op-fill-view">详情</el-button>
                              </template>
                            </el-table-column>
                          </el-table>
                        </div>
                      </template>
                    </el-table-column>
                    <el-table-column prop="applicationId" label="原申请编号" width="110">
                      <template #default="{ row }">
                        <span class="id-badge">#{{ row.applicationId }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column prop="applicationType" label="申请类型" width="120">
                      <template #default="{ row }">
                        <span class="type-tag" :class="row.applicationType">{{ getApplicationTypeLabel(row.applicationType) }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column prop="applicant" label="原申请人" width="110"></el-table-column>
                    <el-table-column label="接收人" min-width="240">
                      <template #default="{ row }">
                        <div class="receiver-cell">
                          <span v-for="name in groupReceivers(row)" :key="name" class="receiver-tag">{{ name }}</span>
                          <span class="receiver-count">共 {{ row.records.length }} 人</span>
                        </div>
                      </template>
                    </el-table-column>
                    <el-table-column label="下发时间" width="180">
                      <template #default="{ row }">
                        <span>{{ row.distributeDate }}</span>
                        <span v-if="!row.sameTime" class="time-suffix">起</span>
                      </template>
                    </el-table-column>
                    <el-table-column label="处理进度" width="140">
                      <template #default="{ row }">
                        <span class="read-status" :class="groupReadInfo(row).cls">{{ groupReadInfo(row).text }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column label="申请详情" min-width="200">
                      <template #default="{ row }">
                        <span class="distributed-detail-text">{{ row.detail }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column label="操作" width="100" fixed="right">
                      <template #default="{ row }">
                        <el-button size="small" @click="viewGroupDistributedDetail(row)" class="op-fill-view">详情</el-button>
                      </template>
                    </el-table-column>
                  </el-table>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>
    </main>

    <el-dialog v-model="statDetailDialogVisible" :title="statDetailTitle" width="800px" :modal="false">
      <el-table :data="statDetailRecords" style="width: 100%">
        <el-table-column prop="application_code" label="编号" width="140" class-name="nowrap-cell">
          <template #default="{ row }">#{{ displayApplicationCode(row, row._type) }}</template>
        </el-table-column>
        <el-table-column label="类型" width="100">
          <template #default="{ row }">
            <span class="type-tag">{{ getStatDetailTypeLabel(row._type) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="标题" min-width="150">
          <template #default="{ row }">{{ getStatDetailName(row) }}</template>
        </el-table-column>
        <el-table-column label="申请人" width="120">
          <template #default="{ row }">{{ row.applicant || row.organizer || '-' }}</template>
        </el-table-column>
        <el-table-column label="金额" width="100">
          <template #default="{ row }">
            <span v-if="row.amount || row.budget || row.estimatedCost">¥{{ row.amount || row.budget || row.estimatedCost }}</span>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <span :class="['status-tag', getStatusClass(row.status)]">{{ getStatusText(row.status) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="提交时间" width="160">
          <template #default="{ row }">{{ row.submitDate || '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button size="small" @click="viewDetail(row, row._type)" class="op-fill-view">详情</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>

    <el-dialog v-model="approvalDialogVisible" title="审批处理" width="500px" class="custom-dialog" :modal="false">
      <div class="approval-info" v-if="currentApprovalItem">
        <div class="info-row">
          <span class="info-label">申请类型：</span>
          <span class="info-value">{{ getApprovalTypeName(currentApprovalItem.type) }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">申请人：</span>
          <span class="info-value">{{ currentApprovalItem.applicant || currentApprovalItem.organizer }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">申请时间：</span>
<span class="info-value">{{ currentApprovalItem.submitDate }}</span>
        </div>
      </div>
      <el-form :model="approvalForm" ref="approvalFormRef" label-width="100px" class="custom-form">
        <el-form-item label="审批结果" prop="result">
          <template v-if="!approvalForm.forward">
            <el-radio-group v-model="approvalForm.result" size="large">
              <el-radio-button label="批准">
                <span class="radio-icon">✓</span> 批准
              </el-radio-button>
              <el-radio-button label="拒绝">
                <span class="radio-icon">✗</span> 拒绝
              </el-radio-button>
            </el-radio-group>
          </template>
          <template v-else>
            <div style="font-size: 13px; color: #E6A23C; line-height: 1.6;">转发代表同意本次审批，并将申请转交下一步审批人处理</div>
          </template>
        </el-form-item>
        <el-form-item v-if="!isAdminComputed && !isCurrentUserGM" label="转交审批">
          <div style="width: 100%;">
            <el-switch
              v-model="approvalForm.forward"
              active-text="转交下一步审批人"
              inactive-text="直接审批"
              style="margin-bottom: 8px;"
            />
            <el-select
              v-if="approvalForm.forward"
              v-model="approvalForm.forwardTo"
              placeholder="请选择转交的审批人"
              style="width: 100%"
              filterable
            >
              <el-option
                v-for="emp in forwardTargetEmployees"
                :key="emp.id"
                :label="extractRealName(emp.name) + ' (' + emp.department + ')'"
                :value="extractRealName(emp.name)"
              />
            </el-select>
          </div>
        </el-form-item>
        <el-form-item label="审批意见">
          <el-input v-model="approvalForm.comment" type="textarea" :rows="3" placeholder="请输入审批意见（可选）"></el-input>
        </el-form-item>
        <el-form-item v-if="!approvalForm.forward" label="下发对象">
          <el-select v-model="approvalForm.distributeTargets" multiple filterable placeholder="请选择下发对象（审批通过后自动下发）" style="width: 100%" collapse-tags collapse-tags-tooltip :max-collapse-tags="3">
            <el-option v-for="emp in allEmployees" :key="emp.id" :label="extractRealName(emp.name) + ' (' + emp.department + ')'" :value="extractRealName(emp.name)" />
          </el-select>
          <div style="font-size: 12px; color: #909399; margin-top: 4px;">审批通过后将自动下发给所选人员，可在下方增删</div>
        </el-form-item>
        <el-form-item v-if="canNotice && !approvalForm.forward" label="知会对象">
          <el-select v-model="approvalForm.noticeTargets" multiple filterable placeholder="请选择知会对象（仅告知+确认知悉，不产生二次审批）" style="width: 100%" collapse-tags collapse-tags-tooltip :max-collapse-tags="3">
            <el-option v-for="emp in allEmployees" :key="'n'+emp.id" :label="extractRealName(emp.name) + ' (' + emp.department + ')'" :value="extractRealName(emp.name)" />
          </el-select>
          <div style="font-size: 12px; color: #909399; margin-top: 4px;">知会对象收到后确认知悉即可，不会进入审批流程；默认知会总经理李智鑫</div>
        </el-form-item>
        <el-form-item v-if="canNotice && !approvalForm.forward && approvalForm.noticeTargets.length > 0" label="知会须知">
          <el-input v-model="approvalForm.noticeText" type="textarea" :rows="2" placeholder="可填写知会说明，如「该请假未超2天，已由部门经理审批，知会您备案」"></el-input>
        </el-form-item>
      </el-form>
      <template #footer>
        <span class="dialog-footer">
          <el-button @click="approvalDialogVisible = false">取消</el-button>
          <el-button type="primary" @click="submitApproval">确认审批</el-button>
        </span>
      </template>
    </el-dialog>

    <el-dialog
      v-model="detailDialogVisible"
      :title="detailDialogTitle"
      width="1180px"
      class="custom-dialog detail-dialog-two-col"
      :modal="false"
    >
      <div class="detail-content detail-two-col" v-if="currentDetailItem">
        <div class="detail-header">
          <span class="detail-id">申请编号：#{{ displayApplicationCode(currentDetailItem, currentDetailType) }}</span>
          <span :class="['detail-status', getStatusClass(currentDetailItem.status)]">{{ getStatusText(currentDetailItem.status) }}</span>
        </div>
        <div class="detail-columns">
          <div class="detail-col-main">
            <div class="detail-body">
              <el-descriptions :column="2" border size="default" class="detail-descriptions">
                <el-descriptions-item
                  v-for="row in detailFieldRows"
                  :key="row.label"
                  :label="row.label"
                  :class="{ 'return-reason-item': row.highlight }"
                >
                  <span :class="{ 'return-reason-text': row.highlight }">{{ row.value }}</span>
                </el-descriptions-item>
              </el-descriptions>
            </div>
            <div class="detail-section collab-section" v-if="currentDetailType === 'project' && projectCollaborators.length">
              <div class="detail-row collab-row">
                <span class="detail-label">协同对象</span>
                <div class="detail-value collab-table-wrap">
                  <el-table :data="projectCollaborators" border size="small" style="width: 100%">
                    <el-table-column label="对象" min-width="120">
                      <template #default="{ row }">
                        {{ row.target_type === 'dept' ? '【部门】' : (row.dept ? '【' + row.dept + '】' : '') }}{{ row.target_name }}
                      </template>
                    </el-table-column>
                    <el-table-column label="角色" width="90">
                      <template #default="{ row }">
                        <el-tag size="small" :type="row.collab_role === 'cc' ? 'info' : 'warning'">
                          {{ row.collab_role === 'cc' ? '抄送' : '参与人' }}
                        </el-tag>
                      </template>
                    </el-table-column>
                    <el-table-column label="状态/意见" min-width="160">
                      <template #default="{ row }">
                        <span v-if="row.collab_role === 'cc'">
                          {{ row.ack_status === 'acknowledged' ? '✅ 已确认' : '⏳ 未确认' }}
                        </span>
                        <span v-else :title="row.opinion_text">
                          {{ row.opinion_text ? '💬 ' + row.opinion_text : '⏳ 待提交' }}
                        </span>
                      </template>
                    </el-table-column>
                    <el-table-column v-if="hasAddedBy" label="追加人" width="100">
                      <template #default="{ row }">
                        {{ row.added_by || '—' }}
                      </template>
                    </el-table-column>
                  </el-table>
                </div>
              </div>
            </div>
            <template v-if="lifecycleTimeline.length === 0">
              <div class="detail-section" v-if="currentDetailType === 'businessTrip' && getBusinessTripApprovalChain(currentDetailItem)">
                <div class="detail-row">
                  <span class="detail-label">审批流程</span>
                  <span class="detail-value result-chain">{{ getBusinessTripApprovalChain(currentDetailItem) }}</span>
                </div>
              </div>
              <div class="detail-section" v-if="currentDetailType !== 'businessTrip' && getResultChain(currentDetailItem)">
                <div class="detail-row">
                  <span class="detail-label">审批流程</span>
                  <span class="detail-value result-chain">{{ getResultChain(currentDetailItem) }}</span>
                </div>
              </div>
              <div class="detail-section return-history-block" v-if="returnHistoryRows.length > 0">
                <div class="detail-row return-history-head">
                  <span class="detail-label">退回记录</span>
                  <span class="detail-value return-history-count">共 {{ returnHistoryRows.length }} 次退回</span>
                </div>
                <div class="return-history-list">
                  <div
                    class="return-history-item"
                    v-for="(rh, idx) in returnHistoryRows"
                    :key="idx"
                  >
                    <div class="return-history-meta">
                      <span class="return-history-who">{{ rh.returnedBy }}</span>
                      <span class="return-history-when" v-if="rh.returnedAt">{{ rh.returnedAt }}</span>
                    </div>
                    <div class="return-history-reason">{{ rh.reason }}</div>
                  </div>
                </div>
              </div>
            </template>
            <div class="detail-section" v-if="currentAttachments.length > 0">
              <div class="detail-row">
                <span class="detail-label">附件</span>
                <span class="detail-value attachment-list">
                  <a
                    v-for="(file, i) in currentAttachments"
                    :key="i"
                    href="javascript:void(0)"
                    class="attachment-link"
                    @click.prevent="downloadAttachment(file)"
                  >
                    {{ file.name }}
                  </a>
                </span>
              </div>
            </div>
          </div>
          <div class="detail-col-side" v-if="lifecycleTimeline.length > 0">
            <div class="detail-section lifecycle-block">
              <div class="detail-row lifecycle-head">
                <span class="detail-label">{{ currentDetailType === 'project' ? '协同生命周期' : '审批生命周期' }}</span>
                <span class="detail-value lifecycle-count">共 {{ lifecycleTimeline.length }} 个节点</span>
              </div>
              <div class="lifecycle-timeline">
                <div
                  class="lifecycle-node"
                  :class="['lc-' + node.action, { 'lc-distribute': node.isDistribute, 'lc-notice': node.isNotice, 'lc-notice-divider': node.noticeDivider }]"
                  v-for="(node, idx) in lifecycleTimeline"
                  :key="idx"
                >
                  <div class="lc-dot"></div>
                  <div class="lc-body">
                    <div class="lc-meta">
                      <span class="lc-actor">{{ extractRealName(node.actor) }}</span>
                      <span class="lc-role" v-if="node.actorRole">{{ node.actorRole }}</span>
                      <span class="lc-action">{{ node.title }}</span>
                      <span class="lc-time" v-if="node.time">{{ formatReturnTime(node.time) }}</span>
                    </div>
                    <div class="lc-desc" v-if="node.desc">{{ node.desc }}<span v-if="node.statusText" :class="['process-status', node.statusProcessed ? 'done' : 'todo']">（{{ node.statusText }}）</span></div>
                    <div class="lc-note" v-if="node.processNote">处理意见：{{ node.processNote }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </el-dialog>

    <el-dialog
      v-model="distributedDetailVisible"
      title="下发详情"
      width="1180px"
      class="custom-dialog detail-dialog-two-col"
      :modal="false"
    >
      <div class="detail-content detail-two-col">
        <div class="detail-columns">
          <div class="detail-col-main">
            <el-descriptions :column="2" border size="default" class="detail-descriptions">
              <el-descriptions-item
                v-for="row in distributedDetailRows"
                :key="row.label"
                :label="row.label"
              >
                <span v-if="row.attachments && row.attachments.length">
                  <a
                    v-for="(f, i) in row.attachments"
                    :key="i"
                    href="javascript:void(0)"
                    class="attachment-link"
                    style="margin-right: 12px;"
                    @click.prevent="downloadAttachment(f)"
                  >📎 {{ f.name }}</a>
                </span>
                <span v-else>{{ row.value }}</span>
              </el-descriptions-item>
            </el-descriptions>
          </div>
          <div class="detail-col-side" v-if="lifecycleTimeline.length > 0">
            <div class="detail-section lifecycle-block">
              <div class="detail-row lifecycle-head">
                <span class="detail-label">{{ currentDetailType === 'project' ? '协同生命周期' : '审批生命周期' }}</span>
                <span class="detail-value lifecycle-count">共 {{ lifecycleTimeline.length }} 个节点</span>
              </div>
              <div class="lifecycle-timeline">
                <div
                  class="lifecycle-node"
                  :class="['lc-' + node.action, { 'lc-distribute': node.isDistribute, 'lc-notice': node.isNotice, 'lc-notice-divider': node.noticeDivider }]"
                  v-for="(node, idx) in lifecycleTimeline"
                  :key="idx"
                >
                  <div class="lc-dot"></div>
                  <div class="lc-body">
                    <div class="lc-meta">
                      <span class="lc-actor">{{ extractRealName(node.actor) }}</span>
                      <span class="lc-role" v-if="node.actorRole">{{ node.actorRole }}</span>
                      <span class="lc-action">{{ node.title }}</span>
                      <span class="lc-time" v-if="node.time">{{ formatReturnTime(node.time) }}</span>
                    </div>
                    <div class="lc-desc" v-if="node.desc">{{ node.desc }}<span v-if="node.statusText" :class="['process-status', node.statusProcessed ? 'done' : 'todo']">（{{ node.statusText }}）</span></div>
                    <div class="lc-note" v-if="node.processNote">处理意见：{{ node.processNote }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="distributedDetailVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 知会处理弹窗：显示申请具体内容 + 知会须知 + 已处理按钮 -->
    <el-dialog
      v-model="noticeProcessVisible"
      title="处理知会"
      width="1180px"
      class="custom-dialog detail-dialog-two-col"
      :modal="false"
    >
      <div v-if="currentNotice" class="detail-content detail-two-col">
        <div class="detail-columns">
          <div class="detail-col-main">
            <el-descriptions :column="2" border size="default" class="detail-descriptions">
              <el-descriptions-item label="申请类型">{{ getApplicationTypeLabel(currentNotice.applicationType) }}</el-descriptions-item>
              <el-descriptions-item label="原申请编号">#{{ currentNotice.applicationId }}</el-descriptions-item>
              <el-descriptions-item label="申请人">{{ currentNotice.applicant }}</el-descriptions-item>
              <el-descriptions-item label="知会人">{{ currentNotice.notifiedBy }}</el-descriptions-item>
              <el-descriptions-item label="知会时间">{{ formatDate(currentNotice.createdAt, true) }}</el-descriptions-item>
              <el-descriptions-item label="处理状态">{{ currentNotice.status === '已处理' ? '已处理' : '待处理' }}</el-descriptions-item>
            </el-descriptions>
            <div class="notice-section">
              <div class="notice-section-title">申请具体内容</div>
              <el-descriptions :column="2" border size="default" class="detail-descriptions" v-if="noticeDetailRows.length">
                <el-descriptions-item v-for="row in noticeDetailRows" :key="row.label" :label="row.label">{{ row.value }}</el-descriptions-item>
              </el-descriptions>
              <div v-else class="notice-section-content">（暂无申请详情）</div>
            </div>
          </div>
          <div class="detail-col-side">
            <div class="notice-section">
              <div class="notice-section-title">知会须知</div>
              <div class="notice-section-content">{{ currentNotice.noticeText || '（知会人未填写须知）' }}</div>
            </div>
            <div class="notice-section" v-if="currentNotice.status !== '已处理'">
              <div class="notice-section-title">处理意见（可选）</div>
              <el-input v-model="noticeProcessComment" type="textarea" :rows="3" placeholder="可填写您的处理意见"></el-input>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="noticeProcessVisible = false">关闭</el-button>
        <el-button v-if="currentNotice && currentNotice.status !== '已处理'" type="primary" @click="submitNoticeProcess">已处理</el-button>
      </template>
    </el-dialog>

    <footer class="footer">
      <div class="footer-content">
        <p>© 2026 企业管理系统 | 审批中心</p>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { isFinanceDirector } from '../utils/userCapabilities'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import {
  getEmployees,
  getLeaveApplications,
  updateLeaveApplication,
  getReimbursements,
  updateReimbursement,
  getMeetings,
  updateMeeting,
  getProjects,
  updateProject,
  deleteProject,
  getBusinessTrips,
  updateBusinessTrip,
  getDistributedRecords,
  getAllDistributedRecords,
  addDistributedRecord,
  updateDistributedRecord,
  markDistributedRead,
  getDistributedByMe,
  addApplicationNotice,
  getMyApplicationNotices,
  getApplicationNoticesByNotifier,
  getAllApplicationNotices,
  processApplicationNotice,
  getEntertainmentExpenses,
  updateEntertainmentExpense,
  getDeletedApplications,
  parseAttachments
} from '../services/api'
import api from '../services/api'
import { getProjectApplication } from '../services/workflow'
import {
  extractRealName,
  formatDate,
  formatDays,
  getStatusClass,
  getStatusText,
  getApprovalTypeName,
  getApplicationTypeLabel,
  getDetailFields,
  displayApplicationCode,
  getStatDetailTypeLabel,
  getStatDetailName,
  exportToCSV,
  exportSingleRow,
  exportLeaveFormHTML,
  exportReimbursementFormHTML,
  exportBusinessTripFormHTML,
  exportEntertainmentFormHTML
} from '../utils/oaWorkflowUtils'

import LeavePanel from '../components/LeavePanel.vue'
import ReimbursementPanel from '../components/ReimbursementPanel.vue'
import MeetingPanel from '../components/MeetingPanel.vue'
import CollaborationPanel from '../components/CollaborationPanel.vue'
import BusinessTripPanel from '../components/BusinessTripPanel.vue'
import EntertainmentPanel from '../components/EntertainmentPanel.vue'

// HTML 转义，防止 XSS（用户可控字段渲染前必须转义）
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

const router = useRouter()
const route = useRoute()

const loading = ref(false)
const activeTab = ref('project')
const defaultSubTab = ref('applied')
const viewMode = ref('list')
const expandedGroupKeys = ref<string[]>([])

// 从 URL 的 expandKey 参数解析并自动展开「我下发的」对应分组
function applyExpandKey() {
  const key = String(route.query.expandKey || '')
  if (!key || activeTab.value !== 'distributedByMe') {
    expandedGroupKeys.value = []
    return
  }
  if (myDistributedGroups.value.some(g => g.key === key)) {
    expandedGroupKeys.value = [key]
  }
}

// 各审批子面板在「我申请的/我收到的」口径下计算的徽标数据，回传后由父级聚合为顶部主页签角标
// 口径：appliedBadge(我申请的待办) + receivedPendingUnread(我收到的待办) = 顶部主页签角标，与两个子页签之和一致
type PanelBadgePayload = { appliedTotal: number; appliedBadge: number; appliedReturned: number; receivedTotal: number; receivedPendingUnread: number }
const emptyBadge: PanelBadgePayload = { appliedTotal: 0, appliedBadge: 0, appliedReturned: 0, receivedTotal: 0, receivedPendingUnread: 0 }
const panelBadgePayloads = reactive<Record<string, PanelBadgePayload>>({
  leave: { ...emptyBadge },
  reimbursement: { ...emptyBadge },
  meeting: { ...emptyBadge },
  project: { ...emptyBadge },
  businessTrip: { ...emptyBadge },
  entertainment: { ...emptyBadge }
})
const onPanelBadge = (type: string, payload: any) => {
  if (!type) return
  panelBadgePayloads[type] = {
    appliedTotal: Number(payload?.appliedTotal) || 0,
    appliedBadge: Number(payload?.appliedBadge) || 0,
    appliedReturned: Number(payload?.appliedReturned) || 0,
    receivedTotal: Number(payload?.receivedTotal) || 0,
    receivedPendingUnread: Number(payload?.receivedPendingUnread) || 0
  }
}
const searchKeyword = ref('')

const leavePanelRef = ref()
const reimbursementPanelRef = ref()
const meetingPanelRef = ref()
const projectPanelRef = ref()
const businessTripPanelRef = ref()
const entertainmentPanelRef = ref()

const allEmployees = ref<any[]>([])
const allDistributedRecords = ref<any[]>([])

const approverEmployees = computed(() => {
  return allEmployees.value.filter((emp: any) => {
    const position = emp.position || ''
    return position.includes('总经理') || position.includes('总监') || position.includes('经理')
  })
})

const forwardTargetEmployees = computed(() => {
  const currentName = extractRealName(currentUsername.value)
  return approverEmployees.value.filter((emp: any) =>
    extractRealName(emp.name) !== currentName
  )
})

const currentUsername = computed(() => {
  return localStorage.getItem('username') || '当前用户'
})

const isAdminComputed = computed(() => {
  const role = localStorage.getItem('role')
  const username = localStorage.getItem('username')
  const adminRoles = ['admin', 'gm', 'ceo', 'general_manager', '系统管理员']
  const isAdminRole = adminRoles.includes(role?.toLowerCase() || '')
  const isAdminName = username === '总经理' || username?.includes('admin')
  return isAdminRole || isAdminName
})

const isCurrentUserGM = computed(() => {
  const gm = allEmployees.value.find((emp: any) => (emp.position || '').includes('总经理'))
  return gm && extractRealName(currentUsername.value) === extractRealName(gm.name)
})

const isCurrentUserZhang = computed(() => isFinanceDirector())

const isBusinessCenterManager = computed(() => {
  const currentName = extractRealName(currentUsername.value)
  return allEmployees.value.some((emp: any) =>
    extractRealName(emp.name) === currentName &&
    (emp.position || '').includes('业务中心经理')
  )
})

const canDistribute = computed(() => isAdminComputed.value || isCurrentUserGM.value || isBusinessCenterManager.value)

// 知会功能仅对「中间审批人（需转交审批的人）」开放：总经理/管理员不显示知会字段、也不发知会
const canNotice = computed(() => !isAdminComputed.value && !isCurrentUserGM.value)

const approvalStats = ref([
  { key: 'pending', label: '待审批', value: 0, gradient: 'linear-gradient(135deg, #FF9800, #FFC107)', icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z' },
  { key: 'approved', label: '已批准', value: 0, gradient: 'linear-gradient(135deg, #4CAF50, #8BC34A)', icon: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z' },
  { key: 'rejected', label: '已拒绝', value: 0, gradient: 'linear-gradient(135deg, #f44336, #ff5722)', icon: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z' },
  { key: 'withdrawn', label: '已撤回', value: 0, gradient: 'linear-gradient(135deg, #9E9E9E, #BDBDBD)', icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 13.59L15.59 15 12 11.41 8.41 15 7 13.59 10.59 10 7 6.41 8.41 5 12 8.59 15.59 5 17 6.41 13.41 10 17 13.59z' },
  { key: 'returned', label: '已退回', value: 0, gradient: 'linear-gradient(135deg, #FF7043, #FFA726)', icon: 'M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.56 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.44 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z' },
  { key: 'deleted', label: '已删除', value: 0, gradient: 'linear-gradient(135deg, #616161, #757575)', icon: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z' },
  { key: 'total', label: '总申请', value: 0, gradient: 'linear-gradient(135deg, #2196F3, #03A9F4)', icon: 'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z' }
])

const leaveRecords = ref<any[]>([])
const reimbursementRecords = ref<any[]>([])
const meetingRecords = ref<any[]>([])
const projectRecords = ref<any[]>([])
// 已删除（软删除）申请，由 /api/deleted-applications 统一返回
const deletedRecords = ref<any[]>([])
const businessTripRecords = ref<any[]>([])
const allLeaveRecords = ref<any[]>([])
const allReimbursementRecords = ref<any[]>([])
const allMeetingRecords = ref<any[]>([])
const allProjectRecords = ref<any[]>([])
const allBusinessTripRecords = ref<any[]>([])
const entertainmentRecords = ref<any[]>([])
const allEntertainmentRecords = ref<any[]>([])
const distributedRecords = ref<any[]>([])
const myDistributedRecords = ref<any[]>([])
// 知会记录（我收到的）
const noticeRecords = ref<any[]>([])
const noticeProcessVisible = ref(false)
const currentNotice = ref<any>(null)
const noticeProcessComment = ref('')
const noticeDetailRows = ref<{ label: string; value: string }[]>([])

// 判断审批状态是否为"未处理"（红色角标的判断依据）
function isUnprocessedStatus(status) {
  if (!status) return false
  const s = String(status).trim()
  const result = s === "审批中" || s === "pending" || s === "待审核" || s === "待审批" || s === "待处理"
  return result
}

// 张海琼收到的下发统一下沉到「下发管理」页，她的申请页签角标不再重复计入
const receivedCountByType = (type: string) =>
  (isAdminComputed.value || isCurrentUserZhang.value) ? 0 : distributedRecords.value.filter(r => r.applicationType === type).length
const receivedUnreadByType = (type: string) =>
  (isAdminComputed.value || isCurrentUserZhang.value) ? 0 : distributedRecords.value.filter(r => r.applicationType === type && r.status !== '已处理').length

const pendingLeaveCount = computed(() => {
  const records = isAdminComputed.value ? allLeaveRecords.value : leaveRecords.value
  const unprocessed = records.filter(r => isUnprocessedStatus(r.status))
  if (records.length > 0) {
    console.log('[请假角标] 总记录数:', records.length, '未处理数:', unprocessed.length)
    console.log('[请假角标] 记录状态:', records.map(r => r.status))
  }
  return unprocessed.length + receivedUnreadByType('leave')
})
const totalLeaveCount = computed(() => (isAdminComputed.value ? allLeaveRecords.value : leaveRecords.value).length + receivedCountByType('leave'))
const pendingReimbursementCount = computed(() => {
  const records = isAdminComputed.value ? allReimbursementRecords.value : reimbursementRecords.value
  return records.filter(r => isUnprocessedStatus(r.status)).length + receivedUnreadByType('reimbursement')
})
const totalReimbursementCount = computed(() => (isAdminComputed.value ? allReimbursementRecords.value : reimbursementRecords.value).length + receivedCountByType('reimbursement'))
const pendingBusinessTripCount = computed(() => {
  const records = isAdminComputed.value ? allBusinessTripRecords.value : businessTripRecords.value
  return records.filter(r => isUnprocessedStatus(r.status)).length + receivedUnreadByType('businessTrip')
})
const totalBusinessTripCount = computed(() => (isAdminComputed.value ? allBusinessTripRecords.value : businessTripRecords.value).length + receivedCountByType('businessTrip'))
const pendingEntertainmentCount = computed(() => {
  const records = isAdminComputed.value ? allEntertainmentRecords.value : entertainmentRecords.value
  return records.filter(r => isUnprocessedStatus(r.status)).length + receivedUnreadByType('entertainment')
})
const totalEntertainmentCount = computed(() => (isAdminComputed.value ? allEntertainmentRecords.value : entertainmentRecords.value).length + receivedCountByType('entertainment'))
// 处理口径统一为 status 字段：接收人点「标为已处理」后后端联动置 status='已处理'，数字随之减少
const pendingDistributedCount = computed(() => distributedRecords.value.filter(r => r.status !== '已处理').length)

const pendingMeetingCount = computed(() => {
  const records = isAdminComputed.value ? allMeetingRecords.value : meetingRecords.value
  return records.filter(r => isUnprocessedStatus(r.status)).length + receivedUnreadByType('meeting')
})
const totalMeetingCount = computed(() => (isAdminComputed.value ? allMeetingRecords.value : meetingRecords.value).length + receivedCountByType('meeting'))

const pendingProjectCount = computed(() => {
  const records = isAdminComputed.value ? allProjectRecords.value : projectRecords.value
  return records.filter(r => isUnprocessedStatus(r.status)).length + receivedUnreadByType('project')
})
const totalProjectCount = computed(() => (isAdminComputed.value ? allProjectRecords.value : projectRecords.value).length + receivedCountByType('project'))

const distributedActiveSubTab = ref('all')

// 下发编号：前端按自增 id 派生 XF + 4 位补零（如 XF0008），与请假 Q0001 视觉统一，不改数据库
const formatDistributeCode = (id: any) => `XF${String(id ?? '').padStart(4, '0')}`

// 下发管理是张海琼独有的入口：展示「她收到的」所有下发，按申请类型分子页签（打印/导出/标已处理均在此）
const distributedManageRecords = computed(() => distributedRecords.value)

// 仅看待处理开关：开启后表格只显示尚未处理（status !== '已处理'）的下发记录
const distributedShowUnreadOnly = ref(false)

// 子页签计数只显示待处理数；无待办时角标为 0，模板直接隐藏
const distributedSubTabs = computed(() => {
  const src = distributedManageRecords.value
  const unread: Record<string, number> = {}
  let unreadAll = 0
  src.forEach(r => {
    if (r.status !== '已处理') {
      unread[r.applicationType] = (unread[r.applicationType] || 0) + 1
      unreadAll++
    }
  })
  const mk = (name: string, label: string, icon: string, un: number) =>
    ({ name, label, icon, badge: un, badgeType: 'red' })
  return [
    mk('all', '全部', '📋', unreadAll),
    mk('leave', '请假', '📝', unread['leave'] || 0),
    mk('reimbursement', '报销', '💰', unread['reimbursement'] || 0),
    mk('meeting', '会议', '📅', unread['meeting'] || 0),
    mk('project', '协同', '📊', unread['project'] || 0),
    mk('businessTrip', '出差', '✈️', unread['businessTrip'] || 0),
    mk('entertainment', '招待', '🍽️', unread['entertainment'] || 0)
  ]
})

const filteredDistributedRecords = computed(() => {
  let src = distributedManageRecords.value
  if (distributedShowUnreadOnly.value) src = src.filter(r => r.status !== '已处理')
  if (distributedActiveSubTab.value === 'all') return src
  return src.filter(r => r.applicationType === distributedActiveSubTab.value)
})

const getDistributedDetail = (row: any) => {
  const type = row.applicationType
  if (type === 'meeting') {
    return `主题:${row.meetingTitle || row.title || '-'} 日期:${row.meetingDate || '-'} 地点:${row.meetingLocation || row.location || '-'} 时间:${row.meetingTime || '-'}`
  }
  if (type === 'leave') {
    return `类型:${row.leaveType || '-'} 天数:${formatDays(row.days, row.halfDayPeriod)}${row.reason ? ' 原因:' + row.reason : ''}`
  }
  if (type === 'reimbursement') {
    return `类型:${row.reimburseType || '-'} 金额:¥${row.amount || 0}`
  }
  if (type === 'project') {
    return `名称:${row.projectName || '-'}`
  }
  if (type === 'businessTrip') {
    return `目的地:${row.destination || '-'} 天数:${formatDays(row.days)}`
  }
  if (type === 'entertainment') {
    return `客户:${row.guestName || '-'} 金额:¥${row.expenseAmount || 0}`
  }
  return ''
}

// 「我下发的」按原申请合并：同一（申请类型 + 原申请编号）的多条下发聚合为一行。
// 主行只回答"发给了谁、谁还没看"，逐人明细（含下发编号）下沉到展开行，信息零丢失。
type MyDistributedGroup = {
  key: string
  applicationType: string
  applicationId: any
  applicant: string
  distributeDate: string
  sameTime: boolean
  readCount: number
  detail: string
  records: any[]
  maxId: number
}

const myDistributedGroups = computed<MyDistributedGroup[]>(() => {
  const map = new Map<string, MyDistributedGroup>()
  myDistributedRecords.value.forEach((r: any) => {
    const key = `${r.applicationType}-${r.applicationId}`
    let g = map.get(key)
    if (!g) {
      g = {
        key,
        applicationType: r.applicationType,
        applicationId: r.applicationId,
        applicant: r.applicant || '',
        distributeDate: r.distributeDate || '',
        sameTime: true,
        readCount: 0,
        detail: getDistributedDetail(r),
        records: [],
        maxId: r.id || 0
      }
      map.set(key, g)
    }
    g.records.push(r)
    // 组内下发时间不一致时，主行展示最早时间并在末尾标注"起"
    if (r.distributeDate && g.distributeDate && r.distributeDate !== g.distributeDate) {
      g.sameTime = false
      if (r.distributeDate < g.distributeDate) g.distributeDate = r.distributeDate
    }
    if (r.status === '已处理') g.readCount++
    if ((r.id || 0) > g.maxId) g.maxId = r.id
  })
  return Array.from(map.values())
    .map(g => ({ ...g, records: g.records.sort((a: any, b: any) => (b.id || 0) - (a.id || 0)) }))
    .sort((a, b) => b.maxId - a.maxId)
})

// 组内接收人去重（同一人不会被重复下发，这里仅作兜底）
const groupReceivers = (g: MyDistributedGroup) =>
  Array.from(new Set(g.records.map((r: any) => r.targetUser).filter(Boolean)))

// 处理进度：单人保持"已处理/待处理"，多人显示"全部待处理/部分已处理/全部已处理 X/N"
const groupReadInfo = (g: MyDistributedGroup) => {
  const total = g.records.length
  const read = g.readCount
  if (total <= 1) return read === 1 ? { text: '已处理', cls: 'read' } : { text: '待处理', cls: 'unread' }
  if (read === total) return { text: `全部已处理 ${read}/${total}`, cls: 'read' }
  if (read > 0) return { text: `部分已处理 ${read}/${total}`, cls: 'partial' }
  return { text: `全部待处理 0/${total}`, cls: 'unread' }
}

const exportDistributedData = () => {
  const headers = ['下发编号', '申请类型', '原申请编号', '原申请人', '下发人', '下发时间', '处理状态', '申请详情', '处理说明']
  const fields = ['distributeCode', 'applicationType', 'applicationId', 'applicant', 'distributedBy', 'distributeDate', 'readText', 'detailText', 'processComment']
  const filename = '下发管理'
  const data = (filteredDistributedRecords.value.length > 0 ? filteredDistributedRecords.value : distributedRecords.value)
    .map((r: any) => ({
      ...r,
      distributeCode: formatDistributeCode(r.id),
      detailText: getDistributedDetail(r),
      readText: r.status === '已处理' ? '已处理' : '待处理',
      // 导出时把英文类型转换为中文标签，与表格保持一致
      applicationType: getApplicationTypeLabel(r.applicationType)
    }))
  exportToCSV(data, filename, headers, fields)
}

// 打印当前行记录（获取原始申请数据并生成纸质表单打印）
const printRow = async (row: any) => {
  if (!row) {
    ElMessage.warning('没有数据可打印')
    return
  }
  // 尝试从API获取原始申请完整数据
  let appRecord: any = null
  try {
    const apiPaths: Record<string, { url: string; mapper?: (d: any) => any }> = {
      leave:         { url: '/api/leave-applications' },
      reimbursement: { url: '/api/reimbursements' },
      businessTrip:  { url: '/api/business-trips', mapper: mapTripRecord },
      entertainment: { url: '/api/entertainment-expenses' },
      meeting:       { url: '/api/meetings' },
      project:       { url: '/api/projects' }
    }
    const cfg = apiPaths[row.applicationType]
    if (cfg) {
      const singleRes = await fetch(`${cfg.url}/${row.applicationId}`)
      if (singleRes.ok) {
        const singleJson = await singleRes.json()
        if (singleJson.success && singleJson.data) {
          appRecord = cfg.mapper ? cfg.mapper(singleJson.data) : singleJson.data
        }
      }
    }
  } catch (e) { /* ignore */ }
  if (!appRecord) {
    try {
      const cfg = apiPaths[row.applicationType]
      if (cfg) {
        const listRes = await fetch(`${cfg.url}?pageSize=9999`)
        const listJson = await listRes.json()
        if (listJson.success) {
          const list = listJson.data?.list || listJson.data || []
          const origin = list.find((item: any) => String(item.id) === String(row.applicationId))
          appRecord = origin ? (cfg.mapper ? cfg.mapper(origin) : origin) : null
        }
      }
    } catch (e) { /* ignore */ }
  }
  appRecord = appRecord || { ...row, id: row.applicationId }
  const applicantName = extractRealName(String(appRecord.applicant || row.applicant || ''))
  const emp = allEmployees.value.find((e: any) => extractRealName(e.name) === applicantName)
  const dept = emp?.department || ''
  const typeActions: Record<string, (r: any, d: string) => void> = {
    leave:         (r, d) => exportLeaveFormHTML(r, d, true),
    reimbursement: (r, d) => exportReimbursementFormHTML(r, d, allEmployees.value, true),
    businessTrip:  (r, d) => exportBusinessTripFormHTML(r, d, allEmployees.value, true),
    entertainment: (r, d) => exportEntertainmentFormHTML(r, d, allEmployees.value, true),
    meeting:       (r, d) => {
      const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>会议详情</title><style>@page{size:A4 portrait;margin:10mm}body{font-family:"SimSun","宋体",serif;margin:0;padding:0;color:#000;font-size:14px;overflow-wrap:anywhere}.info-row{margin:10px 0;line-height:1.6}.info-label{font-weight:bold;display:inline-block;width:100px;vertical-align:top}</style></head><body><h2 style="text-align:center">会议详情</h2><div class="info-row"><span class="info-label">会议主题：</span>${r.meetingTitle || r.title || ''}</div><div class="info-row"><span class="info-label">会议时间：</span>${r.meetingDate || ''} ${r.meetingTime || ''}</div><div class="info-row"><span class="info-label">会议地点：</span>${r.meetingLocation || r.location || ''}</div><div class="info-row"><span class="info-label">组织者：</span>${r.organizer || ''}</div><div class="info-row"><span class="info-label">审批状态：</span>${r.status || ''}</div></body></html>`
      const win = window.open('', '_blank'); if (win) { win.document.open(); win.document.write(html); win.document.close(); win.onload = () => win.print(); }
    },
    project:       (r, d) => {
      
      const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>协同申请详情</title><style>@page{size:A4 portrait;margin:10mm}body{font-family:"SimSun","宋体",serif;margin:0;padding:0;color:#000;font-size:14px;overflow-wrap:anywhere}.info-row{margin:10px 0;line-height:1.6}.info-label{font-weight:bold;display:inline-block;width:100px;vertical-align:top}</style></head><body><h2 style="text-align:center">协同申请详情</h2><div class="info-row"><span class="info-label">发起人：</span>${r.applicant_name || r.applicant || ''}</div><div class="info-row"><span class="info-label">协同事项名称：</span>${r.projectName || r.title || ''}</div><div class="info-row"><span class="info-label">协作类型：</span>${r.projectType || ''}</div><div class="info-row"><span class="info-label">优先级：</span>${r.priority || ''}</div><div class="info-row"><span class="info-label">状态：</span>${r.status || ''}</div></body></html>`
      const win = window.open('', '_blank'); if (win) { win.document.open(); win.document.write(html); win.document.close(); win.onload = () => win.print(); }
    }
  }
  const action = typeActions[row.applicationType]
  if (action) {
    action(appRecord, dept)
  } else {
    // 通用打印
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>下发记录</title><style>@page{size:A4 portrait;margin:10mm}body{font-family:"SimSun","宋体",serif;margin:0;padding:0;color:#000;font-size:14px;overflow-wrap:anywhere;line-height:1.6}</style></head><body><h2 style="text-align:center">下发记录 ${formatDistributeCode(row.id)}</h2><p>类型：${row.applicationType}</p><p>申请人：${row.applicant}</p><p>下发人：${row.distributedBy}</p><p>下发时间：${row.distributeDate}</p><p>处理状态：${row.status}</p></body></html>`
    const win = window.open('', '_blank'); if (win) { win.document.open(); win.document.write(html); win.document.close(); win.onload = () => win.print(); }
  }
}
const tabs = computed(() => {
  const allMeetings = [...meetingRecords.value, ...allMeetingRecords.value]
  const uniqueMeetings = allMeetings.filter((item, index, self) =>
    index === self.findIndex(t => t.id === item.id)
  )

  const allProjects = [...projectRecords.value, ...allProjectRecords.value]
  const uniqueProjects = allProjects.filter((item, index, self) =>
    index === self.findIndex(t => t.id === item.id)
  )

  // 顶部主页签角标 = 「我申请的」+「我收到的」两个子页签角标之和，所见即所得
  // 知会数已由 LeavePanel 合并进 receivedPendingUnread，此处不再单独统计，避免重复计数
  // 无待办时角标为 0，模板直接隐藏
  const tabBadgeOf = (type: string) => {
    const p = panelBadgePayloads[type] || { ...emptyBadge }
    const red = p.appliedBadge + p.receivedPendingUnread
    return { badge: red, badgeType: 'red' }
  }
  const baseTabs = [
    { name: 'leave', label: '请假申请', icon: '📝', ...tabBadgeOf('leave') },
    { name: 'reimbursement', label: '报销申请', icon: '💰', ...tabBadgeOf('reimbursement') },
    { name: 'meeting', label: '会议申请', icon: '📅', ...tabBadgeOf('meeting') },
    { name: 'project', label: '协同申请', icon: '📊', ...tabBadgeOf('project') },
    { name: 'businessTrip', label: '出差申请', icon: '✈️', ...tabBadgeOf('businessTrip') },
    { name: 'entertainment', label: '招待申请', icon: '🍽️', ...tabBadgeOf('entertainment') }
  ]

  if (isCurrentUserZhang.value) {
    baseTabs.push({ name: 'distributed', label: '下发管理', icon: '📨', badge: pendingDistributedCount.value, badgeType: 'red' })
  }

  if (isAdminComputed.value || canDistribute.value) {
    baseTabs.push({ name: 'distributedByMe', label: '我下发的', icon: '📤', badge: 0, badgeType: 'gray' })
  }

  return baseTabs
})

const updateStats = () => {
  const allRecords = [
    ...(isAdminComputed.value ? allLeaveRecords.value : leaveRecords.value),
    ...(isAdminComputed.value ? allReimbursementRecords.value : reimbursementRecords.value),
    ...meetingRecords.value,
    ...(isAdminComputed.value ? allProjectRecords.value : projectRecords.value),
    ...(isAdminComputed.value ? allBusinessTripRecords.value : businessTripRecords.value),
    ...(isAdminComputed.value ? allEntertainmentRecords.value : entertainmentRecords.value)
  ]

  const pendingStat = approvalStats.value.find(s => s.key === 'pending')
  if (pendingStat) pendingStat.value = allRecords.filter(r => r.status === '审批中' || r.status === 'pending' || r.status === '待审核' || r.status === '待审批').length

  const approvedStat = approvalStats.value.find(s => s.key === 'approved')
  if (approvedStat) approvedStat.value = allRecords.filter(r => r.status === '已批准' || r.status === 'approved').length

  const rejectedStat = approvalStats.value.find(s => s.key === 'rejected')
  if (rejectedStat) rejectedStat.value = allRecords.filter(r => r.status === '已拒绝' || r.status === '拒绝' || r.status === 'rejected').length

  // 「已取消」为历史状态，统一归入「已撤回」统计
  const withdrawnStat = approvalStats.value.find(s => s.key === 'withdrawn')
  if (withdrawnStat) withdrawnStat.value = allRecords.filter(r => r.status === '已撤回' || r.status === 'withdrawn' || r.status === '已取消' || r.status === 'cancelled').length

  const returnedStat = approvalStats.value.find(s => s.key === 'returned')
  if (returnedStat) returnedStat.value = allRecords.filter(r => r.status === '已退回' || r.status === 'returned').length

  // 已删除（软删除）记录由统一接口返回，列表接口默认已过滤
  const deletedStat = approvalStats.value.find(s => s.key === 'deleted')
  if (deletedStat) deletedStat.value = deletedRecords.value.length

  const totalStat = approvalStats.value.find(s => s.key === 'total')
  if (totalStat) totalStat.value = allRecords.length
}

const statDetailDialogVisible = ref(false)
const statDetailTitle = ref('')
const statDetailRecords = ref<any[]>([])

const openStatDetail = (statKey: string) => {
  const allRecords = [
    ...(isAdminComputed.value ? allLeaveRecords.value : leaveRecords.value),
    ...(isAdminComputed.value ? allReimbursementRecords.value : reimbursementRecords.value),
    ...meetingRecords.value,
    ...(isAdminComputed.value ? allProjectRecords.value : projectRecords.value),
    ...(isAdminComputed.value ? allBusinessTripRecords.value : businessTripRecords.value),
    ...(isAdminComputed.value ? allEntertainmentRecords.value : entertainmentRecords.value)
  ].map(record => ({
    ...record,
    _type: record.projectName ? 'project' : record.reimburseType ? 'reimbursement' : record.leaveType ? 'leave' : record.destination ? 'businessTrip' : record.guestName ? 'entertainment' : 'meeting'
  }))

  let filteredRecords: any[] = []
  switch (statKey) {
    case 'pending':
      statDetailTitle.value = '待审批列表'
      filteredRecords = allRecords.filter(r => r.status === '审批中' || r.status === 'pending' || r.status === '待审核' || r.status === '待审批')
      break
    case 'approved':
      statDetailTitle.value = '已批准列表'
      filteredRecords = allRecords.filter(r => r.status === '已批准' || r.status === 'approved')
      break
    case 'rejected':
      statDetailTitle.value = '已拒绝列表'
      filteredRecords = allRecords.filter(r => r.status === '已拒绝' || r.status === '拒绝' || r.status === 'rejected')
      break
    case 'withdrawn':
      statDetailTitle.value = '已撤回列表'
      filteredRecords = allRecords.filter(r => r.status === '已撤回' || r.status === 'withdrawn' || r.status === '已取消' || r.status === 'cancelled')
      break
    case 'returned':
      statDetailTitle.value = '已退回列表'
      filteredRecords = allRecords.filter(r => r.status === '已退回' || r.status === 'returned')
      break
    case 'deleted':
      statDetailTitle.value = '已删除列表'
      filteredRecords = deletedRecords.value.map(r => ({ ...r, _type: r._type || 'meeting' }))
      break
    case 'total':
      statDetailTitle.value = '所有申请列表'
      filteredRecords = allRecords
      break
    default:
      return
  }

  statDetailRecords.value = filteredRecords
  statDetailDialogVisible.value = true
}

const approvalDialogVisible = ref(false)
const currentApprovalItem = ref<any>(null)
const approvalForm = ref({ id: '', type: '', comment: '', result: '', forward: false, forwardTo: '', distributeTargets: [] as string[], noticeTargets: [] as string[], noticeText: '' })
const approvalFormRef = ref()

const getApplicantName = (row: any, type: string) => {
  if (!row) return ''
  if (type === 'meeting') return extractRealName(row.organizer || '')
  return extractRealName(row.applicant_name || row.applicant || row.applicantName || '')
}

const openApprovalDialog = (row: any, type: string) => {
  currentApprovalItem.value = { ...row, type }
  // 下发对象默认值：仅张海琼；不放申请人本人（审批结果已通过审批通知告知）
  const defaultTargets = ['张海琼']
  // 知会对象默认值：总经理李智鑫（部门经理审批后知会备案，不产生二次审批）；排除申请人本人
  const applicantName = extractRealName(row.applicant || row.applicant_name || row.organizer || '')
  const defaultNoticeTargets = canNotice.value ? ['李智鑫'].filter(n => n !== applicantName) : []
  approvalForm.value = { id: row.id, type, comment: '', result: '', forward: false, forwardTo: '', distributeTargets: defaultTargets, noticeTargets: defaultNoticeTargets, noticeText: '' }
  approvalDialogVisible.value = true
}

const submitApproval = async () => {
  if (approvalForm.value.forward) {
    if (!approvalForm.value.forwardTo) {
      ElMessage.warning('请选择转交的审批人')
      return
    }
    approvalForm.value.result = '批准'
  } else if (!approvalForm.value.result) {
    ElMessage.warning('请选择审批结果')
    return
  }
  try {
    let response: any
    const data: any = { comment: approvalForm.value.comment, result: approvalForm.value.result, operator: currentUsername.value }
    if (approvalForm.value.forward) {
      data.forwardTo = approvalForm.value.forwardTo
    }
    switch (approvalForm.value.type) {
      case 'leave':
        response = await updateLeaveApplication(approvalForm.value.id, data)
        break
      case 'reimbursement':
        response = await updateReimbursement(approvalForm.value.id, data)
        break
      case 'meeting':
        response = await updateMeeting(approvalForm.value.id, data)
        break
      case 'project':
        response = await updateProject(approvalForm.value.id, data)
        break
      case 'businessTrip':
        response = await updateBusinessTrip(approvalForm.value.id, data)
        break
      case 'entertainment':
        response = await updateEntertainmentExpense(approvalForm.value.id, data)
        break
    }
    if (response?.success) {
      const item = currentApprovalItem.value
      const type = approvalForm.value.type
      // detailObj 组装提到公共位置：下发与知会都要用，不能只在下发块内定义
      let detailObj: any = {}
      if (type === 'meeting') {
        detailObj = { title: item.title, meetingDate: item.meetingDate, meetingTime: item.meetingTime, location: item.location, participants: item.participants, agenda: item.agenda }
      } else if (type === 'leave') {
        detailObj = { leaveType: item.leaveType, days: item.days, halfDayPeriod: item.halfDayPeriod, startDate: item.startDate, endDate: item.endDate, reason: item.reason, result: item.result, comment: item.comment, approver: extractRealName(item.approver || '') }
      } else if (type === 'reimbursement') {
        detailObj = { reimburseType: item.reimburseType, amount: item.amount, reimburseDate: item.reimburseDate, reason: item.reason }
      } else if (type === 'project') {
        detailObj = { projectName: item.projectName, projectType: item.projectType, budget: item.budget }
      } else if (type === 'businessTrip') {
        detailObj = { destination: item.destination, days: item.days, estimatedCost: item.estimatedCost }
      } else if (type === 'entertainment') {
        detailObj = { guestName: item.guestName, guestUnit: item.guestUnit, location: item.location, guestCount: item.guestCount, expenseType: item.expenseType, expenseAmount: item.expenseAmount, expenseDate: item.expenseDate, purpose: item.purpose }
      }
      const distributedAttachments = parseAttachments(item.attachments)
      if (distributedAttachments.length > 0) {
        detailObj.attachments = distributedAttachments
      }
      const targets = [...new Set(approvalForm.value.distributeTargets || [])]
      const effectiveTargets = targets.length > 0
        ? targets
        : (approvalForm.value.result === '批准' ? ['张海琼'] : [])
      if (approvalForm.value.result === '批准' && !approvalForm.value.forward && effectiveTargets.length > 0) {
        for (const target of effectiveTargets) {
          try {
            await addDistributedRecord({
              applicationId: item.id,
              applicationType: type,
              applicant: extractRealName(item.applicant || item.organizer || ''),
              distributedBy: extractRealName(currentUsername.value),
              targetUser: target,
              comment: '审批通过后自动下发',
              status: '待处理',
              approver: extractRealName(item.approver || ''),
              detail: JSON.stringify(detailObj)
            })
          } catch (e) {
            console.warn('自动下发失败(' + target + '):', e)
          }
        }
      }
      // 审批通过后发送知会（仅告知+确认知悉，不产生二次审批），与下发体系分离
      const noticeTargets = [...new Set(approvalForm.value.noticeTargets || [])].filter(Boolean)
      if (canNotice.value && approvalForm.value.result === '批准' && !approvalForm.value.forward && noticeTargets.length > 0) {
        try {
          await addApplicationNotice({
            applicationId: item.id,
            applicationType: type,
            applicant: extractRealName(item.applicant || item.organizer || ''),
            notifiedBy: extractRealName(currentUsername.value),
            targets: noticeTargets,
            noticeText: approvalForm.value.noticeText || '',
            detail: JSON.stringify(detailObj)
          })
        } catch (e) {
          console.warn('发送知会失败:', e)
        }
      }
      ElMessage.success(approvalForm.value.forward ? '已同意并转交给 ' + approvalForm.value.forwardTo : '审批已完成')
      approvalDialogVisible.value = false
      await loadAllDistributedRecords()
      await refreshAllData()
    } else {
      ElMessage.error(response?.message || '审批失败')
    }
  } catch (error) {
    console.error('审批失败:', error)
    ElMessage.error('审批失败')
  }
}

const detailDialogVisible = ref(false)
// 协同申请详情的协同对象列表（含角色/状态/追加人）
const projectCollaborators = ref<any[]>([])
// 是否存在「追加人」：仅当任一协同对象有追加人时才展示该列（与协同面板展开表一致，空时隐藏）
const hasAddedBy = computed(() => projectCollaborators.value.some((c: any) => c.added_by && c.added_by.toString().trim()))
const currentDetailItem = ref<any>(null)
const currentDetailType = ref('')
// 详情弹窗标题按申请类型区分，避免会议/请假等共用「申请详情」导致用户误解
const detailDialogTitle = computed(() => {
  const typeName = getApprovalTypeName(currentDetailType.value)
  return typeName && typeName !== currentDetailType.value ? `${typeName}详情` : '申请详情'
})

// 审批生命周期时间线：合并 approval_logs（审批动作）+ distributed_records（下发），按时间排序，
// 形成「提交→审批动作→退回/撤回→重提→下发」完整证据链。
const lifecycleLogs = ref<any[]>([])
const lifecycleDistributes = ref<any[]>([])
const lifecycleNotices = ref<any[]>([])
const lifecycleLoading = ref(false)

const ACTION_LABEL: Record<string, string> = {
  submit: '提交申请',
  approve: '批准',
  reject: '拒绝',
  forward: '转交',
  return: '退回',
  withdraw: '撤回',
  resubmit: '重新提交',
  ack: '已知晓',
  notice: '知会',
  process: '处理',
  opinion: '提交意见',
  auto_close: '自动关闭',
  reopen: '重开协同',
  add_collaborator: '追加协同对象'
}

// 业务时序权重：同一分钟内审批/下发/处理等动作写库时间常落在同一秒，
// 单靠时间无法区分先后。按业务链路定序（提交→批准→退回/重提→下发→处理→闭环），
// 权重越大表示业务上越晚发生，倒序展示时排得越靠上。
const ACTION_ORDER: Record<string, number> = {
  submit: 1,
  approve: 2, reject: 2, forward: 2,
  return: 3, withdraw: 3,
  resubmit: 4, ack: 4, opinion: 4,
  notice: 5,
  distribute: 5,
  process: 6,
  auto_close: 7, reopen: 7, add_collaborator: 7
}

// 拉取某条申请的完整生命周期（审批动作 + 下发），供详情页时间线展示
const loadLifecycle = async (type: string, id: any) => {
  lifecycleLogs.value = []
  lifecycleDistributes.value = []
  lifecycleNotices.value = []
  if (!type || !id) return
  lifecycleLoading.value = true
  try {
    const res = await api.get('/approval-logs', { params: { type, id } })
    if (res?.data?.success) {
      lifecycleLogs.value = res.data.data || []
      lifecycleDistributes.value = res.data.distributes || []
      lifecycleNotices.value = res.data.notices || []
    }
  } catch (e) {
    // 拉取失败不阻断详情展示，退化为旧式的 result 链
    lifecycleLogs.value = []
  } finally {
    lifecycleLoading.value = false
  }
}

// 合并审批动作与下发记录为时间线节点（按时间升序），每个节点含操作人/角色/动作/时间/说明
const lifecycleTimeline = computed(() => {
  const typeLabelMap: Record<string, string> = {
    leave: '请假', reimbursement: '报销', meeting: '会议', project: '协同', businessTrip: '出差', entertainment: '招待'
  }
  const nodes: any[] = []
  // 昨天迁移写入的「历史已读补齐」process 日志只用于给下发节点补时间，不单独渲染，避免与下发节点重复
  const backfillMap = new Map<number, string>()
  for (const log of lifecycleLogs.value) {
    const comment = String(log.comment || '')
    if (String(log.action || '') !== 'process' || !comment.includes('历史已读补齐')) continue
    const m = comment.match(/下发记录ID[:：]\s*(\d+)/)
    if (m) backfillMap.set(Number(m[1]), log.created_at)
  }
  // 权威知会记录存在时，知会节点由 notices 单独渲染（带状态+处理意见），跳过 notice 日志避免重复；
  // 历史数据无 notices 记录时保留日志兜底，避免老知会节点消失
  const hasNoticeRows = lifecycleNotices.value.length > 0
  for (const log of lifecycleLogs.value) {
    const action = String(log.action || '')
    if (action === 'distribute') continue // 下发展示由 distributes 单独渲染，避免重复
    if (action === 'process') continue // 处理节点状态已并入下发/知会节点展示，不再单独渲染（消息中心提醒不受影响）
    if (action === 'notice' && hasNoticeRows) continue // 知会由 notices 单独渲染，避免重复
    const targetUser = log.targetUser || log.target_user || '' // 兼容 approval_logs 的下划线字段
    let label = ACTION_LABEL[action] || action
    // 协同申请生命周期中，submit 统一显示为“发起协同”
    if (currentDetailType.value === 'project' && action === 'submit') label = '发起协同'
    let desc = ''
    if (action === 'submit') desc = targetUser ? `提交给 ${extractRealName(targetUser)} 审批` : (currentDetailType.value === 'project' ? '发起协同' : '提交申请')
    else if (action === 'forward') desc = targetUser ? `转交给 ${extractRealName(targetUser)} 审批` : '转交'
    else if (action === 'return') desc = log.comment ? `退回理由：${log.comment}` : '退回申请'
    else if (action === 'withdraw') desc = '申请人撤回该申请'
    else if (action === 'resubmit') desc = '撤回/退回后重新提交，重新进入审批'
    else if (action === 'ack') desc = '协同对象已知晓'
    else if (action === 'notice') desc = targetUser ? `知会 ${extractRealName(targetUser)}${log.comment ? '：' + log.comment : ''}` : (log.comment || '已发送知会')
    else if (action === 'process') desc = log.comment || '被下发人已确认处理该下发任务'
    else if (action === 'opinion') desc = log.comment ? `意见：${log.comment}` : '提交了意见'
    else if (action === 'auto_close') desc = '全部协同对象已响应，协同自动结束'
    else if (action === 'reopen') desc = log.comment || '协同被重新打开'
    else if (action === 'add_collaborator') desc = log.comment || '追加协同对象'
    else if (log.comment) desc = log.comment
    nodes.push({
      time: log.created_at,
      actor: log.actor,
      actorRole: log.actor_role || log.actorRole || '',
      action,
      title: label,
      desc,
      order: ACTION_ORDER[action] ?? 2,
      isDistribute: false
    })
  }
  for (const d of lifecycleDistributes.value) {
    const target = Array.isArray(d.targetUser)
      ? d.targetUser.map((t: string) => extractRealName(t)).join('、')
      : extractRealName(d.targetUser || '')
    const backfillTime = backfillMap.get(Number(d.id))
    const processed = d.status === '已处理' || !!backfillTime
    nodes.push({
      time: backfillTime || d.createdAt,
      actor: d.distributedBy,
      actorRole: '审批人/管理员',
      action: 'distribute',
      title: '下发',
      desc: `下发给 ${target}`,
      statusText: processed ? '已处理' : '待处理',
      statusProcessed: processed,
      order: ACTION_ORDER.distribute,
      isDistribute: true
    })
  }
  // 知会节点：由权威表 application_notices 渲染，展示对象+状态+处理意见，与下发对称
  for (const n of lifecycleNotices.value) {
    const target = extractRealName(n.targetUser || '')
    const processed = n.status === '已处理' || !!n.processedAt
    nodes.push({
      time: n.createdAt,
      actor: n.notifiedBy,
      actorRole: '审批人',
      action: 'notice',
      title: '知会',
      desc: `已发送知会给 ${target}`,
      statusText: processed ? '已处理' : '待处理',
      statusProcessed: processed,
      processNote: n.processComment || '',
      order: ACTION_ORDER.notice + 0.5, // 同秒时排在下发上方，与下发/知会写入顺序一致，隔断标记才能命中
      isNotice: true
    })
  }
  // 兜底：若审批日志/下发/知会全部为空（例如后端 appendApprovalLog 因异常静默失败、
  // 或历史数据缺失日志），基于申请主表合成一个「提交申请」节点，保证详情弹窗右栏
  // 生命周期永不空白。真实日志加载成功后 nodes 非空，此兜底自动失效。
  if (nodes.length === 0 && currentDetailItem.value) {
    const item = currentDetailItem.value as any
    const applicant = item.applicant || item.organizer || item.applicant_name || item.name || item.createdBy || ''
    const time = item.createdAt || item.created_at || item.submitTime || ''
    const approver = item.approver || item.currentApprover || ''
    const isProject = currentDetailType.value === 'project'
    nodes.push({
      time,
      actor: applicant,
      actorRole: '申请人',
      action: 'submit',
      title: isProject ? '发起协同' : '提交申请',
      desc: approver ? `提交给 ${extractRealName(approver)} 审批` : (isProject ? '发起协同' : '提交申请'),
      order: ACTION_ORDER.submit,
      isDistribute: false
    })
  }
  // 按时间倒序：最新的在最上方，最早的在最下方。
  // 同一秒内（业务动作连续写库常见）按业务时序权重定序：提交<批准<下发<处理，
  // 保证时间线呈现「批准在下发之前、下发在处理之前」，不会出现「批准排在下发上方」的倒挂。
  nodes.sort((a, b) => {
    const cmp = String(b.time || '').localeCompare(String(a.time || ''))
    if (cmp !== 0) return cmp
    return (b.order || 0) - (a.order || 0)
  })
  // 只在「知会组最后一条 → 下发」的交界处加隔断，知会组内部不重复隔断
  for (let i = 0; i < nodes.length - 1; i++) {
    if (nodes[i].isNotice && nodes[i + 1].isDistribute) nodes[i].noticeDivider = true
  }
  return nodes
})

const currentAttachments = computed(() => {
  return parseAttachments(currentDetailItem.value?.attachments)
})

const getAttachmentDownloadUrl = (file: { name: string; url: string }) => {
  // api 实例 baseURL 为 /api，这里用相对路径 /attachments/download，实际请求 /api/attachments/download
  // token 由 axios 拦截器通过 Authorization 头携带，不在 URL 中传递
  return `/attachments/download?file=${encodeURIComponent(file.url)}&name=${encodeURIComponent(file.name)}`
}

// 附件下载：走 axios（自动携带 Authorization），以 blob 方式拉取后本地下载，
// 避免浏览器直开 URL 不带 token 被全局 requireAuth 拦截返回「未登录」
const downloadAttachment = async (file: { name: string; url: string }) => {
  try {
    const res = await api.get(getAttachmentDownloadUrl(file), { responseType: 'blob' })
    const blob = new Blob([res.data])
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name || '下载文件'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } catch (e: any) {
    const msg = e?.response?.data?.message || e?.message || '未知错误'
    ElMessage.error('附件下载失败：' + msg)
  }
}

// 详情弹窗：字段以表格方式展示；存在退回理由时追加一行并高亮
const detailFieldRows = computed(() => {
  if (!currentDetailItem.value) return []
  const fields = getDetailFields(currentDetailItem.value, currentDetailType.value, currentUsername.value) || {}
  const rows = Object.entries(fields).map(([label, value]) => ({ label, value, highlight: false }))
  // 退回理由：若存在结构化 return_history，则由下方「退回记录」段统一展示（含退回人/时间），此处仅作旧数据兜底
  const rawHistory = currentDetailItem.value.return_history
  let hasStructuredReturn = false
  try { const h = rawHistory ? (typeof rawHistory === 'string' ? JSON.parse(rawHistory) : rawHistory) : null; hasStructuredReturn = Array.isArray(h) && h.length > 0 } catch {}
  const reason = currentDetailItem.value.return_reason || currentDetailItem.value.returnReason
  if (reason && !hasStructuredReturn) rows.push({ label: '退回理由', value: reason, highlight: true })
  return rows
})

const viewDetail = (row: any, type: string) => {
  currentDetailItem.value = row
  currentDetailType.value = type
  detailDialogVisible.value = true
  loadLifecycle(type, row?.id)
  // 协同申请：拉取协同对象（含角色/状态/追加人），用于详情页完整链路展示
  if (type === 'project') {
    projectCollaborators.value = []
    getProjectApplication(row?.id)
      .then((r: any) => { if (r && r.success) projectCollaborators.value = (r.data && r.data.collaborators) || [] })
      .catch(() => {})
  } else {
    projectCollaborators.value = []
  }
}

const getBusinessTripApprovalChain = (item: any) => {
  if (!item) return ''
  const parts: string[] = []
  try {
    const ah = item.approval_history
    if (ah) {
      const list = typeof ah === 'string' ? JSON.parse(ah) : ah
      if (Array.isArray(list) && list.length > 0) {
        for (const h of list) {
          const name = extractRealName(String(h.approverName || h.approver_name || h.approver || ''))
          if (!name) continue
          const act = String(h.action || '')
          const label = act.toLowerCase() === 'agree' ? '批准'
            : act.toLowerCase() === 'reject' ? '拒绝'
            : act.toLowerCase() === 'forward' ? '转交'
            : act || ''
          parts.push(`${name}:${label}`)
        }
        if (parts.length > 0) return parts.join('; ')
      }
    }
  } catch {}
  if (item.comment) {
    const segments = String(item.comment).split('\n---\n').map((s: string) => s.trim()).filter(Boolean)
    if (segments.length > 0) {
      return segments.map((s: string) => {
        const idx = s.indexOf(':')
        return idx > 0 ? s.substring(0, idx).trim() : s
      }).join('; ')
    }
  }
  if (item.approver) {
    return `当前审批人:${extractRealName(item.approver)}`
  }
  return ''
}

// 审批流程链：把 result 字段（"陈东:批准;李智鑫:退回"）格式化为「陈东 批准 → 李智鑫 退回」，
// 让申请人清晰看到每个审批人的具体动作及顺序（覆盖退回/撤回前的中间动作）。
const getResultChain = (item: any) => {
  if (!item || !item.result) return ''
  return String(item.result)
    .split(';')
    .map((seg: string) => {
      const s = seg.trim()
      if (!s) return ''
      const idx = s.indexOf(':')
      if (idx <= 0) return s
      const name = s.substring(0, idx).trim()
      const act = s.substring(idx + 1).trim()
      return `${name} ${act}`
    })
    .filter(Boolean)
    .join(' → ')
}

// 退回记录：结构化展示每次退回的「退回人 / 时间 / 理由」，解决多审批人时申请人看不清是谁退回、因何退回的问题
const returnHistoryRows = computed(() => {
  const item = currentDetailItem.value
  if (!item) return []
  const raw = item.return_history
  if (!raw) return []
  let list: any[] = []
  try { list = typeof raw === 'string' ? JSON.parse(raw) : raw } catch { list = [] }
  if (!Array.isArray(list)) return []
  return list.map((h: any) => ({
    returnedBy: h.returnedBy || h.operator || '未知审批人',
    reason: h.reason || '',
    returnedAt: h.returnedAt ? formatReturnTime(h.returnedAt) : ''
  }))
})

const formatReturnTime = (t: string) => {
  if (!t) return ''
  const d = new Date(t)
  if (isNaN(d.getTime())) return t
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

const toggleDistributedRead = async (row: any) => {
  try {
    const response = await markDistributedRead(row.id, 1)
    if (response.success) {
      row.read = 1
      row.status = '已处理'
      ElMessage.success('已标记为已处理')
    } else {
      ElMessage.error(response.message || '操作失败')
    }
  } catch (error) {
    console.error('标记下发已处理失败:', error)
    ElMessage.error('操作失败')
  }
}

// 下发详情：申请字段（表格行）。不含「审批记录」，审批历史见「申请详情」弹窗
const getApplicationDetailRows = (row: any) => {
  const type = row.applicationType
  const rows: { label: string; value: string }[] = []
  const push = (label: string, value: any) => {
    if (value === undefined || value === null || value === '') return
    rows.push({ label, value: String(value) })
  }
  if (type === 'meeting') {
    push('会议主题', row.meetingTitle || row.title || '')
    push('会议日期', row.meetingDate || '')
    push('会议地点', row.meetingLocation || row.location || '')
    push('会议时间', row.meetingTime || '')
  } else if (type === 'leave') {
    push('请假类型', row.leaveType || '-')
    push('请假天数', formatDays(row.days, row.halfDayPeriod))
    const sd = row.startDate || ''
    const ed = row.endDate || ''
    if (sd && ed) push('请假时间', `${sd} 至 ${ed}`)
    push('请假原因', row.reason || '')
  } else if (type === 'reimbursement') {
    push('报销类型', row.reimburseType || '-')
    push('合计金额', '¥' + (row.amount || 0))
  } else if (type === 'project') {
    push('发起人', row.applicant || '-')
    push('协同事项名称', row.projectName || '-')
    push('协作类型', row.projectType || '-')
    push('响应方式', '参与人填写意见，抄送已知悉')
    push('优先级', row.priority || '-')
    const projDept = (() => {
      const v = row.participatingDepartments || row.participating_departments || ''
      if (!v) return ''
      if (Array.isArray(v)) return v.join('、')
      try { const p = JSON.parse(v); return Array.isArray(p) ? p.join('、') : String(p) } catch { return String(v) }
    })()
    if (projDept) push('参与部门', projDept)
  } else if (type === 'businessTrip') {
    push('目的地', row.destination || '-')
    push('出差天数', formatDays(row.days))
  } else if (type === 'entertainment') {
    push('客户名称', row.guestName || '-')
    push('招待单位', row.guestUnit || '-')
    push('场所', row.location || '-')
    push('招待金额', '¥' + (row.expenseAmount || 0))
  }
  return rows
}

// 下发明细：附件列表
const getDistributedAttachmentsList = (row: any) => {
  if (!row.detail) return []
  try {
    const detail = JSON.parse(row.detail)
    const files = Array.isArray(detail.attachments) ? detail.attachments : []
    return files.map((f: any) => ({ name: f.name || '附件', url: f.url || '' }))
  } catch (e) {
    return []
  }
}

// 下发详情弹窗（表格样式）
const distributedDetailVisible = ref(false)
const distributedDetailRows = ref<any[]>([])

const viewDistributedDetail = async (row: any, extraRows: { label: string; value: string }[] = []) => {
  const rows: any[] = []
  const push = (label: string, value: any) => {
    if (value === undefined || value === null || value === '') return
    rows.push({ label, value: String(value) })
  }
  push('下发编号', String(row.id).startsWith('XF') ? row.id : formatDistributeCode(row.id))
  push('申请类型', getApplicationTypeLabel(row.applicationType))
  push('原申请编号', '#' + row.applicationId)
  push('原申请人', row.applicant)
  push('审批人', row.approver && row.approver !== '未指定' ? row.approver : row.distributedBy)
  push('下发人', row.distributedBy)
  push('下发时间', row.distributeDate)
  push('处理状态', row.status)
  if (extraRows && extraRows.length) rows.push(...extraRows)
  const appRows = getApplicationDetailRows(row)
  if (appRows.length) rows.push(...appRows)
  const files = getDistributedAttachmentsList(row)
  if (files.length) rows.push({ label: '附件', value: files.map((f: any) => f.name).join('、'), attachments: files })
  distributedDetailRows.value = rows
  // 同步拉取该申请的完整审批生命周期（提交→审批动作→退回/撤回→重提→下发），使下发管理详情也能看到证据链
  if (row.applicationType && row.applicationId) {
    await loadLifecycle(row.applicationType, row.applicationId)
  }
  distributedDetailVisible.value = true
}

// 合并行（一次下发多人）：补充接收人与处理状态汇总
const viewGroupDistributedDetail = (g: MyDistributedGroup) => {
  const ids = g.records.map((r: any) => Number(r.id)).filter((v: number) => Number.isFinite(v))
  const minId = ids.length ? Math.min(...ids) : ''
  const maxId = ids.length ? Math.max(...ids) : ''
  const receivers = groupReceivers(g)
  const readInfo = groupReadInfo(g)
  const perLine = g.records.map((r: any) => `${formatDistributeCode(r.id)} ${r.targetUser} ${r.status === '已处理' ? '已处理' : '待处理'}`).join('；')
  const extraRows = [
    { label: '接收人', value: `${receivers.join('、')}（共 ${receivers.length} 人）` },
    { label: '处理进度', value: readInfo.text },
    { label: '逐人明细', value: perLine },
  ]
  viewDistributedDetail({
    ...(g.records[0] || {}),
    id: ids.length > 1 ? `${formatDistributeCode(minId)}~${formatDistributeCode(maxId)}` : formatDistributeCode(g.records[0]?.id ?? ''),
    distributeDate: g.sameTime ? g.distributeDate : `${g.distributeDate} 起`
  }, extraRows)
}

const terminateProcess = async (row: any, type: string) => {
  try {
    await ElMessageBox.confirm(
      '确定要强制终止该审批流程吗？此操作不可恢复！',
      '⚠️ 警告：终止审批流程',
      {
        confirmButtonText: '确定终止',
        cancelButtonText: '取消',
        type: 'error',
        confirmButtonClass: 'el-button--danger'
      }
    )
    let response: any
    const data = {
      result: '已终止',
      comment: `管理员[${currentUsername.value}]强制终止流程`,
      operator: currentUsername.value
    }
    switch (type) {
      case 'leave':
        response = await updateLeaveApplication(row.id, data)
        break
      case 'reimbursement':
        response = await updateReimbursement(row.id, data)
        break
      case 'meeting':
        response = await updateMeeting(row.id, data)
        break
      case 'project':
        response = await updateProject(row.id, data)
        break
      case 'businessTrip':
        response = await updateBusinessTrip(row.id, data)
        break
      case 'entertainment':
        response = await updateEntertainmentExpense(row.id, data)
        break
    }
    if (response?.success) {
      ElMessage.success('流程已强制终止')
      await refreshAllData()
    } else {
      ElMessage.error(response?.message || '终止失败')
    }
  } catch (error: any) {
    if (error !== 'cancel') {
      console.error('终止流程失败:', error)
      ElMessage.error('终止流程失败')
    }
  }
}

const loadEmployees = async () => {
  try {
    const response = await getEmployees()
    if (response.success) {
      allEmployees.value = response.data
    }
  } catch (error) {
    console.error('获取员工数据失败:', error)
  }
}

const filterUserRecords = (records: any[]) => {
  const currentName = extractRealName(currentUsername.value)
  return records.filter((item: any) => {
    // 审批历史中是否出现过当前用户（审批/转发过都算）
    let inHistory = false
    try {
      const ah = item.approval_history
      if (ah) {
        const list = typeof ah === 'string' ? JSON.parse(ah) : ah
        if (Array.isArray(list)) {
          inHistory = list.some((h: any) => extractRealName(h.approverName || h.approver_name || h.approver || '') === currentName)
        }
      }
    } catch {}
    // comment 字段格式："陈东: 意见\n---\n李智鑫: 意见"，包含操作过的审批人
    let inComment = false
    try {
      if (item.comment) {
        inComment = String(item.comment).split('\n---\n').some((seg: string) => {
          const idx = seg.indexOf(':')
          return idx > 0 && extractRealName(seg.substring(0, idx).trim()) === currentName
        })
      }
    } catch {}
    return (
      extractRealName(item.applicant || item.organizer || item.applicant_name) === currentName ||
      extractRealName(item.approver) === currentName ||
      (item.result && item.result.includes(currentName + ':')) ||
      inHistory ||
      inComment
    )
  })
}

const loadLeaveRecords = async () => {
  try {
    const response = await getLeaveApplications()
    if (response.success) {
      leaveRecords.value = filterUserRecords(response.data)
        .map((item: any) => ({ ...item, submitDate: item.createdAt?.substring(0, 10) || '' }))
    }
  } catch (error) {
    console.error('获取请假记录失败:', error)
  }
}

const loadReimbursementRecords = async () => {
  try {
    const response = await getReimbursements()
    if (response.success) {
      reimbursementRecords.value = filterUserRecords(response.data)
        .map((item: any) => ({ ...item, submitDate: item.createdAt?.substring(0, 10) || '' }))
    }
  } catch (error) {
    console.error('获取报销记录失败:', error)
  }
}

const loadMeetingRecords = async () => {
  try {
    const response = await getMeetings()
    if (response.success) {
      meetingRecords.value = filterUserRecords(response.data)
        .map((item: any) => ({ ...item, submitDate: item.createdAt?.substring(0, 10) || '' }))
    }
  } catch (error) {
    console.error('获取会议记录失败:', error)
  }
}

const loadProjectRecords = async () => {
  try {
    const response = await getProjects()
    if (response.success && response.data && response.data.list) {
      projectRecords.value = filterUserRecords(response.data.list.map((item: any) => ({
        ...item,
        applicant: item.applicant_name,
        projectName: item.project_name || '',
        projectType: item.project_type || '',
        submitDate: item.created_at?.substring(0, 10) || ''
      }))).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    }
  } catch (error) {
    console.error('获取项目记录失败:', error)
  }
}

const mapTripRecord = (item: any) => {
  const resolveNameById = (id: any) => {
    const e = allEmployees.value.find((x: any) => String(x.id) === String(id))
    return e ? extractRealName(e.name) : String(id)
  }
  const parseCompanion = () => {
    try {
      const raw = item.accompany_persons || item.accompanyPersons || ''
      if (!raw) return ''
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (Array.isArray(parsed)) return parsed.map(resolveNameById).join('、')
      return String(raw)
    } catch { return '' }
  }
  return {
    ...item,
    applicant: item.applicant_name,
    destination: item.destination || '',
    companion: parseCompanion(),
    purpose: item.purpose || '',
    startDate: item.start_date || '',
    endDate: item.end_date || '',
    submitDate: item.created_at?.substring(0, 10) || '',
    estimatedCost: item.estimated_cost || item.estimatedCost || 0,
    approver: item.approver || '',
    approval_history: (() => { try { return typeof item.approval_history === 'string' ? JSON.parse(item.approval_history) : item.approval_history } catch { return [] } })()
  }
}

const loadBusinessTripRecords = async () => {
  try {
    const response = await getBusinessTrips({ pageSize: 9999 })
    if (response.success && response.data && response.data.list) {
      const all = response.data.list.map(mapTripRecord)
      businessTripRecords.value = filterUserRecords(all).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    }
  } catch (error) {
    console.error('获取出差记录失败:', error)
  }
}

const loadAllLeaveRecords = async () => {
  try {
    const response = await getLeaveApplications()
    if (response.success) {
      allLeaveRecords.value = response.data.map((item: any) => ({
        ...item,
        submitDate: item.createdAt?.substring(0, 10) || '',
        distributedUsers: []
      }))
    }
  } catch (error) {
    console.error('获取所有请假记录失败:', error)
  }
}

const loadAllReimbursementRecords = async () => {
  try {
    const response = await getReimbursements()
    if (response.success) {
      allReimbursementRecords.value = response.data.map((item: any) => ({
        ...item,
        submitDate: item.createdAt?.substring(0, 10) || '',
        distributedUsers: []
      }))
    }
  } catch (error) {
    console.error('获取所有报销记录失败:', error)
  }
}

const loadAllMeetingRecords = async () => {
  try {
    const response = await getMeetings()
    if (response.success) {
      allMeetingRecords.value = response.data.map((item: any) => ({
        ...item,
        submitDate: item.createdAt?.substring(0, 10) || '',
        distributedUsers: []
      }))
    }
  } catch (error) {
    console.error('获取所有会议记录失败:', error)
  }
}

const loadAllProjectRecords = async () => {
  try {
    const response = await getProjects()
    if (response.success && response.data && response.data.list) {
      allProjectRecords.value = response.data.list.map((item: any) => ({
        ...item,
        applicant: item.applicant_name,
        projectName: item.project_name || '',
        projectType: item.project_type || '',
        submitDate: item.created_at?.substring(0, 10) || '',
        distributedUsers: []
      })).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    }
  } catch (error) {
    console.error('获取所有项目记录失败:', error)
  }
}

const loadAllBusinessTripRecords = async () => {
  try {
    const response = await getBusinessTrips({ pageSize: 9999 })
    if (response.success && response.data && response.data.list) {
      allBusinessTripRecords.value = response.data.list.map((item: any) => ({
        ...mapTripRecord(item),
        distributedUsers: []
      })).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    }
  } catch (error) {
    console.error('获取所有出差记录失败:', error)
  }
}

const loadEntertainmentRecords = async () => {
  try {
    const response = await getEntertainmentExpenses()
    if (response.success) {
      entertainmentRecords.value = filterUserRecords(response.data)
        .map((item: any) => ({ ...item, submitDate: item.createdAt?.substring(0, 10) || '' }))
        .sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    }
  } catch (error) {
    console.error('获取招待费记录失败:', error)
  }
}

const loadAllEntertainmentRecords = async () => {
  try {
    const response = await getEntertainmentExpenses()
    if (response.success) {
      allEntertainmentRecords.value = response.data.map((item: any) => ({
        ...item,
        submitDate: item.createdAt?.substring(0, 10) || '',
        distributedUsers: []
      })).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    }
  } catch (error) {
    console.error('获取所有招待费记录失败:', error)
  }
}

const originRecordMap = ref<Record<string, any>>({})

const apiOriginPaths: Record<string, string> = {
  leave:         '/api/leave-applications',
  reimbursement: '/api/reimbursements',
  businessTrip:  '/api/business-trips',
  entertainment: '/api/entertainment-expenses',
  meeting:       '/api/meetings',
  project:       '/api/projects'
}

const fetchOriginRecord = async (type: string, id: any) => {
  const key = `${type}_${id}`
  if (originRecordMap.value[key]) return originRecordMap.value[key]
  const path = apiOriginPaths[type]
  if (!path) return null
  try {
    const res = await fetch(`${path}/${id}`)
    if (!res.ok) return null
    const json = await res.json()
    if (json.success && json.data) {
      let rec = json.data
      if (typeof rec.approval_history === 'string') {
        try { rec.approval_history = JSON.parse(rec.approval_history) } catch {}
      }
      originRecordMap.value[key] = rec
      return rec
    }
  } catch {}
  return null
}

const ensureOriginRecordsLoaded = async (records: any[]) => {
  const missing = records.filter((r: any) => !originRecordMap.value[`${r.applicationType}_${r.applicationId}`] && apiOriginPaths[r.applicationType])
  await Promise.all(missing.map((r: any) => fetchOriginRecord(r.applicationType, r.applicationId)))
}

const loadAllDistributedRecords = async () => {
  try {
    const response = await getAllDistributedRecords()
    if (response.success) {
      allDistributedRecords.value = (response.data || []).map((r: any) => enrichDistributedRecord(r)).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
      await ensureOriginRecordsLoaded(allDistributedRecords.value)
    }
  } catch (error) {
    console.error('获取所有下发记录失败:', error)
  }
}

const enrichDistributedRecord = (record: any) => {
  let extra: any = {}
  if (record.detail) {
    try {
      extra = JSON.parse(record.detail)
    } catch (e) {
      console.error('解析下发详情失败:', e)
    }
  } else {
    const aid = record.applicationId
    const type = record.applicationType
    if (type === 'meeting') {
      const meeting = [...meetingRecords.value, ...allMeetingRecords.value].find((m: any) => String(m.id) === String(aid))
      if (meeting) {
        extra = { title: meeting.title, meetingDate: meeting.meetingDate, meetingLocation: meeting.location, meetingTime: meeting.meetingTime }
      }
    } else if (type === 'leave') {
      const leave = [...leaveRecords.value, ...allLeaveRecords.value].find((l: any) => String(l.id) === String(aid))
      if (leave) extra = { leaveType: leave.leaveType, days: leave.days, halfDayPeriod: leave.halfDayPeriod, startDate: leave.startDate, endDate: leave.endDate }
    } else if (type === 'reimbursement') {
      const reimb = [...reimbursementRecords.value, ...allReimbursementRecords.value].find((r: any) => String(r.id) === String(aid))
      if (reimb) extra = { reimburseType: reimb.reimburseType, amount: reimb.amount }
    } else if (type === 'project') {
      const proj = [...projectRecords.value, ...allProjectRecords.value].find((p: any) => String(p.id) === String(aid))
      if (proj) extra = { projectName: proj.projectName, projectType: proj.projectType }
    } else if (type === 'businessTrip') {
      const trip = [...businessTripRecords.value, ...allBusinessTripRecords.value].find((t: any) => String(t.id) === String(aid))
      if (trip) extra = { destination: trip.destination, days: trip.days, approver: trip.approver }
    } else if (type === 'entertainment') {
      const ent = [...entertainmentRecords.value, ...allEntertainmentRecords.value].find((e: any) => String(e.id) === String(aid))
      if (ent) extra = { guestName: ent.guestName, guestUnit: ent.guestUnit, location: ent.location, expenseAmount: ent.expenseAmount }
    }
  }
  return { ...record, ...extra }
}

const loadDistributedRecords = async () => {
  try {
    loading.value = true
    const realUsername = extractRealName(currentUsername.value)
    const response = await getDistributedRecords(realUsername)
    if (response.success) {
      distributedRecords.value = response.data.map((record: any) => enrichDistributedRecord({
        ...record,
        distributeDate: record.createdAt ? formatDate(record.createdAt, true) : ''
      })).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    } else {
      distributedRecords.value = []
    }
  } catch (error) {
    console.error('获取下发记录失败:', error)
    distributedRecords.value = []
  } finally {
    loading.value = false
  }
}

const loadMyDistributedRecords = async () => {
  try {
    const realUsername = extractRealName(currentUsername.value)
    const response = await getDistributedByMe(realUsername)
    if (response.success) {
      myDistributedRecords.value = response.data.map((record: any) => enrichDistributedRecord({
        ...record,
        distributeDate: record.createdAt ? formatDate(record.createdAt, true) : ''
      })).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    } else {
      myDistributedRecords.value = []
    }
  } catch (error) {
    console.error('获取我下发的记录失败:', error)
    myDistributedRecords.value = []
  } finally {
    await nextTick()
    applyExpandKey()
  }
}

// ===== 知会记录（我收到的）=====
const loadNoticeRecords = async () => {
  try {
    const response = await getMyApplicationNotices()
    if (response.success) {
      noticeRecords.value = (response.data || []).map((r: any) => ({
        ...r,
        noticeDate: r.createdAt ? formatDate(r.createdAt, true) : ''
      })).sort((a: any, b: any) => (b.id || 0) - (a.id || 0))
    } else {
      noticeRecords.value = []
    }
  } catch (error) {
    console.error('获取知会记录失败:', error)
    noticeRecords.value = []
  }
}

// 知会详情弹窗：把 detail JSON 拆成「字段/内容」行，与下发详情口径一致
const noticeDetailRowsFrom = (record: any): { label: string; value: string }[] => {
  let detail: any = {}
  try { detail = record?.detail ? JSON.parse(record.detail) : {} } catch { detail = {} }
  const LABELS: Record<string, string> = {
    leaveType: '请假类型', days: '请假天数', halfDayPeriod: '半天时段', startDate: '开始日期', endDate: '结束日期',
    reason: '事由', result: '审批结果', comment: '审批意见', approver: '审批人',
    reimburseType: '报销类型', amount: '金额', reimburseDate: '报销日期',
    title: '会议标题', meetingDate: '会议日期', meetingTime: '会议时间', location: '地点', participants: '参会人员', agenda: '议程',
    projectName: '项目名称', projectType: '项目类型', budget: '预算',
    destination: '目的地', estimatedCost: '预计费用',
    guestName: '来宾姓名', guestUnit: '来宾单位', guestCount: '来宾人数', expenseType: '费用类型', expenseAmount: '费用金额', expenseDate: '费用日期', purpose: '事由'
  }
  const rows: { label: string; value: string }[] = []
  for (const [k, v] of Object.entries(detail)) {
    if (k === 'attachments' || v === null || v === undefined || v === '') continue
    rows.push({ label: LABELS[k] || k, value: String(v) })
  }
  return rows
}

const viewNoticeDetail = (row: any) => {
  currentNotice.value = { ...row }
  noticeDetailRows.value = noticeDetailRowsFrom(row)
  noticeProcessComment.value = row.processComment || ''
  noticeProcessVisible.value = true
}

const openNoticeProcess = (row: any) => {
  viewNoticeDetail(row)
}

const submitNoticeProcess = async () => {
  if (!currentNotice.value) return
  try {
    const res = await processApplicationNotice(currentNotice.value.id, noticeProcessComment.value)
    if (res.success) {
      ElMessage.success('已确认知悉')
      noticeProcessVisible.value = false
      // 本地同步状态，角标随之减少
      const row = noticeRecords.value.find(r => r.id === currentNotice.value.id)
      if (row) { row.status = '已处理'; row.processComment = noticeProcessComment.value }
      await loadNoticeRecords()
      await refreshAllData()
    } else {
      ElMessage.error(res.message || '处理失败')
    }
  } catch (e) {
    console.error('处理知会失败:', e)
    ElMessage.error('处理知会失败')
  }
}

const loadNonAdminData = async () => {
  await Promise.all([
    loadLeaveRecords(),
    loadReimbursementRecords(),
    loadMeetingRecords(),
    loadProjectRecords(),
    loadBusinessTripRecords(),
    loadEntertainmentRecords()
  ])
}

const loadAdminData = async () => {
  await loadAllDistributedRecords()
  await Promise.all([
    loadAllLeaveRecords(),
    loadAllReimbursementRecords(),
    loadAllMeetingRecords(),
    loadAllProjectRecords(),
    loadAllBusinessTripRecords(),
    loadAllEntertainmentRecords()
  ])
}

// 加载已删除（软删除）申请：管理员可见全部，普通用户仅本人
const loadDeletedRecords = async () => {
  try {
    const response = await getDeletedApplications()
    if (response.success) {
      deletedRecords.value = response.data || []
    }
  } catch (error) {
    console.error('获取已删除申请失败:', error)
  }
}

const refreshAllData = async () => {
  await loadNonAdminData()
  if (isAdminComputed.value) {
    await loadAdminData()
  } else if (canDistribute.value) {
    await loadAllDistributedRecords()
  }
  await loadDeletedRecords()
  updateStats()
  await loadDistributedRecords()
  await loadMyDistributedRecords()
  await loadNoticeRecords()
  await Promise.all([
    leavePanelRef.value?.fetchData(),
    reimbursementPanelRef.value?.fetchData(),
    meetingPanelRef.value?.fetchData(),
    projectPanelRef.value?.fetchData(),
    businessTripPanelRef.value?.fetchData(),
    entertainmentPanelRef.value?.fetchData()
  ])
}

const handleSearch = () => {}
const handleBack = () => {
  // 从消息中心点击进入时，返回直接回首页；否则按正常历史回退
  if (route.query.fromNotification) {
    router.push('/')
  } else {
    router.back()
  }
}

watch(() => route.query, (query) => {
  if (query.tab) {
    const validTabs = ['leave', 'reimbursement', 'meeting', 'project', 'businessTrip', 'entertainment', 'distributed', 'distributedByMe']
    if (validTabs.includes(query.tab as string)) {
      activeTab.value = query.tab as string
    }
  }
  if (query.subTab) {
    defaultSubTab.value = (query.subTab as string) || 'applied'
  }
  if (query.subType) {
    const validSubTypes = ['all', 'leave', 'reimbursement', 'meeting', 'project', 'businessTrip', 'entertainment']
    if (validSubTypes.includes(query.subType as string)) {
      distributedActiveSubTab.value = query.subType as string
    }
  }
  if (query.expandKey) {
    applyExpandKey()
  }
  if (query.action === 'create' && query.type) {
    const type = query.type as string
    if (type === 'leave') {
      router.replace('/oa/leave-apply')
    } else if (type === 'reimbursement') {
      router.replace('/oa/reimbursement-apply')
    } else if (type === 'meeting') {
      router.replace('/oa/meeting-apply')
    }
  }
}, { immediate: true })

let refreshInterval: ReturnType<typeof setInterval> | null = null
let isRefreshing = false

const startAutoRefresh = () => {
  if (refreshInterval) return
  refreshInterval = setInterval(async () => {
    if (isRefreshing) return
    isRefreshing = true
    try {
      await refreshAllData()
    } catch (e) {
      console.error('自动刷新失败:', e)
    } finally {
      isRefreshing = false
    }
  }, 3000)
}

onMounted(async () => {
  await loadEmployees()
  await refreshAllData()
  await nextTick()
  if (!route.query.tab) {
    const firstTodoTab = findFirstTodoTab()
    if (firstTodoTab) {
      activeTab.value = firstTodoTab
      if (route.query.fromTodo === '1') defaultSubTab.value = 'received'
    } else {
      // 兜底：定位到第一个有角标的页签（跳过无审批环节的协同申请）
      const tabWithData = tabs.value.find(t => t.name !== 'project' && t.badge > 0)
      if (tabWithData) activeTab.value = tabWithData.name
    }
  }
  startAutoRefresh()
})

// 「待我审批」落点：按审批类页签顺序找到第一个「我收到的」有待审批单据的页签（协同申请无审批环节须跳过）
const findFirstTodoTab = () => {
  const order = ['leave', 'reimbursement', 'meeting', 'businessTrip', 'entertainment']
  return order.find(name => (panelBadgePayloads[name]?.receivedPendingUnread || 0) > 0) || ''
}

// 子组件 badge 回传有异步时序，兜底确保从首页「待我审批」进入时落到实际有待办的页签
watch(panelBadgePayloads, () => {
  if (route.query.fromTodo !== '1' || route.query.tab) return
  const first = findFirstTodoTab()
  if (first && defaultSubTab.value === 'received') {
    activeTab.value = first
  }
}, { deep: true })

onUnmounted(() => {
  if (refreshInterval) {
    clearInterval(refreshInterval)
    refreshInterval = null
  }
})
</script>

<style scoped>
.approval-center-container {
  width: 100%;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  background: linear-gradient(135deg, #E4EDF2 0%, #F0F4F8 100%);
}
.header {
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid rgba(30, 90, 168, 0.2);
  padding: 0 2rem;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: relative;
  z-index: 100;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
}
.logo {
  position: relative;
  display: flex;
  align-items: center;
}
.logo-text {
  font-size: 1.5rem;
  font-weight: bold;
  color: #333;
  text-shadow: 0 0 10px rgba(30, 90, 168, 0.3);
}
.logo-glow {
  position: absolute;
  top: -50%;
  left: -20%;
  width: 140%;
  height: 200%;
  background: linear-gradient(45deg, transparent, rgba(30, 90, 168, 0.3), transparent);
  filter: blur(20px);
  animation: glow 3s ease-in-out infinite;
}
@keyframes glow {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 0.6; }
}
.nav {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
  max-width: 720px;
}
.nav-item { white-space:nowrap; flex-shrink:0;
  color: rgba(51, 51, 51, 0.8);
  text-decoration: none;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
  border: none;
  background: none;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
}
.nav-item:hover,
.nav-item.active {
  color: #333;
  background: rgba(30, 90, 168, 0.2);
  box-shadow: 0 0 15px rgba(30, 90, 168, 0.3);
}
.logout-btn { white-space:nowrap; flex-shrink:0;
  background: rgba(244, 67, 54, 0.1);
  color: #d32f2f;
  border: 1px solid rgba(244, 67, 54, 0.3);
  border-radius: 6px;
  padding: 0.5rem 1rem;
  cursor: pointer;
  transition: all 0.3s ease;
}
.logout-btn:hover {
  background: rgba(244, 67, 54, 0.2);
  box-shadow: 0 0 15px rgba(244, 67, 54, 0.2);
}
.main-content {
  flex: 1;
  overflow-y: auto;
  padding: 2rem;
  position: relative;
  z-index: 1;
}
.content-wrapper {
  max-width: 1400px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}
.header-left {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.section-title {
  font-size: 1.5rem;
  font-weight: 600;
  color: #333;
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.title-icon {
  width: 36px;
  height: 36px;
  background: linear-gradient(45deg, #1E5AA8, #87CEEB);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  box-shadow: 0 4px 15px rgba(30, 90, 168, 0.3);
}
.title-icon svg {
  width: 20px;
  height: 20px;
}
.page-subtitle {
  color: rgba(51, 51, 51, 0.6);
  font-size: 0.9rem;
  margin: 0;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.search-box {
  width: 280px;
}
.stats-bar {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 1rem;
}
.stat-item {
  background: rgba(255, 255, 255, 0.9);
  border-radius: 12px;
  padding: 1.25rem;
  display: flex;
  align-items: center;
  gap: 1rem;
  backdrop-filter: blur(5px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
  transition: all 0.3s ease;
  cursor: pointer;
}
.stat-item:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 25px rgba(30, 90, 168, 0.15);
}
.stat-icon-wrapper {
  width: 48px;
  height: 48px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.stat-icon-wrapper svg {
  width: 24px;
  height: 24px;
}
.stat-content {
  display: flex;
  flex-direction: column;
}
.stat-number {
  font-size: 1.5rem;
  font-weight: 700;
  color: #333;
  line-height: 1;
}
.stat-name {
  font-size: 0.85rem;
  color: rgba(51, 51, 51, 0.6);
  margin-top: 0.25rem;
}
.stat-arrow {
  margin-left: auto;
  color: rgba(51, 51, 51, 0.3);
}
.stat-arrow svg {
  width: 20px;
  height: 20px;
}
.tabs-container {
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(30, 90, 168, 0.2);
  border-radius: 16px;
  overflow: hidden;
  backdrop-filter: blur(5px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
}
.tabs-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.5rem;
  border-bottom: 1px solid rgba(30, 90, 168, 0.1);
  background: rgba(30, 90, 168, 0.05);
}
.custom-tabs {
  display: flex;
  gap: 0.5rem;
}
.tab-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 1.25rem;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.3s ease;
  font-size: 0.9rem;
  color: rgba(51, 51, 51, 0.7);
  background: rgba(255, 255, 255, 0.5);
  border: 1px solid transparent;
}
.tab-item:hover {
  background: rgba(255, 255, 255, 0.8);
  border-color: rgba(30, 90, 168, 0.3);
}
.tab-item.active {
  background: linear-gradient(45deg, #1E5AA8, #87CEEB);
  color: #fff;
  box-shadow: 0 4px 15px rgba(30, 90, 168, 0.3);
}
.tab-icon {
  font-size: 1.1rem;
}
.tab-badge.tab-badge-gray {
  background: rgba(128, 128, 128, 0.6);
  color: #fff;
  font-size: 0.7rem;
  padding: 0.1rem 0.5rem;
  border-radius: 10px;
  font-weight: 600;
}

.tab-badge {
  background: #FF5252;
  color: #fff;
  font-size: 0.7rem;
  padding: 0.1rem 0.5rem;
  border-radius: 10px;
  font-weight: 600;
}
.view-toggle {
  display: flex;
  gap: 0.5rem;
}
.toggle-btn {
  width: 36px;
  height: 36px;
  border: 1px solid rgba(30, 90, 168, 0.3);
  background: rgba(255, 255, 255, 0.8);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.3s ease;
  color: rgba(51, 51, 51, 0.6);
}
.toggle-btn svg {
  width: 18px;
  height: 18px;
}
.toggle-btn:hover {
  border-color: rgba(30, 90, 168, 0.5);
  color: #1E5AA8;
}
.toggle-btn.active {
  background: linear-gradient(45deg, #1E5AA8, #87CEEB);
  border-color: transparent;
  color: #fff;
}
.tab-content {
  padding: 1.5rem;
}
.tab-panel {
  animation: fadeIn 0.3s ease;
}
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
.id-badge {
  background: rgba(30, 90, 168, 0.1);
  color: #1E5AA8;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  font-size: 0.85rem;
  font-weight: 500;
}
.type-tag {
  display: inline-block;
  padding: 0.25rem 0.75rem;
  border-radius: 20px;
  font-size: 0.8rem;
  font-weight: 500;
}
.status-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.75rem;
  border-radius: 20px;
  font-size: 0.8rem;
  font-weight: 500;
}
.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.status-tag.status-pending {
  background: rgba(255, 152, 0, 0.1);
  color: #FF9800;
  border: 1px solid rgba(255, 152, 0, 0.3);
}
.status-tag.status-approved {
  background: rgba(76, 175, 80, 0.1);
  color: #4CAF50;
  border: 1px solid rgba(76, 175, 80, 0.3);
}
.status-tag.status-rejected {
  background: rgba(244, 67, 54, 0.1);
  color: #f44336;
  border: 1px solid rgba(244, 67, 54, 0.3);
}
.status-tag.status-cancelled {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
.status-tag.status-default {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
.status-tag.status-pending-blue {
  background: rgba(33, 150, 243, 0.1);
  color: #2196F3;
  border: 1px solid rgba(33, 150, 243, 0.3);
}
.status-tag.status-processed-green {
  background: rgba(76, 175, 80, 0.1);
  color: #4CAF50;
  border: 1px solid rgba(76, 175, 80, 0.3);
}
.read-status {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
}
.read-status.read {
  background: rgba(76, 175, 80, 0.12);
  color: #4CAF50;
  border: 1px solid rgba(76, 175, 80, 0.3);
}
.read-status.unread {
  background: rgba(244, 67, 54, 0.12);
  color: #c62828;
  border: 1px solid rgba(244, 67, 54, 0.3);
}
.read-status.partial {
  background: rgba(64, 158, 255, 0.12);
  color: #409EFF;
  border: 1px solid rgba(64, 158, 255, 0.3);
}
.receiver-cell {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}
.receiver-tag {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 12px;
  color: #5B7FBF;
  background: rgba(30, 90, 168, 0.08);
  border: 1px solid rgba(30, 90, 168, 0.25);
}
.receiver-count {
  font-size: 12px;
  color: #909399;
}
.time-suffix {
  margin-left: 4px;
  font-size: 12px;
  color: #909399;
}
.group-expand {
  padding: 8px 16px 12px 48px;
  background: #fafbfc;
}
.group-expand-hint {
  font-size: 12px;
  color: #909399;
  margin-bottom: 6px;
}
.action-group {
  display: flex;
  gap: 0.5rem;
}
.action-btn-small {
  background: linear-gradient(45deg, #1E5AA8, #87CEEB) !important;
  border: none !important;
}
.terminate-btn {
  background: linear-gradient(45deg, #f44336, #ff5722) !important;
  border: none !important;
}
.distribute-btn {
  background: linear-gradient(45deg, #4CAF50, #8BC34A) !important;
  border: none !important;
}
.view-btn,
.cancel-btn {
  background: rgba(30, 90, 168, 0.1) !important;
  color: #1E5AA8 !important;
  border: 1px solid rgba(30, 90, 168, 0.3) !important;
}
.header-actions {
  display: flex;
  gap: 0.5rem;
}
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
}
.panel-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.1rem;
  font-weight: 600;
  color: #333;
}
.title-badge {
  font-size: 1.2rem;
}
.comment-text {
  color: #666;
  font-size: 0.9rem;
}
.process-comment-text {
  color: #4CAF50;
  font-size: 0.9rem;
  font-weight: 500;
}
.no-process {
  color: #999;
  font-size: 0.9rem;
}
.approval-info {
  background: rgba(30, 90, 168, 0.05);
  border-radius: 8px;
  padding: 1rem;
  margin-bottom: 1.5rem;
}
.info-row {
  display: flex;
  margin-bottom: 0.5rem;
}
.info-row:last-child {
  margin-bottom: 0;
}
.info-label {
  width: 80px;
  color: rgba(51, 51, 51, 0.6);
  font-size: 0.9rem;
}
.info-value {
  flex: 1;
  color: #333;
  font-weight: 500;
}
.radio-icon {
  margin-right: 0.25rem;
}
.detail-content {
  padding: 0.5rem;
}
/* 所有申请详情统一：左栏表格信息、右栏生命周期。
   注意 dialog 内容 teleport 到 body，外部 class 命中不到 scoped 样式，
   因此把布局类挂在插槽内的 .detail-content 上，Element Plus 内部元素用 :deep 穿透。 */
.detail-dialog-two-col :deep(.el-dialog__body) {
  max-height: calc(100vh - 120px);
  overflow-y: auto;
}
.detail-content.detail-two-col {
  padding: 8px 4px 4px;
}
.detail-two-col .detail-header {
  margin-bottom: 12px;
}
.detail-two-col .detail-columns {
  display: flex;
  align-items: flex-start;
  gap: 18px;
}
.detail-two-col .detail-col-main {
  flex: 1 1 64%;
  min-width: 0;
}
.detail-two-col .detail-col-side {
  flex: 1 1 36%;
  min-width: 320px;
  padding-left: 16px;
  border-left: 1px solid #ebeef5;
}
.detail-two-col .detail-col-main .detail-section {
  margin-bottom: 12px;
}
.detail-two-col .lifecycle-block {
  margin-top: 0;
}
.detail-two-col :deep(.el-descriptions__table) {
  table-layout: fixed;
}
.detail-two-col :deep(.el-descriptions__label) {
  width: 92px;
}
.detail-two-col :deep(.el-descriptions__content) {
  font-size: 14px;
  line-height: 1.6;
  white-space: normal;
  word-break: break-word;
  overflow-wrap: anywhere;
}
@media (max-width: 960px) {
  .detail-two-col .detail-columns { flex-direction: column; }
  .detail-two-col .detail-col-side { min-width: 0; width: 100%; padding-left: 0; border-left: 0; border-top: 1px solid #ebeef5; padding-top: 12px; }
}
.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
  padding-bottom: 1rem;
  border-bottom: 2px solid rgba(30, 90, 168, 0.1);
}
.detail-id {
  font-size: 1rem;
  color: #1E5AA8;
  font-weight: 600;
}
.detail-status {
  padding: 0.4rem 1rem;
  border-radius: 20px;
  font-size: 0.85rem;
  font-weight: 500;
}
.detail-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.detail-row {
  display: flex;
  padding: 0.75rem;
  background: rgba(30, 90, 168, 0.03);
  border-radius: 8px;
}
.detail-row.collab-row {
  align-items: flex-start;
}
.collab-table-wrap {
  width: 100%;
}
.detail-label {
  width: 100px;
  color: rgba(51, 51, 51, 0.6);
  font-size: 0.9rem;
}
.detail-value {
  flex: 1;
  color: #333;
  font-weight: 500;
}
.attachment-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.attachment-link {
  color: #1E5AA8;
  font-weight: 500;
  text-decoration: underline;
  word-break: break-all;
}
.attachment-link {
  cursor: pointer;
}
.attachment-link:hover {
  color: #3b82f6;
}
.detail-footer {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid rgba(30, 90, 168, 0.1);
}
.comment-box {
  background: rgba(255, 152, 0, 0.05);
  border: 1px solid rgba(255, 152, 0, 0.2);
  border-radius: 8px;
  padding: 1rem;
}
.comment-label {
  color: #FF9800;
  font-weight: 600;
  margin-right: 0.5rem;
}
.comment-content {
  color: #333;
}
.process-content {
  padding: 0.5rem;
}
.process-info {
  background: rgba(30, 90, 168, 0.05);
  border-radius: 8px;
  padding: 1rem;
  margin-bottom: 1.5rem;
}
.process-info .info-row {
  display: flex;
  margin-bottom: 0.5rem;
}
.process-info .info-row:last-child {
  margin-bottom: 0;
}
.process-info .info-label {
  width: 100px;
  color: rgba(51, 51, 51, 0.6);
  font-size: 0.9rem;
  flex-shrink: 0;
}
.process-info .info-value {
  flex: 1;
  color: #333;
  font-weight: 500;
}
.process-form {
  margin-top: 1rem;
}
.footer {
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(10px);
  border-top: 1px solid rgba(30, 90, 168, 0.2);
  padding: 1rem 2rem;
  text-align: center;
  color: rgba(51, 51, 51, 0.6);
  position: relative;
  z-index: 100;
  box-shadow: 0 -2px 10px rgba(0, 0, 0, 0.05);
}
.footer-content {
  display: flex;
  justify-content: center;
  align-items: center;
}
.main-content::-webkit-scrollbar {
  width: 8px;
}
.main-content::-webkit-scrollbar-track {
  background: rgba(240, 248, 255, 0.6);
  border-radius: 4px;
}
.main-content::-webkit-scrollbar-thumb {
  background: rgba(30, 90, 168, 0.4);
  border-radius: 4px;
}
.main-content::-webkit-scrollbar-thumb:hover {
  background: rgba(30, 90, 168, 0.6);
}
@media (max-width: 1200px) {
  .stats-bar {
    grid-template-columns: repeat(2, 1fr);
  }
}
.distributed-sub-tabs {
  display: flex;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  background: rgba(255,255,255,0.8);
  border-bottom: 1px solid rgba(30, 90, 168, 0.2);
  flex-wrap: wrap;
}
.sub-tab-item {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 14px;
  border-radius: 16px;
  cursor: pointer;
  font-size: 13px;
  transition: all 0.3s;
  background: rgba(30, 90, 168, 0.08);
  color: rgba(51,51,51,0.7);
}
.sub-tab-item:hover { background: rgba(30, 90, 168, 0.15); }
.sub-tab-item.active {
  background: rgba(30, 90, 168, 0.2);
  color: #1E5AA8;
  font-weight: 600;
}
.sub-tab-badge.sub-tab-badge-gray {
  background: rgba(128, 128, 128, 0.6);
  color: #fff;
  font-size: 10px;
  min-width: 16px;
  height: 16px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
}

.sub-tab-badge {
  background: #1E5AA8;
  color: #fff;
  font-size: 10px;
  min-width: 16px;
  height: 16px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
}
.distributed-detail-text {
  font-size: 12px;
  color: rgba(51,51,51,0.7);
  line-height: 1.4;
}
.notice-section { margin-top: 14px; }
.notice-section-title { font-size: 13px; font-weight: 600; color: #2E6FB8; margin-bottom: 6px; padding-left: 8px; border-left: 3px solid #2E6FB8; }
.notice-section-content { font-size: 13px; color: rgba(51,51,51,0.85); line-height: 1.6; padding: 8px 10px; background: rgba(30,90,168,0.05); border-radius: 4px; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 768px) {
  .page-header {
    flex-direction: column;
    gap: 1rem;
  }
  .search-box {
    width: 100%;
  }
  .stats-bar {
    grid-template-columns: repeat(2, 1fr);
  }
  .tabs-header {
    flex-direction: column;
    gap: 1rem;
  }
  .custom-tabs {
    width: 100%;
    overflow-x: auto;
  }
}

.print-row-btn {
  background: linear-gradient(45deg, #1E5AA8, #87CEEB) !important;
  border: none !important;
  color: #fff !important;
}
  
.status-tag.status-withdrawn,
.card-status.status-withdrawn {
  background: rgba(158, 158, 158, 0.1);
  color: #9E9E9E;
  border: 1px solid rgba(158, 158, 158, 0.3);
}
.status-tag.status-returned,
.card-status.status-returned {
  background: rgba(255, 112, 67, 0.1);
  color: #FF7043;
  border: 1px solid rgba(255, 112, 67, 0.3);
}
.status-tag.status-deleted,
.card-status.status-deleted {
  background: rgba(97, 97, 97, 0.1);
  color: #616161;
  border: 1px solid rgba(97, 97, 97, 0.3);
}
.return-reason-text {
  color: #FF7043;
  font-weight: 600;
}
.return-history-block {
  border-top: 1px dashed #eee;
  padding-top: 10px;
}
.return-history-head {
  align-items: center;
}
.return-history-count {
  color: #FF7043;
  font-weight: 600;
}
.return-history-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
}
.return-history-item {
  background: #FFF3E0;
  border: 1px solid #FFCCBC;
  border-radius: 6px;
  padding: 8px 10px;
}
.return-history-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}
.return-history-who {
  color: #E64A19;
  font-weight: 600;
}
.return-history-when {
  color: rgba(51, 51, 51, 0.5);
  font-size: 0.8rem;
}
.return-history-reason {
  color: #333;
  font-size: 0.9rem;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}

/* 审批生命周期时间线 */
.lifecycle-block {
  flex-direction: column;
  align-items: stretch;
}
.lifecycle-head {
  margin-bottom: 10px;
}
.lifecycle-count {
  color: rgba(51, 51, 51, 0.5);
  font-size: 0.82rem;
}
.lifecycle-timeline {
  position: relative;
  padding-left: 22px;
  max-height: 360px;
  overflow-y: auto;
}
.lifecycle-timeline::before {
  content: '';
  position: absolute;
  left: 6px;
  top: 4px;
  bottom: 4px;
  width: 2px;
  background: #e3e8f0;
}
.lifecycle-node {
  position: relative;
  padding: 0 0 14px 0;
}
.lifecycle-node:last-child {
  padding-bottom: 0;
}
.lc-dot {
  position: absolute;
  left: -22px;
  top: 3px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #9aa7bd;
  border: 2px solid #fff;
  box-shadow: 0 0 0 2px #e3e8f0;
}
.lc-submit .lc-dot { background: #42a5f5; }
.lc-approve .lc-dot { background: #4CAF50; }
.lc-reject .lc-dot { background: #ef5350; }
.lc-forward .lc-dot { background: #7e57c2; }
.lc-return .lc-dot { background: #ff9800; }
.lc-withdraw .lc-dot { background: #78909c; }
.lc-resubmit .lc-dot { background: #26a69a; }
.lc-distribute .lc-dot { background: #26c6da; }
.lc-notice .lc-dot { background: #7e57c2; }
.lc-body {
  background: #f7f9fc;
  border: 1px solid #e8edf5;
  border-radius: 8px;
  padding: 8px 10px;
}
/* 知会节点：浅紫蓝底自成一组，与下方下发明确区分 */
.lc-notice .lc-body {
  background: #f3f0fb;
  border-color: #e0d6f4;
}
/* 知会组最后一条与下发之间加虚线隔断，避免误认为下发属于知会 */
.lc-notice-divider .lc-body {
  border-bottom: 1px dashed #b39ddb;
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
  margin-bottom: 10px;
}
.lc-notice-divider {
  padding-bottom: 4px;
}
.lc-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.lc-actor {
  font-weight: 600;
  color: #1a2b4a;
}
.lc-role {
  font-size: 0.75rem;
  color: #fff;
  background: #90a4ae;
  border-radius: 4px;
  padding: 1px 6px;
}
.lc-action {
  font-weight: 600;
  font-size: 0.9rem;
}
.lc-submit .lc-action { color: #1976d2; }
.lc-approve .lc-action { color: #2e7d32; }
.lc-reject .lc-action { color: #c62828; }
.lc-forward .lc-action { color: #5e35b1; }
.lc-return .lc-action { color: #ef6c00; }
.lc-withdraw .lc-action { color: #455a64; }
.lc-resubmit .lc-action { color: #00897b; }
.lc-distribute .lc-action { color: #0097a7; }
.lc-notice .lc-action { color: #7e57c2; }
.lc-time {
  margin-left: auto;
  color: rgba(51, 51, 51, 0.5);
  font-size: 0.78rem;
}
.lc-desc {
  margin-top: 4px;
  color: #555;
  font-size: 0.86rem;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}
.lc-desc .process-status {
  font-weight: 600;
}
.lc-desc .process-status.done {
  color: #2e7d32;
}
.lc-desc .process-status.todo {
  color: #c62828;
}
.lc-note {
  margin-top: 5px;
  padding-top: 5px;
  border-top: 1px solid rgba(126, 87, 194, 0.15);
  color: #6a4fa0;
  font-size: 0.82rem;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}

/* 全站顶栏统一：图标+文字横排 */
.nav-icon { display:inline-flex; align-items:center; margin-right:5px; font-size:15px; line-height:1; }
.nav-label { margin-left:2px; }
</style>
