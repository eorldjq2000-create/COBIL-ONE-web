import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  date,
  noInput,
  nul,
  opt,
  text,
  ts,
  updateOf,
  uuid,
} from './groupware_service_fields';

// 도메인 지도 24절(1/2): 게시판·일정·회의·쪽지·협업업무.
const boardCreate = z
  .object({ code: text(), name: text(), visibility: text() })
  .strict();

const boardPostCreate = z
  .object({
    board_id: uuid(),
    author_id: uuid(),
    title: text(),
    body: text(),
    published_at: nul(ts()),
    is_pinned: opt(z.boolean()),
    is_global: opt(z.boolean()),
    author_rank: nul(text(50)),
  })
  .strict();

const calendarEventCreate = z
  .object({
    organizer_id: uuid(),
    title: text(),
    starts_at: ts(),
    ends_at: ts(),
    recurrence_rule: nul(text()),
    visibility: text(),
  })
  .strict();

const meetingCreate = z
  .object({
    calendar_event_id: nul(uuid()),
    title: text(),
    minutes: nul(text()),
  })
  .strict();

const threadCreate = z
  .object({ title: nul(text()), visibility: opt(text()) })
  .strict();

const messageCreate = z
  .object({
    thread_id: uuid(),
    sender_id: uuid(),
    body: text(),
    sent_at: opt(ts()),
    reply_to_id: nul(uuid()),
  })
  .strict();

const messageReadCreate = z
  .object({ message_id: uuid(), member_id: uuid(), read_at: opt(ts()) })
  .strict();

const taskCreate = z
  .object({
    title: text(),
    assignee_id: nul(uuid()),
    due_date: nul(date()),
  })
  .strict();

export const groupwareBoardResources: ResourceDef[] = [
  {
    name: 'boards',
    table: 'board',
    resourceType: 'board',
    createSchema: boardCreate,
    updateSchema: updateOf(boardCreate, ['name', 'visibility']),
    listColumns: ['code', 'name', 'visibility', 'status', 'created_at'],
    filters: ['code', 'status'],
    cancellable: true,
  },
  {
    name: 'board-posts',
    table: 'board_post',
    resourceType: 'board_post',
    createSchema: boardPostCreate,
    updateSchema: updateOf(boardPostCreate, ['title', 'body', 'is_pinned', 'is_global']),
    listColumns: [
      'board_id',
      'author_id',
      'title',
      'status',
      'is_pinned',
      'is_global',
      'author_rank',
      'published_at',
      'created_at',
    ],
    filters: ['board_id', 'status', 'is_pinned', 'is_global'],
    initialStatus: 'DRAFT',
    transitions: { DRAFT: ['PUBLISHED'], PUBLISHED: ['ARCHIVED'] },
    editableStatuses: ['DRAFT', 'PUBLISHED'],
    cancellable: true,
  },
  {
    name: 'calendar-events',
    table: 'calendar_event',
    resourceType: 'calendar_event',
    createSchema: calendarEventCreate,
    updateSchema: updateOf(calendarEventCreate, [
      'title',
      'starts_at',
      'ends_at',
      'recurrence_rule',
      'visibility',
    ]),
    listColumns: [
      'organizer_id',
      'title',
      'starts_at',
      'ends_at',
      'visibility',
      'status',
    ],
    filters: ['organizer_id', 'status'],
    editableStatuses: ['TENTATIVE'],
    cancellable: true,
  },
  {
    // calendar_event 상태에 CONFIRMED 가 있어 하위 행은 readOnly(범용 장치에 부모 상태 검사가 없다).
    name: 'calendar-participants',
    table: 'calendar_participant',
    resourceType: 'calendar_participant',
    readOnly: true,
    createSchema: noInput(),
    listColumns: ['calendar_event_id', 'member_id', 'response', 'created_at'],
    filters: ['calendar_event_id'],
    cancellable: false,
  },
  {
    name: 'meetings',
    table: 'meeting',
    resourceType: 'meeting',
    createSchema: meetingCreate,
    updateSchema: updateOf(meetingCreate, ['title', 'minutes']),
    listColumns: ['calendar_event_id', 'title', 'minutes', 'status', 'created_at'],
    filters: ['calendar_event_id', 'status'],
    initialStatus: 'SCHEDULED',
    transitions: { SCHEDULED: ['IN_PROGRESS'], IN_PROGRESS: ['FINALIZED'] },
    editableStatuses: ['SCHEDULED', 'IN_PROGRESS'],
    cancellable: false,
  },
  {
    name: 'message-threads',
    table: 'message_thread',
    resourceType: 'message_thread',
    createSchema: threadCreate,
    updateSchema: updateOf(threadCreate, ['title', 'visibility']),
    listColumns: ['title', 'visibility', 'created_at'],
    filters: ['visibility'],
    cancellable: true,
  },
  {
    name: 'messages',
    table: 'message',
    resourceType: 'message',
    createSchema: messageCreate,
    updateSchema: updateOf(messageCreate, ['body']),
    listColumns: ['thread_id', 'sender_id', 'body', 'sent_at', 'reply_to_id'],
    filters: ['thread_id', 'sender_id'],
    cancellable: true,
  },
  {
    name: 'message-reads',
    table: 'message_read',
    resourceType: 'message_read',
    createSchema: messageReadCreate,
    listColumns: ['message_id', 'member_id', 'read_at', 'created_at'],
    filters: ['message_id', 'member_id'],
    cancellable: true,
  },
  {
    name: 'collaboration-tasks',
    table: 'collaboration_task',
    resourceType: 'collaboration_task',
    createSchema: taskCreate,
    updateSchema: updateOf(taskCreate, ['title', 'assignee_id', 'due_date']),
    listColumns: ['title', 'assignee_id', 'due_date', 'status', 'created_at'],
    filters: ['assignee_id', 'status', 'due_date'],
    cancellable: true,
  },
];
