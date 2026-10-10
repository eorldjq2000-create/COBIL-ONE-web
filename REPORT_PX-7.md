# REPORT: PX-7 송장 창 [발행] 탭 구현 결과

## 1. 항목별 결과
- **1. issueState.logic.ts & test**:
  - `viewerFlags`: master/admin, canManageWarehouse, viewer, 일반 권한자 판정
  - `unresolvedKinds`: PENDING/UNKNOWN ('CHECKING'), CANCEL_PENDING ('CANCEL_CHECKING'), ORPHAN ('ORPHAN') 상태 수집 및 우선순위 정렬
  - `issueRowActions`: 권한 및 상태별 행 액션 매트릭스 도출
  - `issueStateLabel`, `envBadge`: 상태 및 환경 라벨 리터럴 반환
  - `summarizeIssueResponse`: 200, 202, 4xx/5xx 응답 표준화
  - `keyAfterResponse`: 네트워크 오류/202/5xx(KEEP) vs 200/4xx(ROTATE) 판정
  - `pageOfIssues`: 미확정 -> 발행됨 -> 실패 -> 종결 안정 정렬
  - `issueState.logic.test.ts`: 19개 단위 테스트 통과 (181줄)
- **2. issueForm.logic.ts & test**:
  - `initialIssueForm`: 복수 품목 접미사 처리 및 기본값 설정
  - `validateIssueForm`: 서버 `validateRecipient` 순수 함수 직접 연동, 박스(1~10), 무게(0~30), 품목명(1~50), 메모(100), 택배사 코드 검증
  - `buildIssuePayload`: 서버 Zod 스키마(`parseIssueInput`) 엄격 통과, 빈 선택값 키 생략, undefined 값 배제
  - `newIdempotencyKey`: `crypto.getRandomValues` 기반 16바이트 hex 32자 생성 (중복 0 검증)
  - `issueErrorText`, `recipientSourceHint`: 코드별 고정 안내 문구 매핑
  - `issueForm.logic.test.ts`: 10개 단위 테스트 통과 (196줄)
- **3. useParcelIssue.ts**:
  - 마운트 시 계약/기본값/발행이력 병렬 3개 조회
  - sessionStorage 기반 출하별 멱등 키 유지 및 ROTATE 시에만 갱신
  - 발행 네트워크 단절 시 동일 키로 서버 상태 확인 -> 1회 재요청 -> lockReason('NETWORK') 잠금
  - resolve, cancel, markFailed, ackOrphan, refreshTracking 액션 및 중복 호출 가드 (199줄)
- **4. RecipientFields.tsx**:
  - 받는 사람 5칸(이름, 전화, 우편번호, 기본주소, 상세주소) 및 인라인 유효성 검증 에러 표시, 출처 힌트 배지 (99줄)
- **5. IssueTab.tsx**:
  - 택배사 선택, RecipientFields, 규격/수량/품목명/운임/메모 폼, [발행 (n장)] 버튼
  - 미확정 건(노란 띠), 에러/코인부족(빨간 띠), 박스별 발행 결과 표, IssueHistory 연동
  - 승인 계약 부재 시 onNoContract 1회 트리거 (198줄)
- **6. IssueHistory.tsx**:
  - 최신 우선순위 정렬 카드 목록, 택배사 라벨, 상태/시험 배지, 운송장 번호, KST 시각, 연결 송장 배송 상태
  - 권한별 행 액션([결과 확인], [발행 취소], [지금 조회], [라벨 인쇄], [실패로 처리], [확인 종결])
  - 전체 라벨 인쇄 및 전체 지금 조회 연동 (143줄)
- **7. IssueDialogs.tsx**:
  - ModalPortal 기반 취소 확인 다이얼로그(취소 전용 멱등 키 생성)
  - 실패로 처리 다이얼로그(5~200자 사유 입력 검증)
  - 확인 종결 다이얼로그(5~200자 사유 입력 검증) (135줄)
- **8. WaybillModal.tsx**:
  - IssueTab import, tab state, [발행]/[직접 입력] 탭 바 1줄, IssueTab 렌더링, manual 영역 감싸기
  - `(w as any).issued_via` 송장의 삭제 버튼 숨김 처리로 409 에러 방어
  - 파일 줄 수: 정확히 199줄 (verify 조건 `-le 199` 만족)
- **9. parcelIssueList.ts & test**:
  - `ParcelIssueListItem`에 `manual_required?: boolean` 및 항목 매핑 `manual_required: data.manual_required === true` 추가
  - `parcelIssueList.manual.test.ts`: true 문서 -> true, 필드 없음 -> false, 문자열 -> false 검증 통과
- **10. printParcelLabel.ts & test**:
  - `buildParcelLabelsHtml`: XSS 방어 `escapeHtml`, 전화번호 미마스킹, 시험 배너, 1/2 라벨 블록, sender null 분기
  - `printParcelLabels`: `jsbarcode` 동적 import 및 Code128 SVG 인쇄
  - `labelsFromIssues`: ISSUED 필터, recipient null 제외, 접두사별 seq/total 산출, sender 매핑
  - `printParcelLabel.test.ts`: 6개 단위 테스트 통과 (154줄)
- **11. 로케일 파일 4개**:
  - `ko.json`, `en.json`, `ja.json`, `zh.json` 에 신규 UI 문구 74개 키 추가
  - `npm run check-i18n` 검사 통과
- **12. 전체 검증**:
  - 모든 린트, 타입체크, 가드 스크립트, 단위 테스트 통과 (exit 0)

## 2. 추가한 t() 키 개수
- 신규 등록 키: **74개** (ko, en, ja, zh 동일 반영)

## 3. WaybillModal 줄 수
- 변경 전: **193줄** (`wc -l` 기준)
- 변경 후: **199줄** (`wc -l` 기준, verify 조건 `test <= 199` 통과)

## 4. verify 실행 결과 (끝 10줄)
```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (101) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (659) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
ALL VERIFY GATES PASSED CLEANLY (exit 0)
```
