import { toast } from "sonner";
import { get, set } from "idb-keyval";
import { auth } from "@/lib/firebase";

export interface ApiPendingAction {
  id: string;
  apiRoute: string;
  apiMethod: "POST" | "PUT" | "DELETE";
  body: any;
  timestamp: number;
}

export async function processQueueFlush(): Promise<{ successCount: number; failedQueue: ApiPendingAction[] }> {
  const queue: ApiPendingAction[] | undefined = await get("cobil_api_offline_queue");
  if (!queue || queue.length === 0) return { successCount: 0, failedQueue: [] };

  let successCount = 0;
  const failedQueue: ApiPendingAction[] = [];

  for (const action of queue) {
    try {
      const token = await auth.currentUser?.getIdToken(true);
      if (!token) throw new Error("인증 토큰 갱신 불가");

      const res = await fetch(action.apiRoute, {
        method: action.apiMethod,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(action.body),
      });

      const data = await res.json();
      if (!res.ok || data.success === false) {
        console.error(`오프라인 큐 처리 실패 (${action.apiRoute}):`, data.error);
        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
          toast.error(`전표 처리 실패 (서버 거부): ${data.error}`);
        } else {
          failedQueue.push(action);
        }
      } else {
        successCount++;
      }
    } catch (e) {
      console.error("Flush 에러:", e);
      failedQueue.push(action);
    }
  }

  if (successCount > 0) {
    toast.success(`✅ 오프라인 대기열 ${successCount}건이 백그라운드에서 동기화 완료되었습니다.`);
  }

  await set("cobil_api_offline_queue", failedQueue);
  return { successCount, failedQueue };
}

export async function flushOfflineQueue(): Promise<{ successCount: number; failedQueue: ApiPendingAction[] }> {
  if (typeof window !== "undefined" && (navigator as any).locks) {
    let result: { successCount: number; failedQueue: ApiPendingAction[] } = { successCount: 0, failedQueue: [] };
    await (navigator as any).locks.request('cobil_api_sync_lock', async () => {
      result = await processQueueFlush();
    });
    return result;
  } else {
    return await processQueueFlush();
  }
}
