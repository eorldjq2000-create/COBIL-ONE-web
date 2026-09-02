---
name: enforcing-zero-trust
description: Use when writing implementation plans (PLAN.md), modifying code, or making architectural decisions based on past context, memory, or previous session notes. Forces a fact-check with real tool calls before any plan or edit.
---

# Enforcing Zero-Trust (팩트체크 강제화)

## Overview
에이전트가 과거의 컨텍스트(기억)에만 의존하여 코딩을 진행하거나 기획안을 작성하는 꼼수(Hallucination & Arrogance)를 차단하기 위한 규율 스킬입니다.

**NO FACT-CHECK, NO PLAN.**

> 출처: 코빌원 `MY-DB/.agents/skills/enforcing-zero-trust`(agy용, 2026-07-20). 2026-09-02 클로드 전역으로 복사하면서 **존재하지 않는 런타임 미들웨어(`validate_artifact_write.js`)가 쓰기를 거부한다는 문구를 제거**했다. 그런 파일은 어디에도 없었다. 실제 집행 수단은 아래 "집행"에 적힌 것이 전부다.

## When to Use
- 사용자가 새로운 모듈 작성이나 기능 확장을 지시했을 때
- 기존 코드의 구조나 동작 방식을 안다고 확신하고 바로 수정하려 할 때
- 구현 계획(PLAN.md / implementation_plan.md)을 작성해야 할 때
- 메모리·세션 노트·이전 대화에 근거해 "이 파일엔 X가 없다/있다"고 단정하려 할 때

## Iron Law (절대 규칙)
계획이나 수정의 근거가 되는 사실은 **이 세션에서 실제 도구로 확인한 것만** 인정한다.
- 클로드: `Read` / `Grep` / `Glob` / `Bash(git log, ls)`
- agy: `view_file` / `grep_search`
기억·요약·이전 세션 기록은 **가설**이지 사실이 아니다. 가설은 grep 한 줄로 확인한 뒤에만 계획에 쓴다.

## 집행 (실제로 무엇이 막는가)
- 증적 없는 기획안은 **클로드 검수 단계에서 반려**된다.
- PLAN.md는 `_tools/check-handoff.mjs`가 계약 필수 필드(intent/risk/owns/verify/attempt)를 검사한다. 필드가 비어 있으면 FAIL.
- "이 파일엔 X가 없다"류의 단정이 틀려서 생긴 사고가 실제로 있었다(2026-08-31 코빌ai상담원: PLAN이 "금지 문자열 없음"이라 단정했지만 있었고, 모순된 계약이 됐다). 그래서 **grep 한 줄로 확인되는 단정은 반드시 먼저 grep**한다.

## Red Flags - STOP and Check Facts
다음과 같은 합리화가 떠오르면 **즉시 멈추고 도구로 확인**한다.
- "이전 세션에서 이미 다룬 내용이니 안 봐도 된다."
- "파일 구조가 기억나니까 바로 덮어써야지."
- "단순한 오타 수정/사소한 변경이니까 팩트체크 없이 진행하자."
- "사용자가 빨리 플랜을 짜오라고 독촉하니까 도구 호출은 건너뛰어야지."
- "메모리 파일에 그렇게 적혀 있으니 지금도 그럴 것이다." (메모리는 기록 시점의 관찰이다. 파일·플래그·함수명은 다시 확인한다.)

## Rationalization Table (합리화 방어 표)

| 에이전트의 변명 (Excuse) | 현실 (Reality) |
|---|---|
| "이전에 본 내용이라 명확히 기억함" | 기억은 왜곡되며(Context Rot), 최신 파일 상태는 다를 수 있다. 다른 에이전트나 사용자가 코드를 수정했을 수 있다. |
| "도구 호출 시간이 아까워서 생략함" | 잘못 덮어쓴 코드를 되돌리고 복구하는 데 수십 배의 시간이 든다. |
| "사소한 변경이라 팩트체크가 불필요함" | 사소한 변경도 근거가 틀리면 잘못된 파일을 고친다. 예외는 없다. |
| "사용자가 빨리 플랜을 요구함" | 사용자는 엉터리 플랜을 빨리 가져오길 바라는 게 아니라, 검증된 플랜을 원한다. |
| "설정 한 겹 지웠으니 해결됐다" | 설정은 겹으로 쌓인다(settings.json → OS env → 실행 bat). 한 겹 고친 뒤 **같은 명령을 다시 실행해 증상이 사라졌는지** 본다(2026-09-02 실사고). |

## Core Pattern
기획안 작성 시 상단에 실제 도구 사용 증적을 포함한다. 클로드는 PLAN.md 본문에, agy는 `implementation_plan.md` 최상단에.

```markdown
## 🔍 사전 검증 내역 (Zero-Trust Guard)
1. Read `src/x/y.ts` — 기존 컴포넌트 props 구조와 의존성 확인 (이 세션)
2. Grep `MAX_ROWS` in `src/app/api/**` — 참조처 3곳, 모두 owns 안
3. git log -- scripts/harness.mjs — 게이트 8개, 마지막 변경 2026-08-31
```
증적 항목은 "무엇을 어디서 확인했고 그래서 무엇을 결정했는지"가 한 줄에 들어가야 한다. 타임스탬프보다 **파일 경로와 확인 내용**이 핵심이다.
