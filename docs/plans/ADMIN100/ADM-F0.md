---
intent: ADM-F0 — 연동 키·스위치 통합 화면(ADM-INT1 을 설계로 대체)
risk: high
owns:
  - "apps/admin/src/app/system-api/**"
  - "apps/admin/src/components/system/**"
  - "apps/admin/src/hooks/useSystemApi.ts"
  - "apps/admin/src/hooks/system/**"
  - "apps/admin/src/app/api/admin/integrations/**"
  - "apps/admin/src/app/api/admin/companies/[code]/integrations/**"
  - "apps/admin/src/components/companies/CompanyApiConfigTab.tsx"
  - "apps/admin/src/lib/integrations/**"
  - "apps/admin/scripts/harness/baseline.json"
  - REPORT_ADM-F0.md
verify: cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/integration-center/
---

# ADM-F0 — 연동 키·스위치 통합 화면(ADM-INT1 을 설계로 대체)

## 할 일
1. SPEC §1 표를 **고객앱(`src/`) grep 으로 재확인** → `apps/admin/src/lib/integrations/registry.ts` 에 고정 목록(섹션·키·저장 위치·비밀 여부)으로. 표와 다르면 REPORT 에 차이.
2. GET/PUT API(SPEC §2): 기존 저장 위치·기존 암호화 재사용, 새 컬렉션 금지. 팝빌 4 API 는 그대로 두고 화면만 연결.
3. `/system-api`(719줄) 를 섹션 카드 구조로 분할(각 ≤199줄) — 기존 기능 유지. `useSystemApi.ts`(720줄)도 섹션별 훅으로 분할.
4. 회사 상세에 `tradeDocPilot` 스위치.
5. 시험: SPEC §4.
- `ADMIN100/ADM-INT1.md` 는 이 계약으로 대체(실행하지 않는다).

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F0 연동 키·스위치 통합 화면 — 고객앱이 읽는 전 키 레지스트리·팝빌 화면 연결·무역서류 스위치·system-api 분할`
