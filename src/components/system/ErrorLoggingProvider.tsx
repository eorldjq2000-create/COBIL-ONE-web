"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";

// 마스킹할 민감 키워드 정규식
const PII_REGEX = /(password|token|secret|auth|rrn|jumin|social|key|credential)["'\s:=]+([^"'\s,&}]+)/gi;

function sanitizeError(errorString: string): string {
  if (!errorString) return "";
  return errorString.replace(PII_REGEX, (match, p1) => `${p1}="***MASKED***"`);
}

export default function ErrorLoggingProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { appUser, currentUser } = useAuth();
  const errorMapRef = useRef<Map<string, { count: number; firstSeen: number }>>(new Map());

  useEffect(() => {
    // F12 콘솔 에러 마스킹 (Production 환경)
    if (process.env.NODE_ENV === 'production') {
      const originalConsoleError = console.error;
      console.error = (...args: any[]) => {
        // 내부 릴레이 API 전송용으로만 남기고 F12 콘솔 표출 차단 또는 난독화
        originalConsoleError('[ERR_AUTH_401] or [ERR_SYSTEM] - See system logs for details.');
      };
      
      const originalConsoleWarn = console.warn;
      console.warn = (...args: any[]) => {
        originalConsoleWarn('[WARN] - See system logs for details.');
      };
    }

    const handleError = async (
      message: string,
      source?: string,
      lineno?: number,
      colno?: number,
      errorObj?: Error | null
    ) => {
      // 1. 무시할 에러 필터링
      if (!window.navigator.onLine) return; // 오프라인 네트워크 에러 무시
      if (message.includes("ChunkLoadError")) return; // 배포 시 청크 로드 에러 무시

      const errorMsg = errorObj?.message || message;
      const stack = errorObj?.stack || "";
      
      // 2. Client-side PII 마스킹
      const sanitizedMessage = sanitizeError(errorMsg);
      const sanitizedStack = sanitizeError(stack);

      const errorKey = sanitizedMessage + (source || window.location.href);
      const now = Date.now();
      const currentMap = errorMapRef.current;

      // 3. Log Flooding 방지 (Throttling: 1분당 최대 5회)
      let record = currentMap.get(errorKey);
      if (!record || now - record.firstSeen > 60000) {
        // 1분이 지나면 리셋
        record = { count: 0, firstSeen: now };
        currentMap.set(errorKey, record);
      }
      record.count++;
      
      if (record.count > 5) {
        return; // 1분에 5번을 초과하는 동일 에러는 전송 거부
      }

      // 4. 백엔드로 에러 전송
      try {
        await fetch("/api/system/error-logs", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: sanitizedMessage,
            stack: sanitizedStack,
            source: source || window.location.href,
            lineno,
            colno,
            url: window.location.href,
            userAgent: window.navigator.userAgent,
            userId: currentUser?.uid || "anonymous",
            companyCode: appUser?.company_code || "anonymous",
          }),
        });
      } catch (e) {
        // 에러 전송 실패 시 무시 (무한 루프 방지)
        console.error("Failed to send error log", e);
      }
    };

    const onWindowError = (event: ErrorEvent) => {
      handleError(event.message, event.filename, event.lineno, event.colno, event.error);
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      let msg = "Unhandled Promise Rejection";
      let errObj = undefined;
      
      if (reason instanceof Error) {
        msg = reason.message;
        errObj = reason;
      } else if (typeof reason === "string") {
        msg = reason;
      } else {
        msg = JSON.stringify(reason);
      }
      handleError(msg, window.location.href, 0, 0, errObj);
    };

    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    return () => {
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, [appUser, currentUser]);

  return <>{children}</>;
}
