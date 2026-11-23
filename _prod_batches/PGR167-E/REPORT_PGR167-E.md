# REPORT_PGR167-E

## §1 실패 확인 (구현 전)
- `src/data/erpModules/categories.test.ts`:
  - `maps all 76 old (module, itemKey) pairs into new tree sources exactly once` (92 vs 93)
  - `내 연차는 인사 > 근태·휴가 묶음에 결재 모듈 출처로 들어간다(사원도 보이게)` (`TypeError: Cannot read properties of undefined (reading 'sources')`)
- `src/components/hr/__tests__/myLeave.ui.test.tsx`: `Failed to resolve import "../leave/MyLeaveClient"`
- `src/app/[lang]/hr/__tests__/hrLayoutGate.ui.test.tsx`:
  - `/ko/hr/my-leave 는 본인용이라 인사 권한 문을 거치지 않는다`
  - `/hr/my-leave 는 본인용이라 인사 권한 문을 거치지 않는다`
  - `/en/hr/my-leave/x 는 본인용이라 인사 권한 문을 거치지 않는다`

## 각 § 결과
- §1: `src/components/hr/__tests__/myLeave.ui.test.tsx`, `src/app/[lang]/hr/__tests__/hrLayoutGate.ui.test.tsx` 생성 및 `src/data/erpModules/categories.test.ts` 수정 완료.
- §2: `src/app/[lang]/hr/HrLayoutGate.tsx` 본인용 예외 정규식에 `my-leave` 추가 완료.
- §3: `src/data/erpModules/business.ts` (`approval` 모듈 `my-leave` 항목), `src/data/erpModules/categories.ts` (`cat-hr` > `attendance` 묶음), `src/components/topnav/topNavBreadcrumb.ts` (`/hr/my-leave` 빵부스러기) 반영 완료.
- §4: `src/app/[lang]/hr/my-leave/page.tsx` 생성 완료.
- §5: `src/components/hr/leave/MyLeaveClient.tsx` 생성 완료.
- §6: `src/components/hr/leave/MyLeaveRequests.tsx` 생성 완료.
- §7: `verify` 명령 exit 0 확인 완료.

## verify 마지막 20줄
```
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1474 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Direct-Fetch Ratchet] PASS: 직접 fetch/axios 호출 파일 수 77개 (기준선: 129개)
[Direct-Fetch Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 77 < 기준선 129
[kst-guard] 실측치: A(toLocale)=70, B(+9h)=1, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)
[Test Collection] PASS: 미수집 4개(기준선 4개)

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
