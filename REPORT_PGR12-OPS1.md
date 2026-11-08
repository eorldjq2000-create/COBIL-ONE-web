# PGR12-OPS1 이행 보고서: Postgres 암호화 백업 및 복구 리허설

- **계약 Intent**: 사장님 결정(11-08 A안) 백업 방식 구현 — 1시간마다 Postgres 덤프 암호화 후 Cloudflare R2 원격 업로드, 분기 복구 리허설 검증 (PITR 대비 월 $1 미만)
- **위험도**: Medium
- **검증 결과**: Verify 명령 6개 전원 통과 (exit 0)

---

## 1. 실패 먼저 (Failure-First TDD 기록)

1. **최초 테스트 실패 (할 일 1번 증명)**
   - 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/backup_restore.test.ts`
   - 결과: `Error: Cannot find module '../../src/server/backup/crypto'` (FAIL)
   - 사유: TDD 원칙에 따라 실패하는 테스트 코드를 먼저 작성하여 기능 부재를 확인.

2. **2차 실행 실패 및 크로스 플랫폼 해결**
   - 결과: `Error: pg_dump exited with code -4058` (ENOENT, FAIL)
   - 원인: Windows 개발 환경 호스트의 PATH에 `pg_dump.exe`가 미설치되어 있어 프로세스 기동 실패.
   - 외과적 우회(Surgical Bypass): `pgCommand.ts`에 Windows 환경 감지 및 `wsl pg_dump` / `wsl pg_restore` 자동 어댑터를 구현하여 호환성 해결.

---

## 2. 검증 통과 내역 (Verify Results)

모든 검증 명령을 포그라운드로 단독 실행하여 exit 0 확인:

```bash
# 1. TypeScript 컴파일 무결성 검증
npx tsc --noEmit -p .
# -> exit code 0

# 2. Postgres 백업 및 복구 E2E / 보존 정책 / 암호화 보안 검증
npx vitest run -c vitest.pg.config.mts tests/pg/backup_restore.test.ts
# -> 4 passed (15.38s, exit code 0)

# 3. src/server/backup 단위 테스트 (암복호화, 30일 날짜 경계, 변조 탐지, 매니페스트)
npx vitest run src/server/backup
# -> 7 passed (260ms, exit code 0)

# 4. 파일 200줄 미만 래칫 검사
node scripts/harness/line-guard.mjs
# -> 200줄 초과 파일 개수: 0 (PASS, exit code 0)

# 5. 클라이언트 시크릿 및 콘솔 보안 검사
node scripts/harness/client-secret-guard.mjs
# -> PASS (exit code 0)

# 6. 비소유(Non-owned) 디렉터리 무변경 검증
git diff --quiet HEAD -- db src/server/storage src/server/outbound
# -> PASS (exit code 0)
```

---

## 3. 산출물 크기 및 소요 시간 (시드 DB 기준 실측)

- **원본 DB 덤프 크기**: 약 215 KB (`pg_dump -Fc` 압축 커스텀 포맷)
- **암호화 산출물 크기**: 215 KB + 33 Bytes (헤더 4B + Version 1B + IV 12B + Tag 16B)
- **동봉 매니페스트 크기**: 약 360 Bytes (`<object_key>.manifest.json`, 평문 메타데이터, 개인정보·키 없음)
- **소요 시간**:
  - 덤프 + AES-256-GCM 암호화 + 로컬 스토어 업로드 + 매니페스트 동봉: **0.19초**
  - 다운로드 + 복호화 + `pg_restore` 복구: **0.35초**
  - 전체 E2E (DB 2개 생성 + 마이그레이션 + 시드 + 플랫폼 백업(회사ID 없음) + 테넌트 백업(회사ID 있음) + 복구 + 검증): **15.38초**

---

## 4. 보안 및 무결성 검증 요약

- **평문 디스크 보관 원천 차단**: 덤프 생성 시 디스크에 평문 파일을 기록하지 않고 메모리 스트림 파이프라인 상에서 즉시 `AES-256-GCM` 암호화.
- **평문 표식 유출 차단**: 암호화된 파일 바이트 스트림에 시드에 주입된 고유 카나리 문자열이 일체 존재하지 않음을 확인.
- **위변조 방어**: 단 1바이트의 변조가 발생하거나 다른 키로 복호화를 시도할 경우 GCM 인증 태그 불일치로 즉시 예외를 발생시키며 복구 중단.
- **비밀값 보호**: `BACKUP_ENCRYPTION_KEY`는 오직 환경변수로만 주입되며 소스코드, 커밋, 로그, 보고서에 일체 노출되지 않음.
- **테넌트 격리 보호 (2차 보정)**: 임의의 첫 번째 활성 회사에 플랫폼 백업 감사 기록을 바인딩하던 기본값을 완전 제거. 회사 ID 미지정 시 DB 테이블을 오염시키지 않고 매니페스트 JSON과 서버 로그로만 기록.

---

## 5. Open 항목

- **오픈 항목**:
  - `플랫폼 운영 기록 위치(시스템 테넌트 vs 회사 없는 플랫폼 테이블) — 다음 스키마 계약에서 결정`
- **조치 및 현황 (attempt 2)**:
  - 1차 시도에서 발견된 "첫 번째 활성 회사 기본값 자동 바인딩"을 완전히 **제거**.
  - `BACKUP_RECORD_COMPANY_ID` 환경변수 또는 옵션으로 회사 ID가 명시되지 않은 경우, `app.backup_run` 및 `app.restore_drill` 테이블에 행을 쓰지 않아 테넌트 간 격리 침해를 원천 차단.
  - 대신 백업 객체 옆에 매니페스트 JSON(`<object_key>.manifest.json`)을 동봉 저장하고 서버 로그에 상태·체크섬·크기·행 수를 기록.
  - 회사 ID가 명시된 경우에는 해당 테넌트 감사 기록으로 정상 등록.
  - 단위 및 통합 테스트를 통해 회사 ID 부재 시 `app.backup_run` 행 0개 유지 및 매니페스트 생성, 회사 ID 제공 시 해당 회사 기록을 완벽히 검증.
