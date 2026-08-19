import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock("@/lib/verify-firebase-token", () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from "./route";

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
    const currentUid = "user-123";
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: currentUid,
      userData: { email: "user@example.com", role: "staff", permission_level: 10 },
    });

    const userDocRef = {
      set: vi.fn().mockResolvedValue(undefined),
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ email: "user@example.com", role: "staff", permission_level: 10 }),
      }),
    };

    const adminDocRef = {
      get: vi.fn().mockResolvedValue({ exists: false }),
    };

    const usersDocs = [
      {
        id: currentUid,
        data: () => ({ email: "user@example.com", role: "staff", permission_level: 10 }),
        ref: userDocRef,
      },
    ];

    mocks.getAdminDb.mockReturnValue({
      collection: (name: string) => {
        if (name === "Admins") return { doc: () => adminDocRef };
        if (name === "Users") {
          return {
            doc: () => userDocRef,
            where: () => ({
              get: vi.fn().mockResolvedValue({ docs: usersDocs }),
            }),
          };
        }
        return {};
      },
    });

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
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: newUid,
      userData: { email: "master@company.com" },
    });

    const setMock = vi.fn().mockResolvedValue(undefined);
    const deleteMock = vi.fn().mockResolvedValue(undefined);
    const companyUpdateMock = vi.fn().mockResolvedValue(undefined);

    const newUserDocRef = {
      set: setMock,
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          email: "master@company.com",
          role: "master",
          permission_level: 99,
          company_code: "COMP_100",
        }),
      }),
    };

    const adminDocRef = {
      get: vi.fn().mockResolvedValue({ exists: false }),
    };

    const companyDocRef = {
      update: companyUpdateMock,
    };

    const usersDocs = [
      {
        id: newUid,
        data: () => ({ email: "master@company.com", role: "staff", permission_level: 10 }),
        ref: newUserDocRef,
      },
      {
        id: oldUid,
        data: () => ({
          email: "master@company.com",
          role: "master",
          permission_level: 99,
          company_code: "COMP_100",
        }),
        ref: { delete: deleteMock },
      },
    ];

    mocks.getAdminDb.mockReturnValue({
      collection: (name: string) => {
        if (name === "Admins") return { doc: () => adminDocRef };
        if (name === "Companies") return { doc: () => companyDocRef };
        if (name === "Users") {
          return {
            doc: (id: string) => (id === newUid ? newUserDocRef : { delete: deleteMock }),
            where: () => ({
              get: vi.fn().mockResolvedValue({ docs: usersDocs }),
            }),
          };
        }
        return {};
      },
    });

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
    expect(setMock).toHaveBeenCalled();
    expect(companyUpdateMock).toHaveBeenCalledWith({ master_uid: newUid });
    expect(deleteMock).toHaveBeenCalled();
  });
});
