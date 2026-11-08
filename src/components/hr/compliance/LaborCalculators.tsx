'use client';

import HrPending from '../HrPending';

export default function LaborCalculators() {
  return <HrPending title="노무 계산" actions={['주 52시간 판정', '퇴직금 계산', '연차수당 계산']} />;
}
