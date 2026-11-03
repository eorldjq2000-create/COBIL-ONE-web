# SPEC — 문서관리(사내 문서함)

> 근거: PRD.md · 코드 조사 2026-11-03 작업 트리. 확인 못 한 것은 "확인 필요"로 표기.

## 1. 재사용할 기존 코드
| 용도 | 경로 |
|---|---|
| 인증·회사코드 | `verifyUser` — `src/lib/api-auth.ts` |
| 오류 응답 | `apiError` — `src/lib/apiErrorResponse.ts` |
| 레이트리밋 | `checkRateLimit(key, limit, windowSec)` — `src/lib/rateLimit.ts` L14 |
| 비공개 R2 presign 패턴(키 검증·300초) | `src/lib/trade/adapters/tradeObjectStore.ts`(`assertSegment`, `createR2TradeStore`) |
| R2 클라이언트 | `src/lib/r2.ts`(`r2Client`) — 모듈 로드 시 throw 하지 않음(✓). `assets/upload-url` 은 로드 시 throw → 재사용 금지 |
| 파일 머리 검사 | `validateFileHeader` — `src/lib/guards/fileUploadGuard.ts`, PDF 검사 `src/lib/trade/uploadSafety.ts` |
| 감사 | `logAuditAction(tx, db, payload)` — `src/utils/auditLogger.ts` L46 |
| 플래그 판정 패턴 | `isTradeOpen` — `src/lib/trade/tradeAccess.ts` L55 |
| KST | `toKstDateString`, `toKstDateTimeString` — `src/lib/kst.ts` |

## 2. 데이터 모델 (모두 `Companies/{cc}/…`, 서버만 쓰기 — `firestore.rules` L5 `write:false`)
### 2.1 `DocFolders/{folderId}`
| 필드 | 타입 | 비고 |
|---|---|---|
| name | string 1~60 | 같은 부모 안 중복 금지 |
| parent_id | string\|null | 깊이 ≤3 (`depth` 저장) |
| depth | 1\|2\|3 | |
| access | `{ mode: 'ALL'\|'MANAGERS'\|'LIST', departments: string[], uids: string[] }` | 하위 폴더는 부모보다 넓힐 수 없음(서버 검사) |
| managers | string[] (uid) | 폴더 관리자 |
| created_by, created_at, updated_at | | serverTimestamp |

### 2.2 `Documents/{docId}`
| 필드 | 타입 | 비고 |
|---|---|---|
| folder_id | string | |
| title | string 1~120 | |
| description | string ≤500 | |
| tags | string[] ≤10, 각 ≤20 | |
| search_tokens | string[] | 제목·태그 소문자 접두(2~10자) — `array-contains` 검색 |
| kind | `'FILE'\|'LINK_APPROVAL'\|'LINK_TRADE'` | LINK 는 원본 참조만 |
| source_ref | `{ type, id }`\|null | LINK 일 때 원본 문서 ID |
| current_version | number | FILE 만 |
| mime, size_bytes, ext | | 현재 버전 |
| status | `'ACTIVE'\|'ARCHIVED'\|'DELETED'` | |
| legal_hold | bool | true 면 삭제·보관 거부 |
| retention_until | `YYYY-MM-DD`\|null | |
| ai_indexable | bool (기본 false) | RAG 대상 동의 |
| text_status | `'NONE'\|'PENDING'\|'DONE'\|'FAILED'` | v1 은 항상 NONE |
| created_by, created_at, updated_at, deleted_at | | |

### 2.3 `Documents/{docId}/Versions/{n}` (n = "1","2",…)
`{ r2_key, mime, size_bytes, sha256, uploaded_by, uploaded_at, note? , state: 'PENDING'|'READY' }`
- R2 키: `docs/{cc}/{docId}/v{n}.{ext}` — `assertSegment` 로 cc·docId 검사. 공개 도메인 경로(`uploads/…`)와 분리.

### 2.4 `DocUsage/summary` — `{ bytes_total, doc_count }` 트랜잭션으로 증감(용량 한도 D-DOC-1).

### 2.5 인덱스·규칙
- 목록: `where folder_id == X` + `orderBy updated_at desc` → **복합 인덱스 1개 필요**(`Documents: folder_id ASC, updated_at DESC`). 검색: `search_tokens array-contains` 단일 → 인덱스 불필요.
- `firestore.indexes.json` 은 관리자 앱과 parity 게이트(`scripts/harness/indexes-parity.mjs`) 대상 → **계약은 인덱스 추가 대신 `where folder_id` 만 쓰고 메모리 정렬(폴더당 최대 500건)**. 인덱스 추가는 MERGE-ADMIN 후 목록으로 처리.
- `firestore.rules` 변경 필요 없음: 화면은 **GET API 로만** 읽는다(클라이언트 SDK 직접 구독 안 함 — 폴더 권한을 규칙으로 표현하기 어려움).

## 3. 권한 판정 `canAccessFolder(user, folder)` (`src/lib/docs/docAccess.ts`, 순수 함수)
1. master·admin → 전부. 2. folder.managers 포함 → 관리. 3. mode ALL → 읽기. 4. MANAGERS → `permission_level ≥ 7` 읽기. 5. LIST → `uids` 포함 또는 `user.department ∈ departments` 읽기. 6. 그 외 거부.
- 사용자 부서 필드명 `Users.department` — **확인 필요**(계약 1단계에서 grep, 다르면 REPORT).
- 쓰기(올리기·새 버전·보관): master·admin·폴더 관리자만.
- LINK 문서는 추가로 원본 권한 재확인: 결재 = 기안자·결재선·관리자(결재 GET 라우트와 같은 함수 — `src/app/api/approval/doc/route.ts` 읽기 판정 재사용, 함수명 확인 필요), 무역 = `resolveTradeAccess(...).v`(`src/lib/trade/tradeAccess.ts`).

## 4. API (전부 `verifyUser` + 회사코드 + 플래그 검사, 오류 `{ error: CODE }`)
| 메서드·경로 | 요청(zod) | 응답 | 오류 | 레이트리밋 |
|---|---|---|---|---|
| GET `/api/docs/folders` | — | 접근 가능한 폴더 트리 | 403 FEATURE_OFF | 60/분 |
| POST `/api/docs/folders` | `{ name, parent_id?, access, managers? }` | `{ id }` | 400 INVALID_INPUT, 409 NAME_TAKEN, 409 TOO_DEEP, 403 FORBIDDEN | 20/분 |
| PATCH `/api/docs/folders/[id]` | `{ name?, access?, managers? }` | `{ ok }` | 409 ACCESS_WIDER_THAN_PARENT | 20/분 |
| GET `/api/docs?folder=&q=&status=` | q 2~20자 | `{ items[≤100], truncated }` | 403 | 60/분 |
| POST `/api/docs/upload-intent` | `{ folder_id, title, file_name, mime, size_bytes, doc_id? , idempotency_key(uuid) }` | `{ doc_id, version, upload_url, expires_in:300 }` | 413 FILE_TOO_LARGE, 415 UNSUPPORTED_TYPE, 507 QUOTA_EXCEEDED, 503 STORAGE_NOT_CONFIGURED | 20/분 |
| POST `/api/docs/[id]/versions/[n]/commit` | `{ sha256 }` | `{ ok }` — HEAD 로 크기 확인 + 앞 8KB 머리 검사 후 READY | 409 UPLOAD_MISSING, 400 TYPE_MISMATCH | 20/분 |
| GET `/api/docs/[id]/download?v=` | — | `{ url, expires_in:300 }`(no-store) | 404 NOT_FOUND(권한 없음도 404) | 60/분 |
| POST `/api/docs/link` | `{ folder_id, type:'APPROVAL'\|'TRADE', source_id }` | `{ doc_id }` | 404 SOURCE_NOT_FOUND, 409 ALREADY_LINKED | 20/분 |
| PATCH `/api/docs/[id]` | `{ title?, description?, tags?, status?, legal_hold?, ai_indexable?, retention_until? }` | `{ ok }` | 409 LEGAL_HOLD, 409 INVALID_STATUS | 20/분 |
| DELETE `/api/docs/[id]` | — | 소프트 삭제 | 409 LEGAL_HOLD | 10/분 |

- 멱등: upload-intent 는 `idempotency_key` 로 `Companies/{cc}/System_Idempotency_Logs`(기존 컬렉션, `src/app/api/qms/attachments/extend/route.ts` L56) 재사용.
- 허용 MIME: pdf, png, jpeg, docx, xlsx, pptx, hwp(`application/x-hwp`·`application/haansofthwp` — 확인 필요), txt. 50MB.
- 상태 전이: ACTIVE↔ARCHIVED, ACTIVE/ARCHIVED→DELETED(legal_hold=false). `src/lib/state-machines/assertTransition.ts` 에 `DOC_LIBRARY` 도메인 추가.

## 5. 화면 상태
| 상태 | 표시 |
|---|---|
| 로딩 | 폴더·목록 스켈레톤 |
| 빈 폴더 | "문서가 없습니다" + (쓰기 권한 시) [올리기] |
| 오류 | 토스트 + 다시 시도 |
| 권한 없음 | 폴더가 트리에 안 나옴. 직접 주소 접근 시 "볼 수 있는 문서가 없습니다" |
| 플래그 off | 준비 중 안내(PRD §5) |
| R2 미설정 | 목록은 보이고 [올리기] 비활성 + "파일 저장소가 아직 연결되지 않았습니다(관리자 문의)" |

## 6. 감사로그 (`logAuditAction`)
DOC_FOLDER_CREATE/UPDATE, DOC_UPLOAD(버전), DOC_DOWNLOAD(문서·버전·사용자), DOC_LINK, DOC_ARCHIVE, DOC_DELETE, DOC_LEGAL_HOLD. 파일 내용·서명 URL 은 기록 금지.

## 7. 시험 목록
- `docAccess.test.ts`: 6개 규칙 + 하위 폴더 넓힘 거부.
- `docKeys.test.ts`: 키 경로·세그먼트 검사(`../`, 슬래시 거부).
- 라우트 시험: 권한 없는 폴더 목록 제외, 다운로드 404, 용량 초과 507, R2 env 없음 503, 멱등 재요청 같은 doc_id, legal_hold 삭제 409, LINK 원본 권한 없음 404, 응답에 `assets.cobil.kr` 문자열 없음.
- 화면: 빈/오류/플래그 off 렌더 시험.
