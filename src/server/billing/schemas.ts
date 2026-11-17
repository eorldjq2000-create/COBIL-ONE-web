import { z } from 'zod';
import { MODULE_IDS } from '@/lib/subscription/moduleCatalog';

export const quoteInputSchema = z
  .object({
    planVersionId: z.string().uuid('유효한 UUID 형식이어야 합니다'),
    seats: z.number().int('정수여야 합니다').min(1, '좌석 수는 1 이상이어야 합니다'),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다'),
    endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다'),
    modules: z.array(z.enum(MODULE_IDS as unknown as [string, ...string[]])).min(1).max(8).optional(),
    prorate: z.boolean().optional(),
    couponCode: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/).optional(),
    addons: z.object({ addon_hometax: z.literal(1).optional(), addon_bank: z.number().int().min(1).max(50).optional() }).strict().optional(),
    extraSeats: z.number().int().min(1).max(500).optional(),
  })
  .strict()
  .refine((data) => data.startsOn <= data.endsOn, {
    message: '시작일은 종료일보다 이전이거나 같아야 합니다',
    path: ['endsOn'],
  });

export const assignSeatInputSchema = z
  .object({
    subscriptionId: z.string().uuid('유효한 구독 UUID 형식이어야 합니다'),
    memberId: z.string().uuid('유효한 멤버 UUID 형식이어야 합니다'),
  })
  .strict();

export const releaseSeatInputSchema = z
  .object({
    seatAssignmentId: z.string().uuid('유효한 좌석 할당 UUID 형식이어야 합니다'),
  })
  .strict();

export const moduleQuoteInputSchema = z
  .object({
    modules: z.string().regex(/^[a-z_]{1,40}(,[a-z_]{1,40}){0,9}$/),
  })
  .strict();
