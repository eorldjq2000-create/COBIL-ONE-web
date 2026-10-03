import { describe, expect, it } from "vitest";
import {
  canSeeApproval,
  type Viewer,
  type ApprovalDocLike,
} from "./approvalDocVisibility";

describe("approvalDocVisibility (AP-0)", () => {
  const staffViewer: Viewer = {
    uid: "u-staff",
    role: "staff",
    rank: "사원",
    branch_id: "HQ",
    canViewHR: false,
  };

  const managerViewer: Viewer = {
    uid: "u-manager",
    role: "staff",
    rank: "부장",
    branch_id: "branch-a",
    canViewHR: false,
  };

  it("무관한 사원 본사 소속이어도 타인 문서 false", () => {
    const doc: ApprovalDocLike = { uid: "other-user", branch_id: "branch-b" };
    expect(canSeeApproval(staffViewer, doc)).toBe(false);
  });

  it("무관한 부장 타인 문서 false", () => {
    const doc: ApprovalDocLike = { uid: "other-user", branch_id: "branch-a" };
    expect(canSeeApproval(managerViewer, doc)).toBe(false);
  });

  it("지점 필드 없는 문서(branch_id null/undefined)도 무관한 사원 false", () => {
    expect(canSeeApproval(staffViewer, { uid: "other-user" })).toBe(false);
    expect(canSeeApproval(staffViewer, { uid: "other-user", branch_id: null })).toBe(false);
    expect(canSeeApproval(staffViewer, { uid: "other-user", branch: null })).toBe(false);
  });

  it("참여자 (기안자 requester_uid) true", () => {
    const doc: ApprovalDocLike = { requester_uid: "u-staff", branch_id: "branch-b" };
    expect(canSeeApproval(staffViewer, doc)).toBe(true);
  });

  it("참여자 (작성자 drafter_uid 또는 uid) true", () => {
    expect(canSeeApproval(staffViewer, { drafter_uid: "u-staff" })).toBe(true);
    expect(canSeeApproval(staffViewer, { uid: "u-staff" })).toBe(true);
  });

  it("참여자 (결재선 approverUid 또는 uid) true", () => {
    const doc1: ApprovalDocLike = {
      uid: "other",
      approval_line: [{ approverUid: "u-staff" }],
    };
    const doc2: ApprovalDocLike = {
      uid: "other",
      approval_line: [{ uid: "u-staff" }],
    };
    expect(canSeeApproval(staffViewer, doc1)).toBe(true);
    expect(canSeeApproval(staffViewer, doc2)).toBe(true);
  });

  it("참여자 (참조 cc_uids에 포함) true", () => {
    const doc: ApprovalDocLike = {
      uid: "other",
      cc_uids: ["u-staff", "other-cc"],
    };
    expect(canSeeApproval(staffViewer, doc)).toBe(true);
  });

  it("master 및 admin 역할은 true", () => {
    const master: Viewer = { uid: "m1", role: "master", canViewHR: false };
    const admin: Viewer = { uid: "a1", role: "admin", canViewHR: false };
    expect(canSeeApproval(master, { uid: "other" })).toBe(true);
    expect(canSeeApproval(admin, { uid: "other" })).toBe(true);
  });

  it("대표 직급은 true", () => {
    const ceo: Viewer = { uid: "c1", role: "staff", rank: "대표", canViewHR: false };
    expect(canSeeApproval(ceo, { uid: "other" })).toBe(true);
  });

  it("본사 이사는 타 지점 문서도 true", () => {
    const dirHQ: Viewer = {
      uid: "d1",
      role: "staff",
      rank: "이사",
      branch_id: "HQ",
      canViewHR: false,
    };
    expect(canSeeApproval(dirHQ, { uid: "other", branch_id: "branch-b" })).toBe(true);
    expect(canSeeApproval(dirHQ, { uid: "other", branch: "branch-c" })).toBe(true);
  });

  it("지점 이사는 같은 지점 또는 common 문서만 true", () => {
    const dirA: Viewer = {
      uid: "d2",
      role: "staff",
      rank: "이사",
      branch_id: "branch-a",
      canViewHR: false,
    };
    expect(canSeeApproval(dirA, { uid: "other", branch_id: "branch-a" })).toBe(true);
    expect(canSeeApproval(dirA, { uid: "other", branch: "branch-a" })).toBe(true);
    expect(canSeeApproval(dirA, { uid: "other", branch_id: "common" })).toBe(true);
    expect(canSeeApproval(dirA, { uid: "other", branch_id: "branch-b" })).toBe(false);
  });
});
