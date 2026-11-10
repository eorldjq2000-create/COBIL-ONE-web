# REPORT PGR33-TU4: EDI 품번 대응표 및 운송사·포털 컬럼 매핑 연결 보고서

## 1. 개요
- **배치명**: PGR33-TU4 — 묶음 4: T-U4 EDI 품번 대응표 및 운송사·포털 컬럼 매핑 연결 계약
- **수행자**: Antigravity
- **목적**: 품번 대응표 탭, 매핑 다이얼로그, 운송사/포털 매핑 탭을 v2 자원으로 전환하고, 실패하는 시험부터 작성하여 엄격 검증 완료.
- **원칙 준수**: Only owns 준수, BOM 없음, 200줄 래칫 준수, 비밀값/개인정보 마스킹, 외과적 최소 변경, 커밋/push 미수행.

---

## 2. 실패하는 시험 작성 및 확인 내역 (Step 1)

### 시험 후보
- **파일**: `src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx`
- **시험명**: `should patch carrier map and portal columns via /api/v2/r/edi-partners/[id]`
- **단언 항목**:
  - `expect(patchRes.status).toBe(200)` (PATCH `/api/v2/r/edi-partners/${id}`)
  - `expect(patchRes.body.carrier_map).toBeDefined()`
  - `expect(patchRes.body.mapping.portal_columns.length).toBeGreaterThan(0)`

### 실패 원문 로그
```text
 FAIL  src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx > EdiMapping UI (v2) > should patch carrier map and portal columns via /api/v2/r/edi-partners/[id]
AssertionError: expected null not to be null

Ignored nodes: comments, script, style
<html>
  <head />
  <body>
    <div>
      <form class="space-y-6">
        ...
      </form>
    </div>
  </body>
</html>
 ❯ src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx:111:36
    109|
    110|     await waitFor(() => {
    111|       expect(lastPatchRequest).not.toBeNull();
       |                                    ^
    112|     });

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  12:45:11
   Duration  7.55s (transform 245ms, setup 0ms, import 1.61s, tests 1.17s, environment 3.76s)
```
- **실패 원인**: 기존 `EdiCarrierMapTab` 및 `EdiPortalColumnsTab` 컴포넌트가 v2 엔드포인트(`PATCH /api/v2/r/edi-partners/[id]`)를 호출하지 않고 레거시 `onSave` 콜백만 호출하고 있어 `lastPatchRequest`가 null로 유지되어 실패함.

---

## 3. 소유 파일 (owns) 작업 내역 (Step 2)

| 파일 경로 | 줄 수 | 작업 구분 | 주요 작업 내용 |
|---|---|---|---|
| `src/components/SCM/edi/EdiCarrierMapTab.tsx` | 187 | 화면 컴포넌트 | 저장 시 `v2Mutate`로 `PATCH /api/v2/r/edi-partners/[id]` 호출 연동, `x-company-id` 및 `row_version` 포함, `isSubmitting` 중복 방지 추가 |
| `src/components/SCM/edi/EdiPortalColumnsTab.tsx` | 161 | 화면 컴포넌트 | 저장 시 `v2Mutate`로 `PATCH /api/v2/r/edi-partners/[id]` 호출 연동, `mapping.portal_columns` 저장 및 `row_version` 포함, 200줄 래칫 최적화 |
| `src/hooks/scm/useEdiItemMap.ts` | 143 | 커스텀 훅 | 품번 대응표 목록 조회를 v2 범용 조회 `GET /api/v2/r/edi-item-maps?edi_partner_id=${id}`로 전환, 품목 마스터 조인 보강, 미지원 쓰기 동작에 대해 `EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED` 에러 반환 |
| `src/components/SCM/edi/EdiItemMapTab.tsx` | 171 | 화면 컴포넌트 | v2 읽기 전용 상태 안내 배너 추가, v2 조회 목록 렌더링 유지, 200줄 래칫 최적화 |
| `src/components/SCM/edi/EdiItemMapRowDialog.tsx` | 134 | 다이얼로그 | `EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED` 에러에 대한 친절 안내 문구 처리 추가 |
| `src/components/SCM/edi/EdiItemMapImport.tsx` | 177 | 다이얼로그 | `EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED` 에러에 대한 친절 안내 문구 처리 추가 |
| `src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx` | 172 | 신규 UI 시험 | `should patch carrier map and portal columns via /api/v2/r/edi-partners/[id]` 및 `edi-item-maps` v2 조회/제한 단언 구현 (엄격한 x-company-id 및 row_version 검증 mock 포함) |
| `REPORT_PGR33-TU4.md` | 본 파일 | 보고서 | 결과 보고서 작성 |

---

## 4. 최종 검증 결과 (Step 3)

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
exit code: 0
No output from the command (0 error).
```

### 2) 신규 UI 테스트 및 단언 통과 (`npx vitest run -c vitest.ui.config.mts src/components/SCM/edi/__tests__/edi-mapping.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-tu4

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  12:56:58
   Duration  7.66s (transform 509ms, setup 0ms, import 1.88s, tests 496ms, environment 4.49s)
exit code: 0
```

### 3) 기존 SCM EDI 비즈니스 로직 단위 테스트
```text
 RUN  v4.1.12 A:/lanes/pgr33-tu4

 Test Files  3 passed (3)
      Tests  33 passed (33)
   Start at  12:57:28
   Duration  2.15s
exit code: 0
```

### 4) 하네스 가드 검증
- **Modal Portal Guard (`node scripts/harness/modal-portal-guard.mjs`)**:
  ```text
  [Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  exit code: 0
  ```
- **View Inline Guard (`node scripts/harness/view-inline-guard.mjs`)**:
  ```text
  PASS view-inline guard: 0 violations found
  exit code: 0
  ```
- **Line Guard (`node scripts/harness/line-guard.mjs`)**:
  ```text
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  exit code: 0
  ```

---

## 5. 남은 막음 표 (기다리는 기능)

PLAN.md 및 사장님 규칙에 따른 서버 상대 기능 부재 목록:

| 파일:줄 | 오류/차단 코드 | 기다리는 기능 | 설명 |
|---|---|---|---|
| `src/hooks/scm/useEdiItemMap.ts:80-90` | `EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED` | T-S 전용 `POST /api/v2/r/edi-item-maps` 또는 전용 매핑 라우트 배포 | `edi-item-maps`가 `readOnly: true`로 보호되어 있어 신규/수정 쓰기 불가 |
| `src/hooks/scm/useEdiItemMap.ts:92-102` | `EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED` | T-S 전용 `DELETE /api/v2/r/edi-item-maps/[id]` 라우트 배포 | `edi-item-maps` 수정/삭제 자원 라우트 부재 |
| `src/hooks/scm/useEdiItemMap.ts:104-128` | `EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED` | T-S 전용 대량 품목 매핑 엑셀 임포트 v2 라우트 신설 | 대량 매핑 등록 및 미리보기/커밋 v2 엔드포인트 부재 |
