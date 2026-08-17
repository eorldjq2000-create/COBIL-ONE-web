# xlsx → exceljs 마이그레이션 2단계 — 서버사이드 읽기 4개 파일 교체

**이 워크트리에서만 작업. main 건드리지 말 것. push/병합 금지.**

1단계(공용 헬퍼 `src/lib/excel/exceljsRead.ts`의 `worksheetToJson()`, 커밋 `39cce02f`)는 완료·검증됨. 이번엔 서버사이드에서 `xlsx`로 파일을 파싱하는 4개 API 라우트/서비스를 `exceljs` + `worksheetToJson()`으로 교체한다.

## 대상 파일 4개
1. `src/app/api/finance/fallback/services/bankProcessor.ts`
2. `src/app/api/finance/fallback/services/cardProcessor.ts`
3. `src/app/api/finance/fallback/services/vatProcessor.ts`
4. `src/app/api/inventory/excel-import/route.ts`

## 교체 방법 (4개 파일 공통 패턴)

**Before (xlsx):**
```ts
import * as XLSX from 'xlsx';
...
const workbook = XLSX.read(buffer, { type: 'buffer' });
if (workbook.SheetNames.length > MAX_SHEETS) { throw/return ... }
const firstSheetName = workbook.SheetNames[0];
if (!firstSheetName) { throw/return ... }
const worksheet = workbook.Sheets[firstSheetName];
const jsonRows = XLSX.utils.sheet_to_json(worksheet);
if (jsonRows.length > MAX_ROWS) { throw/return ... }
```

**After (exceljs):**
```ts
import ExcelJS from 'exceljs';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
...
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.load(buffer);
if (workbook.worksheets.length > MAX_SHEETS) { throw/return ... }
const worksheet = workbook.worksheets[0];
if (!worksheet) { throw/return ... }
const jsonRows = worksheetToJson(worksheet);
if (jsonRows.length > MAX_ROWS) { throw/return ... }
```

**절대 지킬 것:**
- `MAX_SHEETS`/`MAX_ROWS`/`BATCH_CHUNK_SIZE` 상한값과 그 체크 위치(순서)는 그대로 유지 — `src/lib/excelValidation.ts`에서 그대로 import.
- `validateMagicBytes`/`validateSpreadsheetFile`(파일 바이트 시그니처 검증)은 `xlsx`와 무관하므로 절대 건드리지 말 것 — 그대로 유지.
- 각 파일의 나머지 비즈니스 로직(행별 파싱 함수 `parseBankExcelRow`/`parseCardExcelRow`/`parseVatExcelRow` 호출, 필드 매핑, Firestore batch 쓰기, 파싱 0건 시 예외 throw하는 fail-closed 로직)은 **절대 값 하나도 바꾸지 말 것** — 오직 "워크북을 열고 JSON 배열을 얻는 방법"만 xlsx에서 exceljs로 바꾸는 것.
- `XLSX.read(buffer, ...)`는 동기 함수였지만 `workbook.xlsx.load(buffer)`는 **비동기(Promise)** 이므로 각 파일의 워크북 로드 부분을 감싸는 함수가 `async`가 아니었다면 `async`로 바꾸고 `await` 붙일 것 — 이미 4개 파일 다 처음부터 `async function`이므로 큰 문제는 없을 것으로 예상되나 확인할 것.
- `import * as XLSX from 'xlsx'` 구문을 제거하되, **아직 `xlsx` 패키지 자체는 지우지 말 것**(package.json에서 제거는 5단계에서, 아직 클라이언트 쪽 파일들이 쓰고 있음).

## 검증
1. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건
2. `npm run lint` — 0 warnings
3. `npx vitest run` — 기존 81개 전부 통과. 이 4개 파일에 대한 기존 테스트(`route.test.ts`/`route.guard.test.ts`/`route.success.test.ts` 등, 정상 파싱/파싱실패/행수초과/시트초과 케이스들)가 exceljs로 바뀐 뒤에도 그대로 통과해야 함 — **테스트 파일 자체는 건드릴 필요 없어야 정상**(mock으로 xlsx 워크북을 만들어서 테스트하고 있었다면, 그 mock 생성 방식도 exceljs로 맞춰야 할 수 있음 — 테스트 유틸 파일(`route.test-utils.ts`)에서 mock 엑셀 파일을 실제로 `xlsx`로 만들고 있는지 확인하고, 그렇다면 그것도 exceljs로 바꿔서 실제 운영 코드와 같은 포맷을 검증하도록 맞출 것)
4. `npm run build` — 정상 완료
5. 커밋만 하고 **push/병합 금지**

## 완료 보고
- 4개 파일 각각 교체 여부, 비동기 처리(`await`) 추가한 지점
- 테스트 유틸도 함께 바꿨다면 그 이유
- 다음(3단계: 클라이언트 읽기 2개 파일)에 참고할 특이사항이 있다면 기록
