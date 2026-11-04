# REPORT — ADM-F8: AI 정책 편집 + 원자적 한도 검사

## 1. 수정 및 생성 파일 목록 (owns 대조)

### 고객 앱 (`src/`)
- `src/lib/ai/aiPolicy.ts` (신규 생성, 136줄): 전역 기본 AI 정책, 파싱 및 유효성 검사 헬퍼 (`getAiPolicy`, `validateAiInput`, `AiPolicyReadError`)
- `src/lib/ai/dailyCap.ts` (수정, 165줄): `AiUsage/{cc}_{uid}_{YYYYMMDD}` 문서 기반 Firestore 트랜잭션 예약 차감 및 정산(`settleDailyAiCap`, `rollbackDailyAiCap`), 정책 읽기 실패 시 429 `AI_POLICY_UNAVAILABLE` fail-closed 적용
- `src/lib/ai/dailyCap.test.ts` (수정, 178줄): 경계값, 0 무제한, 어제 사용분 제외, 정책 읽기 DB 에러 시 429 fail-closed 검증
- `src/lib/ai/dailyCap.concurrent.test.ts` (신규 생성, 151줄): strictTx 기반 10건 동시 요청 한도(50토큰) 초과 누수 0건 검증, 정산 및 롤백 검증
- `src/app/api/ai/advanced/route.ts` (수정, 163줄): 정책 조회, 입력 길이 상한(413 `AI_INPUT_TOO_LONG`) 및 허용 모델(403 `AI_MODEL_NOT_ALLOWED`) 검사, 일일 한도 원자적 검사 연동
- `src/app/api/summarize/route.ts` (수정, 148줄): contents 텍스트 길이 상한 검사, 허용 모델 검사, 일일 한도 원자적 검사, `err.message` 제거 (에러 누출 방지)
- `src/app/api/ai/scrape/route.ts` (수정, 115줄): URL 길이 상한 검사, 허용 모델 검사, SSRF 보호 유지

### 관리자 앱 (`apps/admin/`)
- `apps/admin/src/app/api/admin/companies/[code]/ai-policy/route.ts` (신규 생성, 144줄): 회사별 AI 정책 조회/수정 API (Zod 검증, `AdminLogs` 감사로그, 레이트리밋)
- `apps/admin/src/app/api/admin/companies/[code]/ai-policy/route.test.ts` (신규 생성, 170줄): GET/PUT 단위 테스트 (정상, 404, 400, 429, 감사로그)
- `apps/admin/src/app/api/admin/ai-policy-defaults/route.ts` (신규 생성, 110줄): 전역 AI 정책 기본값 조회/수정 API (최고관리자 403 가드, Zod 검증, 감사로그, 레이트리밋)
- `apps/admin/src/app/api/admin/ai-policy-defaults/route.test.ts` (신규 생성, 174줄): GET/PUT 단위 테스트 (일반관리자 403 거부, 최고관리자 성공, 400, 429)
- `apps/admin/src/components/companies/CompanyAiPolicyCard.tsx` (신규 생성, 165줄): 독립 AI 정책 카드 컴포넌트 (일일/월간 한도, 입력 상한, 허용 모델 체크박스, 오늘 사용량 표시)

모든 `.ts`, `.tsx` 파일 줄 수 `<= 199`줄 엄격 준수 완료.

---

## 2. 검증 (Targeted Verification) 결과

### Gate 1: 고객 앱 vitest
명령: `npx.cmd vitest run src/lib/ai src/app/api/ai src/app/api/summarize`
- 결과: **Exit 0**
- 통과: 16 Test Files, 92 Tests (0 failed)
```
 Test Files  16 passed (16)
      Tests  92 passed (92)
   Start at  19:43:18
   Duration  3.02s (transform 1.94s, setup 0ms, import 22.98s, tests 714ms, environment 2ms)
```

### Gate 2: 관리자 앱 vitest
명령: `npx.cmd vitest run "src/app/api/admin/companies/[code]/ai-policy" src/app/api/admin/ai-policy-defaults`
- 결과: **Exit 0**
- 통과: 2 Test Files, 12 Tests (0 failed)
```
 Test Files  2 passed (2)
      Tests  12 passed (12)
   Start at  19:43:30
   Duration  462ms (transform 83ms, setup 0ms, import 464ms, tests 32ms, environment 0ms)
```

### Gate 3: 관리자 앱 ESLint
명령: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/api/admin/companies/[code]/ai-policy" src/app/api/admin/ai-policy-defaults src/components/companies/CompanyAiPolicyCard.tsx`
- 결과: **Exit 0** (0 warnings, 0 errors)

---

## 3. 품질 및 보안 가드 검증

1. **UTF-8 BOM 및 `₩` 문자**: 0건
2. **KST 가드**: `.tsx` 내 타임존 누락 `.toLocaleString()` 0건 (모두 `new Intl.NumberFormat('ko-KR')` 사용)
3. **에러 누출 가드**: 라우트 파일 내 `err.message` / `error.message` 접근 0건
4. **엄격 동시성 검증**: `strictTx` 하에서 동시 10건 요청 시 5건 허용, 5건 거부로 한도(50) 초과 누수 0건 실증

---

## 4. 규칙 및 인덱스 변경 목록
- `firestore.rules`: 변경 없음 (고객앱/어드민 백엔드 Admin SDK 경유 처리)
- `firestore.indexes.json`: 변경 없음

---

## 5. 못 한 항목 및 범위 밖 발견 사항
- 못 한 항목: 없음 (모든 요구사항 100% 충족)
- 범위 밖 발견 사항: 기존 워크스페이스에 이전 계약(ADM-F0, ADM-F1, ADM-F2 등) 작업물들이 존재함을 확인하였으며, owns 밖의 기존 파일은 일절 수정하지 않고 독립 컴포넌트(`CompanyAiPolicyCard.tsx`)로 격리 구현함.
