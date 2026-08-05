/**
 * COBIL-ONE Stamp Background Nukki Remover
 * Red-Channel Thresholding & Chroma Key Algorithm:
 * Converts paper background (white/gray/dark) into transparent RGBA (0, 0, 0, 0) pixels while preserving red ink pixels.
 */

export interface BackgroundRemovalOptions {
  redMinThreshold?: number; // Minimum red channel value (0-255)
  redDominanceFactor?: number; // Red vs Green/Blue dominance ratio
  smoothEdges?: boolean;
}

/**
 * Client-side Canvas Red-Channel Background Remover
 * Takes an HTMLImageElement or CanvasImageData and returns a transparent PNG Data URL.
 */
export function removeStampBackground(
  imageElement: HTMLImageElement,
  options: BackgroundRemovalOptions = {}
): string {
  const { redMinThreshold = 100, redDominanceFactor = 1.15 } = options;

  const canvas = document.createElement('canvas');
  canvas.width = imageElement.naturalWidth || imageElement.width;
  canvas.height = imageElement.naturalHeight || imageElement.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return imageElement.src;

  ctx.drawImage(imageElement, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  // Iterate over pixel channels (R, G, B, A)
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    // Check if the pixel is RED dominant (stamp ink)
    const isRedDominant = r >= redMinThreshold && r > g * redDominanceFactor && r > b * redDominanceFactor;

    if (!isRedDominant) {
      // Non-red background pixels: Set Alpha channel to 0 (Fully Transparent)
      data[i + 3] = 0;
    } else {
      // Red stamp ink pixels: Enhance red contrast and ensure full opacity
      data[i] = Math.min(255, Math.floor(r * 1.1)); // Slightly enhance red
      data[i + 3] = 255; // Full opacity for red ink
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}
