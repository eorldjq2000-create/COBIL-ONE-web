---
intent: "PGR33-TU3 — 조사 보고서(ag-inv-tu/REPORT_AG-INV-TU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/settings/edi/page.tsx"
  - "src/components/SCM/edi/EdiPartnerList.tsx"
  - "src/components/SCM/edi/EdiPartnerDetail.tsx"
  - "src/components/SCM/edi/EdiPartnerCreateDialog.tsx"
  - "src/components/SCM/edi/EdiConnectionForm.tsx"
  - "src/components/SCM/edi/EdiSecretDialog.tsx"
  - "src/hooks/scm/useEdiPartners.ts"
  - "src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx"
  - "REPORT_PGR33-TU3.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 3: T-U3 — EDI 파트너 설정 및 연동/비밀값 화면 연결 계약
- **intent**: EDI 파트너 설정 화면을 v2 범용 자원 및 전용 자격증명 라우트로 전환
- **owns**:
  - `src/app/[lang]/settings/edi/page.tsx`
  - `src/components/SCM/edi/EdiPartnerList.tsx`
  - `src/components/SCM/edi/EdiPartnerDetail.tsx`
  - `src/components/SCM/edi/EdiPartnerCreateDialog.tsx`
  - `src/components/SCM/edi/EdiConnectionForm.tsx`
  - `src/components/SCM/edi/EdiSecretDialog.tsx`
  - `src/hooks/scm/useEdiPartners.ts`
  - `src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should create partner via /api/v2/r/edi-partners and save credentials via /api/v2/edi/partners/[id]/credentials`
  - 단언:
    - `expect(createRes.status).toBe(201)` (POST `/api/v2/r/edi-partners`)
    - `expect(secretRes.status).toBe(200)` (POST `/api/v2/edi/partners/${id}/credentials`)
    - `expect(secretRes.body.credential_set).toBe(true)`
- **서버가 "없음"이라 막히는 항목**:
  - T-S의 `POST /api/v2/edi/partners/[id]/test` 배포 전까지 실시간 연결 테스트 기능은 준비 중 알림 표시.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/orders/edi` | `src/components/SCM/edi/EdiInbox.tsx` | 훅 호출 · `src/hooks/scm/useEdiPartners.ts:24`<br>`src/hooks/scm/useEdiDocuments.ts:55`<br>`src/hooks/scm/useEdiOutbound.ts:47` | 범용 파트너: `/api/v2/r/edi-partners` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용 문서: `/api/v2/r/edi-documents` (**readOnly**)<br>전용 수신: `/api/v2/edi/documents/receive`<br>전용 발송: `/api/v2/edi/documents/[id]/send` | 탭 전환 및 자식 컴포넌트 액션 위임 | 레거시의존 |
  | `[lang]/settings/edi` | `src/app/[lang]/settings/edi/page.tsx` | 훅 호출 · `src/hooks/scm/useEdiPartners.ts:24`<br>권한 검사 · `src/components/PermissionGuard.tsx:99` | 범용 파트너: `/api/v2/r/edi-partners` (`src/app/api/v2/r/[resource]/route.ts:11`) | 파트너 생성, 수정, 상태전이, 삭제 위임 | 레거시의존 |
  | `[lang]/settings/edi` | `src/hooks/scm/useEdiPartners.ts` | 옛 API · `GET /api/scm/edi/partners` (`src/hooks/scm/useEdiPartners.ts:27`)<br>옛 API · `GET /api/scm/edi/partners/${id}` (`:38`) | 범용 목록: `/api/v2/r/edi-partners` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용 상세: `/api/v2/r/edi-partners/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:12`) | ① 파트너 생성: 옛 `POST /api/scm/edi/partners` (`:57`) → 대응 v2: `POST /api/v2/r/edi-partners` (`src/app/api/v2/r/[resource]/route.ts:101`, requireMfa: true)<br>② 파트너 수정: 옛 `PATCH /api/scm/edi/partners/${id}` (`:72`) → 대응 v2: `PATCH /api/v2/r/edi-partners/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:54`)<br>③ 상태 전이: 옛 `PATCH ... action: TO_TEST|GO_LIVE|PAUSE|RESUME` (`:87`) → 대응 v2: `POST /api/v2/r/edi-partners/[id]/transition` (`src/app/api/v2/r/[resource]/[id]/transition/route.ts:26`)<br>④ 아카이브(삭제): 옛 `DELETE /api/scm/edi/partners/${id}` (`:101`) → 대응 v2: `POST /api/v2/r/edi-partners/[id]/cancel` (`src/app/api/v2/r/[resource]/[id]/cancel/route.ts:18`)<br>⑤ 접속 테스트: 옛 `POST /api/scm/edi/partners/${id}/test` (`:116`) → 대응 v2: **없음**<br>⑥ 비밀값/키 저장: 옛 `PUT /api/scm/edi/partners/${id}/secret` (`:128`) → 대응 v2: `POST /api/v2/edi/partners/[id]/credentials` (`src/app/api/v2/edi/partners/[id]/credentials/route.ts:6`)<br>⑦ 비밀값 삭제: 옛 `DELETE /api/scm/edi/partners/${id}/secret` (`:142`) → 대응 v2: **없음** | 레거시의존 |
  | `[lang]/settings/edi` | `src/components/SCM/edi/EdiPartnerCreateDialog.tsx` | 거래처 마스터 조회 필요, Props 전달 (`onCreate`, `onCreated`) | 범용: `POST /api/v2/r/edi-partners` (`src/app/api/v2/r/[resource]/route.ts:101`) | 신규 파트너 생성 | 레거시의존 |
  | `[lang]/settings/edi` | `src/components/SCM/edi/EdiSecretDialog.tsx` | Props 전달 (`isOpen`, `onSaveSecret`) | 전용 자격증명: `POST /api/v2/edi/partners/[id]/credentials` (`src/app/api/v2/edi/partners/[id]/credentials/route.ts:6`) | SFTP 암호 / 개인키 저장 | 부분 |
  | `scm/edi/partners/route.ts` | `useEdiPartners.ts:27, 57` 호출; 파트너 목록 및 등록 | `GET /api/v2/r/edi-partners`, `POST /api/v2/r/edi-partners` (`src/app/api/v2/r/[resource]/route.ts:11, 101`) | **v2 범용 자원 등록 완료** (등록 시 `requireMfa: true` 적용). |
  | `scm/edi/partners/[id]/route.ts` | `useEdiPartners.ts:38, 72, 101` 호출; 파트너 상세/수정/삭제 | 상세: `GET /api/v2/r/edi-partners/[id]`<br>수정: `PATCH /api/v2/r/edi-partners/[id]`<br>아카이브: `POST /api/v2/r/edi-partners/[id]/cancel` | 범용 자원 라우트로 100% 매핑 가능. |
  | `scm/edi/partners/[id]/secret/route.ts` | `useEdiPartners.ts:128, 142` 호출; SFTP 비밀번호/키 저장/삭제 | `POST /api/v2/edi/partners/[id]/credentials` (`src/app/api/v2/edi/partners/[id]/credentials/route.ts:6`) | **v2 엔드포인트 구현 완료** (삭제 액션은 빈 값 전달 등으로 처리 가능). |
  | `scm/edi/partners/[id]/test/route.ts` | `useEdiPartners.ts:116` 호출; SFTP/VAN 접속 테스트 | 대응 v2: **없음** (실시간 연결 진단 라우트 미비) | 전용 테스트 엔드포인트 또는 outbox 진단 모듈 필요. |
