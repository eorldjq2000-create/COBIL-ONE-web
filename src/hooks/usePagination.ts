import { useState, useMemo, useEffect } from 'react';

export function usePagination<T>(data: T[], itemsPerPage: number = 20) {
  const [currentPage, setCurrentPage] = useState(1);

  // 데이터의 변경이나 필터링으로 총 데이터 수가 변할 때를 위한 방어 로직 (Edge Case 방어)
  const totalCount = data.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage));
  
  // 현재 페이지가 전체 페이지 수를 초과하지 않도록 안전한 페이지 계산
  const safePage = Math.min(currentPage, totalPages);

  // currentPage가 유효하지 않은 범위에 있으면 조정 (데이터가 줄어든 경우 등)
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  const paginatedData = useMemo(() => {
    const startIndex = (safePage - 1) * itemsPerPage;
    return data.slice(startIndex, startIndex + itemsPerPage);
  }, [data, safePage, itemsPerPage]);

  const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  const nextPage = () => goToPage(safePage + 1);
  const prevPage = () => goToPage(safePage - 1);

  const resetPage = () => setCurrentPage(1);

  return {
    currentPage: safePage,
    totalPages,
    totalCount,
    paginatedData,
    setCurrentPage: goToPage,
    nextPage,
    prevPage,
    itemsPerPage,
    resetPage
  };
}
