---
trigger: always_on
---

# 파괴적 명령 실행 전 사실 진술 (코빌 전사 공통, 2026-09-21)

> affaan-m/ECC의 GateGuard(https://github.com/affaan-m/ECC/blob/main/skills/gateguard/SKILL.md)를 참고해서 만든 규칙이다.
> 클로드 쪽은 훅(`~/.claude/hooks/guard-destructive.mjs`)으로 강제되지만, agy(Antigravity)는 Claude Code 훅 런타임 밖에서 실행되므로
> 같은 효과를 **규칙으로 강제**한다. "확신하냐"는 자기평가는 항상 "예"가 나온다 — 대신 실제 조사를 시켜라.

## 대상 명령

아래에 해당하는 명령을 실행하기 **직전에**, 실행하지 말고 먼저 아래 3가지를 REPORT나 커밋 메시지에 명시한 뒤에 실행해라:

- `git reset --hard`
- `git push --force` / `git push -f` (단, `--force-with-lease`로 **자기가 방금 만든 브랜치**에 올리는 경우는 제외)
- `git checkout --` 또는 `git checkout .` (작업 트리 전체 되돌리기)
- `git clean -f`
- `git branch -D`
- `git stash drop`
- `rm -rf`
- SQL `DROP TABLE` / `TRUNCATE` / `DELETE FROM` (WHERE 없는 경우 특히)
- `find ... -exec rm` / `find ... -exec git reset --hard`

## 진술해야 할 3가지

1. **영향 범위**: 이 명령이 수정·삭제할 파일/데이터를 전부 나열해라(`git status`를 먼저 돌려서 확인).
2. **롤백 절차**: 한 줄짜리 되돌리기 방법을 적어라. 되돌릴 수 없으면 "되돌릴 수 없음"이라고 명시해라.
3. **근거**: PLAN.md의 어느 항목이 이 작업을 지시했는지 인용해라(PLAN.md에 없는 작업이면 `open`으로 멈추고 실행하지 마라 — 스스로 판단해서 파괴적 명령을 실행하지 마라).

## 예외

- `git push`(force 아닌 일반 push)는 대상이 아니다 — 정상적인 push는 이 규칙과 무관하다.
- 테스트/스크래치 디렉터리(`tests/`, `*.test.*`, `dist/`, `node_modules/`) 안에서만 일어나는 `rm -rf`는 대상에서 빼도 된다(실제 서비스 데이터가 아니므로).
- PLAN.md에 이미 "이 배치는 `git reset --hard`로 이전 시도를 되돌리고 시작한다"처럼 **명시적으로 승인된** 경우는 3가지 진술을 계약 자체가 대신한 것으로 보고 넘어가도 된다.

## 검수 시 확인

REPORT에 위 3가지 진술이 없는데 대상 명령이 실행된 흔적(`git reflog`, 커밋 로그)이 있으면 계약 위반으로 취급한다.
