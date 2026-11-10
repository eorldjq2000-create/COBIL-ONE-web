---
intent: "PGR33-TU4 — 조사 보고서(ag-inv-tu/REPORT_AG-INV-TU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/SCM/edi/EdiItemMapTab.tsx"
  - "src/components/SCM/edi/EdiItemMapRowDialog.tsx"
  - "src/components/SCM/edi/EdiItemMapImport.tsx"
  - "src/components/SCM/edi/EdiCarrierMapTab.tsx"
  - "src/components/SCM/edi/EdiPortalColumnsTab.tsx"
  - "src/hooks/scm/useEdiItemMap.ts"
  - "src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx"
  - "REPORT_PGR33-TU4.md"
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

### 묶음 4: T-U4 — EDI 품번 대응표 및 운송사·포털 컬럼 매핑 연결 계약
- **intent**: 품번 대응표 탭, 매핑 다이얼로그, 운송사/포털 매핑 탭을 v2 자원으로 전환
- **owns**:
  - `src/components/SCM/edi/EdiItemMapTab.tsx`
  - `src/components/SCM/edi/EdiItemMapRowDialog.tsx`
  - `src/components/SCM/edi/EdiItemMapImport.tsx`
  - `src/components/SCM/edi/EdiCarrierMapTab.tsx`
  - `src/components/SCM/edi/EdiPortalColumnsTab.tsx`
  - `src/hooks/scm/useEdiItemMap.ts`
  - `src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should patch carrier map and portal columns via /api/v2/r/edi-partners/[id]`
  - 단언:
    - `expect(patchRes.status).toBe(200)` (PATCH `/api/v2/r/edi-partners/${id}`)
    - `expect(patchRes.body.carrier_map).toBeDefined()`
    - `expect(patchRes.body.mapping.portal_columns.length).toBeGreaterThan(0)`
- **서버가 "없음"이라 막히는 항목**:
  - T-S의 품번 매핑 쓰기 엔드포인트 배포 전까지 품번 등록/임포트는 읽기 전용으로 제한됨.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/settings/edi` | `src/components/SCM/edi/EdiItemMapTab.tsx` | 로직 훅 호출 `useEdiItemMap(partnerId)` (`src/hooks/scm/useEdiItemMap.ts:11`) | 범용 조회: `/api/v2/r/edi-item-maps` (**readOnly**)<br>쓰기/임포트: **없음** | 품번 매핑 등록, 수정, 삭제, 엑셀 임포트 | 레거시의존 |
  | `[lang]/settings/edi` | `src/hooks/scm/useEdiItemMap.ts` | 옛 API · `GET /api/scm/edi/partners/${partnerId}/item-map` (`src/hooks/scm/useEdiItemMap.ts:37`)<br>마스터 품목 · `src/hooks/masterItems/masterItemsFetcher.ts:21` (v2 연동 완료) | 범용 조회: `/api/v2/r/edi-item-maps` (`src/app/api/v2/r/[resource]/route.ts:11`, **readOnly**)<br>마스터 품목: `/api/v2/r/items` | ① 개별 품번 저장: 옛 `PUT .../item-map/${sku}` (`:69`) → 대응 v2: **없음** (`edi-item-maps`가 readOnly이므로 직접 쓰기 불가)<br>② 개별 품번 삭제: 옛 `DELETE .../item-map/${sku}` (`:87`) → 대응 v2: **없음**<br>③ 엑셀 임포트: 옛 `POST .../item-map/import` (`:147`) → 대응 v2: **없음** | 레거시의존 |
  | `[lang]/settings/edi` | `src/components/SCM/edi/EdiCarrierMapTab.tsx` | Props 전달 (`partner`, `onSave`) | 범용 수정: `PATCH /api/v2/r/edi-partners/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:54`) | 운송사 코드 매핑 JSON 저장 | 부분 |
  | `[lang]/settings/edi` | `src/components/SCM/edi/EdiPortalColumnsTab.tsx` | Props 전달 (`partner`, `onSave`) | 범용 수정: `PATCH /api/v2/r/edi-partners/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:54`) | 포털 다운로드/업로드 양식 JSON 저장 | 부분 |
  | `scm/edi/partners/[id]/item-map/route.ts` | `useEdiItemMap.ts:37` 호출; 파트너 품목 매핑 목록 | 조회: `GET /api/v2/r/edi-item-maps?edi_partner_id=...`<br>등록: **없음** (`edi-item-maps`가 `readOnly: true`임) | `POST /api/v2/r/edi-item-maps` 허용 또는 전용 매핑 라우트 필요. |
  | `scm/edi/partners/[id]/item-map/[sku]/route.ts` | `useEdiItemMap.ts:69, 87` 호출; 단일 품목 매핑 저장/삭제 | 대응 v2: **없음** (`edi-item-maps` 수정/삭제 불가) | 전용 라우트 또는 자원 수정 스키마 보강 필요. |
  | `scm/edi/partners/[id]/item-map/import/route.ts` | `useEdiItemMap.ts:147` 호출; 품목 매핑 엑셀 일괄 임포트 | 대응 v2: **없음** (대량 매핑 등록 v2 엔드포인트 부재) | 전용 import 라우트 신설 필요. |
