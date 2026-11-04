# REPORT_ADM-F10.md — 백업 결과 이력·분기 복구 연습 기록

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/app/api/cron/firestore-backup/route.ts` (163줄, ADM-F4 withCronRun 연동 및 bytes/collections/bucket_path 메타 반환 추가)
- `apps/admin/src/lib/restoreDrillUtils.ts` (신규 생성, 85줄, KST 분기 계산, 경고 조건 판정, zod 유효성 검증 함수)
- `apps/admin/src/lib/restoreDrillUtils.test.ts` (신규 생성, 89줄, 분기 계산·경고 조건·체크리스트 검증 단위 시험 10건)
- `apps/admin/src/app/api/admin/restore-drills/route.ts` (신규 생성, 158줄, 30일 백업 이력/복구 연습 조회 GET 및 불변 append-only POST)
- `apps/admin/src/app/api/admin/restore-drills/route.test.ts` (신규 생성, 163줄, API 단위 시험 4건)
- `apps/admin/src/components/backups/BackupCalendar.tsx` (신규 생성, 152줄, 최근 30일 백업 현황 달력 컴포넌트)
- `apps/admin/src/components/backups/DrillWarningBanner.tsx` (신규 생성, 37줄, 분기 복구 연습 미수행 경고 배너 컴포넌트)
- `apps/admin/src/components/backups/DrillChecklistSection.tsx` (신규 생성, 37줄, 5단계 고정 체크리스트 컴포넌트)
- `apps/admin/src/components/backups/DrillFormFields.tsx` (신규 생성, 131줄, 복구 연습 입력 폼 필드 컴포넌트)
- `apps/admin/src/components/backups/DrillFormDialog.tsx` (신규 생성, 148줄, 복구 연습 등록 모달 컴포넌트)
- `apps/admin/src/components/backups/DrillHistoryTable.tsx` (신규 생성, 105줄, 복구 연습 누적 이력 표 컴포넌트)
- `apps/admin/src/app/backups/page.tsx` (신규 생성, 139줄, 백업·복구 모니터링 메인 화면)

## 2. 검증 결과 (verify 실제 출력 및 exit code)
### 단위 시험
```text
cd apps/admin && npx.cmd vitest run src/app/api/admin/restore-drills src/lib/restoreDrillUtils.test.ts
✓ src/lib/restoreDrillUtils.test.ts (10 tests) 8ms
✓ src/app/api/admin/restore-drills/route.test.ts (4 tests) 13ms
Test Files  2 passed (2)
Tests  14 passed (14)
exit code: 0
```

### ESLint 검증
```text
cd apps/admin && npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/app/backups src/app/api/admin/restore-drills src/components/backups
(0 errors, 0 warnings, exit code: 0)
```

### 관리자 하네스 가드
```text
cd apps/admin && node scripts/harness/kst-guard.mjs; node scripts/harness/error-leak-guard.mjs; node scripts/harness/line-guard.mjs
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
  match /RestoreDrills/{drillId} {
    allow read: if request.auth != null && exists(/databases/$(database)/documents/Admins/$(request.auth.uid));
    allow write: if false; // 서버 Admin SDK 전용 쓰기 (불변 보장)
  }
  ```
- `firestore.indexes.json`:
  ```json
  {
    "collectionGroup": "RestoreDrills",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "performed_at", "order": "DESCENDING" }
    ]
  }
  ```

## 4. 사이드바 추가 메뉴 (Sidebar.tsx 직접 수정 제외 준수)
- 라우트: `/backups`
- 라벨: "백업·복구 관리"
- 아이콘: `Database` 또는 `ShieldCheck` (lucide-react)

## 5. 못 한 것
- 없음 (계약 명시 전 항목 100% 구현 및 검증 통과).
