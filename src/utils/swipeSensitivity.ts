export function getSwipeSensitivityPx(saved: string): number {
  if (saved === "off") return 999999;
  if (saved === "high" || saved === "30") return 30;
  if (saved === "low" || saved === "80") return 100;
  return 60; // "medium", undefined, or any other value
}
