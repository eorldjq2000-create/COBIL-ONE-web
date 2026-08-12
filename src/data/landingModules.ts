import { 
  Box, Truck, Settings, TrendingUp, 
  DollarSign, Users, Edit, PieChart
} from 'lucide-react';

export const MODULE_DATA = [
  { 
    id: '01',
    titleKey: 'landing.core.m1.title', 
    descKey: 'landing.core.m1.desc', 
    icon: Box, 
    features: [
      { key: 'landing.core.m1.f1', tab: '/warehouse?tab=dashboard' },
      { key: 'landing.core.m1.f2', tab: '/warehouse?tab=transfer' },
      { key: 'landing.core.m1.f3', tab: '/warehouse?tab=partners' },
      { key: 'landing.core.m1.f4', tab: '/warehouse?tab=audit' }
    ], 
    benefitKey: 'landing.core.m1.benefit' 
  },
  { 
    id: '02',
    titleKey: 'landing.core.m2.title', 
    descKey: 'landing.core.m2.desc', 
    icon: Truck, 
    features: [
      { key: 'landing.core.m2.f1', tab: '/scm?tab=estimates' },
      { key: 'landing.core.m2.f2', tab: '/scm?tab=inbound' },
      { key: 'landing.core.m2.f3', tab: '/scm?tab=returns' },
      { key: 'landing.core.m2.f4', tab: '/scm?tab=shorts' }
    ], 
    benefitKey: 'landing.core.m2.benefit' 
  },
  { 
    id: '03',
    titleKey: 'landing.core.m3.title', 
    descKey: 'landing.core.m3.desc', 
    icon: Settings, 
    features: [
      { key: 'landing.core.m3.f1', tab: '/production?tab=dashboard' },
      { key: 'landing.core.m3.f2', tab: '/production?tab=bom' },
      { key: 'landing.core.m3.f3', tab: '/production?tab=routing' },
      { key: 'landing.core.m3.f4', tab: '/production?tab=shadow-tracker' }
    ], 
    benefitKey: 'landing.core.m3.benefit' 
  },
  { 
    id: '04',
    titleKey: 'landing.core.m4.title', 
    descKey: 'landing.core.m4.desc', 
    icon: TrendingUp, 
    features: [
      { key: 'landing.core.m4.f1', tab: '/sales?tab=crm' },
      { key: 'landing.core.m4.f2', tab: '/sales?tab=orders' },
      { key: 'landing.core.m4.f3', tab: '/sales?tab=approval' }
    ], 
    benefitKey: 'landing.core.m4.benefit' 
  },
  { 
    id: '05',
    titleKey: 'landing.core.m5.title', 
    descKey: 'landing.core.m5.desc', 
    icon: DollarSign, 
    features: [
      { key: 'landing.core.m5.f1', tab: '/finance?tab=dashboard' },
      { key: 'landing.core.m5.f2', tab: '/finance?tab=budget' },
      { key: 'landing.core.m5.f3', tab: '/finance?tab=cards' }
    ], 
    benefitKey: 'landing.core.m5.benefit' 
  },
  { 
    id: '06',
    titleKey: 'landing.core.m6.title', 
    descKey: 'landing.core.m6.desc', 
    icon: Users, 
    features: [
      { key: 'landing.core.m6.f1', tab: '/hr?tab=timesheet' },
      { key: 'landing.core.m6.f2', tab: '/hr?tab=salary' },
      { key: 'landing.core.m6.f3', tab: '/hr?tab=rbac' }
    ], 
    benefitKey: 'landing.core.m6.benefit' 
  },
  { 
    id: '07',
    titleKey: 'landing.core.m7.title', 
    descKey: 'landing.core.m7.desc', 
    icon: Edit, 
    features: [
      { key: 'landing.core.m7.f1', tab: '/collaboration?tab=dashboard' },
      { key: 'landing.core.m7.f2', tab: '/collaboration?tab=tasks' },
      { key: 'landing.core.m7.f3', tab: '/collaboration?tab=calendar' }
    ], 
    benefitKey: 'landing.core.m7.benefit' 
  },
  { 
    id: '08',
    titleKey: 'landing.core.m8.title', 
    descKey: 'landing.core.m8.desc', 
    icon: PieChart, 
    features: [
      { key: 'landing.core.m8.f1', tab: '/ai?tab=dashboard' },
      { key: 'landing.core.m8.f2', tab: '/ai?tab=rag' },
      { key: 'landing.core.m8.f3', tab: '/ai?tab=excel-ai' }
    ], 
    benefitKey: 'landing.core.m8.benefit' 
  }
];

