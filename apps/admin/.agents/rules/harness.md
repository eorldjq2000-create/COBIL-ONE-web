---
trigger: always_on
description: "배포 전 검증, 깃 커밋 및 푸시, 배포 실행, 하네스(Harness) 검증, 백업 및 버전 확인, 이중 검증 및 상호 연동 확인이 필요할 때 적용"
---

## 🛡️ 검증 하네스(Harness) 수행 규칙

- **작업 완료 및 커밋/푸시 전 필수 검증**: 모든 코드 변경 완료 후, 커밋 및 푸시 전 반드시 `npm run harness`를 실행하여 **5개 게이트 전부 통과(exit 0)**를 확인해야 합니다.
- **게이트 구성 (총 5개)**:
  1. `typecheck` (`npm run typecheck`)
  2. `line-guard` (`node scripts/harness/line-guard.mjs`) - 200줄 초과 파일 개수 래칫
  3. `test` (`npm run test`)
  4. `coverage` (`npx vitest run --coverage`) - 커버리지 래칫 (provider: v8)
  5. `build` (`npm run build`)
- **래칫(Ratchet)의 의미**: 기존 위반 사항을 소급 청산하라는 뜻이 아니라, **현재 상태보다 더 나빠지는 것을 차단**하는 목적입니다.
- **주의 사항**: 이 프로젝트에는 `eslint`가 설치되어 있지 않으므로 lint 게이트는 존재하지 않습니다. (존재하는 것처럼 지어내거나 언급 금지)

## 백업 및 버전 확인 규칙 (Backup Version Check Rule)
- 사용자가 "버전", "버전 백업", "백업" 등을 물어볼 때 반드시 package.json에 명시된 버전(예: 0.1.0, 5.0.0 등)을 최우선으로 대답할 것. 절대로 엉뚱한 커밋 해시 등을 대답하면 안 됨.
- 사용자가 백업을 물어볼 때 package.json이 아니라 반드시 git tag 목록을 확인하여 가장 최신 태그(예: v5.0.0 등)를 기준으로 대답할 것.
- 주요 변경 사항은 git tag 형식(예: v5.1.0-feature-name)으로 태그한다. 태그의 원격 push는 아래 '버전 관리 실행 규칙'을 따른다(PLAN.md 명시 시에만). 커밋 메시지나 브랜치만으로 관리하지 않는다.

## 배포 및 Git 계정 규칙 (Deployment & Git Account Rule)
- 깃허브(GitHub)에 커밋 및 푸시하거나, 버셀(Vercel) 등에 배포 작업을 수행할 때 연동하거나 사용할 이메일 계정은 반드시 `eorldjq2000@gmail.com`을 사용해야 합니다.

## 이중 검증 및 상호 연동 규칙 (Double-Verification & Connection Rule)
- **오류 및 배포 검증**: 수정 후에는 단순히 로컬 빌드가 되는지만 보지 말고, 원격 Git 저장소에 정상 반영(Push) 및 실 배포 서버의 빌드 완료 여부까지 꼼꼼하게 검증하세요.
- **유기적 연결성 재확인 (최소 2회)**: 어드민과 고객용 앱처럼 두 개 이상의 시스템이 연결되어 있을 경우, 데이터 저장 경로(Firestore 스키마 등)와 읽기 경로가 어긋나지 않고 완벽히 맞물렸는지 전체 흐름을 최소 2번 이상 정밀 확인하여 연동 누락이 절대 없도록 하세요.

## 버전 관리 실행 규칙 (Version Control Execution)
- 커밋·태그·푸시는 **PLAN.md에 명시된 경우에만** 실행한다. 명시가 없으면 로컬 변경 상태로 두고 "커밋/푸시 대기"를 보고한다.
- `risk: high`(결제·권한·Firestore 보안 규칙·스키마)면 PLAN.md에 적혀 있어도 push·배포는 하지 않는다. 이 앱은 Firestore 보안 규칙을 원격 배포할 수 있어(`src/app/api/admin/deploy-rules/route.ts`) 잘못된 push 하나가 고객 앱(MY-DB)의 접근 권한을 즉시 바꾼다.
- 사용자에게 커밋·푸시를 떠넘기지 않는다. 대신 실행하면 되는 정확한 명령을 보고에 적는다. 액세스 토큰 등 자격증명을 요구하지 않는다.
