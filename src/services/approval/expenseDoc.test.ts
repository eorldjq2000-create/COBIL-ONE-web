import { describe, expect, it } from "vitest";
import { isExpenseDoc } from "./expenseDoc";

describe("isExpenseDoc", () => {
  it("doc_type이 '지출결의서'이면 true", () => {
    expect(isExpenseDoc({ doc_type: "지출결의서" })).toBe(true);
  });

  it("doc_type이 'EXPENSE'이면 true", () => {
    expect(isExpenseDoc({ doc_type: "EXPENSE" })).toBe(true);
  });

  it("type이 '지출결의서' 또는 'EXPENSE'이면 true", () => {
    expect(isExpenseDoc({ type: "지출결의서" })).toBe(true);
    expect(isExpenseDoc({ type: "EXPENSE" })).toBe(true);
  });

  it("제목에 '지출결의'가 포함되어도 doc_type이 다르면 false", () => {
    expect(isExpenseDoc({ doc_type: "일반기안", title: "지출결의 요청의 건" })).toBe(false);
    expect(isExpenseDoc({ title: "3월 지출결의서 보고" })).toBe(false);
  });

  it("휴가신청서나 일반 문서는 false", () => {
    expect(isExpenseDoc({ doc_type: "휴가신청서" })).toBe(false);
    expect(isExpenseDoc({ doc_type: "품의서" })).toBe(false);
    expect(isExpenseDoc({})).toBe(false);
    expect(isExpenseDoc(null)).toBe(false);
    expect(isExpenseDoc(undefined)).toBe(false);
  });
});
