import { NextRequest, NextResponse } from 'next/server';
import { guardInsuranceRequest } from '@/app/api/hr/insurance/insuranceGuard';
import { pickForm, type FilingAgency, type FilingKind } from '@/lib/hr/filing/forms';

export async function GET(req: NextRequest) {
  const guard = await guardInsuranceRequest(req);
  if (!guard.success) {
    return guard.response;
  }

  const url = new URL(req.url);
  const kind = url.searchParams.get('kind') as FilingKind | null;
  const agency = url.searchParams.get('agency') as FilingAgency | null;
  const yearStr = url.searchParams.get('year');

  if (!kind || !agency || !yearStr) {
    return NextResponse.json(
      { error: 'kind, agency, year 파라미터가 모두 필요합니다.', code: 'INVALID_INPUT' },
      { status: 400 }
    );
  }

  const year = parseInt(yearStr, 10);
  if (Number.isNaN(year)) {
    return NextResponse.json(
      { error: 'year는 유효한 숫자여야 합니다.', code: 'INVALID_INPUT' },
      { status: 400 }
    );
  }

  const formDef = pickForm(kind, agency, year);
  if (!formDef) {
    return NextResponse.json(
      { error: '해당 연도의 서식을 사용할 수 없습니다.', code: 'FORM_NOT_AVAILABLE' },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      form_id: formDef.id,
      form_version: formDef.version,
      kind: formDef.kind,
      agency: formDef.agency,
      validFromYear: formDef.validFromYear,
      validToYear: formDef.validToYear,
      verified: formDef.verified,
      supplement_fields: formDef.supplementFields,
      submit_guide: formDef.submit_guide,
      columns: formDef.columns,
      output: formDef.output,
    },
    { status: 200 }
  );
}
