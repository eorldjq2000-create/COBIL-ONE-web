---
intent: "PGR38-ID6 — QMS 품질/클레임/부적합 및 EDI 통신 멱등키 보호. 같은 작업의 재시도·중복 클릭이 서버에서 두 번 실행되지 않도록 쓰기 요청에 고정 멱등키를 넣고, 번역 함수 t·appUser 객체 의존성 때문에 조회·결과가 렌더마다 다시 돌거나 지워지는 훅을 고친다."
risk: medium
owns:
  - "src/components/qms/modals/QmsConcessionModal.tsx"
  - "src/components/qms/tabs/QmsCapasTab.tsx"
  - "src/components/qms/tabs/QmsNcrsTab.tsx"
  - "src/hooks/useQualityClaims.ts"
  - "src/hooks/scm/useEdiDocuments.ts"
  - "src/hooks/scm/useEdiPartners.ts"
  - "src/components/SCM/edi/EdiCarrierMapTab.tsx"
  - "src/components/SCM/edi/EdiPortalColumnsTab.tsx"
  - "src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx"
  - "src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx"
  - "src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx"
  - "src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx"
  - "src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx"
  - "src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx"
  - "src/lib/v2/__tests__/idem_b6.ui.test.tsx"
  - "REPORT_PGR38-ID6.md"
owns_source: "클로드 확인(11-10 21:15) — 조사 보고서 A:/lanes/ag-inv-idem/REPORT_AG-INV-IDEM.md 표 1(쓰기 호출 153건)·표 2(의존성)·3절 묶음 6, 소스·시험 파일 실존은 클로드가 git ls-files 로 확인, 진행 중 레인 owns 와 겹침 없음(useDashboardInventorySignals.ts 는 pgr37-du6 소유라 제외). v2Fetch 는 headers 에 Idempotency-Key 가 없으면 호출마다 새 키를 만든다(src/lib/v2/client.ts:26-31). apiFetch(src/lib/apiClient.ts:22-35)는 멱등키를 보내지 않는다. 고정 키 선례 src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx 의 idempotencyRef(PGR35-OLDT2 복구). t 가 렌더마다 새 함수인 근거 src/contexts/LanguageContext.tsx:89, tRef 수정 선례 src/components/qms/modals/QmsInspectionEntryModal.tsx(PGR35-OLDT3)."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**단언 삭제·완화·skip 금지, 기능 삭제 금지, 서버(src/app/api/**·src/server/**) 수정 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 확정된 규칙
- **멱등키(아래 목록의 호출부마다).** 컴포넌트·훅이면 `const idemRef = useRef<{ sig: string; key: string } | null>(null)` 를 둔다. 호출 직전 `sig = JSON.stringify([method, 경로, 본문])` 이 idemRef 와 다르거나 비어 있으면 `{ sig, key: crypto.randomUUID() }` 로 새로 잡고, 요청 headers 에 `"Idempotency-Key": idemRef.current.key` 를 넣는다. 응답이 성공(res.ok)일 때만 idemRef 를 null 로 비운다(실패·예외면 그대로 둬서 재시도가 같은 키를 쓴다). 같은 훅에 쓰기 호출이 여러 개면 호출부마다 ref 를 따로 둔다.
- 컴포넌트가 아닌 일반 함수(파일 안에 훅이 없는 .ts)는 매개변수에 `idempotencyKey: string` 을 추가해 headers 로 넘기고, 그 함수를 부르는 컴포넌트·훅(`git grep -n <함수 이름> -- src` 로 호출부 전부)에서 위 ref 방식으로 키를 만들어 넘긴다. 호출부가 owns 밖이면 고치지 말고 파일:줄을 REPORT 에 적고 멈춘다.
- `apiFetch('/api/v2/...')` 쓰기 호출은 `v2Fetch`(src/lib/v2/client.ts)로 바꾸고 위 headers 를 넘긴다. 응답 처리(성공·오류 문구)는 그대로 둔다.
- 이미 버튼 disabled·진행 중 상태로 중복 클릭을 막는 곳도 멱등키는 넣는다(네트워크 재시도는 disabled 로 못 막는다).
- **의존성(아래 목록의 훅마다).** useEffect·useCallback 이 조회·구독·상태 초기화를 하는데 의존성에 t 가 있으면: `const tRef = useRef(t); tRef.current = t;` 를 두고 본문에서 `tRef.current(...)` 를 쓰며 의존성에서 t 를 뺀다. 의존성에 appUser·me 객체가 통째로 있으면 본문이 실제로 읽는 필드(예: appUser?.uid, appUser?.company_code)를 변수로 꺼내 그 값들만 의존성에 넣는다. useMemo 가 화면 문구만 계산하면 t 를 그대로 둔다(언어가 바뀌면 다시 계산해야 하므로).

## 할 일
1. **실패하는 시험 먼저** src/lib/v2/__tests__/idem_b6.ui.test.tsx: 아래 멱등키 목록 중 앞의 2개 호출부(서로 다른 파일이면 더 좋다)를 렌더해 (a) 첫 호출이 실패(ok:false)한 뒤 다시 누르면 두 요청의 Idempotency-Key 가 같다, (b) 성공한 뒤 같은 작업을 다시 하면 키가 다르다, (c) 키 값이 비어 있지 않다. 의존성 목록이 있으면 그중 1개 훅에 대해 (d) 같은 props 로 다시 렌더해도 조회 fetch 호출 수가 늘지 않는다. 지금 코드로 실패하는 것을 확인한 원문을 REPORT 에.
2. 아래 목록을 규칙대로 고친다. 목록의 줄 번호가 지금 파일과 다르면 같은 경로·메서드의 호출을 찾아 고치고 실제 줄을 REPORT 표에 적는다(목록에 없는 호출은 고치지 않는다).
3. owns 의 기존 시험 중 요청 옵션을 정확히 비교하는 단언(toHaveBeenCalledWith 등)이 headers 추가로 깨지면, 단언을 지우지 말고 기대값에 `headers: expect.objectContaining({ "Idempotency-Key": expect.any(String) })` 를 더한다.
4. 검증(포그라운드): verify 전체 요약 줄 원문, 고친 호출부·훅 표(파일:줄 | 전 | 후), 바꾼 시험 파일별 expect 수 전후를 REPORT 에.

## 멱등키 목록 (조사 보고서 표 1)
  - `src/components/SCM/edi/EdiCarrierMapTab.tsx:79` `PATCH` `/api/v2/r/edi-partners/${encodeURIComponent(partnerId)}` — 지금: 매번 새 키
  - `src/components/SCM/edi/EdiPortalColumnsTab.tsx:63` `PATCH` `/api/v2/r/edi-partners/${encodeURIComponent(partnerId)}` — 지금: 매번 새 키
  - `src/components/qms/modals/QmsConcessionModal.tsx:47` `POST` `/api/v2/r/quality-inspections/${inspectionId}/transition` — 지금: 매번 새 키
  - `src/components/qms/tabs/QmsCapasTab.tsx:48` `PATCH` `/api/v2/r/capas/${selectedCapa.id}` — 지금: 매번 새 키
  - `src/components/qms/tabs/QmsCapasTab.tsx:71` `POST` `/api/v2/r/capas/${selectedCapa.id}/transition` — 지금: 매번 새 키
  - `src/components/qms/tabs/QmsNcrsTab.tsx:25` `POST` `/api/v2/r/capas` — 지금: 매번 새 키
  - `src/components/qms/tabs/QmsNcrsTab.tsx:36` `POST` `/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition` — 지금: 매번 새 키
  - `src/components/qms/tabs/QmsNcrsTab.tsx:40` `POST` `/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition` — 지금: 매번 새 키
  - `src/components/qms/tabs/QmsNcrsTab.tsx:45` `POST` `/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition` — 지금: 매번 새 키
  - `src/components/qms/tabs/QmsNcrsTab.tsx:52` `POST` `/api/v2/r/capas/${encodeURIComponent(capa.id)}/cancel` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiDocuments.ts:118` `POST` `/api/v2/edi/documents/${id}/validate` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiDocuments.ts:130` `POST` `/api/v2/edi/documents/${id}/confirm` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiDocuments.ts:143` `POST` `/api/v2/r/edi-documents/${id}/cancel` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiDocuments.ts:159` `POST` `/api/v2/edi/documents/receive` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiPartners.ts:93` `POST` `/api/v2/r/edi-partners` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiPartners.ts:109` `PATCH` `/api/v2/r/edi-partners/${id}` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiPartners.ts:123` `POST` `/api/v2/r/edi-partners/${id}/transition` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiPartners.ts:135` `POST` `/api/v2/r/edi-partners/${id}/cancel` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiPartners.ts:157` `POST` `/api/v2/edi/partners/${id}/credentials` — 지금: 매번 새 키
  - `src/hooks/scm/useEdiPartners.ts:170` `POST` `/api/v2/edi/partners/${id}/credentials` — 지금: 매번 새 키
  - `src/hooks/useQualityClaims.ts:81` `POST` `/api/v2/r/quality-claims` — 지금: 매번 새 키
  - `src/hooks/useQualityClaims.ts:112` `POST` `/api/v2/r/quality-claims/${claimId}/transition` — 지금: 매번 새 키
  - `src/hooks/useQualityClaims.ts:120` `POST` `/api/v2/r/quality-claims/${claimId}/transition` — 지금: 매번 새 키
  - `src/hooks/useQualityClaims.ts:128` `POST` `/api/v2/r/quality-claims/${claimId}/transition` — 지금: 매번 새 키

## 의존성 목록 (조사 보고서 표 2)
  - 없음

## 금지
- 서버 경로·서버 모듈 수정, 멱등키를 매 렌더나 매 클릭마다 새로 만드는 것(Date.now()·Math.random() 포함), 실패 때 키를 비우는 것.
- 의존성 경고를 eslint-disable 주석으로 숨기는 것, 화면 문구용 useMemo 에서 t 를 빼는 것.
- owns 밖 파일 수정.
