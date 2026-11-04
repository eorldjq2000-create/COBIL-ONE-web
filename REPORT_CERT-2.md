# REPORT: CERT-2 — 인증관리 화면

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/components/certifications/types.ts`: 컴포넌트 프롭스 및 확장 타입 정의 (19줄)
- `src/components/certifications/CertificationStatusBadge.tsx`: 인증 상태 및 D-60/D-30 긴급도 배지 컴포넌트 (119줄)
- `src/components/certifications/CertificationStatsCards.tsx`: 상단 통계 카드 (총 건수, 만료 임박, 사후심사 대상, 만료) (58줄)
- `src/components/certifications/CertificationBasicFields.tsx`: 인증 기본 정보 입력 폼 필드 (142줄)
- `src/components/certifications/CertificationSurveillanceEditor.tsx`: 사후심사일 목록 추가/삭제 편집기 (72줄)
- `src/components/certifications/CertificationModal.tsx`: 신규 등록 및 수정 모달 (<ModalPortal> 탑재) (137줄)
- `src/components/certifications/CertificationTransitionActions.tsx`: 상태 전이 액션 버튼 바 (89줄)
- `src/components/certifications/CertificationHistoryTimeline.tsx`: 불변 변경 이력 타임라인 (53줄)
- `src/components/certifications/CertificationDetailModal.tsx`: 인증 상세 조회 및 WIREFRAME 헤더 표기 모달 (<ModalPortal> 탑재) (154줄)
- `src/components/certifications/CertificationList.tsx`: WIREFRAME 조감도 한 줄 표기 및 필터/검색 테이블 목록 (162줄)
- `src/components/certifications/CertificationView.tsx`: 인증 대장 메인 뷰 오케스트레이션 컴포넌트 (140줄)
- `src/components/certifications/CertificationComponents.test.ts`: 컴포넌트 렌더링 및 WIREFRAME 문구 검증 단위 테스트 (119줄)
- `src/app/[lang]/production/qc/certifications/page.tsx`: SubscriptionGuard 품질 검사 권한 연동 라우트 페이지 (11줄)

## 2. 검증 실제 출력 및 Exit Code
### A. Vitest 컴포넌트 테스트
```text
npx.cmd vitest run src/components/certifications
✓ src/components/certifications/CertificationComponents.test.ts (5 tests)
Test Files  1 passed (1)
Tests  5 passed (5)
Exit code: 0
```

### B. ESLint
```text
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/production/qc/certifications" src/components/certifications
(0 warnings, 0 errors)
Exit code: 0
```

### C. Harness 가드
```text
node scripts/harness/kst-guard.mjs
[kst-guard] 실측치: A(toLocale)=82, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
Exit code: 0

node scripts/harness/modal-portal-guard.mjs
[Modal Portal] PASS: 1245 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
Exit code: 0
```

## 3. 미수행 항목
- `src/data/erpModules/**`, `src/locales/ko.json`, `scripts/harness/baseline.json`: 서브에이전트 공유 파일 수정 금지 지침에 따라 직접 수정하지 않고 아래 메뉴 등록 규격 및 신규 번역 키로 제공합니다.

## 4. 메뉴 등록 규격 (src/data/erpModules 반영 제안)
- `src/data/erpModules/operations.ts`의 `prod-group-3` (설비 & 품질 검증):
  ```ts
  { key: "certifications", href: "/production/qc/certifications", label: t('인증 관리') || '인증 관리' }
  ```
- `src/data/erpModules/categories.ts`:
  ```ts
  ['quality', 'catgroup.quality', '품질', [['production', 'qc'], ['scm', 'quality-claims'], ['production', 'qc/certifications']]]
  ```

## 5. 신규 한글 번역 키 목록 (src/locales/ko.json 추가 대상)
- `"품질 인증 대장": "품질 인증 대장"`
- `"인증 관리": "인증 관리"`
- `"신규 인증 등록": "신규 인증 등록"`
- `"인증 정보 수정": "인증 정보 수정"`
- `"인증 종류": "인증 종류"`
- `"예: ISO 9001, KC, CE": "예: ISO 9001, KC, CE"`
- `"인증기관": "인증기관"`
- `"예: 한국표준협회(KSA), KTL": "예: 한국표준협회(KSA), KTL"`
- `"인증명": "인증명"`
- `"예: 품질경영시스템 인증": "예: 품질경영시스템 인증"`
- `"인증번호": "인증번호"`
- `"인증번호 입력": "인증번호 입력"`
- `"발급일자": "발급일자"`
- `"만료일자": "만료일자"`
- `"만료일자는 발급일자보다 이후여야 합니다.": "만료일자는 발급일자보다 이후여야 합니다."`
- `"사후심사일 목록": "사후심사일 목록"`
- `"인증 및 심사 비용 (원)": "인증 및 심사 비용 (원)"`
- `"비고 / 특이사항": "비고 / 특이사항"`
- `"인증 범위, 특이사항 입력": "인증 범위, 특이사항 입력"`
- `"총 인증 건수": "총 인증 건수"`
- `"만료 임박 (D-60 이내)": "만료 임박 (D-60 이내)"`
- `"사후심사 대상": "사후심사 대상"`
- `"기간 만료": "기간 만료"`
- `"인증 유효": "인증 유효"`
- `"심사 준비중": "심사 준비중"`
- `"효력 정지": "효력 정지"`
- `"인증 취소": "인증 취소"`
- `"폐기됨": "폐기됨"`
- `"만료됨": "만료됨"`
- `"만료 임박": "만료 임박"`
- `"만료 예정": "만료 예정"`
- `"사후심사 임박": "사후심사 임박"`
- `"사후심사 예정": "사후심사 예정"`
- `"인증 상태 전이": "인증 상태 전이"`
- `"사후/갱신심사 신청": "사후/갱신심사 신청"`
- `"심사 합격 (유효 복귀)": "심사 합격 (유효 복귀)"`
- `"정지 해제 (유효 복귀)": "정지 해제 (유효 복귀)"`
- `"인증서 갱신 완료": "인증서 갱신 완료"`
- `"인증 승인 및 발급": "인증 승인 및 발급"`
- `"변경 및 심사 이력": "변경 및 심사 이력"`
- `"이력 로딩 중...": "이력 로딩 중..."`
- `"기록된 이력이 없습니다.": "기록된 이력이 없습니다."`
- `"최초 등록": "최초 등록"`
- `"정보 수정": "정보 수정"`
- `"상태 변경": "상태 변경"`
- `"다음 사후심사": "다음 사후심사"`
- `"인증 목록 불러오는 중...": "인증 목록 불러오는 중..."`
- `"등록된 인증 내역이 없습니다.": "등록된 인증 내역이 없습니다."`
- `"인증을 폐기/삭제하시겠습니까?": "인증을 폐기/삭제하시겠습니까?"`
- `"건의 기한 알림이 발송되었습니다.": "건의 기한 알림이 발송되었습니다."`
- `"회사 인증(ISO 9001·14001, KC 등)의 유효기간, 사후심사 및 이력을 체계적으로 관리합니다.": "회사 인증(ISO 9001·14001, KC 등)의 유효기간, 사후심사 및 이력을 체계적으로 관리합니다."`
- `"알림 점검 중...": "알림 점검 중..."`
- `"기한 알림 수동 점검": "기한 알림 수동 점검"`
