import { adminDb } from '@/lib/firebase-admin';

export interface CronRunMeta {
  bytes?: number | null;
  collections?: any;
  bucket_path?: string | null;
  [key: string]: any;
}

export function withCronRun<T extends (...args: any[]) => Promise<any> | any>(
  name: string,
  handler: T
): T {
  const wrapped = async (...args: Parameters<T>): Promise<ReturnType<T>> => {
    // If called via HTTP request and unauthorized, return handler directly
    const firstArg = args[0];
    if (firstArg && typeof firstArg === 'object' && 'headers' in firstArg) {
      const authHeader = firstArg.headers?.get?.('authorization');
      const cronSecret = process.env.CRON_SECRET;
      if (!cronSecret || !authHeader || !authHeader.includes(cronSecret)) {
        return await handler(...args);
      }
    }

    const startTime = Date.now();
    let runRef: any = null;

    try {
      if (adminDb && typeof adminDb.collection === 'function') {
        const colRef = adminDb.collection('CronRuns');
        if (colRef && typeof colRef.doc === 'function') {
          const docRef = colRef.doc(name);
          if (docRef && typeof docRef.collection === 'function') {
            const runsCol = docRef.collection('runs');
            if (runsCol && typeof runsCol.doc === 'function') {
              runRef = runsCol.doc();
              await runRef.set({
                name,
                run_id: runRef.id,
                started_at: new Date(),
              });
            }
          }
        }
      }
    } catch {
      // Spec: 기록 쓰기는 try/catch 로 감싸 본 작업에 영향 없음
    }

    let ok = false;
    let code: number | string | null = null;
    let processed: number | null = null;
    let meta: Record<string, any> | null = null;
    let handlerResult: any;
    let handlerError: any = null;

    try {
      handlerResult = await handler(...args);

      if (handlerResult && typeof handlerResult === 'object' && typeof handlerResult.status === 'number') {
        if (handlerResult.status === 401) {
          if (runRef && typeof runRef.delete === 'function') {
            runRef.delete().catch(() => {});
          }
          return handlerResult;
        }

        code = handlerResult.status;
        ok = handlerResult.status >= 200 && handlerResult.status < 300;

        try {
          if (typeof handlerResult.clone === 'function') {
            const body = await handlerResult.clone().json().catch(() => null);
            if (body && typeof body === 'object') {
              if (typeof body.processed === 'number') processed = body.processed;
              else if (typeof body.processedCount === 'number') processed = body.processedCount;
              else if (typeof body.count === 'number') processed = body.count;
            }
          }
        } catch {
          // ignore
        }
      } else {
        ok = true;
        code = 200;
        if (handlerResult && typeof handlerResult === 'object') {
          if (typeof handlerResult.processed === 'number') processed = handlerResult.processed;
          else if (typeof handlerResult.processedCount === 'number') processed = handlerResult.processedCount;
        }
      }
    } catch (err: any) {
      handlerError = err;
      ok = false;
      code = err?.status || err?.code || 500;
    }

    const durationMs = Date.now() - startTime;

    try {
      if (adminDb && typeof adminDb.collection === 'function') {
        const colRef = adminDb.collection('CronRuns');
        if (colRef && typeof colRef.doc === 'function') {
          const cronDocRef = colRef.doc(name);

          if (runRef && typeof runRef.set === 'function') {
            await runRef.set(
              {
                ended_at: new Date(),
                ms: durationMs,
                ok,
                ...(processed !== null ? { processed } : {}),
                ...(code !== null ? { code } : {}),
                ...(meta ? { meta } : {}),
              },
              { merge: true }
            );
          }

          if (cronDocRef && typeof cronDocRef.get === 'function') {
            const summarySnap = await cronDocRef.get().catch(() => null);
            const currentFailures = (summarySnap?.exists && summarySnap.data()?.consecutive_failures) || 0;
            const newConsecutiveFailures = ok ? 0 : currentFailures + 1;

            const summaryUpdate: Record<string, any> = {
              name,
              last_run_at: new Date(),
              last_ok: ok,
              consecutive_failures: newConsecutiveFailures,
              last_ms: durationMs,
              ...(processed !== null ? { last_processed: processed } : {}),
            };
            if (ok) {
              summaryUpdate.last_ok_at = new Date();
            }

            if (typeof cronDocRef.set === 'function') {
              await cronDocRef.set(summaryUpdate, { merge: true });
            }

            if (!ok && newConsecutiveFailures === 3) {
              console.error(`[ALERT] 크론 '${name}'이(가) 3회 연속 실패했습니다.`);
            }
          }
        }
      }
    } catch {
      // Spec: 기록 쓰기는 try/catch 로 감싸 본 작업에 영향 없음
    }

    if (handlerError) {
      throw handlerError;
    }

    return handlerResult;
  };

  return wrapped as T;
}
