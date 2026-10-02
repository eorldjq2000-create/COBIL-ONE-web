import { describe, expect, it } from "vitest";
import { buildLeaveDecisionBody } from "./useLeaveDecision";

describe("buildLeaveDecisionBody", () => {
  it("승인(APPROVED) 요청 본문을 올바르게 생성한다 (comment 없음)", () => {
    const result = buildLeaveDecisionBody("leave-001", "APPROVED");

    expect(result).toEqual({
      collectionName: "LeaveRequests",
      approvalId: "leave-001",
      approvalAction: "APPROVED",
    });
    expect(result.comment).toBeUndefined();
  });

  it("반려(REJECTED) 요청 본문을 사유(comment)와 함께 올바르게 생성한다", () => {
    const result = buildLeaveDecisionBody(
      "leave-002",
      "REJECTED",
      "프로젝트 마감 일정으로 인한 반려"
    );

    expect(result).toEqual({
      collectionName: "LeaveRequests",
      approvalId: "leave-002",
      approvalAction: "REJECTED",
      comment: "프로젝트 마감 일정으로 인한 반려",
    });
  });

  it("comment가 undefined일 때 comment 속성을 포함하지 않는다", () => {
    const result = buildLeaveDecisionBody("leave-003", "APPROVED", undefined);

    expect(result).toEqual({
      collectionName: "LeaveRequests",
      approvalId: "leave-003",
      approvalAction: "APPROVED",
    });
    expect("comment" in result).toBe(false);
  });

  it("comment가 공백 문자열일 때 comment 속성을 포함하지 않는다", () => {
    const result = buildLeaveDecisionBody("leave-004", "REJECTED", "   ");

    expect(result).toEqual({
      collectionName: "LeaveRequests",
      approvalId: "leave-004",
      approvalAction: "REJECTED",
    });
    expect("comment" in result).toBe(false);
  });
});
