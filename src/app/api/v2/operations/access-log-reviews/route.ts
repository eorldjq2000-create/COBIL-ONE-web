import { defineRoute } from '@/server/http/defineRoute';
import {
  accessLogReviewSchema,
  createAccessLogReview,
} from '@/server/operations/w4/accessLogReview';

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'access_log',
  schema: accessLogReviewSchema,
  successStatus: 201,
  handler: createAccessLogReview,
});
