import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, text, date, ts, int, json, big, numeric } from './subscription_ai_portal_zod';

// 29절 구독·결제 계열: 결제 무결성 규칙상 전부 readOnly(상태 변경은 PG 연동 묶음의 서버 전용 흐름).
const COMMON = ['branch_id', 'created_at', 'updated_at'] as const;

export const billingResources: ResourceDef[] = [
  {
    name: 'billing-accounts',
    table: 'billing_account',
    resourceType: 'billing_account',
    readOnly: true,
    requireMfa: true,
    hiddenColumns: ['billing_email_ciphertext'],
    createSchema: z.object({ tax_invoice_auto_start_on: date().optional().nullable() }).strict(),
    listColumns: ['tax_invoice_auto_start_on', 'status', ...COMMON],
    filters: ['status', 'tax_invoice_auto_start_on'],
  },
  {
    name: 'plan-versions',
    table: 'plan_version',
    resourceType: 'plan_version',
    readOnly: true,
    createSchema: z
      .object({
        plan_code: text(),
        version_no: int(),
        price_krw: big('nonneg'),
        features: json(),
        valid_from: date(),
        valid_to: date().optional().nullable(),
      })
      .strict(),
    listColumns: ['plan_code', 'version_no', 'price_krw', 'valid_from', 'valid_to', 'created_at'],
    filters: ['plan_code', 'valid_from'],
  },
  {
    name: 'subscriptions',
    table: 'subscription',
    resourceType: 'subscription',
    readOnly: true,
    createSchema: z
      .object({
        billing_account_id: uuid(),
        plan_version_id: uuid(),
        starts_on: date(),
        ends_on: date().optional().nullable(),
        external_subscription_key: text().optional().nullable(),
      })
      .strict(),
    listColumns: ['billing_account_id', 'plan_version_id', 'starts_on', 'ends_on', 'status', 'created_at'],
    filters: ['billing_account_id', 'plan_version_id', 'status', 'starts_on'],
    initialStatus: 'TRIAL',
    transitions: {
      TRIAL: ['ACTIVE'],
      ACTIVE: ['PAST_DUE'],
      PAST_DUE: ['SUSPENDED'],
      SUSPENDED: ['CANCELLED', 'EXPIRED'],
    },
    editableStatuses: ['TRIAL'],
  },
  {
    name: 'entitlements',
    table: 'entitlement',
    resourceType: 'entitlement',
    readOnly: true,
    createSchema: z
      .object({
        subscription_id: uuid(),
        feature_code: text(),
        limit_value: numeric(20, 4).optional().nullable(),
        valid_from: ts(),
        valid_to: ts().optional().nullable(),
      })
      .strict(),
    listColumns: ['subscription_id', 'feature_code', 'limit_value', 'valid_from', 'valid_to', 'created_at'],
    filters: ['subscription_id', 'feature_code', 'valid_from'],
  },
  {
    name: 'seat-assignments',
    table: 'seat_assignment',
    resourceType: 'seat_assignment',
    readOnly: true,
    createSchema: z
      .object({
        subscription_id: uuid(),
        member_id: uuid(),
        assigned_at: ts(),
        released_at: ts().optional().nullable(),
      })
      .strict(),
    listColumns: ['subscription_id', 'member_id', 'assigned_at', 'released_at', ...COMMON],
    filters: ['subscription_id', 'member_id', 'assigned_at'],
  },
  {
    name: 'subscription-invoices',
    table: 'subscription_invoice',
    resourceType: 'subscription_invoice',
    readOnly: true,
    createSchema: z
      .object({
        invoice_no: text(),
        subscription_id: uuid(),
        billing_period_start: date(),
        billing_period_end: date(),
        amount_krw: big(),
        tax_amount_krw: big(),
      })
      .strict(),
    listColumns: [
      'invoice_no', 'subscription_id', 'billing_period_start', 'billing_period_end',
      'amount_krw', 'tax_amount_krw', 'status', 'created_at',
    ],
    filters: ['subscription_id', 'status', 'billing_period_start'],
  },
];
