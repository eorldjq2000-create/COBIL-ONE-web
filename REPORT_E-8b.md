# REPORT — E-8b EDI 거래처 설정 화면 2차

## 1. 개요
E-8a의 상세 화면에 3개 탭을 추가 및 연결 완료:
1. **품번 대응표**: 검색·표(거래처 품번·우리 품목(코드)·단위·사용·수정/삭제), "n / 5,000", 줄 추가 다이얼로그, 엑셀 양식 다운로드, 엑셀 가져오기 미리보기 및 오류 행 제외 반영 (반영 중 409 재시도 안내 및 파일 불일치 409 안내 처리)
2. **운송사 코드**: 우리 운송사 코드 → 거래처 코드 매핑 편집(최대 50개), 키 중복 방지, 저장(PATCH rev), REV_CONFLICT 안내
3. **포털 양식**: PORTAL 거래처에만 탭 노출, 칸 순서 이동(↑/↓), 추가/삭제, 원천 선택(PORTAL_SOURCES), 기본 양식 되돌리기, 저장(PATCH rev, EdiMapping strict 스키마 준수)

---

## 2. PORTAL_SOURCES 상수 표

선택 목록은 `DEFAULT_EDI_MAPPING.portal_columns`의 source들과 `outboundPortal.ts`가 `portalRows`에 전달하는 행/문서 객체의 키들을 합집합하여 구성:

| Source 키 | 한국어 라벨 | 출처 |
|---|---|---|
| `po_number` | 발주번호 | `DEFAULT_EDI_MAPPING.portal_columns`, `outboundPortal.ts` lines |
| `partner_sku` | 품목코드 | `DEFAULT_EDI_MAPPING.portal_columns`, `outboundPortal.ts` lines |
| `item_name` | 품명 | `DEFAULT_EDI_MAPPING.portal_columns`, `outboundPortal.ts` lines |
| `qty` | 수량 | `DEFAULT_EDI_MAPPING.portal_columns`, `outboundPortal.ts` lines |
| `uom` | 단위 | `DEFAULT_EDI_MAPPING.portal_columns`, `outboundPortal.ts` lines |
| `unit_price` | 단가 | `DEFAULT_EDI_MAPPING.portal_columns`, `outboundPortal.ts` lines |
| `delivery_date` | 납기일 | `DEFAULT_EDI_MAPPING.portal_columns`, `outboundPortal.ts` lines |
| `line_no` | 행번호 | `outboundPortal.ts` lines |
| `item_id` | 품목ID | `outboundPortal.ts` lines |
| `lots` | LOT 목록 | `outboundPortal.ts` lines |

---

## 3. 수정 및 생성 파일 목록 (`owns` 대조)

모든 파일은 200줄 이하 원칙을 엄격 준수하고 BOM 없이 UTF-8로 작성되었습니다:

- `src/components/SCM/edi/EdiItemMapTab.tsx` (191줄, 생성) - 품번 대응표 탭
- `src/components/SCM/edi/EdiItemMapRowDialog.tsx` (195줄, 생성) - 줄 추가/수정 다이얼로그 (ModalPortal)
- `src/components/SCM/edi/EdiItemMapImport.tsx` (170줄, 생성) - 엑셀 가져오기 미리보기/반영 모달 (ModalPortal)
- `src/components/SCM/edi/EdiCarrierMapTab.tsx` (176줄, 생성) - 운송사 코드 매핑 탭
- `src/components/SCM/edi/EdiPortalColumnsTab.tsx` (191줄, 생성) - 포털 양식 칸 편집 탭
- `src/components/SCM/edi/ediItemMap.logic.ts` (138줄, 생성) - 사유 문구·요약 집계·409 처리·SKU 검증
- `src/components/SCM/edi/ediItemMap.logic.test.ts` (153줄, 생성) - 대응표 단위 테스트
- `src/components/SCM/edi/ediMappingForm.logic.ts` (170줄, 생성) - 원천 상수·이동·검증·패치 빌더
- `src/components/SCM/edi/ediMappingForm.logic.test.ts` (196줄, 생성) - 포털/운송사 폼 단위 테스트
- `src/components/SCM/edi/exportItemMapTemplate.ts` (51줄, 생성) - 엑셀 양식 다운로드 유틸리티
- `src/hooks/scm/useEdiItemMap.ts` (189줄, 생성) - 품목 대응표 전용 훅
- `src/components/SCM/edi/EdiPartnerDetail.tsx` (127줄, 수정 - diff 12줄) - 탭 연결 및 렌더링
- `src/locales/ko.json` (수정) - 다국어 키 추가
- `src/locales/en.json` (수정) - 영어 번역 추가
- `src/locales/ja.json` (수정) - 일본어 번역 추가
- `src/locales/zh.json` (수정) - 중국어 번역 추가
- `REPORT_E-8b.md` (본 보고서)

---

## 4. `verify` 실행 결과 및 종료 코드

실행 명령:
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/SCM/edi src/hooks/scm && npx vitest run src/components/SCM/edi && npm run check-i18n && node scripts/harness/line-guard.mjs
```

종료 코드: **0 (ALL PASS)**

### verify 끝 10줄 출력
```text
Test Files  4 passed (4)
Tests  38 passed (38)
Start at  09:43:47
Duration  746ms (transform 933ms, setup 0ms, import 1.36s, tests 49ms, environment 0ms)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js
...
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. 미완료 항목 및 발견 사항
- **못 한 항목**: 없음 (계획된 모든 요구사항 100% 이행)
- **범위 밖이라 안 고친 발견 사항**: 없음 (서버 API 및 타 모듈 미수정, owns 범위 내에서만 최소 diff로 수술적 구현 완료)
