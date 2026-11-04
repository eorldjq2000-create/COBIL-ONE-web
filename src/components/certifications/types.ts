import type {
  CertificationRecord,
  CertificationStatus,
  CertificationUrgency,
  CertificationHistory,
} from '@/lib/qms/certifications/types';
import type { UrgencyCalculationResult } from '@/lib/qms/certifications/urgency';

export interface CertificationWithUrgency extends CertificationRecord {
  urgencyInfo?: UrgencyCalculationResult;
}

export type {
  CertificationRecord,
  CertificationStatus,
  CertificationUrgency,
  CertificationHistory,
  UrgencyCalculationResult,
};
