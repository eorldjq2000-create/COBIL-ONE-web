# xlsx → exceljs 마이그레이션 — 격리 브랜치(`feature/xlsx-to-exceljs`) 작업

**이 워크트리(`MY-DB-xlsx-migration`)에서만 작업. 메인 저장소(`MY-DB`)는 절대 건드리지 말 것. 이 브랜치를 main에 병합하거나 origin에 push하지 말 것 — 각 단계 끝날 때마다 Claude가 검증하고, 전체 완료 후 사람이 병합 여부를 판단한다.**

## 배경
`xlsx`(SheetJS)는 npm audit에서 유일하게 남은 프로덕션 런타임 High 취약점(Prototype Pollution + ReDoS, 공식 fix 없음)이다. 16개 파일에서 실제로 쓰이며, 크게 두 그룹으로 나뉜다(Claude가 grep으로 이미 분류함):

- **읽기(파싱) 6개**: `XLSX.read()` + `XLSX.utils.sheet_to_json()` 사용
- **쓰기(다운로드) 8개**: `XLSX.utils.json_to_sheet()`/`aoa_to_sheet()` + `book_new()`/`book_append_sheet()` + `XLSX.writeFile()` 사용
- 테스트 유틸 2개(`route.test-utils.ts`)는 mock 엑셀 파일 생성용 — 별도 취급

**중요한 기존 자산 발견**: `src/lib/excel/moduleTemplates.ts`의 `downloadModuleExcelTemplate()` 함수가 이미 `src/lib/excel/excelEngine.ts`의 `loadExcelJsEngine()`(CDN에서 ExcelJS를 동적 스크립트 태그로 로드)을 써서 서식 있는 xlsx 파일을 정상 생성하고 있다. **이 기존 패턴을 그대로 재사용할 것 — 새로 발명하지 말 것.**

## 전체 로드맵 (아래 단계 순서대로, 매 단계 끝나면 Claude가 검증한 뒤 다음 단계 진행)

1. **1단계 (이번 dispatch 범위)**: 서버용 `exceljs` npm 패키지 설치 + 공용 읽기 헬퍼 작성
2. 2단계: 서버사이드 읽기 4개 파일 교체(`bankProcessor.ts`, `cardProcessor.ts`, `vatProcessor.ts`, `excel-import/route.ts`)
3. 3단계: 클라이언트 읽기 2개 파일 교체(`useExcelUploader.ts`, `moduleTemplates.ts`의 `parseExcelFile`)
4. 4단계: 클라이언트 쓰기 8개 파일 교체(기존 `downloadModuleExcelTemplate` 패턴 재사용)
5. 5단계: `xlsx` 패키지 제거 + `npm audit` 재확인 + 전체 회귀 검증

**이번 dispatch는 1단계만 수행할 것.** 2단계 이후는 Claude가 1단계 검증 후 별도 PLAN.md로 다시 지시한다.

## 1단계 작업 내용

### 1-1. `exceljs`를 `dependencies`에 추가
```
npm install exceljs
```
서버사이드(Node.js, API 라우트)에서는 CDN 동적 로드가 불가능(브라우저 `window`/`document` 없음)하므로 npm 패키지로 정적 import해야 함. `@types/exceljs`는 exceljs 4.x부터 자체 타입을 내장하고 있으므로 별도 `@types` 패키지가 필요 없을 가능성이 높음 — 설치 후 `import ExcelJS from 'exceljs'`가 타입 에러 없이 되는지 확인, 안 되면 그때 `@types/exceljs` 추가 검토(단, exceljs 공식 4.x는 자체 `.d.ts`를 포함하므로 대부분 불필요할 것).

### 1-2. 공용 읽기 헬퍼: `src/lib/excel/exceljsRead.ts` (신규, 200줄 이하)
`xlsx`의 `XLSX.utils.sheet_to_json(worksheet)`와 동등한 결과를 내는 순수 함수를 작성. 이 함수는 **서버(Node)와 클라이언트(브라우저) 양쪽에서 재사용 가능해야 하므로 DOM이나 Node 전용 API를 쓰지 말 것** — 파라미터로 이미 로드된 `ExcelJS.Worksheet` 객체를 받아서 순수하게 JS 로직만 수행:

```ts
export function worksheetToJson(worksheet: ExcelJS.Worksheet): Record<string, any>[] {
  // 1행을 헤더로 사용, 2행부터 데이터로 각 셀을 헤더 키에 매핑한 객체 배열 반환
  // xlsx의 sheet_to_json 기본 동작과 동일하게: 빈 행은 건너뛰고, 셀 값이 없으면 undefined
}
```
- 셀 값 타입 처리에 주의: exceljs는 날짜 셀을 `Date` 객체로, 숫자 셀을 `number`로, 문자열은 `string`으로 반환하는데 `xlsx`의 sheet_to_json도 비슷하게 동작하므로 큰 차이는 없을 것으로 예상되나, **날짜 형식 차이가 있을 수 있으니 유닛 테스트로 명시적으로 검증할 것**(아래 1-3 참고).
- 병합 셀(merged cells) 처리는 이번 스코프에서 고려하지 않아도 됨(기존 xlsx 코드도 특별히 병합셀을 다루지 않았음 — 동등성만 맞추면 됨).

### 1-3. 유닛 테스트: `src/lib/excel/exceljsRead.test.ts`
- 실제 워크북을 하나 만들어서(exceljs로 직접 워크북 생성 → 버퍼화 → 다시 로드) `worksheetToJson()`이 예상한 배열을 반환하는지 검증
- 헤더 행 + 2~3개 데이터 행(문자열, 숫자, 빈 셀 섞어서) 테스트 케이스로
- 이 테스트가 **1단계의 완료 기준**이다 — 이게 통과해야 2단계에서 실제 processor들을 안전하게 교체할 수 있음

## 검증 (1단계 한정)
1. `npm ci` 후 `rm -rf .next tsconfig.tsbuildinfo` → `npx tsc --noEmit` — 에러 0건
2. `npm run lint` — 0 warnings
3. `npx vitest run` — 기존 70개 전부 통과 + 신규 `exceljsRead.test.ts` 통과
4. `npm run build` — 정상 완료 (아직 `xlsx`를 안 지웠으므로 기존 기능은 전혀 안 바뀐 상태여야 함 — 이 시점엔 `exceljs`가 그냥 새로 추가만 되고 아직 아무도 안 씀)
5. `wc -l`로 신규 파일 200줄 이하 확인
6. 커밋만 하고 **push/병합 금지**

## 완료 보고
- `exceljs` 버전, 타입 이슈 유무
- `worksheetToJson()` 구현 방식과 xlsx의 `sheet_to_json`과 다른 점(있다면) 명시
- 유닛 테스트 결과
- 2단계 진행을 위해 다음에 필요한 것(있다면)
