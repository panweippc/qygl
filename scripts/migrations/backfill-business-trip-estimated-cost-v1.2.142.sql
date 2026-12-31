-- 迁移 v1.2.142：回填出差申请历史数据的预估费用 estimated_cost
-- 背景：出差申请提交时 estimatedCost 恒为 0，费用实际存于 cost_breakdown 四项明细；
--       列表/详情/审批中心只读 estimated_cost，导致显示 0.00（如 TRP648726 明细合计 1000）。
-- 处理：对 estimated_cost 为空或 0、且 cost_breakdown 为合法 JSON 且四项合计>0 的记录，回填四项之和。
-- 幂等：回填后 estimated_cost>0，再次执行时 WHERE 条件不再命中，天然幂等。

UPDATE business_trip_applications
SET estimated_cost = ROUND(
    COALESCE(CAST(JSON_EXTRACT(cost_breakdown, '$.transport') AS DECIMAL(12,2)), 0)
  + COALESCE(CAST(JSON_EXTRACT(cost_breakdown, '$.accommodation') AS DECIMAL(12,2)), 0)
  + COALESCE(CAST(JSON_EXTRACT(cost_breakdown, '$.meals') AS DECIMAL(12,2)), 0)
  + COALESCE(CAST(JSON_EXTRACT(cost_breakdown, '$.other') AS DECIMAL(12,2)), 0)
, 2)
WHERE (estimated_cost IS NULL OR CAST(estimated_cost AS DECIMAL(12,2)) = 0)
  AND cost_breakdown IS NOT NULL
  AND JSON_VALID(cost_breakdown)
  AND (
      COALESCE(CAST(JSON_EXTRACT(cost_breakdown, '$.transport') AS DECIMAL(12,2)), 0)
    + COALESCE(CAST(JSON_EXTRACT(cost_breakdown, '$.accommodation') AS DECIMAL(12,2)), 0)
    + COALESCE(CAST(JSON_EXTRACT(cost_breakdown, '$.meals') AS DECIMAL(12,2)), 0)
    + COALESCE(CAST(JSON_EXTRACT(cost_breakdown, '$.other') AS DECIMAL(12,2)), 0)
  ) > 0;
