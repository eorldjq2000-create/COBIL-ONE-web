# PGR58-PTL 완료 보고서

## 1. 변경된 파일 및 줄 수 (Owns)
| 파일 경로 | 줄 수 | 변경 구분 | 설명 |
|---|---|---|---|
| `src/app/api/v2/portal/invites/route.ts` | 32 | 수정 | POST에 `action: 'update', resourceType: 'party'`, GET에 `action: 'read', resourceType: 'party'` 추가 |
| `src/app/api/v2/portal/invites/[id]/revoke/route.ts` | 14 | 수정 | POST에 `action: 'update', resourceType: 'party'` 추가 |
| `src/app/api/v2/portal/settings/route.ts` | 12 | 신규 | PUT 라우트 (`action: 'update', resourceType: 'party'`, `requireMfa: true`, `portalSettingsSchema`) |
| `src/app/api/v2/portal/ledger/route.ts` | 20 | 수정 | handler 시작부 `getPortalShowLedger` 403 `PORTAL_LEDGER_HIDDEN` 가드 추가 |
| `src/server/portal/w4/settings.ts` | 38 | 신규 | `PORTAL_SHOW_LEDGER_KEY`, `getPortalShowLedger`, `setPortalShowLedger` 함수 (50줄 이하 규격 준수) |
| `src/server/portal/w4/principals.ts` | 75 | 수정 | `getPrincipalProfile` 반환에 `settings: { show_ledger }` 추가 |
| `src/server/portal/w4/types.ts` | 172 | 수정 | `PortalMeDto` 인터페이스에 `settings: { show_ledger: boolean }` 추가 |
| `src/server/portal/w4/schemas.ts` | 60 | 수정 | `portalSettingsSchema = z.object({ show_ledger: z.boolean() }).strict()` 추가 |
| `src/server/portal/w4/summary.ts` | 68 | 수정 | unposted 및 orphan open item 제외 로직 정합화 |
| `tests/pg/pgr58_portal_admin_guard.test.ts` | 197 | 신규 | G1~G4, S1~S5, O1 총 10개 검증 시나리오 (199줄 이하 규격 준수) |
| `REPORT_PGR58-PTL.md` | - | 신규 | 본 완료 보고서 |

## 2. §0 구현 전 실패 확인 (TDD 선행 검증)
구현 전 `tests/pg/pgr58_portal_admin_guard.test.ts` 구동 시 계획서에 명시된 8개 실패 시나리오 확인:
- **G1 읽기전용 초대 생성 거부**: 403 기대 -> 201 수신 (FAIL)
- **G3 읽기전용 취소 거부**: 403 기대 -> 201 수신 (FAIL)
- **S1 기본값**: `settings.show_ledger === true` 기대 -> `undefined` 수신 (FAIL)
- **S2 끄기**: `body.show_ledger === false` 기대 -> `undefined` 수신 (FAIL)
- **S3 다시 켜기**: `settings.show_ledger === true` 기대 -> `undefined` 수신 (FAIL)
- **S4 꺼지면 원장 차단**: 403 기대 -> 200 수신 (FAIL)
- **S5 읽기전용 설정 거부**: 403 기대 -> 200 수신 (FAIL)
- **O1 전표 없는 미결 제외**: 100000 기대 -> 140000 수신 (FAIL)
(G2, G4는 초기부터 PASS)

## 3. Verify 단계별 실행 결과 (전체 PASS, Exit 0)
1. **타입 검사 (`npx tsc --noEmit -p .`)**:
   - 결과: Exit 0 (에러 0건)
2. **PG 통합 테스트 (`npx vitest run -c vitest.pg.config.mts ...`)**:
   - `tests/pg/pgr58_portal_admin_guard.test.ts`: 10 passed (10)
     - G1 읽기전용 초대 생성 거부: PASS
     - G2 권한자 초대 생성: PASS
     - G3 읽기전용 취소 거부: PASS
     - G4 읽기전용 목록 허용: PASS
     - S1 기본값: PASS
     - S2 끄기: PASS
     - S3 다시 켜기: PASS
     - S4 꺼지면 원장 차단: PASS
     - S5 읽기전용 설정 거부: PASS
     - O1 전표 없는 미결 제외: PASS
   - `tests/pg/w4_u_invites.test.ts`: 8 passed (8)
   - `tests/pg/w4_u_http.test.ts`: 7 passed (7)
   - `tests/pg/w4_u_scope.test.ts`: 8 passed (8)
   - `tests/pg/w4_u_auth.test.ts`: 8 passed (8)
   - `tests/pg/w4_u_patch_me.test.ts`: 7 passed (7)
   - `tests/pg/pgr47_portal_ledger_statement.test.ts`: 4 passed (4)
   - `tests/pg/pgr48_portal_ledger_boundary.test.ts`: 3 passed (3)
   - `tests/pg/pgr50_portal_bundle.test.ts`: 4 passed (4)
   - `tests/pg/pgr55_portal_summary_posted.test.ts`: 4 passed (4)
   - 종합: **10 test files passed (10), 63 tests passed (63), 0 failed**
3. **코드 줄 수 래칫 (`node scripts/harness/line-guard.mjs`)**:
   - 결과: 200줄 초과 파일 0개 (기준선 0개, Exit 0)
4. **린트 검사 (`npm run lint`)**:
   - 결과: `[lint-flat] errors=0 warnings=220 max=220` (Exit 0)

## 4. 남은 막음 표
- **없음**

## 5. 금지 사항 준수 확인
- `src/server/http/defineRoute.ts:93-102` 수정 금지: **미수정 준수**
- `src/server/portal/w4/ledger.ts`, `src/components/portal/PortalContext.tsx` 수정 금지: **미수정 준수**
- 단언 삭제/완화/skip 없음: **준수**
- 기존 시험 및 픽스처 파일 미수정: **준수**
- owns 외 파일 변경 없음: **준수**
