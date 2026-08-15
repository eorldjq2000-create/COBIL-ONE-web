# P0 보안 수정: 엑셀 일괄 업로드를 서버 API로 전환

## 배경
외부 검수 보고서(`MY-DB 전체 검수 보고서.md`)에서 지적한 P0 항목. Claude가 직접 코드를 읽어 재현·확인했다.

`src/hooks/useExcelUploader.ts`가 클라이언트 컴포넌트에서 `writeBatch(db)`로 `Companies/{cc}/Items`, `Companies/{cc}/JournalEntries`, `Companies/{cc}/Clients`에 **서버 검증 없이 직접** 씀. 이 훅은 죽은 코드가 아니라 `src/components/dashboard/AiSearchTab.tsx` → `LocalAiResultView.tsx`의 "업로드" 버튼에서 실제로 호출되는, 로그인한 사용자라면 누구나 도달 가능한 기능이다.

문제점(전부 확인함):
1. 프로젝트 자체 규칙("핵심 비즈니스 로직 API 처리 규칙", `AGENTS.md`) 위반 — 재고/전표/거래처 같은 무결성이 중요한 데이터를 클라이언트 SDK로 직접 씀
2. 서버 측 권한 재검증 없음 — 프론트에서만 `company_code`를 넣고 그대로 신뢰
3. 일반전표(`JournalEntries`)에 차변=대변 합계 검증이 전혀 없음
4. `created_at: new Date().toISOString()`, 전표일자 기본값 `new Date().toISOString().slice(0,10)` — KST가 아닌 UTC 그대로 저장(AGENTS.md의 KST 규칙 위반, 자정 전후 날짜 어긋남)
5. 중복 업로드 방지(멱등성) 없음, 감사 로그 없음

## 수정 방향

### 1. 신규 API 라우트: `src/app/api/dashboard/excel-upload/route.ts`
- `verifyUser()` 또는 기존 패턴(`verifyFirebaseIdToken` / `decodedToken`, 이 프로젝트에서 실제 쓰이는 방식 확인 후 통일)으로 인증
- 회사 코드는 클라이언트가 보낸 값이 아니라 **서버에서 검증된 사용자의 `company_code`**를 사용
- 타입별 권한 재검증(`checkWritePermission`, `src/utils/permissions.ts`):
  - `items` → `canManageWarehouse` (기존 `src/app/api/inventory/items/route.ts`와 동일 키 사용)
  - `entries` → `canWriteFinance` (기존 `src/app/api/finance/journal-entries/route.ts`와 동일 키 사용)
  - `clients` → 코드베이스에서 거래처(Clients) 쓰기에 이미 쓰이는 권한 키가 있는지 먼저 grep으로 확인하고 있으면 그대로 재사용. 없으면 `canWriteScm` 또는 master/admin 전용으로 보수적으로 제한(임의로 새 권한 키를 만들지 말 것 — 기존 패턴 우선)
- Zod로 요청 바디(엑셀에서 파싱된 행 배열, `detectedType`) 검증: 필수 필드, 타입, 수량 범위 등
- `entries` 타입은 행 단위로 `debit === credit`을 서버에서 검증하고, 불일치 행은 전체 배치를 거부(부분 반영 금지)
- 날짜/타임스탬프는 서버에서 KST 기준으로 생성(이 프로젝트의 기존 KST 유틸이 있으면 재사용, 없으면 UTC+9 오프셋으로 직접 계산 — `new Date().toISOString()` 그대로 쓰지 말 것)
- 멱등성: 업로드 파일명+행수+사용자+분단위 타임스탬프 등으로 해시를 만들어 `Companies/{cc}/Idempotent_Hashes`(기존 `finance/fallback/route.ts`에서 쓰는 것과 같은 컬렉션 패턴이 있으면 재사용) 문서로 중복 체크
- 실제 쓰기는 `firebase-admin`의 `writeBatch`/트랜잭션으로 수행
- 업로드자 uid, 시각(KST), 원본 파일명, 처리 건수를 감사 로그(`Companies/{cc}/AuditLogs` 등 기존 감사로그 컬렉션이 있으면 그걸 재사용)에 기록

### 2. `src/hooks/useExcelUploader.ts` 수정
- `parseExcelFile`(클라이언트에서 엑셀 파일을 읽고 미리보기용으로 파싱하는 부분)은 그대로 유지 — 실제 Firestore 쓰기가 없는 순수 파싱이라 문제없음
- `uploadToFirebase` 함수만 교체: 기존처럼 `writeBatch(db)`를 직접 쓰지 말고, 인증 토큰과 함께 새 API 라우트(`POST /api/dashboard/excel-upload`)를 `fetch` 호출하도록 변경
- 이 훅의 반환값 인터페이스(`excelData`, `fileName`, `detectedType`, `isUploading`, `parseExcelFile`, `uploadToFirebase`, `handleReset`)는 그대로 유지 — `AiSearchTab.tsx`/`LocalAiResultView.tsx`가 이 계약에 의존하므로 이름/시그니처를 바꾸지 말 것
- 성공/실패 토스트 메시지, 업로드 후 상태 리셋 등 기존 UX는 그대로 유지

### 3. 참고
- 파일 크기는 200줄 넘지 않게(신규 파일 원칙) — API 라우트가 커지면 Zod 스키마/검증 로직/실제 쓰기 로직을 별도 파일로 분리해도 됨

## 검증
1. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건
2. `npm run lint` — 0 warnings
3. `npx vitest run` — 기존 41개 테스트 통과 유지, 가능하면 새 API 라우트에 대한 간단한 유닛 테스트 추가(인증 없으면 401, 권한 없으면 403, 차대변 불일치 시 400, 정상 케이스는 batch write 성공 — 기존 `route.test.ts` 패턴 참고)
4. `npm run build` — 정상 완료
5. `AiSearchTab.tsx`/`LocalAiResultView.tsx`를 고치지 않고도 정상 동작하는지(훅 인터페이스가 그대로인지) 확인
6. 커밋만 하고 **push는 하지 말 것** — Claude가 직접 검증한 뒤 push는 별도로 지시한다.
