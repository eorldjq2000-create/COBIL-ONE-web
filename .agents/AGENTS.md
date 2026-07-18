<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## 핵심 비즈니스 로직 API 처리 규칙 (Core Business Logic API-First Rule)
- **원칙**: 재고 증감, 결제 내역 갱신, 회계 전표 작성 등 시스템의 무결성이 중요한 데이터 변동 트랜잭션은 절대 프론트엔드(클라이언트 측 Firestore SDK)에서 직접 수행하지 마세요.
- **해결책**: 반드시 Next.js API Routes (Serverless Functions)를 생성하고, `firebase-admin`을 사용하여 서버 사이드 트랜잭션으로 처리해야 합니다.
- **역할 분담**: 프론트엔드는 폼 입력 데이터 수집 및 API 호출(`fetch`) 후 응답(상태) 업데이트만 수행하며, 보안 검증 및 실제 DB 수정은 오직 백엔드 API가 전담합니다.

## 날짜 및 시간 처리 규칙 (KST Timezone Rule)
- **원칙**: 코빌원(COBIL-ONE)에서 생성되는 모든 시스템 내장 기능, 출퇴근 기록, 예약 및 기안일자 등의 기준 시간은 무조건 **한국 표준시(KST, UTC+9)**로 처리해야 합니다.
- **구현 방법**: `new Date().toISOString()` 등 기본 UTC 메서드를 사용할 때 시차가 발생하는 버그가 잦으므로, 로컬 시간을 기준으로 `YYYY-MM-DD` 형태를 추출하거나 한국 시간 오프셋을 계산하여 저장해야 합니다.

## Vercel 배포 규칙 (Vercel Deployment Rule)
- Vercel의 Production 환경은 main 브랜치를 기준으로 작동합니다.
- 배포 작업 브랜치가 master일 경우, Production 배포를 트리거하려면 반드시 git push origin master:main 명령어를 사용하여 원격의 main 브랜치로 푸시해야 합니다.
- 깃허브(GitHub)에 커밋 및 푸시하거나, 버셀(Vercel) 등에 배포 작업을 수행할 때 연동하거나 사용할 이메일 계정은 반드시 `eorldjq2000@gmail.com`을 사용해야 합니다.

## 핵심 문제 해결 철학 (Core Problem Solving Philosophy)
1. 가짜 에러(Frontend)에 속지 않고, 진짜 에러(Backend)를 직시함
2. 고칠 수 없는 패키지와 싸우지 않음 (ESM vs CommonJS 충돌)
3. 과감한 도려내기와 직접 구현 (Surgical Bypass)

## 사전 의견 조율 및 승인 규칙 (Consensus & Approval Rule)
- **임의 작업 착수 금지**: 새로운 지시나 피드백을 받았을 때, 임의로 설계를 판단하여 코드 변경이나 배포(Git push, Vercel 배포 등)를 성급하게 먼저 실행하지 마세요.
- **우선 제안 및 합의**: 코딩이나 실질적인 모듈 수정을 진행하기 전에, 사장님과 대화하여 어떻게 변경할 예정인지 구상안을 먼저 설명드리고 의견 조율을 완료한 후, 사장님의 최종 확인(승인)을 얻었을 때만 비로소 코드를 변경하고 빌드/배포를 실행해야 합니다.

## 이중 검증 및 상호 연동 규칙 (Double-Verification & Connection Rule)
- **오류 및 배포 검증**: 수정 후에는 단순히 로컬 빌드가 되는지만 보지 말고, 원격 Git 저장소에 정상 반영(Push) 및 실 배포 서버의 빌드 완료 여부까지 꼼꼼하게 검증하세요.
- **유기적 연결성 재확인 (최소 2회)**: 어드민과 고객용 앱처럼 두 개 이상의 시스템이 연결되어 있을 경우, 데이터 저장 경로(Firestore 스키마 등)와 읽기 경로가 어긋나지 않고 완벽히 맞물렸는지 전체 흐름을 최소 2번 이상 정밀 확인하여 연동 누락이 절대 없도록 하세요.

# 클린 코드 및 품질 아키텍처 원칙 (Clean Code & Quality Architecture Principles)

에이전트는 작성하는 모든 코드베이스에서 다음 4가지 핵심 원칙을 최우선으로 준수하여 스파게티 코드를 완벽히 방지해야 합니다.

### 1. Consistent (일관성)
- **통일된 코드 구조**: "비즈니스 훅(useCustom.ts)"과 "UI 컴포넌트(Component.tsx)"의 완전 분리 및 "개별 파일 200줄 미만 극 세분화" 아키텍처를 예외 없이 동일하게 유지합니다.
- **동일 패턴 고수**: 데이터 조회(Firebase), API Fetch, 외부 라이브러리 핸들러 등 동일한 기능 범주는 일관된 폴더 트리 구조와 변수/메서드 명명법을 고수합니다.

### 2. Intentional (의도성)
- **자명하고 투명한 코드**: 직관적이고 자명한 변수 및 함수명을 채택하여 별도의 구구절절한 설명이 필요 없도록 코드를 투명하게 작성합니다.
- **배경 위주의 주석**: 주석을 남길 때는 코드가 '어떻게(How)' 돌아가는지가 아니라, 비즈니스 요건상의 '왜(Why) 이렇게 작성되었는지'의 배경과 의도를 명확하게 기록합니다.

### 3. Adaptable (적응성)
- **점진적 확장성**: 변수값이나 상수를 코드 내부에 하드코딩하지 않고 환경설정 또는 유틸리티 객체로 관리하여, 변경이나 기능 확장이 필요할 때 코드를 갈아엎지 않고도 적응할 수 있도록 설계합니다.
- **단일 책임 원칙**: 하나의 함수나 컴포넌트는 단 한 가지의 목적(Single Responsibility)만 담당하도록 명확히 쪼갭니다.

### 4. Responsible (책임감)
- **보안 및 규정 준수**: 데이터 관리와 보안에 윤리적 책임을 가지며, 민감한 키값(API Key 등)에 대한 마스킹 처리와 역할(Role)에 따른 권한 검증 처리를 빈틈없이 수행합니다.
- **예외 방어 설계**: 에러 발생 시 시스템이 비정상 크래시되는 현상을 막기 위해 토스트 에러 팝업 및 UI 에러 바운더리를 책임감 있게 설계하여 사용자 경험을 보호합니다.
<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## 핵심 비즈니스 로직 API 처리 규칙 (Core Business Logic API-First Rule)
- **원칙**: 재고 증감, 결제 내역 갱신, 회계 전표 작성 등 시스템의 무결성이 중요한 데이터 변동 트랜잭션은 절대 프론트엔드(클라이언트 측 Firestore SDK)에서 직접 수행하지 마세요.
- **해결책**: 반드시 Next.js API Routes (Serverless Functions)를 생성하고, `firebase-admin`을 사용하여 서버 사이드 트랜잭션으로 처리해야 합니다.
- **역할 분담**: 프론트엔드는 폼 입력 데이터 수집 및 API 호출(`fetch`) 후 응답(상태) 업데이트만 수행하며, 보안 검증 및 실제 DB 수정은 오직 백엔드 API가 전담합니다.

## 날짜 및 시간 처리 규칙 (KST Timezone Rule)
- **원칙**: 코빌원(COBIL-ONE)에서 생성되는 모든 시스템 내장 기능, 출퇴근 기록, 예약 및 기안일자 등의 기준 시간은 무조건 **한국 표준시(KST, UTC+9)**로 처리해야 합니다.
- **구현 방법**: `new Date().toISOString()` 등 기본 UTC 메서드를 사용할 때 시차가 발생하는 버그가 잦으므로, 로컬 시간을 기준으로 `YYYY-MM-DD` 형태를 추출하거나 한국 시간 오프셋을 계산하여 저장해야 합니다.

## Vercel 배포 규칙 (Vercel Deployment Rule)
- Vercel의 Production 환경은 main 브랜치를 기준으로 작동합니다.
- 배포 작업 브랜치가 master일 경우, Production 배포를 트리거하려면 반드시 git push origin master:main 명령어를 사용하여 원격의 main 브랜치로 푸시해야 합니다.
- 깃허브(GitHub)에 커밋 및 푸시하거나, 버셀(Vercel) 등에 배포 작업을 수행할 때 연동하거나 사용할 이메일 계정은 반드시 `eorldjq2000@gmail.com`을 사용해야 합니다.

## 핵심 문제 해결 철학 (Core Problem Solving Philosophy)
1. 가짜 에러(Frontend)에 속지 않고, 진짜 에러(Backend)를 직시함
2. 고칠 수 없는 패키지와 싸우지 않음 (ESM vs CommonJS 충돌)
3. 과감한 도려내기와 직접 구현 (Surgical Bypass)

## 사전 의견 조율 및 승인 규칙 (Consensus & Approval Rule)
- **임의 작업 착수 금지**: 새로운 지시나 피드백을 받았을 때, 임의로 설계를 판단하여 코드 변경이나 배포(Git push, Vercel 배포 등)를 성급하게 먼저 실행하지 마세요.
- **우선 제안 및 합의**: 코딩이나 실질적인 모듈 수정을 진행하기 전에, 사장님과 대화하여 어떻게 변경할 예정인지 구상안을 먼저 설명드리고 의견 조율을 완료한 후, 사장님의 최종 확인(승인)을 얻었을 때만 비로소 코드를 변경하고 빌드/배포를 실행해야 합니다.

## 이중 검증 및 상호 연동 규칙 (Double-Verification & Connection Rule)
- **오류 및 배포 검증**: 수정 후에는 단순히 로컬 빌드가 되는지만 보지 말고, 원격 Git 저장소에 정상 반영(Push) 및 실 배포 서버의 빌드 완료 여부까지 꼼꼼하게 검증하세요.
- **유기적 연결성 재확인 (최소 2회)**: 어드민과 고객용 앱처럼 두 개 이상의 시스템이 연결되어 있을 경우, 데이터 저장 경로(Firestore 스키마 등)와 읽기 경로가 어긋나지 않고 완벽히 맞물렸는지 전체 흐름을 최소 2번 이상 정밀 확인하여 연동 누락이 절대 없도록 하세요.

# 클린 코드 및 품질 아키텍처 원칙 (Clean Code & Quality Architecture Principles)

에이전트는 작성하는 모든 코드베이스에서 다음 4가지 핵심 원칙을 최우선으로 준수하여 스파게티 코드를 완벽히 방지해야 합니다.

### 1. Consistent (일관성)
- **통일된 코드 구조**: "비즈니스 훅(useCustom.ts)"과 "UI 컴포넌트(Component.tsx)"의 완전 분리 및 "개별 파일 200줄 미만 극 세분화" 아키텍처를 예외 없이 동일하게 유지합니다.
- **동일 패턴 고수**: 데이터 조회(Firebase), API Fetch, 외부 라이브러리 핸들러 등 동일한 기능 범주는 일관된 폴더 트리 구조와 변수/메서드 명명법을 고수합니다.

### 2. Intentional (의도성)
- **자명하고 투명한 코드**: 직관적이고 자명한 변수 및 함수명을 채택하여 별도의 구구절절한 설명이 필요 없도록 코드를 투명하게 작성합니다.
- **배경 위주의 주석**: 주석을 남길 때는 코드가 '어떻게(How)' 돌아가는지가 아니라, 비즈니스 요건상의 '왜(Why) 이렇게 작성되었는지'의 배경과 의도를 명확하게 기록합니다.

### 3. Adaptable (적응성)
- **점진적 확장성**: 변수값이나 상수를 코드 내부에 하드코딩하지 않고 환경설정 또는 유틸리티 객체로 관리하여, 변경이나 기능 확장이 필요할 때 코드를 갈아엎지 않고도 적응할 수 있도록 설계합니다.
- **단일 책임 원칙**: 하나의 함수나 컴포넌트는 단 한 가지의 목적(Single Responsibility)만 담당하도록 명확히 쪼갭니다.

### 4. Responsible (책임감)
- **보안 및 규정 준수**: 데이터 관리와 보안에 윤리적 책임을 가지며, 민감한 키값(API Key 등)에 대한 마스킹 처리와 역할(Role)에 따른 권한 검증 처리를 빈틈없이 수행합니다.
- **예외 방어 설계**: 에러 발생 시 시스템이 비정상 크래시되는 현상을 막기 위해 토스트 에러 팝업 및 UI 에러 바운더리를 책임감 있게 설계하여 사용자 경험을 보호합니다.

## 프로젝트 구조 규칙 (Project Architecture)
- **고객용 앱 (현재 작업 공간)**: MY-DB
- **관리자용 앱 (어드민)**: COBIL-admin-main
이 규칙은 항상 기억하고 작업을 진행해야 합니다.

---
*연관 허브: [[ERP_로드맵]]*

