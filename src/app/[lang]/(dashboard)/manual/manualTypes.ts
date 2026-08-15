import { LucideIcon } from 'lucide-react';

export interface ManualItem {
  title: string;
  desc: string;
  points: string[];
}

export interface ManualSection {
  id: string;
  icon: LucideIcon;
  color: string;
  title: string;
  items: ManualItem[];
}
