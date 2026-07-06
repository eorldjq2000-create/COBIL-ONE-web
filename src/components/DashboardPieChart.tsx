export default function DashboardPieChart({ data, total }: { data: any, total: number }) {
  return (
    <div className="p-10 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-center flex flex-col items-center justify-center">
      <div className="w-16 h-16 bg-neutral-200 dark:bg-neutral-800 rounded-full mb-4 animate-pulse"></div>
      <p className="text-neutral-500 font-medium">차트 시각화 기능은 프로 요금제 이상에서 제공됩니다.</p>
      <p className="text-sm text-neutral-400 mt-1">총 자재: {total}개</p>
    </div>
  );
}
