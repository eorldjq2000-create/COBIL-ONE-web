"use client";

import { useState, useEffect, useRef } from "react";
import { LocalAiManager } from "@/lib/webllm";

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

  const aiManager = LocalAiManager.getInstance();

  useEffect(() => {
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
  }, []);

  const handleActivate = async () => {
    // 이중 초기화 원천 잠금 - 진행 중인 초기화가 있으면 무시
    if (isInitializingRef.current) return;
    isInitializingRef.current = true;

    setIsDownloading(true);
    setProgress(0);
    setStatusText("AI 엔진을 준비 중입니다...");

    try {
      await aiManager.initEngine(undefined, (prog, text) => {
        // 진행률 스로틀링: 정수 단위 변화 시에만 setState (렌더링 부하 최소화)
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
    } catch (err) {
      console.error("LocalAI 초기화 실패:", err);
      setIsDownloading(false);
      setIsAiActive(false);
      try { localStorage.setItem("cobil_local_ai_active", "false"); } catch {}
    } finally {
      isInitializingRef.current = false;
    }
  };

  const handleDeactivate = async () => {
    setIsAiActive(false);
    setIsDownloading(false);
    setProgress(0);
    setStatusText("");
    setResponse("");
    try { localStorage.setItem("cobil_local_ai_active", "false"); } catch {}
    // 싱글톤 명시적 해제 - 메모리 OS 반환
    aiManager.clearHistory();
    await aiManager.unloadEngine();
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
    response,
    setResponse,
    toggleAi,
    askLocalAi,
  };
}
