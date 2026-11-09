import { onboardingRoute } from '@/server/onboarding/bootstrap';
import { joinOnboardingSchema } from '@/server/onboarding/schema';
import { joinCompany } from '@/server/onboarding/service';

export const runtime = 'nodejs';
export const POST = onboardingRoute(joinOnboardingSchema, joinCompany);
