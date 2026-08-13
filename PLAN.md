# 전자결재 도장(직인) 등록 실기능화 + 승인 애니메이션

## Context

`DigitalStampUploaderModal.tsx`(도장 이미지 업로드 + AI 배경제거(누끼) + OCR 이름대조 + SVG 자동생성)는 완전히 잘 만들어진 UI입니다. 문제는 저장 단계뿐입니다:

1. `src/app/api/workflow/stamp/register/route.ts` — 실제 Firestore 쓰기 코드가 **주석 처리**되어 있고(`// In production: await adminDb.collection('users').doc(user_uid).update({ stamp_url });`), 그냥 `success: true` 가짜 응답만 리턴합니다.
2. `src/components/approval/ApprovalSidebar.tsx`의 `handleSaveStamp`(57-73번 줄)가 보완용으로 직접 쓰는 클라이언트 코드도 `doc(db, "Companies", appUser.company_code, "Users", appUser.uid)`라는 **존재하지 않는 하위컬렉션 경로**입니다(실제 스키마는 `Users`가 최상위 컬렉션). 게다가 `firestore.rules` 최상단의 전역 규칙(`allow write: if false`)에 막혀서 이 경로가 맞았어도 실패했을 겁니다. 이건 API-first 원칙(`AGENTS.md`)에도 어긋나는 클라이언트 직접쓰기입니다 — 삭제 대상.

한번 저장이 되면, `WorkflowApprovalStampBox.tsx`(결재란 UI)는 이미 `appUser?.stamp_url`을 정상적으로 참조하도록 짜여있어서(`ApprovalDocTable.tsx:251,265`) **추가 수정 없이 자동으로 도장이 표시됩니다** — `appUser`가 `Users/{uid}` 문서의 실시간 구독(onSnapshot)이기 때문입니다.

**추가 요청**: 결재 승인 시 도장이 찍히는 순간 간단한 애니메이션 효과.

## 목표

### 1. 도장 등록 서버 API 실제 저장 — `src/app/api/workflow/stamp/register/route.ts`
- `// In production: ...` 주석 처리된 라인을 실제 코드로 교체하세요: 인증된 요청자 본인의 `Users/{uid}` 문서(최상위 컬렉션, `Companies` 하위 아님)에 대해 `target_type`에 따라 다르게 저장하세요.
  - `target_type === 'PERSONAL'`: 요청자 본인의 `Users/{verifiedUid}` 문서에 `stamp_url`, `stamp_verified`(OCR 검증 여부, body에 있으면 반영), `stamp_updated_at` 필드를 `update()`.
  - `target_type === 'CORPORATE'`: 이미 위에서 `ADMIN`/`CEO`/`MASTER` 권한 검증을 통과한 요청이므로, 회사 문서(`Companies/{company_code}`)에 `corporate_seal_url` 필드를 `update()`. `company_code`는 `verifyUser` 결과의 Firestore 유저 데이터에서 가져오세요(이 라우트는 지금 `verifyUser(req)`를 이미 쓰고 있으니 `authResult.userData.company_code`를 그대로 활용하면 됩니다).
- 이 라우트는 이미 `getAdminDb()` 등 필요한 임포트가 없을 수 있으니 필요한 걸 추가하세요.

### 2. 클라이언트 직접쓰기 제거 — `src/components/approval/ApprovalSidebar.tsx`
- `handleSaveStamp`에서 서버 API 호출(1번, `/api/workflow/stamp/register`) 이후에 있는 "2. Firestore 유저 원장 문서에 stamp_url 업데이트" 블록(잘못된 경로로 직접 `updateDoc`하는 코드)을 **완전히 삭제**하세요. 서버 API가 이미 저장을 전담하므로 클라이언트가 다시 쓸 필요가 없습니다.
- 저장 성공 후에는 `appUser`가 실시간 구독 중이므로 별도 로컬 상태 갱신 없이도 화면에 자동 반영됩니다 — 그래도 성공 toast는 그대로 유지하세요.

### 3. 승인 시 도장 애니메이션 — `src/components/workflow/WorkflowApprovalStampBox.tsx`
- 새 dependency 추가하지 마세요(이 프로젝트는 이미 `tailwindcss-animate` 기반 `animate-in` 클래스를 코드베이스 전체에서 쓰고 있습니다 — 같은 관례를 따르세요).
- 각 결재 단계(`step`)가 `status === 'APPROVED'`이고 도장 이미지(`stamp_url`)가 있는 칸에, 도장이 "쾅" 찍히는 느낌의 CSS 애니메이션을 추가하세요: 예를 들어 처음엔 확대되고 투명한 상태(`scale-150 opacity-0`)에서 짧게(150~250ms) 축소되며 나타나는(`scale-100 opacity-100`) 효과에, 살짝 회전(rotate) 임팩트를 주는 바운스 이징을 적용하세요. `tailwind.config.ts`(또는 해당 설정 파일)에 커스텀 keyframe이 필요하면 추가하되, 기존 `animate-in`/`zoom-in` 계열과 충돌하지 않게 이름을 지으세요(예: `stamp-slam`).
- **중요**: 이 애니메이션은 컴포넌트가 처음 마운트될 때(과거에 이미 승인된 문서를 다시 열어봤을 때)마다 매번 재생되면 어색합니다 — 방금 승인이 "새로 일어난" 경우에만 재생되도록, `status`가 `PENDING`/`RESERVED`에서 `APPROVED`로 "바뀌는 순간"을 감지해서(예: 이전 status를 `useRef`나 `useState`로 추적) 그때만 애니메이션 클래스를 붙이세요. 이미 승인 완료 상태로 처음부터 렌더링된 경우에는 애니메이션 없이 바로 도장이 보이면 됩니다.

## 하지 말 것
- 다른 배치(PIN/사번/매트릭스, EDI856, VAT, 캐리어, trade파이프라인, MBO, branches 500 조사)는 이 배치에서 건드리지 마세요.
- `WorkflowApprovalStampBox`의 기존 props/구조(SKIPPED/RESERVED/REJECTED 표시 등)는 그대로 유지하세요 — APPROVED 칸에 애니메이션만 추가하는 겁니다.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. 도장 등록 API가 실제로 Firestore에 쓰는지(주석이 진짜 코드로 바뀌었는지), 본인 문서만 수정 가능한지(PERSONAL) / 관리자만 법인인감 수정 가능한지(CORPORATE) 코드로 확인.
4. `ApprovalSidebar.tsx`의 잘못된 경로 클라이언트 쓰기 코드가 삭제됐는지 확인.
5. 애니메이션이 "새로 승인되는 순간"에만 재생되고, 이미 승인된 문서를 다시 열 때는 재생 안 되는지 로직으로 확인.
6. 결과 보고: 변경된 파일과 각각 무엇이 바뀌었는지 요약.
