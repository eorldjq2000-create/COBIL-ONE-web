<!-- BEGIN:nextjs-agent-rules -->
# 주의: 일반적인 Next.js 버전이 아닙니다

이 버전에는 API, 규칙, 파일 구조 등 기존 데이터와 다를 수 있는 주요 변경 사항(breaking changes)이 포함되어 있습니다. 코드를 작성하기 전에 반드시 `node_modules/next/dist/docs/` 경로에 있는 관련 가이드를 먼저 읽어보세요. 사용 중단(deprecation) 경고에 각별히 주의하시기 바랍니다.
<!-- END:nextjs-agent-rules -->

## 대화 언어 규칙 (Communication Language)
- **항상 한국어로 답변할 것**: 사용자에게 보내는 모든 대화, 설명 및 메시지는 오직 한국어로만 작성해야 합니다.

## 자율적인 버전 관리 (Autonomous Version Control)
- **사용자에게 직접 커밋이나 푸시를 요구하지 말 것**: GitHub 같은 원격 저장소에 코드를 커밋하거나 푸시해야 할 때, 절대로 사용자에게 직접 하라고 떠넘기지 마세요.
- **권한 요청**: 대신, 사용자를 대신하여 에이전트가 자율적으로 Git 작업을 수행할 수 있도록 GitHub Personal Access Token (PAT)을 요구하거나 사용 가능한 GitHub API 연동을 활용하세요.
- **주도성 가지기**: 당신은 사용자를 돕는 에이전트입니다. 작업을 사용자에게 미루지 말고 에이전트 스스로 완료할 수 있는 방법을 항상 찾으세요.

# 프로젝트 규칙 (Project Rules)

## 백업 및 버전 확인 규칙 (Backup Version Check Rule)
- 사용자가 "버전", "버전 백업", "백업" 등을 물어볼 때 반드시 package.json에 명시된 버전(예: 0.1.0, 5.0.0 등)을 최우선으로 대답할 것. 절대로 엉뚱한 커밋 해시 등을 대답하면 안 됨.
- 사용자가 백업을 물어볼 때 package.json이 아니라 반드시 git tag 목록을 확인하여 가장 최신 태그(예: v5.0.0 등)를 기준으로 대답할 것.
- 모든 주요 변경 사항은 꼭 패키지 버전이 아니더라도 반드시 git tag 형식(예: v5.1.0-feature-name)으로 명시하여 태그(tagging)하고 원격에 푸시(push)할 것. 단순히 커밋 메시지나 브랜치로만 관리하면 안 됨.

## 보안 토큰 취급 규칙 (Security Token Handling)
1. 대화 중 사용자로부터 API 키, Access Token, 비밀번호 등 민감한 자격 증명(Credential) 정보가 제공될 경우, 이를 즉시 메모리에만 적용(또는 환경변수에 세팅)해야 합니다.
2. 제공받은 토큰 정보의 원본 문자열을 대화 응답, 파일 로그, 커밋 메시지, 혹은 아티팩트(Artifact)에 다시 노출하거나 출력해서는 절대 안 됩니다.
3. 불가피하게 토큰을 언급해야 할 경우 sk-...**** 형태나 [REDACTED]로 철저하게 마스킹 처리해야 합니다.

## ���� �귣ġ ��Ģ (Vercel Deployment Rule)
- Vercel�� Production ȯ���� main �귣ġ�� �������� �����˴ϴ�.
- ���� �۾� �귣ġ�� master�� ���, Production ������ Ʈ�����Ϸ��� �ݵ�� git push origin master:main ���ɾ ����Ͽ� ������ main �귣ġ�� Ǫ���ؾ� �մϴ�.

## 서버리스 ESM/CJS 충돌 해결 규칙 (Serverless Module Interop Rule)
- Vercel 등 서버리스 환경에서 하위 의존성(jwks-rsa 등)의 CommonJS/ESM 충돌로 인한 500 에러(ERR_REQUIRE_ESM 등)가 발생할 경우, 설정(next.config 등) 변경에 시간을 허비하지 마세요.
- 대신 문제가 되는 패키지를 완전히 제거하고, Node.js 내장 모듈(crypto 등)이나 직접 API 호출(fetch)을 사용하여 해당 기능을 직접 구현(Bypass)하는 방식을 최우선으로 고려하세요.
