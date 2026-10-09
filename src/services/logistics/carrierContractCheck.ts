import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import { selectIssuer, type GlobalKeys } from '@/lib/logistics/issue/issuer';

export interface CheckContractApprovalDeps {
  nowMs?: number;
  env?: {
    VERCEL_ENV?: 'production' | 'preview' | 'development';
    CARRIER_ENCRYPTION_SECRET?: string;
    [key: string]: unknown;
  };
  selectIssuerFn?: typeof selectIssuer;
}

export interface CheckContractApprovalResult {
  status: number;
  body: {
    approval: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
    approval_message?: string;
    checked_at?: string | null;
    mode?: string;
    error?: string;
  };
  cached?: boolean;
}

/**
 * P2: 계약 승인 상태 확인
 * 1. 계약 읽기
 * 2. approval_checked_at 60초 이내면 캐시 반환 (쓰기 0, 업체 호출 0)
 * 3. buildProviderContext 가 off 면 { mode: 'off' } (쓰기 0)
 * 4. issuer.checkContract(ctx) 트랜잭션 밖 호출
 * 5. 트랜잭션으로 다시 읽어 updated_at 일치 시만 갱신, 다르면 409 CONTRACT_CHANGED
 */
export async function checkContractApproval(
  db: { collection: (name: string) => any; runTransaction: (fn: any) => Promise<any> },
  actor: { uid: string; company_code: string },
  code: string,
  deps?: CheckContractApprovalDeps
): Promise<CheckContractApprovalResult> {
  const nowMs = deps?.nowMs ?? Date.now();
  const contractRef = db
    .collection('Companies')
    .doc(actor.company_code)
    .collection('CarrierContracts')
    .doc(code);

  const contractSnap = await contractRef.get();
  if (!contractSnap.exists) {
    return { status: 404, body: { error: 'CONTRACT_NOT_FOUND', approval: 'PENDING' } };
  }
  const contract = contractSnap.data();

  // 60초 캐시 검사
  if (contract.approval_checked_at) {
    const checkedAtMs = new Date(contract.approval_checked_at).getTime();
    if (!isNaN(checkedAtMs) && nowMs - checkedAtMs < 60000 && nowMs >= checkedAtMs) {
      return {
        status: 200,
        body: {
          approval: contract.approval,
          approval_message: contract.approval_message,
          checked_at: contract.approval_checked_at,
          mode: 'cached',
        },
        cached: true,
      };
    }
  }

  // 업체 컨텍스트 빌드
  const { mode, ctx } = await buildProviderContext(db, actor.company_code, contract, {
    env: deps?.env,
    nowMs,
  });

  if (mode === 'off' || !ctx) {
    return {
      status: 200,
      body: {
        mode: 'off',
        approval: contract.approval,
        approval_message: contract.approval_message,
        checked_at: contract.approval_checked_at,
      },
    };
  }

  const selectFn = deps?.selectIssuerFn ?? selectIssuer;
  const keys: GlobalKeys = {
    epost_service_key: ctx.contract.issuer === 'epost' ? ctx.serviceKey : undefined,
    goodsflow_api_key: ctx.contract.issuer === 'goodsflow' ? ctx.serviceKey : undefined,
  };
  const issuer = selectFn(ctx.mode, ctx.contract.issuer, keys);

  if (!issuer) {
    return {
      status: 200,
      body: {
        mode,
        approval: contract.approval,
        approval_message: '제공자 키가 등록되지 않았습니다.',
      },
    };
  }

  // 트랜잭션 밖에서 업체 승인 여부 조회 (실패·타임아웃은 200 기존값 및 쓰기 0)
  let vendorRes: { approval: 'APPROVED' | 'PENDING' | 'REJECTED'; message?: string };
  try {
    vendorRes = await issuer.checkContract(ctx);
  } catch {
    return {
      status: 200,
      body: {
        approval: contract.approval,
        approval_message: '확인 실패, 잠시 후 다시',
        checked_at: contract.approval_checked_at,
      },
    };
  }

  const finalMsg = (vendorRes.message || '').slice(0, 200);
  const checkedAtIso = new Date(nowMs).toISOString();

  let conflict = false;
  let notFound = false;

  await db.runTransaction(async (tx: any) => {
    const freshSnap = await tx.get(contractRef);
    if (!freshSnap.exists) {
      notFound = true;
      return;
    }
    const fresh = freshSnap.data();
    if (fresh.updated_at !== contract.updated_at) {
      conflict = true;
      return;
    }

    tx.update(contractRef, {
      approval: vendorRes.approval,
      approval_message: finalMsg,
      approval_checked_at: checkedAtIso,
      updated_at: checkedAtIso,
      updated_by: actor.uid,
    });
  });

  if (notFound) {
    return { status: 404, body: { error: 'CONTRACT_NOT_FOUND', approval: 'PENDING' } };
  }
  if (conflict) {
    return { status: 409, body: { error: 'CONTRACT_CHANGED', approval: contract.approval } };
  }

  return {
    status: 200,
    body: {
      approval: vendorRes.approval,
      approval_message: finalMsg,
      checked_at: checkedAtIso,
      mode: ctx.mode,
    },
  };
}
