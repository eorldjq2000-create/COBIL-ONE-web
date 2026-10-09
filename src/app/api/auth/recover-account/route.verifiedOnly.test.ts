import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({ verifyUser: mocks.verifyUser }));
vi.mock("@/lib/verify-firebase-token", () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/lib/audit/wormLogger", () => ({ logWORMEvent: vi.fn().mockResolvedValue({ logId: 'mock' }) }));

import { POST } from "./route";

function makeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.mockSignature`;
}

describe("POST /api/auth/recover-account (verifiedOnly)", () => {
  let setMock: ReturnType<typeof vi.fn>;
  let deleteMock: ReturnType<typeof vi.fn>;
  let targetDocs: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    setMock = vi.fn().mockResolvedValue(undefined);
    deleteMock = vi.fn().mockResolvedValue(undefined);
    targetDocs = [];

    const userDocRef = {
      set: setMock,
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ email: "target@example.com", role: "staff", permission_level: 10 }) }),
    };
    const adminDocRef = { get: vi.fn().mockResolvedValue({ exists: false }) };

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === "Admins") return { doc: () => adminDocRef };
        if (col === "Companies") return { doc: () => ({ update: vi.fn().mockResolvedValue(undefined) }) };
        if (col === "Users") {
          return {
            doc: (docId: string) => (docId === "user-123" ? userDocRef : { set: setMock, get: vi.fn().mockResolvedValue({ exists: false }) }),
            where: () => ({ get: vi.fn().mockResolvedValue({ docs: targetDocs }) }),
          };
        }
        return { doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }) }) };
      },
    });
  });

  it("① 검증 실패 + 디코드상 portal 키 -> 403 PORTAL_ACCOUNT (유지), Users set 0회", async () => {
    const rawToken = makeJwt({ uid: "portal-user", portal: true, email: "portal@example.com" });
    mocks.verifyFirebaseIdToken.mockRejectedValue(new Error("Token verification failed"));

    const req = new NextRequest("http://localhost/api/auth/recover-account", {
      method: "POST",
      headers: { Authorization: `Bearer ${rawToken}` },
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.code).toBe("PORTAL_ACCOUNT");
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it("② 검증 실패 + verifyUser 404 + 디코드 uid 있음 -> 404, Users set 0회", async () => {
    const rawToken = makeJwt({ uid: "unverified-fallback-uid", email: "unverified@example.com" });
    mocks.verifyFirebaseIdToken.mockRejectedValue(new Error("Token verification failed"));
    mocks.verifyUser.mockResolvedValue({ status: 404, error: "User not found" });

    const req = new NextRequest("http://localhost/api/auth/recover-account", {
      method: "POST",
      headers: { Authorization: `Bearer ${rawToken}` },
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(404);
    expect(json.error).toBe("User not found");
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it("③ 검증 실패 + verifyUser 200 + 디코드 email_verified true & 중복문서 존재 -> 병합 0 (Users set은 sessionId 1회, delete 0)", async () => {
    const rawToken = makeJwt({ uid: "user-123", email: "dup@example.com", email_verified: true });
    mocks.verifyFirebaseIdToken.mockRejectedValue(new Error("Token verification failed"));
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-123",
      userData: { email: "dup@example.com", role: "staff" },
    });

    targetDocs = [{
      id: "old-user-999",
      data: () => ({ email: "dup@example.com", role: "staff", permission_level: 50, company_code: "COMP1" }),
      ref: { delete: deleteMock },
    }];

    const req = new NextRequest("http://localhost/api/auth/recover-account", {
      method: "POST",
      headers: { Authorization: `Bearer ${rawToken}` },
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.isRecovered).toBe(false);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(deleteMock).toHaveBeenCalledTimes(0);
  });

  it("④ 검증 성공 정상 병합 1건 유지", async () => {
    const rawToken = makeJwt({ uid: "user-123", email: "dup@example.com", email_verified: true });
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: "user-123", email: "dup@example.com", email_verified: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-123",
      userData: { email: "dup@example.com", role: "staff" },
    });

    targetDocs = [{
      id: "old-user-999",
      data: () => ({ email: "dup@example.com", role: "staff", permission_level: 50, company_code: "COMP1" }),
      ref: { delete: deleteMock },
    }];

    const req = new NextRequest("http://localhost/api/auth/recover-account", {
      method: "POST",
      headers: { Authorization: `Bearer ${rawToken}` },
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.isRecovered).toBe(true);
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });
});
