---
intent: "PGR30-AU4 — 조사 보고서(ag-inv-au/REPORT_AG-INV-AU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/api/approval/proxy-delegate/route.dates.test.ts"
  - "src/components/approval/ProxyDelegationModal.tsx"
  - "src/hooks/approval/useProxyDelegations.ts"
  - "src/lib/approval/activeDelegations.ts"
  - "src/lib/approval/activeDelegations.test.ts"
  - "src/app/api/approval/proxy-delegate/route.test.ts"
  - "tests/ui/w4_approval_delegations.test.tsx"
  - "REPORT_PGR30-AU4.md"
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

### 묶음 4: A-U4 — 부재자 대결 위임 모달 및 관리 연결
- **목적**: 결재 권한 대리 위임 목록 조회, 신규 위임 등록, 위임 취소 액션을 v2 `/api/v2/r/approval-delegations`로 전환.
- **owns 범위 (컴포넌트·훅 3개, 시험 3개)**:
  - `src/components/approval/ProxyDelegationModal.tsx`
  - `src/hooks/approval/useProxyDelegations.ts`
  - `src/lib/approval/activeDelegations.ts`
  - `src/lib/approval/activeDelegations.test.ts`
  - `src/app/api/approval/proxy-delegate/route.test.ts`
  - `tests/ui/w4_approval_delegations.test.tsx` (신규 제안)
- **실패하는 시험 후보 (이름과 단언)**:
  - 시험명: `should create and revoke proxy delegation via v2 r/approval-delegations`
  - 단언 1: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/r/approval-delegations', expect.objectContaining({ method: 'POST' }))`
  - 단언 2: `expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/v2\/r\/approval-delegations\/.*\/cancel/), expect.objectContaining({ method: 'POST' }))`
  - 단언 3: `expect(result.current.delegations[0].status).toBe('ACTIVE')`
- **서버가 "없음"이라 막히는 항목**:
  - 없음 (`/api/v2/r/approval-delegations` create, cancel, filter 전수 완비).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/approval/page.tsx` | `ProxyDelegationModal.tsx` (`src/components/approval/`) | `useProxyDelegations.ts:41, 60, 84`<br>- `GET /api/approval/proxy-delegate`<br>- `POST /api/approval/proxy-delegate`<br>- `PATCH /api/approval/proxy-delegate` | `src/app/api/v2/r/[resource]/route.ts` (`approval-delegations`)<br>`src/app/api/v2/r/[resource]/[id]/cancel/route.ts` | **대결 등록**: `POST /api/v2/r/approval-delegations`<br>**대결 취소**: `POST /api/v2/r/approval-delegations/[id]/cancel` |
