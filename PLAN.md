---
intent: "PGR35-OLDT3 — 품질 검사 입력 모달(QmsInspectionEntryModal)의 기준서 조회 효과가 의존성에 appUser 객체와 번역 함수 t 를 통째로 넣어, 다시 실행될 때마다 완료 결과까지 지운다. 시험에서는 재조회가 반복돼 2건이 실패하고, 운영에서도 로그인 정보 갱신 순간 '합격 완료' 결과 화면이 사라질 수 있다. 의존성을 값으로 좁혀 고친다. 시험은 고치지 않는다."
risk: medium
bundle: "PGR35-OLDT2 와 같은 원인(t 의존성 재조회)의 남은 1곳 — 합류 레인 화면 시험 2건을 막아 단독으로 보낸다."
owns:
  - "src/components/qms/modals/QmsInspectionEntryModal.tsx"
  - "REPORT_PGR35-OLDT3.md"
owns_source: "클로드 확인(11-10 19:30) — 합류 레인 pgr35-all 11cb09b0 에서 화면 시험 2건 실패 재현: src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx:165(품질 검사 합격 완료 (PASS) 문구를 못 찾음), src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx:115(5초 시간 초과). 원인 줄 src/components/qms/modals/QmsInspectionEntryModal.tsx:45-65 의 useEffect 의존성 [isOpen, itemKey, appUser, inspection?.quality_spec_id, t] — 커밋 94eee080(PGR33-QU4)이 [isOpen, itemKey] 에서 넓힘. 효과 첫머리 :48 이 setCompletedResult(null) 로 결과를 지운다. 결과 화면 문구는 QmsInspectionEntryResult.tsx:19. 번역 함수가 렌더마다 새로 만들어지는 것은 src/contexts/LanguageContext.tsx:89, 같은 유형 수정 선례는 PGR35-OLDT2 의 MonthlyActualTab.tsx(tRef 방식)."
verify: "npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/components/qms src/app/[lang]/production/qc && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이.
**시험 파일은 한 줄도 고치지 마라 — 소스 수정만으로 통과시킨다. 기능 삭제 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. 두 시험(qms_inspection_entry.ui.test.tsx, qmsThirdTabs.ui.test.tsx)을 돌려 실패 원문을 REPORT 에.
2. src/components/qms/modals/QmsInspectionEntryModal.tsx:45-65 만 고친다:
   - `const companyId = appUser?.company_code || (appUser as any)?.companyId;` 계산을 효과 밖(컴포넌트 본문)으로 옮기고, 의존성을 `[isOpen, itemKey, companyId, inspection?.quality_spec_id]` 로 바꾼다(appUser 객체·t 제거).
   - 효과 안의 t(...) 두 곳은 `const tRef = useRef(t); tRef.current = t;` 를 두고 tRef.current(...) 로 바꾼다(문구 동일).
   - 다른 줄은 바꾸지 않는다. setCompletedResult(null) 은 그대로 두되, 이제 모달을 열거나 품목·기준서·회사가 바뀔 때만 실행된다.
3. 같은 파일의 다른 useEffect·useCallback 에 appUser 객체나 t 가 의존성으로 들어간 곳이 있으면 같은 방식으로 고치고 파일:줄을 REPORT 에.
4. 검증(포그라운드): verify 전체, 그다음 `npx vitest run -c vitest.ui.config.mts` 화면 전체 — 실패 이름이 남으면 원문을 REPORT 에. 시험 파일을 바꾸지 않았다는 증거로 `git diff --stat` 원문(이 소스 파일 1개만)을 REPORT 에.

## 금지
- 시험 파일 수정(src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx:165, src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx:115 포함), 시험 제한 시간 변경.
- 기준서 선택 로직(:53-56 quality_spec_id 우선) 변경, 회사 id 를 빼고 조회하는 것.
- owns 밖 파일 수정.
