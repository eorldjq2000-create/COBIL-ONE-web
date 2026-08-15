# 200줄 초과 파일 배치 마무리 (이어서 진행 — 작은 수정 3건)

이전 라운드에서 8개 파일 리팩터링을 진행했고, 7개는 이미 200줄 이하 + tsc 클린 확인됨. 아래 3건만 마저 고치면 이번 배치 전체가 끝난다.

## 1. `ApplyForm.tsx` 200줄 이하로 마무리 (현재 203줄, 3줄 초과)

`src/app/[lang]/apply/link/[token]/ApplyForm.tsx`의 `handleSubmit` 함수(이력서/사진 업로드 URL 발급 → 스토리지 업로드 → `/api/apply` 제출까지 이어지는 로직, 약 42~135번째 줄)를 `src/app/[lang]/apply/link/[token]/useApplySubmission.ts` 훅으로 추출한다.
- API 페이로드 필드명(`companyCode`, `jobId`, `idempotencyKey`, FormData의 `companyCode`/`jobId`/`resumeUrl`/`photoUrl`/`candidateId`/`talentPoolAgreed`/`customAnswers` 등)은 절대 바꾸지 말 것 — 기존 eslint-disable 주석이 붙은 이유(상위 API 계약과의 호환)를 그대로 유지.
- 훅은 `submitting`, `handleSubmit` 등 컴포넌트가 필요로 하는 상태/함수만 반환하면 됨.

## 2. `src/components/finance/ledger/useGeneralLedger.ts` lint 경고 수정

`npm run lint` 실행 시 이 파일에서 `no-restricted-syntax`(companyCode → company_code 네이밍 규칙) 경고 5건 발생. 확인 결과 이 `companyCode`는 순수 함수 파라미터(Firestore 문서 경로의 회사 코드 값)일 뿐, 실제로 쓰이는 곳이 `src/components/finance/GeneralLedgerFrame.tsx`에서 **위치 인자**(`useGeneralLedger(appUser?.company_code, ...)`)로 호출되므로 이름을 바꿔도 호출부 수정이 필요 없다.
- 파일 내 `companyCode` 파라미터명과 모든 내부 참조를 `company_code`로 일괄 변경한다.

## 3. `src/app/[lang]/production/qc/components/QcCoaModal.tsx` lint 경고 수정

같은 `no-restricted-syntax` 경고 4건. `companyCode`는 이 컴포넌트의 prop(발행 기업명 표시용)이며, Firestore 필드가 아니다. 호출부는 `src/app/[lang]/production/qc/page.tsx:169`에서 `companyCode={appUser?.company_code}`로 명시적 prop 이름을 쓰고 있으므로 **두 파일을 함께 고쳐야 한다**:
- `QcCoaModal.tsx`: `interface QcCoaModalProps`와 구조분해, 내부 사용처의 `companyCode`를 `company_code`로 변경.
- `production/qc/page.tsx:169`: prop 이름을 `company_code={appUser?.company_code}`로 변경.

## 검증 (이번 배치 8개 파일 전체 최종 확인)
1. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건
2. `npx vitest run` — 41개 전체 통과 유지
3. `npm run lint` (`eslint . --ext .ts,.tsx,.js,.jsx --max-warnings=0`) — 0 warnings
4. `npm run build` — 정상 완료
5. `wc -l`로 이번 배치 8개 파일 전부(`ApplyForm.tsx`, `SidebarMenuList.tsx`, `production/qc/page.tsx`, `useAiContextBuilder.ts`, `manual/page.tsx`, `GeneralLedgerFrame.tsx`, `scm/page.tsx`, `mobile/dashboard/page.tsx`) 200줄 이하 재확인
6. 커밋만 하고 **push는 하지 말 것** — Claude가 직접 검증한 뒤 push는 별도로 지시한다.
