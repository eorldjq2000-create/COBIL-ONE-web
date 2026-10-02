import { describe, it, expect } from "vitest";
import { splitPages, sanitizePdfFileName } from "./exportElementToPdf";

describe("exportElementToPdf pure helpers", () => {
  describe("splitPages", () => {
    it("splits 2500px into 3 pages of 1000px height", () => {
      expect(splitPages(2500, 1000)).toEqual([0, 1000, 2000]);
    });

    it("returns single page for exact page height match", () => {
      expect(splitPages(1000, 1000)).toEqual([0]);
    });

    it("returns single page when canvas is shorter than page height", () => {
      expect(splitPages(500, 1000)).toEqual([0]);
    });

    it("handles zero or negative dimensions safely", () => {
      expect(splitPages(0, 1000)).toEqual([0]);
      expect(splitPages(1000, 0)).toEqual([0]);
    });
  });

  describe("sanitizePdfFileName", () => {
    it("replaces invalid file name characters with underscores", () => {
      const raw = '거래명세표\\/:*?"<>|테스트';
      expect(sanitizePdfFileName(raw)).toBe("거래명세표_________테스트");
    });

    it("trims whitespace from file name", () => {
      expect(sanitizePdfFileName("  견적서_20261002  ")).toBe("견적서_20261002");
    });

    it("falls back to default when empty", () => {
      expect(sanitizePdfFileName("   ")).toBe("document");
    });
  });
});
