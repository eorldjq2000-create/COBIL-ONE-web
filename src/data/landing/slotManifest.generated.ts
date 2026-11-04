// Auto-generated slot manifest. Fallbacks are rendered if files are missing.
export const PRESENT_SLOT_FILES: Record<string, boolean> = {};

export function isSlotFilePresent(path?: string): boolean {
  if (!path) return false;
  return Boolean(PRESENT_SLOT_FILES[path]);
}
