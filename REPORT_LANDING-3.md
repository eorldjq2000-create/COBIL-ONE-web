# REPORT_LANDING-3

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/components/landing-v2/sections/FlowSection.tsx` (5단계 업무 흐름, animation-timeline: view() + IntersectionObserver 폴백, @property --border-angle 회전 테두리)
- `src/components/landing-v2/sections/SecuritySection.tsx` (DPA 부속서 3 기반 5대 보안·감사 카드, SpotlightCard 연동)
- `src/components/landing-v2/sections/PricingSection.tsx` (useLandingPrice 연동, LandingPricingSection 플랜 항목 유지, 원/월 포맷팅, SpotlightCard)
- `src/components/landing-v2/sections/FinalCtaFooter.tsx` (liquid-glass CTA, 18s 무한 점 패턴 드리프트, clamp 초대형 워드마크, businessInfo.ts 사업자 정보 및 약관 링크)
- `src/components/landing-v2/sections/useLandingPrice.ts` (/api/public/site-config 연동 및 기본값 10000 훅)
- `src/components/landing-v2/sections/LandingSections.test.ts` (흐름 5단계, 보안 5카드, 요금 표시, 푸터 정보 단위 테스트)
- `src/components/landing-v2/LandingV2.tsx` (7개 전체 섹션 처음부터 무조건 렌더 통합)
- `src/components/landing-v2/landing.css` (@property --border-angle, .flow-step-card view timeline, .footer-dot-drift, .liquid-glass)
- `src/data/landing/claims.ts` (견적/수주/출하/세금계산서/전표 실화면 경로 및 팝빌 토글 정직성 근거 추가)
- `src/data/landing/claims.test.ts` (정직성 표 근거 파일 존재 검증 테스트 확장)
- `tests/e2e/landing/flow.spec.ts` (흐름, 요금, 푸터, 가로스크롤 0 E2E 테스트)
- `REPORT_LANDING-3.md`

## 2. verify 검증 실행 결과 (exit 0)
1. `npx vitest run src/components/landing-v2 src/data/landing`
   - Test Files: 6 passed (6)
   - Tests: 22 passed (22)
   - Duration: 0.89s
   - Exit code: 0
2. `npx eslint --ext .ts,.tsx --max-warnings 0 src/components/landing-v2 src/data/landing "src/app/[lang]/page.tsx"`
   - Output: 0 warnings, 0 errors
   - Exit code: 0
3. `node scripts/harness/kst-guard.mjs`
   - Output: `[kst-guard] 실측치: A(toLocale)=82, B(+9h)=2, C(JSX toISO)=1 (기준선: A=84, B=2, C=1)`
   - Status: PASS (A 실측치 82로 기준선 84 대비 추가 개선)
   - Exit code: 0
4. `node scripts/harness/modal-portal-guard.mjs`
   - Output: `[Modal Portal] PASS: 1104 files scanned, 0 unportaled modal elements`
   - Exit code: 0
5. 파일 줄 수 전수 검사 (line-guard 규칙)
   - 신규/수정된 랜딩 v2 파일 전수 wc -l <= 199 달성 (최대: landing.css 166줄, FlowSection.tsx 165줄, PricingSection.tsx 152줄)
   - JSX 내 하드코딩 한글 0건, 원화 기호(₩) 0건(전부 '원' 표기), .toLocaleString() 0건(Intl.NumberFormat 사용)

## 3. 못 한 항목
- 없음 (LANDING-3 계약 요구사항 100% 완수)

## 4. 범위 밖이라 안 고친 발견 사항
- 세금계산서 기능 플래그: `taxInvoiceEnabled`는 인증 전용 라우트(`/api/system/feature-toggles`)에만 존재하고 비인증 공개 API가 없으므로, SPEC §3-4 규칙에 따라 기본 꺼짐 문구("발행 대장 관리(자동 발행 준비 중)")를 확정 적용함.
- 타 작업 산출물로 생성된 untracked 파일 `src/components/production/subcontract/SubcontractOrderCreateModal.tsx` (222줄)가 전역 line-guard에 감지되었으나, 본 계약의 `owns` 밖이므로 헌법에 따라 직접 수정하지 않고 언급함. (본 작업 소유 파일 전수는 166줄 이하로 100% 규격 충족)
- 신규 다국어 번역 키 목록은 오케스트레이터의 원활한 병합을 위해 최종 보고 메시지에 별도 명시함.
