# REPORT — C1-4 계약 목록·상세·서명일·해지 API

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/app/api/sales/contracts/_auth.ts` (수정: 에러 상태 매핑 6종 추가)
- `src/app/api/sales/contracts/route.ts` (수정: GET 메서드 추가, branchScope & contractDisplayState 연동)
- `src/app/api/sales/contracts/[id]/route.ts` (신규: 계약 상세 조회 및 단가표 price_status OK/MISSING 판정)
- `src/app/api/sales/contracts/[id]/route.test.ts` (신규: 상세 조회 권한, 유효성, price_status 단위 테스트)
- `src/app/api/sales/contracts/[id]/signed/route.ts` (신규: "서명 받음" 날짜 기록 PATCH API, 4개 필드만 update)
- `src/app/api/sales/contracts/[id]/signed/route.test.ts` (신규: 서명일 갱신 및 권한, 해지 계약 허용 테스트)
- `src/app/api/sales/contracts/[id]/terminate/route.ts` (신규: 계약 해지 POST API, 멱등키 및 위임)
- `src/app/api/sales/contracts/[id]/terminate/route.test.ts` (신규: 해지 라우트 헤더·권한·위임 테스트)
- `src/app/api/sales/contracts/list.route.test.ts` (신규: 목록 조회 권한, 지점 격리, lines 제외 단언)
- `src/services/sales/salesContractTerminate.ts` (신규: 단일 트랜잭션, 읽기 선행, 멱등 보장 계약 해지 서비스)
- `src/services/sales/salesContractTerminate.test.ts` (신규: 해지 서비스 멱등·트랜잭션·쓰기 횟수 단언 테스트)
- `REPORT_C1-4.md` (신규: 본 보고서)

> 모든 변경 및 신규 파일은 PLAN.md의 `owns` 목록 내에 엄격히 위치하며, 파일당 200줄 제한을 준수함.

---

## 2. 항목별 구현 내역
1. **_auth.ts**:
   - `CODE_STATUS`에 `CONTRACT_NOT_FOUND: 404`, `NOT_ACTIVE: 409`, `TERMINATE_IN_PAST: 400`, `TERMINATE_AFTER_END: 400`, `INVALID_SIGNED_DATE: 400`, `INVALID_TERMINATE_REASON: 400` 추가 완료.
2. **route.ts GET (F3)**:
   - 조회 권한(`V`) 검증, 지점 스위치 및 사용자 범위(`branchScope`) 쿼리 분기 처리.
   - 응답 객체에서 `lines` 본문 제외 및 `contractDisplayState(contract, todayKst)` 계산 적용.
3. **[id]/route.ts GET (F4)**:
   - id 형식 검증(`^[A-Za-z0-9_-]{1,128}$`), 미존재 404, `canSeeDoc` 지점 권한 검증.
   - `db.getAll`로 단가표 문서를 일괄 조회하여 `contract_id` 및 `price_version` 일치 여부에 따라 `price_status` ('OK' | 'MISSING') 판정.
4. **[id]/signed/route.ts PATCH (F6)**:
   - 쓰기 권한(`W`) 검증, zod strict `{ signed_on: 'YYYY-MM-DD' | null }`.
   - 미래 날짜 및 형식 오류 시 400 `INVALID_SIGNED_DATE` 반환.
   - 해지된 계약(`status === 'TERMINATED'`)도 서명일 기록 허용.
   - `contractRef.update`로 `signed_on, signed_recorded_by, signed_recorded_at, updated_at` 4개 필드만 정확히 갱신.
5. **salesContractTerminate.ts & [id]/terminate/route.ts POST (F7)**:
   - `Idempotency-Key` 헤더 필수 검증 (8~128자).
   - 단일 트랜잭션 내 "모든 읽기 선행 후 쓰기" 구조(`createStrictTx` 검증 완료).
   - 멱등 로그 확인(동일 해시 200 반환, 상이 본문 409) → 계약 및 지점 확인 → 단가표 `tx.getAll` → `planTermination` 계산.
   - 쓰기: `updated_price_docs` set merge + `ClientPriceChanges` 줄당 1건 + 계약 `status: 'TERMINATED'` update + 멱등 로그 set.
   - 응답: 200 `{ contract_id, terminated_on, lines }`.
6. **시험 (Vitest)**:
   - 신규 5개 파일 22개 단위 테스트 작성 및 통과.
   - 모든 거부 시험에 대해 쓰기 0회 단언, 성공 시 쓰기 개수(단가표 문서 수 + 이력 줄 수 + 계약 1 + 멱등 1) 정확 일치 검증.

---

## 3. verify 실행 결과
- 명령: `node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/sales/contracts src/services/sales/salesContractTerminate.ts src/services/sales/salesContractTerminate.test.ts && npx vitest run src/app/api/sales/contracts src/services/sales src/lib/sales && node scripts/harness/line-guard.mjs && node scripts/harness/portal-auth-points.mjs`
- Exit Code: `0`

### Verify 출력 끝 10줄
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-c1-4

 Test Files  46 passed (46)
      Tests  258 passed (258)
   Start at  20:29:09
   Duration  3.19s (transform 3.73s, setup 0ms, import 17.52s, tests 812ms, environment 8ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Portal Auth Points Gate] PASS (모든 검사 통과)
```

---

## 4. 미처리 항목 및 범위 밖 발견 사항
- 미처리 항목: 없음 (계획된 1~7번 요구사항 100% 완료)
- 범위 밖 발견 사항: 없음
