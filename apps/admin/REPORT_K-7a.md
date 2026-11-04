# REPORT: K-7a 사내 문서 AI 설정 (서버쪽)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/featureFlagKeys.ts` (신규 생성, 15줄)
- `src/lib/featureFlagKeys.test.ts` (신규 생성, 55줄)
- `src/lib/docAiConfigPolicy.ts` (신규 생성, 101줄)
- `src/lib/docAiConfigPolicy.test.ts` (신규 생성, 175줄)
- `src/app/api/admin/system-config/route.ts` (수정, 197줄)
- `src/app/api/admin/system-config/route.docai.test.ts` (신규 생성, 176줄)
- `src/app/api/admin/doc-ai-key/route.ts` (신규 생성, 142줄)
- `src/app/api/admin/doc-ai-key/route.test.ts` (신규 생성, 196줄)
- `src/app/api/admin/feature-flags/global/route.ts` (수정, 96줄)
- `src/app/api/admin/feature-flags/global/route.docai.test.ts` (신규 생성, 126줄)
- `src/app/api/admin/feature-flags/route.ts` (수정, 128줄)
- `src/app/api/admin/feature-flags/route.docai.test.ts` (신규 생성, 157줄)
- `REPORT_K-7a.md` (신규 생성)
- owns 외 파일 수정: 0건 (owns 완전 준수)

## 2. system-config/route.ts 줄 수 변화 (`split('\n').length`)
- 수정 전: 194줄
- 수정 후: 197줄 (200줄 이하 게이트 준수, +3줄)

## 3. 항목별 실행 결과
1. **featureFlagKeys.ts & test**: `GLOBAL_FLAG_KEYS`, `COMPANY_FLAG_KEYS` 및 타입 가드 함수 `isGlobalFlagKey`, `isCompanyFlagKey` 구현 및 테스트 통과.
2. **docAiConfigPolicy.ts & test**: `touchesDocAiConfig`, `docAiRouteGuard`, `validateDocAiKey`, `keyFingerprint`, `planKeyRotation` 7행 표 검증 통과.
3. **system-config/route.ts & route.docai.test.ts**: `doc_ai_*` 필드 인입 시 일반 관리자 403 / 최고관리자 400 (`USE_DOC_AI_KEY_ROUTE`) 차단 및 GET 마스킹/회귀 테스트 통과.
4. **doc-ai-key/route.ts & route.test.ts**: 최고관리자 전용 Gemini 키 교체(set: tx.get 기반 2칸 로테이션) 및 이전 키 폐기(discard_prev: KnowledgeStore key_fp 참조 0건 검증) API 구현 및 13개 테스트 통과.
5. **feature-flags/global/route.ts & route.docai.test.ts**: 전역 플래그 다중 키(`isAutoPayReady`, `isDocAiReady`) 일반화, 단일 키 엄격 검증 및 회귀 테스트 통과.
6. **feature-flags/route.ts & route.docai.test.ts**: 회사 플래그(`isDemoMode`, `docAiPilot`) 일반화, PUT 감사 액션 분기 및 GET flag 파라미터 지원 구현 및 테스트 통과.

## 4. 검증(verify) 실행 결과
- **verify 명령**:
```bash
npx tsc --noEmit && npx vitest run src/lib src/app/api/admin/system-config src/app/api/admin/doc-ai-key src/app/api/admin/feature-flags && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0 && node -e "const s=require('fs').readFileSync('src/app/api/admin/system-config/route.ts','utf8');if(s.split('\n').length>200){console.error('system-config route 200줄 초과');process.exit(1)}"
```
- **Exit Code**: 0

### verify 마지막 10줄 출력
```
Test Files  43 passed (43)
      Tests  409 passed (409)
   Start at  10:48:01
   Duration  6.03s (transform 3.90s, setup 0ms, import 23.25s, tests 3.92s, environment 7ms)

[line-guard] 현재 200줄 초과 파일 개수: 25 (기준선: 26)
[line-guard] 안내: 200줄 초과 파일 개수(25)가 기준선(26)보다 적습니다. 기준선을 25로 낮출 수 있습니다.
[kst-guard] 실측치: A(toLocale)=0, B(+9h)=0, C(JSX toISO)=0
[kst-guard] 기준선: A=0, B=0, C=0
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```

## 5. 보안 및 계약 준수 점검
- 키 값 및 지문 응답/감사 로그/리포트 노출 여부: 0건 (노출 없음)
- BOM: 전 파일 없음 (UTF-8 no BOM)
- 포그라운드 실행: 준수
- 하위 에이전트: 미사용
- push / 금고 접근: 미실행 (규칙 준수)
