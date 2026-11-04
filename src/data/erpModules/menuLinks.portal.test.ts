import { describe, it, expect } from 'vitest';
import { getErpModules } from '../erpModules';

describe('Portal Menu Activation (PORTAL-UI-1 / SPEC §2)', () => {
  const dummyT = (key: string) => key;
  const alwaysEnabled = () => true;

  it('영업 모듈(sales)에 고객 수주 포털(sales?tab=portal) 메뉴가 disabled 해제 상태로 존재한다', () => {
    const modules = getErpModules(dummyT, alwaysEnabled);
    const salesModule = modules.find(m => m.key === 'sales');
    expect(salesModule).toBeDefined();

    const allItems = salesModule!.groups.flatMap(g => g.items);
    const portalItem = allItems.find(i => i.key === 'portal');
    expect(portalItem).toBeDefined();
    expect(portalItem!.href).toBe('/sales?tab=portal');
    expect(portalItem!.disabled).toBeFalsy();
  });
});
