# 200줄 초과 파일 리팩터링 배치 마무리 (이어서 진행)

이전 배치가 타임아웃으로 중단됐다. 현재 상태(전부 미커밋):
- `ItemTable.tsx`: 158줄로 완료됨. **단, 새로 만든 모듈에 실제 타입 에러가 있어 지금 상태로는 커밋 불가.**
- `TransactionsContent.tsx`: 220줄, 200줄까지 20줄만 더 줄이면 됨.
- `DashboardCalendar.tsx`: 435줄, 아직 전혀 손 못 댐.

## 1. 버그 수정 (최우선) — `src/components/inventory/item-table/useItemTableInteractions.ts`

`npx tsc --noEmit` 실행 시 다음 실제 타입 에러가 발생한다:
```
src/components/ItemTable.tsx(41,5): error TS2322: Type 'Dispatch<SetStateAction<"price" | "sku_code" | "quantity" | "safety_stock" | "target_client" | "expiration_date" | "max_stock">>' is not assignable to type '(field: keyof Item) => void'.
```

원인: `useItemTableInteractions.ts`의 `setEditField` 파라미터를 `(field: keyof Item | null) => void`로 선언했는데, 실제로 이 값을 넘겨받는 `src/hooks/useItemTable.ts:35`의 `editField` state는 그보다 좁은 리터럴 유니언 타입이다:
```ts
const [editField, setEditField] = useState<"quantity" | "safety_stock" | "max_stock" | "expiration_date" | "price" | "target_client" | "sku_code" | null>(null);
```
(이 좁은 타입은 의도적임 — 인라인 편집이 가능한 필드만 포함. `Item` 인터페이스 전체가 아님.)

**수정 방법**:
1. `src/hooks/useItemTable.ts`에 이 리터럴 유니언 타입을 `export type EditableItemField = "quantity" | "safety_stock" | "max_stock" | "expiration_date" | "price" | "target_client" | "sku_code";`로 이름 붙여 export 하고, 기존 `useState<...>` 선언에서도 이 타입을 재사용하도록 바꾼다(중복 타입 리터럴 제거).
2. `src/components/inventory/item-table/useItemTableInteractions.ts`에서 `import type { Item } from "@/hooks/useItemTable"` 옆에 `EditableItemField`도 함께 import 하고, `editField`/`setEditField`/`handleDoubleClick`의 `field` 파라미터 타입을 `keyof Item | null` 대신 `EditableItemField | null`로 바꾼다.
3. `ItemTable.tsx`에서 이 훅을 호출하는 부분은 타입만 맞으면 별도 수정 불필요.
4. 수정 후 `rm -rf .next tsconfig.tsbuildinfo && npx tsc --noEmit`으로 에러 0건 확인.

## 2. `TransactionsContent.tsx` 200줄 이하로 마무리 (현재 220줄)

PC 테이블 뷰와 모바일 카드 뷰에 로딩/빈 상태 JSX가 각각 인라인으로 중복돼 있다(약 20~25줄). 이걸 공용 컴포넌트로 뽑아내면 200줄 이하로 내려간다.

- `src/components/warehouse/transactions/TransactionsEmptyState.tsx` 신규 생성: `loading`, `filteredData.length === 0`, `selectedMonth` 등을 props로 받아 로딩/빈 상태 UI를 렌더링. PC 테이블(`<tr><td colSpan={8}>...`)과 모바일 카드(`<div>...`) 두 군데 모두 이 컴포넌트로 교체하되, PC는 `<tr>` 안에 감싸는 형태를 유지해야 하므로 필요하면 `variant="table" | "cards"` prop으로 분기하거나, 순수 메시지 부분만 공용화하고 바깥 래퍼(`<tr><td>` vs `<div>`)는 `TransactionsContent.tsx`에 남겨도 된다 — 가장 자연스러운 쪽으로 판단해서 처리.
- 필요하면 PC 테이블의 `<thead>` 헤더 행도 `transactions/TransactionsTableHeader.tsx`로 추출.
- 목표: `TransactionsContent.tsx` 자체가 200줄 이하가 되어야 한다.

## 3. `DashboardCalendar.tsx` 마무리 (현재 435줄)

이미 존재: `src/components/dashboard/calendar/buildCalendarWeeks.ts`, `types.ts` (이미 연결됨, 건드리지 말 것)

남은 작업:
1. 일정 등록·수정 모달을 `src/components/dashboard/calendar/CalendarEventFormModal.tsx`로 추출.
   - 주의: `src/components/collaboration/company-calendar/CalendarEventModal.tsx`는 완전히 다른 화면(CompanyCalendar)용 별개 파일이니 절대 혼동하거나 건드리지 말 것. 이번엔 DashboardCalendar 전용 신규 파일을 만드는 것.
2. 플랜 업그레이드 모달을 `src/components/dashboard/calendar/PlanUpgradeModal.tsx`로 추출.
3. `DashboardCalendar.tsx`는 조립·상태관리만 남기고 200줄 이하로 축소.

## 공통 원칙
- Firestore 필드명, API 페이로드, 기존 컴포넌트 props 계약은 기계적으로 바꾸지 않는다.
- 각 신규 모듈 파일도 200줄 이하 유지.
- 새 파일을 만들기 전에 기존에 이미 만들어진 `item-table/`, `transactions/`, `calendar/` 하위 파일들을 먼저 확인해서 중복 생성하지 않는다.

## 검증 (반드시 순서대로, 이번엔 끝까지 완료할 것)
1. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건이어야 함 (섹션 1 버그 수정 포함)
2. `npx vitest run` — 전체 통과 유지
3. `npm run lint` (`eslint . --ext .ts,.tsx,.js,.jsx --max-warnings=0`) — 0 warnings
4. `npm run build` — 정상 완료
5. `wc -l` 로 `ItemTable.tsx`, `TransactionsContent.tsx`, `DashboardCalendar.tsx` 세 파일 모두 200줄 이하인지 직접 확인
6. 커밋 메시지에 파일별 전/후 줄 수와 분리한 책임을 명시
7. **커밋 후 `git push origin main`까지 agy가 직접 실행할 것** (Claude는 push를 직접 실행하지 않음)

## 참고: 다음 배치 우선순위 (이번 범위 아님)
| 파일 | 줄 수 |
|---|---:|
| `src/app/[lang]/board/notice/page.tsx` | 431 |
| `src/hooks/useApprovalDashboard.ts` | 430 |
| `src/hooks/useStaffManagement.ts` | 430 |
| `src/lib/excelUtils.ts` | 428 |
| `src/components/approval/ApprovalFormModal.tsx` | 423 |
| `src/app/api/hr/departments/route.ts` | 419 |
| `src/app/[lang]/hr/mbo/page.tsx` | 418 |
