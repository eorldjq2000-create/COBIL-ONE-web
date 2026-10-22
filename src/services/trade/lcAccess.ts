import { TradeDocError } from '@/lib/trade/tradeDocModel';
import { resolveTradeAccess, isTradeOpen, TradeAccess } from '@/lib/trade/tradeAccess';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

export const LC_ID_REGEX = /^[A-Za-z0-9_.~!*'()%-]{1,200}$/;

export function parseLcId(raw: unknown): string {
  if (
    typeof raw !== 'string' ||
    !LC_ID_REGEX.test(raw) ||
    raw === '.' ||
    raw === '..' ||
    (raw.startsWith('__') && raw.endsWith('__'))
  ) {
    throw new TradeDocError('LC_NOT_FOUND');
  }
  return raw;
}

export async function resolveLcActor(
  db: any,
  actor: { uid: string; userData: any },
  need: 'v' | 'sw'
): Promise<{ cc: string; access: TradeAccess; scope: 'ALL' | string[] }> {
  const cc = actor.userData?.company_code;
  if (!cc) throw new TradeDocError('UNAUTHORIZED');

  const access = await resolveTradeAccess(db, actor);
  if (need === 'v' && !access.v) throw new TradeDocError('FORBIDDEN');
  if (need === 'sw' && !access.sw) throw new TradeDocError('FORBIDDEN');

  const open = await isTradeOpen(db, cc);
  if (!open) throw new TradeDocError('NOT_OPEN');

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);

  return { cc, access, scope };
}

export function inScope(scope: 'ALL' | string[], data: Record<string, any>): boolean {
  if (scope === 'ALL') return true;
  return filterByScope([data], scope).length > 0;
}
