import { describe, it, expect } from "vitest";
import {
  canSeeApproval,
  canSeeLeave,
  type Viewer,
  type ApprovalDocLike,
} from "./approvalDocVisibility";

describe("approvalDocVisibility (proxy delegation)", () => {
  const staffViewer: Viewer = {
    uid: "proxy-staff-uid",
    role: "staff",
    rank: "사원",
    branch_id: "branch-a",
    canViewHR: false,
  };

  const delegatorUid = "delegator-manager-uid";

  describe("canSeeApproval", () => {
    it("사원 대리인 + 위임자가 현재 결재자 → true", () => {
      const doc: ApprovalDocLike = {
        id: "doc-1",
        status: "PENDING",
        current_step_index: 0,
        branch_id: "branch-a",
        approval_line: [
          { uid: delegatorUid, step: 0, status: "PENDING" },
          { uid: "next-approver-uid", step: 1, status: "PENDING" },
        ],
      };

      expect(canSeeApproval(staffViewer, doc, [delegatorUid])).toBe(true);
    });

    it("위임자가 지난 단계 결재자 → false", () => {
      const doc: ApprovalDocLike = {
        id: "doc-2",
        status: "PENDING",
        current_step_index: 1,
        branch_id: "branch-a",
        approval_line: [
          { uid: delegatorUid, step: 0, status: "APPROVED" },
          { uid: "current-approver-uid", step: 1, status: "PENDING" },
        ],
      };

      expect(canSeeApproval(staffViewer, doc, [delegatorUid])).toBe(false);
    });

    it("위임자가 다음 단계 결재자 → false", () => {
      const doc: ApprovalDocLike = {
        id: "doc-3",
        status: "PENDING",
        current_step_index: 0,
        branch_id: "branch-a",
        approval_line: [
          { uid: "current-approver-uid", step: 0, status: "PENDING" },
          { uid: delegatorUid, step: 1, status: "PENDING" },
        ],
      };

      expect(canSeeApproval(staffViewer, doc, [delegatorUid])).toBe(false);
    });

    it("문서 완료 상태(APPROVED / REJECTED) → false", () => {
      const approvedDoc: ApprovalDocLike = {
        id: "doc-4",
        status: "APPROVED",
        current_step_index: 0,
        branch_id: "branch-a",
        approval_line: [{ uid: delegatorUid, step: 0, status: "APPROVED" }],
      };
      const rejectedDoc: ApprovalDocLike = {
        id: "doc-5",
        status: "REJECTED",
        current_step_index: 0,
        branch_id: "branch-a",
        approval_line: [{ uid: delegatorUid, step: 0, status: "REJECTED" }],
      };

      expect(canSeeApproval(staffViewer, approvedDoc, [delegatorUid])).toBe(false);
      expect(canSeeApproval(staffViewer, rejectedDoc, [delegatorUid])).toBe(false);
    });

    it("빈 목록(delegatorUids = []) → 기존과 동일(false)", () => {
      const doc: ApprovalDocLike = {
        id: "doc-6",
        status: "PENDING",
        current_step_index: 0,
        branch_id: "branch-a",
        approval_line: [{ uid: delegatorUid, step: 0, status: "PENDING" }],
      };

      expect(canSeeApproval(staffViewer, doc, [])).toBe(false);
      expect(canSeeApproval(staffViewer, doc)).toBe(false);
    });
  });

  describe("canSeeLeave", () => {
    it("사원 대리인 + 위임자가 현재 결재자 → true", () => {
      const leaveDoc: ApprovalDocLike = {
        id: "leave-1",
        status: "PENDING",
        current_step_index: 0,
        approval_line: [
          { uid: delegatorUid, step: 0, status: "PENDING" },
          { uid: "director-uid", step: 1, status: "PENDING" },
        ],
      };

      expect(canSeeLeave(staffViewer, leaveDoc, [delegatorUid])).toBe(true);
    });

    it("위임자가 지난 단계 결재자 → false", () => {
      const leaveDoc: ApprovalDocLike = {
        id: "leave-2",
        status: "PENDING",
        current_step_index: 1,
        approval_line: [
          { uid: delegatorUid, step: 0, status: "APPROVED" },
          { uid: "director-uid", step: 1, status: "PENDING" },
        ],
      };

      expect(canSeeLeave(staffViewer, leaveDoc, [delegatorUid])).toBe(false);
    });

    it("위임자가 다음 단계 결재자 → false", () => {
      const leaveDoc: ApprovalDocLike = {
        id: "leave-3",
        status: "PENDING",
        current_step_index: 0,
        approval_line: [
          { uid: "team-lead-uid", step: 0, status: "PENDING" },
          { uid: delegatorUid, step: 1, status: "PENDING" },
        ],
      };

      expect(canSeeLeave(staffViewer, leaveDoc, [delegatorUid])).toBe(false);
    });

    it("휴가 문서 완료 상태 → false", () => {
      const completedLeave: ApprovalDocLike = {
        id: "leave-4",
        status: "APPROVED",
        current_step_index: 0,
        approval_line: [{ uid: delegatorUid, step: 0, status: "APPROVED" }],
      };

      expect(canSeeLeave(staffViewer, completedLeave, [delegatorUid])).toBe(false);
    });

    it("빈 목록(delegatorUids = []) → 기존과 동일(false)", () => {
      const leaveDoc: ApprovalDocLike = {
        id: "leave-5",
        status: "PENDING",
        current_step_index: 0,
        approval_line: [{ uid: delegatorUid, step: 0, status: "PENDING" }],
      };

      expect(canSeeLeave(staffViewer, leaveDoc, [])).toBe(false);
      expect(canSeeLeave(staffViewer, leaveDoc)).toBe(false);
    });
  });
});
