import { describe, expect, it } from "vitest";
import { createErrorLogGate } from "./errorLogDedupe";

describe("createErrorLogGate", () => {
  it("같은 에러 100회 → 전송 1회", () => {
    const gate = createErrorLogGate();
    const sent = Array.from({ length: 100 }, () => gate.shouldSend("TypeError: x/ko/dashboard")).filter(Boolean);
    expect(sent).toHaveLength(1);
  });

  it("서로 다른 25개 → 20개까지만", () => {
    const gate = createErrorLogGate();
    const sent = Array.from({ length: 25 }, (_, i) => gate.shouldSend(`err-${i}`)).filter(Boolean);
    expect(sent).toHaveLength(20);
  });

  it("상한은 인자로 조정", () => {
    const gate = createErrorLogGate(2);
    expect([gate.shouldSend("a"), gate.shouldSend("b"), gate.shouldSend("c")]).toEqual([true, true, false]);
  });
});
