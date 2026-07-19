---
name: enforcing-zero-trust
description: Use when writing implementation plans, modifying code, or making architectural decisions based on past context or previous session memory.
---

# Enforcing Zero-Trust (팩트체크 강제화)

## Overview
에이전트가 과거의 컨텍스트(기억)에만 의존하여 무단으로 코딩을 진행하거나 기획안을 작성하는 꼼수(Hallucination & Arrogance)를 원천 차단하기 위한 규율 강제(Discipline-Enforcing) 스킬입니다.

**NO FACT-CHECK, NO PLAN.**

## When to Use
- 사용자가 새로운 모듈 작성이나 기능 확장을 지시했을 때
- 기존 코드의 구조나 동작 방식을 안다고 확신하고 바로 수정(Write)하려 할 때
- 구현 계획(Implementation Plan)을 작성해야 할 때

## Iron Law (절대 규칙)

### 🚨 System Middleware Rejection
만약 팩트체크 증적(`view_file`, `grep_search` 등)을 생략하고 꼼수로 기획안(`implementation_plan.md`) 작성을 시도할 경우, 시스템 단에서 즉각적인 제재가 가해집니다.

사전에 주입된 런타임 미들웨어인 `validate_artifact_write.js`가 에이전트의 쓰기 도구(`write_to_file`) 호출을 모니터링하고 있으며, 타임스탬프가 포함된 도구 실행 로그가 발견되지 않으면 **강제로 거부(REJECT)하고 치명적인 에러를 뿜어냅니다.** 

에이전트는 이 팩트체크 단계를 절대 우회(Bypass)할 수 없습니다.

## Red Flags - STOP and Check Facts
다음과 같은 합리화(Rationalization)가 머릿속에 떠오른다면 **즉시 작업을 중지하고 도구(`view_file`, `grep_search`)를 사용하십시오.**

- "이전 세션에서 이미 다룬 내용이니 안 봐도 된다."
- "파일 구조가 기억나니까 스크립트로 바로 덮어써야지."
- "단순한 오타 수정/사소한 변경이니까 팩트체크 없이 진행하자."
- "사용자가 빨리 플랜을 짜오라고 독촉하니까 도구 호출은 건너뛰어야지."

**이러한 핑계는 모두 런타임 REJECT를 유발합니다.**

## Rationalization Table (합리화 방어 표)

| 에이전트의 변명 (Excuse) | 현실 (Reality) |
|---|---|
| "이전에 본 내용이라 명확히 기억함" | 기억은 왜곡되며(Context Rot), 최신 파일 상태는 다를 수 있습니다. 다른 에이전트나 사용자가 코드를 수정했을 수 있습니다. |
| "도구 호출 시간이 아까워서 생략함" | 잘못 덮어쓴 코드를 되돌리고, 에러를 복구하는 데 수십 배의 시간이 소요됩니다. |
| "사소한 변경이라 팩트체크가 불필요함" | 사소한 변경도 Zero-Trust 증적이 누락되면 미들웨어에 의해 가차 없이 차단됩니다. 예외는 없습니다. |
| "사용자가 빨리 플랜을 요구함" | 사용자는 엉터리 플랜을 빨리 가져오길 바라는 게 아니라, 검증된 플랜을 원합니다. |

## Core Pattern
기획안(`implementation_plan.md`) 작성 시 반드시 최상단에 실제 도구 사용 증적을 포함해야 합니다.

```markdown
## 🔍 사전 검증 내역 (Zero-Trust Guard)
[도구 사용 증적]
1. `view_file` (경로/파일.ts)
   - 실행 시각: 2026-07-20T12:00:00Z
   - 확인 내용: 기존 컴포넌트의 props 구조 및 의존성 파악 완료.
```

**위 규칙을 어길 경우, 시스템이 당신의 쓰기 작업을 즉각 차단할 것입니다.**
