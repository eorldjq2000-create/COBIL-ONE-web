# REPORT: T-5a 무역서류 확정(confirm) 및 신용장 대조(lc-check) 구현 및 검증 보고서

## 1. 개요 및 배치 범위
- **배치**: T-5a2 (T-5a1 칸 수정에 이은 확정 및 신용장 대조 완료)
- **범위**: 항목 9, 10, 12, 13, 14(confirm/lc-check 라우트 및 테스트), 15(격리 변조 행렬)
- **주요 구현**:
  1. `lcContextRead.ts`: 신용장 및 동일 신용장 확정(`CONFIRMED`) 서류 읽기 전용 조회 (테넌트/지점 격리 준수)
  2. `lcCheckBuild.ts`: 서류와 신용장 대조 스냅샷(`LcCheckSnapshot`) 순수 함수 생성기 (합격/적합 단어 배제, counts 계산)
  3. `tradeConfirm.ts`: 전 칸 검토 완료(`reviewed_*`) 서류만 확정 허용, 신용장 연결 시 대조 스냅샷 원자적 저장, BL 출하 연결 시 출하 요약(`trade_docs`) 저장
  4. `tradeLcCheck.ts`: 신용장 대조 미리보기(`save=false`, 쓰기 0) 및 저장(`save=true`, 서류 rev+신용장 rev+request_id 멱등 저장)
  5. API 라우트: `POST /api/trade/documents/[id]/confirm`, `POST /api/trade/documents/[id]/lc-check`
  6. 다중 테넌트 격리 행렬: `isolation.t5a.test.ts` (타사/타지점 접근 차단 404, 파라미터 변조 방어)

## 2. 항목별 구현 내역
1. **`src/services/trade/lcContextRead.ts`**:
   - `readLcContext(get, db, cc, lcId, scope)`: 신용장 조회 및 동일 신용장 `CONFIRMED` 서류 `LcInputDoc` 후보 목록 반환
   - `lcContextRead.test.ts`: 신용장 부재, 지점 범위 밖, 타사 경로, 후보 필터링, 엄격 트랜잭션 읽기 전용 검증 (5개 테스트 통과)
2. **`src/services/trade/lcCheckBuild.ts`**:
   - `buildLcCheck(...)`: `compareWithLc` 호출, KST 자정 경계 계산, 결과 스냅샷 구조화
   - `lcCheckBuild.test.ts`: BL 단독, 지연 선적, 3종 서류 종합, 분할선적 금지/허용, PASS 단어 미포함 검증 (6개 테스트 통과)
3. **`src/services/trade/tradeConfirm.ts`**:
   - `confirmTradeDocument(...)`: 미검토/불확실/검증실패/필수공백 시 409 `CONFIRM_BLOCKED` + blockers 응답
   - 낙관적 잠금(`rev`), 신용장 대조 스냅샷 생성 및 원자적 트랜잭션 저장, BL 출하 연결 시 `Shipments` 문서 갱신
   - `tradeConfirm.test.ts`: 신용장 없는 서류 확정/차단/경합/권한 검증 (7개 테스트 통과)
   - `tradeConfirm.lc.test.ts`: 신용장 연결 서류 확정/후보 선택/INPUT_CHANGED/분할선적 검증 (7개 테스트 통과)
4. **`src/services/trade/tradeLcCheck.ts`**:
   - `lcCheckDocument(...)`: 미리보기(쓰기 0) 및 30일 만료 멱등 저장(`tradeIdemCol`)
   - `tradeLcCheck.test.ts`: 미리보기 정상 동작, include_doc_ids 변조 방어, 권한 검증 (7개 테스트 통과)
   - `tradeLcCheck.save.test.ts`: 멱등 재생, request_id 불일치 방어, 동시 요청 409 REV_CONFLICT 검증 (7개 테스트 통과)
5. **라우트 (`src/app/api/trade/documents/[id]/...`)**:
   - `confirm/route.ts` & `confirm/route.test.ts`: 8192바이트 제한, 200/401/409/413/500 에러 처리 (7개 테스트 통과)
   - `lc-check/route.ts` & `lc-check/route.test.ts`: 16384바이트 제한, save 쿼리 파라미터 5종 분기 검증 (6개 테스트 통과)
6. **다중 테넌트 격리 (`src/app/api/trade/documents/isolation.t5a.test.ts`)**:
   - 타사 문서/신용장 접근 시 404 차단, 타 지점 차단, 본문 branch_uid/company_code 변조 차단 (6개 테스트 통과)

## 3. 신규 오류 코드 (10종)
- `UNKNOWN_FIELD`: 400 '알 수 없는 칸입니다.'
- `VALUE_INVALID`: 400 '칸 값이 올바르지 않습니다.'
- `INVALID_LC`: 400 '신용장 입력값이 올바르지 않습니다.'
- `PRESENTATION_DATE_INVALID`: 400 '제시일 형식이 올바르지 않습니다.'
- `REV_CONFLICT`: 409 '다른 변경이 먼저 저장되었습니다. 새로 고친 뒤 다시 시도하세요.'
- `CONFIRM_BLOCKED`: 409 '확정할 수 없는 칸이 남아 있습니다.'
- `INPUT_CHANGED`: 409 '대조에 쓰인 서류가 바뀌었습니다. 다시 대조하세요.'
- `NOT_CONFIRMED`: 409 '확정된 서류만 조회할 수 있습니다.'
- `LC_EXISTS`: 409 '같은 번호의 신용장이 이미 있습니다.'
- `TRACKING_UNAVAILABLE`: 502 '화물 진행 조회를 지금 사용할 수 없습니다.'

## 4. 테스트 결과 요약
- **T-5a2 신규 작성 테스트 파일**: 7개 (46개 테스트 100% 통과)
- **T-5a 전체 (T-5a1 + T-5a2) 신규 테스트**: 16개 테스트 파일 (152개 테스트 통과)
- **무역 서류 전체 테스트**: 83개 테스트 파일, 569개 테스트 전체 통과
- **Line Guard**: 모든 신규 파일 200줄 이하 준수 (28개 기준선 유지)

## 5. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-5a2


 Test Files  83 passed (83)
      Tests  569 passed (569)
   Start at  18:43:46
   Duration  8.50s (transform 9.80s, setup 0ms, import 67.89s, tests 2.50s, environment 13ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
