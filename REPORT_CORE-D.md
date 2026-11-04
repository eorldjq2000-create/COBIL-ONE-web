# REPORT: CORE-D — 두 앱 공통 코드 통합 방식 결정 문서

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `docs/design/cobil-core/DECISION.md` (owns 일치, 76줄)
- `REPORT_CORE-D.md` (owns 일치)

## 2. 검증 (verify) 실제 출력과 Exit Code
- 검증 명령: `test -f docs/design/cobil-core/DECISION.md`
- 실제 실행 결과:
```
Test-Path C:\tmp\mydb-cloud\docs\design\cobil-core\DECISION.md
True
Exit code: 0
```

## 3. 핵심 결정 사항 요약
1. **28개 중복 파일 3분류**:
   - (1) 반드시 같아야 함 (10개): `firebase-admin`, `kst`, `rateLimit`, `auditLogger`, `api-auth`, `usagePricingLimits`, `exportCsv`, `withCronRun`, `statutory/types`, `portone/webhook`
   - (2) 앱별로 달라도 됨 (17개): UI 레이아웃, 화면 컴포넌트, 챗봇, 로컬 AI 훅, 전역 스타일, 헬스체크/로그아웃 라우트 등
   - (3) 이름만 같은 다른 것 (1개): `billingPolicy.ts` (고객=갱신·재시도 vs 관리자=SLA 등급) -> `billingRenewalPolicy.ts` / `billingSlaPolicy.ts` 분리
2. **통합 방식 추천**:
   - **Option B(단일 원본 + `sync-core.mjs` 스크립트 + Parity 게이트 전면 확대) 우선 적용** -> Vercel 독립 2개 프로젝트의 무중단 배포를 안전하게 유지한 뒤, 모노레포 배포 파이프라인 검증 후 Option A(`packages/core` 패키지)로 승격.
3. **포트원 웹훅 단일화 (사장님 Q-4)**:
   - 포트원 콘솔에 등록된 URL(`https://app.cobil.kr/api/portone/webhook`, 고객앱)을 단일 원본으로 사용.
   - 관리자 앱 엔드포인트는 `410 Gone (WEBHOOK_MOVED)`을 반환하여 혼선 방지.

## 4. 못 한 항목
- 없음 (계약된 모든 산출물 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- `apps/admin/src/lib/usage/usagePricingLimits.ts`가 200줄(MY-DB 사본은 146줄)로 관리자 쪽에서 200줄 초과 상태이나, CORE-D는 문서 작업 계약이므로 코드를 임의로 수정하지 않음 (ADM-L200 계약 소관).
