# L2 구현 완료 보고서 (REPORT_L2)

> 이 기능은 L0b·L4 배포 전에는 운영에서 쓰지 않는다(켜는 화면 없음).

## 1. 수정 및 생성 파일 목록 (`owns` 대조)

모든 수정 및 생성 파일은 `PLAN.md`의 `owns` 목록 내에 100% 일치합니다.

- `src/lib/inventory/lots/foodReady.ts` (신규, `FOOD_LOT_READY = false`)
- `src/lib/inventory/lots/foodReady.test.ts` (신규, 값 false 단언)
- `src/lib/inventory/lots/adminCount.ts` (신규, 활성 대표·관리자 수 카운트, attempt 2: 표준 doc.data() 적용)
- `src/lib/inventory/lots/lotOffCheck.ts` (신규, D17 하드 차단 조건 검사, attempt 2: 표준 snap.docs.map() 적용)
- `src/lib/inventory/lots/lotOffCheck.test.ts` (신규, D17 이유별 차단 검증)
- `src/lib/inventory/lotPolicy.ts` (신규, LOT 미지정 비율 정책 및 사전점검, attempt 2: 표준 doc.data() 및 snap.docs 적용)
- `src/services/inventory/lotSettings.ts` (신규, LOT·식품 켜기 비즈니스 서비스, attempt 2: 표준 snap.docs 적용)
- `src/services/inventory/lotSettings.test.ts` (신규, 필수 조건 ① 및 Σ 백필, 예외 검증)
- `src/services/inventory/lotOffRequests.ts` (신규, 끄기 요청 및 승인 서비스, attempt 2: 표준 snap.docs 적용)
- `src/app/api/inventory/lots/settings/route.ts` (신규, PATCH 라우트)
- `src/app/api/inventory/lots/settings/route.test.ts` (신규, 라우트 단위 테스트)
- `src/app/api/inventory/lots/settings/off-requests/route.ts` (신규, POST 요청 라우트)
- `src/app/api/inventory/lots/settings/off-requests/[id]/approve/route.ts` (신규, POST 승인 라우트)
- `src/app/api/inventory/lots/settings/off-requests/route.test.ts` (신규, 요청/승인/쓰기키 테스트)
- `src/app/api/inventory/settings/lot-policy/route.ts` (신규, GET/PUT 정책 라우트)
- `src/app/api/inventory/settings/lot-policy/route.test.ts` (신규, 정책 라우트 단위 테스트)
- `src/app/api/warehouse/branch-transfer/route.ts` (수정, 신규 품목 `lot_tracked`·`is_food` 복사 1줄)
- `src/lib/qms/lotHold.ts` (수정, V2 보류 가능량 분기 1줄)
- `src/lib/qms/lotHold.v2.test.ts` (신규, V2 보류 가능량 30 검증 테스트)
- `REPORT_L2.md` (본 보고서)

## 2. 작업 항목별 이행 결과

1. **켜기 API (`PATCH /api/inventory/lots/settings`)**:
   - 동일 품목코드(sku_code) 회사 전 창고 품목 일괄 조회 (500개 초과 시 400).
   - `isLotItem` 기준 분기:
     - 새 품목: 기존 V2 Σ 백필 및 `lot_legacy_open` 저장 (`Σ > quantity` 시 전체 409 `LOT_RECONCILE_REQUIRED` 거부, `lot_counter_mismatch` 미포함).
     - 이미 LOT 품목: `lot_tracked`와 `is_food`만 갱신 (`lot_assigned_qty`, `lot_legacy_open`, `lot_counter_mismatch` 미수정).
   - `FOOD_LOT_READY === false` 잠금 시 `is_food: true` 요청은 400 `FOOD_NOT_READY`로 즉시 거부 (쓰기 0).
   - 권한 W 검증 및 `logAuditAction` 감사 기록 완료.

2. **끄기 요청·승인 API (`off-requests`, `off-requests/[id]/approve`)**:
   - `adminCount.ts`: 활성 대표·관리자 수 < 2 인 경우 403 `LOT_OFF_SINGLE_ADMIN` (문서 미생성).
   - `lotOffCheck.ts`: D17 6가지 조건(재고>0, A>0, 옛LOT>0, 미해결 OUT_UNASSIGNED, 미해결 AUTO_OUT, READY 지시) 검사하여 차단 시 409 `LOT_OFF_BLOCKED {reasons}` (문서 미생성).
   - 승인 시 트랜잭션 내부에서:
     - 요청자 = 승인자 403 `SECOND_APPROVER_REQUIRED`.
     - 승인자 현재 역할 및 활성 관리자 수 재검사 (< 2 시 409 `LOT_OFF_APPROVER_INVALID`).
     - D17 재점검 (차단 시 409, 요청 PENDING 유지).
     - 통과 시 플래그 끄기 (`LOT_OFF`: 둘 다 false, `FOOD_OFF`: is_food만 false) 및 요청 `APPROVED` 처리, 감사 기록.

3. **정책 API (`GET/PUT /api/inventory/settings/lot-policy`)**:
   - `Companies/{cc}/config/warehouse` 경로 저장 및 조회.
   - `BLOCK` 정책 변경 시 `confirm` 플래그가 없으면 사전 점검 데이터(`precheck`)만 응답하고 쓰기 0.
   - `confirm: true` 시 정상 저장 및 `logAuditAction` 감사 기록 완료.

4. **지점 이동 신규 품목 플래그 복사 (`branch-transfer`)**:
   - 새 품목 생성 데이터에 원본의 `lot_tracked`·`is_food` 복사 (1줄 수정, 카운터는 0 유지).

5. **QMS 보류 가능량 V2 분기 (`lotHold.ts`)**:
   - `lot_scheme === 'V2'` 인 경우 `lot_remaining_qty - hold_qty` 적용 (1줄 분기).

6. **attempt 2 개선 내역**:
   - `src/lib/inventory/lotPolicy.ts`, `src/lib/inventory/lots/adminCount.ts`, `src/lib/inventory/lots/lotOffCheck.ts`, `src/services/inventory/lotSettings.ts`, `src/services/inventory/lotOffRequests.ts` 내의 `typeof doc.data === 'function' ? doc.data() : doc.data` 및 `?.docs || []` 형태의 대체 경로 완전 제거.
   - 항상 Firestore SDK 표준 형태인 `doc.data()` 및 `snap.docs.map(d => d.data())` / `snap.docs`로 통일.
   - L2 owns 파일 대상 패턴 검사 시 매치 0건(클린) 확인.

## 3. verify 실행 결과 (exit code 0)

```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l2


 Test Files  127 passed (127)
      Tests  769 passed (769)
   Start at  03:30:57
   Duration  10.30s (transform 7.23s, setup 0ms, import 80.23s, tests 8.20s, environment 23ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

Verify 종료 10줄:
```
 Test Files  127 passed (127)
      Tests  769 passed (769)
   Start at  03:30:57
   Duration  10.30s (transform 7.23s, setup 0ms, import 80.23s, tests 8.20s, environment 23ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 미처리 항목 및 범위 밖 발견 사항
- 미처리 항목: 없음 (계획서 요구사항 100% 이행)
- 범위 밖 미수정 항목:
  - `src/lib/inventory/capacityGuard.ts:43,63` 에 기존 CAP1(커밋 61bbb339) 당시 작성된 `typeof whSnap.data === 'function'` 및 `typeof d.data === 'function'` 패턴이 존재하나, L2 `owns` 목록에 포함되지 않은 파일이므로 'Only owns' 원칙에 따라 수정하지 않음.
