import { toast } from "sonner";
import { PendingAction, APP_SCHEMA_VERSION } from "./types";
import { resolveResourceMapping, filterAllowedFields } from "./resourceMap";
import { saveQueueForScope, loadQueueForScope } from "./queueStore";
import { normalizeUuid, isValidUuid } from "./sessionScope";

export const processEnqueue = async (
  action: Omit<PendingAction, "id" | "timestamp">,
  pendingQueue: PendingAction[],
  setPendingQueue: (q: PendingAction[]) => void,
  currentScope?: { authUserId?: string | null; companyId?: string | null; branchId?: string | null }
) => {
  // 🚀 [W4 X-S] readOnly 자원은 큐에 쓰지 않는다
  const mapping = resolveResourceMapping(action as any);
  if (!mapping) {
    toast.error(`🚨 지원하지 않는 자원(${action.collectionName})은 오프라인 큐에 등록할 수 없습니다.`);
    const err: any = new Error(`READONLY_OR_UNSUPPORTED_RESOURCE: ${action.collectionName}`);
    err.code = "UNSUPPORTED_RESOURCE";
    throw err;
  }

  // 🚀 [W4 X-S] 지원하지 않는 필드가 포함되어 있는지 선제 검증
  const allowedFields = action.type === "UPDATE" ? (mapping.updateFields || []) : mapping.createFields;
  try {
    filterAllowedFields(action.data, allowedFields, { strict: true });
  } catch (fieldErr: any) {
    toast.error("🚨 지원하지 않는 입력 필드가 포함되어 있습니다.");
    throw fieldErr;
  }

  // 🚀 [Phase 10.0 - 2. Quota & Base64 방어]
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const payloadStr = JSON.stringify(action.data);
    if (payloadStr.length > 1024 * 1024) {
      toast.error("🚨 오프라인 상태에서는 대용량 데이터를 첨부할 수 없습니다.");
      return;
    }
  }

  // 🚀 [Phase 7] Base64 이미지 압축
  let compressedFiles: { keyPath: string; base64: string }[] = [];
  if ((action as any).filesToCompress && Array.isArray((action as any).filesToCompress)) {
    compressedFiles = await Promise.all(
      (action as any).filesToCompress.map(async (fObj: { keyPath: string; file: File }) => {
        if (!fObj.file.type.startsWith("image/")) {
          const b64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(fObj.file);
          });
          return { keyPath: fObj.keyPath, base64: b64 };
        }

        const b64 = await new Promise<string>((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement("canvas");
            let w = img.width;
            let h = img.height;
            const MAX_DIM = 1920;
            if (w > MAX_DIM || h > MAX_DIM) {
              if (w > h) { h = Math.round(h * (MAX_DIM / w)); w = MAX_DIM; }
              else { w = Math.round(w * (MAX_DIM / h)); h = MAX_DIM; }
            }
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx?.drawImage(img, 0, 0, w, h);
            let dataUrl = canvas.toDataURL("image/webp", 0.7);
            if (dataUrl.length > 6.5 * 1024 * 1024) {
              dataUrl = canvas.toDataURL("image/webp", 0.4);
            }
            resolve(dataUrl);
          };
          img.onerror = reject;
          img.src = URL.createObjectURL(fObj.file);
        });
        return { keyPath: fObj.keyPath, base64: b64 };
      })
    );
  }

  const initialKey = (action as any).idempotency_key || (action as any).id || crypto.randomUUID();
  const authUserId = normalizeUuid(action.authUserId || currentScope?.authUserId);
  const companyId = normalizeUuid(action.companyId || currentScope?.companyId);
  const branchId = normalizeUuid(action.branchId || currentScope?.branchId);

  const item: PendingAction = {
    ...action,
    id: initialKey,
    idempotency_key: initialKey,
    row_version: (action as any).row_version ?? (action as any).data?.row_version,
    timestamp: Date.now(),
    app_schema_version: APP_SCHEMA_VERSION,
    offline_files: compressedFiles,
    retryCount: 0,
    conflict: false,
    authUserId: authUserId || undefined,
    companyId: companyId || undefined,
    branchId: branchId || undefined,
  };

  const currentLatest = await loadQueueForScope(authUserId, companyId);
  const updated = [...currentLatest, item];

  try {
    if (typeof window !== "undefined") {
      await saveQueueForScope(authUserId, companyId, updated);
      setPendingQueue(updated);
      window.dispatchEvent(new Event("offline_queue_updated"));
    }
    toast.info("📱 인터넷 미연결: 액션이 로컬 보관함에 안전하게 저장되었습니다.");
  } catch (e: any) {
    if (e.name === "QuotaExceededError") {
      toast.error("🔥 기기 저장 공간이 가득 찼습니다! 온라인 상태에서 동기화해주세요.");
    } else {
      console.error("큐 저장 에러", e);
    }
    throw e;
  }
};
