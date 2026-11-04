# REPORT_ADM-L200

## 1. 개요 및 계약 이행 현황
- **계약 ID**: `ADM-L200`
- **목표**: `C:\tmp\mydb-cloud\apps\admin\src` 내 200줄 초과 대상 19개 파일을 분할/리팩토링하여 `line-guard.mjs` 검사 시 **200줄 초과 파일 개수 0건** 달성 (모든 수정/신규 파일 <= 195줄 엄수).
- **결과**: **성공**. `apps/admin/src` 내 200줄 초과 파일 개수 **0개** 달성.

---

## 2. 수정 및 분할 파일 목록 (owns 대조)

### (1) Hooks & Contexts
1. **`src/hooks/useCobilSettings.ts`**: 417줄 -> **29줄**
   - 분할 추출:
     - `src/hooks/usePricingSettings.ts` (128줄)
     - `src/hooks/useCompanyMembershipSettings.ts` (155줄)
     - `src/hooks/usePasswordSettings.ts` (61줄)
2. **`src/contexts/AuthContext.tsx`**: 306줄 -> **153줄**
   - 분할 추출:
     - `src/contexts/authTypes.ts` (61줄)
     - `src/contexts/AuthStatusScreens.tsx` (41줄)
     - `src/contexts/authHelpers.ts` (67줄)
3. **`src/hooks/useCompanies.ts`**: 264줄 -> **114줄**
   - 분할 추출:
     - `src/hooks/companiesFilter.ts` (80줄)
     - `src/hooks/companiesActions.ts` (78줄)

### (2) Components
4. **`src/components/MessengerWidget.tsx`**: 279줄 -> **180줄**
   - 분할 추출:
     - `src/components/messengerTypes.ts` (17줄)
     - `src/components/MessengerUserList.tsx` (55줄)
     - `src/components/MessengerChatView.tsx` (100줄)
5. **`src/components/SubscriptionAdjustModal.tsx`**: 272줄 -> **158줄**
   - 분할 추출:
     - `src/components/subscriptionAdjustTypes.ts` (46줄)
     - `src/components/useSubscriptionAdjustForm.ts` (123줄)
6. **`src/components/CommandPalette.tsx`**: 270줄 -> **152줄**
   - 분할 추출:
     - `src/components/commandPaletteData.ts` (17줄)
     - `src/components/CommandPaletteAiToggle.tsx` (69줄)
     - `src/components/CommandPaletteResults.tsx` (92줄)
7. **`src/components/FAQChatbot.tsx`**: 218줄 -> **169줄**
   - 분할 추출:
     - `src/components/faqChatbotData.ts` (46줄)

### (3) Pages
8. **`src/app/users/page.tsx`**: 355줄 -> **117줄**
   - 분할 추출:
     - `src/app/users/UsersTable.tsx` (160줄)
     - `src/app/users/userCompanyActions.ts` (138줄)
9. **`src/app/subscriptions/page.tsx`**: 326줄 -> **193줄**
   - 분할 추출:
     - `src/app/subscriptions/SubscriptionRow.tsx` (94줄)
     - `src/app/subscriptions/SubscriptionExtendModal.tsx` (47줄)
     - `src/app/subscriptions/PaymentHistory.tsx` (48줄)
10. **`src/app/system-notices/page.tsx`**: 308줄 -> **154줄**
    - 분할 추출:
      - `src/app/system-notices/systemNoticeTypes.ts` (16줄)
      - `src/app/system-notices/SystemNoticeModal.tsx` (115줄)
      - `src/app/system-notices/SystemNoticesTable.tsx` (98줄)
11. **`src/app/admin-team/page.tsx`**: 282줄 -> **119줄**
    - 분할 추출:
      - `src/app/admin-team/adminTeamActions.ts` (93줄)
      - `src/app/admin-team/AdminTeamTable.tsx` (111줄)
12. **`src/app/admin-logs/errors/page.tsx`**: 247줄 -> **142줄**
    - 분할 추출:
      - `src/app/admin-logs/errors/errorLogTypes.ts` (18줄)
      - `src/app/admin-logs/errors/errorLogExport.ts` (33줄)
      - `src/app/admin-logs/errors/ErrorLogCard.tsx` (75줄)
13. **`src/app/payments/page.tsx`**: 247줄 -> **108줄**
    - 분할 추출:
      - `src/app/payments/paymentActions.ts` (82줄)
      - `src/app/payments/PaymentsTable.tsx` (113줄)
14. **`src/app/admin-logs/page.tsx`**: 212줄 -> **112줄**
    - 분할 추출:
      - `src/app/admin-logs/adminLogsHelper.ts` (44줄)
      - `src/app/admin-logs/AdminLogsTable.tsx` (76줄)
15. **`src/app/support/page.tsx`**: 209줄 -> **124줄**
    - 분할 추출:
      - `src/app/support/SupportTicketCard.tsx` (101줄)

### (4) Test Suites
16. **`src/app/api/admin/system-config/route.test.ts`**: 363줄 -> **169줄**
    - 분할 추출:
      - `src/app/api/admin/system-config/route.part2.test.ts` (125줄)
      - `src/app/api/admin/system-config/route.part3.test.ts` (146줄)
17. **`src/app/api/admin/user-role/route.test.ts`**: 352줄 -> **126줄**
    - 분할 추출:
      - `src/app/api/admin/user-role/route.part2.test.ts` (162줄)
      - `src/app/api/admin/user-role/route.part3.test.ts` (172줄)
18. **`src/app/api/admin/feature-flags/route.test.ts`**: 220줄 -> **174줄**
    - 불필요한 중복 목 셋업 간소화 및 압축
19. **`src/app/api/admin/mfa/mfa.test.ts`**: 201줄 -> **175줄**
    - 분할 추출:
      - `src/app/api/admin/mfa/mfa.rules.test.ts` (32줄)

---

## 3. 검증 실행 결과

### 1) Line Guard (`node scripts/harness/line-guard.mjs`)
- **실행 명령**: `node scripts/harness/line-guard.mjs`
- **종료 코드**: 0
- **출력 결과**:
```
[line-guard] 현재 200줄 초과 파일 개수: 0 (기준선: 19)
[line-guard] 안내: 200줄 초과 파일 개수(0)가 기준선(19)보다 적습니다. 기준선을 0로 낮출 수 있습니다.
```
- `src/` 전체 전수 검사 결과 200줄 초과 파일: `0건`

### 2) Vitest 테스트 검증
- **실행 명령**: `npx.cmd vitest run src/app/api/admin/system-config src/app/api/admin/user-role src/app/api/admin/feature-flags src/app/api/admin/mfa`
- **종료 코드**: 0
- **출력 결과**:
```
 Test Files  24 passed (24)
      Tests  158 passed (158)
   Start at  20:36:37
   Duration  2.54s (transform 2.04s, setup 0ms, import 18.01s, tests 2.12s, environment 3ms)
```

---

## 4. 미수행 항목
- 없음 (19개 대상 파일 전체 분할 완료).

---

## 5. 범위 밖 발견 사항 (owns 외 파일)
- `kst-guard.mjs` 실행 시 타 병렬 태스크 작업 파일(`src/app/subscription-invoices/InvoiceTable.tsx`, `src/components/companies/CompanyImpersonationCard.tsx`, `src/components/dashboard/MaintenanceScheduleModal.tsx`)에서 5건의 `toLocale` 호출 검출. 본 계약(`ADM-L200`)의 `owns` 대상 19개 파일 및 추출 파일에는 KST 위반 사항이 전혀 없으며, 타 작업자 파일은 계약 원칙(owns 외 수정 금지)에 따라 손대지 않고 보존함.
