/**
 * COBIL-ONE Digital Stamp Generator
 * Auto-generates clean, high-resolution red vector SVG stamps for users without scanned images.
 */

export interface StampGeneratorOptions {
  type?: 'circle' | 'square';
  size?: number; // width/height in px
  color?: string; // Hex color code
}

/**
 * Generates SVG Data URL for a digital seal/stamp with user name (e.g. '홍길동인', '(주)코빌원직인')
 */
export function generateDigitalStampSvg(
  name: string,
  options: StampGeneratorOptions = {}
): string {
  const { type = 'circle', size = 120, color = '#dc2626' } = options;

  const rawName = name.trim();
  const displayName = rawName.endsWith('인') || rawName.endsWith('직인') ? rawName : `${rawName}인`;

  let svgContent = '';

  if (type === 'circle') {
    svgContent = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="46" fill="none" stroke="${color}" stroke-width="4.5" />
        <circle cx="50" cy="50" r="42" fill="none" stroke="${color}" stroke-dasharray="2,2" stroke-width="1" />
        <text x="50" y="58" font-family="'Gungsuh', 'Batang', serif" font-weight="bold" font-size="28" fill="${color}" text-anchor="middle" letter-spacing="1">
          ${displayName}
        </text>
      </svg>
    `;
  } else {
    // Square corporate seal format
    svgContent = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
        <rect x="5" y="5" width="90" height="90" rx="6" fill="none" stroke="${color}" stroke-width="4" />
        <rect x="9" y="9" width="82" height="82" rx="4" fill="none" stroke="${color}" stroke-dasharray="3,2" stroke-width="1" />
        <text x="50" y="58" font-family="'Gungsuh', 'Batang', serif" font-weight="bold" font-size="24" fill="${color}" text-anchor="middle">
          ${displayName}
        </text>
      </svg>
    `;
  }

  const encodedSvg = encodeURIComponent(svgContent.trim().replace(/\s+/g, ' '));
  return `data:image/svg+xml;charset=utf-8,${encodedSvg}`;
}
