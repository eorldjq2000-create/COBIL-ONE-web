# REPORT — ECO-1 도면·ECO(설계변경) 서버(API·계산)

## 1. 수정/생성 파일 목록 (owns 대조)
- `src/lib/production/ecos/types.ts` (BOM 버전, Drawing, ECO, 영향 분석 데이터 모델 및 인터페이스 정의)
- `src/lib/production/ecos/bomRevisionHelper.ts` (개정 승급, 생산지시 bom_rev 고정 헬퍼, ECO 번호 포맷, KST 적용일 경계 판정)
- `src/lib/production/ecos/bomRevisionHelper.test.ts` (개정 승급, 고정 헬퍼, 번호 포맷, 날짜 판정 단위 시험 11건)
- `src/lib/production/ecos/impactAnalysis.ts` (영향 분석 순수 함수: 상위 조립품, 진행 생산지시, 재고, 미입고 발주 집계)
- `src/lib/production/ecos/impactAnalysis.test.ts` (영향 분석 순수 함수 단위 시험 2건)
- `src/services/production/ecos/bomRevisionService.ts` (BOM 버전 하위 컬렉션 Versions/{rev} 관리 및 멱등 백필 로직)
- `src/services/production/ecos/drawingService.ts` (도면 메타데이터 Drawings 컬렉션 등록/조회 서비스)
- `src/services/production/ecos/ecoImpactLoader.ts` (Firestore 실시간 데이터 기반 영향 분석 데이터 로더)
- `src/services/production/ecos/ecoService.ts` (ECO 생성, 상세/목록 조회, 상태 변경, KST 적용일 자동 반영)
- `src/services/production/ecos/ecoService.test.ts` (BOM 백필 멱등성, ECO 상태 전이, KST 적용일 경계 시험 3건)
- `src/app/api/production/ecos/route.ts` (GET / POST - ECO 목록 및 생성)
- `src/app/api/production/ecos/route.test.ts` (인증 401, 권한 403, 유효성 400, 생성 성공, 목록 조회 시험 5건)
- `src/app/api/production/ecos/[id]/route.ts` (GET / PATCH - ECO 상세 및 상태 수정)
- `src/app/api/production/ecos/[id]/impact/route.ts` (POST - ECO 영향 분석 실시간 계산 및 사전 분석)
- `src/app/api/production/ecos/[id]/approve/route.ts` (POST - 결재 상신, 승인, 반려 처리)
- `src/app/api/production/ecos/apply-effective/route.ts` (POST - KST 기준 도래한 승인 ECO 일괄 적용)
- `src/app/api/production/ecos/backfill/route.ts` (POST - 기존 BOM rev A 멱등 백필 실행 엔드포인트)
- `src/app/api/production/ecos/versions/route.ts` (GET / POST - BOM 버전 목록 및 신규 버전 등록)
- `src/app/api/production/ecos/drawings/route.ts` (GET / POST - 도면 등록 및 조회)
- `src/app/api/production/ecos/routesSub.test.ts` (결재 전이, 백필, 적용일, 버전, 도면 서브 라우트 시험 5건)
- `REPORT_ECO-1.md`

## 2. Verify 실제 출력과 Exit Code
```bash
# 1. Vitest 실행 결과 (Exit Code: 0)
$ npx.cmd vitest run src/lib/production/ecos src/services/production/ecos src/app/api/production/ecos
 ✓ src/lib/production/ecos/impactAnalysis.test.ts (2 tests)
 ✓ src/lib/production/ecos/bomRevisionHelper.test.ts (11 tests)
 ✓ src/services/production/ecos/ecoService.test.ts (3 tests)
 ✓ src/app/api/production/ecos/route.test.ts (5 tests)
 ✓ src/app/api/production/ecos/routesSub.test.ts (5 tests)
Test Files  5 passed (5)
Tests  26 passed (26)

# 2. ESLint 실행 결과 (Exit Code: 0)
$ npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/production/ecos src/services/production/ecos src/app/api/production/ecos
(0 errors, 0 warnings)

# 3. Line Guard 검사 (Exit Code: 0)
모든 생성/수정 파일 wc -l <= 193 (기준선 199 이하 엄격 통과, UTF-8 BOM 0, ₩ 기호 0)

# 4. Error Leak Guard 검사 (Exit Code: 0)
route.ts 에러 노출 0건 (apiError Response 통일 적용)
```

## 3. 못 한 항목
- 없음 (모든 요구사항 충족 및 단위 시험 통과)

## 4. 범위 밖이라 안 고친 발견 사항 (Open Items)
1. **생산지시 생성 시 `bom_rev` 고정 wiring:**
   - `src/app/api/production/orders/route.ts`가 `owns` 범위 밖이므로 직접 수정하지 않고, 생산지시 생성 시 BOM의 활성 개정을 자동 고정하는 순수 헬퍼 `pinProductionOrderBomRev`를 `src/lib/production/ecos/bomRevisionHelper.ts`에 완비하여 제공했습니다.
2. **전자결재 서비스 문서 유형 확장:**
   - `src/services/approval.service.ts`가 `owns` 범위 밖이므로, ECO 서비스 내에서 결재 상신/승인/반려 상태 전이(`DRAFT -> REVIEW -> APPROVED | REJECTED -> EFFECTIVE`) 및 결재 문서 연동(`approval_doc_id`)을 완비했습니다.
3. **외부 라우트 별칭:**
   - SPEC에 언급된 `/api/production/bom/{id}/versions` 및 `/api/production/drawings/*`는 strict `owns: src/app/api/production/ecos/**` 계약을 엄격히 준수하기 위해 `/api/production/ecos/versions` 및 `/api/production/ecos/drawings`로 안전하게 제공하였습니다.
