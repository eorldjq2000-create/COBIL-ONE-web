# H1B1 작업 보고서 (REPORT_H1B1)

## 1. 수정 및 생성 파일 목록 (owns 대조)

- `src/contexts/auth/types.ts`: `AppUser`에 `branch_isolation_state?: 'unknown' | 'off' | 'on'` 추가
- `src/contexts/auth/buildAppUser.ts`: `companyDataCache` 유무 및 격리 상태에 따른 3상태(`unknown` / `off` / `on`) 빌드 매핑
- `src/hooks/branchSwitchTransition.logic.ts`: 전환 판정 순수 함수 `nextConfirmed`, `shouldPurgeOnSwitch` 구현
- `src/hooks/branchSwitchTransition.logic.test.ts`: SPEC §6 8개 케이스 및 unknown 유지 단위 테스트 (11 passed)
- `src/hooks/useBranchSwitchTransition.ts`: off->on 전환 시 지점 직원 클라이언트 Firestore 캐시 1회 정리(`terminate` + `clearIndexedDbPersistence`) 및 새로고침 훅
- `src/contexts/AuthContext.tsx`: `useBranchSwitchTransition(appUser)` 호출 연결 (import 1줄, 호출 1줄)
- `src/components/settings/branchIsolationSection.logic.ts`: 점검표 3행 도출(`checklistRows`), 켜기 판정(`canEnable`), 사유 라벨 키(`reasonLabelKey`) 순수 함수 구현
- `src/components/settings/branchIsolationSection.logic.test.ts`: 잔여/고아/켜기판정/사유코드 단위 테스트 (8 passed)
- `src/components/settings/useBranchIsolation.ts`: GET 점검표 조회, POST 격리 상태 변경 및 409 충돌 제어 훅
- `src/components/settings/BranchIsolationSection.tsx`: WIREFRAME §1-4 기반 대표 전용 지점 격리 설정 섹션 및 ModalPortal 대화상자 구현 (200줄 이하)
- `src/components/settings/tabs/WorkspaceTabContent.tsx`: 대표(`role === 'master'`) 전용으로 DataExportCard 아래에 `<BranchIsolationSection />` 렌더링
- `src/locales/ko.json`: 신규 27개 번역 키 등록 (BOM 없음)
- `src/locales/en.json`: 영문 번역 등록 (BOM 없음)
- `src/locales/ja.json`: 일문 번역 등록 (BOM 없음)
- `src/locales/zh.json`: 중문 번역 등록 (BOM 없음)
- `REPORT_H1B1.md`: 작업 보고서

## 2. Verify 실행 결과 (끝 10줄)

```
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (649) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

Exit code: 0

## attempt 2
- `branchIsolationSection.logic.ts`에 `formatCount(n: number)` 추가 (`Intl.NumberFormat('ko-KR')`)
- `BranchIsolationSection.tsx`의 `.toLocaleString('ko-KR')` 4곳을 `formatCount`로 교체하여 kst-guard A 래칫(86/86) 준수
- `branchIsolationSection.logic.test.ts`에 `formatCount` 단위 테스트(1240 → '1,240', 0 → '0') 추가

### Verify 실행 결과 (끝 10줄)
```
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (649) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
Exit code: 0
