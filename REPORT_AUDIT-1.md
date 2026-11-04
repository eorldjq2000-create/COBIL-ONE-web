# REPORT_AUDIT-1.md

## 1. 수정 파일과 owns 대조

### STRICT OWNS 준수 확인
- [x] `src/lib/api-auth.ts` (수정, 195행) - Users 문서 정지/비활성(`status: 'SUSPENDED' | 'DISABLED'`, `is_suspended`, `disabled`, `is_disabled`) 계정 차단 (403 `ACCOUNT_SUSPENDED`)
- [x] `src/lib/api-auth.test.ts` (수정, 181행) - `verifyUser` 및 `verifyIdentity` 정지계정 403 차단 테스트 케이스 추가
- [x] `src/lib/accessGate.ts` (존재하지 않음, 미생성/미수정)
- [x] `src/app/api/health/route.ts` (수정, 77행) - 무인증 시 `{ status: "ok" }` 또는 `{ status: "unhealthy" }` 만 반환, 상세 메트릭(`memoryUsage`, `process.env`, `services` 등)은 `isAuthorizedCron`(CRON_SECRET) 인증 시에만 노출
- [x] `src/app/api/health/route.test.ts` (수정, 125행) - 무인증 시 정보 비노출 검증 및 CRON_SECRET 인증 시 상세 반환 검증
- [x] `src/components/dashboard/custom/useCustomDashboardData.ts` (수정, 191행) - MES 진행률 없을 시 가짜 65% 하드코딩 제거 (`null` 반환)
- [x] `src/components/dashboard/custom/useCustomDashboardData.parts.ts` (수정, 62행) - `MesSummaryData` 인터페이스 정의
- [x] `src/components/dashboard/custom/CustomDashboardMetrics.tsx` (수정, 155행) - 진행률 없을 시 `{t("진행률")}: {t("—")}` 표출, 수주/발주 건수 문구 `({t("최근 20건")})` 명시
- [x] `src/components/dashboard/custom/useCustomDashboardData.nofake.test.ts` (수정, 50행) - 가짜 65% 제거 검증 테스트 추가
- [x] `CustomWidgetConfigModal.tsx` (BUG-1 소유, 절대 미수정)
- [x] `src/app/api/dashboard/stats/route.ts` (수정, 184행) - 집계 없는 가짜 "0" 필드(`finance`, `scm`, `hr`, `collab`) 제거
- [x] `src/app/api/dashboard/stats/route.test.ts` (수정, 174행) - 가짜 "0" 필드 미포함 검증 단언 추가
- [x] `src/app/api/billing/refund-requests/route.ts` (수정, 43행) - 인메모리 Map 레이트리밋 제거, `@/lib/rateLimit`의 `checkRateLimit`으로 교체
- [x] `src/app/api/billing/refund-requests/route.test.ts` (수정, 64행) - `checkRateLimit` 429 `RATE_LIMIT_EXCEEDED` 테스트 추가
- [x] `src/lib/rateLimit.ts` (수정, 89행) - 운영(`VERCEL_ENV=production`) 환경에서 Upstash Redis 환경변수 부재 시 `console.warn` 로그 및 fail-closed 거부 반환 (개발/테스트는 인메모리 폴백 유지)
- [x] `src/lib/rateLimit.test.ts` (신규, 67행) - 개발 인메모리 폴백 및 운영 fail-closed 검증 테스트 작성
- [x] `src/data/erpModules/business.ts` (수정, 156행) - 협업 그룹에 공지 게시판(`{ key: "notice", href: "/board/notice", label: ... }`) 추가
- [x] `src/data/erpModules/categories.ts` (수정, 196행) - RAW_CATEGORIES 협업 그룹에 `['collaboration', 'notice']` 매핑 추가
- [x] `src/data/erpModules/categories.test.ts` (수정, 199행) - 카테고리 매핑 및 협업 그룹 하위 아이템 5개(`notice` 포함) 검증
- [x] `src/app/api/logistics/pipeline/` (삭제) - 사용처 0 재확인 후 route.ts 및 route.test.ts 삭제
- [x] `src/lib/scm/docOcr.ts` (삭제) - 사용처 0 재확인 후 삭제
- [x] `src/lib/scm/lotTracker.ts` (삭제) - 사용처 0 재확인 후 삭제

## 2. Verify 실행 결과 (타깃 Vitest)

실행 명령:
`npx.cmd vitest run src/lib/api-auth src/app/api/health src/app/api/dashboard/stats src/app/api/billing/refund-requests src/lib/rateLimit src/data/erpModules`

출력 끝 10줄 및 exit code:
```
 ✓ src/app/api/dashboard/stats/route.branch.test.ts (4 tests) 13ms
 ✓ src/app/api/dashboard/stats/route.branches.test.ts (3 tests) 12ms
 ✓ src/app/api/dashboard/stats/route.test.ts (2 tests) 13ms

 Test Files  21 passed (21)
      Tests  117 passed (117)
   Start at  15:36:50
   Duration  2.32s (transform 3.06s, setup 0ms, import 11.73s, tests 297ms, environment 5ms)

Exit Code: 0
```

추가 컴포넌트 검증:
`npx.cmd vitest run src/components/dashboard/custom`
```
 ✓ src/components/dashboard/custom/useCustomDashboardData.nofake.test.ts (6 tests) 3ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
Exit Code: 0
```

모든 수정/신규 파일 199줄 이하 (wc -l <= 199) 및 UTF-8 BOM 없음(hasBOM: false) 통과.

## 3. ko.json 신규 키 요약 (오케스트레이터 전달용)

계약 규칙에 따라 `src/locales/ko.json`을 직접 수정하지 않았으며, 오케스트레이터가 반영할 키:
- `"—": "—"`

## 4. 못 한 것
- 없음 (8개 항목 전체 구현 및 검증 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- `scripts/harness/portal-auth-points.mjs`: `ALLOWED_AUTH_CALLERS` Set에 `src/app/api/logistics/pipeline/route.ts`가 등록되어 있으나, 해당 파일 삭제 후에도 하네스는 `src/` 내 실존 파일만 검사하므로 하네스 통과에 영향 없음. `portal-auth-points.mjs`가 owns에 없으므로 수정하지 않음.

## 6. 이 계약에서 하지 않는 것 (별도 결정 필요)
- 출퇴근 서버 GPS 검증(정책 결정), CSP Report-Only → 강제(SEC-5R 이후), 바코드 시리얼 덮어쓰기·용량 가드(SEC12 #10 이 다룸), UTC 날짜 65곳(kst-guard 래칫이 관리 — 별도 KST-2 계약), 안전재고 기본값 10 하드코딩 2곳(회사 설정화 여부 결정 필요).
