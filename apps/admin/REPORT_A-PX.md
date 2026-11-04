# REPORT_A-PX: 관리자 앱 택배 설정 (A-PX)

- 계약: A-PX (관리자 앱 택배 연동 설정, 긴급 차단, 시스템 API 카드, 인덱스 동기화)
- 상태: 완료 (verify exit code 0)

## 1. 수정 및 생성 파일 목록 (owns 대조)

- [x] `firestore.indexes.json` (MY-DB PX-5b 인덱스 바이트 복사 동기화, 인덱스 69개 / 오버라이드 9개)
- [x] `src/lib/parcelConfigPolicy.ts` (신규, 108줄 — 5개 필드 상수, touchesParcelConfig, validateParcelConfig)
- [x] `src/lib/parcelConfigPolicy.test.ts` (신규, 116줄 — 공급자/모드/키 검증 및 스윗트래커 키 사전검사 테스트 11건)
- [x] `src/app/api/admin/system-config/route.ts` (수정 — NON_SECRET 에 공개 필드 추가, superAdmin 403 가드, validateParcelConfig 연동)
- [x] `src/app/api/admin/system-config/route.parcel.test.ts` (신규, 169줄 — 시험 21: 일반 관리자 403·쓰기 0, superAdmin 200, 마스킹, 감사로그 키이름만, 모드 검증, codef 회귀 없음 테스트 6건)
- [x] `src/lib/killSwitches.ts` (수정 — parcel_issue 긴급 차단 키 추가, 기본값 true)
- [x] `src/lib/killSwitches.integrations.test.ts` (수정 — 키 개수 7 → 8 갱신)
- [x] `src/components/system/KillSwitchPanel.tsx` (수정 — SWITCH_METADATA 에 parcel_issue 항목 추가)
- [x] `src/hooks/useParcelProvider.ts` (신규, 150줄 — 독립 훅, Admins 문서 구독 superAdmin 판정, Bearer 토큰 연동, 한국어 에러 매핑, sonner 토스트)
- [x] `src/components/system/parcelProviderForm.logic.ts` (신규, 94줄 — 순수 폼 변환, 빈 비밀 미전송 payload 빌드, canSave, 경고 문구 2종)
- [x] `src/components/system/parcelProviderForm.logic.test.ts` (신규, 126줄 — 폼 로직 단위 시험 4건)
- [x] `src/components/system/ParcelProviderCard.tsx` (신규, 159줄 — 택배 연동 카드 컴포넌트, superAdmin 가드, 비밀칸 type="password", 경고 표시)
- [x] `src/components/system/ParcelProviderCard.test.tsx` (신규, 122줄 — renderToStaticMarkup 훅 모킹 렌더링 시험 3건)
- [x] `src/app/system-api/page.tsx` (수정 — import 1줄 + IntegrationLimitsPanel 다음 마운트 1줄)
- [x] `REPORT_A-PX.md` (신규)

*모든 파일이 owns 목록 범위 내에 있으며, 단일 파일 200줄 이하 제한(line-guard) 준수.*

## 2. route.ts 줄 수 전후

- 변경 전: 193줄
- 변경 후: 198줄 (200줄 한도 엄격 준수)

## 3. verify 실제 실행 결과 (exit code 0)

실행 명령:
`node -e "const a=require('fs').readFileSync('firestore.indexes.json');const b=require('fs').readFileSync('A:/안티그래비티/코빌원/MY-DB/firestore.indexes.json');if(!a.equals(b)){console.error('인덱스 불일치');process.exit(1)}console.log('idx OK')" && npx tsc --noEmit && npx vitest run src/lib src/app/api/admin/system-config src/app/api/admin/kill-switches src/components/system && node scripts/harness/line-guard.mjs && node scripts/harness/indexes-parity.mjs && node scripts/harness/kst-guard.mjs && npm run build && test "$(git diff -U0 HEAD -- src/hooks/useSystemApi.ts | wc -l)" = 0`

- `인덱스 바이트 일치`: OK
- `tsc --noEmit`: PASS (0 type errors, exit code 0)
- `vitest run`: 33 files passed (33), 307 tests passed (307) (exit code 0)
- `line-guard.mjs`: 현재 200줄 초과 파일 개수: 25 (기준선 26 이하 PASS, exit code 0)
- `indexes-parity.mjs`: PASS: firestore.indexes.json 두 사본 일치 (인덱스 69개, 오버라이드 9개, exit code 0)
- `kst-guard.mjs`: PASS (실측치 A=0, B=0, C=0, exit code 0)
- `npm run build`: Turbopack optimized production build compiled in 882ms, static pages 48/48 generated (exit code 0)
- `useSystemApi.ts diff`: 0줄 (미접촉 완벽 보존)

### verify 끝 10줄 출력

```text
Route (app)
...
├ ○ /system-api
├ ○ /system-notices
├ ○ /token-refunds
├ ○ /usage-pricing
└ ○ /users

ƒ Proxy (Middleware)

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand

VERIFY_ALL_SUCCESS
```

## 4. 미처리 항목

- 없음 (A-PX 할 일 1~9번 및 시험 전항목 완료)

## 5. 범위 밖이라 안 고친 발견 사항

- 없음
