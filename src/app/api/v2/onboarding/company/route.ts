import { onboardingRoute } from '@/server/onboarding/bootstrap';
import { companyOnboardingSchema } from '@/server/onboarding/schema';
import { createCompany } from '@/server/onboarding/service';

export const runtime = 'nodejs';
export const POST = onboardingRoute(companyOnboardingSchema, createCompany);
