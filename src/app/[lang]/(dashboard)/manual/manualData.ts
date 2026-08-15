import { ManualItem, ManualSection } from './manualTypes';
import { coreSections } from './sections/coreSections';
import { erpSections } from './sections/erpSections';

export type { ManualItem, ManualSection };

export const SECTIONS: ManualSection[] = [
  ...coreSections,
  ...erpSections,
];
