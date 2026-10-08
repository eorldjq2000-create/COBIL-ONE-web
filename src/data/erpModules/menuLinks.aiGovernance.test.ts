import { describe, it, expect } from "vitest";
import { getErpCategories } from "./categories";
import { resolveItemAccess } from "./menuAccess";
import type { CategoryItem } from "./types";

describe("AI Governance Menu Link", () => {
  const dummyT = (key: string) => key;
  const allModulesEnabled = () => true;

  it("verifies /ai-governance exists exactly once in categories tree inside analytics group", () => {
    const categories = getErpCategories(dummyT, allModulesEnabled);

    const matchingItems: { categoryKey: string; groupKey: string; item: CategoryItem }[] = [];
    for (const cat of categories) {
      for (const grp of cat.groups || []) {
        for (const itm of grp.items || []) {
          if (itm.href === "/ai-governance") {
            matchingItems.push({ categoryKey: cat.key, groupKey: grp.key, item: itm });
          }
        }
      }
    }

    expect(matchingItems).toHaveLength(1);
    const { categoryKey, groupKey, item } = matchingItems[0];
    expect(categoryKey).toBe("cat-management");
    expect(groupKey).toBe("analytics");
    expect(item.key).toBe("ai-governance");
    expect(item.restricted).toBe(true);
    expect(item.requiredRole).toContain("master");
    expect(item.requiredRole).toContain("admin");
  });

  it("verifies menuAccess resolves correctly for master/admin vs staff", () => {
    const categories = getErpCategories(dummyT, allModulesEnabled);
    const mgmtCat = categories.find(c => c.key === "cat-management");
    expect(mgmtCat).toBeDefined();
    const analyticsGroup = mgmtCat!.groups.find(g => g.key === "analytics");
    expect(analyticsGroup).toBeDefined();
    const aiGovItem = analyticsGroup!.items.find(i => i.href === "/ai-governance");
    expect(aiGovItem).toBeDefined();

    const dummyContext = {
      modulesByKey: {},
      globalMenus: {},
      hasPermission: () => true,
    };

    const masterAccess = resolveItemAccess(aiGovItem!, {
      ...dummyContext,
      appUser: { role: "master" },
    });
    expect(masterAccess.hidden).toBe(false);
    expect(masterAccess.lock).toBeNull();

    const adminAccess = resolveItemAccess(aiGovItem!, {
      ...dummyContext,
      appUser: { role: "admin" },
    });
    expect(adminAccess.hidden).toBe(false);
    expect(adminAccess.lock).toBeNull();

    const staffAccess = resolveItemAccess(aiGovItem!, {
      ...dummyContext,
      appUser: { role: "staff" },
    });
    expect(staffAccess.lock).toBe("role");
  });
});
