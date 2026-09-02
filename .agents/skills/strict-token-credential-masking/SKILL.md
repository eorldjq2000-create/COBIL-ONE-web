---
name: strict-token-credential-masking
description: API 키, 패스워드, 그리고 Access Token 등 민감한 자격 증명(Credential) 정보가 코드 베이스, 빌드 결과물, 커밋 메시지 및 개발 로그에 원시 형태로 유출되지 않도록 철저히 차단하는 보안 표준 가이드라인입니다.
---

# 엄격한 토큰 및 자격증명 마스킹 규칙 (Strict Token & Credential Masking Guideline)

이 스킬은 외부 클라우드 API 및 자원 연동 과정에서 발생할 수 있는 보안 정보의 불필요한 노출을 막고, 안전하게 환경 변수(.env) 및 런타임 보안 마스킹을 적용하기 위한 표준 규격입니다.

---

## 1. 하드코딩 완전 금지 (No Hardcoding)
* **환경 변수화:** 모든 종류의 비밀 키, 토큰, 비밀번호는 절대 `.ts`, `.tsx`, `.js`, `.json` 파일에 직접 기재하지 않습니다.
* **Next.js 보안 접두사 분리:**
  * 브라우저(프론트엔드)에 노출되어야 하는 공용 키만 `NEXT_PUBLIC_` 접두사를 붙여 노출합니다.
  * DB 관리자 키, 생성형 AI 비밀 API 키 등은 절대 `NEXT_PUBLIC_` 접두사를 붙이지 않고 서버 사이드(Route Handlers, Server Components)에서만 로드하여 프론트엔드로 노출되는 것을 완전 차단합니다.

---

## 2. 노출 및 출력 마스킹 (Runtime Masking)
* **에이전트 대화 및 로그 검열:** 대화 응답, 에러 로그 파일, 그리고 커밋 메시지에 토큰 값을 언급해야 할 경우에는 무조건 `sk-...****` 또는 `[REDACTED]` 형태로 가공하여 마스킹 처리합니다.
* **디버깅 코드 제거:** 제품 빌드 단계에서는 디버그용 `console.log(process.env.XXX)`와 같은 자격 증명 출력 코드가 프로덕션 코드에 절대 포함되지 않도록 빌드 전 최종 린트 검사(Lint Checking) 또는 빌드 도구의 데드 코드 제거(Tree Shaking) 기능을 활용합니다.

---

## 3. Git 및 설정 추적 방어
* **.gitignore 검사:** 새로운 환경 변수 파일(`.env.local`, `.env.production`) 또는 임시 자격 증명 json 파일 등이 추가되었을 때, 이 파일들이 [.gitignore](file:///c:/Users/cs376/안티그래비티/COBIL-admin/.gitignore) 파일에 정확히 등록되어 Git 추적에서 제외되는지 매번 확인해야 합니다.
