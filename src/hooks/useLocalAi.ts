import { useState, useEffect } from "react";
import { LocalAiManager } from "@/lib/webllm";

export function useLocalAi() {
  const [isAiActive, setIsAiActive] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>("");
  const [isSupported, setIsSupported] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [response, setResponse] = useState<string>("");

  const aiManager = LocalAiManager.getInstance();

  useEffect(() => {
    const supported = aiManager.isWebGPUSupported();
    setIsSupported(supported);
    
    const savedState = localStorage.getItem("cobil_local_ai_active");
    if (savedState === "true" && supported) {
      handleActivate();
    }
  }, []);

  const handleActivate = async () => {
    setIsDownloading(true);
    setProgress(0);
    setStatusText("AI 엔진을 준비 중입니다...");

    try {
      await aiManager.initEngine(undefined, (prog, text) => {
        const percent = Math.round(prog * 100);
        setProgress(percent);
        setStatusText(text);

        if (percent === 100) {
          setIsDownloading(false);
          setIsAiActive(true);
          localStorage.setItem("cobil_local_ai_active", "true");
        }
      });
      setIsAiActive(true);
      setIsDownloading(false);
    } catch (err) {
      console.error(err);
      setIsDownloading(false);
      setIsAiActive(false);
      localStorage.setItem("cobil_local_ai_active", "false");
    }
  };

  const handleDeactivate = async () => {
    setIsAiActive(false);
    setIsDownloading(false);
    setProgress(0);
    setStatusText("");
    setResponse("");
    localStorage.setItem("cobil_local_ai_active", "false");
    await aiManager.unloadEngine();
  };

  const toggleAi = async () => {
    if (!isSupported) return;
    if (isAiActive || isDownloading) {
      await handleDeactivate();
    } else {
      await handleActivate();
    }
  };

  const askLocalAi = async (prompt: string, systemPrompt?: string) => {
    if (!isAiActive) return;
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
