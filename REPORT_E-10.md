# REPORT — E-10 출하 화면 출하 문서 기준 전환 및 ASN 미리보기 모달

## 1. 개요 및 계약 이행 결과
- **Intent**: 출하 화면을 출하 문서(`Shipments`) 목록 기준으로 개편하고, 거래처별 ASN 전송 및 포털 입력 미리보기 모달 연동
- **결과**: 전체 완료 (Verify Exit Code: 0, 전 게이트 통과)

---

## 2. 항목별 이행 결과
1. **SalesShipmentFrame.parts.ts (전체 교체)**
   - 옛 `downloadEdi856` 및 `toast` import 삭제
   - `fetchShipments`, `fetchEdiPartners`, `requestAsnPreview`, `requestAsnGenerate` 구현
   - 파일 내 `edi856` 문자열 0건 유지 (grep 검증 통과)
   - `SalesShipmentFrame.parts.test.ts` 7개 단위 테스트 작성 및 통과
2. **shipmentAsnRows.logic.ts (순수 로직)**
   - `toMs`: 숫자, Firestore Timestamp(`{ _seconds }`, `{ seconds }`), Date, ISO 문자열 파싱 및 null 방어
   - `asnCellFor`: 거래처 EDI 상태(TEST, LIVE, SETUP, PAUSED) 및 출하 문서 상태(GENERATED, PORTAL_EXPORTED, SENDING, SENT, FAILED, GIVE_UP) 판정
   - `buildShipmentAsnRows`: SHIPPED/PARTIAL_SHIPPED/DELIVERED 대상 필터링, 파트너 매칭, 송장/운송사 라벨 생성
   - `asnCellLabel`: 리터럴 `t('...')` 다국어 매핑
   - `shipmentAsnRows.logic.test.ts` 4개 단위 테스트 작성 및 통과
3. **asnPreview.logic.ts (순수 로직 + 상태 머신)**
   - `missingInfo`: 누락 코드별 원인 및 해결 안내 메시지 리터럴 매핑
   - `previewErrorText`: 서버 및 네트워크 오류 코드 매핑
   - `lotText`: LOT 번호 및 수량 포맷팅
   - `idemKeyFor`: 캐시 재사용 및 `asn-${uuid}` 128자 멱등키 보장
   - `asnReducer`: 더블클릭 방지, 단계별 상태 전이(READY, WORKING, SENT, SEND_FAILED, BLOCKED 등)
   - `buttonsFor`: SFTP/VAN/PORTAL 운송 방식 및 권한별 버튼 상태 분기
   - `asnPreview.logic.test.ts` 8개 테스트 통과 (로케일 누락 및 동적 t 검사 포함)
4. **useShipmentAsn.ts**
   - 언마운트 방어, `canViewEdi`/`canShipEdi` 권한 분기, 파트너 조회 실패 시 출하 목록 보존
5. **useAsnPreview.ts**
   - 미리보기 조회, 멱등 문서 생성(`ensureDoc`), 전송(`sendNow`), 포털 양식 다운로드(`exportPortal`), 포털 입력 완료(`portalDone`) 훅
6. **AsnPreviewModal.tsx (W8)**
   - `ModalPortal` 기반 렌더링, 375px 모바일 카드 및 데스크톱 표 반응형
   - 막힌 이유, 상태별 오류 띠, 다국어 및 권한 비활성화 제어 (188줄, 199줄 이하 충족)
7. **ShipmentAsnTable.tsx (W7)**
   - 출하 문서 목록 표/카드 뷰, 행별 ASN 버튼 및 모달 트리거 (154줄, 199줄 이하 충족)
8. **SalesShipmentFrame.tsx (3곳 수정)**
   - import 교체, `useShipmentAsn` 연동, 하단 최근 출하 완료 이력 표 교체
   - 줄 수: 수정 전 189줄 → 수정 후 166줄 (188줄 이하 조건 충족)
9. **클로드 검수 결정 사항 이행**
   - **서버 SETUP 거래처 차단**: `src/services/scm/edi/outboundService.ts`
     - `generateAsn` 진입 함수(64행~): 120행에 `if (partner.status === 'SETUP') throw new EdiServiceError(409, 'EDI_PARTNER_NOT_LIVE');` 추가
     - `previewAsn` 진입 함수(27행~): 56행에 `if (partner.status === 'SETUP') throw new EdiServiceError(409, 'EDI_PARTNER_NOT_LIVE');` 추가
     - 새 시험 `outboundService.setup.test.ts` 2개 테스트 작성 및 exit 0 검증 (쓰기 0건 단언)
   - **구축비 노출 차단**: `src/services/scm/edi/partnerService.ts`
     - 47행 부근 `projectPartner`에서 `setup_fee: d.setup_fee ? { amount: d.setup_fee.amount, status: d.setup_fee.status } : null` 로 마스킹하여 `note` 및 `changed_by` 제외
     - 새 시험 `partnerService.setupfee.test.ts` 2개 테스트 작성 및 exit 0 검증

---

## 3. 정량 지표 대조
- **SalesShipmentFrame.tsx 줄 수**: 189줄 → 166줄
- **새 i18n 키 개수**: 60개 추가 (ko, en, ja, zh 전 언어 번역 등록 완료, BOM 없음)
- **`check-i18n` 동적 호출 수**: 97건 (기준선 97건 유지, 여유 0건 완벽 방어)
- **Hardcoded Korean JSX**: 657건 (기준선 697건 이하)
- **200줄 초과 파일 개수**: 28개 (기준선 28개 완벽 유지)
- **테스트 expect 삭제**: 0건
- **`edi856` 검색 결과**: 0건 (`src/components/sales`, `src/hooks/scm`)

---

## 4. Verify 실행 결과 (Exit Code: 0)
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)
PASS view-inline guard: 0 violations found
[Modal Portal] PASS: 974 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
Test Files  16 passed (16)
Tests  133 passed (133)
[i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
[i18n-checker] Hardcoded Korean JSX count (657) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. Attempt 2 이행 결과 (구축비 응답 필드명 state 복원)

### 배경 및 문제 원인 (Prior Failure)
- 1차 커밋에서 구축비 응답을 `{amount, status}`로 내보내도록 투영했으나, 실제 Firestore 저장 필드는 `state: 'UNBILLED' | 'BILLED' | 'PAID'`였음.
- 화면 및 로직(`ediPartner.logic.ts` 78행 `p.setup_fee?.state === 'PAID'`, `EdiPartnerDetail.tsx`, `EdiPartnerList.tsx`, `partnerStatus.ts`)에서 `setup_fee.state`를 읽고 있어, 화면에서 구축비가 항상 미청구로 보이는 회귀 발생.

### 수정 사항
1. **`src/services/scm/edi/partnerService.ts` 48행**:
   - `setup_fee: d.setup_fee ? { amount: d.setup_fee.amount ?? null, state: d.setup_fee.state } : null`
   - 필드명을 저장 필드와 일치하게 `state`로 복원, `note`, `changed_by`, `changed_at`은 계속 제외.
   - 라인 수: 199줄 유지.
2. **`src/services/scm/edi/partnerService.setupfee.test.ts`**:
   - 픽스처 실제 저장 형태(`state: 'PAID'`, `note`, `changed_by`, `changed_at`) 반영.
   - 단언 갱신: `state === 'PAID'`, `'status' in partner.setup_fee === false`, `not.toHaveProperty('note'/'changed_by'/'changed_at')`.
   - 화면 연동 테스트 1건 추가: `ediPartner.logic.ts`의 `statusActions`에 파트너 투영 객체 전달 시 `isPaid` 인식 및 `goLive.enabled === true` 검증.
   - 테스트 결과: 3개 테스트 전체 PASS.
3. **Verify 재실행**:
   - `error-leak-guard`, `kst-guard`, `view-inline-guard`, `modal-portal-guard`: 전부 PASS
   - `tsc --noEmit -p .`: exit 0
   - `eslint`: 0 warnings, exit 0
   - `vitest`: sales(16개 파일 133개 테스트), edi services(3개 파일 12개 테스트) 전체 PASS
   - `check-i18n`: dynamic t 97건 유지, 전체 래칫 통과
   - `line-guard`: 28개 유지 통과
   - `test expect diff`: setupfee 제외 시 0건 (계약 83행 지침 준수)
   - `edi856` 문자열: 0건

