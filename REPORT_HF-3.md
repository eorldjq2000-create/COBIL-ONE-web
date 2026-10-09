# REPORT — HF-3: 4대보험·원천세 신고 파일 생성기(xlsx·고정폭)

## 1. 수정 파일 목록 (owns 대조)
모든 변경 파일은 `PLAN.md`의 `owns` 범위 내에 정확히 위치하며, 기존 파일 수정 없이 신규 파일로만 작성되었습니다.

- `src/lib/hr/filing/writeXlsx.ts` (신규, 55줄) — xlsx 파일 생성기 (전 칸 문자열 셀 `@`, unverifiedBanner 지원)
- `src/lib/hr/filing/writeXlsx.test.ts` (신규, 120줄) — xlsx 생성 및 재로드 왕복 테스트
- `src/lib/hr/filing/writeFixedWidth.ts` (신규, 65줄) — 고정폭 텍스트 생성기 (EUC-KR/UTF-8, 바이트 패딩, CRLF/LF)
- `src/lib/hr/filing/writeFixedWidth.test.ts` (신규, 148줄) — 고정폭 생성 및 왕복 인코딩/길이/오버플로/문자셋/에러 메시지 마스킹 테스트
- `REPORT_HF-3.md` (신규)

## 2. 작업 구현 요약
1. **writeXlsx.ts**:
   - `ExcelJS` 워크북 생성, 시트명 설정 (`form.output.sheetName`).
   - `unverifiedBanner` (서식 미검증 시) 1행에 `'참고용 — 공식 서식 확인 전'` 배너 추가.
   - 머리글 행 및 데이터 행의 모든 셀을 문자열(`cell.value = String(...)`, `cell.numFmt = '@'`)로 강제 저장하여 수식 주입 및 자동 계산 실행 차단.
2. **writeFixedWidth.ts**:
   - `form.output.type !== 'fixed'` 시 `FORM_NOT_FIXED` 예외 발생.
   - 각 칸 값을 NFC로 정규화 후 EUC-KR 유효성 검사 (`!isEucKrRepresentable` 시 `CHARSET: line X, column Y`).
   - 컬럼 타입에 따라 패딩 적용 (`digits`·`amount`: 왼쪽 0 채움, `text`·`date8`: 오른쪽 공백 채움).
   - 컬럼 바이트 초과 시 `FIXED_WIDTH_OVERFLOW: line X, column Y`, 레코드 바이트 길이 불일치 시 `RECORD_LENGTH_MISMATCH` 예외 발생.
   - 줄 번호 및 컬럼 키만 예외 메시지에 기록하며, 행 값·주민번호 등 민감 데이터 0회 노출.
3. **단위 테스트**:
   - xlsx: 시트명, 배너 유무, 전 셀 문자열 타입(`ValueType.String`), formula 0개, `FORM_NOT_XLSX` 검증 통과.
   - fixed: 레코드 바이트 30 고정, CRLF/LF 개행, 한글 2바이트 계산, NFD 입력 NFC 정규화, 오버플로/이모지 예외 및 메시지 내 원문 미노출 검증 통과.
4. **200줄 래칫 가드**: 신규 파일 4개 모두 200줄 이하 유지 (`node scripts/harness/line-guard.mjs` PASS).

## 3. verify 실제 출력 및 Exit Code
명령어:
`cmd /c "npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/hr/filing/writeXlsx.ts src/lib/hr/filing/writeXlsx.test.ts src/lib/hr/filing/writeFixedWidth.ts src/lib/hr/filing/writeFixedWidth.test.ts && npx vitest run src/lib/hr/filing && node scripts/harness/line-guard.mjs"`

- Exit Code: `0`
- verify 끝 10줄 출력:
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-hf-3

 Test Files  9 passed (9)
      Tests  67 passed (67)
   Start at  05:28:06
   Duration  969ms (transform 966ms, setup 0ms, import 1.85s, tests 261ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 처리하지 못한 항목
- 없음 (100% 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
