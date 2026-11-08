import { publicRecruitingRoute } from '@/server/hr/w4/recruitingPublic';

const submit = publicRecruitingRoute('submit');
export async function POST(req: Request, context: { params: Promise<{ token: string }> }) {
  await context.params;
  return submit(req, context);
}
