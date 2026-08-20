import { describe, it, expect } from "vitest";
import {
  getModuleTabs,
  getManualData,
  ManualModuleKey,
} from "./manualDrawerData";

describe("Guide Tour & SlideOver Manual Drawer Verification", () => {
  const dummyT = (key: string) => key;

  it("provides tabs for all 8 core ERP modules", () => {
    const tabs = getModuleTabs(dummyT);
    const expectedModules: ManualModuleKey[] = [
      "dashboard",
      "warehouse",
      "qms",
      "production",
      "finance",
      "sales",
      "hr",
      "approval",
    ];

    expect(tabs.length).toBe(8);
    const tabKeys = tabs.map(t => t.key);
    expectedModules.forEach(mod => {
      expect(tabKeys).toContain(mod);
    });
  });

  it("contains rich manual contents for all 8 core modules without missing keys", () => {
    const manualData = getManualData(dummyT);
    const expectedModules: ManualModuleKey[] = [
      "dashboard",
      "warehouse",
      "qms",
      "production",
      "finance",
      "sales",
      "hr",
      "approval",
    ];

    expectedModules.forEach(mod => {
      const items = manualData[mod];
      expect(items).toBeDefined();
      expect(items.length).toBeGreaterThan(0);
      items.forEach(item => {
        expect(item.id).toBeTruthy();
        expect(item.title).toBeTruthy();
        expect(item.summary).toBeTruthy();
        expect(Array.isArray(item.details)).toBe(true);
        expect(item.details.length).toBeGreaterThan(0);
      });
    });
  });

  it("ensures warehouse manual contains ABC-XYZ and mobile barcode instructions", () => {
    const manualData = getManualData(dummyT);
    const whItems = manualData.warehouse;
    expect(whItems.length).toBeGreaterThanOrEqual(2);
    expect(whItems[0].title).toContain("ABC-XYZ");
    expect(whItems[1].title).toContain("모바일 바코드");
  });
});
