---
intent: "PGR37-ZU5 — 조사 보고서(ag-inv-zu/REPORT_AG-INV-ZU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/support/page.tsx"
  - "src/app/[lang]/support/components/SupportContent.tsx"
  - "src/components/support/SupportTicketModal.tsx"
  - "src/components/support/SupportTicketCard.tsx"
  - "src/app/[lang]/system-notices/page.tsx"
  - "src/app/[lang]/system-notices/components/SystemNoticesContent.tsx"
  - "src/app/[lang]/support/__tests__/support_tickets.ui.test.tsx"
  - "tests/pg/w4_z_support.test.ts"
  - "tests/pg/pgr8_r4_privacy_support.test.ts"
  - "src/lib/noticePermission.test.ts"
  - "REPORT_PGR37-ZU5.md"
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

### 묶음 5: Z-U5 — 고객지원 1:1 문의 및 시스템 공지사항 연결 계약
- **intent**: 1:1 고객지원 티켓 및 시스템 공지 화면에서 Firestore 직접 읽기/쓰기를 제거하고 `/api/v2/operations/support` 및 `/api/v2/operations/notices`로 100% 전환
- **owns**:
  - `src/app/[lang]/support/page.tsx`
  - `src/app/[lang]/support/components/SupportContent.tsx`
  - `src/components/support/SupportTicketModal.tsx`
  - `src/components/support/SupportTicketCard.tsx`
  - `src/app/[lang]/system-notices/page.tsx`
  - `src/app/[lang]/system-notices/components/SystemNoticesContent.tsx`
  - `src/app/[lang]/support/__tests__/support_tickets.ui.test.tsx` (신규 제안)
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - `src/app/[lang]/support/components/SupportContent.tsx:65`: 1:1 문의 모달 '문의 접수' 버튼 (`addDoc(collection(db, 'SupportTickets'))`). 클라이언트 Firestore 직접 쓰기 상태로 `Idempotency-Key` 미사용. 중복 클릭 시 복수 티켓이 발행됨. 전환 시 `crypto.randomUUID()` 멱등키를 `POST /api/v2/operations/support`로 필수 전송.
  - `src/app/[lang]/support/components/SupportContent.tsx:93`: '문의 삭제' 버튼 (`deleteDoc(doc(db, 'SupportTickets', id))`). 클라이언트 Firestore 직접 삭제.
  - `SystemNoticesContent.tsx`: 읽기 전용 (쓰기 버튼 없음, N/A).
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `tests/pg/w4_z_support.test.ts`
  - `tests/pg/pgr8_r4_privacy_support.test.ts`
  - `apps/admin/docs/design/support-replies/SPEC.md`
  - `src/lib/noticePermission.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should submit support ticket via /api/v2/operations/support and load system notices from /api/v2/operations/notices`
  - 단언:
    - `expect(ticketRes.status).toBe(201)` (POST `/api/v2/operations/support`)
    - `expect(ticketReqHeaders['Idempotency-Key']).toBeDefined()`
    - `expect(noticesRes.status).toBe(200)` (GET `/api/v2/operations/notices`)
    - `expect(Array.isArray(noticesRes.body.notices)).toBe(true)`
- **서버가 "없음"이라 막히는 항목**:
  - 고객 본인 문의 삭제 전용 v2 엔드포인트(`DELETE /api/v2/operations/support/[id]`) 부재 (Z-S에서 신설 전까지는 UI 삭제 버튼을 상태 취소로 처리하거나 Z-S 선행 필요).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/support` | `src/app/[lang]/support/components/SupportContent.tsx` | **Firestore 직접** · `SupportTickets` onSnapshot (`src/app/[lang]/support/components/SupportContent.tsx:30`)<br>**Firestore 직접** · `SupportTickets` addDoc (`:65`)<br>**Firestore 직접** · `SupportTickets` deleteDoc (`:93`) | 전용: `/api/v2/operations/support` (`src/app/api/v2/operations/support/route.ts:8, 22`)<br>범용: `/api/v2/r/helpdesk-tickets` (`src/app/api/v2/r/[resource]/route.ts:11`) | ① 문의 접수: `handleSubmit` → `POST /api/v2/operations/support`<br>② 문의 삭제: `handleDelete` → 대응 v2 **없음** (티켓 취소/삭제 엔드포인트 부재) | 레거시의존 |
  | `[lang]/system-notices` | `src/app/[lang]/system-notices/components/SystemNoticesContent.tsx` | **Firestore 직접** · `SystemNotices` onSnapshot (`src/app/[lang]/system-notices/components/SystemNoticesContent.tsx:25`) | 전용: `/api/v2/operations/notices` (`src/app/api/v2/operations/notices/route.ts:8`)<br>범용: `/api/v2/r/system-notices` (`src/app/api/v2/r/[resource]/route.ts:11`) | 쓰기 없음 (활성 공지사항 조회 전용) | 레거시의존 |
