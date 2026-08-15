"use client";

import React from 'react';
import CollectionSummaryCards from './collections/CollectionSummaryCards';
import ClientReceivablesAccordion from './collections/ClientReceivablesAccordion';
import CollectionLogsTable from './collections/CollectionLogsTable';

interface CollectionsTabProps {
  collections: any[];
  clientReceivables: any[];
  canWrite: boolean;
  setShowCollectionForm: (show: boolean) => void;
  handleDeleteCollection: (id: string) => void;
}

export default function CollectionsTab({
  collections,
  clientReceivables,
  canWrite,
  setShowCollectionForm,
  handleDeleteCollection,
}: CollectionsTabProps) {
  return (
    <div className="space-y-6">
      <CollectionSummaryCards clientReceivables={clientReceivables} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ClientReceivablesAccordion clientReceivables={clientReceivables} />
        <CollectionLogsTable
          collections={collections}
          canWrite={canWrite}
          setShowCollectionForm={setShowCollectionForm}
          handleDeleteCollection={handleDeleteCollection}
        />
      </div>
    </div>
  );
}
