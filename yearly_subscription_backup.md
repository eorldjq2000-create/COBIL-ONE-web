# 연간 구독 (Yearly Subscription) 레거시 코드 백업

향후 연간 구독 옵션을 다시 부활시켜야 할 경우를 대비해, 기존에 존재했던 연간 결제 관련 주요 로직과 UI 코드를 백업해둔 문서입니다.

## 1. UI 토글 버튼 (MY-DB & COBIL-admin `billing/page.tsx`)
결제 페이지 상단에 있던 월간/연간 선택 토글 버튼입니다.
```tsx
const [isAnnual, setIsAnnual] = useState(true) // Toggle for Annual/Monthly

// ...

{/* Monthly / Annual Toggle */}
<div className="flex justify-center items-center mt-6">
  <div className="bg-gray-100 dark:bg-neutral-800 p-1.5 rounded-full inline-flex relative shadow-inner">
    <button
      onClick={() => setIsAnnual(false)}
      className={`relative z-10 px-6 py-2.5 rounded-full text-sm font-bold transition-all duration-300 ${!isAnnual ? 'text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
    >
      월간 결제
    </button>
    <button
      onClick={() => setIsAnnual(true)}
      className={`relative z-10 px-6 py-2.5 rounded-full text-sm font-bold transition-all duration-300 flex items-center gap-2 ${isAnnual ? 'text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
    >
      연간 결제
      <span className="bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-full font-black absolute -top-3 -right-3 shadow-sm">20% 할인</span>
    </button>
    <div 
      className="absolute top-1.5 bottom-1.5 w-[110px] bg-white dark:bg-neutral-700 rounded-full transition-transform duration-300 shadow-sm border border-gray-200 dark:border-neutral-600"
      style={{ transform: isAnnual ? 'translateX(105px)' : 'translateX(0)', width: isAnnual ? '118px' : '98px' }}
    />
  </div>
</div>
```

## 2. 결제 금액 계산 로직 (연간 20% 할인)
```typescript
const getAmount = (plan: string, annual: boolean) => {
  const monthlyBasic = 25000;
  const monthlyPro = 40000;
  const monthlyPremium = 80000;

  let baseMonthly = 0;
  if (plan === "BASIC") baseMonthly = monthlyBasic;
  if (plan === "PRO") baseMonthly = monthlyPro;
  if (plan === "PREMIUM") baseMonthly = monthlyPremium;

  if (baseMonthly === 0) return 0;

  if (annual) {
    // 20% discount for annual
    return baseMonthly * 12 * 0.8;
  } else {
    return baseMonthly;
  }
}
```

## 3. 요금제 카드 UI 내 가격 표시
```tsx
{plan.id !== "FREE" && isAnnual ? (
  <div className="flex flex-col items-start mb-1 animate-in fade-in w-full">
    <span className="text-sm text-gray-400 line-through">연 {(getAmount(plan.id, false) * 12).toLocaleString()}원</span>
    <div className={`text-3xl font-extrabold ${plan.textColor} dark:text-white mt-1 mb-2`}>
      {getAmount(plan.id, true).toLocaleString()}원
      <span className="text-sm text-gray-500 font-normal ml-1">/ 1년</span>
    </div>
    <span className="text-sm font-bold text-red-500 bg-red-50 px-2 py-0.5 rounded-md">20% 특별 할인 적용</span>
  </div>
) : plan.id !== "FREE" && !isAnnual ? (
  <div className="flex flex-col items-start mb-1 animate-in fade-in w-full">
    <div className="h-[20px]"></div>
    <div className={`text-3xl font-extrabold ${plan.textColor} dark:text-white mt-1 mb-2`}>
      {getAmount(plan.id, false).toLocaleString()}원
      <span className="text-sm text-gray-500 font-normal ml-1">/ 월</span>
    </div>
    <span className="text-sm text-gray-400">매월 정기 결제</span>
  </div>
) : (
  <div className="flex flex-col items-start mb-1 w-full">
    <div className="h-[20px]"></div>
    <div className={`text-3xl font-extrabold ${plan.textColor} dark:text-white mt-1 mb-2`}>
      무료
    </div>
    <span className="text-sm text-gray-400">평생 0원</span>
  </div>
)}
```

## 4. 백엔드 (Webhook / API) 결제일(EndDate) 계산 로직
`MY-DB/src/app/api/portone/webhook/route.ts` 및 API 파일 등
```typescript
const now = new Date();
const endDate = new Date();
if (billingCycle === 'YEARLY') {
  endDate.setFullYear(endDate.getFullYear() + 1);
} else {
  endDate.setMonth(endDate.getMonth() + 1);
}
```

## 5. 관리자 앱 구독 변경 모달 (`COBIL-admin/src/components/SubscriptionAdjustModal.tsx`)
```tsx
<label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">결제 주기 (Billing Cycle)</label>
<div className="flex gap-4">
  <label className="flex items-center gap-2 cursor-pointer">
    <input type="radio" name="billingCycle" value="MONTHLY" checked={billingCycle === 'MONTHLY'} onChange={() => setBillingCycle('MONTHLY')} className="text-indigo-600 focus:ring-indigo-500" />
    <span className="text-sm text-gray-700 dark:text-gray-300">월간 (MONTHLY)</span>
  </label>
  <label className="flex items-center gap-2 cursor-pointer">
    <input type="radio" name="billingCycle" value="YEARLY" checked={billingCycle === 'YEARLY'} onChange={() => setBillingCycle('YEARLY')} className="text-indigo-600 focus:ring-indigo-500" />
    <span className="text-sm text-gray-700 dark:text-gray-300">연간 (YEARLY)</span>
  </label>
</div>
```
