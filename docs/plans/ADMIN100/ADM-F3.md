---
intent: ADM-F3 — 연동 상태 점검판(연결 테스트·실패 기록)
risk: medium
owns:
  - "apps/admin/src/app/api/admin/integrations/**"
  - "apps/admin/src/components/system/**"
  - "apps/admin/src/lib/integrations/**"
  - "src/lib/integrations/recordIntegrationFailure.ts"
  - "src/lib/integrations/recordIntegrationFailure.test.ts"
  - "src/lib/codef/codefClient.ts"
  - "src/lib/finance/taxInvoice/popbillTransport.ts"
  - "src/services/scm/edi/relayClient.ts"
  - "src/lib/geminiKeys.ts"
  - "src/app/api/finance/weather/route.ts"
  - REPORT_ADM-F3.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/integration-health/
---

# ADM-F3 — 연동 상태 점검판(연결 테스트·실패 기록)

## 할 일
1. 고객앱 공통 헬퍼 `recordIntegrationFailure(provider, code, route)`(SPEC §2 — 실패해도 본 요청 무영향, 공급자당 1분 1회) + 시험. owns 의 각 클라이언트 실패 경로에 1줄 호출 추가(동작 변경 없음).
2. 관리자 테스트 API(SPEC §1 공급자별 조회형 호출만 — 발행·전송 금지), 요약 API, F0 카드에 버튼·배지.
3. EDI 중계 health 엔드포인트가 없으면 EDI 는 "테스트 미지원" 으로 표시하고 open.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F3 연동 상태 점검판 — 공급자별 조회형 연결 테스트·고객앱 실패 기록 헬퍼`
