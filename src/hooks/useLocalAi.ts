"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { LocalAiManager } from "@/lib/webllm";

export function useLocalAi() {
  const [isAiActive, setIsAiActive] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>("");
  const [isSupported, setIsSupported] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [response, setResponse] = useState<string>("");

  // 강력한 상태 동기화 스킬: 이중 초기화 잠금 (double-init lock)
  const isInitializingRef = useRef<boolean>(false);
  const aiManagerRef = useRef<LocalAiManager | null>(null);

  const getAiManager = useCallback(async (): Promise<LocalAiManager> => {
    if (!aiManagerRef.current) {
      const { LocalAiManager } = await import("@/lib/webllm");
      aiManagerRef.current = LocalAiManager.getInstance();
    }
    return aiManagerRef.current;
  }, []);

  const handleActivate = useCallback(async () => {
    if (typeof window === "undefined") return;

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
        setProgress(prev => {
          if (prev !== percent) return percent;
          return prev;
        });
        setStatusText(text);
      });
      setIsAiActive(true);
      setIsDownloading(false);
      try { localStorage.setItem("cobil_local_ai_active", "true"); } catch {}
    } catch (err: any) {
      console.warn("LocalAI GPU 초기화 우회 (서버 AI 가동):", err?.message || err);
      setIsDownloading(false);
      setIsAiActive(false);
      setStatusText("로컬 GPU 로드 우회: 클라우드 AI 서버 모드로 가동합니다.");
      try { localStorage.setItem("cobil_local_ai_active", "false"); } catch {}
    } finally {
      isInitializingRef.current = false;
    }
  }, [getAiManager]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let isMounted = true;
    getAiManager().then((aiManager) => {
      if (!isMounted) return;
      const supported = aiManager.isWebGPUSupported();
      setIsSupported(supported);

      // SSR 수화 불일치 방지: useEffect 내부에서만 localStorage 접근
      try {
        const savedState = localStorage.getItem("cobil_local_ai_active");
        if (savedState === "true" && supported) {
          handleActivate();
        }
      } catch {
        // localStorage 접근 실패 시 무시 (private 브라우징 등)
      }
    });

    return () => {
      isMounted = false;
    };
  }, [getAiManager, handleActivate]);

  const handleDeactivate = async () => {
    setIsAiActive(false);
    setIsDownloading(false);
    setProgress(0);
    setStatusText("");
    setResponse("");
    try { localStorage.setItem("cobil_local_ai_active", "false"); } catch {}
    // 싱글톤 명시적 해제 - 메모리 OS 반환
    if (aiManagerRef.current) {
      aiManagerRef.current.clearHistory();
      await aiManagerRef.current.unloadEngine();
    }
    isInitializingRef.current = false;
  };

  const toggleAi = async () => {
    if (!isSupported) return;
    // 다운로드 중이거나 이미 켜진 경우 → 비활성화
    if (isAiActive || isDownloading) {
      await handleDeactivate();
    } else {
      await handleActivate();
    }
  };

  const askLocalAi = async (prompt: string, systemPrompt?: string) => {
    if (!isAiActive || isGenerating) return; // 생성 중 재진입 방지
    setIsGenerating(true);
    setResponse("");

    try {
      const aiManager = await getAiManager();
      const res = await aiManager.generateResponse(prompt, systemPrompt);
      setResponse(res);
    } catch (err) {
      console.error(err);
      setResponse("답변 생성 중 오류가 발생했습니다. AI 엔진을 다시 로드해보세요.");
    } finally {
      setIsGenerating(false);
    }
  };

  return {
    isAiActive,
    isDownloading,
    progress,
    statusText,
    isSupported,
    isGenerating,
    setIsGenerating,
    response,
    setResponse,
    toggleAi,
    askLocalAi,
  };
}
