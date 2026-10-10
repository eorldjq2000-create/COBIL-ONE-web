import { describe, it, expect, vi, beforeEach } from "vitest";
import { uploadOfflineFiles } from "./flushHelpers";
import type { PendingAction } from "./types";

let mockAuth: any = { currentUser: { uid: "UID-1" } };

vi.mock("@/lib/firebase", () => ({
  get auth() {
    return mockAuth;
  },
  app: {},
  db: {},
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("firebase/firestore", () => ({ getDoc: vi.fn() }));
vi.mock("./moveToDLQ", () => ({ moveToDLQ: vi.fn() }));

const mockStorageState = {
  getStorage: vi.fn(() => ({})),
  ref: vi.fn((_storage: any, path: string) => ({ path })),
  uploadString: vi.fn(async (_fileRef: any, _data: any, _format?: any) => {}),
  getDownloadURL: vi.fn(async (fileRef: any) => `https://mock.storage/${fileRef.path}`),
};

vi.mock("firebase/storage", () => ({
  getStorage: () => mockStorageState.getStorage(),
  ref: (storage: any, path: string) => mockStorageState.ref(storage, path),
  uploadString: (fileRef: any, data: any, format: any) => mockStorageState.uploadString(fileRef, data, format),
  getDownloadURL: (fileRef: any) => mockStorageState.getDownloadURL(fileRef),
}));

describe("uploadOfflineFiles path and error handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth = { currentUser: { uid: "UID-1" } };
  });

  const baseAction = (overrides?: Partial<PendingAction>): PendingAction => ({
    id: "ACT-1",
    type: "CREATE",
    collectionName: "items",
    company_code: "COMP-1",
    data: {},
    timestamp: 1000,
    ...overrides,
  });

  it("경로가 정확히 offline_uploads/COMP-1/UID-1/ACT-1_photo", async () => {
    const action = baseAction({
      offline_files: [{ keyPath: "photo", base64: "data:image/webp;base64,abc" }],
    });
    const migratedData: any = {};
    const urls = await uploadOfflineFiles(action, migratedData);

    expect(mockStorageState.ref).toHaveBeenCalledWith(
      expect.anything(),
      "offline_uploads/COMP-1/UID-1/ACT-1_photo"
    );
    expect(mockStorageState.uploadString).toHaveBeenCalledTimes(1);
    expect(mockStorageState.getDownloadURL).toHaveBeenCalledTimes(1);
    expect(urls).toHaveLength(1);
    expect(migratedData.photo).toBe("https://mock.storage/offline_uploads/COMP-1/UID-1/ACT-1_photo");
  });

  it("파일 2개 → 서로 다른 경로 2개", async () => {
    const action = baseAction({
      offline_files: [
        { keyPath: "photo1", base64: "data:image/webp;base64,111" },
        { keyPath: "photo2", base64: "data:image/webp;base64,222" },
      ],
    });
    const migratedData: any = {};
    const urls = await uploadOfflineFiles(action, migratedData);

    expect(mockStorageState.ref).toHaveBeenCalledWith(
      expect.anything(),
      "offline_uploads/COMP-1/UID-1/ACT-1_photo1"
    );
    expect(mockStorageState.ref).toHaveBeenCalledWith(
      expect.anything(),
      "offline_uploads/COMP-1/UID-1/ACT-1_photo2"
    );
    expect(urls[0]).not.toBe(urls[1]);
    expect(mockStorageState.getDownloadURL).toHaveBeenCalledTimes(2);
  });

  it("로그인 uid 없음(auth.currentUser=null) → STORAGE_UPLOAD_FAILED, uploadString 호출 0", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockAuth = { currentUser: null };
    const action = baseAction({
      offline_files: [{ keyPath: "photo", base64: "data:image/webp;base64,abc" }],
    });
    await expect(uploadOfflineFiles(action, {})).rejects.toThrow("STORAGE_UPLOAD_FAILED");
    expect(mockStorageState.uploadString).toHaveBeenCalledTimes(0);
    spy.mockRestore();
  });

  it("company_code 없음 → 같은 오류·호출 0", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const action = baseAction({
      company_code: undefined as any,
      offline_files: [{ keyPath: "photo", base64: "data:image/webp;base64,abc" }],
    });
    await expect(uploadOfflineFiles(action, {})).rejects.toThrow("STORAGE_UPLOAD_FAILED");
    expect(mockStorageState.uploadString).toHaveBeenCalledTimes(0);
    spy.mockRestore();
  });

  it("auth 가 undefined(apiKey 없는 환경) → 같은 오류·호출 0", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockAuth = undefined;
    const action = baseAction({
      offline_files: [{ keyPath: "photo", base64: "data:image/webp;base64,abc" }],
    });
    await expect(uploadOfflineFiles(action, {})).rejects.toThrow("STORAGE_UPLOAD_FAILED");
    expect(mockStorageState.uploadString).toHaveBeenCalledTimes(0);
    spy.mockRestore();
  });

  it("keyPath 변형(a.b.0, 사진, x_y) 경로 보존", async () => {
    const keys = ["a.b.0", "사진", "x_y"];
    for (const key of keys) {
      const action = baseAction({
        offline_files: [{ keyPath: key, base64: "data:image/webp;base64,abc" }],
      });
      await uploadOfflineFiles(action, {});
      expect(mockStorageState.ref).toHaveBeenCalledWith(
        expect.anything(),
        `offline_uploads/COMP-1/UID-1/ACT-1_${key}`
      );
    }
  });

  it("offline_files 비었을 때 getStorage 호출 0·빈 배열", async () => {
    const action1 = baseAction({ offline_files: [] });
    const urls1 = await uploadOfflineFiles(action1, {});
    expect(urls1).toEqual([]);
    expect(mockStorageState.getStorage).toHaveBeenCalledTimes(0);

    const action2 = baseAction({ offline_files: undefined });
    const urls2 = await uploadOfflineFiles(action2, {});
    expect(urls2).toEqual([]);
    expect(mockStorageState.getStorage).toHaveBeenCalledTimes(0);
  });

  it("getDownloadURL 은 여전히 1회씩", async () => {
    const action = baseAction({
      offline_files: [{ keyPath: "img1", base64: "data:image/webp;base64,1" }],
    });
    await uploadOfflineFiles(action, {});
    expect(mockStorageState.getDownloadURL).toHaveBeenCalledTimes(1);
  });
});
