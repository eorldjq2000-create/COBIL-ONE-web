# PROGRESS_FIXHR3

## 1. 전후 요약

### 변경 전
- **임의 문서 ID 생성**: 평가 기간 문서(`doc()`) 및 평가 문서(`doc()`)가 난수 ID로 생성됨.
- **동시 중복 생성 취약**: 중복 검사가 트랜잭션 외부 쿼리(`where`)로만 수행되어 동시 요청 시 중복 기간이 생성될 수 있음.
- **대량 생성 부분 실패 시 복구 불가**: 500건 초과 대상 시 첫 499건과 기간 문서만 원자적이고 나머지 배치는 별도 커밋됨. 중간 실패 시 일부 평가 문서만 존재하는 `OPEN` 기간이 남고, 재시도 시 409 충돌로 복구 불가능.

### 변경 후
- **결정론적 고정 ID 적용**:
  - 기간 문서 ID: `'p_' + createHash('sha256').update(`${company_code}|${name}|${start_date}|${end_date}`).digest('hex').slice(0, 24)`
  - 평가 문서 ID: `${periodId}_${empUid}_${deptObj.id}`
- **500건 초과 시 CREATING -> OPEN 멱등 재개 아키텍처**:
  - 대상 ≤ 499건: 단일 배치에 기간(`status: 'OPEN'`)과 평가 문서 전부 원자적 커밋 (커밋 1회).
  - 대상 > 499건:
    1. 첫 배치: 기간 문서 `status: 'CREATING'` + 평가 문서 499건 커밋
    2. 나머지 500건씩 배치 커밋
    3. 완료 후 기간 문서 `status: 'OPEN'`으로 업데이트
  - 중간 실패 시 `status: 'CREATING'`으로 남아 `getMboPeriods` 목록 조회에서 필터링되어 숨겨짐.
  - 동일 요청 재호출 시 `CREATING` 상태인 문서는 중복 검사를 통과하고 동일 ID로 덮어써서 안전하게 재개 완료.
- **옛 임의 ID 기간 호환**: 기존 난수 ID 기간에 대한 쿼리 기반 409 중복 검증 로직 유지.

---

## 2. 테스트 6건 목록 (`mboActions.behavior3.test.ts`)

1. `1. 평가 3건(<=499): 고정 periodId(p_ + 24자), status OPEN, commit 1회, 평가 doc ID 형식`
2. `2. 같은 입력 두 번째 호출 -> 409, 평가 문서 수 변화 0, commit 추가 0`
3. `3. 평가 600건(직원 600명 x 부서 1): commit 2회, 최종 status OPEN, 평가 문서 600개`
4. `4. 평가 600건에서 2번째 commit throw -> reject, 기간 status CREATING, getMboPeriods에 없음`
5. `5. 4 직후 같은 입력 재호출(throw 해제) -> success, status OPEN, 평가 문서 정확히 600개, 목록 노출`
6. `6. 옛 임의 ID 기간(같은 name/start/end, status OPEN)이 이미 있음 -> 409, 쓰기 0회`

---

## 3. verify 실행 결과 (끝 10줄)

```text
 Test Files  43 passed (43)
      Tests  316 passed (316)
   Start at  15:39:42
   Duration  6.91s (transform 4.19s, setup 0ms, import 73.92s, tests 1.09s, environment 8ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
