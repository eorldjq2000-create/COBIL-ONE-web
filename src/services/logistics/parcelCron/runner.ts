import type { StageContext, StageResult, StageFn } from './stageTypes';
import { runRecoverStage } from './recoverStage';
import { runRelookupStage } from './relookupStage';
import { runTrackingStage } from './trackingStage';
import { runCleanupStage } from './cleanupStage';

export interface ParcelCronBudgets {
  recover?: number;
  relookup?: number;
  tracking?: number;
  cleanup?: number;
}

export interface ParcelCronDeps {
  recoverStage?: StageFn;
  relookupStage?: StageFn;
  trackingStage?: StageFn;
  cleanupStage?: StageFn;
  budgets?: ParcelCronBudgets;
}

interface StageDefinition {
  name: string;
  defaultBudgetMs: number;
  defaultFn: StageFn;
  depKey: keyof Omit<ParcelCronDeps, 'budgets'>;
  budgetKey: keyof ParcelCronBudgets;
}

const STAGE_DEFS: StageDefinition[] = [
  { name: 'recover', defaultBudgetMs: 12000, defaultFn: runRecoverStage, depKey: 'recoverStage', budgetKey: 'recover' },
  { name: 'relookup', defaultBudgetMs: 6000, defaultFn: runRelookupStage, depKey: 'relookupStage', budgetKey: 'relookup' },
  { name: 'tracking', defaultBudgetMs: 12000, defaultFn: runTrackingStage, depKey: 'trackingStage', budgetKey: 'tracking' },
  { name: 'cleanup', defaultBudgetMs: 4000, defaultFn: runCleanupStage, depKey: 'cleanupStage', budgetKey: 'cleanup' },
];

export async function runParcelCron(
  db: any,
  nowMs: number = Date.now(),
  deps?: ParcelCronDeps
): Promise<{ stages: StageResult[] }> {
  const stages: StageResult[] = [];

  for (const def of STAGE_DEFS) {
    const budgetMs = deps?.budgets?.[def.budgetKey] ?? def.defaultBudgetMs;
    const stageFn = deps?.[def.depKey] ?? def.defaultFn;
    const startWallClock = Date.now();
    const deadlineMs = startWallClock + budgetMs;

    const ctx: StageContext = {
      db,
      nowMs,
      deadlineMs,
      budgetMs,
    };

    let timer: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<StageResult>((resolve) => {
      timer = setTimeout(() => {
        resolve({
          stage: def.name,
          ok: false,
          processed: 0,
          skipped: 0,
          code: 'TIMEOUT',
        });
      }, budgetMs);
    });

    try {
      const executePromise = (async () => {
        try {
          return await stageFn(ctx);
        } catch (err: any) {
          return {
            stage: def.name,
            ok: false,
            processed: 0,
            skipped: 0,
            code: err?.code || 'STAGE_ERROR',
          };
        }
      })();

      const stageResult = await Promise.race([executePromise, timeoutPromise]);
      stages.push(stageResult);
    } catch (err: any) {
      stages.push({
        stage: def.name,
        ok: false,
        processed: 0,
        skipped: 0,
        code: err?.code || 'STAGE_ERROR',
      });
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  return { stages };
}
