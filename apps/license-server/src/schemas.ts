import { z } from 'zod';

export const salesChannelSchema = z.enum([
  'SMARTSTORE',
  'COUPANG',
  'DIRECT_MALL',
  'B2B',
  'PROMO',
]);

export const loginSchema = z.object({
  userId: z.string().min(1).max(128),
  deviceFingerprint: z.string().min(1).max(256),
});

export const verifySchema = z.object({
  token: z.string().min(10).max(8192),
  deviceFingerprint: z.string().min(1).max(256).optional(),
});

export const trialSchema = z.object({
  userId: z.string().min(1).max(128),
  companyHint: z.string().min(1).max(128).optional(),
  deviceFingerprint: z.string().min(1).max(256).optional(),
});

export const activateSchema = z.object({
  userId: z.string().min(1).max(128),
  code: z.string().min(4).max(64),
  companyHint: z.string().min(1).max(128).optional(),
  deviceFingerprint: z.string().min(1).max(256).optional(),
});

export const transferSeatSchema = z.object({
  fromUserId: z.string().min(1).max(128),
  toUserId: z.string().min(1).max(128),
  reason: z.string().min(1).max(500),
  operatorId: z.string().min(1).max(128),
  companyHint: z.string().min(1).max(128).optional(),
});

export const batchCodesSchema = z.object({
  batchId: z.string().min(1).max(128),
  count: z.number().int().min(1).max(1000),
  salesChannel: salesChannelSchema,
  externalOrderId: z.string().min(1).max(128).optional(),
  memo: z.string().max(500).optional(),
  durationDays: z.number().int().min(1).max(3650).optional(),
});

export const revokeCodeSchema = z.object({
  code: z.string().min(4).max(64),
});

export const checkCodeSchema = z.object({
  code: z.string().min(4).max(64),
});

export const extendLicenseSchema = z.object({
  userId: z.string().min(1).max(128),
  days: z.number().int().min(1).max(3650),
});

export const resetDeviceSchema = z.object({
  userId: z.string().min(1).max(128),
});

export const adminSearchQuerySchema = z.object({
  salesChannel: salesChannelSchema.optional(),
  externalOrderId: z.string().min(1).max(128).optional(),
  userId: z.string().min(1).max(128).optional(),
  companyHint: z.string().min(1).max(128).optional(),
});
