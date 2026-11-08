import type { MLCEngine, InitProgressReport } from "@mlc-ai/web-llm";

export const DEFAULT_MODEL_ID = "Qwen2.5-3B-Instruct-q4f16_1-MLC";

export class LocalAiManager {
  private static instance: LocalAiManager | null = null;
  private engine: MLCEngine | null = null;
  private initPromise: Promise<MLCEngine> | null = null;
  private progressListeners: Set<(progress: number, text: string) => void> = new Set();
  private isModelLoaded: boolean = false;
  private conversationHistory: { role: string; content: string }[] = [];

  private constructor() {}

  public static getInstance(): LocalAiManager {
    if (!LocalAiManager.instance) {
      LocalAiManager.instance = new LocalAiManager();
    }
    return LocalAiManager.instance;
  }

  public isWebGPUSupported(): boolean {
    if (typeof window === "undefined") return false;
    return !!(navigator as any).gpu;
  }

  public async initEngine(
    modelId: string = DEFAULT_MODEL_ID,
    onProgress?: (progress: number, text: string) => void
  ): Promise<MLCEngine> {
    if (onProgress) {
      this.progressListeners.add(onProgress);
    }

    if (this.isModelLoaded && this.engine) {
      return this.engine;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    if (!this.isWebGPUSupported()) {
      throw new Error("이 브라우저/기기는 WebGPU를 지원하지 않아 로컬 AI 구동이 불가능합니다.");
    }

    this.initPromise = (async () => {
      try {
        if (!this.isWebGPUSupported()) {
          throw new Error("이 브라우저/기기는 WebGPU를 지원하지 않아 로컬 AI 구동이 불가능합니다.");
        }

        const pkgName = "@mlc-ai/web-llm";
        const { MLCEngine } = (await import(pkgName)) as typeof import("@mlc-ai/web-llm");

        const initProgressCallback = (report: InitProgressReport) => {
          this.progressListeners.forEach(listener => listener(report.progress, report.text));
        };

        const engine = this.engine || new MLCEngine();
        this.engine = engine;
        engine.setInitProgressCallback(initProgressCallback);
        await engine.reload(modelId, { context_window_size: 4096 });
        
        this.isModelLoaded = true;
        return engine;
      } catch (error) {
        console.error("Local AI Initialization Failed:", error);
        this.engine = null;
        this.isModelLoaded = false;
        throw error;
      }
    })().catch((err) => {
      this.initPromise = null;
      throw err;
    });

    return this.initPromise;
  }

  public async generateResponse(prompt: string, systemPrompt?: string): Promise<string> {
    if (!this.engine || !this.isModelLoaded) {
      throw new Error("AI 엔진이 로드되지 않았습니다. 먼저 토글을 활성화하세요.");
    }

    const messages: any[] = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }
    
    // 이전 대화 기록 추가 (최대 10개 메시지 = 5번의 턴)
    messages.push(...this.conversationHistory.slice(-10));
    
    const userMessage = { role: "user", content: prompt };
    messages.push(userMessage);

    try {
      const reply = await this.engine.chat.completions.create({
        messages,
        temperature: 0.3, // 낮은 온도값으로 환각 억제 및 정확도 향상
      });
      
      const assistantMessage = { role: "assistant", content: reply.choices[0].message.content || "" };
      
      // 대화 기록 저장
      this.conversationHistory.push(userMessage);
      this.conversationHistory.push(assistantMessage);
      
      // 메모리 관리: 기록이 너무 길어지면 오래된 것부터 삭제 (최대 20개 유지)
      if (this.conversationHistory.length > 20) {
        this.conversationHistory = this.conversationHistory.slice(-20);
      }
      
      return assistantMessage.content;
    } catch (error) {
      console.error("AI Generation Error:", error);
      throw error;
    }
  }

  public clearHistory(): void {
    this.conversationHistory = [];
  }

  public async unloadEngine(): Promise<void> {
    if (this.engine) {
      await this.engine.unload();
      this.isModelLoaded = false;
      console.log("Local AI Engine successfully unloaded from memory.");
    }
  }

  public isLoaded(): boolean {
    return this.isModelLoaded;
  }
}
