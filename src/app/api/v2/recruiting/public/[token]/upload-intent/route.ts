import { publicRecruitingRoute } from '@/server/hr/w4/recruitingPublic';

const intent = publicRecruitingRoute('upload-intent');
export async function POST(req: Request, context: { params: Promise<{ token: string }> }) {
  await context.params;
  return intent(req, context);
}
