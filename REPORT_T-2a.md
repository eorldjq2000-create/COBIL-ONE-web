# REPORT_T-2a: 무역서류 신용장 대조 및 UCP 날짜 순수 함수

## 1. 개요 및 수정 파일 목록 (owns 대조)
- **작업 목적**: T-2a 신용장 대조 순수 함수(`compareWithLc` — 규칙 8개 + 분할선적)와 UCP 날짜 함수(`ucpDates` — 은행 5영업일 경과, 제시기간 마감 이월, Stale B/L, KST 순수 함수) 구현 및 검증.
- **수정/생성 파일 목록** (owns 범위 100% 일치):
  - `src/lib/trade/ucpDates.ts` (133줄, 신규)
  - `src/lib/trade/ucpDates.test.ts` (124줄, 신규, 15개 테스트 통과)
  - `src/lib/trade/compareWithLc.ts` (191줄, 신규)
  - `src/lib/trade/compareWithLc.test.ts` (172줄, 신규, 22개 테스트 통과)
  - `REPORT_T-2a.md` (신규)

## 2. §8-9 불일치 시나리오 20종 및 분할선적 3종 검증 목록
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

## 3. verify 실행 결과 (exit code: 0)
실행 명령:
`node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/trade && npx vitest run src/lib/trade && node scripts/harness/line-guard.mjs && node -e "const fs=require('fs');for(const f of ['src/lib/trade/ucpDates.ts','src/lib/trade/compareWithLc.ts']){const s=fs.readFileSync(f,'utf8');if(/firebase|process\.env|Date\.now\(\)|new Date\(\)|toISOString|getDay\(|getDate\(|typeof [^ ]+ === 'function'|fetch\(|합격|적합|PASS|COMPLIANT|영구|상실/.test(s)){console.error('금지 패턴',f);process.exit(1)}}console.log('OK')"`

### verify 출력 끝 10줄
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-2a

 Test Files  10 passed (10)
      Tests  95 passed (95)
   Start at  08:24:36
   Duration  468ms (transform 569ms, setup 0ms, import 863ms, tests 92ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 미수행 및 범위 밖 항목
- 처리하지 못한 항목: 없음 (PLAN.md 의 T-2a 명세 100% 이행)
- 범위 밖이라 안 고친 것: `useTradeLcInfo.ts`, `UcpCompliancePanel.tsx`, `docOcr.ts` 등 (T-2b, T-8 계획에 따라 유지)
