import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import { authService } from "@/services/auth.service";

vi.mock("@/services/auth.service", () => ({
  authService: {
    createSessionCookie: vi.fn(),
  },
}));

vi.mock("@/lib/firebase-admin", () => ({
  isDummyAdmin: false,
}));

function createFakeJwt(payload: object): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

describe("POST /api/auth/session Rate Limit Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("정상 로그인(유효한 토큰)은 10번 연속 호출해도 모두 200 응답을 반환해야 한다 (Rate Limit 제외)", async () => {
    (authService.createSessionCookie as any).mockResolvedValue({
      sessionCookie: "mock-session-cookie",
      expiresIn: 3600000,
    });

    const validToken = createFakeJwt({ email: "user@example.com", sub: "user-123" });

    for (let i = 0; i < 15; i++) {
      const req = new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        body: JSON.stringify({ idToken: validToken }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
    }
  });

  it("유효하지 않은 토큰으로 10회 실패 후 11번째부터 429 Rate Limit 에러가 발생해야 한다 (계정 기준)", async () => {
    (authService.createSessionCookie as any).mockRejectedValue(new Error("Invalid token"));

    const userEmail = "failuser_" + Math.random() + "@example.com";
    const invalidToken = createFakeJwt({ email: userEmail });

    for (let i = 0; i < 10; i++) {
      const req = new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        body: JSON.stringify({ idToken: invalidToken }),
      });
      const res = await POST(req);
      expect(res.status).toBe(401);
    }

    const req11 = new NextRequest("http://localhost:3000/api/auth/session", {
      method: "POST",
      body: JSON.stringify({ idToken: invalidToken }),
    });
    const res11 = await POST(req11);
    expect(res11.status).toBe(429);
    const data11 = await res11.json();
    expect(data11.error).toBe("로그인 실패가 너무 많습니다. 15분 후 다시 시도해주세요.");
  });

  it("토큰이 완전히 깨진 경우 IP 기준으로 10회 실패 후 11번째부터 429 Rate Limit 에러가 발생해야 한다", async () => {
    (authService.createSessionCookie as any).mockRejectedValue(new Error("Malformed token"));

    const brokenToken = "broken-token-" + Math.random();
    const testIp = "192.168.1." + Math.floor(Math.random() * 200 + 1);

    for (let i = 0; i < 10; i++) {
      const req = new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "x-forwarded-for": testIp },
        body: JSON.stringify({ idToken: brokenToken }),
      });
      const res = await POST(req);
      expect(res.status).toBe(401);
    }

    const req11 = new NextRequest("http://localhost:3000/api/auth/session", {
      method: "POST",
      headers: { "x-forwarded-for": testIp },
      body: JSON.stringify({ idToken: brokenToken }),
    });
    const res11 = await POST(req11);
    expect(res11.status).toBe(429);
  });
});
