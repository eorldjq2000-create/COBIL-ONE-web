import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { branchScope, isCompanyWide } from '@/lib/branch/branchScope';
import { contractDisplayState } from '@/lib/sales/contracts/contractDisplay';
import { authorizeContract, contractError } from './_auth';
import { validateContractRequest } from '@/services/sales/salesContractLoad';
import { confirmContract } from '@/services/sales/salesContract';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeContract(req, 'V');
    if (auth instanceof NextResponse) return auth;

    const db = getAdminDb();
    const cc = auth.company_code;
    const todayKst = toKstDateString();

    const switchOn = await readBranchSwitch(db, cc);
    const contractsCol = db.collection('Companies').doc(cc).collection('SalesContracts');

    let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];

    if (switchOn && !isCompanyWide(auth.userData)) {
      const scope = branchScope(auth.userData, switchOn);
      if (Array.isArray(scope)) {
        if (scope.length === 0) {
          docs = [];
        } else {
          const chunks: string[][] = [];
          for (let i = 0; i < scope.length; i += 30) {
            chunks.push(scope.slice(i, i + 30));
          }
          const snaps = await Promise.all(
            chunks.map(chunk => contractsCol.where('branch_uid', 'in', chunk).get())
          );
          const docMap = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
          for (const s of snaps) {
            for (const d of s.docs) {
              docMap.set(d.id, d);
            }
          }
          const allDocs = Array.from(docMap.values());
          allDocs.sort((a, b) => {
            const caA = a.data().created_at;
            const caB = b.data().created_at;
            const tA = caA?.toMillis ? caA.toMillis() : (caA ? new Date(caA).getTime() : 0);
            const tB = caB?.toMillis ? caB.toMillis() : (caB ? new Date(caB).getTime() : 0);
            return tB - tA;
          });
          docs = allDocs.slice(0, 500);
        }
      } else {
        const snap = await contractsCol.orderBy('created_at', 'desc').limit(500).get();
        docs = snap.docs;
      }
    } else {
      const snap = await contractsCol.orderBy('created_at', 'desc').limit(500).get();
      docs = snap.docs;
    }

    const contracts = docs.map(doc => {
      const data = doc.data();
      const display = contractDisplayState(data as any, todayKst);
      return {
        id: doc.id,
        contract_no: data.contract_no || '',
        client: { name: data.client?.name || '' },
        valid_from: data.valid_from,
        valid_to: data.valid_to,
        status: data.status,
        signed_on: data.signed_on ?? null,
        line_count: Array.isArray(data.lines) ? data.lines.length : 0,
        quotation_no: data.quotation_no || '',
        display_state: display.state,
        days_left: display.days_left,
      };
    });

    return NextResponse.json({ contracts }, { status: 200 });
  } catch (error) {
    return contractError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const idempKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
    if (!idempKey || !/^[a-zA-Z0-9_-]{8,128}$/.test(idempKey)) {
      return NextResponse.json({
        error: 'Idempotency-Key 헤더가 필요합니다 (8~128자 영숫자·_-).',
        code: 'IDEMPOTENCY_KEY_REQUIRED',
      }, { status: 400 });
    }

    const auth = await authorizeContract(req, 'W');
    if (auth instanceof NextResponse) return auth;

    const body = await req.json().catch(() => null);
    const todayKst = toKstDateString();
    const validated = validateContractRequest(body, 'confirm', todayKst);

    const db = getAdminDb();
    const result = await confirmContract(db, auth, validated, idempKey, todayKst);

    return NextResponse.json({
      contract_id: result.contract_id,
      contract_no: result.contract_no,
      warnings: result.warnings,
    }, { status: result.status });
  } catch (error) {
    return contractError(error);
  }
}
