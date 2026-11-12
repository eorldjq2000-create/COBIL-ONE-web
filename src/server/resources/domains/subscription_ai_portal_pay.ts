import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, text, ts, int, big, numeric } from './subscription_ai_portal_zod';

// 29절 결제·환불·쿠폰·토큰 계열: 전부 readOnly(요금·한도·쿠폰 사용 수를 범용 API 로 바꾸지 못하게 한다).
export const payResources: ResourceDef[] = [
  {
    name: 'payments',
    table: 'payment',
    resourceType: 'payment',
    readOnly: true,
    hiddenColumns: ['quote_snapshot'],
    createSchema: z
      .object({
        subscription_invoice_id: uuid().optional().nullable(),
        provider: text(),
        provider_payment_id: text(),
        amount_krw: big('pos'),
        paid_at: ts().optional().nullable(),
      })
      .strict(),
    listColumns: [
      'subscription_invoice_id', 'provider', 'provider_payment_id', 'amount_krw',
      'paid_at', 'status', 'created_at',
    ],
    filters: ['subscription_invoice_id', 'status', 'paid_at'],
    initialStatus: 'PENDING',
    transitions: {
      PENDING: ['PAID', 'FAILED'],
      PAID: ['PARTIALLY_REFUNDED', 'REFUNDED'],
      FAILED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
    },
    editableStatuses: ['PENDING'],
  },
  {
    name: 'refunds',
    table: 'refund',
    resourceType: 'refund',
    readOnly: true,
    createSchema: z
      .object({
        payment_id: uuid(),
        provider_refund_id: text().optional().nullable(),
        amount_krw: big('pos'),
        reason: text(),
      })
      .strict(),
    listColumns: ['payment_id', 'provider_refund_id', 'amount_krw', 'reason', 'status', 'created_at'],
    filters: ['payment_id', 'status'],
    hiddenColumns: ['token_qty'],
  },
  {
    name: 'token-ledgers',
    table: 'token_ledger',
    resourceType: 'token_ledger',
    readOnly: true,
    createSchema: z
      .object({
        event_type: text(),
        amount: big('nonzero'),
        source_type: text(),
        source_id: uuid(),
        reversal_of_id: uuid().optional().nullable(),
        idempotency_key: text(),
        occurred_at: ts().optional(),
      })
      .strict(),
    listColumns: [
      'event_type', 'amount', 'source_type', 'source_id', 'reversal_of_id',
      'idempotency_key', 'occurred_at',
    ],
    filters: ['source_id', 'event_type', 'occurred_at'],
  },
  {
    name: 'coupons',
    table: 'coupon',
    resourceType: 'coupon',
    readOnly: true,
    createSchema: z
      .object({
        code: text(),
        name: text(),
        discount_type: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']),
        discount_amount_krw: big('nonneg').optional(),
        discount_rate: numeric(5, 2, false)
          .refine((v) => Number(v) <= 100, '100 이하여야 합니다')
          .optional(),
        valid_from: ts(),
        valid_to: ts(),
        max_uses: int(1).optional().nullable(),
        current_uses: int(0).optional(),
      })
      .strict(),
    listColumns: [
      'code', 'name', 'discount_type', 'discount_amount_krw', 'discount_rate',
      'valid_from', 'valid_to', 'max_uses', 'current_uses',
    ],
    filters: ['code', 'status', 'valid_from'],
  },
  {
    name: 'coupon-redemptions',
    table: 'coupon_redemption',
    resourceType: 'coupon_redemption',
    readOnly: true,
    createSchema: z
      .object({
        coupon_id: uuid(),
        party_id: uuid().optional().nullable(),
        subscription_invoice_id: uuid(),
        redeemed_at: ts().optional(),
        discount_applied_krw: big('nonneg'),
      })
      .strict(),
    listColumns: [
      'coupon_id', 'party_id', 'subscription_invoice_id', 'redeemed_at',
      'discount_applied_krw', 'created_at',
    ],
    filters: ['coupon_id', 'subscription_invoice_id', 'redeemed_at'],
  },
  {
    name: 'token-holds',
    table: 'token_hold',
    resourceType: 'token_hold',
    readOnly: true,
    createSchema: z
      .object({
        member_id: uuid(),
        purpose: text(),
        amount: big('pos'),
        held_at: ts().optional(),
        released_at: ts().optional().nullable(),
      })
      .strict(),
    listColumns: ['member_id', 'purpose', 'amount', 'status', 'held_at', 'released_at'],
    filters: ['member_id', 'status', 'held_at'],
    initialStatus: 'HELD',
    transitions: { HELD: ['COMMITTED', 'RELEASED'] },
    editableStatuses: ['HELD'],
  },
  {
    name: 'token-refund-requests',
    table: 'token_refund_request',
    resourceType: 'token_refund_request',
    readOnly: true,
    documentType: 'TRF',
    createSchema: z
      .object({
        requested_by: uuid(),
        amount: big('pos'),
        reason: text(),
        reviewed_at: ts().optional().nullable(),
        reviewed_by: uuid().optional().nullable(),
      })
      .strict(),
    listColumns: [
      'document_no', 'requested_by', 'amount', 'reason', 'status', 'reviewed_at', 'reviewed_by',
    ],
    filters: ['document_no', 'requested_by', 'status'],
    initialStatus: 'REQUESTED',
    transitions: {
      REQUESTED: ['APPROVED', 'REJECTED'],
      APPROVED: ['PROCESSED'],
      REJECTED: ['PROCESSED'],
    },
    editableStatuses: ['REQUESTED'],
  },
];
