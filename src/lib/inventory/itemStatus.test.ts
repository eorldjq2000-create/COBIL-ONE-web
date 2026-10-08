import { describe, it, expect } from "vitest";
import { calculateItemStatus } from "./itemStatus";

describe("calculateItemStatus", () => {
  it("0 수량은 품절을 반환한다", () => {
    expect(calculateItemStatus(0, 10)).toBe("품절");
  });

  it("음수 수량(-1)은 품절을 반환한다", () => {
    expect(calculateItemStatus(-1, 10)).toBe("품절");
  });

  it("안전재고 10 기준 수량 9는 부족을 반환한다", () => {
    expect(calculateItemStatus(9, 10)).toBe("부족");
  });

  it("안전재고 10 기준 수량 10은 정상을 반환한다", () => {
    expect(calculateItemStatus(10, 10)).toBe("정상");
  });

  it("안전재고 0 기준 수량 0은 품절을 반환한다", () => {
    expect(calculateItemStatus(0, 0)).toBe("품절");
  });

  it("NaN 입력 시 정본과 동일하게 정상을 반환한다", () => {
    expect(calculateItemStatus(NaN, 10)).toBe("정상");
    expect(calculateItemStatus(10, NaN)).toBe("정상");
    expect(calculateItemStatus(NaN, NaN)).toBe("정상");
  });
});
