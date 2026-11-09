import { getObjectStore, ObjectStore } from '../../storage/objectStore';

export interface ObjectVerificationResult {
  success: boolean;
  verifiedAbsent: boolean;
  error?: string;
}

let activeStoreOverride: ObjectStore | null = null;

export function setCustomObjectStore(store: ObjectStore | null): void {
  activeStoreOverride = store;
}

export async function deleteAndVerifyObject(
  objectKey: string,
  customStore?: ObjectStore
): Promise<ObjectVerificationResult> {
  let store: ObjectStore;
  try {
    store = customStore || activeStoreOverride || getObjectStore();
  } catch (err: any) {
    return {
      success: false,
      verifiedAbsent: false,
      error: `STORE_CONFIG_ERROR: ${err?.message || err}`,
    };
  }

  try {
    // 1. 객체 삭제 요청
    await store.delete(objectKey);
  } catch (err: any) {
    const msg = String(err?.message || err);
    return {
      success: false,
      verifiedAbsent: false,
      error: `DELETE_FAILED: ${msg}`,
    };
  }

  // 2. 부재 검증 (DELETE 반환만으로 끝내지 않고 실제 부재 증명)
  try {
    await store.get(objectKey);
    return {
      success: false,
      verifiedAbsent: false,
      error: 'OBJECT_STILL_EXISTS_AFTER_DELETE',
    };
  } catch (err: any) {
    const msg = String(err?.message || err);
    const isNotFound =
      msg.includes('ENOENT') ||
      msg.includes('404') ||
      msg.includes('NoSuchKey') ||
      msg.includes('not found');

    if (isNotFound) {
      return {
        success: true,
        verifiedAbsent: true,
      };
    }

    return {
      success: false,
      verifiedAbsent: false,
      error: `ABSENCE_CHECK_FAILED: ${msg}`,
    };
  }
}
