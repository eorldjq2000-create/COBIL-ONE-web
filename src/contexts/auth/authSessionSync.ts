import { User } from "firebase/auth";
import { isLocalInstallMode } from "@/lib/local/localMode";

/**
 * Synchronizes the Firebase Auth token with backend session cookies.
 */
export async function syncUserSession(user: User, retry = false): Promise<void> {
  if (isLocalInstallMode()) return;
  try {
    const token = await user.getIdToken(retry);

    // 1. 백엔드 cobil_auth_token 쿠키 동기화
    fetch("/api/auth/set-token-cookie", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).catch(() => {});

    // 3. 세션 API 호출
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token, token }),
    });

    if (res.status === 401 && !retry) {
      await syncUserSession(user, true);
    }
  } catch (err) {
    console.warn("Session sync fallback notice (Client Auth active):", err);
  }
}

/**
 * Clears the cached user and deletes the server-side session.
 */
export function clearUserSession(): void {
  if (typeof window !== "undefined") {
    localStorage.removeItem("cachedAppUser");
  }
  if (isLocalInstallMode()) return;
  fetch("/api/auth/session", { method: "DELETE" }).catch((err) =>
    console.error("Session delete error:", err)
  );
}
