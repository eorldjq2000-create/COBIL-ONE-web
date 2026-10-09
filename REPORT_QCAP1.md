# REPORT QCAP1 — 공정능력지수 Cp/Cpk(군내)

## 1. 항목별 결과
- **spc.ts**: D2_BY_N 계수(n=2~10) 추가, calculateCapability 구현 완료(Cp, Cpk, sigma, reason: OK/NO_LIMITS/NO_SPEC/ONE_SIDED/UNSUPPORTED_N/ZERO_SIGMA). 194줄 (200줄 이하 준수).
- **spcCapability.test.ts**: 손계산 검증(USL 10.5, LSL 9.5, x̄̄ 10.1, R̄ 0.2, n 5 → σ̂ 0.0860, Cp 1.9383, Cpk 1.5507), 상한만, 하한만, 규격 없음, n=1/11, R̄=0, limits null 케이스 7건 단위 테스트 통과 (exit 0). 75줄.
- **QmsSpcCapabilityCard.tsx**: Cp/Cpk 수치(toFixed(2)), Cpk 판정 배지(>=1.67 매우 우수, >=1.33 양호, >=1.00 보통, <1.00 개선 필요), 예외 사유 안내, qms.cap.note 하단 표시 구현. 87줄.
- **QmsSpcTab.tsx**: 기존 자리표시 문구 제거 및 관리도 하단에 QmsSpcCapabilityCard 연동 완료. 154줄.
- **로케일 4종(ko/en/ja/zh)**: qms.cap.title, note, excellent, good, fair, poor, noSpec, noLimits, unsupportedN, zeroSigma 10개 키 추가 완료. check-i18n 통과 (0 dot-notation missing).

## 2. 수정한 파일 목록 (owns 대조)
- src/lib/qms/spc.ts (수정, owns 일치)
- src/lib/qms/spcCapability.test.ts (생성, owns 일치)
- src/components/qms/tabs/QmsSpcTab.tsx (수정, owns 일치)
- src/components/qms/tabs/QmsSpcCapabilityCard.tsx (생성, owns 일치)
- src/locales/ko.json (수정, owns 일치)
- src/locales/en.json (수정, owns 일치)
- src/locales/ja.json (수정, owns 일치)
- src/locales/zh.json (수정, owns 일치)
- REPORT_QCAP1.md (생성, owns 일치)

## 3. verify 실행 결과 (끝 10줄)
```
[i18n-checker] Currently registered translation keys count: 7620
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (66) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Exit code: 0
