# REPORT DOC-L-1 — 사내 문서함 서버 (폴더·문서·버전·권한·용량)

## 1. 수정 및 생성 파일 목록 (owns 대조)

### owns 계약 대상:
- `src/lib/docs/**`
- `src/services/docs/**`
- `src/app/api/docs/**`
- `REPORT_DOC-L-1.md`

### 실제 생성 파일:
- `src/lib/docs/docTypes.ts` (73줄) — 폴더, 접근권한, 문서, 버전, 용량 모델 타입
- `src/lib/docs/docConstants.ts` (28줄) — 5GB 용량 한도, 50MB 파일 크기, MIME 매핑, 레이트리밋
- `src/lib/docs/docAccess.ts` (74줄) — `canAccessFolder` 6개 규칙 순수 함수 및 `isAccessWiderThanParent`
- `src/lib/docs/docAccess.test.ts` (106줄) — 권한 및 상위 폴더 대비 접근 확장 거부 단위 시험 (10개)
- `src/lib/docs/docKeys.ts` (44줄) — R2 비공개 키 생성(`docs/{cc}/{docId}/v{n}.{ext}`) 및 경로 세그먼트 탐색 방지
- `src/lib/docs/docKeys.test.ts` (40줄) — 키 검증 및 `../`, 특수문자, 비인가 확장자 거부 시험 (6개)
- `src/lib/docs/docFileValidator.ts` (66줄) — 앞 8KB 헤더 매직 넘버 검증 (PDF, PNG, JPEG, Office PK, HWP OLE, TXT)
- `src/lib/docs/docTokens.ts` (39줄) — 제목 및 태그 소문자 접두사 검색 토큰 생성 (2~10자)
- `src/lib/docs/docTransitions.ts` (37줄) — 상태 전이 제어 (ACTIVE↔ARCHIVED, ACTIVE/ARCHIVED→DELETED, legal_hold 잠금)
- `src/lib/docs/docFeatureFlag.ts` (22줄) — 글로벌 `isDocLibraryReady` 및 회사별 `docLibraryPilot` 플래그 확인
- `src/lib/docs/docStorage.ts` (116줄) — R2 클라이언트 기반 presigned PUT/GET, HEAD, 8KB 범위 읽기, DELETE
- `src/services/docs/docUsageService.ts` (46줄) — `DocUsage/summary` 트랜잭션 증감 및 5GB 한도 검사
- `src/services/docs/docAuditService.ts` (75줄) — `logAuditAction` 및 WORM 해시 체인 감사로그(`logWORMEvent`)
- `src/services/docs/docLinkService.ts` (74줄) — 결재(`canSeeApproval`) 및 무역(`resolveTradeAccess`) 원본 권한 재검증
- `src/app/api/docs/folders/route.ts` (137줄) — GET(트리 조회), POST(새 폴더 생성)
- `src/app/api/docs/folders/[id]/route.ts` (105줄) — PATCH(폴더명, 접근권한, 관리자 수정)
- `src/app/api/docs/route.ts` (101줄) — GET(폴더 필터, 검색 토큰, 상태 필터, 메모리 정렬 목록)
- `src/app/api/docs/upload-intent/route.ts` (157줄) — POST(R2 업로드 인텐트, 멱등성 캐시, 5GB 용량 검사)
- `src/app/api/docs/[id]/versions/[n]/commit/route.ts` (94줄) — POST(R2 HEAD 크기 확인, 8KB 헤더 검사 후 READY 확정)
- `src/app/api/docs/[id]/download/route.ts` (121줄) — GET(5분 서명 URL 발급, 원본/폴더 권한 미달 시 404 마스킹)
- `src/app/api/docs/link/route.ts` (115줄) — POST(결재/무역 서류 참조 연결)
- `src/app/api/docs/[id]/route.ts` (172줄) — PATCH(메타데이터, legal_hold), DELETE(소프트 삭제)
- `src/app/api/docs/usage/route.ts` (28줄) — GET(스토리지 용량 요약 조회)
- `src/app/api/docs/route.test.ts` (152줄) — 라우트 단위 시험 (6개)

## 2. 검증 (verify) 실제 실행 결과 및 종료 코드

### 1) 단위 시험 (Vitest)
```bash
npx.cmd vitest run src/lib/docs src/app/api/docs
```
- 결과: **4 passed (4), 22 tests passed (22)**
- 종료 코드: `0`

### 2) ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/docs src/services/docs src/app/api/docs
```
- 결과: **0 warnings, 0 errors**
- 종료 코드: `0`

### 3) 에러 누출 가드 (error-leak-guard)
```bash
node scripts/harness/error-leak-guard.mjs
```
- 결과: `[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94) PASS`
- 종료 코드: `0`

### 4) KST 가드 (kst-guard)
```bash
node scripts/harness/kst-guard.mjs
```
- 결과: `PASS: KST 래칫 기준선 검사를 통과했습니다.`
- 종료 코드: `0`

### 5) 라인수 가드 (wc -l <= 199)
- 생성된 24개 모든 파일이 199줄 이하 (최대 파일: 172줄)

## 3. 미완료 항목
- 없음 (모든 SPEC §1~§4, §6, §7 계약 구현 완료).

## 4. 범위 밖 발견 사항 및 규칙/인덱스 보고

1. **사용자 부서 필드명 확인 결과 (`SPEC.md` §3)**:
   - `Users/{uid}` 및 `userData`에서 부서 필드는 `department`, `department_id`, `departments` 배열이 혼용되어 쓰이고 있음을 확인하였습니다.
   - 이에 따라 `canAccessFolder` 구현 시 `[user.department, user.department_id, ...(user.departments || [])]`를 통합 매핑하여 누락 없이 안전하게 판정하도록 설계하였습니다.
2. **상태 머신 (`src/lib/state-machines/assertTransition.ts`)**:
   - `src/lib/state-machines/assertTransition.ts` 파일이 `owns` 계약 범위 밖이므로 직접 수정하지 않고, `src/lib/docs/docTransitions.ts`에 독립적으로 `DOC_LIBRARY` 전이 검증 로직(`assertDocTransition`)을 구현하였습니다.
3. **Firestore 규칙 및 인덱스 (`SPEC.md` §2.5)**:
   - 사내 문서함 화면은 GET API를 통해서만 데이터를 조회하므로 `firestore.rules` 수정 없이 서버 보안 규칙이 유지됩니다.
   - 복합 인덱스 추가 대신 `where folder_id == X` 단일 필터 후 메모리 정렬을 채택하여 `firestore.indexes.json` 변경 없이 즉시 배포 가능합니다.
