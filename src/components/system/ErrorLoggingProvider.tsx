"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";

// 로그 내 민감 정보(PII/Token) 자동 정제 (Sanitization)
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
    const originalConsoleError = console.error;
    const originalConsoleWarn = console.warn;
    let isHandlingError = false; // 재귀 호출 원천 차단 플래그

    const handleError = async (
      message: string,
      source?: string,
      lineno?: number,
      colno?: number,
      errorObj?: Error | null
    ) => {
      if (isHandlingError) return;
      
      // 오프라인이거나 ChunkLoadError인 경우에만 릴레이 바이패스 (401/403 진단 위해 허용)
      if (!window.navigator.onLine) return; 
      if (message.includes("ChunkLoadError")) return;

      isHandlingError = true;
      try {
        const errorMsg = errorObj?.message || message;
        const stack = errorObj?.stack || "";
        
        // PII 마스킹
        const sanitizedMessage = sanitizeError(errorMsg);
        const sanitizedStack = sanitizeError(stack);

        const errorKey = sanitizedMessage + (source || window.location.href);
        const now = Date.now();
        const currentMap = errorMapRef.current;

        // Rate Limiting - 1분에 5회까지만
        let record = currentMap.get(errorKey);
        if (!record || now - record.firstSeen > 60000) {
          record = { count: 0, firstSeen: now };
          currentMap.set(errorKey, record);
        }
        record.count++;
        
        if (record.count > 5) {
          return;
        }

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
            user_id: currentUser?.uid || "anonymous",
            company_code: appUser?.company_code || "anonymous",
          }),
        });
      } catch (e) {
        originalConsoleError("Failed to relay error:", e);
      } finally {
        isHandlingError = false;
      }
    };

    if (process.env.NODE_ENV === 'production') {
      console.error = (...args: any[]) => {
        const strArgs = args.map(a => typeof a === 'object' ? (a?.message || JSON.stringify(a)) : String(a)).join(' ');
        
        // 백그라운드 서버 릴레이 전송
        handleError(strArgs);

        // F12 개발자 콘솔에 마스킹 코드 + 실제 에러 원문 표출하여 401/403 및 인덱스 에러 진단 가능 조치
        let maskCode = "[ERR_SYS_999]";
        const lowerStr = strArgs.toLowerCase();
        if (lowerStr.includes('permission') || lowerStr.includes('auth') || lowerStr.includes('unauthorized') || lowerStr.includes('403')) {
          maskCode = "[ERR_AUTH_403]";
        } else if (lowerStr.includes('fetch') || lowerStr.includes('network') || lowerStr.includes('failed to fetch')) {
          maskCode = "[ERR_NET_500]";
        } else if (lowerStr.includes('firebase') || lowerStr.includes('firestore') || lowerStr.includes('index')) {
          maskCode = "[ERR_DB_500]";
        }
        
        originalConsoleError(`${maskCode} - ${strArgs}`);
      };
      
      console.warn = (...args: any[]) => {
        const strArgs = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
        originalConsoleWarn(`[WARN_SYS] ${strArgs}`);
      };
    }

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
      if (process.env.NODE_ENV === 'production') {
        console.error = originalConsoleError;
        console.warn = originalConsoleWarn;
      }
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, [appUser, currentUser]);

  return <>{children}</>;
}
