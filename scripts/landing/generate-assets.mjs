import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

export const COMMON_NEGATIVE_PROMPT =
  '인물 얼굴 없음, 텍스트 없음, 워터마크 없음, 로고 없음, 원화 기호(₩) 없음, 저해상도 왜곡 없음, 노이즈 없음';

export const SLOT_SPECS = {
  'hero-bg': {
    id: 'hero-bg',
    kind: 'video',
    width: 1920,
    height: 1080,
    maxBytes: 2 * 1024 * 1024,
    intent: '새벽 스마트 제조 공장 라인 위로 보라색 데이터 스트림이 유려하게 흐르는 시네마틱 4K 영상',
  },
  'hero-poster': {
    id: 'hero-poster',
    kind: 'image',
    width: 1920,
    height: 1080,
    maxBytes: 200 * 1024,
    intent: '새벽 스마트 제조 공장 라인과 보라색 데이터 스트림의 첫 프레임 고해상도 스틸컷',
  },
  'usecase-factory': {
    id: 'usecase-factory',
    kind: 'video',
    width: 1280,
    height: 720,
    maxBytes: 2 * 1024 * 1024,
    intent: '현대적 스마트 팩토리의 정밀 가공 라인 및 바코드 물류 스캔 현장',
  },
  'usecase-office': {
    id: 'usecase-office',
    kind: 'video',
    width: 1280,
    height: 720,
    maxBytes: 2 * 1024 * 1024,
    intent: '기업 경영진과 실무자의 모던 오피스 업무 및 결재 분석 화면',
  },
  'og-image': {
    id: 'og-image',
    kind: 'image',
    width: 1200,
    height: 630,
    maxBytes: 500 * 1024,
    intent: 'COBIL-ONE 차세대 클라우드 ERP 플랫폼 브랜드 키 비주얼',
  },
};

for (let i = 1; i <= 8; i++) {
  const num = i.toString().padStart(2, '0');
  const id = `module-${num}`;
  SLOT_SPECS[id] = {
    id,
    kind: 'image',
    width: 800,
    height: 600,
    maxBytes: 300 * 1024,
    intent: `COBIL-ONE 모듈 ${num} 일러스트레이션`,
  };
}

export function buildSlotPrompt(slotId) {
  const slot = SLOT_SPECS[slotId];
  if (!slot) {
    throw new Error(`Unknown slot ID: "${slotId}"`);
  }
  return {
    slotId,
    kind: slot.kind,
    width: slot.width,
    height: slot.height,
    maxBytes: slot.maxBytes,
    prompt: slot.intent,
    negativePrompt: COMMON_NEGATIVE_PROMPT,
  };
}

export function validateAssetSpec(slotId, byteLength) {
  const slot = SLOT_SPECS[slotId];
  if (!slot) {
    throw new Error(`Unknown slot ID: "${slotId}"`);
  }
  if (byteLength > slot.maxBytes) {
    return {
      valid: false,
      error: `Asset size (${byteLength} bytes) exceeds limit (${slot.maxBytes} bytes)`,
    };
  }
  return { valid: true };
}

export function parseArgs(argv) {
  let slotId = '';
  let dryRun = false;

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--slot' && i + 1 < argv.length) {
      slotId = argv[++i];
    } else if (arg.startsWith('--slot=')) {
      slotId = arg.slice(7);
    } else if (arg === '--dry-run') {
      dryRun = true;
    }
  }

  return { slotId, dryRun };
}

function readLocalApiKey() {
  const envPath = path.join(rootDir, '.env.local');
  if (!fs.existsSync(envPath)) return null;
  const content = fs.readFileSync(envPath, 'utf8');
  const match = content.match(/^MINIMAX_API_KEY=(.+)$/m);
  return match ? match[1].trim() : null;
}

export async function runGenerate(argv = process.argv) {
  const { slotId, dryRun } = parseArgs(argv);

  if (!slotId) {
    console.error('Usage: node scripts/landing/generate-assets.mjs --slot <id> [--dry-run]');
    process.exit(1);
  }

  const spec = buildSlotPrompt(slotId);

  if (dryRun) {
    console.log(`[generate-assets:dry-run] Slot: ${spec.slotId}`);
    console.log(`[generate-assets:dry-run] Kind: ${spec.kind}`);
    console.log(`[generate-assets:dry-run] Dimensions: ${spec.width}x${spec.height}`);
    console.log(`[generate-assets:dry-run] MaxBytes: ${spec.maxBytes}`);
    console.log(`[generate-assets:dry-run] Prompt: ${spec.prompt}`);
    console.log(`[generate-assets:dry-run] Negative: ${spec.negativePrompt}`);
    return;
  }

  const apiKey = process.env.MINIMAX_API_KEY || readLocalApiKey();
  if (!apiKey) {
    console.log('[generate-assets] MINIMAX_API_KEY not found in environment or .env.local.');
    console.log('[generate-assets] Exiting cleanly (exit 0). Fallback visuals will be rendered.');
    return;
  }

  console.log(`[generate-assets] Ready to generate slot "${slotId}" (API key configured).`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  runGenerate().catch((err) => {
    console.error('[generate-assets] Failed:', err.message);
    process.exit(1);
  });
}
