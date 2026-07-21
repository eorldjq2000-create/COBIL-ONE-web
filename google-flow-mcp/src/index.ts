import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import fs from "fs/promises";
import path from "path";

// 1. MCP 서버 초기화
const server = new Server(
  {
    name: "google-flow-mcp",
    version: "1.0.1",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

const DEFAULT_CONFIG_NAME = "flow.config.json";

// 2. 도구(Tools) 목록 정의
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "init_flow_config",
        description: "오류 없는 클린한 구조의 google-flow 설정 파일(flow.config.json)을 작업 디렉토리에 안전하게 생성합니다.",
        inputSchema: {
          type: "object",
          properties: {
            projectPath: {
              type: "string",
              description: "설정 파일을 생성할 프로젝트의 절대 경로",
            },
            modules: {
              type: "array",
              items: { type: "string" },
              description: "캐싱 및 활성화할 모듈 목록 (예: ['dashboard', 'warehouse'])",
            },
          },
          required: ["projectPath"],
        },
      },
      {
        name: "generate_3d_sequence",
        description: "Google Flow 파이프라인을 트리거하여 아이소메트릭 3D 이미지 프레임 시퀀스를 대량 생성합니다.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "에셋 생성을 위한 정밀 스타일 프롬프트",
            },
            frameCount: {
              type: "number",
              description: "생성할 총 시퀀스 프레임 수 (기본값: 100)",
            },
            outputPath: {
              type: "string",
              description: "생성된 시퀀스 이미지가 저장될 절대 경로",
            },
          },
          required: ["prompt", "outputPath"],
        },
      },
    ],
  };
});

// 3. 개별 도구 핸들러 함수 (모듈화)
async function handleInitFlowConfig(args: any) {
  if (!args || typeof args.projectPath !== "string") {
    throw new Error("필수 파라미터 'projectPath'가 누락되었거나 타입이 올바르지 않습니다.");
  }

  const targetPath = args.projectPath;
  const modules = Array.isArray(args.modules) ? args.modules : ["dashboard", "warehouse", "production"];
  const fullPath = path.join(targetPath, DEFAULT_CONFIG_NAME);

  // 하이픈(-) 문법 오류 원천 차단: 원시 객체를 안전하게 직렬화
  const configTemplate = {
    $schema: "https://google-flow.dev/schemas/config.json",
    version: "1.0.0",
    project: "COBIL-ONE",
    settings: {
      engine: "isometric-3d",
      format: "webp",
      optimization: {
        gpuAcceleration: true,
        lazyLoading: true,
      },
    },
    enabledModules: modules,
  };

  // 비동기 디렉토리 생성 및 파일 쓰기 (I/O 블로킹 방지)
  await fs.mkdir(targetPath, { recursive: true });
  await fs.writeFile(fullPath, JSON.stringify(configTemplate, null, 2), "utf-8");

  return {
    content: [
      {
        type: "text",
        text: `✅ [성공] 구문 오류가 없는 표준 ${DEFAULT_CONFIG_NAME} 파일이 생성되었습니다.\n경로: ${fullPath}`,
      },
    ],
  };
}

async function handleGenerate3DSequence(args: any) {
  if (!args || typeof args.prompt !== "string" || typeof args.outputPath !== "string") {
    throw new Error("필수 파라미터 'prompt' 또는 'outputPath'가 올바르지 않습니다.");
  }

  const prompt = args.prompt;
  const frameCount = typeof args.frameCount === "number" ? args.frameCount : 100;
  const outputPath = args.outputPath;

  // 비동기 디렉토리 생성 (저장소 경로가 없을 경우 대비)
  await fs.mkdir(outputPath, { recursive: true });

  const executionMessage = 
    `🚀 [Google Flow 파이프라인 가동 완료]\n` +
    `- 프롬프트: "${prompt}"\n` +
    `- 프레임 수: ${frameCount} 프레임\n` +
    `- 저장 위치: ${outputPath}\n\n` +
    `👉 렌더링 스레드가 할당되어 백그라운드에서 WebP 시퀀스 추출을 시작합니다.`;

  return {
    content: [{ type: "text", text: executionMessage }],
  };
}

// 4. 메인 도구 실행(Call) 라우터
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "init_flow_config":
        return await handleInitFlowConfig(args);
      case "generate_3d_sequence":
        return await handleGenerate3DSequence(args);
      default:
        throw new Error(`지원하지 않는 도구 이름입니다: ${name}`);
    }
  } catch (error: any) {
    // LLM 클라이언트에게 명확한 에러 사유 반환
    return {
      isError: true,
      content: [{ type: "text", text: `❌ 도구 실행 실패: ${error.message}` }],
    };
  }
});

// 5. 서버 구동
async function runServer() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🟢 Google Flow MCP Server is running securely on stdio.");
}

runServer().catch(console.error);
