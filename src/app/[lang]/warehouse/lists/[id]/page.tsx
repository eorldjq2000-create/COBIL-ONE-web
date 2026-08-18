import React from "react";
import WarehouseDetailView from "@/components/warehouse/WarehouseDetailView";

export default async function ListDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WarehouseDetailView listId={id} />;
}
