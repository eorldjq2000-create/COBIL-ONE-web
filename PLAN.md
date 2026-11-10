---
intent: "PGR38-ZU4F — 지원 접속(운영자 열람 허가) 화면 v2 전환(PGR37-ZU4) 검수 보정: v2 조회가 실패하면 옛 /api/settings/support-access 로 조용히 넘어가고, 취소할 허가 id 가 없으면 옛 DELETE 로 넘어가며, 열람 대상 멤버십 id 를 못 찾으면 로그인 uid 를 멤버십 id 자리에 넣는다. 보안 화면이라 옛 경로 대체와 엉뚱한 대체값을 모두 없앤다."
risk: high
bundle: "PGR37-ZU4 검수 보정(한 화면) — 클로드가 diff 로 확정."
owns:
  - "src/app/[lang]/settings/support-access/page.tsx"
  - "src/app/[lang]/settings/__tests__/support_access.ui.test.tsx"
  - "REPORT_PGR38-ZU4F.md"
owns_source: "클로드 검수(11-10 21:00) — 레인 pgr37-zu4 커밋 9aeb6af6, src/app/[lang]/settings/support-access/page.tsx. :24-26 targetMembershipId 대체 사슬 끝이 appUser?.uid(멤버십 id 아님). :28-49 fetchStatus — :32 v2 GET /api/v2/r/support-access 실패 시 :38-46 에서 옛 fetch('/api/settings/support-access') 로 대체, 실패는 삼킴. v2 응답 rows 에서는 진행 중 세션(activeSession)을 채우지 않는다(옛 경로만 active_session 을 줬다). :70-84 handleRevoke — :74-77 v2 cancel(멱등키 헤더 없음), :78 activeGrant.id 가 없으면 옛 DELETE. :86-100 handleTerminateSession 은 activeSession 이 있어야 동작. v2 경로 목록: src/app/api/v2/impersonation/approvals/route.ts(POST), sessions/route.ts(운영자 시작 POST), sessions/[id]/end/route.ts. 고객 쪽에서 진행 중 대리 접속 세션을 조회하는 v2 경로는 없다(클로드 find 로 확인). 자원 정의 src/server/resources/domains/subscription_ai_portal_portal.ts:127-140(support-access, cancellable)."
verify: "npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__/support_access.ui.test.tsx && npx vitest run src/app/api/settings/support-access src/lib/impersonation && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**단언 삭제·완화·skip 금지, 기능 삭제 금지(발급·취소·종료 버튼은 남긴다). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **실패하는 시험 먼저** — src/app/[lang]/settings/__tests__/support_access.ui.test.tsx 에 시험 4개 추가(기존 시험은 그대로):
   (a) '상태 조회 v2 실패 시 옛 경로를 부르지 않고 오류를 보여 준다' — GET /api/v2/r/support-access 가 500 → fetch 호출 중 URL 이 '/api/settings/support-access' 인 것 0회, 화면에 오류 문구 1개.
   (b) '취소할 허가가 없으면 옛 DELETE 를 부르지 않는다' — activeGrant 없음 상태에서 취소 동작이 노출되지 않거나 눌러도 '/api/settings/support-access' DELETE 0회.
   (c) '취소 실패 뒤 재시도는 같은 Idempotency-Key' — cancel 첫 응답 500, 두 번째 200 → 두 요청의 Idempotency-Key 동일, 성공 뒤 새 취소는 다른 키.
   (d) '멤버십 id 를 모르면 발급하지 않는다' — me.memberships 비어 있고 appUser 에 membership_id 없음 → 발급 버튼 disabled, POST /api/v2/impersonation/approvals 0회, 안내 문구 표시.
   지금 코드로 실패하는 원문을 REPORT 에.
2. **page.tsx 고치기**
   - :24-26 대체 사슬에서 마지막 `?? appUser?.uid` 를 지운다. 결과가 없으면 발급 버튼 disabled + `t('이 회사의 구성원 정보를 찾지 못해 열람 코드를 발급할 수 없습니다.')`.
   - :38-46 옛 경로 대체 블록을 지우고, v2 실패 시 actionError 에 `t('지원 접속 상태를 불러오지 못했습니다.')` 를 넣는다(조용히 삼키지 않는다).
   - :78 의 옛 DELETE 분기를 지운다. activeGrant.id 가 없으면 취소 함수는 아무 요청도 하지 않고 끝난다.
   - :75 cancel 호출에 `revokeIdempKey` ref(:20-21 의 issueIdempKey 와 같은 방식, 성공 때만 새 키)로 Idempotency-Key 헤더를 넣는다.
   - 진행 중 세션: v2 조회 결과에 세션 정보가 없으므로 세션 종료 버튼은 activeSession 이 있을 때만 보이는 지금 동작을 유지한다. REPORT "남은 일"에 그대로 적을 것: "고객 쪽 진행 중 대리 접속 세션을 조회하는 v2 경로 없음(src/app/api/v2/impersonation 에 GET 없음) — 세션 종료 버튼이 v2 에서는 나타나지 않음. 서버 경로 설계 필요."
3. 검증(포그라운드): verify 전체 요약 줄, 시험 파일 expect 수 전후를 REPORT 에.

## 금지
- 옛 /api/settings/support-access 경로를 화면에서 부르는 코드를 남기는 것(조회·취소·종료 모두).
- 멤버십 id 자리에 uid·이메일 등 다른 값을 넣는 것.
- 서버 경로·서비스 파일 수정, owns 밖 파일 수정.
