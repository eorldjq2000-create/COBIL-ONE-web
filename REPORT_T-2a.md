# REPORT_T-2a: 무역서류 신용장 대조 및 UCP 날짜 순수 함수 (Attempt 2)

## 1. 개요 및 수정 파일 목록 (owns 대조)
- **작업 목적**: T-2a 신용장 대조 순수 함수(`compareWithLc`)와 UCP 날짜 함수(`ucpDates`) 구현 및 Attempt 2 검수 반영(날짜 실재 검사, 금액 한도 정수 내림, 통화 최소단위 검증, review2 회귀 시험 추가).
- **수정/생성 파일 목록** (owns 범위 100% 일치):
  - `src/lib/trade/ucpDates.ts` (133줄, parseYmd export)
  - `src/lib/trade/ucpDates.test.ts` (124줄, 15개 테스트 통과)
  - `src/lib/trade/compareWithLc.ts` (195줄, 200줄 이하 준수)
  - `src/lib/trade/compareWithLc.test.ts` (172줄, 22개 테스트 통과)
  - `src/lib/trade/compareWithLc.review2.test.ts` (102줄, 신규 7개 검수/회귀 테스트 통과)
  - `REPORT_T-2a.md` (갱신)

## 2. Attempt 2 검수 요구사항 반영 상세
1. **A 날짜 실재 검증 (`parseYmd` 적용)**:
   - `ucpDates.ts`의 `parseYmd`를 export하여 `compareWithLc.ts`의 선적일(`on_board_date`), 최종 선적일(`latest_shipment_date`), 제시일(`presentation_date`), 오늘(`today_kst`) 모든 날짜 입력에 적용.
   - 달력에 없는 날짜('2026-02-30')나 형식 오류('abc') 입력 시 MATCH·CANDIDATE 없이 반드시 `UNVERIFIABLE` ("날짜 확인 불가") 처리.
2. **B 금액 정수 비교 및 한도 내림 (`parseMinor`, `Math.floor`)**:
   - 통화 규칙(KRW/JPY: 0자리, USD 등: 2자리)에 따라 신용장/송장 금액을 minor unit 정수로 변환.
   - 송장 금액이 최소단위보다 잘게 쓰인 경우 (예: USD 1.0001) `UNVERIFIABLE` ("금액 자릿수 확인 필요") 반환.
   - 한도는 `limit = Math.floor((lc_minor * (10000 + tolerance_bp)) / 10000)` 정수 내림 계산 (`Math.round` 제거로 초과분 오판정 방어).
3. **C review2 시험 7개 시나리오 전원 통과**:
   - 선적일 `2026-02-30` → `UNVERIFIABLE`
   - 제시일 `2026-02-30` → `UNVERIFIABLE`
   - 제시일 `abc` → `UNVERIFIABLE`
   - LC 1.00 + 0% + 송장 1.0001 → `UNVERIFIABLE` ("금액 자릿수 확인 필요")
   - LC 1.00 + 5.6% (한도 1.05) → 송장 1.06 `CANDIDATE`, 1.05 `MATCH`
   - LC 100000.00 + 5% → 105000.00 `MATCH`, 105000.01 `CANDIDATE` (회귀)
   - KRW 10,000,000 + 5% → 10,500,000 `MATCH`, 10,500,001 `CANDIDATE` (회귀)

## 3. §8-9 불일치 시나리오 20종 및 분할선적 3종 검증 목록
1. **시나리오 1**: 선적항 다름 → `CANDIDATE`
2. **시나리오 2**: 선적항 별칭 같음 (PUSAN vs KRPUS) → `MATCH`
3. **시나리오 3**: 선적항 코드화 불가 → `UNVERIFIABLE`
4. **시나리오 4**: 양륙항 다름 → `CANDIDATE`
5. **시나리오 5**: 양륙항 별칭 같음 (SHANGHAI vs CNSHA) → `MATCH`
6. **시나리오 6**: 양륙항 코드화 불가 → `UNVERIFIABLE`
7. **시나리오 7**: 선적일 = 최종 선적일 → `MATCH`
8. **시나리오 8**: 선적일 하루 뒤 → `CANDIDATE`
9. **시나리오 9**: 제시기간 21일째 → `MATCH`
10. **시나리오 10**: 제시기간 22일째 → `CANDIDATE`
11. **시나리오 11**: 신용장 제시기간 10일 설정 (10일째 `MATCH`, 11일째 `CANDIDATE`)
12. **시나리오 12**: 5영업일 경계 (주말·공휴일 포함: 5영업일 `MATCH`, 6영업일 `CANDIDATE`)
13. **시나리오 13**: Stale B/L (오늘 기준: 잔여일 `MATCH`, 경과 시 `CANDIDATE`)
14. **시나리오 14**: 최대 중량 없음 → `UNVERIFIABLE`
15. **시나리오 15**: 최대 중량 초과 → `CANDIDATE`
16. **시나리오 16**: 최대 중량 같음 → `MATCH`
17. **시나리오 17**: 금액 허용오차 5% 경계 안 → `MATCH`
18. **시나리오 18**: 금액 허용오차 5% 경계 밖 → `CANDIDATE`
19. **시나리오 19**: 통화 다름 → `CANDIDATE`
20. **시나리오 20**: 송장 신용장 번호 다름 (`CANDIDATE`) 및 송장 번호 없음 (`UNVERIFIABLE`)
- **분할선적 #1**: `partial_shipment === 'PROHIBITED'` + 확정 B/L 2건 → `CANDIDATE` ("분할선적 금지 신용장에 B/L 2건")
- **분할선적 #2**: `partial_shipment === 'PROHIBITED'` + 확정 B/L 1건 → `UNVERIFIABLE` ("이 B/L 이 전량인지 서류만으로 알 수 없음")
- **분할선적 #3**: `partial_shipment === 'ALLOWED'` 또는 `null` → 항목 제외
- **단정어 방어**: 결과 객체를 JSON 문자열로 직렬화했을 때 "합격"·"적합"·"PASS"·"COMPLIANT" 0건 검증 완료.

## 4. verify 실행 결과 (exit code: 0)
실행 명령:
`node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/trade && npx vitest run src/lib/trade && node scripts/harness/line-guard.mjs && node -e "const fs=require('fs');for(const f of ['src/lib/trade/ucpDates.ts','src/lib/trade/compareWithLc.ts']){const s=fs.readFileSync(f,'utf8');if(/firebase|process\.env|Date\.now\(\)|new Date\(\)|toISOString|getDay\(|getDate\(|typeof [^ ]+ === 'function'|fetch\(|합격|적합|PASS|COMPLIANT|영구|상실/.test(s)){console.error('금지 패턴',f);process.exit(1)}}console.log('OK')"`

### verify 출력 끝 10줄
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-2a


 Test Files  11 passed (11)
      Tests  102 passed (102)
   Start at  08:34:49
   Duration  534ms (transform 723ms, setup 0ms, import 1.12s, tests 144ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 미수행 및 범위 밖 항목
- 처리하지 못한 항목: 없음 (PLAN.md 의 T-2a 및 attempt 2 명세 100% 이행)
- 범위 밖이라 안 고친 것: `useTradeLcInfo.ts`, `UcpCompliancePanel.tsx`, `docOcr.ts` 등 (T-2b, T-8 계획에 따라 유지)
