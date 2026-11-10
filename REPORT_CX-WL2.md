# CX-WL2 구현 보고서

- 계약: `PLAN.md` (attempt 1), 작업 브랜치 `rebuild/cx-wl2`.
- 날짜: 2026-11-10 KST. 검증 종료 전 상태: 구현 후 전체 검증 진행 중.
- 기존 작업 이어받음: `src/lib/legal/__tests__/sellerFixtures.ts`, `sellerConfig.test.ts`, `legalPages.test.ts`, `fixtures/defaultDocuments.json`.
- 기존 `_prod_batches/AGY-cx-wl2-1/`, `codex1.log`, `codex2.log`, `run1.log`는 수정하지 않았다. 비밀값을 피하려고 기존 실행 로그를 열지 않았다.
- 최종 변경 파일은 owns 안. 검증 부산물의 줄바꿈 원상복구는 아래에 기록. 하위 에이전트·커밋·push·배포 없음. UTF-8 BOM 없음. MFA 시크릿 조회·복호화 없음.

## 1. 계약 순서 및 사전 확인

1. `Get-Content -Encoding UTF8 PLAN.md`와 공통·프로젝트 규칙을 읽었다. 기존 격리 worktree임을 `git rev-parse --git-dir --git-common-dir`로 확인했다.
2. `A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md` §1.2·§1.7을 읽고 실제 소스와 비교했다. 옵시디언 COBIL-ONE 작업완료목록을 읽기 전용으로 참고했다.
3. Next.js 로컬 `node_modules/next/dist/docs/01-app/02-guides/environment-variables.md` 및 `01-getting-started/05-server-and-client-components.md`를 확인했다. 공개 환경변수는 정적 프로퍼티로 읽어야 클라이언트 빌드에 들어간다.
4. 기존 시험을 먼저 실행해 실패를 재현하고 구현했다. 기존 단언·fixture는 바꾸지 않았다.
5. 법령 MCP `search_law` → `get_law_text`로 아래 현행 조문을 조회했다. 원문 전체를 보고서에 복제하지 않고 항목과 구현 위치를 대조했다.

### 확정한 하드코딩 위치와 조치

| 대상 | 기존 위치 | 구현 |
|---|---|---|
| 사업자 정보·고객센터 | `src/lib/legal/businessInfo.ts:1` | 기존 타입·상수 export 유지, 공용 설정의 같은 객체를 참조 |
| DPA 수탁자·부속서 4·서비스명·방침 URL | `src/lib/legal/dpaText.ts:1` | 설정값을 템플릿에 직접 주입 |
| 가입 약관·방침 제목·CPO·권리행사 연락처·마케팅 | `src/components/PolicyModal.tsx:11` | 공용 설정 템플릿 사용 |
| 공개 이용약관 제목·목적·SLA | `src/components/legal/TermsContent.tsx:17` | 기존 번역 키를 유지하고 판매자 토큰 치환 |
| 환불정책 제목·목적·전화·이메일·운영시간 | `src/components/legal/RefundContent.tsx:17` | 기존 번역 키를 유지하고 판매자 토큰 치환 |
| 개인정보 페이지 | `src/components/legal/PrivacyContent.tsx:25` | 기존 POLICY_CONTENTS 소비 경로로 자동 반영, 파일 수정 없음 |

- 호출부 검색: `rg -l 'DPA_TEXT|BUSINESS_INFO|POLICY_CONTENTS|\bBusinessInfo\b' src apps scripts tests`.
- 사업자 상수 소비자: `Footer.tsx`, `landing-v2/sections/FinalCtaFooter.tsx`, `billing/PaymentConfirmationDoc.tsx`. 기존 객체 구조와 import 경로를 보존해 함께 반영된다.
- 정책 소비자: `src/app/[lang]/register/{components,hooks}/*`、`register-staff/{components,hooks}/*`、`settings/CompanyProfileSection.tsx`、`legal/PrivacyContent.tsx`와 기존 DPA 회귀시험. 별도 스키마·DB 변경 없음.
- 조사표의 `QuotationTemplate.tsx`, 어드민 공급자 정보, Footer 로고·저작권 문구는 owns 밖이다. 이 계약에서 수정하지 않았다.

## 2. 설정 계약

공용 객체: `src/config/legal.ts`의 `LEGAL_CONFIG`. 비밀값이나 서버 전용 환경변수는 읽지 않는다. 환경변수 변경은 재빌드 후 반영된다.

| NEXT_PUBLIC_SELLER_ 접미사 | 표시 위치 |
|---|---|
| COMPANY_NAME | 사업자 상호, 약관 회사, DPA 수탁자 |
| CEO_NAME | 대표자, DPA |
| BUSINESS_NUMBER | 사업자등록번호, DPA |
| MAIL_ORDER_REPORT_NUMBER | 통신판매업 신고번호 |
| ADDRESS | 사업장 주소, DPA |
| PHONE / EMAIL / OPERATING_HOURS | 고객센터, 환불 신청 안내 |
| CPO_NAME / CPO_TITLE / CPO_POSITION | 개인정보 보호책임자 성명·명칭·직책 |
| CPO_EMAIL / CPO_PHONE | 보호책임자 연락처, 권리행사 신청 |
| SERVICE_NAME / SERVICE_SHORT_NAME | 서비스 정식명·약칭 |
| PRIVACY_URL | DPA 고객사 게재 문안의 처리방침 주소 |

- 환경변수 `undefined`: 기존 화면 기본값을 유지한다. 명시적인 빈 문자열·공백·null: `미설정`. 바깥 공백만 제거하며 인코딩·대소문자·특수문자는 보존한다.
- SERVICE_NAME만 바꿔도 미지정 약칭은 새 정식명으로 이어진다. CPO는 대표자·고객센터와 독립적으로 설정한다.
- 기존 문서별 차이(처리방침 제목의 공백, DPA 축약 주소, 환불 안내 축약 운영시간)를 기본값에서 보존한다. 설정을 주면 해당 자리 모두 새 값을 쓴다.
- 기본 사업자 객체·문서 문자열·세 페이지 HTML을 기존 fixture와 완전 일치로 검증한다. fixture 재생성 없음.
- `sellerText.ts`는 기존 ko/en/ja/zh 번역 결과에서 판매자 자리만 한 번 치환한다. 콜백을 써서 설정 안의 `$&`, 기존 브랜드, 역따옴표를 다시 해석하지 않는다. React 텍스트 렌더링으로 HTML을 이스케이프한다.

## 3. 현행 법령 대조

조회일 2026-11-10. korean-law MCP 조회 성공. 현행과 시행예정본을 구분했다.

- 전자상거래 등에서의 소비자보호에 관한 법률: 법령ID `009318`, 검색 현행 MST `282793`, 시행일 2026-07-21. 제10조·보충 제13조 조회.
- 개인정보 보호법: 법령ID `011357`, 검색 현행 MST `283839`, 시행일 2026-09-11. 제30조·제31조 조회.
- 보충: 전자상거래법 시행령 제11조의4·시행규칙 제7조, 개인정보 보호법 시행령 제31조도 조회했다. 시행령 조문 응답은 조회일 시행 버전(2026-11-10)으로 안내되었다.
- 공식 링크: [전자상거래법 제10조](https://www.law.go.kr/법령/전자상거래등에서의소비자보호에관한법률/제10조), [개인정보 보호법 제30조](https://www.law.go.kr/법령/개인정보보호법/제30조), [제31조](https://www.law.go.kr/법령/개인정보보호법/제31조). 웹 직접 조회는 본문을 제공하지 않아 조문 근거는 MCP 응답을 사용했다.

| 근거 / 요구 사항 | 설정 또는 기존 본문 | 대조 결과 |
|---|---|---|
| 전자상거래법 §10①1: 상호·대표자 | businessInfo.companyName / ceoName → 두 푸터 | 표시 항목 있음 |
| §10①2: 사업장·불만처리 주소 | businessInfo.address → 두 푸터·DPA | 주소 자리 있음. 별도 불만처리 장소 존재 여부는 미확인 |
| §10①3: 전화·전자우편 | businessInfo.customerCenter → 두 푸터·환불 안내 | 표시 항목 있음 |
| §10①4: 사업자등록번호 | businessInfo.businessNumber → 두 푸터·DPA | 표시 항목 있음 |
| §10①5: 이용약관 | Footer 링크 및 TermsContent, PolicyModal | 약관 내용과 연결 존재 |
| §10①6·시행령 §11의4: 호스팅 제공자 상호 | 방침 제3조의 제공업체 안내, 두 푸터 | 초기 화면에 호스팅 제공자 상호 별도 표시 없음. 푸터는 owns 밖, 미수정 |
| §13①3: 통신판매 신고 확인 사항 | businessInfo.mailOrderReportNumber → 두 푸터 | 신고번호 자리 있음. 신고기관 별도 명칭 표시는 없음 |
| 시행규칙 §7②: 공정위 사업자정보 공개페이지 연결 | Footer.tsx / FinalCtaFooter.tsx | 기존 연결 없음. owns 밖, 미수정 |
| 개인정보법 §30①1·2: 처리 목적·보유 기간 | PolicyModal 방침 제1조 | 기존 본문 유지 |
| §30①3·4: 제3자 제공·위탁 | 방침 제3조 | 기존 본문 유지. 실제 처리 실태와의 일치 여부 미확인 |
| §30①3의2: 파기 절차·방법·법정 보존 | 방침 제1조·제4조 | 기존 본문 유지 |
| §30①3의3·4의2: 민감정보 공개·가명정보(해당 시) | 해당 처리 여부 | 미확인. 본문에 일반적인 공개·가명처리 안내는 없음 |
| §30①5: 권리·의무·행사 방법 | 방침 제6조, CPO_EMAIL | 신청 연락처도 같은 CPO 설정을 참조 |
| §30①6: CPO 또는 담당부서·연락처 | privacyOfficer → 방침 제8조 | 이름·이메일·전화 항목 있음, 빈 값도 숨기지 않음 |
| §30①7: 자동 수집 장치·거부 | 방침 제1조 3항 | 기존 쿠키 안내 유지 |
| §30①8·시행령 §31①: 처리 항목·국외 이전·안전조치 등 | 방침 제1·3·5조 | 기존 안내 유지. 적용 실태는 별도 확인 필요 |
| §30②·시행령 §31②: 지속 공개 | /[lang]/privacy → PrivacyContent | 기존 공개 페이지 소비 경로 유지 |
| §31①·②: CPO 지정·예외 시 대표자 | privacyOfficer는 독립 설정 | 표시 구조 제공. 실제 지정 및 예외 요건은 미확인 |
| §31③~⑩: 지정 절차·업무·독립성 | 조직의 실제 운영 사항 | 이 표시 변경으로 충족을 주장하지 않음 |

## 4. 보안 및 범위 점검

| 항목 | 근거 | 결과 |
|---|---|---|
| 인증·인가 | 변경 파일은 법무 표시·설정·시험뿐 | N/A — API·역할·지점 스코프 변경 없음 |
| DB 접근·원자성 | businessInfo.ts:1, dpaText.ts:1 | N/A — 조회·쓰기·트랜잭션 없음 |
| 비밀값·환경변수 | config/legal.ts:16 이하 | 공개 SELLER 변수만 정적 접근. 서버 키·시크릿 출력 없음 |
| 입력·HTML 주입 | sellerText.ts:26, legalPages.test.ts | HTML 이스케이프와 단일 치환 시험으로 확인 |
| 결제·금전 | RefundContent의 제목·서비스 소개·연락처 표시만 연결 | N/A — 결제·환불 기능·조건 삭제 없음 |
| 남용 방지 | 신규 폼·외부 송신 없음 | N/A |
| 전송·헤더 | 신규 API·fetch·메일·오류 보고 없음 | N/A |
| 의존성·빌드 | package.json·lockfile 미수정 | 최종 검증 절 참조. 전체 감사 성공을 추정하지 않음 |
| 개인정보·로그 | 설정값은 공개 고지 자리에서만 사용 | 신규 로그·외부 송신 없음. MFA 시크릿을 조회·복호화하지 않음 |

- 삭제 파일 0, 새 503/항상 throw 0, 기존 단언 삭제·완화 0, 제한시간 변경 0.
- 번역 회귀시험 첫 실행에서 넓은 검색식이 일곱 대상 외 두 문구를 더 선택했다. 검색식을 실제 일곱 문구로 한정했고, 기대 건수 7 및 완전 일치 단언은 유지했다.

## 5. 최종 검증

명령은 모두 포그라운드. PowerShell 실행정책 때문에 `npx`·`npm` 대신 같은 설치의 `npx.cmd`·`npm.cmd`를 사용한다.

- Postgres `127.0.0.1:5432`: TCP 연결 성공.
- 일반 Vitest 로더는 공유 node_modules/.vite-temp 쓰기에 EPERM. `--configLoader runner`는 같은 설정·시험을 메모리 로더로 실행하며 시험·단언·제한시간을 바꾸지 않는다.
- 선행 실패 재현: `npx.cmd vitest run src/lib/legal/__tests__ --configLoader runner`, exit 1.

```text
 Test Files  2 failed (2)
      Tests  16 failed | 2 passed (18)
```

- 구현 후 18개 기존 법무 시험: 동일 명령 exit 0.

```text
 Test Files  2 passed (2)
      Tests  18 passed (18)
```

전체 계약 검증과 harness 결과는 아래에 종료 코드·요약 원문을 추가한다.

- `npx.cmd tsc --noEmit`: exit 0, stdout/stderr 출력 없음.

### 전체 단위시험

- `npx.cmd vitest run --configLoader runner`: exit 0. 새 skip 추가 없음.

```text
 Test Files  2001 passed | 1 skipped (2002)
      Tests  12338 passed | 1 skipped (12339)
   Start at  03:13:07
   Duration  876.32s (transform 132.53s, setup 0ms, import 8372.14s, tests 147.24s, environment 95.52s)
```

### UI 시험

- `npx.cmd vitest run -c vitest.ui.config.mts --configLoader runner`: exit 0.

```text
 Test Files  84 passed (84)
      Tests  293 passed (293)
   Start at  03:25:30
   Duration  406.44s (transform 13.36s, setup 0ms, import 89.47s, tests 22.35s, environment 242.73s)
```

### 하네스 및 감사

- `$env:NODE_OPTIONS = '--max-old-space-size=8192'; npm.cmd run harness`: exit 1. 현재 `scripts/harness.mjs`의 gates 배열은 21개다. 건너뜀 허용·시험 제한시간 변경 없음.

```text
lint                 FAIL     38.5s
i18n                 PASS     14.4s
line-guard           PASS     15.0s
audit                PASS      9.1s
secret               PASS     15.3s
portal-auth-points   PASS     14.9s
kst-guard            PASS     10.8s
error-leak           PASS      8.8s
view-inline          PASS     14.2s
modal-portal         PASS     10.8s
route-params-guard   PASS      5.8s
firebase-ratchet     PASS     14.2s
direct-fetch-ratchet PASS     14.2s
client-secret        PASS     14.2s
typecheck            PASS     21.0s
typecheck:strict     PASS     45.1s
pg                   FAIL      1.1s
ui                   FAIL      1.0s
coverage             FAIL      1.0s
build                FAIL      2.9s
api-smoke            FAIL      0.0s
15/21 통과 (6 실패) — FAIL (총 소요시간: 72.4s)
```

- 별도 `npm.cmd audit --json` 확인: exit 1, info 0 / low 0 / moderate 39 / high 0 / critical 0. 하네스 audit 게이트 결과와 취약점 전체 0건은 다른 의미다. 의존성은 수정하지 않았다.
- lint: 0 errors, 35 warnings. `no-restricted-syntax` 경고 때문에 `--max-warnings=0`가 실패했다. 경고 위치는 전부 owns 밖이다.
- `scripts/harness.mjs:37`·`:38`·`:39`: 기본 Vitest 로더가 `node_modules/.vite-temp`에 쓰다가 EPERM. 현재 node_modules는 `A:/lanes/pgr6-ui0/node_modules`를 가리키는 접합점이다. 소스·시험 수정으로 우회하지 않았다.
- `scripts/harness.mjs:40`: `Could not find the Next.js package (next/package.json)`. Turbopack의 파일시스템 루트는 `A:/lanes/cx-wl2`, 의존성 실경로는 그 밖이다. 패키지 배치·빌드 루트 정비가 필요하며 owns 밖이다.
- `scripts/harness.mjs:205`: build 실패로 api-smoke 실행 차단. API smoke 성공을 주장하지 않는다.
- prebuild가 `src/data/landing/slotManifest.generated.ts`의 줄바꿈만 LF로 바꿨다. HEAD와 내용 동일을 확인한 뒤 기존 CRLF로 복원했고, 최종 diff에서 제외됨을 확인했다.

## 6. 실제 변경 파일

이번 실행: `src/config/legal.ts`(신설), `src/lib/legal/businessInfo.ts`, `src/lib/legal/dpaText.ts`, `src/lib/legal/sellerText.ts`(신설), `src/components/PolicyModal.tsx`, `src/components/legal/TermsContent.tsx`, `src/components/legal/RefundContent.tsx`, `src/lib/legal/__tests__/legalTranslations.test.ts`(신설), `REPORT_CX-WL2.md`(신설).

앞선 실행의 네 시험 산출물은 그대로 이어받았다: `src/lib/legal/__tests__/sellerFixtures.ts`, `sellerConfig.test.ts`, `legalPages.test.ts`, `fixtures/defaultDocuments.json`.

검사: `git diff --check` exit 0. 위 소스·시험·fixture·REPORT의 UTF-8 BOM 검사 모두 false. 소스 최장 `PolicyModal.tsx`는 198줄(끝 줄바꿈 포함)이다.
