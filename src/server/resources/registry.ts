import type { ResourceDef } from './types';

const RESOURCE_NAME_REGEX = /^[a-z][a-z0-9-]{1,60}$/;
const registry = new Map<string, ResourceDef>();

export function registerResources(defs: ResourceDef[]): void {
  for (const def of defs) {
    if (!RESOURCE_NAME_REGEX.test(def.name)) {
      throw new Error(
        `올바르지 않은 자원 이름 형식입니다 (${def.name}). /^[a-z][a-z0-9-]{1,60}$/ 형식을 따라야 합니다.`
      );
    }
    if (registry.has(def.name)) {
      if (registry.get(def.name) === def) continue;
      throw new Error(`이미 등록된 자원 이름입니다: ${def.name}`);
    }
    registry.set(def.name, def);
  }
}

export function getResource(name: string): ResourceDef | null {
  return registry.get(name) || null;
}

export function getAllResources(): ResourceDef[] {
  return Array.from(registry.values());
}

export function clearRegistry(): void {
  registry.clear();
}
