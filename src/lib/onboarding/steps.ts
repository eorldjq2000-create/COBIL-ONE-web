import { isModuleAllowed, toEpochMs } from '@/lib/subscription/trialRule';
import type { ModuleId } from '@/lib/subscription/moduleCatalog';

export const ONBOARDING_WINDOW_DAYS = 60;

export const VALID_STEP_IDS = [
  'profile', 'warehouse', 'items', 'clients', 'orders', 'bom', 'opening', 'staff', 'approval',
] as const;

export type StepId = (typeof VALID_STEP_IDS)[number];

export function isValidStepId(id: unknown): id is StepId {
  return typeof id === 'string' && (VALID_STEP_IDS as readonly string[]).includes(id);
}

export type StepState = 'done' | 'skipped' | 'todo' | 'unknown';
export type StepSource = 'detected' | 'manual' | null;

export interface OnboardingStepDef {
  id: StepId;
  modules: readonly ModuleId[] | null;
  titleKey: string;
  descKey: string;
  getHref: (lang: string) => string;
  autoDetected: boolean;
  blockedBy?: StepId;
}

export const ONBOARDING_STEPS: readonly OnboardingStepDef[] = [
  {
    id: 'profile', modules: null, autoDetected: true,
    titleKey: 'onboarding.step.profile.title', descKey: 'onboarding.step.profile.desc',
    getHref: (lang) => `/${lang}/settings?tab=workspace`,
  },
  {
    id: 'warehouse', modules: ['core'], autoDetected: true,
    titleKey: 'onboarding.step.warehouse.title', descKey: 'onboarding.step.warehouse.desc',
    getHref: (lang) => `/${lang}/warehouse`,
  },
  {
    id: 'items', modules: ['core', 'production'], autoDetected: true, blockedBy: 'warehouse',
    titleKey: 'onboarding.step.items.title', descKey: 'onboarding.step.items.desc',
    getHref: (lang) => `/${lang}/warehouse`,
  },
  {
    id: 'clients', modules: ['core', 'sales'], autoDetected: true,
    titleKey: 'onboarding.step.clients.title', descKey: 'onboarding.step.clients.desc',
    getHref: (lang) => `/${lang}/warehouse/clients`,
  },
  {
    id: 'orders', modules: ['sales'], autoDetected: true,
    titleKey: 'onboarding.step.orders.title', descKey: 'onboarding.step.orders.desc',
    getHref: (lang) => `/${lang}/sales`,
  },
  {
    id: 'bom', modules: ['production'], autoDetected: true,
    titleKey: 'onboarding.step.bom.title', descKey: 'onboarding.step.bom.desc',
    getHref: (lang) => `/${lang}/production?tab=boms`,
  },
  {
    id: 'opening', modules: ['finance'], autoDetected: true,
    titleKey: 'onboarding.step.opening.title', descKey: 'onboarding.step.opening.desc',
    getHref: (lang) => `/${lang}/finance/journal-entries`,
  },
  {
    id: 'staff', modules: ['hr'], autoDetected: true,
    titleKey: 'onboarding.step.staff.title', descKey: 'onboarding.step.staff.desc',
    getHref: (lang) => `/${lang}/hr?tab=staff`,
  },
  {
    id: 'approval', modules: ['approval'], autoDetected: false,
    titleKey: 'onboarding.step.approval.title', descKey: 'onboarding.step.approval.desc',
    getHref: (lang) => `/${lang}/approval`,
  },
];

export interface CompanyDataLike {
  planType?: string | null;
  subscriptionStatus?: string | null;
  trial_ends_at?: unknown; trialEndsAt?: unknown;
  created_at?: unknown;
  subscription_end_date?: unknown; subscriptionEndDate?: unknown;
  activeModules?: Record<string, { status?: string } | undefined>;
  onboarding?: {
    step_done?: Record<string, string>;
    step_skipped?: Record<string, string>;
    dismissed_at?: string | null;
    reopened_at?: string | null;
    updated_by?: string;
    updated_at?: string;
  };
  document_profile?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export function isSubscriptionActive(company: CompanyDataLike, nowMs: number): boolean {
  const status = company.subscriptionStatus ? String(company.subscriptionStatus).toUpperCase() : null;
  if (status === 'EXPIRED') return false;
  if (status === 'TRIAL') {
    const ms = toEpochMs(company.trial_ends_at ?? company.trialEndsAt);
    return ms !== null && ms > nowMs;
  }
  if (!status || status === 'FREE') {
    const ms = toEpochMs(company.created_at ?? company['created' + 'At']);
    return ms !== null && ms + 14 * 24 * 60 * 60 * 1000 > nowMs;
  }
  if (status === 'CANCELED') {
    const ms = toEpochMs(company.subscription_end_date ?? company.subscriptionEndDate);
    return ms !== null && ms > nowMs;
  }
  return status === 'ACTIVE';
}

export function isStepVisible(step: OnboardingStepDef, company: CompanyDataLike, nowMs: number): boolean {
  if (!isSubscriptionActive(company, nowMs)) return false;
  if (step.modules === null) return true;
  const status = company.subscriptionStatus ? String(company.subscriptionStatus).toUpperCase() : null;
  return step.modules.some((modId) =>
    isModuleAllowed({
      subscriptionStatus: status,
      trial_ends_at: company.trial_ends_at,
      trialEndsAt: company.trialEndsAt,
      created_at: company.created_at ?? company['created' + 'At'],
      subscription_end_date: company.subscription_end_date,
      subscriptionEndDate: company.subscriptionEndDate,
      moduleStatus: company.activeModules?.[modId]?.status,
      role: null,
      now: nowMs,
    })
  );
}

export interface ComputedStep {
  id: StepId;
  state: StepState;
  source: StepSource;
  module: ModuleId | null;
  href: string;
  titleKey: string;
  descKey: string;
  blocked_by?: StepId;
}

export interface OnboardingComputationResult {
  visible: boolean;
  reason: 'DISMISSED' | 'OUT_OF_WINDOW' | 'SUBSCRIPTION_INACTIVE' | 'COMPLETED' | null;
  remaining: number | null;
  dismissed: boolean;
  steps: ComputedStep[];
}

export function computeOnboarding(
  company: CompanyDataLike,
  detectedStates: Partial<Record<StepId, boolean | 'unknown'>>,
  lang = 'ko',
  nowMs = Date.now()
): OnboardingComputationResult {
  const ob = company.onboarding || {};
  if (ob.dismissed_at) return { visible: false, reason: 'DISMISSED', remaining: null, dismissed: true, steps: [] };

  const createdMs = toEpochMs(company.created_at ?? company['created' + 'At']);
  const windowMs = ONBOARDING_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  if (!ob.reopened_at && (createdMs === null || createdMs + windowMs < nowMs)) {
    return { visible: false, reason: 'OUT_OF_WINDOW', remaining: null, dismissed: false, steps: [] };
  }
  if (!isSubscriptionActive(company, nowMs)) {
    return { visible: false, reason: 'SUBSCRIPTION_INACTIVE', remaining: null, dismissed: false, steps: [] };
  }

  const visibleSteps = ONBOARDING_STEPS.filter((s) => isStepVisible(s, company, nowMs));
  if (visibleSteps.length === 0) {
    return { visible: false, reason: 'SUBSCRIPTION_INACTIVE', remaining: null, dismissed: false, steps: [] };
  }

  const doneSet = new Set<StepId>();
  const computed: ComputedStep[] = visibleSteps.map((s) => {
    let state: StepState = 'todo';
    let source: StepSource = null;
    if (ob.step_done?.[s.id]) {
      state = 'done'; source = 'manual'; doneSet.add(s.id);
    } else if (detectedStates[s.id] === true) {
      state = 'done'; source = 'detected'; doneSet.add(s.id);
    } else if (ob.step_skipped?.[s.id]) {
      state = 'skipped';
    } else if (detectedStates[s.id] === 'unknown') {
      state = 'unknown';
    }
    return {
      id: s.id, state, source, module: s.modules?.[0] ?? null,
      href: s.getHref(lang), titleKey: s.titleKey, descKey: s.descKey,
      blocked_by: (s.blockedBy && !doneSet.has(s.blockedBy)) ? s.blockedBy : undefined,
    };
  });

  const remaining = computed.filter((s) => s.state === 'todo' || s.state === 'unknown').length;
  if (remaining === 0) return { visible: false, reason: 'COMPLETED', remaining: 0, dismissed: false, steps: computed };
  return { visible: true, reason: null, remaining, dismissed: false, steps: computed };
}
