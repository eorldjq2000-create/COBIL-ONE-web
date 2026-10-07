# REPORT_K2: AI 가버넌스 실제 동작 구현 (K2 AI-GOVERNANCE-REAL)

## 1. 작업 1~4 계획 대비 결과

| 작업 항목 | 계획 내용 | 실제 구현 및 결과 | 상태 |
|---|---|---|:---:|
| 1. 민감정보 자동 마스킹 (`maskSensitiveText`) | 주민·카드·계좌 패턴 전역 치환, 전화·날짜·사업자번호 및 긴 숫자열 부분 제외 | `src/lib/security/maskSensitiveText.ts` 신규 구현<br>`maskSensitiveText.test.ts` 15개 변형 단위 테스트 전수 통과 | 통과 |
| 2. 일일 AI 토큰 한도 검사 (`dailyCap`) | `Companies/{cc}/Settings/ai_policy.daily_token_cap_per_user` (기본 1,000, 0=무제한, 음수=1,000)<br>당월 당일(KST 00:00:00 이후) 사용량 합산 비교, 실패 시 Fail-Open | `src/lib/ai/dailyCap.ts` 신규 구현<br>`dailyCap.test.ts` 8개 경계/실패 단위 테스트 전수 통과 | 통과 |
| 3. 라우트 적용 (`advanced`, `summarize`) | AI 호출 전 한도 검사 (초과 시 429 DAILY_AI_CAP, 모델 및 토큰차감 0회)<br>모델 입력 prompt/systemPrompt/contents 텍스트 자동 마스킹 | `src/app/api/ai/advanced/route.ts`<br>`src/app/api/summarize/route.ts` 적용 완료<br>신규 거버넌스 테스트 2개 파일 6개 테스트 통과, 기존 테스트 14개 전원 통과 | 통과 |
| 4. 설정 화면 및 다국어 최적화 | 문구 실제 동작과 일치화 (`AiGovernanceAccordionSection.tsx`), `t()` 적용 및 4개 언어 사전 키 등록 | `AiGovernanceAccordionSection.tsx` 하드코딩 제거 및 `t()` 적용<br>`ko.json`, `en.json`, `ja.json`, `zh.json` 키 등록<br>`npm run check-i18n` 통과 | 통과 |

## 2. 마스킹 변형 입력별 입력→출력 표

| 변형 항목 | 입력 문자열 | 출력 문자열 | 결과 |
|---|---|---|:---:|
| 주민 (하이픈 있음) | `담당자 주민번호는 900101-1234567 입니다.` | `담당자 주민번호는 900101-1****** 입니다.` | 일치 |
| 주민 (하이픈 없음) | `주민번호 9001011234567 를 입력했습니다.` | `주민번호 900101-1****** 를 입력했습니다.` | 일치 |
| 주민 2건 (한 문장) | `대표 900101-1234567 및 이사 950505-2345678 정보` | `대표 900101-1****** 및 이사 950505-2****** 정보` | 일치 |
| 카드 (하이픈 구분) | `법인카드 1234-5678-9012-3456 결제 건` | `법인카드 1234-****-****-3456 결제 건` | 일치 |
| 카드 (공백 구분) | `카드번호 1234 5678 9012 3456 로 승인 요청` | `카드번호 1234-****-****-3456 로 승인 요청` | 일치 |
| 카드 (붙임 16자리) | `카드번호 1234567890123456 등록` | `카드번호 1234-****-****-3456 등록` | 일치 |
| 계좌 (3덩어리) | `급여 계좌는 신한 110-123-456789 입니다.` | `급여 계좌는 신한 ***-***-456789 입니다.` | 일치 |
| 계좌 (4덩어리) | `농협 계좌 123-45-6789-01 입금 확인` | `농협 계좌 ***-**-****-01 입금 확인` | 일치 |
| 전화 (010 미치환) | `휴대폰 번호는 010-1234-5678 로 연락 바랍니다.` | `휴대폰 번호는 010-1234-5678 로 연락 바랍니다.` | 일치 |
| 전화 (02 미치환) | `서울 본사 02-123-4567 및 02-1234-5678 전화` | `서울 본사 02-123-4567 및 02-1234-5678 전화` | 일치 |
| 날짜 (미치환) | `기준일자는 2026-10-07 입니다.` | `기준일자는 2026-10-07 입니다.` | 일치 |
| 사업자번호 (미치환) | `사업자등록번호는 123-45-67890 입니다.` | `사업자등록번호는 123-45-67890 입니다.` | 일치 |
| 20자리 숫자 부분 (미치환) | `시리얼 넘버: 12345678901234567890` | `시리얼 넘버: 12345678901234567890` | 일치 |
| 빈 문자열 | `""` | `""` | 일치 |
| 숫자 없는 문장 | `안녕하세요. AI 어시스턴트입니다.` | `안녕하세요. AI 어시스턴트입니다.` | 일치 |

## 3. verify 끝 10줄

```
[i18n-checker] Currently registered translation keys count: 6754
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (36) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (96) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (666) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
