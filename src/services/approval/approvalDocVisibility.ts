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
    const isStepApprover = doc.approval_line.some(
      (step) => step && (step.approverUid === viewer.uid || step.uid === viewer.uid)
    );
    if (isStepApprover) {
      return true;
    }
  }

  const myBranch = !viewer.branch_id || viewer.branch_id === "" ? "HQ" : viewer.branch_id;
  const docBranchId = doc.branch_id ?? null;

  const isHqUser = new Set(["HQ", "본사"]).has(myBranch);
  return (
    isHqUser ||
    docBranchId === null ||
    docBranchId === undefined ||
    docBranchId === "common" ||
    myBranch === docBranchId
  );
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
    const isStepApprover = doc.approval_line.some(
      (step) => step && (step.approverUid === viewer.uid || step.uid === viewer.uid)
    );
    if (isStepApprover) {
      return true;
    }
  }

  return false;
}
