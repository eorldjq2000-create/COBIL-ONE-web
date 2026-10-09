# REPORT: HF-2 신고 파일 사전 검증·행 만들기 (+ HF-D iconv-lite 등록)

## 1. 수행 결과 요약
- **목표**: 4대보험·원천세 신고 파일의 사전 오류 검증 순수 함수와 서식별 행 만들기 구현 및 `iconv-lite` 의존성 정식 등록.
- **결과**: 전 항목 구현 완료, 모든 테스트 및 검증 게이트 통과 (exit code 0).

## 2. 수정한 파일 목록 (`owns` 대조)
- `package.json` (iconv-lite 0.7.3 dependencies 정식 등록)
- `package-lock.json` (dependencies 등록 동기화)
- `src/lib/hr/filing/validateRrn.ts` (주민등록번호 순수 형식/체크섬 검증)
- `src/lib/hr/filing/validateRrn.test.ts` (§10-1 단위 테스트)
- `src/lib/hr/filing/validateRules.ts` (칸 단위 순수 검사 함수들)
- `src/lib/hr/filing/validateRules.test.ts` (§10-2, D21 단위 테스트)
- `src/lib/hr/filing/validateFiling.ts` (신고 데이터 전체 규칙 검증 함수)
- `src/lib/hr/filing/validateFiling.test.ts` (§10-2, §10-3 단위 테스트)
- `src/lib/hr/filing/buildRows.ts` (취득·상실 서식 행 빌더)
- `src/lib/hr/filing/buildRows.test.ts` (§10-5 단위 테스트)
- `src/lib/hr/filing/wageTotalRows.ts` (보수총액 서식 행 빌더)
- `src/lib/hr/filing/wageTotalRows.test.ts` (§10-7 단위 테스트)
- `src/lib/hr/filing/dailyWorkRows.ts` (일용근로내용확인 서식 행 빌더)
- `src/lib/hr/filing/dailyWorkRows.test.ts` (D21 단위 테스트)
- `REPORT_HF-2.md` (본 보고서)
*`owns` 밖 수정 파일: 0건 (엄격 준수)*

## 3. package-lock.json 변경 줄 수
- 변경 통계: 1 insertion(+), 2 deletions(-) (총 3줄 변동)
  - `packages[""].dependencies`: `"iconv-lite": "0.7.3"` 추가
  - `node_modules/iconv-lite`: `"dev": true` 제거
  - `node_modules/safer-buffer`: `"dev": true` 제거

## 4. verify 실행 결과 및 exit code
- **명령**: `npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/hr/filing && npx vitest run src/lib/hr/filing src/lib/hr/insurance src/lib/hr/yearEnd && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && node -e "const p=require('./package.json');const l=require('./package-lock.json');if(p.dependencies['iconv-lite']!=='0.7.3'||l.packages[''].dependencies['iconv-lite']!=='0.7.3'||l.packages['node_modules/iconv-lite'].version!=='0.7.3'){console.error('iconv-lite 등록 불일치');process.exit(1)}console.log('OK')"`
- **Exit Code**: `0`

### Verify 출력 끝 10줄
```text
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Audit Guard] Running npm audit --json...
[Audit Guard] Running npm audit --omit=dev --json...
[Audit Guard] 현재 취약점: critical=0, high=0, moderate=9, low=0 (기준선: critical=0, high=0)
[Audit Guard] PASS: 보안 취약점 래칫 검사를 통과했습니다.
OK
```

## 5. 미처리 항목 및 범위 밖 발견 사항
- 처리하지 못한 항목: 없음 (전체 완료)
- 범위 밖이라 안 고친 발견 사항: 없음
