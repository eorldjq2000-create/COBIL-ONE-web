# E-2 — EDI 상태 전이·대응표 연결·릴레이 HMAC 서명·비밀값 암호화 구현 보고서

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/scm/edi/partnerStatus.ts` (신규, 107줄)
- `src/lib/scm/edi/partnerStatus.test.ts` (신규, 164줄)
- `src/lib/scm/edi/linkLines.ts` (신규, 135줄)
- `src/lib/scm/edi/linkLines.test.ts` (신규, 127줄)
- `src/lib/scm/edi/relayHmac.ts` (신규, 193줄)
- `src/lib/scm/edi/relayHmac.test.ts` (신규, 153줄)
- `src/lib/scm/edi/relayHmac.vectors.json` (신규, 100줄)
- `src/lib/scm/edi/ediSecret.ts` (신규, 95줄)
- `src/lib/scm/edi/ediSecret.test.ts` (신규, 130줄)
- `REPORT_E-2.md` (신규)

> owns 파일 10개 전원 일치, owns 밖 수정 0건, 전체 파일 200줄 이하, BOM 없음.

## 2. 작업 구현 요약
1. `partnerStatus.ts`: 16개 상태-액션 조합 중 6개 허용 전이 (`SETUP:TO_TEST`, `TEST:GO_LIVE`, `LIVE:PAUSE`, `PAUSED:RESUME`, `LIVE:TO_TEST`, `PAUSED:TO_TEST`), 차단 사유 `SETUP_FEE_UNPAID`, `VAN_NOT_CONNECTED`, `TEST_REQUIRED` 구현.
2. `linkLines.ts`: 4가지 매칭 상태 (`OK`, `UNMAPPED`, `INACTIVE`, 품목 삭제 시 `UNMAPPED`) 순수 함수 구현 및 다양한 컬렉션 입력 지원.
3. `relayHmac.ts`: 정규 문자열 `timestamp.nonce.sha256hex(body)` 단일 규격, 시각 ±5분 검증, nonce 변조 거부(401), nonce 재사용 거부(401), 상수시간 비교(`timingSafeEqual`) 구현.
4. `relayHmac.vectors.json`: 공통 5개 벡터 (정상, 본문 변조, timestamp 변조, nonce 변조, nonce 재사용) 작성.
5. `ediSecret.ts`: AES-256-GCM 봉투 포맷 (`v1:iv:tag:ciphertext`), 32바이트 base64 키 검증, 12바이트 IV, 16바이트 tag, 변조 및 잘못된 키 거부, 평문 대체 경로 금지.

## 3. verify 명령 실행 결과 (exit code: 0)

```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-2

 Test Files  4 passed (4)
      Tests  30 passed (30)
   Start at  03:45:02
   Duration  306ms (transform 165ms, setup 0ms, import 244ms, tests 30ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 처리하지 못한 항목
- 없음 (전체 완료)

## 5. 작업 중 발견했으나 고치지 않은 것
- 없음
