# PGR166-LVFS2 Report

## §1 실패한 `it` 이름 (구현 전 선행 실행)
- `src/components/staff/__tests__/JoinDateField.ui.test.tsx` (5 failed)
  - `PG 잔여 API 를 직원 id 로 한 번 부르고 입사일과 연차·월차 잔여 합계를 보인다, 옛 잔여 경로는 부르지 않는다`
  - `월차만 있으면 월차 잔여만 더한다`
  - `연차 방식 OFF 이면 0일 대신 자동계산 꺼짐을 보인다`
  - `정책 미설정(두 칸 모두 null) 이면 0일 대신 자동계산 꺼짐을 보인다`
  - `잔여 API 가 실패하면(404) 미입력으로 두고 옛 경로로 되돌아가지 않는다`
- `src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx` (4 failed)
  - `신청 모드는 본인 신청 경로로 employee_id 없이 한 번 보내고, 일반 휴가 행 쓰기는 0회, 성공하면 닫는다`
  - `본인 신청이 거부되면(403) 알림을 보이고 닫지 않는다`
  - `draft 모드 모두 신청할 수 없는 휴가 종류(무단결근)는 정책 목록에서 뺀다`
  - `submit 모드 모두 신청할 수 없는 휴가 종류(무단결근)는 정책 목록에서 뺀다`
- `src/components/approval/__tests__/approvalLeavePg.ui.test.tsx` (3 failed)
  - `휴가신청서를 고르면 결재 엔진 대신 PG 본인 신청 모달(mode=submit)을 연다`
  - `휴가 신청을 마치면 성공 알림 한 번과 결재 모달 닫기 한 번`
  - `휴가 모달만 닫으면 결재 작성으로 돌아오고 양식은 기안서, 결재 모달은 닫지 않는다`

## 바꾼 파일별 줄 수 (앞 → 뒤)
- `src/components/staff/JoinDateField.tsx`: 189 → 191
- `src/components/hr/HrLeaveFormModal.tsx`: 60 → 77
- `src/components/approval/ApprovalFormModal.tsx`: 179 → 193

## `verify` 각 단계 결과 (exit 0)
- `vitest` (`vitest.ui.config.mts`): Test Files 6 passed (6), Tests 20 passed (20)
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 0개, 기준선 0)
- `node scripts/harness/modal-portal-guard.mjs`: PASS (1467 files scanned, 0 unportaled)
- `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations)
- `node scripts/harness/direct-fetch-ratchet.mjs`: PASS (77개 <= 기준선 129개)
- `node scripts/harness/test-collection-guard.mjs`: PASS (미수집 4개 <= 기준선 4개)
- `npm run lint`: PASS (`errors=0 warnings=217 max=220`)
