# 외부 검수 보고서 P1 잔여 항목 3건 (npm audit는 이번 범위 제외)

`MY-DB 전체 검수 보고서.md`의 나머지 지적 사항을 Claude가 직접 코드로 확인한 뒤 작성한 계획. **npm audit(의존성 취약점 15건)는 이번 계획에서 제외** — 아래 "제외 사유" 참고, 이건 agy에게 시키지 않고 별도로 사장님과 논의만 함.

## 제외: npm audit 15건 (High 2, Moderate 13)

직접 확인한 결과, 수정 가능한 항목은 전부 `npm audit fix --force`가 필요하고 그마저도 **다운그레이드**를 요구한다(`@ducanh2912/next-pwa@10.2.9`→`10.2.6`, `firebase-tools@15.24.0`→`14.23.0`). PWA 오프라인 캐싱과 배포 툴체인에 영향을 주는 breaking change라, 이 세션에서 격리 브랜치·오프라인 캐시 회귀 테스트 없이 바로 적용하는 건 위험하다고 판단해서 이번 계획에서 뺐다. `xlsx`는 애초에 fix 자체가 없음(대체 라이브러리 검토가 필요한 별도 과제). 이건 agy에게 시키지 말고, 언제 격리 브랜치 잡아서 회귀테스트할지만 나중에 정해서 진행하면 된다.

## 1. i18n 검사기(`scripts/check_i18n.js`) 오탐 제거

현재 정규식 `t\(['"]([^'"]+)['"]\)`이 파일 종류·import 출처를 구분하지 않고 `t(...)` 형태만 있으면 전부 잡는다. 그래서 `src/app/api/**`(서버 라우트), 테스트 파일, URL·모듈 경로 문자열까지 "누락된 번역 키"로 오탐된다(직접 실행해서 472건 확인, 그중 `host`, `http://localhost/api/test`, `firebase-admin/firestore` 같은 명백한 오탐 확인함).

수정 방향:
1. 스캔 대상에서 `src/app/api/`(서버 라우트, UI 번역과 무관) 전체와 `*.test.ts`/`*.spec.ts` 제외
2. 파일 내용에 `useLanguage` import가 없는 파일은 애초에 실제 `t()` 번역함수를 쓸 수 없으므로 스캔 대상에서 제외(휴리스틱으로 충분 — 무거운 AST 파서 새로 도입하지 말 것)
3. 그래도 잡히는 키 중 URL 형태(`^https?://`)나 모듈 경로 형태(`/`를 포함하고 한글·공백이 전혀 없는 것)는 결과에서 제외
4. 수정 후 다시 실행해서 실제 누락 키 몇 건이 남는지 확인하고, 그 결과를 보고서에 남길 것(값 자체를 고치라는 게 아니라 측정 정확도를 고치는 것)

## 2. E2E 테스트 정리

확인 결과 두 가지 문제가 겹쳐있다:
- `playwright.config.ts`의 `testDir`는 `./tests/e2e`인데, 저장소에는 **`e2e/`라는 별개 디렉터리**(`e2e/mobile-quick-actions.spec.ts`, `e2e/mobile-stock-inout.spec.ts`)가 따로 있고 이건 **CI에서 아예 실행되지 않는 죽은 테스트**다.
- 그 죽은 파일들 내용도 부실하다: `mobile-stock-inout.spec.ts`의 "재고 초과 출고 방지" 테스트는 버튼이 보이면 클릭만 하고 끝(실제 초과 출고 시도나 서버 거부 검증 없음), 다른 테스트는 `expect(TEST_MATERIAL_CODE).toBe('TEST-MAT-999')`처럼 상수를 자기 자신과 비교하는 사실상 아무것도 검증 안 하는 테스트다.
- 실제 `tests/e2e/`(CI가 도는 곳)에는 로그인 폼 렌더링 스모크 테스트 1개(`auth.spec.ts`, 정상)와, 격리된 Firebase 테스트 테넌트가 없어서 의도적으로 `test.skip()`된 재고 생성 시나리오(`inventory.spec.ts`) 1개뿐이다. **테스트 테넌트 프로비저닝은 이번 범위 밖**(별도 인프라 작업, 이번엔 손대지 않음).

수정 방향:
1. `e2e/mobile-quick-actions.spec.ts`, `e2e/mobile-stock-inout.spec.ts` — CI에서 실행되지 않는 죽은 파일이므로 삭제(내용이 부실해서 살릴 가치 없음, 착각을 유발하는 게 더 나쁨)
2. 테스트 테넌트가 필요 없는 범위에서 실제로 검증 가능한 것들을 유닛/통합 테스트 레벨로 보강(브라우저 E2E가 아니어도 됨, `route.test.ts` 패턴 재사용):
   - `src/app/api/inventory/stock-adjust/route.ts`: 재고 초과 출고 요청을 서버가 실제로 거부하는지(음수 재고 방지) — 기존 라우트에 이미 이 로직이 있다면 그걸 검증하는 테스트만 추가, 없다면 로직 자체는 건드리지 말고 "현재 이런 시나리오는 검증되지 않는다"는 걸 발견해서 별도로 보고만 할 것(이번 계획 범위는 테스트 추가지 로직 신설이 아님)
   - 지점간 격리(다른 지점 데이터 조회/수정 차단): 이미 존재하는 지점 스코프 체크 로직이 있는 라우트(예: `inventory/items`, `finance` 관련) 중 하나를 골라 그 체크가 실제로 동작하는지 검증하는 테스트 추가
3. `tests/e2e/inventory.spec.ts`의 `test.skip()`은 그대로 둘 것(테스트 테넌트 프로비저닝이 안 된 상태에서 억지로 풀면 CI가 깨짐) — 대신 스킵 사유 주석이 왜 스킵됐는지 이미 있으니 손대지 말 것

## 3. Prototype Pollution 방어 점검

직접 확인 결과: `lodash.merge`나 `deepmerge` 같은 재귀 병합 라이브러리는 이 코드베이스에 없다. API 라우트들이 `...body`/`...data`/`...payload` 형태로 `JSON.parse`된 요청 바디를 스프레드하는 패턴은 9개 파일에서 발견했는데(`sync/universal`, `hr/recruiting`, `finance/journal/update`, `finance/route.ts`, `hr/payroll`, `hr/leave`, `hr/attendance`, `audit/worm`, `finance/journal-entries`), **`JSON.parse`의 결과에서 `__proto__`는 일반 own-property로 취급되기 때문에(최신 V8 기준) 이 패턴 자체는 프로토타입 오염 벡터가 아니다.**

즉 보고서가 지적한 "prototype freeze 비활성화"는 실제 취약점의 증거는 아니고, 방어 계층이 하나 빠져있다는 뜻이다. 과잉대응(존재하지 않는 위협에 대한 신규 유틸 남발)을 피하기 위해 범위를 이렇게 좁힌다:

1. 위 9개 파일 중 아직 Zod 스키마로 요청 바디를 검증하지 않는 라우트가 있는지 확인. Zod의 기본 동작(`z.object()`)은 이미 스키마에 없는 키를 무시하므로 `__proto__` 같은 이상 키가 있어도 결과 객체에 안 들어간다 — **이게 사실상 가장 확실한 방어**이므로, 검증 안 하고 있는 라우트가 있다면 그것부터 Zod 스키마 추가를 우선한다(신규 유틸 만들지 말고 기존 Zod 패턴 재사용).
2. 이미 Zod로 검증하는 라우트는 `.strict()`가 빠져있으면 추가해서 스키마에 없는 여분 키를 명시적으로 거부하도록(현재 `.object()`만 쓰면 알 수 없는 키를 조용히 버리기만 하고 에러를 안 내는데, `.strict()`를 쓰면 즉시 400 에러로 걸러내서 이상 요청을 로그에 남길 수 있음)
3. 신규 프로토타입 오염 방어 유틸리티(`__proto__` 필터링 함수 등)는 **만들지 말 것** — 실제 취약 패턴(재귀 병합 라이브러리)이 코드베이스에 없다는 걸 확인했으므로 불필요한 방어 코드 추가는 안 함

## 검증
1. `node scripts/check_i18n.js` 재실행 — 오탐 없이 의미있는 결과만 나오는지 확인, 실행 자체는 여전히 exit 0
2. `npx playwright test` (또는 기존에 쓰던 명령) — `e2e/` 삭제 후에도 `tests/e2e/` 스위트 정상 동작
3. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건
4. `npm run lint` — 0 warnings
5. `npx vitest run` — 기존 47개 + 신규 테스트 전부 통과
6. `npm run build` — 정상 완료
7. 커밋만 하고 **push는 하지 말 것** — Claude가 직접 검증한 뒤 push는 별도로 지시한다.
