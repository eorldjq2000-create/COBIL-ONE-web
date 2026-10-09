import { describe, it, expect } from "vitest";
import { visiblePendingQueue } from "./pendingQueueView.logic";

describe("visiblePendingQueue", () => {
  it("handles empty array by returning an empty array", () => {
    const input: { id: string; _flushedAt?: number }[] = [];
    const result = visiblePendingQueue(input);
    expect(result).toEqual([]);
    expect(result).toHaveLength(0);
  });

  it("returns all items when all are unflushed (전부 미전송)", () => {
    const input: { id: string; action: string; _flushedAt?: number }[] = [
      { id: "1", action: "create" },
      { id: "2", action: "update" },
      { id: "3", action: "set" },
    ];
    const result = visiblePendingQueue(input);
    expect(result).toEqual(input);
    expect(result).toHaveLength(3);
  });

  it("filters out flushed items while preserving original order of unflushed items (섞임)", () => {
    const input: { id: string; name: string; _flushedAt?: number }[] = [
      { id: "1", name: "A" },
      { id: "2", name: "B", _flushedAt: 1728443900 },
      { id: "3", name: "C" },
      { id: "4", name: "D", _flushedAt: 1728443910 },
      { id: "5", name: "E" },
    ];
    const result = visiblePendingQueue(input);
    expect(result).toEqual([
      { id: "1", name: "A" },
      { id: "3", name: "C" },
      { id: "5", name: "E" },
    ]);
  });

  it("returns 0 items when all items are flushed (전부 보냄 → 0)", () => {
    const input: { id: string; _flushedAt?: number }[] = [
      { id: "1", _flushedAt: 1728443900 },
      { id: "2", _flushedAt: 1728443905 },
    ];
    const result = visiblePendingQueue(input);
    expect(result).toEqual([]);
    expect(result).toHaveLength(0);
  });

  it("ensures original array immutability (원본 배열 불변)", () => {
    const input: { id: string; _flushedAt?: number }[] = [
      { id: "1", _flushedAt: 100 },
      { id: "2" },
    ];
    const inputSnapshot = [...input];
    const result = visiblePendingQueue(input);

    expect(result).toEqual([{ id: "2" }]);
    expect(result).not.toBe(input);
    expect(input).toEqual(inputSnapshot);
  });

  it("treats _flushedAt: 0 as unflushed (truthy 판정과 일치: !q._flushedAt)", () => {
    const input: { id: string; _flushedAt?: number }[] = [
      { id: "1", _flushedAt: 0 },
      { id: "2", _flushedAt: 1728443900 },
    ];
    const result = visiblePendingQueue(input);
    expect(result).toEqual([{ id: "1", _flushedAt: 0 }]);
  });
});
