"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";

// 4. 로그 내 민감 정보(PII/Token) 자동 정제 (Sanitization)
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
    let isHandlingError = false; // 1. 재귀 호출 원천 차단 플래그

    const handleError = async (
      message: string,
      source?: string,
      lineno?: number,
      colno?: number,
      errorObj?: Error | null
    ) => {
      if (isHandlingError) return;
      
      // 무시할 에러 및 네트워크 401/403 에러 릴레이 바이패스
      if (!window.navigator.onLine) return; 
      if (message.includes("ChunkLoadError")) return;
      if (message.includes("401") || message.includes("403") || message.includes("Unauthorized") || message.includes("ERR_AUTH_403")) return;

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

        // 3. 네트워크 마비 방지 (Rate Limiting) - 1분에 5회까지만
        let record = currentMap.get(errorKey);
        if (!record || now - record.firstSeen > 60000) {
          record = { count: 0, firstSeen: now };
          currentMap.set(errorKey, record);
        }
        record.count++;
        
        if (record.count > 5) {
          return; // Throttling 캡 초과 시 드랍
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
            userId: currentUser?.uid || "anonymous",
            companyCode: appUser?.company_code || "anonymous",
          }),
        });
      } catch (e) {
        // 전송 실패 시 originalConsoleError 만 사용하여 재귀 루프 차단
        originalConsoleError("Failed to relay error:", e);
      } finally {
        isHandlingError = false;
      }
    };

    // 2. 개발(Dev) 환경과 운영(Prod) 환경의 명확한 분리
    let isLogging = false;
    if (process.env.NODE_ENV === 'production') {
      console.error = (...args: any[]) => {
        if (isLogging) {
          originalConsoleError(...args);
          return;
        }
        isLogging = true;
        try {
          // 백그라운드 릴레이는 원본 정보로 진행
          const strArgs = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
          handleError(strArgs);

          // F12 콘솔 표출은 카테고리화된 마스킹 문자열로 오버라이딩
          let maskCode = "[ERR_SYS_999]";
          const lowerStr = strArgs.toLowerCase();
          if (lowerStr.includes('permission') || lowerStr.includes('auth') || lowerStr.includes('unauthorized')) {
            maskCode = "[ERR_AUTH_403]";
          } else if (lowerStr.includes('fetch') || lowerStr.includes('network') || lowerStr.includes('failed to fetch')) {
            maskCode = "[ERR_NET_500]";
          } else if (lowerStr.includes('firebase') || lowerStr.includes('firestore')) {
            maskCode = "[ERR_DB_500]";
          }
          
          originalConsoleError(`${maskCode} - 관리자에게 문의하세요.`);
        } finally {
          isLogging = false;
        }
      };
      
      console.warn = (...args: any[]) => {
        originalConsoleWarn('[WARN_SYS] - 관리자에게 문의하세요.');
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
