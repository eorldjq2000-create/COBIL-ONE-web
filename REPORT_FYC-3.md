# FYC-3 연말 결산 화면 구현 보고서

## 1. 개요 및 계약 이행 내역
- **계약 ID**: `FYC-3`
- **목적**: 연말 결산 마감 화면(점검표 → 시작 → 미리보기 → 확정 → 완료 화면 및 12/31 vs 1/1 재무상태표 비교, 대표 전용 재오픈) 및 메뉴 등록 구현
- **설계 참조**: `docs/design/fiscal-year-close/` (`FLOW.md`, `PRD.md`, `SPEC.md`, `WIREFRAME.md`)

## 2. 작업 파일 목록 (Strict Ownership: owns 대조)
- `src/app/[lang]/finance/year-close/page.tsx` (22 lines)
- `src/components/finance/yearClose/types.ts` (38 lines)
- `src/components/finance/yearClose/formatters.ts` (37 lines)
- `src/components/finance/yearClose/useYearClose.ts` (187 lines)
- `src/components/finance/yearClose/YearCloseHeader.tsx` (96 lines)
- `src/components/finance/yearClose/YearCloseChecklistCard.tsx` (137 lines)
- `src/components/finance/yearClose/YearClosePreviewCard.tsx` (145 lines)
- `src/components/finance/yearClose/YearCloseCompletedCard.tsx` (87 lines)
- `src/components/finance/yearClose/YearCloseComparisonTable.tsx` (123 lines)
- `src/components/finance/yearClose/YearCloseReopenModal.tsx` (127 lines)
- `src/components/finance/yearClose/YearCloseFrame.tsx` (122 lines)
- `src/components/finance/yearClose/index.ts` (11 lines)
- `src/components/finance/yearClose/yearClose.test.ts` (89 lines)
- `src/data/erpModules/business.ts` (157 lines - 회계 그룹 `fin-group-1`에 `year-close` 메뉴 등록)
- `src/data/erpModules/categories.ts` (197 lines - `cat-finance` entries 그룹에 `['finance', 'year-close']` 매핑)
- `src/data/erpModules/categories.test.ts` (199 lines - 총 소스 쌍 77개로 갱신)
- `src/data/erpModules/menuLinks.yearClose.test.ts` (92 lines - 신규 메뉴 링크 및 권한 단위 테스트)
- `REPORT_FYC-3.md`

## 3. 검증 결과 (Verification Results)
1. **TypeScript Type Check**:
   - `npx tsc --noEmit -p .` → EXIT 0 (타입 오류 0건)
2. **ESLint**:
   - `npx eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/finance/year-close" src/components/finance/yearClose src/data/erpModules` → EXIT 0 (경고/에러 0건)
3. **Vitest**:
   - `npx vitest run src/components/finance/yearClose src/data/erpModules` → EXIT 0 (9 test files, 38 tests passed)
4. **Harness Guards**:
   - `node scripts/harness/kst-guard.mjs` → PASS (A=84, B=2, C=1 기준선 완벽 통과, `.toLocaleString()` 일체 미사용 및 `Intl.NumberFormat` 적용)
   - `node scripts/harness/modal-portal-guard.mjs` → PASS (1098 files scanned, 0 unportaled modal elements)
   - `Line Guard`: 소유 파일 전수 `wc -l <= 199` 검증 완료 (최대 199줄)
   - `₩` 기호 금지 검증: `원` 표기 완료
   - UTF-8 BOM 검증: 없음

## 4. 신규 다국어 번역 키 목록 (총 66건 - ko.json 병합 대상)
오케스트레이터의 `src/locales/ko.json` 반영을 위해 아래 키-값 쌍을 보고합니다:
```json
{
  "(마감 후 대표자만 사유 입력 후 재오픈 가능)": "(마감 후 대표자만 사유 입력 후 재오픈 가능)",
  "12/31 vs 1/1 재무상태표 비교": "12/31 vs 1/1 재무상태표 비교",
  "12/31 재무상태표와 1/1 차기 기초 잔액이 1원 단위까지 일치합니다.": "12/31 재무상태표와 1/1 차기 기초 잔액이 1원 단위까지 일치합니다.",
  "12개월 전체 마감 완료": "12개월 전체 마감 완료",
  "12월 잠금이 해제되고 회계연도 상태가 열림으로 변경됩니다.": "12월 잠금이 해제되고 회계연도 상태가 열림으로 변경됩니다.",
  "1원 일치 검증 완료": "1원 일치 검증 완료",
  "가지급금·가수금 잔액 경고": "가지급금·가수금 잔액 경고",
  "가지급금·가수금 잔액 없음": "가지급금·가수금 잔액 없음",
  "결산 미리보기 데이터를 불러오는 중입니다...": "결산 미리보기 데이터를 불러오는 중입니다...",
  "결산 시 생성된 손익 대체 전표와 차기 이월 전표가 역분개로 취소됩니다.": "결산 시 생성된 손익 대체 전표와 차기 이월 전표가 역분개로 취소됩니다.",
  "결산 시작": "결산 시작",
  "결산 시작 불가 사유": "결산 시작 불가 사유",
  "결산 시작 중...": "결산 시작 중...",
  "결산 재오픈": "결산 재오픈",
  "결산 재오픈 안내": "결산 재오픈 안내",
  "결산 전 점검": "결산 전 점검",
  "결산 중": "결산 중",
  "결산 진행 가능": "결산 진행 가능",
  "결산 확정": "결산 확정",
  "결산 확정 중...": "결산 확정 중...",
  "결산일": "결산일",
  "년 12월 31일 결산 잔액과": "년 12월 31일 결산 잔액과",
  "년 1월 1일 차기 기초 잔액 대조": "년 1월 1일 차기 기초 잔액 대조",
  "년도 결산 진행 중": "년도 결산 진행 중",
  "다시 열기(대표만)": "다시 열기(대표만)",
  "대조할 이월 잔액 내역이 없습니다.": "대조할 이월 잔액 내역이 없습니다.",
  "대표(master)만 결산 재오픈이 가능합니다.": "대표(master)만 결산 재오픈이 가능합니다.",
  "대표·관리자만 결산할 수 있습니다.": "대표·관리자만 결산할 수 있습니다.",
  "마감 담당자": "마감 담당자",
  "마감 안 된 달": "마감 안 된 달",
  "마감 일시": "마감 일시",
  "미승인 전표": "미승인 전표",
  "미승인 전표 0건": "미승인 전표 0건",
  "불일치 항목 존재": "불일치 항목 존재",
  "손익 계정 잔액이 없습니다.": "손익 계정 잔액이 없습니다.",
  "손익 대체 미리보기": "손익 대체 미리보기",
  "손익 대체 및 기수 이월 미리보기": "손익 대체 및 기수 이월 미리보기",
  "손익 대체 전표와 차기 이월 전표가 생성되고 12개월 장부가 마감됩니다.": "손익 대체 전표와 차기 이월 전표가 생성되고 12개월 장부가 마감됩니다.",
  "연말 결산": "연말 결산",
  "원장 보기 →": "원장 보기 →",
  "월 마감 화면 →": "월 마감 화면 →",
  "이월 대상 잔액이 없습니다.": "이월 대상 잔액이 없습니다.",
  "이월 잔액": "이월 잔액",
  "이월이익잉여금 375 반영": "이월이익잉여금 375 반영",
  "일치 여부": "일치 여부",
  "재무 조회 권한이 없습니다 (canViewFinance).": "재무 조회 권한이 없습니다 (canViewFinance).",
  "재무상태표 비교 (12/31 vs 1/1)": "재무상태표 비교 (12/31 vs 1/1)",
  "재무제표 보기": "재무제표 보기",
  "재무제표 비교 접기": "재무제표 비교 접기",
  "재오픈 사유": "재오픈 사유",
  "재오픈 사유는 필수입니다.": "재오픈 사유는 필수입니다.",
  "재오픈 사유를 입력하세요 (필수)": "재오픈 사유를 입력하세요 (필수)",
  "재오픈 실행": "재오픈 실행",
  "재오픈 이력(일시, 실행자, 사유)은 영구 보존됩니다.": "재오픈 이력(일시, 실행자, 사유)은 영구 보존됩니다.",
  "재오픈 처리 중...": "재오픈 처리 중...",
  "전표 목록 보기 →": "전표 목록 보기 →",
  "점검 미완료 항목 존재": "점검 미완료 항목 존재",
  "점검표를 불러오는 중입니다...": "점검표를 불러오는 중입니다...",
  "조회 전용": "조회 전용",
  "지점 사용자는 조회만 가능합니다.": "지점 사용자는 조회만 가능합니다.",
  "차기 기초": "차기 기초",
  "차변·대변 일치": "차변·대변 일치",
  "확정 시 자산·부채·자본 잔액이 다음 연도 1월 1일 기초잔액으로 자동 이월됩니다.": "확정 시 자산·부채·자본 잔액이 다음 연도 1월 1일 기초잔액으로 자동 이월됩니다.",
  "회계연도": "회계연도",
  "회계연도 결산을 확정하시겠습니까?": "회계연도 결산을 확정하시겠습니까?",
  "회계연도가 마감되었습니다.": "회계연도가 마감되었습니다."
}
```

## 5. 미수행 및 범위 밖 사항
- 없음 (지시대로 `git commit` 및 `git push`는 실행하지 않고 워킹 트리에 보존함).
