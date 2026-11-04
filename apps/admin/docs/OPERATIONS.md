# COBIL-ADMIN 운영 및 비상 롤백 가이드 (Operations & Rollback Guide)

본 문서는 COBIL-admin 통합 관리자 시스템의 배포, 모니터링, 긴급 롤백(Rollback) 및 복구 절차를 정의합니다.

---

## 1. Vercel 프로덕션 즉시 롤백 (Instant Rollback)

배포 직후 치명적인 결함(P0 크래시, 결제 무결성 오류, 권한 탈취 취약점 등)이 발견되었을 때 가장 빠르게 서비스를 이전 정상 상태로 되돌리는 절차입니다.

### 방법 A. Vercel 대시보드를 통한 1초 롤백 (권장)
1. **Vercel Dashboard 접속**: [https://vercel.com](https://vercel.com) 로그인 (계정: `eorldjq2000@gmail.com`)
2. **프로젝트 선택**: `COBIL-admin` 프로젝트 이동
3. **Deployments 탭 이동**: 상단 메뉴의 **Deployments** 클릭
4. **이전 정상 배포 선택**: 가장 최근에 정상 작동했던 배포 항목(예: `Ready` 상태의 이전 커밋 빌드) 우측의 `...` (More Options) 클릭
5. **Instant Rollback 실행**: **"Instant Rollback"** 또는 **"Promote to Production"** 클릭 후 확인
6. **결과 확인**: 트래픽이 즉시 이전 빌드로 라우팅되며, 다운타임 없이 1초 내에 프로덕션이 복구됩니다.

### 방법 B. Vercel CLI를 통한 롤백
```bash
# 특정 배포 URL로 프로덕션 도메인 즉시 재지정
npx vercel alias set <PREVIOUS_DEPLOYMENT_URL> cobil-admin.vercel.app
```

---

## 2. Git 기반 롤백 및 재배포 절차 (Code Level Revert)

원격 저장소의 메인 브랜치를 안전하게 이전 버전으로 롤백하고 새 배포를 트리거하는 절차입니다.

### 단계 1: 최근 정상 Git Tag 확인
```bash
git tag --sort=-creatordate | head -n 5
```

### 단계 2: 문제 커밋 Revert
```bash
# 특정 커밋 취소
git revert <FAULTY_COMMIT_HASH> --no-edit

# 또는 특정 태그 시점으로 브랜치 리셋 후 강제 푸시 (비상 시)
# git reset --hard <TAG_NAME>
# git push origin HEAD:main --force
```

### 단계 3: 로컬 0에러 사전 검증
```bash
npm run typecheck   # npx tsc --noEmit
npm test            # vitest run
npm run build       # next build
```

### 단계 4: 원격 push를 통한 Vercel 자동 재배포
```bash
git push origin HEAD:main
```

---

## 3. 서비스 헬스체크 및 실시간 모니터링

### 1) 헬스체크 엔드포인트
- **URL**: `https://<YOUR_DOMAIN>/api/health`
- **검증 항목**: Firestore DB 연결 상태, 시스템 가동 시간(uptime), 런타임 환경
- **정상 응답 예시 (HTTP 200)**:
  ```json
  {
    "status": "healthy",
    "timestamp": "2026-08-18T02:50:00.000Z",
    "firestore": "connected",
    "environment": "production",
    "uptime": 124.5
  }
  ```

### 2) 서버 긴급 점검 모드 전환
Firestore `system_config/maintenance` 문서의 `is_active` 필드를 `true`로 설정하면 일반 유저의 접근이 즉시 차단되고 점검 안내 화면이 렌더링됩니다 (관리자 계정은 바이패스).

---

## 4. Firestore 보안 규칙 및 인덱스 롤백

### 보안 규칙 배포
```bash
firebase deploy --only firestore:rules
```

### 인덱스 배포
```bash
firebase deploy --only firestore:indexes
```

---

## 5. 비상 연락망 및 담당 에이전트
- **배포/Git 관리 계정**: `eorldjq2000@gmail.com`
- **핵심 원칙**: 롤백 전후 반드시 `npx tsc --noEmit`과 `npm test`를 실행하여 0에러를 확인합니다.
