# xlsx → exceljs 마이그레이션 3단계 — 클라이언트 읽기 2개 파일 교체

**이 워크트리에서만 작업. main 건드리지 말 것. push/병합 금지.**

1단계(공용 헬퍼)와 2단계(서버사이드 읽기 4개 파일, 커밋 `8b67027a`)는 완료·검증됨. 이번엔 브라우저에서 실행되는 클라이언트 읽기 코드 2곳을 교체한다.

## 대상 파일 2개
1. `src/hooks/useExcelUploader.ts`의 `parseExcelFile` 함수
2. `src/lib/excel/moduleTemplates.ts`의 `parseExcelFile` 함수

두 파일 다 `FileReader.readAsBinaryString(file)` → `XLSX.read(bstr, { type: 'binary' })` → `XLSX.utils.sheet_to_json(ws)` 패턴이다.

## 교체 방법

**중요**: 서버(2단계)와 달리 클라이언트는 `npm exceljs` 패키지를 정적 import하지 말 것. 이 프로젝트는 이미 `src/lib/excel/excelEngine.ts`의 `loadExcelJsEngine()`(CDN에서 ExcelJS를 동적 스크립트 태그로 로드, `window.ExcelJS`로 접근)을 쓰는 기존 패턴이 있다(`moduleTemplates.ts`의 `downloadModuleExcelTemplate`가 이미 이렇게 함). **이 기존 패턴을 그대로 재사용할 것.**

**Before:**
```ts
const reader = new FileReader();
reader.onload = async (e) => {
  const data = e.target?.result;
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(data, { type: "binary" });
  const wsname = workbook.SheetNames[0];
  const ws = workbook.Sheets[wsname];
  const json = XLSX.utils.sheet_to_json(ws);
  resolve(json);
};
reader.readAsBinaryString(file);
```

**After:**
```ts
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { worksheetToJson } from "@/lib/excel/exceljsRead";
...
const reader = new FileReader();
reader.onload = async (e) => {
  const arrayBuffer = e.target?.result as ArrayBuffer;
  const ExcelJS = await loadExcelJsEngine(/* 적절한 loadingToastId */);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);
  const worksheet = workbook.worksheets[0];
  const json = worksheet ? worksheetToJson(worksheet) : [];
  resolve(json);
};
reader.readAsArrayBuffer(file); // binary string이 아니라 ArrayBuffer로 읽어야 함
```

**주의사항:**
- `FileReader.readAsBinaryString` → `readAsArrayBuffer`로 바꿔야 exceljs가 읽을 수 있는 타입이 됨(exceljs는 binary string을 안 받음). `e.target?.result`의 타입도 `string`에서 `ArrayBuffer`로 바뀌므로 관련 타입 캐스팅/체크를 맞출 것.
- `worksheetToJson()`은 `src/lib/excel/exceljsRead.ts`에서 그대로 import해서 재사용(중복 구현 금지) — 1단계에서 만든 것.
- `loadExcelJsEngine()`은 브라우저 전용(내부에서 `typeof window === "undefined"`면 `null` 반환)이므로 서버 컴포넌트에서 실수로 쓰지 않도록 이 두 파일이 실제로 `"use client"` 클라이언트 코드인지 확인.
- 두 함수의 반환 타입(`Promise<any[]>`)과 호출부 시그니처는 절대 바꾸지 말 것 — `useExcelUploader.ts`를 쓰는 `AiSearchTab.tsx`, `moduleTemplates.ts`의 `parseExcelFile`을 쓰는 곳들을 건드릴 필요가 없어야 정상.
- 두 파일에서 `xlsx` import(`await import("xlsx")`)를 완전히 제거할 것.

## 검증
1. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건
2. `npm run lint` — 0 warnings
3. `npx vitest run` — 기존 81개 전부 통과(이 두 함수는 브라우저 `FileReader` API에 의존해서 기존에도 유닛 테스트가 없었을 가능성이 높음 — 있다면 그대로 통과해야 하고, 없다면 새로 만들 필요는 없음)
4. `npm run build` — 정상 완료
5. `AiSearchTab.tsx`, `moduleTemplates.ts`를 사용하는 화면들의 호출부 코드가 안 바뀌었는지(시그니처 유지) 확인
6. 커밋만 하고 **push/병합 금지**

## 완료 보고
- 두 파일 각각 교체 여부
- `readAsArrayBuffer`로 바꾸면서 생긴 타입 이슈 있었다면 어떻게 해결했는지
- 4단계(클라이언트 쓰기 8개 파일)에 참고할 특이사항
