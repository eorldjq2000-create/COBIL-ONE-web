import { publicRecruitingRoute } from '@/server/hr/w4/recruitingPublic';

const read = publicRecruitingRoute('read');
export async function GET(req: Request, context: { params: Promise<{ token: string }> }) {
  await context.params;
  return read(req, context);
}
