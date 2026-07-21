import React from 'react';
import { Search, Plus, Trash2 } from 'lucide-react';
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"

interface CollectionsTabProps {
  collections: any[];
  clientReceivables: any[];
  canWrite: boolean;
  setShowCollectionForm: (show: boolean) => void;
  handleDeleteCollection: (id: string) => void;
}

export default function CollectionsTab({
  collections,
  clientReceivables,
  canWrite,
  setShowCollectionForm,
  handleDeleteCollection,
}: CollectionsTabProps) {
  const [receiveSearch, setReceiveSearch] = React.useState('');

  const filteredReceivables = clientReceivables.filter(c =>
    c.name.toLowerCase().includes(receiveSearch.toLowerCase())
  );

  const { paginatedData: paginatedReceivables, currentPage: currentRecPage, totalPages: totalRecPages, totalCount: totalRecCount, itemsPerPage: recItemsPerPage, setCurrentPage: setRecPage, resetPage: resetRecPage } = usePagination(filteredReceivables, 20);
  const { paginatedData: paginatedCollections, currentPage: currentColPage, totalPages: totalColPages, totalCount: totalColCount, itemsPerPage: colItemsPerPage, setCurrentPage: setColPage } = usePagination(collections, 20);

  React.useEffect(() => {
    resetRecPage();
  }, [receiveSearch, resetRecPage]);

  return (
    <div className="space-y-6">
      {/* Receivable Summary Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(() => {
          const totalSales = clientReceivables.reduce((sum, c) => sum + (c.totalSales || 0), 0);
          const totalCollected = clientReceivables.reduce((sum, c) => sum + (c.totalCollected || 0), 0);
          const totalReceivables = totalSales - totalCollected;

          return (
            <>
              <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-xl shadow-sm">
                <div className="text-xs font-bold text-gray-400">총 누적 매출액</div>
                <div className="text-2xl font-extrabold text-blue-600 mt-1">{totalSales.toLocaleString()}원</div>
              </div>
              <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-xl shadow-sm">
                <div className="text-xs font-bold text-gray-400">총 누적 수금액</div>
                <div className="text-2xl font-extrabold text-green-600 mt-1">{totalCollected.toLocaleString()}원</div>
              </div>
              <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-xl shadow-sm">
                <div className="text-xs font-bold text-gray-400">총 잔여 미수금</div>
                <div className="text-2xl font-extrabold text-red-500 mt-1">{totalReceivables.toLocaleString()}원</div>
              </div>
            </>
          );
        })()}
      </div>

      {/* Main Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Client Receivables Analyzer */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-xl shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
            <h3 className="font-extrabold text-gray-800 dark:text-gray-100">📊 거래처별 미수금 분석</h3>
            <div className="relative max-w-xs">
              <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="거래처 검색..."
                value={receiveSearch}
                onChange={e => setReceiveSearch(e.target.value)}
                className="pl-8 pr-3 py-1 border border-gray-300 dark:border-neutral-700 bg-transparent rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-medium">
              <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 font-bold uppercase border-b dark:border-neutral-800">
                <tr>
                  <th className="px-3 py-2.5">거래처명</th>
                  <th className="px-3 py-2.5 text-right">누적매출</th>
                  <th className="px-3 py-2.5 text-right">누적수금</th>
                  <th className="px-3 py-2.5 text-right text-red-500 font-bold">잔여미수금</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
                {filteredReceivables.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-gray-400">데이터가 없습니다.</td>
                  </tr>
                ) : (
                  paginatedReceivables.map(c => (
                    <tr key={c.name} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                      <td className="px-3 py-2.5 font-bold">{c.name}</td>
                      <td className="px-3 py-2.5 text-right">{c.totalSales.toLocaleString()}원</td>
                      <td className="px-3 py-2.5 text-right text-green-600">{c.totalCollected.toLocaleString()}원</td>
                      <td className={`px-3 py-2.5 text-right font-extrabold ${c.receivable > 0 ? 'text-red-500' : 'text-gray-400'}`}>
                        {c.receivable.toLocaleString()}원
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <Pagination
              currentPage={currentRecPage}
              totalPages={totalRecPages}
              totalCount={totalRecCount}
              itemsPerPage={recItemsPerPage}
              onPageChange={setRecPage}
            />
          </div>
        </div>

        {/* Right: Collection History */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-xl shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
            <h3 className="font-extrabold text-gray-800 dark:text-gray-100">📥 수금 등록 내역</h3>
            {canWrite && (
              <button
                onClick={() => setShowCollectionForm(true)}
                className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-bold shadow-sm flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> 수금 등록
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-medium">
              <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 font-bold uppercase border-b dark:border-neutral-800">
                <tr>
                  <th className="px-3 py-2.5">날짜</th>
                  <th className="px-3 py-2.5">거래처</th>
                  <th className="px-3 py-2.5">수금수단</th>
                  <th className="px-3 py-2.5 text-right text-green-600 font-bold">수금액</th>
                  <th className="px-3 py-2.5">메모</th>
                  {canWrite && <th className="px-3 py-2.5 text-center w-10">삭제</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
                {collections.length === 0 ? (
                  <tr>
                    <td colSpan={canWrite ? 6 : 5} className="py-6 text-center text-gray-400">등록된 수금 기록이 없습니다.</td>
                  </tr>
                ) : (
                  paginatedCollections.map(c => (
                    <tr key={c.id} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                      <td className="px-3 py-2.5 font-mono text-gray-500">{c.date}</td>
                      <td className="px-3 py-2.5 font-bold">{c.client}</td>
                      <td className="px-3 py-2.5">{c.method}</td>
                      <td className="px-3 py-2.5 text-right text-green-600 font-bold">{c.amount?.toLocaleString()}원</td>
                      <td className="px-3 py-2.5 truncate max-w-[120px]" title={c.memo}>{c.memo || '-'}</td>
                      {canWrite && (
                        <td className="px-3 py-2.5 text-center">
                          <button
                            onClick={() => handleDeleteCollection(c.id)}
                            className="p-1 hover:text-red-500 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <Pagination
              currentPage={currentColPage}
              totalPages={totalColPages}
              totalCount={totalColCount}
              itemsPerPage={colItemsPerPage}
              onPageChange={setColPage}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
