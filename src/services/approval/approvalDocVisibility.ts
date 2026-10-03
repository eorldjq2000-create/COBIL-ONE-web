import { RankType, RankWeight } from "@/constants/rankWeight";

export interface Viewer {
  uid: string;
  role?: string;
  rank?: string;
  branch_id?: string | null;
  canViewHR: boolean;
}

export interface ApprovalStepLike {
  uid?: string;
  approverUid?: string;
  [key: string]: unknown;
}

export interface ApprovalDocLike {
  uid?: string;
  requester_uid?: string;
  drafter_uid?: string;
  branch_id?: string | null;
  branch?: string | null;
  cc_uids?: string[] | null;
  approval_line?: ApprovalStepLike[];
  [key: string]: unknown;
}

export function hasDelegatorInCurrentStep(
  doc: ApprovalDocLike,
  delegatorUids: string[] = []
): boolean {
  if (!Array.isArray(delegatorUids) || delegatorUids.length === 0) return false;
  const status = typeof doc.status === "string" ? doc.status : "";
  if (status !== "PENDING" && status !== "IN_PROGRESS") return false;

  const delegatorSet = new Set(delegatorUids);

  if (Array.isArray(doc.approval_line) && doc.approval_line.length > 0) {
    const currentIndex =
      typeof doc.current_step_index === "number" ? doc.current_step_index : 0;
    const currentStep = doc.approval_line[currentIndex];
    if (!currentStep) return false;

    const singleUid = currentStep.uid || currentStep.approverUid;
    if (typeof singleUid === "string" && delegatorSet.has(singleUid)) {
      return true;
    }

    return false;
  }

  if (Array.isArray(doc.pending_uids)) {
    return doc.pending_uids.some(
      (u) => typeof u === "string" && delegatorSet.has(u)
    );
  }
  if (typeof doc.approver_uid === "string" && delegatorSet.has(doc.approver_uid)) {
    return true;
  }

  return false;
}

export function canSeeApproval(
  viewer: Viewer,
  doc: ApprovalDocLike,
  delegatorUids: string[] = []
): boolean {
  if (viewer.role === "master" || viewer.role === "admin") {
    return true;
  }
  if (viewer.rank === "대표") {
    return true;
  }

  if (
    (doc.requester_uid && doc.requester_uid === viewer.uid) ||
    (doc.drafter_uid && doc.drafter_uid === viewer.uid) ||
    (doc.uid && doc.uid === viewer.uid)
  ) {
    return true;
  }

  if (Array.isArray(doc.approval_line)) {
    const isStepApprover = doc.approval_line.some((step) => {
      if (!step) return false;
      if (step.approverUid === viewer.uid || step.uid === viewer.uid) return true;
      if (Array.isArray(step.approvers)) {
        return step.approvers.some(
          (a) => a && (a.uid === viewer.uid || a.approverUid === viewer.uid)
        );
      }
      return false;
    });
    if (isStepApprover) {
      return true;
    }
  }

  if (Array.isArray(doc.cc_uids) && doc.cc_uids.includes(viewer.uid)) {
    return true;
  }

  const userRank: RankType =
    viewer.rank && Object.prototype.hasOwnProperty.call(RankWeight, viewer.rank)
      ? (viewer.rank as RankType)
      : "사원";

  const isDirectorOrAbove = RankWeight[userRank] >= RankWeight["이사"];
  if (isDirectorOrAbove) {
    const myBranch = !viewer.branch_id || viewer.branch_id === "" ? "HQ" : viewer.branch_id;
    const isHqUser = new Set(["HQ", "본사"]).has(myBranch);
    if (isHqUser) {
      return true;
    }
    const docBranch = doc.branch_id ?? doc.branch ?? null;
    return docBranch === null || docBranch === myBranch || docBranch === "common";
  }

  if (hasDelegatorInCurrentStep(doc, delegatorUids)) {
    return true;
  }

  return false;
}

export function canSeeLeave(
  viewer: Viewer,
  doc: ApprovalDocLike,
  delegatorUids: string[] = []
): boolean {
  if (viewer.role === "master" || viewer.role === "admin") {
    return true;
  }
  if (viewer.rank === "대표") {
    return true;
  }
  if (viewer.canViewHR) {
    return true;
  }

  const userRank: RankType =
    viewer.rank && Object.prototype.hasOwnProperty.call(RankWeight, viewer.rank)
      ? (viewer.rank as RankType)
      : "사원";

  const weight = RankWeight[userRank];
  if (weight >= RankWeight["이사"]) {
    return true;
  }

  if (
    (doc.uid && doc.uid === viewer.uid) ||
    (doc.requester_uid && doc.requester_uid === viewer.uid)
  ) {
    return true;
  }

  if (Array.isArray(doc.approval_line)) {
    const isStepApprover = doc.approval_line.some((step) => {
      if (!step) return false;
      if (step.approverUid === viewer.uid || step.uid === viewer.uid) return true;
      if (Array.isArray(step.approvers)) {
        return step.approvers.some(
          (a) => a && (a.uid === viewer.uid || a.approverUid === viewer.uid)
        );
      }
      return false;
    });
    if (isStepApprover) {
      return true;
    }
  }

  if (hasDelegatorInCurrentStep(doc, delegatorUids)) {
    return true;
  }

  return false;
}

