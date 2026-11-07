import { z } from 'zod';
import { DAY, dayStart, validDate } from './calcTime';

const dateSchema = z.string().refine(validDate, '실존하는 KST 날짜가 필요합니다');

export const rangeSchema = z.object({
  starts_on: dateSchema,
  ends_on: dateSchema,
  employee_id: z.string().uuid().optional(),
}).strict().refine(value => {
  if (!validDate(value.starts_on) || !validDate(value.ends_on)) return false;
  const days = (dayStart(value.ends_on) - dayStart(value.starts_on)) / DAY;
  return days >= 0 && days < 31;
}, '집계 기간은 1~31일이어야 합니다');

export const balanceSchema = z.object({
  employee_id: z.string().uuid(),
  leave_policy_id: z.string().uuid().optional(),
  as_of: dateSchema,
}).strict();

export type AttendanceRange = z.infer<typeof rangeSchema>;
export type BalanceQuery = z.infer<typeof balanceSchema>;
