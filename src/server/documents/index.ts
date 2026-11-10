import { getResource, registerResources } from '../resources';
import { sampleDocuments, sampleResources } from './domains/sample';
import {
  purchaseRequisitionDocuments,
  purchaseRequisitionResources,
} from './domains/purchase-requisition';
import { getDocument as registryGetDocument, registerDocuments } from './registry';

export function initDefaultDocuments(): void {
  for (const resource of sampleResources) {
    if (!getResource(resource.name)) registerResources([resource]);
  }
  for (const document of sampleDocuments) {
    if (!registryGetDocument(document.name)) registerDocuments([document]);
  }
}

initDefaultDocuments();

export function getDocument(name: string) {
  initDefaultDocuments();
  if (name === 'purchase-requisitions' && !registryGetDocument('purchase-requisitions')) {
    for (const resource of purchaseRequisitionResources) {
      if (!getResource(resource.name)) registerResources([resource]);
    }
    for (const document of purchaseRequisitionDocuments) {
      if (!registryGetDocument(document.name)) registerDocuments([document]);
    }
  }
  return registryGetDocument(name);
}

export { registerDocuments, clearRegistry, getAllDocuments } from './registry';
export type { DocumentDef, RegisteredDocument } from './types';
