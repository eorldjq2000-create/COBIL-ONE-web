# REPORT SEC6

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/api/sync/universal/route.ts` (수정, owns 일치)
- `src/app/api/sync/universal/route.inventoryTx.test.ts` (신규, owns 일치)
- `REPORT_SEC6.md` (신규, owns 일치)

## 2. 변경 요약
- **범용 동기화 허용 목록에서 재고 이력 제외**: `src/app/api/sync/universal/route.ts`의 `COLLECTION_PERMISSION_MAP`에서 `Inventory_Transactions`를 제거하고 바로 위에 설명 주석(`// Inventory_Transactions 는 서버 재고 API 전용(이력 위조 방지, 10-09 SEC6)`)을 추가하여 클라이언트 범용 동기화 경로를 통한 재고 이력 임의 조작(CREATE/UPDATE/SET/DELETE)을 원천 차단.
- **새 단위 테스트 작성**: `src/app/api/sync/universal/route.inventoryTx.test.ts`
  - actionType `CREATE`, `UPDATE`, `SET`, `DELETE` 각각 `Inventory_Transactions` 요청 시 403 반환 및 `executeUniversalSync` 0회 호출 검증.
  - `master` 권한 세션도 `Inventory_Transactions` 요청 시 동일하게 403 거부 및 `executeUniversalSync` 0회 호출 검증.
  - 회귀 확인: 허용 컬렉션인 `Clients`는 기존처럼 200 반환 및 `executeUniversalSync` 정상 호출 검증.
- **기존 테스트 검증**: `src/app/api/sync` 내 기존 테스트 5개 파일 33건 전체 정상 통과.

## 3. verify 실행 결과 (exit code: 0)
명령: `node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/sync/universal/route.ts src/app/api/sync/universal/route.inventoryTx.test.ts && npx vitest run src/app/api/sync && node scripts/harness/line-guard.mjs`

### verify 끝 10줄
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec6


 Test Files  6 passed (6)
      Tests  39 passed (39)
   Start at  02:23:53
   Duration  1.68s (transform 564ms, setup 0ms, import 2.86s, tests 86ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 못 한 항목
- 없음 (모든 항목 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
