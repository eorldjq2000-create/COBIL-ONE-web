# xlsx 마이그레이션 5단계 마무리 — 타입 에러 수정 + uuid override 추가

이전 dispatch에서 xlsx 제거와 테스트 유틸 전환은 완료됐으나 `npx tsc --noEmit` 실행 시 실제 타입 에러 2건이 발견됐고, `npm audit`에서 `exceljs`가 오래된 `uuid`를 전이 의존성으로 끌고 와서 moderate 취약점 1건이 새로 생겼다.

## 1. 타입 에러 수정 (2개 파일, 동일한 버그)

`src/app/api/finance/fallback/route.test-utils.ts`와 `src/app/api/inventory/excel-import/route.test-utils.ts` 둘 다 다음 패턴에서 타입 에러 발생:
```ts
const allKeys = Array.from(
  rows.reduce((set, row) => {
    Object.keys(row).forEach((k) => set.add(k));
    return set;
  }, new Set<string>())
);
```
`allKeys`가 TypeScript에서 `unknown[]`으로 추론되어 `row[k]`(k가 unknown이라 인덱스로 못 씀)에서 에러 발생.

수정: `reduce`의 콜백 파라미터에 명시적 타입을 붙여서 추론이 깨지지 않게 할 것:
```ts
const allKeys: string[] = Array.from(
  rows.reduce((set: Set<string>, row) => {
    Object.keys(row).forEach((k) => set.add(k));
    return set;
  }, new Set<string>())
);
```
두 파일 다 동일하게 수정. `npx tsc --noEmit`으로 에러 0건 확인.

## 2. `exceljs`의 uuid 전이 의존성 override 추가

`npm audit` 확인 결과, `exceljs`(4.4.0)가 내부적으로 오래된 `uuid`(<11.1.1, GHSA-w5hq-g745-h8pq, buffer bounds check 결함)를 물고 옴. 이미 `package.json`에 `firebase-admin > uuid: 11.1.1` nested override가 있으니 같은 방식으로 `exceljs`에도 추가:
```json
"overrides": {
  "jose": "^4.15.9",
  "firebase-admin": { "uuid": "11.1.1" },
  "exceljs": { "uuid": "11.1.1" }
}
```
추가 후 `npm install` → `npm audit`로 이 건이 사라졌는지 확인.

## 검증
1. `npm ci` (override 반영 후)
2. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건
3. `npm run lint` — 0 warnings
4. `npx vitest run` — 81개 전부 통과
5. `npm run build` — 정상 완료
6. `npm audit` — 남은 건수 기록(firebase-tools의 opentelemetry 3건만 남아야 함, 전부 devDependency)
7. `npm audit --omit=dev` — 프로덕션 런타임 0건인지 확인
8. `git diff --check`
9. **커밋만 하고 push/병합 금지**

## 완료 보고
- 최종 `npm audit` 전체/프로덕션 런타임 건수
- 타입 에러 수정 확인
- override 추가 확인
