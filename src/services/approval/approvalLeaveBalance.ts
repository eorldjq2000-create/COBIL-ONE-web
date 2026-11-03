/** 연차 결재 최종 승인 전 잔여 시간을 트랜잭션 안에서 다시 계산한다(읽기만 — 쓰기 전에 호출해야 한다). */
export async function verifyLeaveBalanceInTransaction(
  t: FirebaseFirestore.Transaction,
  db: any,
  company_code: string,
  data: any,
  docRequester: string,
  currentDocId: string
) {
  const { computeLeaveGrants, addMonthsCivil, addDaysCivil } = await import('@/lib/hr/leaveEntitlement');
  const { countLeaveHours, resolveLeaveBucket } = await import('@/lib/hr/leaveTypes');
  const { toKstDateString } = await import('@/lib/kst');

  // Transactional reads - ALL t.get calls must precede any writes!
  const userRef = db.collection('Users').doc(docRequester);
  const hrRef = db.collection('Companies').doc(company_code).collection('Settings').doc('HR');
  const reqQuery = db.collection('Companies').doc(company_code).collection('LeaveRequests').where('uid', '==', docRequester);
  const adjQuery = db.collection('Companies').doc(company_code).collection('LeaveAdjustments').where('uid', '==', docRequester);

  const [userSnap, hrSnap, reqSnap, adjSnap] = (await Promise.all([
    t.get(userRef),
    t.get(hrRef),
    t.get(reqQuery),
    t.get(adjQuery),
  ])) as [any, any, any, any];

  const joinDate: string | null = userSnap.data()?.join_date || null;
  const policyMode = hrSnap.data()?.leave_policy?.mode || 'OFF';
  const asOf = data.start_date || toKstDateString();

  const grants = computeLeaveGrants({ joinDate, asOf, mode: policyMode });
  const monthlyGrants = grants.filter((g) => g.bucket === 'MONTHLY');
  const annualGrants = grants.filter((g) => g.bucket === 'ANNUAL');
  const allocMonthly = monthlyGrants.reduce((sum, g) => sum + g.days * 8, 0);
  const allocAnnual = annualGrants.reduce((sum, g) => sum + g.days * 8, 0);

  const monthlyStart = joinDate || null;
  const monthlyEnd = joinDate ? addDaysCivil(addMonthsCivil(joinDate, 12), -1) : null;

  let annualStart: string | null = null;
  let annualEnd: string | null = null;
  if (policyMode === 'OFF') {
    const yr = asOf.slice(0, 4);
    annualStart = `${yr}-01-01`;
    annualEnd = `${yr}-12-31`;
  } else if (annualGrants.length > 0) {
    annualStart = annualGrants[0].grantDate;
    annualEnd = annualGrants[0].expireDate;
  } else if (joinDate) {
    annualStart = addMonthsCivil(joinDate, 12);
    annualEnd = addDaysCivil(addMonthsCivil(joinDate, 24), -1);
  }

  let adjMonthly = 0;
  let adjAnnual = 0;
  adjSnap.forEach((doc: any) => {
    const adj = doc.data();
    const eff = adj.effective_date;
    if (adj.bucket === 'MONTHLY' && monthlyStart && monthlyEnd && eff >= monthlyStart && eff <= monthlyEnd) {
      adjMonthly += adj.hours || 0;
    } else if (adj.bucket === 'ANNUAL' && annualStart && annualEnd && eff >= annualStart && eff <= annualEnd) {
      adjAnnual += adj.hours || 0;
    }
  });

  let usedMonthly = 0;
  let usedAnnual = 0;
  reqSnap.forEach((doc: any) => {
    if (doc.id === currentDocId) return;
    const req = doc.data();
    if (req.status !== 'APPROVED') return;

    const bucket = req.leave_bucket || resolveLeaveBucket({
      type: req.type,
      joinDate,
      startDate: req.start_date,
      requestedHours: req.leave_hours,
    });
    if (!bucket) return;

    const hours = typeof req.leave_hours === 'number'
      ? req.leave_hours
      : countLeaveHours({ type: req.type, startDate: req.start_date, endDate: req.end_date });

    if (bucket === 'MONTHLY' && monthlyStart && monthlyEnd && req.start_date >= monthlyStart && req.start_date <= monthlyEnd) {
      usedMonthly += hours;
    } else if (bucket === 'ANNUAL' && annualStart && annualEnd && req.start_date >= annualStart && req.start_date <= annualEnd) {
      usedAnnual += hours;
    }
  });

  const monBal = allocMonthly + adjMonthly - usedMonthly;
  const annBal = allocAnnual + adjAnnual - usedAnnual;

  const targetBucket = data.leave_bucket;
  const currentBalance = targetBucket === 'MONTHLY' ? monBal : annBal;

  const reqHours = typeof data.leave_hours === 'number'
    ? data.leave_hours
    : countLeaveHours({
        type: data.type,
        startDate: data.start_date,
        endDate: data.end_date,
      });

  if (reqHours > currentBalance) {
    const err: any = new Error('잔여 부족으로 승인할 수 없습니다.');
    err.status = 409;
    throw err;
  }
}
