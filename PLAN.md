---
intent: "W4 기반 X-S — 공유 지점·권리 가드와 오프라인 큐의 v2 인터페이스를 고정하고 회사 UUID·계정 격리·첨부 재시도 경계를 바로잡는다."
risk: high
bundle: "여러 업무가 함께 소비하는 지점·구독 가드·오프라인 재전송의 입력과 반환 모양을 한 번에 동결해야 후속 화면 계약의 중간 상태가 깨지지 않는다."
owns:
  - "src/components/SubscriptionGuard.tsx"
  - "src/components/billing/billingAccessGuard.ts"
  - "src/components/common/BranchMultiSelect.tsx"
  - "src/components/common/branchMultiSelect.logic.ts"
  - "src/contexts/OfflineSyncQueueContext.tsx"
  - "src/hooks/useBranchList.ts"
  - "src/hooks/useOfflineSyncQueue.ts"
  - "src/hooks/offline-sync/types.ts"
  - "src/hooks/offline-sync/processEnqueue.ts"
  - "src/hooks/offline-sync/processFlush.ts"
  - "src/hooks/offline-sync/flushHelpers.ts"
  - "src/hooks/offline-sync/moveToDLQ.ts"
  - "src/hooks/offline-sync/resourceMap.ts"
  - "src/hooks/offline-sync/pendingQueueView.logic.ts"
  - "src/hooks/offline-sync/flushHelpers.path.test.ts"
  - "src/hooks/offline-sync/pendingQueueView.logic.test.ts"
  - "src/hooks/offline-sync/sessionScope.ts"
  - "src/hooks/offline-sync/fileUpload.ts"
  - "src/hooks/offline-sync/queueStore.ts"
  - "src/hooks/offline-sync/w4_scope.test.ts"
  - "src/components/common/__tests__/w4_shared.ui.test.tsx"
  - "src/components/common/__tests__/w4_offline.ui.test.tsx"
  - "tests/e2e/w4/x.spec.ts"
  - "tests/pg/w4_x_offline.test.ts"
  - "REPORT_W4_X-S.md"
  - "src/hooks/useBranchSwitchTransition.ts"
  - "src/hooks/branchSwitchTransition.logic.ts"
  - "src/hooks/branchSwitchTransition.logic.test.ts"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/hooks/offline-sync src/hooks/v2 src/lib/v2 와 rg -n -l useOfflineSyncQueue·SubscriptionGuard·useBranchList 검색 src apps scripts tests 로 추적 파일과 소비자 89파일을 확인했다. Get-Content 로 flushHelpers.ts의 company_code 헤더 대입과 인증 실패 빈 문자열 처리, useOfflineSyncQueue.ts의 계정 공통 저장 키, useBranchList.ts의 옛 회사 API를 확인했다. sessionScope.ts, fileUpload.ts, queueStore.ts와 w4 시험 및 보고서는 이 계약에서 새로 만들 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native src/hooks/offline-sync && npx.cmd vitest run --configLoader native -c vitest.ui.config.mts && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd playwright test tests/e2e/w4/x.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 2
prior_failure:
  - "1차 뒤 클로드 검증: tsc 실패(src/components/common/__tests__/w4_shared.ui.test.tsx 50·66·84·94행 ModuleId 에 없는 값 accounting), UI 13건 실패(src/app/[lang]/settings/__tests__/offlineQueue·offlineRecovery·syncCenter.ui.test.tsx — 오프라인 재전송이 이제 인증 토큰 없으면 AUTH_REQUIRED 로 실패하는데 기존 시험은 토큰 없이 재전송을 기대)."
open:
  - "C-U의 동시 401 갱신·회사 선택 인터페이스와 B-S의 실제 권리 조회가 합류해야 통합 완료를 판정한다. C-U가 기존 R2 모드404인 파일 upload 경로를 보강한 뒤 첨부 관통 시험을 실행한다."
  - "공개 URL을 돌려주는 기존 R2Uploader와 그 소비자 전환, 포털 정의 분리, 크론·옛 실행기 삭제는 후속 X 계약 범위다."
  - "실제 Supabase·PG·R2 실행 가능 여부와 partners-recruiting 등 외부 저장소 소비자는 미확인이다."
---

## 실행 범위와 고정 규칙
읽기 조사 기준은 A:/lanes/pgr2int의 위 HEAD다. 후속 구현은 그 기준의 별도 레인 루트에서만 실행한다.
이번 계약은 기반 공유 인터페이스 부분이다. X 전체 316개 공유 UI·48개 옛 route·162개 Firebase 해소 완료를 뜻하지 않는다.
포그라운드로만 실행한다. 하위 에이전트 금지. 커밋·push 금지. 배포·미리보기 배포 금지.
UTF-8 BOM 없이 작성한다. 파일당 200줄 이하로 분리하며 단언 삭제·압축·완화 금지, 기준선 완화 금지.
설계 문서 읽지 마라. 필요한 사실과 인계 조건은 이 계약 본문에 직접 적었다.
A:/lanes/_K_RULES.md와 저장소 AGENTS.md·.agents/rules/common-security.md §12를 읽고 따른다.
_K_RULES의 서버·공용 v2 수정 금지는 그대로 적용한다. src/server·API·src/lib/v2·src/hooks/v2는 읽기 전용이다.
owns는 정확한 파일 목록이다. 그 밖의 파일 추가·수정·삭제 금지. 추가 분리가 필요하면 계약 소유권부터 다시 고정한다.
시작·종료 git status --short와 git diff --name-only를 보고하고 기존 slotManifest.generated.ts 변경을 보존한다.
새 의존성·Firebase 호환 쓰기·옛 API 폴백·성공 토스트만 남기기·가짜 UUID/기본 수량 금지.

## 필요한 사실과 인계 인터페이스
- 현재 v2Fetch는 companyId를 x-company-id, branchId를 x-branch-id로 보내고 v2Mutate는 같은 작업의 멱등 키를 보존한다.
- 현재 오프라인 PendingAction은 company_code만 선택적으로 보유하고, flushHelpers는 이를 x-company-id로 보낸다.
- 현재 큐 저장 키는 cobil_offline_sync_queue 하나다. 다른 로그인 계정의 항목을 읽거나 전송할 수 있는 구조다.
- checkServerWinsConflict는 Firestore 조회 예외 때 false를 반환한다. 새 경로에서 예외를 충돌 없음으로 취급하지 않는다.
- useBranchList의 공개 반환형은 branches: {uid,name}[]와 loading이다. 외부 소비자가 있으므로 기존 이름·호출 인자를 유지한다.
- 지점 데이터는 /me.profile.branches의 id/code/name을 사용한다. HQ·ALL은 화면의 전체 보기 선택값이며 HTTP UUID 자리에 보내지 않는다.
- SubscriptionGuard는 appUser.activeModules·moduleAccess·subscriptionStatus를 읽는다. B-S가 권리를 산정하고 C-U가 /me에 연결한다.
- 회사 관리자도 검증된 권리·유효기간이 있어야 한다. 권리 조회 실패·미확인 필드가 무제한 이용으로 바뀌면 실패다.
- 파일 서버의 기존 순서는 POST /api/v2/files/upload-intent → 업로드 → POST /api/v2/files/{id}/complete다.
- intent 입력은 original_name,mime_type,size_bytes,sha256,owner_type,owner_id,purpose다. 반환은 file_id,upload_url,upload_token,expires_at다.
- 파일은 AVAILABLE 확인 뒤 file_id로 연결한다. 원래 입력 열이 파일 UUID를 지원하지 않으면 임의 URL/새 필드를 만들지 않고 전송을 보류한다.
- C-U는 lib/v2의 인증·프로필·갱신과 locale를 단독 수정한다. X는 w4.x 이름공간의 키·4개 번역을 REPORT에 제출하고 C-U가 직렬 반영한다.
- 공통 송신·응답 열·파일 서버의 보안 수정이 필요하면 C-U로 사실·실패 입력·파일:줄을 인계한다. X가 소유권을 가져오지 않는다.

## 할 일 1번 — 실패하는 시험 먼저
1. w4_scope.test.ts: A계정/회사1 큐를 남긴 뒤 B계정/회사2로 바꾸어도 A항목 네트워크 전송·화면 노출 0임을 먼저 실패로 확인한다.
2. w4_offline.ui.test.tsx: 기존 company_code 항목, UUID 없는 항목, 탈퇴 계정 항목은 보존·격리하고 요청 0을 단언한다.
3. w4_shared.ui.test.tsx: 실제 가드·지점 선택을 렌더한다. 권리 없음/만료/조회 실패 차단과 정상 권리 입장을 각각 단언한다.
4. 첨부 2개 중 2번째 실패 후 재시도해 첫 파일 중복 생성 0, 본문 DML 0, 원래 본문·작업 키 보존을 단언한다.
5. 기존 원문 검사 시험은 검색해 찾고 동등 이상 행동 단언으로 옮긴다. 실패 원인·명령·exit code·Tests 원문을 REPORT 첫 절에 남긴다.

## 할 일 2번 — 계정·회사·지점과 재전송
1. PendingAction에 검증된 authUserId/companyId/branchId 범위를 추가한다. 기존 공개 필드는 삭제하지 않고 company_code를 UUID로 추측 변환하지 않는다.
2. 새 항목은 로그인 사용자의 /me 소속으로 각인한다. 과거 항목은 신뢰할 출처로 소유자를 증명하지 못하면 수동 검토로 격리한다.
3. IndexedDB 키·BroadcastChannel·브라우저 잠금을 계정/회사 단위로 분리한다. 여러 탭이 같은 항목을 성공 처리해도 결과는 한 번이다.
4. 저장과 상태 갱신은 잠금 안의 최신 큐를 기준으로 한다. 저장 실패를 성공으로 알리지 않고 페이지 종료 때 오래된 스냅샷으로 덮어쓰지 않는다.
5. useBranchSwitchTransition의 Firestore 캐시 삭제·강제 새로고침을 범위별 v2 캐시 무효화로 교체한다. 로그아웃/회사 전환 때 진행 요청을 취소하고 이전 응답을 폐기한다. 같은 계정 토큰 갱신은 작성 상태와 작업 키를 유지한다.
6. 전송 직전에 현재 계정·허용 회사/지점·자원 쓰기 허용·row_version을 검사한다. 인증 조회 실패면 네트워크 0이다.
7. 빈 값/null/공백/중복 UUID/대소문자/%2C·쉼표 목록·외부 회사·권한 밖 지점을 시험한다. 서버는 권한의 최종 판단자다.
8. 409는 덮어쓰지 않고 충돌로 보존, 401/MFA는 C-U의 공통 갱신·승급을 사용, 500/timeout은 한정 재시도한다. 키를 새로 만들지 않는다.
9. readOnly 자원은 큐에 쓰지 않는다. 지원하지 않는 입력을 filterAllowedFields로 조용히 버리고 성공시키지 않는다.

## 할 일 3번 — 첨부·공유 소비자
1. 파일 intent·업로드·complete별 완료 식별자를 저장한다. 실패한 단계만 재시도하고 본문 저장은 모든 필수 첨부 확인 뒤 한 번 실행한다.
2. 브라우저에서 외부 저장소에 직접 PUT하지 않는다. 기존 같은 출처 파일 업로드 경계와 C의 서버 공용 송신을 소비한다.
3. 원본 파일명·서명 URL·upload_token·본문·개인정보를 로그/DLQ/REPORT에 쓰지 않는다. DLQ는 로컬 범위와 일반화한 실패 코드만 사용한다.
4. export·props·반환 모양의 소비자를 rg -n으로 src/apps/scripts/tests/packages 전수 추적한다. 외부 저장소 경로는 미확인으로 남긴다.
5. 소유 밖 소비자 변경이 필요하면 호환성을 유지하고 인계한다. R2Uploader의 공개 URL 계약을 이번에 file_id 문자열로 몰래 바꾸지 않는다.
6. UI는 실제 ResourceDef.listColumns만 가짜 응답에 사용한다. 허구 열, 입력 버림, readOnly 쓰기 방지 단언을 둔다.
7. label·aria-label·키보드 조작·focus 복귀·오류 안내·축소 모션을 확인한다. web-interface-guidelines·design-review를 수용 기준으로 쓴다.

실제 인증 E2E는 trace/screenshot/video를 끄고 토큰·TOTP QR·개인정보가 산출물에 저장되지 않게 한다.

## 완료 판정 명령과 보고
verify의 && 명령은 cmd.exe /d /c에서 순서대로 포그라운드 실행한다. 무거운 PG/빌드 검증은 전체 레인 합계 동시 2개 이하다.
첫 시험은 npx.cmd vitest run --configLoader native src/hooks/offline-sync/w4_scope.test.ts 로 실행한다.
최종 verify 외에 npm.cmd audit --omit=dev --json을 실행해 시작값과 종료값을 REPORT에 기록한다.
기준은 moderate 13·high 0·critical 0이며 시작 시 더 낮으면 그 값을 유지한다. 수량 증가·조회 실패는 검증 실패다.
취약점 때문에 생긴 audit 원문 exit code와 수량 비교 판정을 따로 적고, 기준선·예외 목록을 늘리지 않는다.
node scripts/harness/firebase-ratchet.mjs의 전체 시작/종료 수치와 이 owns의 실제 제거 파일 집합을 분리해 기록한다.
실제 셸 로그인 후 x.spec.ts에서 큐 저장→단절→재접속→회사 전환→첨부 재시도를 클릭한다. route stub만으로 PASS 금지.
관측은 v2 경로·메서드·회사/지점·동일 멱등 키·응답과 PG 행/감사 재조회다. 인증 헤더 값과 개인정보는 기록하지 않는다.
REPORT에 호출부 표·DTO·키/번역 인계·변경 파일·실패 보존·각 명령 exit code·Test Files/Tests·skip을 적는다.
필수 흐름 미실행·SKIP·미합류 인터페이스가 있으면 부분/차단이다. 기반 부분 통과와 X 전체 완료를 구분한다.
서버 연결 이정표의 최종 승인은 클로드 주관 security-audit run-1~3 순차 완료와 각 두 검증기 통과 후다.


## 2차 (attempt 2) — 이 절만 하면 된다
설계 문서는 읽지 마라. 1차 구현은 커밋돼 있다.
1. w4_shared.ui.test.tsx 의 ModuleId 값을 실제 ModuleId 정의에 있는 값으로 고친다(타입 단언·any 로 덮지 마라).
2. settings 시험 3파일(offlineQueue·offlineRecovery·syncCenter.ui.test.tsx — owns 에 추가로 간주)의 실패 13건을 하나씩 판정한다:
   - 새 동작(인증 없으면 재전송하지 않고 대기열에 보존, 인증 후 재전송)이 맞으면, 시험이 인증된 세션을 주입하도록 고치고 같은 강도로 단언한다. 그리고 "토큰 없을 때 재전송 안 하고 데이터 보존"을 단언하는 시험을 하나 추가한다.
   - 새 동작이 데이터를 잃거나(대기열 삭제) 사용자에게 아무 안내 없이 멈추면 그건 코드 결함이니 코드를 고친다.
   - 단언 삭제·완화 금지. 바꾼 시험마다 파일:줄 전후와 판정 근거를 REPORT 표로.
3. tsc·UI 전체·offline-sync·PG 를 포그라운드로 돌려 원문 줄을 REPORT 에.
