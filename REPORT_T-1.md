# REPORT_T-1: 무역서류 검증 순수 함수 (Attempt 2)

## 1. 수정한 파일 목록 (owns 대조)
모든 변경 파일은 `owns` 목록 내에 엄격히 제한되었습니다.

- `src/lib/trade/tradeDates.ts` (attempt 2: today 필수 문자열, 31일 한도, 발행일 < 선적일 FAILED_CHECK)
- `src/lib/trade/tradeDates.test.ts` (31일 한도 및 발행일/선적일 순서 테스트 갱신)
- `src/lib/trade/tradeAmounts.ts` (attempt 2: 허용 단위 한정, 소수점 쉼표/공백 UNCERTAIN, 송장 총액 빈값/0 FAILED_CHECK, KRW 소수 금지)
- `src/lib/trade/tradeAmounts.test.ts` (허용 단위, 유럽식 포맷, 빈값/0 총액 테스트 보강)
- `src/lib/trade/extractResponseGuard.ts` (attempt 2: 256KB 바이트 체크, 반복문 깊이 <= 4, 필수 스키마 및 모르는 키 FAILED, 길이 한도, 닫히지 않은 태그 정제)
- `src/lib/trade/extractResponseGuard.test.ts` (256KB, depth 4, 필수 스키마 테스트 갱신)
- `src/lib/trade/validateTradeFields.ts` (attempt 2: today/trust 필수, 토큰 경계 근거 검사, 빈값 UNCERTAIN/MISSING, 발행일 < 선적일 검사, 200줄 이하)
- `src/lib/trade/validateTradeFields.test.ts` (attempt 2 옵션 및 assertion 갱신)
- `src/lib/trade/review2.test.ts` (새 파일: attempt 2 적대 검수 14개 시나리오 전수 검증)

## 2. Verify 명령 실제 실행 결과 및 Exit Code
실행 명령:
`npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/trade && npx vitest run src/lib/trade && node scripts/harness/line-guard.mjs && node -e "const fs=require('fs');const d='src/lib/trade/';for(const f of fs.readdirSync(d).filter(x=>x.endsWith('.ts')&&!x.includes('.test.'))){const s=fs.readFileSync(d+f,'utf8');if(/firebase|process.env|Date.now()|new Date()|typeof [^ ]+ === 'function'|fetch(/.test(s)){console.error('순수 함수 위반',f);process.exit(1)}}const t=JSON.parse(fs.readFileSync(d+'fieldTrust.json','utf8'));const vals=JSON.stringify(t).match(/[0-9.]+/g)||[];if(vals.some(v=>Number(v)>0&&Number(v)<1)){console.error('fieldTrust 초기값은 전부 0');process.exit(1)}console.log('OK')"`

- Exit Code: **0**

실제 출력 (끝 10줄):
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-1

 Test Files  8 passed (8)
      Tests  58 passed (58)
   Start at  08:12:12
   Duration  490ms (transform 370ms, setup 0ms, import 657ms, tests 79ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 3. Attempt 2 적대 검수 반영 내역
1. **A (validateTradeFields)**: `today`와 `trust` 필수 인자화. 표에 없는 칸 또는 값이 숫자가 아니면 정확도 0(UNCERTAIN). 빈 값(공백 포함)은 UNCERTAIN(필수 칸이면 FAILED_CHECK MISSING). 토큰 경계 검사로 '1' vs '120 CTNS' 불일치 및 '120' 일치 처리.
2. **B (날짜 순서)**: B/L 발행일 < 선적일이면 FAILED_CHECK, 발행일 >= 선적일은 정상 처리.
3. **C (tradeDates)**: `today`를 필수 'YYYY-MM-DD' 문자열로 받아 Date 객체/로컬 시간대 사용 원천 차단. 미래 허용 한도 31일(초과 시 FAILED_CHECK).
4. **D (tradeAmounts)**: 단위 허용 목록(`KG`, `KGS`, `KGM`, `LB`, `LBS`) 외 UNCERTAIN 처리. 소수점 쉼표(`12.345,6`) 및 숫자 사이 공백 UNCERTAIN 처리. 송장 총액 빈 값 및 0은 FAILED_CHECK 처리. KRW 줄 금액 소수 금지.
5. **E (extractResponseGuard)**: 크기를 `Buffer.byteLength`로 계산하여 256KB 초과 시 FAILED. 명시적 스택 기반 반복문으로 깊이 측정(깊이 > 4 즉시 중단 FAILED, 예외 없음). 필수 `schema` 인자 및 모르는 키 거부. 칸 값 > 500자, 근거 > 120자, lines > 100 초과 시 FAILED. 닫히지 않은 HTML 태그(`<img src=x onerror=...`)까지 정제하여 `<` 문자 원천 제거.
6. **F (review2.test.ts)**: 적대 검수 14개 핵심 케이스 작성 및 100% 통과 확인.

## 4. 처리하지 못한 항목
- 없음 (모든 계획 및 attempt 2 요구사항 100% 이행)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
