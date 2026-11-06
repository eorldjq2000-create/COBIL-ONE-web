import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  noInput,
  nul,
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
    ]),
    listColumns: [
      'ticket_no',
      'requester_id',
      'subject',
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
    // 상위 helpdesk_ticket에 확정 상태(CLOSED)가 있어 하위 행은 readOnly (규칙 ②)
    name: 'helpdesk-comments',
    table: 'helpdesk_comment',
    resourceType: 'helpdesk_comment',
    readOnly: true,
    createSchema: noInput(),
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
