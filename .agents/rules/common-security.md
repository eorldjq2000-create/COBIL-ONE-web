---
trigger: always_on
---

# Web App Security Review Rules (코빌 전사 공통)

웹앱을 만들거나 고칠 때 **아래 항목을 전부 점검하고, 결과를 REPORT에 "항목 → 파일:행 → 판정"으로 적는다.**
"보안 문제 없음" 한 줄은 보고가 아니다. 근거 없는 PASS는 허위 보고로 취급한다.
이 목록은 2026-09-04 코빌원(MY-DB·COBIL-admin)·코웨이 실측에서 실제로 뚫려 있던 것들로 만들었다.

## 0. 원칙
- **서버가 유일한 진실이다.** 클라이언트가 보낸 `companyCode`·`amount`·`role`·`uid`는 힌트일 뿐, 토큰(세션)에서 다시 꺼내 쓴다.
- **없으면 실패한다(fail closed).** 시크릿·env가 비어 있으면 기본값으로 굴러가지 말고 시작 시 예외를 던진다. `process.env.X || "기본값"` 패턴은 시크릿에 금지.
- **게이트에 없는 보안은 없는 것이다.** 아래 항목 중 자동화 가능한 것은 하네스 게이트나 테스트로 남긴다. 사람이 기억해서 지키는 규칙은 다음 배치에서 깨진다.

## 1. 인증·인가 (매 API 라우트)
- [ ] 모든 `route.ts`(Next) / 라우터 프로시저(tRPC)가 **인증을 먼저** 검증한다. 공개 라우트는 `PUBLIC_ROUTES` 같은 **명시 목록**에 있어야 하고, 목록 밖 무인증 라우트가 있으면 게이트가 FAIL.
  - 사고 사례: MY-DB 197개 중 무인증 변경(POST) 라우트 15개(`api/notifications/send`가 임의 uid에 푸시, `api/ai/feedback`이 DB 직접 쓰기, `api/ai/scrape`가 임의 URL 페치).
- [ ] 크론·배치 라우트는 전부 `CRON_SECRET`(또는 Vercel cron 헤더) 검사. 하나만 빠져도 외부에서 배치를 무제한 실행할 수 있다(사례: `api/cron/minutely-dispatcher`).
- [ ] 역할(role)은 토큰 claims를 믿지 말고 서버 DB에서 재조회. 관리자 전용은 별도 프로시저(`adminProcedure`/`presidentProcedure`)로 강제한다.
- [ ] **정적 비밀 문자열을 Bearer 토큰으로 인정하지 않는다.** 사례: COBIL-admin `verifyAdmin.ts`가 `ADMIN_SESSION_SECRET` 값 자체를 토큰으로 통과시켰다 → 값 하나 유출로 관리자 API 전체.
- [ ] 테넌트 격리(BOLA): 문서 경로·쿼리의 회사코드는 토큰에서 온 값만. A회사 관리자가 B회사 코드를 보내면 403.
- [ ] 세션 쿠키는 `HttpOnly; Secure; SameSite=Lax|Strict`. 토큰을 localStorage에 두지 않는다.
- [ ] `middleware.ts`가 있으면 **실제로 차단하는지** 확인(사례: 경로 검사 블록이 주석 처리된 빈 껍데기였다).

## 2. Firestore 규칙 / DB 접근
- [ ] `allow read, write: if true` 0건. `isAuthenticated()`만으로 read/write 허용하는 컬렉션은 테넌트 검사 누락이다(사례: `DocumentLocks`·`Presences`).
- [ ] 무결성이 필요한 쓰기(재고·회계·결제·권한)는 클라이언트 SDK 직접 쓰기 금지, 서버 API + admin SDK 트랜잭션.
- [ ] **같은 Firestore 프로젝트를 쓰는 앱이 둘이면 규칙 파일은 한 벌.** 사본이 두 개면 배포 순서로 서로 덮어쓴다(사례: MY-DB와 COBIL-admin의 `firestore.rules` 사실상 동일 사본). 원본 한 곳 + 동일성 검사.
- [ ] 런타임에 규칙을 원격 배포하는 기능(`deploy-rules`)은 관리자 인증 + 별도 배포 토큰 + `allow write: if false` 포함 검사 + 감사로그, 4중이어야 한다.
- [ ] 감사 로그는 WORM(추가만, 수정·삭제 불가) 컬렉션. 규칙에서 update/delete 거부.

## 3. 시크릿·환경변수
- [ ] 저장소 전체 grep: `BEGIN PRIVATE`, `private_key`, `AIza`, `sk_live`, `%2F...%3D%3D`(URL 인코딩된 키), 16자 이상 base64 리터럴. **`.env`가 gitignore여도 `.ts` 안의 fallback 문자열은 우회한다**(사례: `external-apis/holidays/route.ts`의 data.go.kr 키가 2026-08-18 진단 후에도 그대로 남아 있었다).
- [ ] `NEXT_PUBLIC_*`/`VITE_*`에는 공개 설계값(Firebase 웹 설정, PG 스토어 ID, 지도 공개 키)만. 서버 키가 있으면 FAIL.
- [ ] 프로덕션 env에 실제 값이 들어갔는지 **배포 후 확인**(`/api/health`가 "sensitiveEnvelope inactive", "JWT dev fallback" 같은 경고를 노출하면 그것이 곧 미설정 증거).
- [ ] 해시에 쓰는 salt는 사용자별 랜덤. 전역 고정 salt + 단일 SHA-256은 4~6자리 PIN을 1초에 전부 복원한다(사례: `pinVerification.ts`의 `cobil_default_pin_salt`). bcrypt/scrypt/argon2.
- [ ] 민감 필드(계좌·주민번호·카드)는 앱 레벨 봉투 암호화(AES-256-GCM) 기본 **켬**. 기본 꺼짐으로 출시하면 아무도 안 켠다.

## 4. 입력 검증·주입
- [ ] 모든 변경 라우트는 zod(또는 동급) 스키마로 본문을 파싱한다. `req.json()`을 그대로 쓰면 FAIL. 비율 목표: 변경 라우트의 100%(현황: MY-DB 5/197).
- [ ] 외부 URL을 받아 서버가 페치하는 기능(스크랩·OCR·웹훅 테스트)은 허용 도메인 목록 + 사설 IP·`169.254.169.254`·`localhost` 차단(SSRF).
- [ ] 파일 업로드는 `file.type` 헤더가 아니라 매직 바이트로 판별, 확장자 화이트리스트, 크기 상한, 저장 시 이름 재생성.
- [ ] 사용자 입력이 HTML로 렌더되면 이스케이프(사례: `miniMarkdown`은 HTML 이스케이프 후 변환). `dangerouslySetInnerHTML`은 sanitizer 없이 금지.
- [ ] 에러 응답에 스택·내부 경로·DB 에러 원문을 내보내지 않는다. `catch (e) { return json({ error: e.message }) }` 금지.

## 5. 결제·금전
- [ ] 금액은 서버가 PG API로 재조회해 DB 주문 금액과 1원 단위 대조. 클라이언트 `amount` 사용 금지.
- [ ] 웹훅은 서명(HMAC) 검증 + 이미 처리된 결제 ID는 멱등하게 200.
- [ ] 결제 확인(`verify`) 라우트도 인증 대상. `paymentId`만 알면 누구나 호출되는 구조는 계정 귀속 우회다.
- [ ] 코인·크레딧 차감은 트랜잭션 안에서 잔액 재확인. 동시 요청으로 음수가 되면 FAIL.

## 6. 남용 방지
- [ ] 공개 폼(상담 접수·회원 신청)은 허니팟 필드 + 식별자(전화 해시·IP) 기준 레이트리밋 + 본문 크기 상한(기본 1MB, 업로드만 예외).
- [ ] **레이트리밋 저장소가 인메모리면 서버리스에서는 장식이다.** Redis 등 외부 저장소 없으면 REPORT에 "레이트리밋 실효 없음"으로 적는다.
- [ ] 푸시·SMS·이메일 발송 라우트는 인증 + 수신자가 요청자 소유인지 확인 + 일일 한도.

## 7. 전송·헤더
- [ ] `Strict-Transport-Security`(preload), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`(또는 CSP `frame-ancestors`), `Referrer-Policy`, `Permissions-Policy`. 관리자 앱도 동일(사례: COBIL-admin에 CSP·HSTS 없음).
- [ ] CSP는 Report-Only로 시작 → 위반 리포트 1주 확인 → enforce. `'unsafe-inline' 'unsafe-eval'`이 script-src에 있으면 enforce로 쳐주지 않는다.
- [ ] API 응답에 `X-Robots-Tag: noindex`.

## 8. 의존성·빌드
- [ ] `npm audit` high·critical 0. 래칫은 "더 나빠지지 않는다"일 뿐이니 현재 high 건수를 REPORT에 숫자로.
- [ ] 프로덕션 번들에 시크릿·내부 URL 없음(`dist`/`.next` grep).
- [ ] 클린 체크아웃 빌드로 검증(작업 트리 검증은 커밋 누락을 못 잡는다).

## 9. 로그·개인정보
- [ ] 로그·에러 리포트에 전화·이메일·주민번호는 마스킹. 마스킹 함수는 한 곳에서 공유(정규식 1곳 복붙 금지).
- [ ] 개인정보처리방침·이용약관 페이지가 실제 내용으로 존재하고 수집 폼에서 링크된다. 만 14세 미만 안내.
- [ ] 사용자 대상 시각은 KST.

## 10. 검수 절차 (배치마다)
1. 위 1~9를 표로 채운다. 판정은 PASS / FAIL / N/A(이유). 값 없는 PASS 금지.
2. 무인증 라우트 목록은 스크립트로 뽑아 붙인다(수작업 목록은 빠진다).
3. 고친 것은 **깨뜨려서** 확인한다: 인증 없이 호출해 401, 다른 회사 코드로 호출해 403, 서명 틀린 웹훅으로 400 — 이 세 호출의 실제 응답을 REPORT에.
4. 하네스 exit 0 + `security-review` 스킬(인증·API·시크릿·결제 건드린 경우). 전면 진단은 `security-skill`(KISA 69항목).

## 11. 접수·문의 폼의 에이전트 경로 (2026-09-06 사장님 채택, 전 프로젝트 공통)
모든 문의·접수·신청 폼은 **사람용 폼 + 에이전트용 API 쌍**으로 만든다(공개 OpenAPI + `/llms.txt`). 에이전트 경로 필수 조건:
1. **동의는 에이전트 진술로 성립하지 않는다.** 고객 연락처로 확인(링크/문자) 후 확정. 확인 전 상태는 "대리 접수 대기"로 분리 저장.
2. **동의 증거 보관**: 에이전트 식별자·IP·시각·제출 항목·고객 확인 시각을 WORM 감사로그에 남긴다(동의 입증 책임 대응).
3. **최소 수집**: 스키마에 고정된 항목만 받고 초과 필드는 폐기. 연락처 없는 요청은 거부.
4. **처리방침 명시**: "AI 에이전트 등 대리인을 통한 접수" 항목(수집 경로·확인 절차·보유 기간)을 처리방침에 둔다.
5. OpenAPI·llms.txt에 "고객 동의 없는 제출 금지·확인 절차가 따른다"를 명문화.
6. 사람용 폼과 같은 레이트리밋·멱등성 키·스팸 2차 방어를 적용하고 `source: agent`로 태깅해 관리자 화면에서 구분.
검수: 에이전트 경로로 연락처 없이 제출 → 4xx, 확인 전 접수가 "확정"으로 보이지 않음, 감사로그에 6항목 존재를 깨뜨려서 확인.

## 12. 개인정보·비밀값의 의도치 않은 송신 금지 (2026-11-08 사장님 지시 — 보안의 기본)
외부로 나가는 길(화면 번들·외부 API·로그·오류 보고·응답)마다 개인정보와 비밀값이 새지 않게 **구조로** 막는다.
1. **비밀값은 서버 환경변수로만.** 화면 코드(`'use client'`·components·hooks·contexts)는 `NEXT_PUBLIC_` 허용 목록만 읽는다. 이름에 SECRET·PRIVATE·SERVICE_ROLE·PASSWORD·TOKEN 이 들어간 `NEXT_PUBLIC_` 은 금지. 개인키·서비스 키를 코드·커밋·로그·REPORT 에 쓰지 않는다.
2. **외부 송신은 공용 함수 하나로.** AI·택배·메일·결제·세금계산서·오류 보고 호출은 서버의 공용 송신 함수만 쓴다(개별 fetch 금지): 허용 호스트 목록, 보내기 전 개인정보(주민번호·계좌·카드·전화·이메일·주소) 마스킹 또는 필요한 항목만, 무엇을 어디로 보냈는지 감사 기록.
3. **오류 보고·로그.** 오류 보고(Sentry 등)는 `sendDefaultPii=false`, 보내기 전 요청 본문·쿠키·Authorization·개인정보 제거. 서버 로그·감사 로그에는 암호문·해시·토큰·개인정보 **값** 금지(키 이름만).
4. **응답은 허용 열만.** `select *` 결과를 그대로 화면에 내보내지 않는다(행 RLS 는 열 보호를 대신하지 못한다). 민감 열은 서버에서 빼거나 마스킹.
5. **AI 에 보내는 원문.** 서류 인식·요약 등으로 외부 AI 에 보낼 때는 처리 업체 고지가 화면에 있어야 하고, 주민번호·계좌는 보내기 전에 가린다.
검수: 깨뜨려서 확인 — 화면 파일에 서버 비밀 env 를 넣으면 하네스 실패, 허용 목록 밖 호스트로 송신하면 예외, 주민번호가 든 요청을 보내면 송신 본문·로그·오류 보고에 원문이 없음.
