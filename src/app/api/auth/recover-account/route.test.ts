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

interface MockEnvOptions {
  uid?: string;
  userEmail?: string;
  tokenEmail?: string;
  emailVerified?: boolean;
  role?: string;
  targetDocs?: any[];
  setMock?: any;
  mergeSetMock?: any;
  deleteMock?: any;
  companyUpdateMock?: any;
}

function setupMockEnv(opts: MockEnvOptions = {}) {
  const uid = opts.uid ?? "user-123";
  const userEmail = opts.userEmail ?? "user@example.com";
  const tokenEmail = opts.tokenEmail ?? userEmail;
  const emailVerified = opts.emailVerified ?? true;
  const role = opts.role ?? "staff";
  const targetDocs = opts.targetDocs ?? [];
  const setMock = opts.setMock ?? vi.fn().mockResolvedValue(undefined);
  const mergeSetMock = opts.mergeSetMock ?? vi.fn().mockResolvedValue(undefined);
  const deleteMock = opts.deleteMock ?? vi.fn().mockResolvedValue(undefined);
  const companyUpdateMock = opts.companyUpdateMock ?? vi.fn().mockResolvedValue(undefined);
  mocks.verifyUser.mockResolvedValue({ status: 200, uid, userData: { email: userEmail, role, permission_level: 10 } });
  mocks.verifyFirebaseIdToken.mockResolvedValue({ uid, email: tokenEmail, email_verified: emailVerified });

  const userDocRef = {
    set: vi.fn((data, opts) => {
      if (data?.migrated_from_uid) mergeSetMock(data, opts);
      return setMock(data, opts);
    }),
    get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ email: userEmail, role, permission_level: 10 }) }),
  };
  const adminDocRef = { get: vi.fn().mockResolvedValue({ exists: false }) };
  const companyDocRef = { update: companyUpdateMock };
  const allDocs = [{ id: uid, data: () => ({ email: userEmail, role, permission_level: 10 }), ref: userDocRef }, ...targetDocs];

  mocks.getAdminDb.mockReturnValue({
    collection: (name: string) => {
      if (name === "Admins") return { doc: () => adminDocRef };
      if (name === "Companies") return { doc: () => companyDocRef };
      if (name === "Users") {
        return {
          doc: (id: string) => (id === uid ? userDocRef : { delete: deleteMock }),
          where: (field: string) => {
            if (field === "company_code") {
              return {
                where: () => ({
                  get: vi.fn().mockResolvedValue({ docs: [] }),
                }),
              };
            }
            return { get: vi.fn().mockResolvedValue({ docs: allDocs }) };
          },
        };
      }
      return {};
    },
  });

  return { setMock, mergeSetMock, deleteMock, companyUpdateMock, userDocRef };
}

async function testRejection(opts: Parameters<typeof setupMockEnv>[0] & { bodyEmail: string }) {
  const deleteMock = vi.fn().mockResolvedValue(undefined);
  const companyUpdateMock = vi.fn().mockResolvedValue(undefined);
  const mergeSetMock = vi.fn().mockResolvedValue(undefined);
  const setMock = vi.fn().mockResolvedValue(undefined);

  setupMockEnv({ ...opts, deleteMock, companyUpdateMock, mergeSetMock, setMock });

  const req = new NextRequest("http://localhost:3000/api/auth/recover-account", {
    method: "POST",
    headers: { Authorization: "Bearer test-token" },
    body: JSON.stringify({ email: opts.bodyEmail, lang: "ko" }),
  });

  const res = await POST(req);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(true);
  expect(body.isRecovered).toBe(false);
  expect(mergeSetMock).not.toHaveBeenCalled();
  expect(deleteMock).not.toHaveBeenCalled();
  expect(companyUpdateMock).not.toHaveBeenCalled();
}

describe("POST /api/auth/recover-account", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 if authentication fails", async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: "Unauthorized" });
    const req = new NextRequest("http://localhost:3000/api/auth/recover-account", {
      method: "POST",
      body: JSON.stringify({ email: "test@example.com" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("passes without recovery when no duplicate accounts exist", async () => {
    setupMockEnv({ uid: "user-123", userEmail: "user@example.com" });
    const req = new NextRequest("http://localhost:3000/api/auth/recover-account", {
      method: "POST",
      headers: { Authorization: "Bearer valid-token" },
      body: JSON.stringify({ email: "user@example.com", lang: "ko" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.isRecovered).toBe(false);
    expect(body.targetPath).toBe("/ko/dashboard");
  });

  it("recovers and merges highest permission account when duplicate account exists", async () => {
    const newUid = "new-google-uid";
    const oldUid = "old-legacy-uid";
    const setMock = vi.fn().mockResolvedValue(undefined);
    const mergeSetMock = vi.fn().mockResolvedValue(undefined);
    const deleteMock = vi.fn().mockResolvedValue(undefined);
    const companyUpdateMock = vi.fn().mockResolvedValue(undefined);

    const oldDoc = {
      id: oldUid,
      data: () => ({ email: "master@company.com", role: "master", permission_level: 99, company_code: "COMP_100" }),
      ref: { delete: deleteMock },
    };

    setupMockEnv({ uid: newUid, userEmail: "master@company.com", targetDocs: [oldDoc], setMock, mergeSetMock, deleteMock, companyUpdateMock });

    const req = new NextRequest("http://localhost:3000/api/auth/recover-account", {
      method: "POST",
      headers: { Authorization: "Bearer valid-token" },
      body: JSON.stringify({ email: "master@company.com", lang: "ko", isMobile: false }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.isRecovered).toBe(true);
    expect(mergeSetMock).toHaveBeenCalledTimes(1);
    expect(companyUpdateMock).toHaveBeenCalledWith({ master_uid: newUid });
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });

  it("rejects attack: ignores body email when token email differs from victim in DB", async () => {
    const victimDoc = {
      id: "victim-uid",
      data: () => ({ email: "victim@y.com", role: "master", permission_level: 99, company_code: "COMP_VICTIM" }),
    };
    await testRejection({ uid: "attacker-uid", tokenEmail: "attacker@x.com", userEmail: "attacker@x.com", targetDocs: [victimDoc], bodyEmail: "victim@y.com" });
  });

  it("rejects recovery when token email is not verified (email_verified false)", async () => {
    const oldDoc = { id: "old-uid", data: () => ({ email: "unver@co.com", role: "master", permission_level: 99 }) };
    await testRejection({ uid: "new-uid", tokenEmail: "unver@co.com", emailVerified: false, targetDocs: [oldDoc], bodyEmail: "unver@co.com" });
  });

  it("rejects recovery when duplicate account has role admin", async () => {
    const adminDoc = { id: "admin-uid", data: () => ({ email: "adm@co.com", role: "admin", permission_level: 999 }) };
    await testRejection({ uid: "new-uid", tokenEmail: "adm@co.com", targetDocs: [adminDoc], bodyEmail: "adm@co.com" });
  });

  it("rejects recovery when duplicate account is withdrawn or blocked", async () => {
    const withdrawnDoc = { id: "w-uid", data: () => ({ email: "w@co.com", role: "master", status: "WITHDRAWN", is_withdrawn: true, permission_level: 99 }) };
    await testRejection({ uid: "new-uid", tokenEmail: "w@co.com", targetDocs: [withdrawnDoc], bodyEmail: "w@co.com" });
  });
});
