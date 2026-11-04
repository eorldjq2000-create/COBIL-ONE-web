export type SlotKind = 'video' | 'image';
export type SlotFallback = 'gradient' | 'mockup' | 'logo';

export interface AssetSlotSources {
  webm?: string;
  mp4?: string;
  webp?: string;
  png?: string;
}

export interface AssetSlot {
  id: string;
  kind: SlotKind;
  sources: AssetSlotSources;
  width: number;
  height: number;
  maxBytes: number;
  poster?: string;
  fallback: SlotFallback;
  alt_ko: string;
}

export const ASSET_SLOTS: Record<string, AssetSlot> = {
  'hero-bg': {
    id: 'hero-bg',
    kind: 'video',
    sources: { webm: '/landing/hero-bg.webm', mp4: '/landing/hero-bg.mp4' },
    width: 1920,
    height: 1080,
    maxBytes: 2 * 1024 * 1024,
    poster: '/landing/hero-poster.webp',
    fallback: 'gradient',
    alt_ko: '코빌원 데이터 흐름 배경 영상',
  },
  'hero-poster': {
    id: 'hero-poster',
    kind: 'image',
    sources: { webp: '/landing/hero-poster.webp' },
    width: 1920,
    height: 1080,
    maxBytes: 200 * 1024,
    fallback: 'gradient',
    alt_ko: '코빌원 히어로 배경 포스터',
  },
  'usecase-factory': {
    id: 'usecase-factory',
    kind: 'video',
    sources: { webm: '/landing/usecase-factory.webm', mp4: '/landing/usecase-factory.mp4' },
    width: 1280,
    height: 720,
    maxBytes: 2 * 1024 * 1024,
    fallback: 'gradient',
    alt_ko: '생산 라인 및 바코드 스캔',
  },
  'usecase-office': {
    id: 'usecase-office',
    kind: 'video',
    sources: { webm: '/landing/usecase-office.webm', mp4: '/landing/usecase-office.mp4' },
    width: 1280,
    height: 720,
    maxBytes: 2 * 1024 * 1024,
    fallback: 'gradient',
    alt_ko: '업무 화면 및 결재',
  },
  'og-image': {
    id: 'og-image',
    kind: 'image',
    sources: { png: '/landing/og-image.png' },
    width: 1200,
    height: 630,
    maxBytes: 500 * 1024,
    fallback: 'logo',
    alt_ko: 'COBIL-ONE 공유 썸네일',
  },
};

for (let i = 1; i <= 8; i++) {
  const num = i.toString().padStart(2, '0');
  const id = `module-${num}`;
  ASSET_SLOTS[id] = {
    id,
    kind: 'image',
    sources: { webp: `/landing/${id}.webp` },
    width: 800,
    height: 600,
    maxBytes: 300 * 1024,
    fallback: 'mockup',
    alt_ko: `모듈 ${num} 일러스트`,
  };
}

export function getAssetSlot(id: string): AssetSlot | undefined {
  return ASSET_SLOTS[id];
}
