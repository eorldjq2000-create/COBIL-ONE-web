---
intent: DPA1 — 사장님 결정(2026-10-06 코빌원 카드 3 A) 고객사 개인정보 처리위탁 약정서를 가입 흐름에 "체크 1항목 + 약정 전문(시행령 제28조 5항목)" 으로 넣고 동의 이력(버전·시각)을 저장, 설정에서 사본 열람. 근거: 개인정보 보호법 제26조제1항(위탁은 문서로), 시행령 제28조제1항(MCP 조회). 고객 0명이라 기존 회사 재동의는 이번 범위 밖.
risk: medium
owns:
  - docs/legal/DPA_v1_source.md
  - src/lib/legal/policyVersions.ts
  - src/lib/legal/dpaText.ts
  - src/components/PolicyModal.tsx
  - src/app/[lang]/register/components/RegisterTermsSection.tsx
  - src/app/[lang]/register/components/RegisterContent.tsx
  - src/app/api/auth/register-master/route.ts
  - src/app/api/auth/register-master/route.dpa.test.ts
  - src/components/settings/CompanyProfileSection.tsx
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - PROGRESS_DPA1.md
owns_source: 클로드가 읽고 확인 — RegisterTermsSection.tsx(필수 2·선택 1 체크, "전문보기"로 PolicyModal), PolicyModal.tsx:7(PolicyType 'terms'|'privacy'|'marketing', 191줄 — 본문 문자열 내장), policyVersions.ts:1-2(TERMS_VERSION·PRIVACY_VERSION), register-master/route.ts:30-32(agreeTerms·agreePrivacy true 필수)·:150-155(terms_agreed_at·terms_version·privacy_agreed_at·privacy_version 저장, 179줄), 기존 테스트 route.consent.test.ts. 약정 원문 docs/legal/DPA_v1_source.md(클로드가 _next/legal_20261006/DPA_v1.md 에서 복사 — 근거 주석·자리표시 포함)
verify: node scripts/harness/view-inline-guard.mjs && npx tsc --noEmit -p . && npx vitest run src/app/api/auth/register-master "src/app/[lang]/register" src/components/settings && node scripts/harness/line-guard.mjs && npm run check-i18n
attempt: 1
open:
  - none
---

# DPA1 — 처리위탁 약정서 동의

포그라운드로만. `npm install` 금지. 먼저 owns 파일 전부와 `register-master/route.consent.test.ts` 를 끝까지 읽어라.

## 1. 약정 본문 (새 src/lib/legal/dpaText.ts)
- `export const DPA_TEXT: string` — `docs/legal/DPA_v1_source.md` 의 **본문 조항과 부속서만** 옮긴다. 빼는 것: 맨 위 머리말 인용 블록(`>` 로 시작하는 작성 메모), 모든 `<!-- ... -->` 주석, 문서 끝 "근거"·"자리표시"·"변호사" 절. 마크다운 기호(`#`, `**`, `` ` ``)는 평문으로.
- 자리표시는 **아래 표대로만** 바꾼다(그 밖의 문장은 한 글자도 바꾸지 마라):

| 위치 | 원문 자리표시 | 바꿀 내용 |
|---|---|---|
| 88행 ④ | `…최소한으로 제한하고, 취급자에게 개인정보 보호 교육을 합니다. [취급자 최소화·교육 실시 여부 — …]` | `…최소한으로 제한합니다.` (교육 문장과 자리표시 삭제) |
| 제7조 | `[30일 — 초안값]` | `30일` |
| 제8조 | `[24시간 — 초안값]` | `24시간` |
| 243행 부속서 3 관리적·물리적 | `[사실 확인 후 기재 — …]` | `개인정보 보호책임자 지정, 업무에 필요한 최소 범위의 접근 권한 부여(직급·권한표)` |
| 265행 | `https://코빌원 서비스 주소/privacy … [실제 서비스 주소로 교체]` | `https://cobilone.cobil.kr/ko/privacy` (자리표시 삭제) |
| 266행 | `… 적습니다. [고객사가 직접 기재]` | `… 적습니다.` (자리표시 삭제) |
- 완성 후 `DPA_TEXT` 에 `[` 로 시작하는 자리표시가 하나도 없어야 한다(테스트로 확인). `DPA_v1_source.md` 는 수정하지 마라.

## 2. 버전·모달
- `policyVersions.ts`: `export const DPA_VERSION = '2026-10-06';`
- `PolicyModal.tsx`: `PolicyType` 에 `'dpa'` 추가, 본문은 `DPA_TEXT` import(모달 파일 200줄 이하 유지).

## 3. 가입 화면
- `RegisterTermsSection.tsx`: 개인정보 동의 다음에 `(필수) 개인정보 처리위탁 약정 동의` 체크 + `전문보기`(PolicyModal type 'dpa'). 상태는 `RegisterContent.tsx` 에서 `agreeDpa` 로 관리, 필수 3개가 모두 체크돼야 가입 버튼 활성(기존 판정 방식에 맞춰). 요청 본문에 `agreeDpa` 추가. **직원 가입(register-staff)·회사 합류(join-company)는 건드리지 마라**(약정 당사자는 회사를 만드는 대표 계정).

## 4. 서버 (register-master/route.ts)
- `agreeDpa !== true` 면 기존 약관 미동의와 **같은 방식·같은 상태코드**로 거절, 쓰기 0회.
- 저장: 기존 terms/privacy 동의 필드와 같은 문서·같은 방식으로 `dpa_agreed_at: now`, `dpa_version: DPA_VERSION` 추가. 회사 문서를 만드는 곳이 있으면 회사 문서에도 같은 두 필드. 179줄 → 200줄 이하.

## 5. 설정에서 사본 열람
- `CompanyProfileSection.tsx`: 작은 링크 버튼 `처리위탁 약정서 보기` → PolicyModal type 'dpa'. 회사 문서에 `dpa_agreed_at` 이 있으면 옆에 `동의일: YYYY-MM-DD (버전 2026-10-06)` 표시(KST 날짜 — 기존 KST 유틸 사용, kst-guard 게이트 규칙 지켜라).

## 6. i18n
- 새 화면 문구는 `t('...')` 키로, `src/locales/{ko,en,ja,zh}.json` 모두에 추가(en/ja/zh 번역, 한글 남기지 마라). `DPA_TEXT` 본문 자체는 한국어 원문 하나만(번역 대상 아님).

## 7. 테스트 (새 route.dpa.test.ts, 200줄 이하 — 기존 route.consent.test.ts 등이 agreeDpa 없이 요청해 깨지면 **요청 본문에 `agreeDpa: true` 만 추가**, 다른 단언 변경 금지, 바꾼 파일을 PROGRESS 에)
1. agreeDpa 없음/false → 거절(기존 약관 미동의와 같은 코드), Firestore 쓰기 0회
2. agreeDpa true → 사용자(와 회사) 문서에 dpa_agreed_at·dpa_version '2026-10-06'
3. `DPA_TEXT` 에 자리표시 패턴(`/\[[^\]]*(기재|확인|교체|초안)[^\]]*\]/`) 0건, `<!--` 0건, "교육을 합니다" 0건, "cobilone.cobil.kr/ko/privacy" 포함, "제1조" 포함

## 금지
owns 밖 수정(7절 예외 제외), 직원 가입·합류 흐름 수정, 약관·처리방침 본문 변경, 테스트 환경 감지 분기, 기존 단언 삭제, 하네스 전체 실행, push, 금고 접근.

## 끝
verify 포그라운드 통과 후 owns 와 7절 예외 파일만 add 해서 `git -c core.hooksPath=/dev/null commit -m "feat(legal): DPA1 개인정보 처리위탁 약정서 — 대표 가입 시 필수 동의(버전·시각 저장, 미동의 거절), 약정 전문 모달, 설정에서 사본·동의일 열람 (개인정보 보호법 제26조·시행령 제28조)"`
`PROGRESS_DPA1.md`: 자리표시 교체 결과, 바꾼 기존 테스트, verify 끝 10줄.
