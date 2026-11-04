# REPORT_ADM-F4.md — 크론 실행 기록 헬퍼·모니터 화면

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/cron/withCronRun.ts` (신규 생성, 189줄, fail-safe 비동기 실행 기록 헬퍼)
- `src/lib/cron/withCronRun.test.ts` (신규 생성, 159줄, 성공/실패/DB오류무영향/연속3회실패알림/정적23개라우트검증 단위 시험)
- `src/app/api/cron/**/route.ts` (고객앱 23개 크론 라우트 전체 withCronRun 적용, 전 파일 <= 189줄)
  - `src/app/api/cron/access-log-seal/route.ts`
  - `src/app/api/cron/company-purge/route.ts`
  - `src/app/api/cron/daily-briefing/route.ts`
  - `src/app/api/cron/edi-sweep/route.ts`
  - `src/app/api/cron/finance-snapshot/route.ts`
  - `src/app/api/cron/firestore-backup/route.ts`
  - `src/app/api/cron/hr-snapshot/route.ts`
  - `src/app/api/cron/inventory-snapshot/route.ts`
  - `src/app/api/cron/lot-reconcile-scan/route.ts`
  - `src/app/api/cron/minutely-dispatcher/route.ts`
  - `src/app/api/cron/outbox-relay/route.ts`
  - `src/app/api/cron/parcel-tracking/route.ts`
  - `src/app/api/cron/production-snapshot/route.ts`
  - `src/app/api/cron/purge-expired-sar/route.ts`
  - `src/app/api/cron/purge-staff-invites/route.ts`
  - `src/app/api/cron/sales-snapshot/route.ts`
  - `src/app/api/cron/sweep-audit-logs/route.ts`
  - `src/app/api/cron/sweep-ocr-jobs/route.ts`
  - `src/app/api/cron/tax-invoice-sync/route.ts`
  - `src/app/api/cron/token-lots/route.ts`
  - `src/app/api/cron/trade-sweep/route.ts`
  - `src/app/api/cron/worm-log-archive/route.ts`
  - `src/app/api/cron/worm-log-purge/route.ts`
- `apps/admin/src/app/api/cron/expire-subscriptions/route.ts` (관리자 크론 withCronRun 적용, 114줄)
- `apps/admin/src/lib/cron/withCronRun.ts` (신규 생성, 158줄, 관리자 앱 전용 헬퍼)
- `apps/admin/src/app/api/admin/crons/route.ts` (신규 생성, 94줄, 크론 목록 및 주기/상태/연속실패 API)
- `apps/admin/src/app/api/admin/crons/[name]/runs/route.ts` (신규 생성, 81줄, 최근 50회 실행 기록 조회 API)
- `apps/admin/src/app/api/admin/crons/route.test.ts` (신규 생성, 128줄, 관리자 크론 API 단위 시험 3건)
- `apps/admin/src/components/crons/CronStatusBadge.tsx` (신규 생성, 35줄, 상태 뱃지 컴포넌트)
- `apps/admin/src/components/crons/CronRunDrawer.tsx` (신규 생성, 150줄, 최근 50회 실행 이력 서랍 컴포넌트)
- `apps/admin/src/components/crons/CronTable.tsx` (신규 생성, 98줄, 크론 작업 표 컴포넌트)
- `apps/admin/src/app/crons/page.tsx` (신규 생성, 133줄, 크론 모니터 메인 화면)

## 2. 검증 결과 (verify 실제 출력 및 exit code)
### 루트 단위 시험 및 하네스 가드
```text
npx.cmd vitest run src/lib/cron/withCronRun.test.ts
✓ src/lib/cron/withCronRun.test.ts (6 tests) 30ms
Test Files  1 passed (1)
Tests  6 passed (6)

node scripts/harness/line-guard.mjs; node scripts/harness/error-leak-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 93 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 93로 낮출 수 있습니다. (현재: 93 / 기존: 94)
exit code: 0
```

### 관리자 앱 단위 시험, ESLint 및 하네스 가드
```text
cd apps/admin && npx.cmd vitest run src/app/api/admin/crons
✓ src/app/api/admin/crons/route.test.ts (3 tests) 10ms
Test Files  1 passed (1)
Tests  3 passed (3)

npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/cron src/app/api/admin/crons src/app/crons src/components/crons
(0 errors, 0 warnings, exit code: 0)

node scripts/harness/kst-guard.mjs; node scripts/harness/error-leak-guard.mjs; node scripts/harness/line-guard.mjs
[kst-guard] 실측치: A(toLocale)=0, B(+9h)=0, C(JSX toISO)=0
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 73 (기준선: 73)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[line-guard] 현재 200줄 초과 파일 개수: 19 (기준선: 24)
exit code: 0
```

## 3. 규칙 변경 목록 (firestore.rules / firestore.indexes.json 권장 변경)
- `firestore.rules`:
  ```text
  match /CronRuns/{name} {
    allow read: if request.auth != null && exists(/databases/$(database)/documents/Admins/$(request.auth.uid));
    allow write: if false; // 서버 Admin SDK 전용 쓰기
    match /runs/{runId} {
      allow read: if request.auth != null && exists(/databases/$(database)/documents/Admins/$(request.auth.uid));
      allow write: if false; // 서버 Admin SDK 전용 쓰기
    }
  }
  ```
- `firestore.indexes.json`:
  ```json
  {
    "collectionGroup": "runs",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "started_at", "order": "DESCENDING" }
    ]
  }
  ```

## 4. 사이드바 추가 메뉴 (Sidebar.tsx 직접 수정 제외 준수)
- 라우트: `/crons`
- 라벨: "크론 모니터"
- 아이콘: `Clock` 또는 `Layers` (lucide-react)

## 5. 못 한 것
- 없음 (계약 명시 전 항목 100% 구현 및 검증 통과).
