---
intent: "PGR35-FIX5 — 합류 레인의 남은 실패 3건 정리: ① 줄 수 가드 초과(fetchProductionData.scope.test.ts 289줄) 시험 파일 분할, ② 채용 지원 제출 훅 시험이 옛 업로드 흐름을 기대해 실패(훅은 v2 업로드 의도→PUT→제출로 바뀜), ③ 부서 삭제가 v2 실패 때 옛 경로로 조용히 넘어가는 대체 동작 제거(FIX4 가 생성·수정만 고침)."
risk: medium
bundle: "통합 병합 직전 합류 레인을 녹색으로 만드는 마지막 정리 3건 — 서로 파일이 겹치지 않고 모두 클로드가 원인을 확정."
owns:
  - "src/hooks/production/fetchProductionData.scope.test.ts"
  - "src/hooks/production/fetchProductionData.filter.test.ts"
  - "src/app/[lang]/apply/link/[token]/useApplySubmission.test.ts"
  - "src/components/staff/departments/useDepartmentActions.ts"
  - "src/components/staff/__tests__/staffManagement.ui.test.tsx"
  - "REPORT_PGR35-FIX5.md"
owns_source: "클로드 확인(11-10 20:05) — 합류 레인 pgr35-all 9bb8d290 에서 재현. ① node scripts/harness/line-guard.mjs 결과 src/hooks/production/fetchProductionData.scope.test.ts 289줄(시험 6개 :131,:151,:200,:225,:251,:277, expect 32개). ② src/app/[lang]/apply/link/[token]/useApplySubmission.test.ts:46-103 이 resumeFileSize·/api/apply 를 기대하는데 훅 useApplySubmission.ts:49-100 은 resumeFile.arrayBuffer 로 SHA-256 을 계산해 POST /api/v2/recruiting/public/토큰/upload-intent(본문 size_bytes 등)→ 응답 upload_url 로 PUT → POST /api/v2/recruiting/public/토큰/submit. 시험의 가짜 파일에 arrayBuffer 가 없어 TypeError. 훅 변경은 커밋 18510996(PGR34-HU1). ③ src/components/staff/departments/useDepartmentActions.ts:98-116 handleDeleteDepartment 가 v2 cancel 실패 시 submitDepartment(옛 /api/hr/departments, :24-25)로 넘어감. 부서 직원 배정 :118-134 는 v2 대응이 없어 옛 경로만 쓰는 것이므로 이번 범위 밖."
verify: "npx tsc --noEmit && npx vitest run src/hooks/production \"src/app/[lang]/apply\" && npx vitest run -c vitest.ui.config.mts src/components/staff && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**단언 삭제·완화 금지, 시험 수 줄이기 금지, 훅 본문 수정 금지(②의 useApplySubmission.ts 는 옳다). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **① 시험 파일 분할(내용 그대로 옮기기).** src/hooks/production/fetchProductionData.scope.test.ts 의 시험 6개 중 뒤 3개(:200 'ALL 범위·일반 사원…', :225 "범위 ['B1','공통']…", :251 '응답 실패는 빈 결과')를 새 파일 src/hooks/production/fetchProductionData.filter.test.ts 로 옮긴다. 두 파일 모두 200줄 이하. 공통 준비 코드(목·fetch 분기)는 두 파일에 각각 두거나 같은 폴더의 새 도우미로 빼되, 시험 본문과 expect 줄은 한 글자도 바꾸지 않는다. 옮긴 뒤 두 파일의 expect 합계가 32 인지 REPORT 에.
2. **② 채용 지원 시험 갱신.** useApplySubmission.test.ts 의 실패 시험(:46 '업로드 URL 요청 시 resumeFileSize…')을 새 흐름 기준으로 다시 쓴다(삭제 금지, 단언은 늘린다). 먼저 useApplySubmission.ts:49-100 을 읽어 실제 필드 이름을 확인하고 그대로 쓴다. 가짜 파일은 `{ name: 'resume.pdf', size: 1024 * 300, type: 'application/pdf', arrayBuffer: async () => 내용 바이트 }` 꼴.
   - (a) fetch 정확히 3회: [0] `/api/v2/recruiting/public/<토큰>/upload-intent` POST, 본문 size_bytes 가 1024*300, sha256 이 내용의 실제 SHA-256 16진수(시험에서 node:crypto 의 createHash 로 계산해 비교), [1] 업로드 의도 응답의 upload_url 로 PUT, body 가 그 파일, [2] `/api/v2/recruiting/public/<토큰>/submit` POST, 본문에 업로드 의도 응답이 돌려준 파일 식별 값이 그대로 들어간다(필드 이름은 훅 그대로).
   - (b) 업로드 의도가 ok:false 면 PUT·제출 호출 0회, 오류 상태로 끝난다.
   - (c) PUT 이 ok:false 면 제출 호출 0회, 오류 상태로 끝난다.
   같은 파일의 다른 시험은 그대로 둔다.
3. **③ 부서 삭제의 옛 경로 대체 제거.** useDepartmentActions.ts:98-116 에서 v2 cancel 이 ok:false 면 submitDepartment(옛 경로)를 부르지 말고, 응답 본문의 error.message(없으면 '부서 삭제에 실패했습니다')를 toast.error 로 보여 준다. 성공 처리는 그대로. 부서 직원 배정(:118-134)은 건드리지 않는다.
   - src/components/staff/__tests__/staffManagement.ui.test.tsx 에 시험 2개 추가(기존 시험은 그대로): '부서 삭제 v2 실패 시 옛 경로를 부르지 않고 오류를 보여 준다' — cancel 응답 ok:false 일 때 '/api/hr/departments' 호출 0회, toast.error 1회. '부서 삭제 성공' — cancel 응답 ok:true 일 때 toast.success 1회, '/api/hr/departments' 호출 0회. 이 시험 파일에서 useDepartmentActions 를 렌더하는 방법이 없으면 같은 폴더 __tests__ 에 새 파일 departmentDelete.ui.test.tsx 를 만들고 그 경로를 REPORT 에(owns 밖 새 파일 1개는 허용).
4. 검증(포그라운드): verify 전체, 그다음 `npx vitest run` 단위 전체와 `npx vitest run -c vitest.ui.config.mts` 화면 전체. 요약 줄 원문을 REPORT 에.

## 금지
- src/app/[lang]/apply/link/[token]/useApplySubmission.ts:49-100, src/hooks/production/fetchProductionData.ts 수정.
- fetchProductionData 시험의 expect 줄·시험 이름 변경, 시험 삭제·skip.
- 부서 삭제에서 실패를 삼키거나 성공 토스트를 내는 것, 옛 경로 호출 유지.
- 그 밖의 owns 밖 파일 수정(위 3번의 새 시험 파일 1개 예외).
