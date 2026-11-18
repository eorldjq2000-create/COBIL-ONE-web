# PGR97D-AUTH-ETC 완료 보고서

## 1. 개요
- **작업명**: PGR97D-AUTH-ETC: BI·EHS·AS·고객지원·공지·대시보드·문서 머리글 11개 파일이 v2 를 전역 fetch 로 부르며 Authorization 헤더를 안 붙여 v2 서버가 401 을 주는 문제 해결
- **작업 내용**: 표에 적힌 28줄의 `fetch(` 호출을 공통 함수 `v2AuthFetch(`로 교체하고 세션 토큰이 전달되도록 수정
- **위험도**: Medium
- **기준 커밋**: b5fe1d5e

---

## 2. §0 실패하는 시험 사전 검증 (service_tickets.ui.test.tsx)
수정 전 `src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx`에 'v2 AS 목록 호출에만 Supabase Bearer 를 붙인다' 테스트를 추가하고 실행한 결과, Bearer 헤더가 전달되지 않아 실패함을 확인했습니다:

```
FAIL src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx > Service Tickets UI (W4 Q-U8 v2) > v2 AS 목록 호출에만 Supabase Bearer 를 붙인다
AssertionError: expected null to be 'Bearer tok-svc' // Object.is equality

- Expected:
"Bearer tok-svc"

+ Received:
null

 ❯ src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx:89:70
     87|     const v2Calls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/v2/r/service-tickets'));
     88|     expect(v2Calls.length).toBeGreaterThan(0);
     89|     expect(new Headers(v2Calls[0][1]?.headers).get('Authorization')).toBe('Bearer tok-svc');
       |                                                                      ^
```

---

## 3. §1 파일별 교체 내역 및 v2AuthFetch 개수

각 파일 import 끝에 `import { v2AuthFetch } from '@/lib/v2/authFetch';`를 추가하고 표의 각 줄 `fetch(`를 `v2AuthFetch(`로 교체했습니다.

| 파일 | 줄 번호 | v2AuthFetch 호출 수 | 비고 |
|---|---|---|---|
| `src/app/[lang]/analytics/bi/components/BiContent.tsx` | :29, :30, :72 | 3 | BI 분석 및 발주 추천 |
| `src/app/[lang]/ehs/page.tsx` | :53, :54, :55, :56, :124, :130, :136, :141, :146 | 9 | EHS 위험성/점검/사고/검토 조회 및 등록/서명 |
| `src/app/[lang]/service/page.tsx` | :52, :78, :98, :106 | 4 | AS 티켓 목록, 접수, 폴백, 배정 v2 (레거시 :66,:100,:110 보존) |
| `src/app/[lang]/support/components/SupportContent.tsx` | :34, :80, :116 | 3 | 고객지원 티켓 목록/등록/삭제 |
| `src/app/[lang]/system-notices/components/SystemNoticesContent.tsx` | :35 | 1 | 공지사항 목록 |
| `src/components/dashboard/AiSearchTab.tsx` | :48 | 1 | 지점 목록 조회 (일반 객체 headers 유지) |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | :72, :85, :135 | 3 | 위젯 가시성 조회/저장, 대시보드 요약 |
| `src/components/dashboard/LocalAiResultView.tsx` | :40 | 1 | AI 피드백 등록 |
| `src/components/dashboard/LocalAiToggle.tsx` | :37 | 1 | AI 정책 조회 |
| `src/components/documents/DocumentCompanyHeader.tsx` | :19 | 1 | 회사 프로필 캐시 조회 |
| `src/components/service/ServiceIntakeModal.tsx` | :44 | 1 | 보증 조회 |
| **합계** | **28줄** | **28** | **정확히 일치** |

---

## 4. Verify 검증 결과

PLAN.md의 verify 명령들을 포그라운드로 실행하여 전체 통과(exit code 0)를 확인했습니다:

1. **타입 검사**: `npx tsc --noEmit -p .`
   - 결과: exit 0 (에러 0건)
2. **로직 테스트**: `npx vitest run src/components/dashboard/custom src/app/api/custom-dashboard.test.ts src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts`
   - 결과: exit 0 (Test Files 3 passed, Tests 26 passed)
3. **UI 테스트**: `npx vitest run -c vitest.ui.config.mts src/app/[lang]/analytics src/app/[lang]/ehs src/app/[lang]/support src/app/[lang]/service src/components/dashboard`
   - 결과: exit 0 (Test Files 7 passed, Tests 14 passed - §0 신규 테스트 케이스 포함 전체 통과)
4. **Line Guard (200줄 래칫)**: `node scripts/harness/line-guard.mjs`
   - 결과: exit 0 (200줄 초과 파일 개수: 0 / 기준선: 0)
5. **Direct-Fetch Ratchet**: `node scripts/harness/direct-fetch-ratchet.mjs`
   - 결과: exit 0 (직접 fetch 호출 파일 수 108개 <= 기준선 129개)
6. **View-Inline Guard**: `node scripts/harness/view-inline-guard.mjs`
   - 결과: exit 0 (0 violations)
7. **Modal Portal Guard**: `node scripts/harness/modal-portal-guard.mjs`
   - 결과: exit 0 (0 unportaled modal elements)
8. **ESLint**: `npm run lint`
   - 결과: exit 0 (`errors=0 warnings=220 max=220`)

---

## 5. 변경 파일 목록 (owns 대조)
- `src/app/[lang]/analytics/bi/components/BiContent.tsx`
- `src/app/[lang]/ehs/page.tsx`
- `src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx`
- `src/app/[lang]/service/page.tsx`
- `src/app/[lang]/support/components/SupportContent.tsx`
- `src/app/[lang]/system-notices/components/SystemNoticesContent.tsx`
- `src/components/dashboard/AiSearchTab.tsx`
- `src/components/dashboard/custom/useCustomDashboardData.ts`
- `src/components/dashboard/LocalAiResultView.tsx`
- `src/components/dashboard/LocalAiToggle.tsx`
- `src/components/documents/DocumentCompanyHeader.tsx`
- `src/components/service/ServiceIntakeModal.tsx`
- `REPORT_PGR97D-AUTH-ETC.md`

모든 변경 파일은 PLAN.md의 `owns` 목록 내에만 존재합니다.
