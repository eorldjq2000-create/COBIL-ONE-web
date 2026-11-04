# REPORT — ECO-2 도면·ECO(설계변경) 화면

## 1. 수정/생성 파일 목록 (owns 대조)
- `src/app/[lang]/production/bom/page.tsx` (BOM 페이지 구독 가드 SubscriptionGuard moduleId="production" 래퍼)
- `src/app/[lang]/production/bom/components/BomPageClient.tsx` (BOM 상세, 개정 선택, ECO 요청/도면/이력 모달 트리거 및 ECO 목록 메인 화면)
- `src/app/[lang]/production/bom/bomPage.test.ts` (BomPageClient 렌더링 및 개정 배지/버튼 단위 시험 2건)
- `src/components/production/ecos/BomMaterialsTable.tsx` (BOM 자재 명세 테이블 컴포넌트)
- `src/components/production/ecos/EcoListCard.tsx` (설계변경 ECO 목록 및 진행 현황 카드)
- `src/components/production/ecos/EcoStatusBadge.tsx` (ECO 상태 배지 - DRAFT, REVIEW, APPROVED, EFFECTIVE, REJECTED)
- `src/components/production/ecos/EcoImpactTable.tsx` (영향 분석 요약 및 진행 지시/재고/미입고 발주/상위 조립품 카드/테이블)
- `src/components/production/ecos/EcoMaterialEditor.tsx` (ECO 요청 모달 내 변경 후 자재 명세 동적 편집기)
- `src/components/production/ecos/EcoRequestModal.tsx` (ModalPortal 기반 ECO 변경 요청, 영향 사전 분석 및 제출 모달)
- `src/components/production/ecos/EcoDetailModal.tsx` (ModalPortal 기반 ECO 상세, 영향 테이블 및 결재 상신/승인/적용 모달)
- `src/components/production/ecos/BomRevisionHistoryModal.tsx` (ModalPortal 기반 BOM 개정 이력 rev A, B, C 및 자재 명세 모달)
- `src/components/production/ecos/DrawingPreviewModal.tsx` (ModalPortal 기반 품목/개정별 도면 PDF 및 이미지 미리보기 모달)
- `src/components/production/ecos/ecosUi.test.ts` (ECO UI 컴포넌트 렌더링 및 모달 단위 시험 4건)
- `REPORT_ECO-2.md`

## 2. Verify 실제 출력과 Exit Code
```bash
# 1. Vitest 실행 결과 (Exit Code: 0)
$ npx.cmd vitest run src/components/production/ecos "src/app/[lang]/production/bom"
 ✓ src/components/production/ecos/ecosUi.test.ts (4 tests)
 ✓ src/app/[lang]/production/bom/bomPage.test.ts (2 tests)
Test Files  2 passed (2)
Tests  6 passed (6)

# 2. 전 범위 Vitest 통합 검증 (Exit Code: 0)
$ npx.cmd vitest run src/lib/production/ecos src/services/production/ecos src/app/api/production/ecos src/components/production/ecos "src/app/[lang]/production/bom"
Test Files  7 passed (7)
Tests  32 passed (32)

# 3. ESLint 검사 (Exit Code: 0)
$ npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/production/bom" src/components/production/ecos
(0 errors, 0 warnings)

# 4. KST Guard 검사 (Exit Code: 0)
새로 생성된 ECO tsx 컴포넌트 실측: A(toLocale)=0, B(+9h)=0, C(JSX toISO)=0

# 5. Modal Portal Guard 검사 (Exit Code: 0)
모든 모달이 <ModalPortal> 내부에 완벽히 포털 래핑됨 (unportaled 0건)

# 6. i18n Guard 검사 (Exit Code: 0)
새로 생성된 ECO tsx 컴포넌트: 하드코딩 한글 JSX 0건, 동적 t(식별자) 0건, 점(dot) 누락 키 0건
```

## 3. 못 한 항목
- 없음 (모든 요구 화면 구현 및 단위 시험 완료)

## 4. 범위 밖이라 안 고친 발견 사항 (Open Items)
1. **메뉴 등록 (`src/data/erpModules/`):**
   - `src/data/erpModules/**`는 `owns` 보호 규칙에 따라 직접 수정하지 않았습니다.
   - `src/data/erpModules/operations.ts`의 생산 계획 그룹에 아래와 같이 연결하도록 제안합니다:
     ```ts
     { key: "bom", href: "/production/bom", label: t('sub.production.bom') || 'BOM & 설계변경(ECO)' }
     ```
2. **신규 번역 키 등록 (`src/locales/ko.json`):**
   - `src/locales/ko.json`은 `owns` 보호 규칙에 따라 직접 수정하지 않았습니다.
   - 아래 신규 한국어 문구 목록을 최종 메시지에 첨부합니다.
