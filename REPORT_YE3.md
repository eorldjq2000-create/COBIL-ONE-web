# REPORT — YE3 서류 데이터 순수 변환 (원천징수영수증·지급명세서)

## 1. 작업 번호별 대비 표

| # | 계획 작업 항목 | 구현 상태 | 관련 파일 | 비고 |
|---|---|---|---|---|
| ① | receiptData: 원천징수영수증 필드(총급여·비과세·근로소득금액·공제 항목·과세표준·산출세액·세액공제·결정세액·기납부세액·차감징수세액)를 라벨+값 구조로 변환 | 완료 | `src/lib/hr/yearEnd/receiptData.logic.ts` | 165줄, `ReceiptField` 구조, `fieldMap` 제공, 12개월 미만 라벨 지원 |
| ② | statementRows: 지급명세서 1행/직원(주민번호 칸 공란, 지급총액·비과세·소득세·지방소득세·보험료) + 합계행(개별 합, 소수 없음), `layoutVerified:false` | 완료 | `src/lib/hr/yearEnd/statementRows.logic.ts`<br>`src/lib/hr/yearEnd/statementColumns.ts` | 160줄 / 124줄, 한글·영문 필드 동시 매핑, 합계행 정수 연산, CSV UTF-8 BOM 지원 |
| ③ | 모든 출력에 `verified:false` 시 경고 문구(UNVERIFIED_DISCLAIMER: '세무사 검증 전 참고용 — 신고에 사용 금지') 포함 (0-3) | 완료 | 전 모듈 공통 | 영수증 경고노트, 지급명세서 notice, HTML 상단 배너에 필수 주입 |
| ④ | receiptPrint: 원천징수영수증 순수 HTML 인쇄 변환 로직 | 완료 | `src/lib/hr/yearEnd/receiptPrint.logic.ts` | 87줄, 인쇄용 CSS 포함, 주민번호 공란, 음수 환급 부호 유지 |

## 2. 변형 입력 테스트 목록

새 테스트 파일 3개 작성 (`receiptData.test.ts`, `statementRows.test.ts`, `receiptPrint.test.ts`):

1. **환급(음수) 표시 부호·0원**
   - `receiptData.logic > 변형 입력 테스트: 환급(음수) 표시 부호와 0원이 정확히 포맷팅되어야 한다`
   - `receiptPrint.logic > 환급(음수) 금액과 0원이 정상적으로 표시되어야 한다`
2. **이름에 쉼표·`=`**
   - `statementRows.logic > 변형 입력 테스트: 이름에 쉼표와 = 기호가 있어도 CSV 수식 주입이 차단되고 안전하게 처리된다`
   - `receiptPrint.logic > escapeHtml 유틸리티가 특수문자를 올바르게 이스케이프한다`
3. **verified:false 문구 누락 시 테스트 실패**
   - `receiptData.logic > 변형 입력 테스트: verified:false 시 경고 문구가 반드시 포함되어야 한다 (누락 시 실패)`
   - `statementRows.logic > 변형 입력 테스트: verified:false 시 경고 문구가 포함되어야 한다 (누락 시 테스트 실패)`
   - `receiptPrint.logic > verified:false 일 때 상단 경고 배너가 출력되어야 한다`
   - `receiptPrint.logic > verified:true 일 때 상단 경고 배너가 출력되지 않아야 한다`
4. **주민번호 13자리가 입력 객체에 있어도 출력 0건**
   - `receiptData.logic > 변형 입력 테스트: 주민번호 13자리가 입력 객체에 있어도 출력 결과에 0건이어야 한다`
   - `statementRows.logic > 변형 입력 테스트: 주민번호 13자리가 입력에 있어도 출력 객체 및 CSV에 0건이어야 한다`
   - `receiptPrint.logic > 입력에 주민번호 13자리가 있어도 HTML 출력 전체에서 0건이어야 한다`
   - `receiptPrint.logic > HTML 테이블 내 주민등록번호는 항상 공란이어야 한다`
5. **12개월 미만 직원 라벨**
   - `receiptData.logic > 변형 입력 테스트: 12개월 미만 직원은 별도 라벨이 표시되어야 한다`
   - `statementRows.logic > 변형 입력 테스트: 12개월 미만 직원은 별도 라벨 및 isPartialYear 플래그가 설정되어야 한다`
   - `receiptPrint.logic > 12개월 미만 직원은 [중도입사/퇴사] 태그와 근무월수가 출력되어야 한다`
6. **합계행 = 개별 합 (소수 없음)**
   - `statementRows.logic > 합계행은 개별 행의 합과 완벽히 일치해야 하며 소수점이 없어야 한다`

## 3. verify 실행 결과 (끝 10줄)

```
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Test Files  9 passed (9)
Tests  62 passed (62)
```
