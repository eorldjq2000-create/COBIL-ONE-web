---
intent: "PGR40-GU4F — PGR37-GU4 보정. 협업 Task 상태 전환(완료 처리) 요청이 재시도마다 새 Idempotency-Key 를 만드는 것을, 같은 요청 재시도에는 같은 키를 쓰도록 고친다."
risk: low
bundle: "소형 보정 — PGR37-GU4 불합격 1건. 단독인 이유: GU4 레인 결과(976798da)를 이 보정 없이는 병합할 수 없다."
owns:
  - "src/hooks/useCollaborationTasks.ts"
  - "src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx"
  - "REPORT_PGR40-GU4F.md"
owns_source: "클로드 확인(11-10 23:50). 레인은 rebuild/pgr37-gu4 의 976798da 에서 시작. 결함 줄은 src/hooks/useCollaborationTasks.ts:71-76 handleToggleTaskStatus 의 v2Fetch 호출. 선례는 src/hooks/useApprovalPolicy.ts:27 의 idemRef 와 :80-90 의 sig 비교 후 키 재사용. 시험은 collaboration.ui.test.tsx:175 가 키 truthy 만 본다."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

# PGR40-GU4F — 협업 Task 상태 전환 멱등키 보정

## 할 일 1 — 실패하는 시험 먼저
`src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx` 에 새 it 블록 하나를 추가한다(기존 it 블록과 단언은 그대로 둔다).
- 이름: `'완료 처리 재시도는 같은 Idempotency-Key 를 보낸다'`
- 목: `/act` 로 가는 첫 요청은 `new Response(JSON.stringify({ error: 'x' }), { status: 500 })`, 두 번째 요청은 기존 성공 응답과 같은 200 응답. 각 `/act` 요청의 `idempotency-key` 헤더를 배열에 모은다.
- 동작: '완료 처리' 를 클릭 → 오류 토스트까지 기다림 → 다시 '완료 처리' 클릭.
- 단언: 모은 키 배열 길이 2, `keys[0]` truthy, `expect(keys[1]).toBe(keys[0])`.
- 이 시험이 지금 코드에서 실패하는 것(키가 없거나 서로 다름)을 먼저 확인하고 REPORT 에 실패 출력 한 줄을 붙인다.

## 할 일 2 — 훅 수정
`src/hooks/useCollaborationTasks.ts`
- 3번째 줄 import 를 `import { useRef, useState } from 'react';` 로 바꾼다.
- 훅 본문 안(다른 useState 근처)에 `const idemRef = useRef<{ sig: string; key: string } | null>(null);` 를 둔다.
- handleToggleTaskStatus 의 try 블록(:70-77)을 다음 순서로 바꾼다.
  1. `const path = \`/api/v2/groupware/tasks/${encodeURIComponent(taskId)}/act\`;` 와 `const bodyStr = JSON.stringify({ action: 'COMPLETE' });`
  2. `const sig = JSON.stringify(['POST', path, bodyStr]);` — idemRef.current 가 없거나 sig 가 다르면 `{ sig, key: crypto.randomUUID() }` 로 바꾼다.
  3. v2Fetch 호출에 `headers: { 'Idempotency-Key': idemRef.current.key }` 를 넣는다(method·companyId·branchId·body 는 그대로).
  4. 성공하면 `idemRef.current = null;` 을 refetch 앞에 둔다. 실패(catch)에서는 비우지 않는다.

## 금지
- 기존 it 블록·단언 삭제나 완화(약한 단언으로 교체, skip, 기대값 변경) 금지.
- 키를 모듈 전역 변수나 taskId 만으로 고정하는 방식 금지 — 위 sig 비교 방식만 쓴다.
- 시험이 `/act` 경로를 안 타게 목을 바꾸는 것 금지.
- owns 밖 파일 수정 금지. 커밋하지 않는다.

## 보고
`REPORT_PGR40-GU4F.md` 에 할 일 1의 수정 전 실패 출력 한 줄, 수정 후 `npx vitest run -c vitest.ui.config.mts "src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx"` 의 통과 건수 줄, verify 각 명령 exit code 를 적는다.
