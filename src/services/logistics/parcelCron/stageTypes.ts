export interface StageContext {
  db: any;
  nowMs: number;
  deadlineMs: number;
  budgetMs: number;
}

export interface StageResult {
  stage: string;
  ok: boolean;
  processed: number;
  skipped: number;
  code?: string;
}

export type StageFn = (ctx: StageContext) => Promise<StageResult>;

export type ItemTimeoutResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: 'TIMEOUT' };

export async function withItemTimeout<T>(
  promise: Promise<T>,
  remainingMs: number
): Promise<ItemTimeoutResult<T>> {
  if (remainingMs <= 0) {
    return { ok: false, code: 'TIMEOUT' };
  }

  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<ItemTimeoutResult<T>>((resolve) => {
    timer = setTimeout(() => {
      resolve({ ok: false, code: 'TIMEOUT' });
    }, remainingMs);
  });

  try {
    const res = await Promise.race([
      promise.then((val) => ({ ok: true as const, value: val })),
      timeoutPromise,
    ]);
    return res;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
