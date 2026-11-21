import { z } from 'zod';
import type { W4ModuleId } from '@/server/modules/catalog';
import type { BeforeTxContext, RouteContext } from '@/server/http/types';

export interface ResourceDef {
  name: string; // URL 이름, /^[a-z][a-z0-9-]{1,60}$/, 예 'parties'
  table: string; // app 스키마 테이블, 예 'party'
  resourceType: string; // can() 의 type, 예 'party'
  readOnly?: boolean; // 읽기 전용 자원(POST/PATCH/transition/cancel 차단)
  requireMfa?: boolean; // MFA(AAL2) 추가 인증 요구 여부
  hiddenColumns?: readonly string[]; // 응답 및 멱등 저장에서 항상 숨길 열 목록
  module?: W4ModuleId; // v2 모듈 판정용. resourceModuleMap 에 없는 자원(시험 등록 자원)만 쓴다
  createSchema: z.ZodObject<any>; // 생성 시 받는 열만, 키 = 열 이름
  updateSchema?: z.ZodObject<any>; // 없으면 수정 불가(405)
  listColumns: readonly string[]; // 목록 응답 열(id·status·row_version 은 자동 포함)
  filters?: readonly string[]; // ?열=값 으로 허용할 열(정확히 같음 비교만)
  documentType?: string; // 있으면 생성 시 document_no 를 next_document_no 로 채운다
  docDateColumn?: string; // documentType 이 있을 때 번호 연도 기준 열(없으면 오늘 KST)
  statusColumn?: string; // 기본 'status'
  initialStatus?: string; // 생성 시 넣을 상태(없으면 DB 기본값)
  transitions?: Record<string, readonly string[]>; // 현재 상태 → 허용 다음 상태
  editableStatuses?: readonly string[]; // 수정 허용 상태(없으면 initialStatus 만)
  cancellable?: boolean; // 취소 허용(cancelled_at/by/reason)
  cancelStatuses?: readonly string[]; // 있으면 범용 취소를 이 상태에서만 허용([] 이면 전용 경로만, PGR119)
  cancelSetsStatus?: boolean; // 범용 취소 때 상태 열도 'CANCELLED' 로 바꿈(상태 CHECK 에 CANCELLED 가 있는 표만)
  beforeInsert?: (
    row: Record<string, any>
  ) => Promise<Record<string, any>> | Record<string, any>;
  selfMemberColumn?: string; // 범용 생성 때 이 열을 요청자 회원 id(ctx.memberId)로 덮어씀(PGR138)
  createBlocked?: string; // 있으면 범용 생성(POST)을 인증 전에 405 CREATE_NOT_ALLOWED 와 이 문구로 막는다 — 전용 경로만(PGR165)
  beforeTransitionTx?: (ctx: BeforeTxContext, id: string) => Promise<void>; // 범용 전이 트랜잭션 전, 잠금 밖(외부 조회 데우기, PGR164)
  afterTransition?: (ctx: RouteContext, row: Record<string, any>, from: string, to: string) => Promise<void>; // 범용 전이 UPDATE 성공 뒤 같은 트랜잭션(PGR158)
  beforeCancel?: (ctx: RouteContext, id: string) => Promise<void>; // 범용 취소 UPDATE 앞, 같은 트랜잭션(PGR158)
}
