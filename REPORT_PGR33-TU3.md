# REPORT_PGR33-TU3: EDI 파트너 설정 및 연동/비밀값 화면 연결

## 1. 개요 및 계약 이행 요약
- **작업명**: PGR33-TU3 (Bundle 3: T-U3 — EDI 파트너 설정 및 연동/비밀값 화면 연결 계약)
- **목적**: EDI 파트너 설정 화면 및 훅(`useEdiPartners`)을 v2 범용 자원(`/api/v2/r/edi-partners`) 및 전용 자격증명 라우트(`/api/v2/edi/partners/[id]/credentials`)로 완전 전환
- **결과**: `owns` 범위 내 수정 및 신규 UI 테스트 작성 완료. 지정 하네스 및 테스트 전체 통과 (exit 0).

---

## 2. 수정한 파일 목록 (`owns` 범위 대조)

| 파일 경로 | 수정 유형 | 줄 수 | owns 포함 여부 | 변경 요약 |
|---|---|---|---|---|
| `src/hooks/scm/useEdiPartners.ts` | 수정 | 185줄 | 예 (`owns`) | 레거시 `/api/scm/edi/*` 호출을 v2 엔드포인트로 전면 전환, `x-company-id` 및 `Idempotency-Key` 연동, v2-UI 데이터 정규화 |
| `src/components/SCM/edi/EdiConnectionForm.tsx` | 수정 | 197줄 | 예 (`owns`) | v2 `credential_set` 상태 지원, 실시간 연결 테스트 "준비 중" 알림 처리 |
| `src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx` | 신규 생성 | 196줄 | 예 (`owns`) | 계약 명시 실패 시험 후보 포함 v2 UI/훅 종합 검증 테스트 |
| `REPORT_PGR33-TU3.md` | 신규 생성 | - | 예 (`owns`) | 결과 보고서 |

> **규정 준수 확인**:
> - `owns` 외부 파일 수정 없음 (`git status` 확인 완료).
> - 신규 및 수정 파일 전체 200줄 이하 유지 (`line-guard.mjs` exit 0).
> - BOM 없음.

---

## 3. 1단계: 실패하는 시험 후보 및 초기 실패 확인 로그

계약에 명시된 실패 시험 후보를 `src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx`에 작성하고, 레거시 훅 상태에서 포그라운드 실행하여 실패를 확인했다.

### 초기 실패 실행 로그 원문
```
 RUN  v4.1.12 A:/lanes/pgr33-tu3

 ❯ src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx (1 test | 1 failed) 23ms
     × should create partner via /api/v2/r/edi-partners and save credentials via /api/v2/edi/partners/[id]/credentials 22ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx > EDI Settings UI (v2) > should create partner via /api/v2/r/edi-partners and save credentials via /api/v2/edi/partners/[id]/credentials
AssertionError: expected +0 to be 201 // Object.is equality

- Expected
+ Received

- 201
+ 0 

 ❯ src/components/SCM/edi/__tests__/edi-settings.ui.test.tsx:90:30
     88|     });
     89|
     90|     expect(createRes.status).toBe(201);
       |                              ^
     91|     expect(secretRes.status).toBe(200);
     92|     expect(secretRes.body.credential_set).toBe(true);

 Test Files  1 failed (1)
      Tests  1 failed (1)
```

---

## 4. 2단계: v2 엔드포인트 매핑 및 기능 전환 내역

| 기존 레거시 경로 | 대응 v2 엔드포인트 | HTTP 메소드 | 페이로드/헤더 규격 및 처리 |
|---|---|---|---|
| `GET /api/scm/edi/partners` | `/api/v2/r/edi-partners` | `GET` | `x-company-id` 헤더 전달, 응답 `rows`를 `normalizePartner`로 정규화 |
| `GET /api/scm/edi/partners/${id}` | `/api/v2/r/edi-partners/${id}` | `GET` | `x-company-id` 헤더 전달, 단일 파트너 상세 조회 및 상태 반영 |
| `POST /api/scm/edi/partners` | `/api/v2/r/edi-partners` | `POST` | `party_id`, `partner_code`, `schema_version`, `transport`, `sender_id`, `receiver_id`, `format`, `require_lot`, `default_branch_uid`, `sftp` 매핑 전송 |
| `PATCH /api/scm/edi/partners/${id}` | `/api/v2/r/edi-partners/${id}` | `PATCH` | `row_version` 필수 포함(Zod strict 통과), `rev` 제거 |
| `PATCH ... action: TO_TEST\|GO_LIVE\|PAUSE\|RESUME` | `/api/v2/r/edi-partners/${id}/transition` | `POST` | `{ from: currentStatus, to: targetStatus }` 상태 전이 전달 |
| `DELETE /api/scm/edi/partners/${id}` | `/api/v2/r/edi-partners/${id}/cancel` | `POST` | `{ reason: 'EDI 파트너 삭제' }` 취소(아카이브) 라우트 호출 |
| `POST /api/scm/edi/partners/${id}/test` | *(미배포)* | - | T-S 배포 전까지 `SERVICE_PREPARING` 알림 표시 (`실시간 연결 테스트 기능은 준비 중입니다`) |
| `PUT /api/scm/edi/partners/${id}/secret` | `/api/v2/edi/partners/${id}/credentials` | `POST` | `{ row_version, credential_ref }` 자격증명 참조 키 설정 |
| `DELETE /api/scm/edi/partners/${id}/secret` | `/api/v2/edi/partners/${id}/credentials` | `POST` | `{ row_version, credential_ref: 'NONE' }` 호출 또는 클라이언트 안전 초기화 |

### 정규화 필드 매핑 (`normalizePartner`)
- `partner_id` ↔ `id`
- `client_id` ↔ `party_id`
- `client_name` ↔ `partner_code` / `client_name`
- `rev` ↔ `row_version`
- `has_secret` ↔ `credential_set`

---

## 5. 3단계: 최종 검증 결과 (Exit 0)

### 5-1. 신규 UI 테스트 검증 (`vitest.ui.config.mts`)
```
 RUN  v4.1.12 A:/lanes/pgr33-tu3

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  12:35:32
   Duration  1.30s (transform 82ms, setup 0ms, import 316ms, tests 41ms, environment 772ms)
```

### 5-2. SCM EDI 관련 테스트 전체 검증
```
 RUN  v4.1.12 A:/lanes/pgr33-tu3

 Test Files  9 passed (9)
      Tests  75 passed (75)
   Start at  12:35:39
   Duration  1.16s (transform 2.28s, setup 0ms, import 3.48s, tests 157ms, environment 1ms)
```

### 5-3. 200줄 래칫 가드 (`line-guard.mjs`)
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 5-4. 모달 포털 가드 (`modal-portal-guard.mjs`)
```
[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```

### 5-5. 뷰 인라인 가드 (`view-inline-guard.mjs`)
```
PASS view-inline guard: 0 violations found
```

---

## 6. 처리하지 못한 항목 및 범위 밖 항목
- `POST /api/v2/edi/partners/[id]/test` (T-S 실시간 연결 테스트 서버 라우트): 서버가 아직 미배포("없음") 상태이므로, PLAN.md 지침에 따라 `runConnectionTest` 시 준비 중 알림(`실시간 연결 테스트 기능은 준비 중입니다`)을 표시하도록 안전하게 처리함.
- `owns` 밖 파일 수정 없이 작업을 100% 완수함.
