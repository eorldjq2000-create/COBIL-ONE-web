import { TrendingUp, CreditCard, ArrowUpRight, ArrowDownRight, UserMinus, Sparkles, AlertCircle } from 'lucide-react';
import { RevenueKpiSummary } from '@/lib/revenue/types';
import { formatWon, formatPercent } from './formatters';

interface RevenueKpiGridProps {
  kpi: RevenueKpiSummary | null;
  loading?: boolean;
}

export function RevenueKpiGrid({ kpi, loading }: RevenueKpiGridProps) {
  if (loading || !kpi) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="h-32 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse border border-neutral-200 dark:border-neutral-700" />
        ))}
      </div>
    );
  }

  const isNetNewPositive = kpi.net_new_mrr >= 0;

  const cards = [
    {
      title: '월 반복 매출 (MRR)',
      value: formatWon(kpi.mrr),
      subtext: `활성 고객사 ${kpi.active_companies_count}개사 기준`,
      icon: TrendingUp,
      color: 'text-blue-600 dark:text-blue-400',
      bg: 'bg-blue-50 dark:bg-blue-950/30',
    },
    {
      title: '연간 환산 매출 (ARR)',
      value: formatWon(kpi.arr),
      subtext: 'MRR × 12개월 연간 환산',
      icon: CreditCard,
      color: 'text-indigo-600 dark:text-indigo-400',
      bg: 'bg-indigo-50 dark:bg-indigo-950/30',
    },
    {
      title: '당월 순증감 MRR',
      value: `${isNetNewPositive ? '+' : ''}${formatWon(kpi.net_new_mrr)}`,
      subtext: isNetNewPositive ? '신규·확장 우세' : '축소·이탈 초과',
      icon: isNetNewPositive ? ArrowUpRight : ArrowDownRight,
      color: isNetNewPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      bg: isNetNewPositive ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'bg-rose-50 dark:bg-rose-950/30',
    },
    {
      title: '고객 이탈률 (Churn Rate)',
      value: formatPercent(kpi.churn_rate),
      subtext: '전월 말 대비 해지·만료율',
      icon: UserMinus,
      color: 'text-amber-600 dark:text-amber-400',
      bg: 'bg-amber-50 dark:bg-amber-950/30',
    },
    {
      title: '체험→유료 전환율',
      value: formatPercent(kpi.trial_conversion_rate),
      subtext: '체험 종료 후 30일 내 결제율',
      icon: Sparkles,
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-50 dark:bg-purple-950/30',
    },
    {
      title: '당월 환불액',
      value: formatWon(kpi.refund_amount),
      subtext: `당월 확정 환불 ${kpi.refund_amount > 0 ? '차감 완료' : '없음'}`,
      icon: AlertCircle,
      color: 'text-neutral-600 dark:text-neutral-400',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={idx}
            className="p-5 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 shadow-sm transition-all hover:shadow-md"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
                {card.title}
              </span>
              <div className={`p-2 rounded-xl ${card.bg}`}>
                <Icon className={`w-5 h-5 ${card.color}`} />
              </div>
            </div>
            <div className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white mb-1">
              {card.value}
            </div>
            <div className="text-xs text-neutral-500 dark:text-neutral-400">
              {card.subtext}
            </div>
          </div>
        );
      })}
    </div>
  );
}
