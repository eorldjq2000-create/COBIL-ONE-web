import { toast } from "sonner";
import { set } from "idb-keyval";
import { PendingAction, APP_SCHEMA_VERSION } from "./types";

export const processEnqueue = async (
  action: Omit<PendingAction, "id" | "timestamp">,
  pendingQueue: PendingAction[],
  setPendingQueue: (q: PendingAction[]) => void
) => {
  // 🚀 [Phase 10.0 - 2. Quota & Base64 방어]
  if (!navigator.onLine) {
    const payloadStr = JSON.stringify(action.data);
    if (payloadStr.length > 1024 * 1024) { // 1MB 초과 시 차단
      toast.error("🚨 오프라인 상태에서는 사진 등 대용량 파일을 첨부할 수 없습니다.");
      return;
    }
  }

  // 🚀 [Phase 7] Base64 이미지 강제 압축 (5MB 제한 & Canvas Resize)
  let compressedFiles: { keyPath: string, base64: string }[] = [];
  if ((action as any).filesToCompress && Array.isArray((action as any).filesToCompress)) {
    compressedFiles = await Promise.all((action as any).filesToCompress.map(async (fObj: {keyPath: string, file: File}) => {
      if (!fObj.file.type.startsWith('image/')) {
        // 이미지가 아니면 단순 Base64 변환 (용량 초과 위험)
        const b64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(fObj.file);
        });
        return { keyPath: fObj.keyPath, base64: b64 };
      }
      
      // 이미지 Canvas WebP 압축
      const b64 = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
           const canvas = document.createElement('canvas');
           let w = img.width;
           let h = img.height;
           const MAX_DIM = 1920;
           if (w > MAX_DIM || h > MAX_DIM) {
             if (w > h) { h = Math.round(h * (MAX_DIM/w)); w = MAX_DIM; }
             else { w = Math.round(w * (MAX_DIM/h)); h = MAX_DIM; }
           }
           canvas.width = w; canvas.height = h;
           const ctx = canvas.getContext('2d');
           ctx?.drawImage(img, 0, 0, w, h);
           // WebP로 용량 최적화 (Quality 0.7)
           let dataUrl = canvas.toDataURL('image/webp', 0.7);
           
           // 5MB(Base64 인코딩 고려 약 6.5MB 문자열 길이) 제한 방어
           if (dataUrl.length > 6.5 * 1024 * 1024) {
             dataUrl = canvas.toDataURL('image/webp', 0.4); // 더 강한 압축
           }
           resolve(dataUrl);
        };
        img.onerror = reject;
        img.src = URL.createObjectURL(fObj.file);
      });
      return { keyPath: fObj.keyPath, base64: b64 };
    }));
  }

  const initialKey = (action as any).idempotency_key || (action as any).id || crypto.randomUUID();
  const item: PendingAction = {
    ...action,
    id: initialKey,
    idempotency_key: initialKey, // 🚀 [PGR9-K7] 처음 만든 Idempotency-Key를 영구 보존
    row_version: (action as any).row_version ?? (action as any).data?.row_version,
    timestamp: Date.now(),
    app_schema_version: APP_SCHEMA_VERSION, // 🚀 [Phase 11.0] 버전 각인
    offline_files: compressedFiles,
    retryCount: 0, // 🚀 초기 카운트 설정
    conflict: false,
  };

  const updated = [...pendingQueue, item];
  
  try {
    if (typeof window !== "undefined") {
      await set("cobil_offline_sync_queue", updated);
      setPendingQueue(updated);
      window.dispatchEvent(new Event('offline_queue_updated'));
    }
    toast.info("📱 인터넷 미연결: 액션이 로컬 보관함에 안전하게 저장되었습니다.");
  } catch (e: any) {
    // 🚀 [Phase 10.0 - 2. 브라우저 용량 폭발 방어]
    if (e.name === "QuotaExceededError") {
      toast.error("🔥 기기 저장 공간이 가득 찼습니다! 온라인 상태에서 동기화해주세요.");
    } else {
      console.error("큐 저장 에러", e);
    }
  }
};
