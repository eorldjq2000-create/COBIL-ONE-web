# MY-DB 기술 검수 결함 전면 수정 계획 (2026-08-18 감사 기반)

근거: `../docs/audit/2026-08-18-audit.md`, `../docs/audit/partial-2.md`, `../docs/audit/partial-3.md`, `../docs/audit/partial-4.md`
목표: 감사에서 발견된 P0/P1/P2 결함을 전부 수정하여 배포 가능 상태로 만든다.
원칙: AGENTS.md의 API-first, KST 규칙, 200줄 파일 원칙, 영향범위 확인 후 변경, 임의 로직 추가 금지를 반드시 지킬 것. 필드명/훅 리턴값을 바꾸기 전에 실제 사용처를 전부 grep해서 확인한 뒤 변경한다.

## P0 (즉시, 최우선)

1. **[TEN-01] 메신저 전송 BOLA 수정**
   - 파일: `src/app/api/collaboration/messenger/send/route.ts:34`
   - 현재: `const company_code = body.companyCode || body.docData?.company_code || userData.company_code || "";`
   - 수정: 인증된 사용자의 `userData.company_code`만 사용하고 body의 `companyCode`/`docData.company_code`는 무시한다. `userData.company_code`가 없으면 400 반환.

2. **[TEN-02] mrp-calculate 인증 부재 수정**
   - 파일: `src/app/api/production/mrp-calculate/route.ts`
   - 현재: 인증 검증 코드 자체가 없음.
   - 수정: 다른 인증된 라우트(예: `src/app/api/inventory/items/route.ts`)와 동일한 패턴으로 `verifyUser()`(`src/lib/api-auth.ts`)를 호출해 세션을 검증하고, body의 `company_code`가 세션의 `company_code`와 일치하는지 확인한다. 불일치 시 403.

3. **[SEC-02] VAT 암호화 키 하드코딩 폴백 제거**
   - 파일: `src/lib/finance/vatParser.ts:11`
   - 현재: `const ENCRYPTION_KEY = process.env.VAT_ENCRYPTION_SECRET || 'cobilone-vat-secret-key-32bytes!';`
   - 수정: 폴백 문자열 제거. `VAT_ENCRYPTION_SECRET`이 없으면 모듈 로드 시점 또는 `encryptSecret`/`decryptSecret` 호출 시점에 명확한 Error를 throw한다.

## P1

4. **[SEC-03] firestore.rules 정리**
   - 파일: `firestore.rules`
   - `system_config`가 12-14행과 552-559행 두 곳에 중복 선언되어 있음 — 하나로 통합.
   - 552-559행의 `request.auth.token.email == 'eorldjq2000@gmail.com'` 하드코딩 이메일 대신, 기존에 쓰이는 RBAC 커스텀 클레임(예: `request.auth.token.role == 'master'` 또는 이미 정의된 `isAdmin()`류 헬퍼 함수, 파일 내에서 실제 사용 중인 패턴을 먼저 확인 후 동일 패턴 적용)으로 교체.
   - `BranchCodes`(155-157행), `system_config`, `public_config`의 `allow read: if true` public read는 실제로 비로그인 상태에서 읽어야 하는 화면이 있는지 먼저 확인(`grep -r "BranchCodes" src/`)한 뒤, 필요 없으면 `isAuthenticated()`로 좁힌다.

5. **[SEC-06/OPS-01] firebase-admin.ts fail-open 제거**
   - 파일: `src/lib/firebase-admin.ts:40-46` (실제 라인은 파일 열어서 확인)
   - 현재: 자격증명 파싱 실패 시 `demo-project` 더미 앱으로 조용히 폴백.
   - 수정: 더미 앱 폴백 제거. `FIREBASE_PRIVATE_KEY`/`FIREBASE_CLIENT_EMAIL`이 없거나 `cert()` 초기화가 실패하면 명확한 Error를 throw해서 부팅/요청 시점에 즉시 실패하도록 한다.

6. **[TYPE-02] apiAuth.ts 무검증 캐스팅 수정**
   - 파일: `src/utils/apiAuth.ts:88` 부근
   - 현재: `const userData = userDoc.data() as AppUser;`
   - 수정: `AppUser`에 필요한 최소 필드(`role`, `rank`, `company_code` 등, 타입 정의 확인 후)가 실제로 존재하는지 런타임 체크를 추가하거나, 기존에 프로젝트에 zod 스키마가 있다면(`src/validators/`) 그것으로 파싱. 없으면 필드 존재 여부만 확인하는 가벼운 가드 함수 추가(새 라이브러리 추가 금지, 기존 zod 활용).

7. **[FS-02] Firestore 인덱스 추가**
   - 파일: `firestore.indexes.json`
   - `SystemLogs` 컬렉션에 `company_code`(ASC) + `created_at`(ASC) 컴포지트 인덱스 추가 (`src/app/api/cron/sweep-audit-logs/route.ts:35-38` 쿼리 대응).
   - `IdempotencyKeys` 컬렉션에 `status`(ASC) + `created_at`(ASC) 컴포지트 인덱스 추가 (`src/app/api/cron/sweep-ocr-jobs/route.ts:19-22` 쿼리 대응).

8. **[FS-03] portone webhook 배치 처리**
   - 파일: `src/app/api/portone/webhook/route.ts:39-88`
   - 현재: `payments` 문서 갱신과 `Users.subscription_end_date` 갱신이 순차 `await`로 실행됨.
   - 수정: `adminDb.batch()`로 두 쓰기를 하나의 배치로 묶어 원자성 보장.

9. **[REL-01] error.tsx/loading.tsx 보강**
   - 대상: `src/app/[lang]/dashboard/`, `finance/`, `hr/`, `orders/`, `production/`, `warehouse/`, `scm/` 등 주요 세그먼트
   - 기존 `src/app/[lang]/billing/error.tsx`를 템플릿으로 삼아, 위 세그먼트 각각에 `error.tsx`(client component, "use client")를 추가한다. 매 세그먼트마다 새로운 디자인을 만들지 말고 공용 에러 UI 컴포넌트를 하나 만들어 재사용한다(신규 파일 200줄 원칙 준수).

10. **[REL-02] 외부 fetch 타임아웃 추가**
    - 대상 예시: `src/app/api/external-apis/exchange-rate/route.ts:29`, `src/app/api/external-apis/nts/route.ts:25`, `src/app/api/external-apis/tracking/route.ts:145`, `src/app/api/portone/verify/route.ts:19`, `src/app/api/external-apis/business-check/route.ts:32`
    - 수정: `src/lib/`에 `fetchWithTimeout(url, options, timeoutMs = 10000)` 공용 헬퍼를 하나 추가하고(중복 구현 금지), 위 라우트들의 `fetch(` 호출을 이 헬퍼로 교체. `AbortController` 기반으로 구현.

11. **[REL-03] CRON_SECRET 변수명 통일**
    - 파일: `src/app/api/cron/inventory-snapshot/route.ts:8` (`CRON_SECRET_KEY` → `CRON_SECRET`), `src/app/api/cron/outbox-relay/route.ts:13` (`CRON_SECRET_TOKEN` → `CRON_SECRET`)
    - 나머지 7개 크론 라우트와 동일하게 `process.env.CRON_SECRET`으로 통일.

12. **[REL-04] 크론 스케줄/디스패처 로직 정합화**
    - 파일: `vercel.json`, `src/app/api/cron/hourly-dispatcher/route.ts`, `src/app/api/cron/minutely-dispatcher/route.ts`
    - 현재: `hourly-dispatcher`가 하루 1회(18:00 UTC = KST 03:00)만 트리거되는데 내부 분기는 KST 2/18/23시 기준이라 하위 작업이 실행 안 됨.
    - 수정 방향(택1, 실제 운영 의도를 알 수 없으므로 가장 단순한 방향으로): `vercel.json`에 세 스케줄을 각각의 실제 필요 시각(KST 02:00, 18:00, 23:00 → UTC 17:00 전날, 09:00, 14:00)에 맞춰 개별 cron 엔트리로 등록하고, `hourly-dispatcher`의 시각 분기 로직은 제거(불필요해짐). `minutely-dispatcher`도 실제 운영 주기가 필요하면 Vercel cron 최소 단위(분 단위 미지원, 최소 1분 간격 아님 — Vercel은 최소 1분 지원하므로 필요시 `* * * * *`로 변경).

13. **[TEST-01] 커버리지 설정 및 테넌트 격리 테스트**
    - 파일: `vitest.config.mts`
    - `coverage.all: true`, `coverage.include: ['src/**/*.{ts,tsx}']` 추가해 실제 전체 커버리지를 측정하도록 한다.
    - `src/app/api/collaboration/messenger/send/route.test.ts` 신규 작성: 인증된 사용자의 company_code와 다른 company_code를 body로 보냈을 때 무시되고 세션 값이 사용되는지 검증(위 1번 수정의 회귀 테스트).

14. **[I18N-01] 번역 키 365건 등록**
    - `node scripts/check_i18n.js` 실행 결과로 나오는 365개 누락 키를 `src/locales/ko.json`에 실제 표시 문구로 등록. 자동화 스크립트가 이미 있으므로(`scripts/check_i18n.js`) 그 출력 리스트를 그대로 사용해 일괄 추가.

15. **[I18N-02] 폼 label 연결**
    - 대상: `src/app/login/page.tsx`, `src/app/signup/page.tsx` 등 `<label>`이 `<input>`과 형제로만 존재하는 곳
    - `htmlFor`/`id` 쌍을 추가. 전수 84건을 다 고치되, 반복 패턴이면 공용 `FormField` 컴포넌트로 통합할지 여부는 기존 컴포넌트 구조를 먼저 확인 후 판단(무리한 리팩터링 금지, label-input 연결만 최소로 고친다).

16. **[OPS-02] .env.example 갱신**
    - 파일: `.env.example`
    - `grep -rE "process\.env\.[A-Z_]+" src --include="*.ts" --include="*.tsx" -o`로 실사용 변수 54개를 뽑아 누락된 변수들을 주석과 함께 추가(값은 비워두거나 placeholder).

## P2 (여유 있으면 반영, 필수는 아님)

- **[TYPE-01]** `tsconfig.json`의 `strict`/`noImplicitAny`는 이번 스코프에서 전면 전환하지 않는다(리스크가 너무 큼). 대신 신규/수정 파일부터 `// @ts-strict-ready` 같은 마킹 없이, 이번에 손댄 파일들만이라도 `any`를 최소화한다.
- **[ARCH-03]** `src/lib/api-auth.ts` ↔ `src/services/auth.service.ts` 순환 참조: 이번 스코프에서는 손대지 않는다(리스크 대비 이득 낮음, 별도 리팩터링 과제로 남김).
- **[REL-05]** 빈 catch 블록(`src/app/api/scm/edi856/sftp/route.ts:112-114` 등): 최소한 `console.warn`으로 실패를 로그에 남기도록 수정.
- **[I18N-04]** KST 규칙 위반 3곳(`src/app/(crm)/settings/audit-logs/page.tsx:78`, `src/app/api/cron/hr-snapshot/route.ts:19`, `src/app/api/external-apis/weather/route.ts:59`): `src/services/hr.service.ts:12-22`의 기존 KST 오프셋 계산 패턴을 그대로 재사용해 수정.
- **[PERF-02]** `src/hooks/mydb-dashboard/useDashboardInventorySignals.ts`의 Items 컬렉션그룹 3중 구독: 첫 번째 구독(P-5, 전체 Items)에서 받은 데이터를 클라이언트에서 필터링하는 방식으로 통합하고 나머지 2개 `onSnapshot`은 제거.

## 작업 후 필수 검증
```
npx tsc --noEmit
npm run lint
npm run build
npm test -- --coverage
```
전부 통과 확인 후 완료 보고. 미해결 항목이나 발견한 리스크는 반드시 보고할 것 — 임의로 "완료"라고 넘어가지 말 것.
