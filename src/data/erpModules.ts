import { getOperationModules } from './erpModules/operations'
import { getBusinessModules } from './erpModules/business'
import { ErpModuleDef } from './erpModules/types'

export type { ErpModuleDef, ErpGroup, ErpSubItem } from './erpModules/types'

export function getErpModules(t: any, hasModule: (id: string) => boolean): ErpModuleDef[] {
  return [
    ...getOperationModules(t, hasModule),
    ...getBusinessModules(t, hasModule)
  ]
}
