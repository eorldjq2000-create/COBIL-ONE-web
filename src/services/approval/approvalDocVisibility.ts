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

export function canSeeApproval(viewer: Viewer, doc: ApprovalDocLike): boolean {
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

  return false;
}

export function canSeeLeave(viewer: Viewer, doc: ApprovalDocLike): boolean {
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

  return false;
}
