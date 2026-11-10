'use client';

import React from 'react';
import RiskModal from './RiskModal';
import InspectionModal from './InspectionModal';
import IncidentModal from './IncidentModal';
import ReviewModal from './ReviewModal';
import type {
  RiskAssessmentItem,
  SafetyInspectionItem,
  IncidentEhsItem,
  EhsReviewItem,
} from '@/lib/ehs/types';

interface EhsModalsProps {
  riskModalOpen: boolean;
  onCloseRisk: () => void;
  onSaveRisk?: (data: any) => Promise<void>;
  selectedRisk: RiskAssessmentItem | null;

  inspectionModalOpen: boolean;
  onCloseInspection: () => void;
  onSaveInspection?: (data: any) => Promise<void>;
  selectedInspection: SafetyInspectionItem | null;

  incidentModalOpen: boolean;
  onCloseIncident: () => void;
  onSaveIncident?: (data: any) => Promise<void>;
  selectedIncident: IncidentEhsItem | null;

  reviewModalOpen: boolean;
  onCloseReview: () => void;
  onSaveReview?: (data: any) => Promise<void>;
  onSignReview?: (id: string, data: any) => Promise<void>;
  selectedReview: EhsReviewItem | null;
  isExecutive?: boolean;
}

export default function EhsModals({
  riskModalOpen,
  onCloseRisk,
  onSaveRisk,
  selectedRisk,
  inspectionModalOpen,
  onCloseInspection,
  onSaveInspection,
  selectedInspection,
  incidentModalOpen,
  onCloseIncident,
  onSaveIncident,
  selectedIncident,
  reviewModalOpen,
  onCloseReview,
  onSaveReview,
  onSignReview,
  selectedReview,
  isExecutive,
}: EhsModalsProps) {
  return (
    <>
      <RiskModal
        isOpen={riskModalOpen}
        onClose={onCloseRisk}
        onSubmit={onSaveRisk}
        onSave={onSaveRisk}
        initialData={selectedRisk}
      />
      <InspectionModal
        isOpen={inspectionModalOpen}
        onClose={onCloseInspection}
        onSubmit={onSaveInspection}
        onSave={onSaveInspection}
        initialData={selectedInspection}
      />
      <IncidentModal
        isOpen={incidentModalOpen}
        onClose={onCloseIncident}
        onSubmit={onSaveIncident}
        onSave={onSaveIncident}
        initialData={selectedIncident}
      />
      <ReviewModal
        isOpen={reviewModalOpen}
        onClose={onCloseReview}
        onSubmit={onSaveReview}
        onSave={onSaveReview}
        onSign={onSignReview}
        initialData={selectedReview}
        isExecutive={isExecutive}
      />
    </>
  );
}
