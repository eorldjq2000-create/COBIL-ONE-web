import { getAvailableTransitions } from "@/lib/state-machines/assertTransition";

export const STAGE_ORDER = [
  "DRAFT",
  "ISSUED",
  "ROOT_CAUSE_ANALYSIS",
  "ACTION_PLANNING",
  "IMPLEMENTING",
  "VERIFYING",
  "CLOSED",
  "REOPENED",
  "CANCELLED",
] as const;

export type CapaStage = (typeof STAGE_ORDER)[number];

export const EIGHT_D_ARRAY_KEYS = ["d1_team", "d4_root_cause_5why"] as const;
export const EIGHT_D_STRING_KEYS = [
  "d2_problem",
  "d3_containment",
  "d5_corrective_action",
  "d6_implementation_plan",
  "d7_prevent_recurrence",
] as const;
export const EIGHT_D_KEYS = [...EIGHT_D_ARRAY_KEYS, ...EIGHT_D_STRING_KEYS] as const;

export function getStageLabel(stage: string, t: (k: string) => string): string {
  switch (stage) {
    case "DRAFT": return t("초안");
    case "ISSUED": return t("발행됨");
    case "ROOT_CAUSE_ANALYSIS": return t("원인 분석");
    case "ACTION_PLANNING": return t("대책 수립");
    case "IMPLEMENTING": return t("실행 중");
    case "VERIFYING": return t("효과성 검증");
    case "CLOSED": return t("종료됨");
    case "REOPENED": return t("재오픈");
    case "CANCELLED": return t("취소됨");
    default: return t("발행됨");
  }
}

export function getNextStageButtonLabel(stage: string, t: (k: string) => string): string {
  switch (stage) {
    case "DRAFT": return t("초안");
    case "ISSUED": return t("발행");
    case "ROOT_CAUSE_ANALYSIS": return t("원인 분석");
    case "ACTION_PLANNING": return t("대책 수립");
    case "IMPLEMENTING": return t("실행");
    case "VERIFYING": return t("검증");
    case "CLOSED": return t("종료");
    case "REOPENED": return t("재오픈");
    case "CANCELLED": return t("취소");
    default: return t("다음 단계");
  }
}

export function capaToForm(capa: any) {
  return {
    d1_team: Array.isArray(capa?.d1_team) ? capa.d1_team.join("\n") : "",
    d2_problem: typeof capa?.d2_problem === "string" ? capa.d2_problem : "",
    d3_containment: typeof capa?.d3_containment === "string" ? capa.d3_containment : "",
    d4_root_cause_5why: Array.isArray(capa?.d4_root_cause_5why)
      ? capa.d4_root_cause_5why.join("\n")
      : (typeof capa?.d4_root_cause_5why === "string" ? capa.d4_root_cause_5why : ""),
    d5_corrective_action: typeof capa?.d5_corrective_action === "string" ? capa.d5_corrective_action : "",
    d6_implementation_plan: typeof capa?.d6_implementation_plan === "string" ? capa.d6_implementation_plan : "",
    d7_prevent_recurrence: typeof capa?.d7_prevent_recurrence === "string" ? capa.d7_prevent_recurrence : "",
  };
}

export function nextStagesFor(stage: string): string[] {
  return getAvailableTransitions("QMS_CAPA", stage);
}

export function canEdit8D(stage: string): boolean {
  return stage !== "CLOSED" && stage !== "CANCELLED";
}

export function diff8D(
  original: Record<string, any>,
  edited: Record<string, any>
): Record<string, any> {
  const diff: Record<string, any> = {};

  for (const key of EIGHT_D_ARRAY_KEYS) {
    if (key in edited) {
      const editedVal = edited[key];
      const parsedLines: string[] = (
        typeof editedVal === "string"
          ? editedVal.split(/\r?\n/)
          : Array.isArray(editedVal)
            ? editedVal
            : []
      )
        .map((s: string) => String(s).trim())
        .filter(Boolean);

      const origVal = original[key];
      const origLines: string[] = Array.isArray(origVal)
        ? origVal.map((s: string) => String(s).trim()).filter(Boolean)
        : [];

      const isSame =
        parsedLines.length === origLines.length &&
        parsedLines.every((item, idx) => item === origLines[idx]);

      if (!isSame) {
        diff[key] = parsedLines;
      }
    }
  }

  for (const key of EIGHT_D_STRING_KEYS) {
    if (key in edited) {
      const origVal = typeof original[key] === "string" ? original[key] : "";
      const editedVal = typeof edited[key] === "string" ? edited[key] : "";
      if (origVal !== editedVal) {
        diff[key] = editedVal;
      }
    }
  }

  return diff;
}
