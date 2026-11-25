"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { apiFetch } from "@/lib/apiClient";
import { isLocalInstallMode } from "@/lib/local/localMode";
import type { LocalAiManager } from "@/lib/webllm";

export function useLocalAi() {
  const localMode = isLocalInstallMode();
  const [isAiActive, setIsAiActive] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>("");
  const [isSupported, setIsSupported] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [response, setResponse] = useState<string>("");

  const isInitializingRef = useRef<boolean>(false);
  const aiManagerRef = useRef<LocalAiManager | null>(null);

  const getAiManager = useCallback(async (): Promise<LocalAiManager> => {
    if (!aiManagerRef.current) {
      const { LocalAiManager } = await import("@/lib/webllm");
      aiManagerRef.current = LocalAiManager.getInstance();
    }
    return aiManagerRef.current;
  }, []);

  const syncLocalRuntimeStatus = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v2/local-ai");
      if (!res.ok) return;
      const data = await res.json();
      setIsSupported(Boolean(data.binaryAvailable));
      setIsAiActive(Boolean(data.running));
      setIsDownloading(data.installProgress?.state === "downloading");
      setProgress(Number(data.installProgress?.percent || 0));
      setStatusText(
        data.running
          ? `로컬 AI 실행 중 (${data.activeModel || "GGUF"})`
          : data.models?.length
            ? "로컬 AI 대기 중 (127.0.0.1 오프라인)"
            : "설정 > 로컬 AI에서 2~4GB 모델을 설치하세요"
      );
    } catch {
      // ignore unauthenticated mount before login
    }
  }, []);

  const handleActivate = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (localMode) {
      if (isInitializingRef.current) return;
      isInitializingRef.current = true;
      setIsDownloading(true);
      setStatusText("오프라인 로컬 AI 엔진 시작 중...");
      try {
        const res = await apiFetch("/api/v2/local-ai", {
          method: "POST",
          body: JSON.stringify({ action: "start" }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setIsAiActive(false);
          setStatusText(data?.error?.message || "설치된 GGUF 모델이 없습니다. 설정 > 로컬 AI를 확인하세요.");
          return;
        }
        setIsAiActive(Boolean(data.running));
        setStatusText(`로컬 AI 실행 중 (${data.activeModel || "GGUF"})`);
      } finally {
        setIsDownloading(false);
        isInitializingRef.current = false;
      }
      return;
    }

    const aiManager = await getAiManager();
    if (!aiManager.isWebGPUSupported()) {
      setIsSupported(false);
      setIsAiActive(false);
      setStatusText("WebGPU 미지원 기기: 클라우드 AI 서버 모드로 자동 전환되었습니다.");
      return;
    }

    if (isInitializingRef.current) return;
    isInitializingRef.current = true;
    setIsDownloading(true);
    setProgress(0);
    setStatusText("AI 엔진을 준비 중입니다...");

    try {
      await aiManager.initEngine(undefined, (prog, text) => {
        const percent = Math.round(prog * 100);
        setProgress((prev) => (prev !== percent ? percent : prev));
        setStatusText(text);
      });
      setIsAiActive(true);
      setIsDownloading(false);
      try { localStorage.setItem("cobil_local_ai_active", "true"); } catch {}
    } catch {
      setIsDownloading(false);
      setIsAiActive(false);
      setStatusText("로컬 GPU 로드 우회: 클라우드 AI 서버 모드로 가동합니다.");
      try { localStorage.setItem("cobil_local_ai_active", "false"); } catch {}
    } finally {
      isInitializingRef.current = false;
    }
  }, [getAiManager, localMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (localMode) {
      void syncLocalRuntimeStatus();
      return;
    }

    let isMounted = true;
    getAiManager().then((aiManager) => {
      if (!isMounted) return;
      const supported = aiManager.isWebGPUSupported();
      setIsSupported(supported);
      try {
        if (localStorage.getItem("cobil_local_ai_active") === "true" && supported) {
          void handleActivate();
        }
      } catch {
        // ignore storage error
      }
    });
    return () => { isMounted = false; };
  }, [getAiManager, handleActivate, localMode, syncLocalRuntimeStatus]);

  const handleDeactivate = async () => {
    setIsAiActive(false);
    setIsDownloading(false);
    setProgress(0);
    setResponse("");
    if (localMode) {
      setStatusText("로컬 AI 종료 완료 (메모리 해제됨)");
      await apiFetch("/api/v2/local-ai", { method: "POST", body: JSON.stringify({ action: "stop" }) }).catch(() => {});
      isInitializingRef.current = false;
      return;
    }
    setStatusText("");
    try { localStorage.setItem("cobil_local_ai_active", "false"); } catch {}
    if (aiManagerRef.current) {
      aiManagerRef.current.clearHistory();
      await aiManagerRef.current.unloadEngine();
    }
    isInitializingRef.current = false;
  };

  const toggleAi = async () => {
    if (!isSupported) return;
    if (isAiActive || isDownloading) await handleDeactivate();
    else await handleActivate();
  };

  const askLocalAi = async (prompt: string, systemPrompt?: string) => {
    if (!isAiActive || isGenerating) return;
    setIsGenerating(true);
    setResponse("");
    try {
      if (localMode) {
        const res = await apiFetch("/api/v2/local-ai", {
          method: "POST",
          body: JSON.stringify({ action: "chat", prompt, systemPrompt }),
        });
        const data = await res.json().catch(() => ({}));
        setResponse(res.ok ? (data.reply || "") : (data?.error?.message || "로컬 AI 응답 오류"));
        return;
      }
      const aiManager = await getAiManager();
      const res = await aiManager.generateResponse(prompt, systemPrompt);
      setResponse(res);
    } catch {
      setResponse("답변 생성 중 오류가 발생했습니다. AI 엔진을 다시 로드해보세요.");
    } finally {
      setIsGenerating(false);
    }
  };

  return {
    isAiActive, isDownloading, progress, statusText, isSupported,
    isGenerating, setIsGenerating, response, setResponse, toggleAi, askLocalAi,
  };
}
