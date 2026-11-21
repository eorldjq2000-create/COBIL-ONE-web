# REPORT — PGR167-S 연차 설정

## 1. 수정한 파일 목록 (`owns` 범위 내)
- `src/components/hr/LeavePolicyPanel.tsx` (171줄)
- `src/components/hr/__tests__/leavePolicyPanel.ui.test.tsx` (새로 작성)
- `REPORT_PGR167-S.md` (새로 작성)

## 2. §1 실패 확인 (`leavePolicyPanel.ui.test.tsx`)
구현 전 실행 결과: 7개 `it` 모두 실패 (exit 1)
- `설정을 읽어 방식·출근 기준 라디오, 시작일, 고지를 보이고 바뀐 것이 없으면 저장 비활성`
- `켜면 확인을 묻고, 확인하면 PUT {mode, attendance_basis} 한 번 → 응답으로 갱신·토스트`
- `확인을 거절하면 보내지 않는다`
- `출근 기준만 바꾸면 확인 없이 저장한다`
- `잠겨 있으면 방식 라디오 비활성과 띠, 출근 기준은 바꿀 수 있다`
- `저장이 거부되면 code 문구를 보이고 토스트는 없다`
- `설정 읽기가 403 이면 권한 문구만 보이고 라디오는 숨기며 정책 목록은 유지`

## 3. §2~§3 실행 결과
- **§2**: `LeavePolicyPanel.tsx` 재작성 완료 (`v2Fetch`/`useV2Query`로 설정 조회, `v2Mutate` PUT 저장, `OFF`/`HIRE_DATE`/`FISCAL_JAN1` 및 `EXCEPTION`/`PUNCH` 라디오, 시작일·잠김 띠·고지 2줄, 켤 때 `useConfirm` 확인, 403 권한 문구, 기존 휴가 정책 목록 유지, `HrPending` 제거).
- **§3 (`verify`)**: exit 0 (전체 통과)

### `verify` 마지막 20줄
```text
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1470 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Direct-Fetch Ratchet] PASS: 직접 fetch/axios 호출 파일 수 77개 (기준선: 129개)
[Direct-Fetch Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 77 < 기준선 129
[kst-guard] 실측치: A(toLocale)=70, B(+9h)=1, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)
[Test Collection] PASS: 미수집 4개(기준선 4개)

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
