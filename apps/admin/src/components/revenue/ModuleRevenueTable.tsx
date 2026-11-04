import { ModuleRevenueDetail } from '@/lib/revenue/types';
import { REVENUE_MODULE_IDS, MODULE_NAMES_KO } from '@/lib/revenue/constants';
import { formatWon, formatPercent } from './formatters';

interface ModuleRevenueTableProps {
  moduleBreakdown: Record<string, ModuleRevenueDetail>;
  loading?: boolean;
}

export function ModuleRevenueTable({ moduleBreakdown, loading }: ModuleRevenueTableProps) {
  if (loading) {
    return (
      <div className="p-6 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 shadow-sm animate-pulse">
        <div className="h-6 w-36 bg-neutral-100 dark:bg-neutral-800 rounded mb-4" />
        <div className="h-48 bg-neutral-100 dark:bg-neutral-800 rounded" />
      </div>
    );
  }

  let totalRev = 0;
  let totalMrr = 0;
  let totalActive = 0;

  for (const m of REVENUE_MODULE_IDS) {
    const detail = moduleBreakdown[m];
    if (detail) {
      totalRev += detail.revenue || 0;
      totalMrr += detail.mrr || 0;
      totalActive += detail.active_count || 0;
    }
  }

  return (
    <div className="p-6 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 shadow-sm">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
          모듈별 매출 및 구독 현황
        </h2>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
          기능 모듈별 활성 구독 수 및 당월 기여도 배분
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              <th className="py-3 px-4">모듈명</th>
              <th className="py-3 px-4 text-center">활성 고객사</th>
              <th className="py-3 px-4 text-right">월 환산 MRR</th>
              <th className="py-3 px-4 text-right">당월 결제 매출</th>
              <th className="py-3 px-4 text-right">매출 비중</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
            {REVENUE_MODULE_IDS.map((moduleId) => {
              const detail = moduleBreakdown[moduleId] || { revenue: 0, mrr: 0, active_count: 0 };
              const share = totalRev > 0 ? (detail.revenue / totalRev) * 100 : 0;
              const nameKo = MODULE_NAMES_KO[moduleId] || moduleId;

              return (
                <tr key={moduleId} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                  <td className="py-3.5 px-4 font-medium text-neutral-900 dark:text-white flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-blue-500" />
                    {nameKo}
                  </td>
                  <td className="py-3.5 px-4 text-center text-neutral-700 dark:text-neutral-300">
                    {detail.active_count}개사
                  </td>
                  <td className="py-3.5 px-4 text-right text-neutral-900 dark:text-neutral-100 font-medium">
                    {formatWon(detail.mrr)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-neutral-900 dark:text-neutral-100 font-medium">
                    {formatWon(detail.revenue)}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <span className="text-xs text-neutral-500 dark:text-neutral-400 min-w-12 text-right">
                        {formatPercent(share)}
                      </span>
                      <div className="w-16 h-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${Math.min(share, 100)}%` }}
                          className="h-full bg-blue-600 rounded-full"
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-neutral-200 dark:border-neutral-700 font-bold bg-neutral-50/50 dark:bg-neutral-800/30">
              <td className="py-3.5 px-4 text-neutral-900 dark:text-white">합계</td>
              <td className="py-3.5 px-4 text-center text-neutral-900 dark:text-white">
                {totalActive}개 모듈
              </td>
              <td className="py-3.5 px-4 text-right text-neutral-900 dark:text-white">
                {formatWon(totalMrr)}
              </td>
              <td className="py-3.5 px-4 text-right text-neutral-900 dark:text-white">
                {formatWon(totalRev)}
              </td>
              <td className="py-3.5 px-4 text-right text-neutral-900 dark:text-white">
                100.0%
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
