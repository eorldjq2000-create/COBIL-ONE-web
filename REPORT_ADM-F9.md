# REPORT_ADM-F9: 점검 예약·사전 배너·미리보기 구현 보고서

## 1. 생성 및 수정 파일 목록 (`owns` 대조)

### Admin API & System (`apps/admin/src/app/api/admin/system/**`)
- `apps/admin/src/app/api/admin/system/route.ts` (수정, 51줄): GET 응답에 `schedules` 및 `message` 반환 추가
- `apps/admin/src/app/api/admin/system/scheduleValidation.ts` (신규, 97줄): 시각 유효성, `start >= end` 거부, 활성/예약 일정 간 중복 윈도(`startA < endB && endA > startB`) 감지 순수 헬퍼
- `apps/admin/src/app/api/admin/system/scheduleValidation.test.ts` (신규, 150줄): 시각 형식 오류, 겹치는 윈도 거부, 완료/취소 제외 등 14개 단위 테스트
- `apps/admin/src/app/api/admin/system/schedules/route.ts` (신규, 175줄): 예약 목록 조회(GET), 등록(POST), 취소(PATCH) API (`verifyAdmin`, Zod 검증, `checkRateLimit`, `logAuditEvent`, `err.message` 비노출 안전 에러 처리)
- `apps/admin/src/app/api/admin/system/schedules/route.test.ts` (신규, 176줄): 8개 API 통합 단위 테스트 (인증, 레이트리밋, 윈도 검증, 중복 409, 취소 및 감사 로그)

### Admin Cron (`apps/admin/src/app/api/cron/maintenance-schedule/**`)
- `apps/admin/src/app/api/cron/maintenance-schedule/cronLogic.ts` (신규, 102줄): 윈도 진입(`SCHEDULED` -> `ACTIVE`, `is_active: true`), 윈도 이탈(`ACTIVE` -> `DONE`, `is_active: false`), 멱등성 보장, 수동 오버라이드 존중 순수 로직
- `apps/admin/src/app/api/cron/maintenance-schedule/cronLogic.test.ts` (신규, 157줄): 8개 멱등성 및 KST 시각 경계, 수동 점검 모드 보존 테스트
- `apps/admin/src/app/api/cron/maintenance-schedule/route.ts` (신규, 68줄): `withCronRun('maintenance-schedule')`, `constantTimeCompare(CRON_SECRET)`, Firestore 업데이트 및 `logAuditEvent`
- `apps/admin/src/app/api/cron/maintenance-schedule/route.test.ts` (신규, 125줄): 5개 크론 라우트 단위 테스트 (시크릿 검증, 상태 전환, 감사 로그)

### Admin Dashboard UI (`apps/admin/src/components/dashboard/**`)
- `apps/admin/src/components/dashboard/MaintenanceToggleButton.tsx` (수정, 49줄): 기존 긴급 점검 토글 버튼 유지 + '점검 예약 및 미리보기' 모달 트리거 버튼 추가
- `apps/admin/src/components/dashboard/MaintenanceScheduleModal.tsx` (신규, 185줄): 점검 예약 등록 폼, 예약 목록/취소 및 미리보기 탭 다이얼로그 (KST `timeZone: 'Asia/Seoul'`)
- `apps/admin/src/components/dashboard/MaintenanceScheduleForm.tsx` (신규, 84줄): 신규 예약 입력 폼 서브컴포넌트
- `apps/admin/src/components/dashboard/MaintenancePreviewTab.tsx` (신규, 37줄): 고객 점검 화면 iframe 미리보기 서브컴포넌트
- `apps/admin/src/components/dashboard/MaintenanceScheduleCard.tsx` (신규, 57줄): 대시보드 인라인 점검 예약 카드 컴포넌트
- `apps/admin/src/components/dashboard/MaintenanceComponents.test.tsx` (신규, 40줄): `renderToStaticMarkup` 기반 컴포넌트 렌더링 단위 테스트

### Customer Pre-Notice Banner & Preview (`src/**`)
- `src/components/layout/MaintenanceNoticeBanner.tsx` (신규, 135줄): `system_config/maintenance` 실시간 수신(`onSnapshot`), 사전 공지 윈도(`notice_hours_before`) 노출 배너, `t('...')` 다국어 적용, KST `timeZone: 'Asia/Seoul'`, JSX 내 한국어 하드코딩 0개
- `src/app/[lang]/maintenance-preview/page.tsx` (신규, 117줄): 관리자 전용 고객 점검 화면 및 배너 미리보기 페이지 (`appUser?.role === 'admin'` 가드, `msg` 쿼리 스트링 연동)
- `src/app/[lang]/maintenance-preview/maintenanceNotice.test.ts` (신규, 80줄): 배너 공지 대상 추출 헬퍼(`findNoticeSchedule`) 및 KST 날짜 포맷터 7개 단위 테스트

---

## 2. 규율 및 제약 조건 검증 결과

1. **파일 줄 수 제한 (`wc -l <= 195`)**:
   - 신규 및 수정된 16개 파일 모두 195줄 이하 확인 (최대 185줄)
2. **식별자 금지 규칙**:
   - `apps/admin` 내 `companyCode` 사용 0건 (모두 `company_code` 또는 미사용)
3. **에러 메시지 보안**:
   - `route.ts` API 및 크론 응답에서 `err.message` 노출 0건 (정적 코드 및 표준 에러 응답 사용)
4. **KST 타임존**:
   - 모든 `.tsx` 파일 내 `.toLocaleString` 호출 시 `timeZone: 'Asia/Seoul'` 명시 완료
5. **공유 파일 무수정**:
   - `apps/admin/vercel.json`, `src/locales/ko.json`, `firestore.rules`, `firestore.indexes.json`, `baseline.json` 미수정 (오케스트레이터 위임)
   - `git commit`, `git push`, `npm run harness`, `next build` 미실행

---

## 3. 테스트 및 ESLint 검증 출력

### vitest (Admin 6개 파일 44개 테스트 통과)
```
 RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin

 ✓ src/app/api/admin/system/scheduleValidation.test.ts (14 tests) 9ms
 ✓ src/app/api/cron/maintenance-schedule/cronLogic.test.ts (8 tests) 10ms
 ✓ src/app/api/admin/system/route.test.ts (6 tests) 23ms
 ✓ src/app/api/cron/maintenance-schedule/route.test.ts (5 tests) 22ms
 ✓ src/components/dashboard/MaintenanceComponents.test.tsx (3 tests) 13ms
 ✓ src/app/api/admin/system/schedules/route.test.ts (8 tests) 18ms

 Test Files  6 passed (6)
      Tests  44 passed (44)
```

### vitest (Customer App 1개 파일 7개 테스트 통과)
```
 RUN  v4.1.12 C:/tmp/mydb-cloud

 ✓ src/app/[lang]/maintenance-preview/maintenanceNotice.test.ts (7 tests) 15ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
```

### ESLint 검증
```
npx eslint --ext .ts,.tsx src/app/api/admin/system src/app/api/cron/maintenance-schedule src/components/dashboard
-> Exit code 0 (오류 및 경고 0건)

npx eslint src/components/layout/MaintenanceNoticeBanner.tsx src/app/[lang]/maintenance-preview/page.tsx src/app/[lang]/maintenance-preview/maintenanceNotice.test.ts
-> Exit code 0 (오류 및 경고 0건)
```

---

## 4. `src/locales/ko.json` 등록 필요 다국어 키 목록 (오케스트레이터 반영용)

```json
{
  "maintenance.pre_notice_badge": "사전 안내",
  "maintenance.pre_notice_title": "시스템 정기 점검 예정",
  "maintenance.close": "닫기",
  "maintenance.loading_auth": "인증 정보를 확인 중입니다...",
  "maintenance.admin_only": "관리자 전용 화면입니다",
  "maintenance.admin_only_desc": "해당 미리보기 화면은 관리자 권한이 있는 계정만 접근할 수 있습니다.",
  "maintenance.default_message": "현재 시스템 안정화 및 업데이트를 위해 점검을 진행하고 있습니다. 이용에 불편을 드려 죄송합니다.",
  "maintenance.preview_mode_title": "고객 점검 화면 미리보기",
  "maintenance.admin_badge": "관리자 모드",
  "maintenance.preview_mode_screen": "전체 점검 화면",
  "maintenance.preview_mode_banner": "사전 공지 배너",
  "maintenance.sample_page_content": "고객용 메인 대시보드 화면 영역 (배너 노출 예시)",
  "maintenance.server_maintenance_title": "서버 점검 중입니다"
}
```

---

## 5. `apps/admin/vercel.json` 크론 등록 제안 (오케스트레이터 반영용)

```json
{
  "crons": [
    {
      "path": "/api/cron/maintenance-schedule",
      "schedule": "* * * * *"
    }
  ]
}
```

---

## 6. 미수행 및 범위 외 발견 사항
- 없음 (계약 `ADM-F9`의 모든 명세 100% 구현 및 검증 완료)
