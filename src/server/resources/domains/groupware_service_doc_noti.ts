import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  int32,
  noInput,
  nul,
  opt,
  text,
  ts,
  updateOf,
  uuid,
} from './groupware_service_fields';

// 도메인 지도 24절(2/2): 전자문서함·알림·기기토큰.
const docFolderCreate = z
  .object({
    parent_id: nul(uuid()),
    folder_name: text(),
    folder_path: text(),
  })
  .strict();

const docDocumentCreate = z
  .object({
    folder_id: uuid(),
    title: text(),
    current_version: opt(int32()),
  })
  .strict();

const notificationInboxCreate = z
  .object({
    recipient_member_id: uuid(),
    title: text(),
    body: text(),
    action_url: nul(text()),
    notification_type: opt(text()),
    priority: opt(text()),
    is_read: opt(z.boolean()),
    read_at: nul(ts()),
    occurred_at: opt(ts()),
  })
  .strict();

const deviceTokenCreate = z
  .object({
    member_id: uuid(),
    device_type: z.enum(['ANDROID', 'IOS', 'WEB']),
    token: text(),
    endpoint_arn: nul(text()),
    last_seen_at: opt(ts()),
  })
  .strict();

const systemNoticeCreate = z
  .object({
    title: text(),
    body: text(10000),
    starts_at: opt(ts()),
    ends_at: nul(ts()),
    severity: opt(z.enum(['INFO', 'WARN', 'CRITICAL'])),
  })
  .strict();

export const groupwareDocNotiResources: ResourceDef[] = [
  {
    name: 'doc-folders',
    table: 'doc_folder',
    resourceType: 'doc_folder',
    createSchema: docFolderCreate,
    updateSchema: updateOf(docFolderCreate, [
      'parent_id',
      'folder_name',
      'folder_path',
    ]),
    listColumns: [
      'parent_id',
      'folder_name',
      'folder_path',
      'status',
      'created_at',
    ],
    filters: ['parent_id', 'status'],
    cancellable: true,
  },
  {
    name: 'doc-documents',
    table: 'doc_document',
    resourceType: 'doc_document',
    createSchema: docDocumentCreate,
    updateSchema: updateOf(docDocumentCreate, [
      'folder_id',
      'title',
      'current_version',
    ]),
    listColumns: [
      'folder_id',
      'document_no',
      'title',
      'current_version',
      'status',
      'created_at',
    ],
    filters: ['folder_id', 'status'],
    documentType: 'DOC',
    initialStatus: 'ACTIVE',
    transitions: { DRAFT: ['ACTIVE'], ACTIVE: ['ARCHIVED'] },
    editableStatuses: ['ACTIVE'],
    cancellable: true,
  },
  {
    // 전자문서 버전은 추가 전용 이력이며 R2 객체와 연결(규칙 ③)
    name: 'doc-versions',
    table: 'doc_version',
    resourceType: 'doc_version',
    readOnly: true,
    createSchema: noInput(),
    listColumns: [
      'document_id',
      'version_no',
      'file_object_id',
      'change_summary',
      'created_at',
    ],
    filters: ['document_id'],
    cancellable: false,
  },
  {
    name: 'notification-inboxes',
    table: 'notification_inbox',
    resourceType: 'notification_inbox',
    createSchema: notificationInboxCreate,
    updateSchema: updateOf(notificationInboxCreate, [
      'action_url',
      'is_read',
      'read_at',
    ]),
    listColumns: [
      'recipient_member_id',
      'title',
      'body',
      'notification_type',
      'priority',
      'is_read',
      'occurred_at',
    ],
    filters: ['recipient_member_id', 'is_read', 'priority'],
    cancellable: true,
  },
  {
    name: 'device-tokens',
    table: 'device_token',
    resourceType: 'device_token',
    requireMfa: true,
    hiddenColumns: ['token'],
    createSchema: deviceTokenCreate,
    updateSchema: updateOf(deviceTokenCreate, [
      'endpoint_arn',
      'last_seen_at',
    ]),
    listColumns: [
      'member_id',
      'device_type',
      'status',
      'last_seen_at',
      'created_at',
    ],
    filters: ['member_id', 'device_type', 'status'],
    initialStatus: 'ACTIVE',
    cancellable: true,
  },
  {
    name: 'system-notices',
    table: 'system_notice',
    resourceType: 'system_notice',
    createSchema: systemNoticeCreate,
    updateSchema: updateOf(systemNoticeCreate, ['title', 'body', 'starts_at', 'ends_at', 'severity']),
    listColumns: ['title', 'body', 'severity', 'starts_at', 'ends_at', 'status', 'created_at'],
    filters: ['severity', 'status'],
    initialStatus: 'ACTIVE',
    cancellable: true,
  },
];
