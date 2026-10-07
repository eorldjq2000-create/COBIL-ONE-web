import { describe, expect, it } from "vitest";
import { canEdit8D, diff8D, nextStagesFor, STAGE_ORDER } from "./qmsCapa.logic";

describe("qmsCapa.logic", () => {
  describe("nextStagesFor", () => {
    it("각 단계별 전이 가능 목록을 반환한다", () => {
      expect(nextStagesFor("DRAFT")).toEqual(["ISSUED", "CANCELLED"]);
      expect(nextStagesFor("ISSUED")).toEqual(["ROOT_CAUSE_ANALYSIS", "CANCELLED"]);
      expect(nextStagesFor("ROOT_CAUSE_ANALYSIS")).toEqual(["ACTION_PLANNING"]);
      expect(nextStagesFor("ACTION_PLANNING")).toEqual(["IMPLEMENTING"]);
      expect(nextStagesFor("IMPLEMENTING")).toEqual(["VERIFYING"]);
      expect(nextStagesFor("VERIFYING")).toEqual(["CLOSED", "REOPENED"]);
      expect(nextStagesFor("REOPENED")).toEqual(["ROOT_CAUSE_ANALYSIS", "ACTION_PLANNING"]);
      expect(nextStagesFor("CLOSED")).toEqual([]);
      expect(nextStagesFor("CANCELLED")).toEqual([]);
      expect(nextStagesFor("UNKNOWN")).toEqual([]);
    });

    it("STAGE_ORDER의 모든 단계를 처리한다", () => {
      for (const stage of STAGE_ORDER) {
        const next = nextStagesFor(stage);
        expect(Array.isArray(next)).toBe(true);
      }
    });
  });

  describe("canEdit8D", () => {
    it("CLOSED와 CANCELLED 단계에서는 편집이 불가능하다", () => {
      expect(canEdit8D("CLOSED")).toBe(false);
      expect(canEdit8D("CANCELLED")).toBe(false);
    });

    it("그 외 진행 단계에서는 편집이 가능하다", () => {
      expect(canEdit8D("DRAFT")).toBe(true);
      expect(canEdit8D("ISSUED")).toBe(true);
      expect(canEdit8D("ROOT_CAUSE_ANALYSIS")).toBe(true);
      expect(canEdit8D("ACTION_PLANNING")).toBe(true);
      expect(canEdit8D("IMPLEMENTING")).toBe(true);
      expect(canEdit8D("VERIFYING")).toBe(true);
      expect(canEdit8D("REOPENED")).toBe(true);
    });
  });

  describe("diff8D", () => {
    it("변경사항이 없으면 빈 객체를 반환한다", () => {
      const orig = {
        d1_team: ["품질팀", "생산팀"],
        d2_problem: "치수 불량",
        d3_containment: "출고 보류",
        d4_root_cause_5why: ["원인1", "원인2"],
        d5_corrective_action: "금형 수정",
        d6_implementation_plan: "10월 적용",
        d7_prevent_recurrence: "체크리스트 추가",
      };
      const edited = {
        d1_team: "품질팀\n생산팀",
        d2_problem: "치수 불량",
        d3_containment: "출고 보류",
        d4_root_cause_5why: "원인1\n원인2",
        d5_corrective_action: "금형 수정",
        d6_implementation_plan: "10월 적용",
        d7_prevent_recurrence: "체크리스트 추가",
      };
      expect(diff8D(orig, edited)).toEqual({});
    });

    it("문자열 필드 변경 시 해당 필드만 반환한다", () => {
      const orig = { d2_problem: "원래 문제", d3_containment: "동일 조치" };
      const edited = { d2_problem: "수정된 문제", d3_containment: "동일 조치" };
      expect(diff8D(orig, edited)).toEqual({ d2_problem: "수정된 문제" });
    });

    it("배열 필드의 줄바꿈 문자열을 배열로 변환하여 diff를 생성한다", () => {
      const orig = { d1_team: [] };
      const edited = { d1_team: "품질팀\n생산팀\n연구소" };
      expect(diff8D(orig, edited)).toEqual({
        d1_team: ["품질팀", "생산팀", "연구소"],
      });
    });

    it("배열 변환 시 공백 줄 및 전후 공백을 제거한다", () => {
      const orig = { d4_root_cause_5why: ["원인 A"] };
      const edited = { d4_root_cause_5why: "  원인 A  \n\n   \n 원인 B \n" };
      expect(diff8D(orig, edited)).toEqual({
        d4_root_cause_5why: ["원인 A", "원인 B"],
      });
    });

    it("배열에 공백 줄만 추가된 경우 변경 없음으로 판정한다", () => {
      const orig = { d1_team: ["팀1"] };
      const edited = { d1_team: "팀1\n\n   \n" };
      expect(diff8D(orig, edited)).toEqual({});
    });
  });
});
