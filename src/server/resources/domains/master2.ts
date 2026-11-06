import type { ResourceDef } from '../types';
import { master2PartyResources } from './master2_party';
import { master2ItemResources } from './master2_item';
import { master2CrmResources } from './master2_crm';
import { master2EcoResources } from './master2_eco';
import { master2ProjectResources } from './master2_project';

// 도메인 지도 2·3·4·10·20절. parties·items 는 master.ts 가 이미 등록했다.
export const master2Resources: ResourceDef[] = [
  ...master2PartyResources,
  ...master2ItemResources,
  ...master2CrmResources,
  ...master2EcoResources,
  ...master2ProjectResources,
];
