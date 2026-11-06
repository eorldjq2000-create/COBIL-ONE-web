import {
  registerResources,
  getResource as registryGetResource,
  clearRegistry,
  getAllResources,
} from './registry';
import { masterResources } from './domains/master';
import type { ResourceDef } from './types';

export function initDefaultResources(): void {
  for (const def of masterResources) {
    if (!registryGetResource(def.name)) {
      registerResources([def]);
    }
  }
}

initDefaultResources();

export function getResource(name: string): ResourceDef | null {
  initDefaultResources();
  return registryGetResource(name);
}

export { registerResources, clearRegistry, getAllResources };
export type { ResourceDef };
