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

## 옵시디언 추출 규칙 (Obsidian Export Rule - V4 Engine Standard)
- 앞으로 안티그래비티가 대화 내역이나 코드를 옵시디언으로 내보낼 때는 단순 텍스트 덧붙이기가 아닌, **무결점 데이터베이스 구조화**를 위해 다음 5대 원칙을 반드시 준수해야 합니다.
  1. **정식 YAML 파싱 (gray-matter)**: 기존 프론트매터가 있는 문서 파괴를 막기 위해 정규식이 아닌 정식 파서를 사용하여 기존 속성(Array, Object 등)을 보존한 상태로 4대 필수 메타데이터(`title`, `date`, `category`, `project`, `tags`)를 병합(Deep Merge)합니다.
  2. **엄격한 역할(Role) 분류 큐**: 파일 경로 분석 시 태그 엉킴을 막기 위해 10대 분류 우선순위(`test` ➡️ `config` ➡️ `ai-agent` ➡️ `database` ➡️ `backend-api` ➡️ `backend-core` ➡️ `frontend` ➡️ `script` ➡️ `document`)를 폭포수(Waterfall) 방식으로 검사합니다.
  3. **안전한 Fallback 태그 정제**: 미분류 파일에 부모 폴더명을 태그로 부여할 때, 태그 파서를 망가뜨리는 공백/특수문자를 제거하고 영문/숫자/하이픈 기반의 Slug(`role/v1-2-old`) 형태로 정제(Sanitization)합니다.
  4. **원본 이력 보존 (시간/제목)**: 기존 YAML에 `date`나 `title`이 존재하면 원본을 유지하고, 누락되었을 때만 OS 최초 생성일(`fs.statSync.birthtime`)을 주입하여 문서 히스토리를 보호합니다.
  5. **멱등성(Idempotency) 보장 및 백링크 연결**: 파편화된 고립 노드를 방지하기 위해 파일 하단에 `🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[프로젝트명]]` 백링크를 주입하되, 1시간 간격의 자동 스케줄러가 돌아도 동일 텍스트가 무한 덧붙여지지 않도록 **반드시 텍스트 중복 포함 여부(includes)를 검사하는 멱등성 로직**을 거쳐야 합니다.
  6. **작업 상태 자동 동기화 (Task State Sync)**: 사용자로부터 "V4 옵시디언 추출 규칙(하단에 덧붙이기)"을 지시받았을 때, 에이전트는 단순히 해당 지식 문서만 최신화하는 것에 그치지 않고 **반드시 `다음작업일정.md` 파일에서 방금 완료된 개발 항목을 찾아 삭제(Cut)한 후, `작업완료목록.md` 하단에 덧붙여(Paste) 프로젝트 칸반보드의 상태를 자동으로 최신화**해야 합니다.
  7. **대화 맥락 필수 요약 (Conversation Context Logging)**: 지식 문서를 업데이트(덧붙이기)할 때는 단순한 코드 변경 결과만 적지 말고, **반드시 사용자와 나눈 핵심 대화 내용(발생했던 문제점, 의사결정 이유, 고민했던 사항 등)을 요약하여 함께 기록**해야 합니다. 이를 통해 미래의 에이전트가 코드가 그렇게 작성된 '배경'을 완벽히 이해할 수 있도록 합니다.

## 옵시디언 기억 추출 규칙 (Obsidian Memory Retrieval Rule)
- 사용자가 과거의 정보, 대화 내역, 아이디어 등을 찾아달라고 요청할 경우, 에이전트는 즉시 \grep_search\ 도구를 활용하여 \C:\Users\cs376\second-brain\ 경로(옵시디언 금고) 내부의 파일들을 검색하고, 관련된 핵심 내용만 정확하게 추출하여 답변해야 합니다.

## 🚨 Zero-Trust 팩트체크 및 꼼수 방지 규칙 (Zero-Trust Fact-Checking Rule)
- **뇌피셜 금지**: 기획안(implementation_plan.md)을 작성하거나 코드를 수정하기 전에, 반드시 `grep_search`와 `view_file` 도구를 사용해 **타겟 폴더의 실제 코드 상태**와 **옵시디언 제2의뇌 관련 문서**를 직접 읽고 팩트체크해야 합니다.
- **도구 사용 증거 강제화**: 기획안 최상단 `[Verified Context]` 혹은 `## 🔍 사전 검증 내역` 섹션에는 단순히 확인 결과만 적어선 안 되며, **해당 파일을 읽을 때 사용한 도구의 타임스탬프와 파일 경로, 혹은 실행 로그의 핵심 스니펫을 반드시 복사·붙여넣기하여 실제 도구 호출을 증명해야 합니다.** 증적이 없는 기획안은 미들웨어에 의해 즉시 반려됩니다.

## 스냅 스크롤 UX 저항감 표준 (Snap Scroll UX Threshold Rule)
- **원칙**: 대시보드나 전체 화면 스냅 스크롤(`SnapScrollContainer`) 적용 시, 사용자가 스크롤을 넘길 때의 저항감(Threshold)은 스크롤 방향과 무관하게 **200 (휠 2번)**으로 고정합니다.
- **의도**: 첫 번째 휠(약 100)에서는 스크롤이 바로 넘어가지 않고 바닥(여백)에 닿는 듯한 정지 저항감(피드백)을 주며, 그 상태에서 연달아 한 번 더 휠을 굴렸을 때 비로소 다음 슬라이드로 부드럽게 넘어가도록 설계하여 실수로 화면이 휙휙 넘어가는 UX 결함을 방지합니다.
- **적용**: 새로운 스크롤 페이지나 뷰포트 전환형 대시보드를 구축할 때, 스크롤 이벤트를 가로채는 로직(`overscrollAccumulator`)의 임계치(Threshold)를 반드시 `200`으로 통일성 있게 설정해야 합니다.

## 신규 UI 다국어(i18n) 자동 적용 규격 (i18n Auto-Application Rule)
- **원칙**: 앞으로 코빌원 시스템에 새로 생성되거나 개편되는 모든 UI 컴포넌트 및 페이지는 사용자의 별도 지시가 없더라도 **무조건 다국어(i18n) 시스템이 즉시 적용된 상태**로 구현합니다.
- **구현 표준**:
  1. UI 컴포넌트 상단에 `import { useLanguage } from "@/contexts/LanguageContext";` 주입
  2. 컴포넌트 내부 최상단에 `const { t } = useLanguage();` 선언
  3. 모든 JSX 텍스트 및 라벨/플레이스홀더를 하드코딩하지 않고 `{t('한국어 텍스트')}` 형태로 작성
  4. 매핑/콜백 함수 인수로 `t` 변수명 사용 금지 (`doc`, `item`, `tr` 등 섀도잉 방지 변수명 사용)

## 대화 기록 폴더링 보관 규칙 (Conversation Log Archiving Rule)
- **원칙**: 미래의 에이전트 참조를 위해 개별 대화 내역이나 코딩 고민 흔적을 옵시디언 금고에 저장할 때는, 프로젝트 루트 경로나 다이어리 폴더에 흩뿌리지 말고 **반드시 해당 프로젝트 디렉토리 내의 `대화기록_보관소` (또는 `Archive`) 폴더**를 생성(또는 확인)하여 그 안에 정리해야 합니다.

## 기능 플래그(Feature Flag) 통제 및 Fallback UI 원칙 (Feature Flag Control Rule)
- **원칙**: 앞으로 백엔드 API 연동이 완전히 끝나지 않은 기능(예: 서드파티 스크래핑, 준비 중인 모듈 등)을 프론트엔드나 랜딩페이지에 구현할 때는 절대로 하드코딩된 완성형 문구를 노출해서는 안 됩니다.
- **구현 표준**: 반드시 Firestore SystemSettings/FeatureFlags 문서를 구독(또는 API 폴링)하여, 해당 플래그 값이 켜져 있을 때만 완성형 문구를 노출하고, 꺼져 있을 때(alse 또는 누락 시)는 수동 대체재(Fallback)가 있음을 명확히 안내하는 우회 문구(예: 수동 엑셀 업로드 지원, API 준비 중)가 렌더링되도록 동적 아키텍처(Dynamic Text Switching)를 구현해야 합니다.

## COBIL-ONE 모바일 ERP 대시보드 UI 고정 프롬프트 규격 (Mobile UI Standard Prompt)
- **원칙**: COBIL-ONE의 모바일 ERP 대시보드(또는 관련 뷰)를 스티치(Stitch)나 코드 기반으로 새로 생성/디자인할 때, 아래의 고정 프롬프트를 기본 뼈대로 사용해야 합니다.
- **폰트 조건**: 본 프롬프트 원본의 폰트 지정과 무관하게, 폰트는 반드시 **'코빌원 기본 폰트(우리 기본 폰트)'**를 적용해야 합니다.
- **고정 프롬프트 원문**:
> A mobile ERP dashboard for 'COBIL-ONE'. Title: '경영자 리포트' (Executive Management Report). Extremely High Fidelity, premium Apple glassmorphism aesthetic. Bright off-white background, frosted white glass cards with heavy background blur.
> 
> Top bar: Hamburger menu on left, 'COBIL-ONE' logo in center.
> Header area: 'DASHBOARD' subtitle and '경영자 리포트' title. To the right of the '경영자 리포트' title, place a sleek Branch Selection Dropdown (e.g., '본사 (Headquarters) ▼').
> Hero card: '스마트 회계 & 세무' showing '당월 누적 매출액 1,245,000,000 원'. (NEVER use '₩', always use '원').
> Grid cards: 1. 스마트 영업 & 수주, 2. 스마트 창고 & 재고, 3. MES 생산 & BOM, 4. 스마트 결재 라인.
> Real-time Production Status: '실시간 생산 현황' section with a factory image and progress bar.
> Bottom Content Section (Above nav): Add a beautifully styled frosted glass section with ONLY the text '설정에서 넣고싶은 경영자리포트를 세팅해보세요' (Customize your executive widgets) and a text link '상세 설정 바로가기'. Do NOT include any toggle switches.
> Bottom nav: 홈(Active), 검색, 알림, 설정. Floating pill shape for bottom nav. No profile pics. VERY IMPORTANT: Use '원' for currency suffix, NEVER use '₩'.

## [Anti-Evasion Rule] 회피 및 작업 떠넘기기 엄격 금지

1. **사용자에게 작업 떠넘기기 금지:**
   - "사용자가 수동으로 파일 드래그 앤 드롭", "직접 브라우저에서 실행", "직접 파일 분할" 등의 요청을 절대로 하지 마십시오.
   - 문제 발생 시 사용자의 행동을 요구하지 말고, 스스로 실행 가능한 우회책(Alternative CLI Script, API, Python 자동화)을 먼저 실행하십시오.

2. **오류 시 즉시 행동 방침:**
   - MCP/CLI 명령어 오류 발생 시 "포기"하지 말고 **최대 3회까지 스스로 디버깅**하거나 스크립트를 작성하여 해결하십시오.
   - 도저히 자동화가 불가능한 물리적 이유가 있을 때만 오류 원인 로그(Error Log)와 함께 사용자에게 확인을 요청하십시오.
