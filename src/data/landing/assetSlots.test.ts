import { describe, it, expect } from 'vitest';
import { ASSET_SLOTS, getAssetSlot } from './assetSlots';

describe('assetSlots', () => {
  it('defines 13 standard asset slots', () => {
    // 5 common slots + 8 module slots = 13
    expect(Object.keys(ASSET_SLOTS).length).toBe(13);
  });

  it('provides hero-bg and hero-poster slots', () => {
    const heroBg = getAssetSlot('hero-bg');
    expect(heroBg).toBeDefined();
    expect(heroBg?.kind).toBe('video');
    expect(heroBg?.fallback).toBe('gradient');
    expect(heroBg?.maxBytes).toBeLessThanOrEqual(2 * 1024 * 1024);

    const heroPoster = getAssetSlot('hero-poster');
    expect(heroPoster).toBeDefined();
    expect(heroPoster?.kind).toBe('image');
  });

  it('defines valid dimensions and positive maxBytes for all slots', () => {
    for (const slot of Object.values(ASSET_SLOTS)) {
      expect(slot.width).toBeGreaterThan(0);
      expect(slot.height).toBeGreaterThan(0);
      expect(slot.maxBytes).toBeGreaterThan(0);
      expect(['gradient', 'mockup', 'logo']).toContain(slot.fallback);
    }
  });

  it('provides module slots 01 through 08', () => {
    for (let i = 1; i <= 8; i++) {
      const num = i.toString().padStart(2, '0');
      const slot = getAssetSlot(`module-${num}`);
      expect(slot).toBeDefined();
      expect(slot?.fallback).toBe('mockup');
    }
  });
});
