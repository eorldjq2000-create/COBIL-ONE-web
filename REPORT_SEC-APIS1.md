# SEC-APIS1 이행 리포트

## 1. 수정 파일 목록 (owns 대조)
- `firestore.rules` (수정)
- `src/hooks/sidebar/useSidebarAuth.ts` (수정)
- `tests/rules/settingsApisPrivate.rules.test.ts` (신규)
- `REPORT_SEC-APIS1.md` (신규)

## 2. 바꾼 줄 이전 → 이후

### firestore.rules (442~444행)
- **이전**:
```rules
      match /Settings/{settingId} {
        allow read: if isAuthenticated() && belongsToCompany(companyCode);
      }
```
- **이후**:
```rules
      match /Settings/{settingId} {
        allow read: if isAuthenticated() && belongsToCompany(companyCode) && settingId != 'APIs';
      }
```

### src/hooks/sidebar/useSidebarAuth.ts
- **이전**:
```ts
  const [apiSettings, setApiSettings] = useState<any>(null)
  const [globalMenus, setGlobalMenus] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!appUser?.company_code) return
    const unsub = onSnapshot(doc(db, "Companies", appUser.company_code, "Settings", "APIs"), snap => {
      if (snap.exists()) setApiSettings(snap.data())
      else setApiSettings(null)
    })
    return () => unsub()
  }, [appUser?.company_code])
...
  return {
    appUser,
    currentViewBranchId,
    setCurrentViewBranchId,
    branches,
    apiSettings,
    globalMenus,
    hasModule,
    hasListPermission,
    handleLogout
  }
```
- **이후**:
`apiSettings` state, `Settings/APIs` onSnapshot 구독 `useEffect`, 반환 객체 `apiSettings` 3곳 모두 제거.

### tests/rules/settingsApisPrivate.rules.test.ts (신규 생성)
- `codefServerPrivate.test.ts` 형식 참조하여 신규 작성.
- 테스트 시나리오:
  1. 같은 회사 master·staff 모두 `Settings/APIs` 읽기 assertFails
  2. 같은 회사 staff 가 `Settings/FeatureFlags`·`Settings/approval_policy`·`Settings/Payroll` 읽기 assertSucceeds
  3. 다른 회사 사용자 FeatureFlags 읽기 assertFails
  4. 포털 토큰(`portal: true`) Settings/FeatureFlags 읽기 assertFails
  5. 누구든 `Settings/APIs` 쓰기 assertFails

## 3. verify 실행 결과
- 명령: `npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/hooks/sidebar/useSidebarAuth.ts tests/rules/settingsApisPrivate.rules.test.ts && node -e "const s=require('fs').readFileSync('firestore.rules','utf8');const m=s.match(/match \/Settings\/\{settingId\}\s*\{[^}]*\}/);if(!m||!/settingId\s*!=\s*'APIs'/.test(m[0])){console.error('Settings 규칙에 APIs 제외 없음');process.exit(1)}console.log('OK')" && node -e "const s=require('fs').readFileSync('src/hooks/sidebar/useSidebarAuth.ts','utf8');if(/\"APIs\"|'APIs'|apiSettings/.test(s)){console.error('APIs 구독 남음');process.exit(1)}console.log('OK')" && npx vitest run src/hooks/sidebar && node scripts/harness/line-guard.mjs`
- 결과: **exit 0 (전체 통과)**
- verify 출력 끝 10줄:
```
OK
OK

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec-apis1


 Test Files  4 passed (4)
      Tests  17 passed (17)
   Start at  17:28:57
   Duration  363ms (transform 246ms, setup 0ms, import 388ms, tests 24ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 특기 사항
규칙 시험 실행은 클로드 몫.
운영 규칙 반영(firebase deploy)은 사장님 권한.

## 5. 미처리 항목 및 범위 밖 발견 사항
- 처리하지 못한 항목: 없음
- 범위 밖이라 안 고친 발견 사항: 없음
