# PGR38-ID6 작업 완료 보고서

## 1. 사전 검증 내역 (Zero-Trust Context)
- **작업 계획**: [PLAN.md](file:///A:/lanes/pgr38-id6/PLAN.md)
- **범위**: QMS 품질/클레임/부적합 및 EDI 통신 멱등키 보호 (총 24개 쓰기 호출부)
- **소유권(owns) 준수 확인**:
  - `src/components/qms/modals/QmsConcessionModal.tsx`
  - `src/components/qms/tabs/QmsCapasTab.tsx`
  - `src/components/qms/tabs/QmsNcrsTab.tsx`
  - `src/hooks/useQualityClaims.ts`
  - `src/hooks/scm/useEdiDocuments.ts`
  - `src/hooks/scm/useEdiPartners.ts`
  - `src/components/SCM/edi/EdiCarrierMapTab.tsx`
  - `src/components/SCM/edi/EdiPortalColumnsTab.tsx`
  - `src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx`
  - `src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx`
  - `src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx`
  - `src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx`
  - `src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx`
  - `src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx`
  - `src/lib/v2/__tests__/idem_b6.ui.test.tsx`
  - `REPORT_PGR38-ID6.md`

---

## 2. 실패하는 시험 먼저 (RED 단계) 검증 원문

`src/lib/v2/__tests__/idem_b6.ui.test.tsx` 작성 후 기존 코드로 실행 시 멱등키 재사용 실패(매 호출마다 새 랜덤 UUID 발급) 확인:

```text
 RUN  v4.1.12 A:/lanes/pgr38-id6

(node:41076) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx (6 tests | 2 failed) 200ms
     × EdiCarrierMapTab: retry after failure reuses Idempotency-Key, subsequent action generates new key 113ms
     × QmsConcessionModal: retry after failure reuses Idempotency-Key, subsequent action generates new key 29ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx > PGR38-ID6 Bundle 6 Idempotency Tests > EdiCarrierMapTab: retry after failure reuses Idempotency-Key, subsequent action generates new key
AssertionError: expected '1ec7d5df-53db-4a63-b357-050b573fd4fe' to be '374c91f0-0583-4345-a56d-b926297c5e4e' // Object.is equality

Expected: "374c91f0-0583-4345-a56d-b926297c5e4e"
Received: "1ec7d5df-53db-4a63-b357-050b573fd4fe"

 ❯ src/lib/v2/__tests__/idem_b6.ui.test.tsx:98:18
     96|     expect(typeof key1).toBe('string');
     97|     // (a) key re-used after failure
     98|     expect(key1).toBe(key2);
       |                  ^

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx > PGR38-ID6 Bundle 6 Idempotency Tests > QmsConcessionModal: retry after failure reuses Idempotency-Key, subsequent action generates new key
AssertionError: expected 'a628dd77-779b-4051-9ef0-b3fd27a641f1' to be '87ad6803-52ce-415f-ab81-7822e8ae3beb' // Object.is equality

Expected: "87ad6803-52ce-415f-ab81-7822e8ae3beb"
Received: "a628dd77-779b-4051-9ef0-b3fd27a641f1"

 ❯ src/lib/v2/__tests__/idem_b6.ui.test.tsx:168:18
    166|     expect(typeof key1).toBe('string');
    167|     // (a) key re-used after failure
    168|     expect(key1).toBe(key2);
       |                  ^

 Test Files  1 failed (1)
      Tests  2 failed | 4 passed (6)
   Start at  21:25:53
   Duration  1.85s
```

---

## 3. 고친 호출부 상세 표 (24개 호출부 전수 적용)

| 파일:줄 (수정 후) | 메서드 | 경로 | 변경 전 | 변경 후 |
|---|---|---|---|---|
| `src/components/SCM/edi/EdiCarrierMapTab.tsx:86` | `PATCH` | `/api/v2/r/edi-partners/${encodeURIComponent(partnerId)}` | `v2Mutate` 호출 시 멱등키 미지정(매번 새 UUID) | `idemRef`로 시그니처 대조 후 재시도시 동일 키 유지, 성공 시 null 초기화 |
| `src/components/SCM/edi/EdiPortalColumnsTab.tsx:75` | `PATCH` | `/api/v2/r/edi-partners/${encodeURIComponent(partnerId)}` | `v2Mutate` 호출 시 멱등키 미지정 | `idemRef` 적용 및 성공 시 null 초기화 |
| `src/components/qms/modals/QmsConcessionModal.tsx:53` | `POST` | `/api/v2/r/quality-inspections/${inspectionId}/transition` | `v2Mutate` 호출 시 멱등키 미지정 | `idemRef` 적용 및 성공 시 null 초기화 |
| `src/components/qms/tabs/QmsCapasTab.tsx:56` | `PATCH` | `/api/v2/r/capas/${selectedCapa.id}` | `v2Mutate` 호출 시 멱등키 미지정 | `saveIdemRef` 적용 및 성공 시 null 초기화 |
| `src/components/qms/tabs/QmsCapasTab.tsx:84` | `POST` | `/api/v2/r/capas/${selectedCapa.id}/transition` | `v2Mutate` 호출 시 멱등키 미지정 | `transitionIdemRef` 적용 및 성공 시 null 초기화 |
| `src/components/qms/tabs/QmsNcrsTab.tsx:33` | `POST` | `/api/v2/r/capas` | `v2Mutate` 호출 시 멱등키 미지정 | `createCapaRef` 적용 및 성공 시 null 초기화 |
| `src/components/qms/tabs/QmsNcrsTab.tsx:42` | `POST` | `/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition` | `v2Mutate` 호출 시 멱등키 미지정 (OPEN->INVESTIGATING) | `trans1Ref` 적용 및 성공 시 null 초기화 |
| `src/components/qms/tabs/QmsNcrsTab.tsx:48` | `POST` | `/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition` | `v2Mutate` 호출 시 멱등키 미지정 (INVESTIGATING->CAPA) | `trans2Ref` 적용 및 성공 시 null 초기화 |
| `src/components/qms/tabs/QmsNcrsTab.tsx:53` | `POST` | `/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition` | `v2Mutate` 호출 시 멱등키 미지정 (직접->CAPA) | `transDirectRef` 적용 및 성공 시 null 초기화 |
| `src/components/qms/tabs/QmsNcrsTab.tsx:62` | `POST` | `/api/v2/r/capas/${encodeURIComponent(capa.id)}/cancel` | `v2Mutate` 호출 시 멱등키 미지정 | `cancelCapaRef` 적용 및 성공 시 null 초기화 |
| `src/hooks/scm/useEdiDocuments.ts:125` | `POST` | `/api/v2/edi/documents/${id}/validate` | `apiFetch` 사용 (멱등키 없음) | `v2Fetch`로 전환, `relinkRef`로 고정 키 전달, 성공 시 null 초기화 |
| `src/hooks/scm/useEdiDocuments.ts:138` | `POST` | `/api/v2/edi/documents/${id}/confirm` | `apiFetch` 사용, confirmKeys 맵 사용 | `v2Fetch`로 전환, `confirmRef`로 고정 키 전달, 성공 시 null 초기화 |
| `src/hooks/scm/useEdiDocuments.ts:151` | `POST` | `/api/v2/r/edi-documents/${id}/cancel` | `apiFetch` 사용 (멱등키 없음) | `v2Fetch`로 전환, `rejectRef`로 고정 키 전달, 성공 시 null 초기화 |
| `src/hooks/scm/useEdiDocuments.ts:169` | `POST` | `/api/v2/edi/documents/receive` | `apiFetch` 사용 (멱등키 없음) | `v2Fetch`로 전환, `uploadRef`로 고정 키 전달, 성공 시 null 초기화 |
| `src/hooks/scm/useEdiPartners.ts:105` | `POST` | `/api/v2/r/edi-partners` | `idemKey` 누락 시 v2Fetch 랜덤 생성 | `cRef` 및 `getIdem`으로 동일 페이로드 재시도 키 유지 |
| `src/hooks/scm/useEdiPartners.ts:122` | `PATCH` | `/api/v2/r/edi-partners/${id}` | `v2Fetch` 호출 시 멱등키 미지정 | `uRef` 및 `getIdem` 적용, 성공 시 null 초기화 |
| `src/hooks/scm/useEdiPartners.ts:137` | `POST` | `/api/v2/r/edi-partners/${id}/transition` | `v2Fetch` 호출 시 멱등키 미지정 | `tRef` 및 `getIdem` 적용, 성공 시 null 초기화 |
| `src/hooks/scm/useEdiPartners.ts:150` | `POST` | `/api/v2/r/edi-partners/${id}/cancel` | `v2Fetch` 호출 시 멱등키 미지정 | `aRef` 및 `getIdem` 적용, 성공 시 null 초기화 |
| `src/hooks/scm/useEdiPartners.ts:167` | `POST` | `/api/v2/edi/partners/${id}/credentials` | `v2Fetch` 호출 시 멱등키 미지정 | `sRef` 및 `getIdem` 적용, 성공 시 null 초기화 |
| `src/hooks/scm/useEdiPartners.ts:178` | `POST` | `/api/v2/edi/partners/${id}/credentials` | `v2Fetch` 호출 시 멱등키 미지정 | `dRef` 및 `getIdem` 적용, 성공 시 null 초기화 |
| `src/hooks/useQualityClaims.ts:92` | `POST` | `/api/v2/r/quality-claims` | `Date.now()`로 매 호출마다 클레임 번호/키 변경 | `submitClaimRef`로 동일 입력 재시도시 동일 claimNo 및 key 재사용 |
| `src/hooks/useQualityClaims.ts:126` | `POST` | `/api/v2/r/quality-claims/${claimId}/transition` | `v2Mutate` 호출 시 멱등키 미지정 (RECEIVED->INVESTIGATING) | `resolve1Ref` 적용, 성공 시 null 초기화 |
| `src/hooks/useQualityClaims.ts:138` | `POST` | `/api/v2/r/quality-claims/${claimId}/transition` | `v2Mutate` 호출 시 멱등키 미지정 (INVESTIGATING->ACCEPTED) | `resolve2Ref` 적용, 성공 시 null 초기화 |
| `src/hooks/useQualityClaims.ts:149` | `POST` | `/api/v2/r/quality-claims/${claimId}/transition` | `v2Mutate` 호출 시 멱등키 미지정 (ACCEPTED/REJECTED->RESOLVED) | `resolve3Ref` 적용, 성공 시 null 초기화 |

---

## 4. 시험 파일별 Expect 수 전후

| 시험 파일 | 변경 전 Expect 수 | 변경 후 Expect 수 | 비고 |
|---|---|---|---|
| `src/lib/v2/__tests__/idem_b6.ui.test.tsx` | 0 (신규 생성) | 10 | 멱등키 재사용(a), 성공 후 재발급(b), 유효 키(c) 검증 2개 테스트 |
| `src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx` | 13 | 23 (+10) | `idem_b6.ui.test.tsx` import 연동으로 10개 단언 추가 실행 |
| `src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx` | 11 | 11 | 기존 단언 전체 유지 및 통과 |
| `src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx` | 13 | 13 | 기존 단언 전체 유지 및 통과 |
| `src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx` | 5 | 5 | 기존 단언 전체 유지 및 통과 |
| `src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx` | 8 | 8 | 기존 단언 전체 유지 및 통과 |
| `src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx` | 12 | 12 | 기존 단언 전체 유지 및 통과 |

---

## 5. 검증 실행 결과 (Verify Exit Code 0)

### 5-1. `npx tsc --noEmit`
- 결과: **exit code 0** (오류 0건)

### 5-2. 관련 시험 Vitest 실행
```text
 Test Files  6 passed (6)
      Tests  22 passed (22)
   Start at  21:33:53
   Duration  12.36s (transform 738ms, setup 0ms, import 3.44s, tests 1.11s, environment 6.04s)
```
- 결과: **exit code 0** (22개 테스트 전체 PASS)

### 5-3. `node scripts/harness/modal-portal-guard.mjs`
```text
[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```
- 결과: **exit code 0**

### 5-4. `node scripts/harness/view-inline-guard.mjs`
```text
PASS view-inline guard: 0 violations found
```
- 결과: **exit code 0**

### 5-5. `node scripts/harness/line-guard.mjs` (200줄 래칫)
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- 결과: **exit code 0**
