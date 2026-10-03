import { describe, expect, it } from "vitest";
import {
  canSeeApproval,
  canSeeLeave,
  type Viewer,
  type ApprovalDocLike,
} from "./approvalDocVisibility";

describe("approvalDocVisibility", () => {
  describe("canSeeLeave", () => {
    const staff: Viewer = { uid: "user-staff-1", role: "staff", rank: "사원", canViewHR: false };

    it("사원이 본인 휴가 true", () => {
      expect(canSeeLeave(staff, { uid: "user-staff-1" })).toBe(true);
    });

    it("사원이 타인 휴가 false", () => {
      expect(canSeeLeave(staff, { uid: "other-user" })).toBe(false);
    });

    it("결재선(approverUid) 포함 휴가 true", () => {
      const doc: ApprovalDocLike = { uid: "other", approval_line: [{ approverUid: "user-staff-1" }] };
      expect(canSeeLeave(staff, doc)).toBe(true);
    });

    it("결재선(uid 키) 포함 true", () => {
      const doc: ApprovalDocLike = { uid: "other", approval_line: [{ uid: "user-staff-1" }] };
      expect(canSeeLeave(staff, doc)).toBe(true);
    });

    it("이사 타인 휴가 true", () => {
      const v: Viewer = { uid: "u-dir", role: "staff", rank: "이사", canViewHR: false };
      expect(canSeeLeave(v, { uid: "other" })).toBe(true);
    });

    it("canViewHR 사원 타인 휴가 true", () => {
      const v: Viewer = { uid: "u-hr", role: "staff", rank: "사원", canViewHR: true };
      expect(canSeeLeave(v, { uid: "other" })).toBe(true);
    });

    it("직급 '고문' → 사원 취급 false", () => {
      const v: Viewer = { uid: "u-adv", role: "staff", rank: "고문", canViewHR: false };
      expect(canSeeLeave(v, { uid: "other" })).toBe(false);
    });

    it("직급 'constructor' → 사원 취급 false", () => {
      const v: Viewer = { uid: "u-proto", role: "staff", rank: "constructor", canViewHR: false };
      expect(canSeeLeave(v, { uid: "other" })).toBe(false);
    });

    it("master 또는 admin 타인 휴가 true", () => {
      expect(canSeeLeave({ uid: "m", role: "master", canViewHR: false }, { uid: "other" })).toBe(true);
      expect(canSeeLeave({ uid: "a", role: "admin", canViewHR: false }, { uid: "other" })).toBe(true);
    });
  });

  describe("canSeeApproval", () => {
    it("지점 A 사원이 지점 B 문서 false", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "사원", branch_id: "branch-a", canViewHR: false };
      expect(canSeeApproval(v, { uid: "other", branch_id: "branch-b" })).toBe(false);
    });

    it("본사 사원 true", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "이사", branch_id: "HQ", canViewHR: false };
      expect(canSeeApproval(v, { uid: "other", branch_id: "branch-b" })).toBe(true);
    });

    it("branch_id null true", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "이사", branch_id: "HQ", canViewHR: false };
      expect(canSeeApproval(v, { uid: "other", branch_id: null })).toBe(true);
    });

    it("본인 기안 다른 지점 true", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "사원", branch_id: "branch-a", canViewHR: false };
      expect(canSeeApproval(v, { requester_uid: "u1", branch_id: "branch-b" })).toBe(true);
    });

    it("같은 지점 사원 문서 true", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "이사", branch_id: "branch-a", canViewHR: false };
      expect(canSeeApproval(v, { uid: "other", branch_id: "branch-a" })).toBe(true);
    });

    it("지점 null 사용자가 지점 '강남' 문서 true", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "이사", branch_id: null, canViewHR: false };
      expect(canSeeApproval(v, { branch_id: "강남" })).toBe(true);
    });

    it("사용자 '강남'이 문서 branch_id '부산' false", () => {
      const v: Viewer = { uid: "u1", role: "staff", branch_id: "강남", canViewHR: false };
      expect(canSeeApproval(v, { branch_id: "부산" })).toBe(false);
    });

    it("사용자 '강남'이 문서 branch_id 없고 branch '부산' 인 문서 true(branch 무시)", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "이사", branch_id: "부산", canViewHR: false };
      expect(canSeeApproval(v, { branch: "부산" })).toBe(true);
    });

    it("사용자 branch_id 없고 branch '강남'(branch 무시 → HQ) 이 branch_id '부산' 문서 true", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "이사", canViewHR: false };
      expect(canSeeApproval(v, { branch_id: "부산" })).toBe(true);
    });

    it("사용자 '강남'이 결재선 uid 로 포함된 '부산' 문서 true", () => {
      const v: Viewer = { uid: "u1", role: "staff", branch_id: "강남", canViewHR: false };
      expect(canSeeApproval(v, { branch_id: "부산", approval_line: [{ uid: "u1" }] })).toBe(true);
    });

    it("approverUid 로 포함 true", () => {
      const v: Viewer = { uid: "u1", role: "staff", branch_id: "강남", canViewHR: false };
      expect(canSeeApproval(v, { branch_id: "부산", approval_line: [{ approverUid: "u1" }] })).toBe(true);
    });

    it("직급 '대표' role staff 가 '부산' 문서 true·타인 휴가 true", () => {
      const v: Viewer = { uid: "u1", role: "staff", rank: "대표", branch_id: "강남", canViewHR: false };
      expect(canSeeApproval(v, { branch_id: "부산" })).toBe(true);
      expect(canSeeLeave(v, { uid: "other-user" })).toBe(true);
    });
  });
});
