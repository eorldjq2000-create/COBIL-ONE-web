import { createApprovalRequest } from './approval/approvalCreation';
import { processApprovalRequest } from './approval/approvalProcessing';

export const approvalService = {
  /**
   * 결재(기안) 상신 로직 (서버 멱등성 검증 포함)
   */
  async createRequest(company_code: string, payload: any, requesterUid: string) {
    return createApprovalRequest(company_code, payload, requesterUid);
  },

  /**
   * 결재 승인/반려/예약 처리 및 알림 생성 (단일 트랜잭션)
   */
  async processRequest(
    company_code: string,
    collectionName: string,
    docId: string,
    approverUid: string,
    action: 'APPROVED' | 'REJECTED' | 'RESERVE',
    comment?: string,
    isProxy?: boolean,
    actualApproverStr?: string,
    signatureDataUrl?: string,
    expectedStepIndex?: number | null
  ) {
    return processApprovalRequest(
      company_code,
      collectionName,
      docId,
      approverUid,
      action,
      comment,
      isProxy,
      actualApproverStr,
      signatureDataUrl,
      expectedStepIndex
    );
  },

  /**
   * 결재 승인 처리 및 알림 생성 (단일 트랜잭션) - 레가시 호환 유지
   */
  async approveRequest(company_code: string, approvalId: string, approverUid: string, comment?: string) {
    return this.processRequest(company_code, 'Approvals', approvalId, approverUid, 'APPROVED', comment);
  }
};
