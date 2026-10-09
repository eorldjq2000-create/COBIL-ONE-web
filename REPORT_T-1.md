# REPORT T-1 — 무역서류 검증 순수 함수

## 1. 개요 및 구현 내용
- **ISO 6346 컨테이너 번호 체크디지트 (`iso6346.ts`)**: 4문자+7숫자 규격, 소문자/공백/하이픈 정규화, 체크디지트 가중치 계산 및 10 -> 0 규칙 완벽 구현.
- **날짜 정규화 및 순서 검증 (`tradeDates.ts`)**: 영문 월/ISO/슬래시 표기 파싱, 월/일 모호 형식 `UNCERTAIN` 처리, 달력상 유효하지 않은 날짜 방어, 오늘 기준 미래 40일 초과 방어, 발행일 <= 선적일 순서 검증.
- **항구 별칭 및 UN/LOCODE (`portAliases.ts`)**: 주요 글로벌/국내 항구 별칭 30여 개 사전 매핑, 5자리 대문자 UN/LOCODE 형식 검사, 표 밖 항구명 `UNCERTAIN` 처리, 잘못된 코드 형식 `FAILED_CHECK` 방어.
- **중량 및 송장 금액 검증 (`tradeAmounts.ts`)**: 중량 단위 환산(LBS -> KG), 비양수/음수 괄호 표기 방어, 포장명세서 줄 합계 +/-0.5% 오차 경계 검사, ISO 4217 통화 정규화, KRW 소수점 차단, 줄 합계 vs 총액 1센트(1단위) 오차 허용 및 초과 차단, 유럽식 금액 표기 `UNCERTAIN` 처리.
- **무역 서류 칸 유효성 검사기 (`validateTradeFields.ts`)**: 서류별 필수 칸 누락 방어, 근거(evidence) 대소문자/공백 무시 포함 여부 검증, 도메인 검증 통합 및 신뢰표(`fieldTrust`) 0.95 미만 `UNCERTAIN` 강등 규칙 적용.
- **Upstage 재시도 결과 비교 (`retryCompare.ts`)**: 재시도 실패 시 원상태 유지, 체크디지트 실패 시 `FAILED_CHECK` 유지, 일치 시 `OK` (source: `gemini+upstage`), 불일치 시 `UNCERTAIN` + 후보 2개 보관.
- **AI 응답 방어 (`extractResponseGuard.ts`)**: 300KB 초과 방어, 중첩 깊이 6 이상 방어, 잘린 JSON 방어, 스키마 밖 키 제거/거부, `<script>` 및 HTML 태그/제어문자 정제, 모델 응답의 status/source 및 프롬프트 인젝션 무력화.
- **신뢰표 초기값 (`fieldTrust.json`)**: 서류 종류별 전 칸 정확도 0 초기화.

## 2. 수정한 파일 목록 (owns 대조)
- `src/lib/trade/iso6346.ts`
- `src/lib/trade/iso6346.test.ts`
- `src/lib/trade/tradeDates.ts`
- `src/lib/trade/tradeDates.test.ts`
- `src/lib/trade/portAliases.ts`
- `src/lib/trade/portAliases.test.ts`
- `src/lib/trade/tradeAmounts.ts`
- `src/lib/trade/tradeAmounts.test.ts`
- `src/lib/trade/validateTradeFields.ts`
- `src/lib/trade/validateTradeFields.test.ts`
- `src/lib/trade/retryCompare.ts`
- `src/lib/trade/retryCompare.test.ts`
- `src/lib/trade/extractResponseGuard.ts`
- `src/lib/trade/extractResponseGuard.test.ts`
- `src/lib/trade/fieldTrust.json`
- `REPORT_T-1.md`
(owns 외 파일 수정 0건)

## 3. verify 실행 결과 (exit code: 0)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-1

 Test Files  7 passed (7)
      Tests  43 passed (43)
   Start at  07:53:41
   Duration  406ms (transform 497ms, setup 0ms, import 746ms, tests 40ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 미처리 항목
- 없음 (계획된 10개 항목 전체 100% 이행)

## 5. 범위 밖 발견 사항
- 없음
