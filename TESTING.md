# TESTING.md - MY-DB 테스트 가이드

## 1. 테스트 실행 방법
- **단발성 테스트 (1회 실행)**: `npm run test`
- **감시 모드 (Watch mode)**: `npm run test:watch`

## 2. 새 테스트 추가 방법
- `src/**/*.test.ts` 패턴으로 테스트 대상 파일 옆에 배치하여 작성합니다.
- 예시: `src/lib/hr/mboEngine.ts` ➡️ `src/lib/hr/mboEngine.test.ts`

## 3. 현재 커버리지 범위
- **현재 대상**: 순수 로직 함수 (권한 평가 `permissions.ts`, MBO 등급 계산 `mboEngine.ts`)
- **범위 제외**: Firestore DB 연동 코드 및 React UI 컴포넌트는 이번 기본 구축 단계에서 제외되었습니다.
- **향후 확장 우선순위**:
  1. 결제 / 크레딧 연동 로직
  2. 재고 조정 트랜잭션 수식
  3. 회계 전표 / 급여 연산 모듈
  4. 파일 업로드 검증 유틸

## 4. CI/CD 자동화 게이트
- `main` 브랜치에 `push` 또는 `pull_request` 발생 시 `.github/workflows/ci.yml`이 자동 실행됩니다.
- CI 검증 항목: `typecheck` ➡️ `lint` ➡️ `test` (자동화 품질 게이트)
