import type { ResourceDef } from '../types';
import { groupwareBoardResources } from './groupware_service_board';
import { groupwareDocNotiResources } from './groupware_service_doc_noti';
import { helpdeskResources } from './groupware_service_helpdesk';
import { customerServiceResources } from './groupware_service_service';
import { rentalResources } from './groupware_service_rental';
import { ehsResources } from './groupware_service_ehs';

export const groupwareserviceResources: ResourceDef[] = [
  ...groupwareBoardResources,
  ...groupwareDocNotiResources,
  ...helpdeskResources,
  ...customerServiceResources,
  ...rentalResources,
  ...ehsResources,
];
