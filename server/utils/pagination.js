/**
 * 统一分页参数解析与收敛（前后端口径一致）
 * 统一 clamp：page >= 1，pageSize 在 [1, maxSize]（默认 maxSize=100），非法值回退默认，杜绝 NaN 500。
 */
export function parsePagination(query = {}, { defaultPage = 1, defaultSize = 20, maxSize = 100 } = {}) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawSize = Number.parseInt(query.pageSize ?? query.size ?? query.limit, 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : defaultPage;
  const pageSize = Number.isFinite(rawSize) && rawSize > 0
    ? Math.min(rawSize, maxSize)
    : defaultSize;
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    limit: pageSize,
  };
}
