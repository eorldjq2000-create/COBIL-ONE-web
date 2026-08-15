# 200줄 초과 파일 배치 마무리 (이어서 진행 — 2개만 남음)

이전 라운드에서 7개 중 5개는 이미 200줄 이하로 완료됨(`useApprovalDashboard.ts` 111줄, `useStaffManagement.ts` 186줄, `excelUtils.ts` 4줄 barrel, `hr/departments/route.ts` 61줄, `hr/mbo/page.tsx` 161줄 — 전부 tsc/lint/vitest(41)/build 검증 완료). 아직 남은 2개만 마무리하면 된다.

## 1. `src/app/[lang]/board/notice/page.tsx` (현재 242줄, 42줄 초과)

이미 분리됨: `board/notice/types.ts`, `NoticeCard.tsx`, `NoticeModal.tsx` (이미 연결됨, 건드리지 말 것)

남은 작업: Firestore `onSnapshot` 구독 로직(`collection`, `query`, `onSnapshot`, `deleteDoc`, `doc`, `updateDoc` 관련 코드)을 `board/notice/useNotices.ts` 훅으로 추출한다. **구독 해제(unsubscribe)를 `useEffect` cleanup에서 반드시 유지할 것** — 이 프로젝트는 onSnapshot 구독의 생명주기 정리를 엄격히 요구한다. 페이지네이션/검색 상태도 함께 이 훅으로 옮기는 게 자연스러우면 옮긴다. `page.tsx`는 조립·렌더링만 남기고 200줄 이하로.

## 2. `src/components/approval/ApprovalFormModal.tsx` (현재 267줄, 67줄 초과)

이미 분리됨: `approval-form/constants.ts`, `ApproverLineSelector.tsx`, `LeaveFormSection.tsx`, `GeneralFormSection.tsx` (이미 연결됨, 건드리지 말 것)

남은 작업: Firestore `collection`/`query`/`where`/`getDocs` 조회 로직(결재선 후보자 조회 등)을 `approval-form/useApprovalFormData.ts` 훅으로 추출한다. 제출(`handleSubmit` 류) 로직이 따로 크다면 `approval-form/useApprovalFormSubmit.ts`로 함께 분리해도 됨. `ApprovalFormModal.tsx`는 조립·폼 상태·렌더링만 남기고 200줄 이하로.

## 공통 원칙
- Firestore 필드명, API 페이로드, 기존 props 계약은 기계적으로 바꾸지 않는다.
- 새 모듈 파일도 200줄 이하 유지.

## 검증 (전체 7개 파일 기준으로 최종 확인)
1. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건
2. `npx vitest run` — 41개 전체 통과 유지
3. `npm run lint` — 0 warnings
4. `npm run build` — 정상 완료
5. `wc -l`로 이번 배치 7개 파일 전부(이미 끝난 5개 포함) 200줄 이하 재확인
6. 커밋 메시지에 7개 파일 전체의 전/후 줄 수를 명시 (한 커밋으로 정리)
7. **커밋 후 `git push origin main`까지 agy가 직접 실행할 것**
