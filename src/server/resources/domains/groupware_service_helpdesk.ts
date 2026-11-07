import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  noInput,
  nul,
  opt,
  text,
  ts,
  updateOf,
  uuid,
} from './groupware_service_fields';

// 도메인 지도 25절: 내부 헬프데스크 (티켓·댓글·배정·FAQ)
const helpdeskTicketCreate = z
  .object({
    ticket_no: text(100),
    requester_id: uuid(),
    subject: text(),
    priority: text(50),
    sla_due_at: nul(ts()),
    content: nul(text(10000)),
  })
  .strict();

const helpdeskCommentCreate = z
  .object({
    ticket_id: uuid(),
    author_id: uuid(),
    body: text(5000),
    is_internal: opt(z.boolean()),
  })
  .strict();

const helpdeskFaqCreate = z
  .object({
    question: text(),
    answer: text(),
  })
  .strict();

export const helpdeskResources: ResourceDef[] = [
  {
    name: 'helpdesk-tickets',
    table: 'helpdesk_ticket',
    resourceType: 'helpdesk_ticket',
    createSchema: helpdeskTicketCreate,
    updateSchema: updateOf(helpdeskTicketCreate, [
      'subject',
      'priority',
      'sla_due_at',
      'content',
    ]),
    listColumns: [
      'ticket_no',
      'requester_id',
      'subject',
      'content',
      'priority',
      'status',
      'sla_due_at',
      'created_at',
    ],
    filters: ['requester_id', 'priority', 'status'],
    initialStatus: 'OPEN',
    transitions: {
      OPEN: ['ASSIGNED'],
      ASSIGNED: ['IN_PROGRESS'],
      IN_PROGRESS: ['RESOLVED'],
      RESOLVED: ['CLOSED'],
    },
    editableStatuses: ['OPEN'],
    cancellable: true,
  },
  {
    // 댓글은 추가 전용. 0027 트리거가 부모 티켓을 잠그고 CLOSED 이후 생성을 막는다.
    name: 'helpdesk-comments',
    table: 'helpdesk_comment',
    resourceType: 'helpdesk_comment',
    createSchema: helpdeskCommentCreate,
    listColumns: ['ticket_id', 'author_id', 'body', 'is_internal', 'created_at'],
    filters: ['ticket_id', 'author_id'],
    cancellable: false,
  },
  {
    // 상위 helpdesk_ticket에 확정 상태(CLOSED)가 있고 배정 이력 성격 (규칙 ②·③)
    name: 'helpdesk-assignments',
    table: 'helpdesk_assignment',
    resourceType: 'helpdesk_assignment',
    readOnly: true,
    createSchema: noInput(),
    listColumns: [
      'ticket_id',
      'assignee_id',
      'assigned_at',
      'ended_at',
      'created_at',
    ],
    filters: ['ticket_id', 'assignee_id'],
    cancellable: false,
  },
  {
    name: 'helpdesk-faqs',
    table: 'helpdesk_faq',
    resourceType: 'helpdesk_faq',
    createSchema: helpdeskFaqCreate,
    updateSchema: updateOf(helpdeskFaqCreate, ['question', 'answer']),
    listColumns: ['question', 'answer', 'status', 'created_at'],
    filters: ['status'],
    initialStatus: 'DRAFT',
    cancellable: true,
  },
];
