# REPORT_UX-7.md

## 1. 수정 파일과 owns 대조 (Modified Files vs OWNS)
- [x] `docs/design/ui-tokens/GRAY.md` (새로 생성됨 — owns 목록 포함)
- [x] `REPORT_UX-7.md` (새로 생성됨 — owns 목록 포함)
- owns 밖 파일 수정: 0건 (코드 수정 없음, 결정 문서만 작성)

## 2. verify 실제 출력 및 exit code
- **명령어**: `Test-Path docs/design/ui-tokens/GRAY.md`
- **출력**:
```text
True
```
- **Exit Code**: `0`

## 3. 회색 계열 색상 통일 결정안 요약
- **전체 사용 현황 (`src/**/*.tsx` 정적 집계)**:
  - `neutral`: 13,335 회 (70.7%)
  - `gray`: 2,868 회 (15.2%)
  - `zinc`: 1,428 회 (7.6%)
  - `slate`: 1,224 회 (6.5%)
  - `stone`: 0 회 (0.0%)
- **최종 추천안**: `neutral` 단일 표준으로 통일
  - 기존 70.7% 점유율로 마이그레이션 변경폭 최소화
  - `globals.css` 및 `tailwind.config.js`의 HSL 무채색(`0 0% X%`) 및 다크모드(`#0a0a0a`)와 1:1 완벽 정합
  - 브랜드 색상(`cobil-600` / `#0284c7`) 대비 극대화
- **후속 계획**: 사장님 승인 후 `UX-7b`에서 치환 스크립트 실행 예정.

## 4. 못 한 것 (Unfinished Items)
- 없음 (계획된 모든 분석 및 결정 문서 작성 완료)

## 5. 발견했으나 안 고친 것 (Discovered but Not Fixed)
- 화면 파일 전반(257개 파일)에 걸친 `gray`, `slate`, `zinc` 잔존 토큰 5,520개: UX-7 계약 명세에 따라 사장님 기준안 승인 전까지 코드 수정을 하지 않고 후속 계약(UX-7b)으로 위임.
