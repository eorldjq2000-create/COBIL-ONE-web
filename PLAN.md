---
intent: "PGR38-UU1F — 포털 로그인·세션 v2 전환(PGR37-UU1) 검수에서 나온 3건 보정: ① 포털 계정이 아닌 사용자(내부 직원 등)가 로그인하면 예전에는 로그아웃시키고 'NOT_PORTAL_ACCOUNT' 를 보여 줬는데 지금은 세션을 남긴 채 아무 안내 없이 로그인 화면에 머문다, ② 판매사 이름이 없을 때 '코빌원' 을 박아 넣는다(화이트라벨 금지 — 브랜드 하드코딩), ③ 이메일 인증 전 로그인에 '비밀번호가 틀렸다' 고 안내한다."
risk: medium
bundle: "PGR37-UU1 검수 보정 3건(같은 화면 묶음) — 클로드가 diff 로 확정."
owns:
  - "src/components/portal/PortalContext.tsx"
  - "src/components/portal/PortalHeader.tsx"
  - "src/app/[lang]/portal/login/page.tsx"
  - "src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx"
  - "REPORT_PGR38-UU1F.md"
owns_source: "클로드 검수(11-10 21:00) — 레인 pgr37-uu1 커밋 6b9ae4ae. src/components/portal/PortalContext.tsx:42-44(/api/v2/portal/me 가 ok 아니면 상태 코드 구분 없이 throw), :56-58(실패 시 setMe(null)·setError('FAILED_TO_LOAD_PROFILE') 만, 로그아웃 없음 — 옛 코드는 포털 클레임이 없으면 signOut 후 NOT_PORTAL_ACCOUNT), :50(seller 기본값 '코빌원'), :51(settings 기본값 show_ledger true — 아래 남은 일), :110-125(me 가 없으면 로그인 화면으로 보내는 경로 보호). src/components/portal/PortalHeader.tsx:33(t('코빌원') 대체 문자열). src/app/[lang]/portal/login/page.tsx(signInWithPassword 실패를 모두 '이메일 또는 비밀번호가 올바르지 않습니다' 로 표시). src/lib/v2/auth.ts:91-95 signInWithPassword 는 Supabase 오류 객체를 그대로 던진다."
verify: "npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx && npx vitest run src/lib/portal src/components/portal && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**단언 삭제·완화·skip 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **실패하는 시험 먼저** — src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx 에 시험 3개 추가(기존 3개는 그대로):
   (a) '포털 계정이 아니면 로그아웃하고 안내한다' — 세션이 있고 /api/v2/portal/me 가 403 → signOut 1회 호출, PortalContext 의 error 가 'NOT_PORTAL_ACCOUNT', me null. 같은 시험에서 401 도 같은 결과.
   (b) '프로필 서버 오류(500)는 로그아웃하지 않는다' — me 가 500 → signOut 0회, error 'FAILED_TO_LOAD_PROFILE'.
   (c) '판매사 이름이 없으면 코빌원을 쓰지 않는다' — me 응답에 seller·company_name 이 없을 때 헤더에 '코빌원' 문자열이 없다(`queryByText('코빌원')` null).
   (d) 로그인 화면: signInWithPassword 가 `{ code: 'email_not_confirmed' }` 오류를 던지면 '이메일 인증이 완료되지 않았습니다. 이메일을 확인해 주세요.' 가 보이고, 다른 오류면 지금 문구 그대로.
   지금 코드로 (a)(c)(d) 가 실패하는 원문을 REPORT 에.
2. **PortalContext.tsx** — :42-44 에서 응답 상태가 401·403 이면 `signOut()`(src/lib/v2/auth) 을 부르고 setUser(null)·setMe(null)·setError('NOT_PORTAL_ACCOUNT') 로 끝낸다(throw 하지 않음). 그 밖의 실패는 지금처럼 'FAILED_TO_LOAD_PROFILE'. :50 의 seller 기본값을 `{ name: data.company_name || '' }` 로.
3. **PortalHeader.tsx:33** — `t('코빌원')` 대체를 지우고, 이름이 빈 문자열이면 판매사 이름 자리를 렌더하지 않는다.
4. **login/page.tsx** — catch 에서 오류 객체의 `code === 'email_not_confirmed'` 또는 `message` 에 'Email not confirmed' 가 들어 있으면 위 인증 안내 문구, 아니면 지금 문구. PortalContext 의 error 가 'NOT_PORTAL_ACCOUNT' 면 로그인 화면에 '포털 계정이 아닙니다. 거래처 포털 초대 메일의 계정으로 로그인해 주세요.' 를 보인다(t() 로 감싼다).
5. 검증(포그라운드): verify 전체 요약 줄, 바꾼 시험 파일 expect 수 전후를 REPORT 에. REPORT "남은 일"에 그대로 옮겨 적을 것: "포털 원장 공개 설정(show_ledger)이 PG·v2 에 없음 — 옛 /api/portal/ledger/route.ts:63 만 막았고 v2 원장 경로는 막지 않으며 화면 기본값은 PortalContext.tsx:51 의 true. 회사 설정 저장 위치 설계 필요."

## 금지
- PortalContext.tsx:51 의 show_ledger 기본값 변경(서버에 설정이 없어 지금 바꾸면 원장 화면이 모두 사라진다 — 남은 일로만 적는다).
- 판매사 이름 자리에 다른 고정 브랜드·회사명을 넣는 것.
- owns 밖 파일 수정.
