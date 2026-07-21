---
name: ralph-playbook
description: 단일 세션 유지로 인한 인지 저하(Context Rot)를 해결하기 위해, 매 작업마다 컨텍스트를 초기화하는 순수 루프 방법론 및 샌드박스 격리를 가이드합니다.
---

# Ralph Playbook & Wiggum Loop

제프 헌틀리(Geoffrey Huntley)와 클레이턴 파(Clayton Farr)의 오리지널 Ralph Playbook 및 쉘 가이드 방법론 스킬입니다.

## 핵심 역할
에이전트가 긴 시간 동안 한 대화창에서 작업하며 멍청해지는 'Dumb Zone'을 극복하기 위한 원칙을 제공합니다.

## 작동 방식
- **컨텍스트 초기화 (Context Rot 방어)**: 매 빌드/구현 반복이 끝날 때마다 세션을 종료하고 0-토큰의 깨끗한 컨텍스트로 재시작합니다.
- **보안 격리**: 자율 실행 시 권한 승인 단계를 건너뛰어야 하므로, 반드시 로컬 Docker 샌드박스 등에서만 실행되도록 설계합니다.
- 상세한 원본 매뉴얼은 본 폴더의 `README.md` (클레이턴 파) 및 `README_wiggum.md` (제프 헌틀리)를 참고합니다.
