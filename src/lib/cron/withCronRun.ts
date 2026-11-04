import { isAuthorizedCron } from '@/lib/cronAuth';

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
    // If called via HTTP Request and unauthorized, bypass DB logging completely
    const firstArg = args[0];
    if (firstArg && typeof firstArg === 'object' && 'headers' in firstArg) {
      if (!isAuthorizedCron(firstArg as Request)) {
        return await handler(...args);
      }
    }

    const startTime = Date.now();
    let db: any = null;
    let runRef: any = null;

    try {
      const { getAdminDb } = await import('@/lib/firebase-admin');
      db = getAdminDb();
      if (db && typeof db.collection === 'function') {
        const colRef = db.collection('CronRuns');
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
              else if (typeof body.purgedCount === 'number') processed = body.purgedCount;
              else if (typeof body.purged === 'number') processed = body.purged;
              else if (typeof body.deletedCount === 'number') processed = body.deletedCount;
              else if (typeof body.count === 'number') processed = body.count;
              else if (typeof body.checked === 'number') processed = body.checked;

              if (body.meta && typeof body.meta === 'object') {
                meta = body.meta;
              } else if (
                body.bytes !== undefined ||
                body.collections !== undefined ||
                body.bucket_path !== undefined ||
                body.outputUriPrefix !== undefined
              ) {
                meta = {
                  bytes: body.bytes ?? null,
                  collections: body.collections ?? null,
                  bucket_path: body.bucket_path ?? body.outputUriPrefix ?? null,
                };
              }
            }
          }
        } catch {
          // ignore parsing error
        }
      } else {
        ok = true;
        code = 200;
        if (handlerResult && typeof handlerResult === 'object') {
          if (typeof handlerResult.processed === 'number') processed = handlerResult.processed;
          else if (typeof handlerResult.processedCount === 'number') processed = handlerResult.processedCount;
          else if (typeof handlerResult.count === 'number') processed = handlerResult.count;
          if (handlerResult.meta && typeof handlerResult.meta === 'object') meta = handlerResult.meta;
        }
      }
    } catch (err: any) {
      handlerError = err;
      ok = false;
      code = err?.status || err?.code || 500;
    }

    const durationMs = Date.now() - startTime;

    try {
      if (db && typeof db.collection === 'function') {
        const colRef = db.collection('CronRuns');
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
              try {
                const { sendSecurityAlert } = await import('@/utils/alertWebhook');
                await sendSecurityAlert(
                  `크론 '${name}'이(가) 3회 연속 실패했습니다.`,
                  { action: 'cron_consecutive_failure', reqUrl: `/api/cron/${name}` }
                );
              } catch {
                // ignore alert error
              }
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
