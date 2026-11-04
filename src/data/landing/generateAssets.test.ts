import { describe, it, expect } from 'vitest';
import {
  buildSlotPrompt,
  validateAssetSpec,
  parseArgs,
  COMMON_NEGATIVE_PROMPT,
} from '../../../scripts/landing/generate-assets.mjs';

describe('generate-assets unit tests (no network)', () => {
  it('parses cli args correctly', () => {
    const res1 = parseArgs(['node', 'script.js', '--slot', 'hero-bg', '--dry-run']);
    expect(res1.slotId).toBe('hero-bg');
    expect(res1.dryRun).toBe(true);

    const res2 = parseArgs(['node', 'script.js', '--slot=og-image']);
    expect(res2.slotId).toBe('og-image');
    expect(res2.dryRun).toBe(false);
  });

  it('builds slot prompt and spec for video and image slots', () => {
    const heroSpec = buildSlotPrompt('hero-bg');
    expect(heroSpec.slotId).toBe('hero-bg');
    expect(heroSpec.kind).toBe('video');
    expect(heroSpec.width).toBe(1920);
    expect(heroSpec.height).toBe(1080);
    expect(heroSpec.maxBytes).toBe(2 * 1024 * 1024);
    expect(heroSpec.negativePrompt).toBe(COMMON_NEGATIVE_PROMPT);

    const ogSpec = buildSlotPrompt('og-image');
    expect(ogSpec.kind).toBe('image');
    expect(ogSpec.width).toBe(1200);
    expect(ogSpec.height).toBe(630);
  });

  it('throws for unknown slot ID', () => {
    expect(() => buildSlotPrompt('invalid-slot-id')).toThrow('Unknown slot ID');
  });

  it('validates asset byte length against maxBytes', () => {
    // Under limit
    const validRes = validateAssetSpec('hero-bg', 1000 * 1024);
    expect(validRes.valid).toBe(true);

    // Over limit
    const invalidRes = validateAssetSpec('hero-bg', 3 * 1024 * 1024);
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.error).toContain('exceeds limit');
  });
});
