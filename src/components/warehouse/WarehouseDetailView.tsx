"use client";

import React from "react";
import { useWarehouseDetail } from "@/hooks/useWarehouseDetail";
import WarehouseHeader from "@/components/inventory/WarehouseHeader";
import WarehouseFolderList from "@/components/inventory/WarehouseFolderList";
import DeleteFolderConfirmModal from "@/components/inventory/DeleteFolderConfirmModal";
import ItemTable from "@/components/ItemTable";
import WarehouseCapacityField from "@/components/warehouse/WarehouseCapacityField";
import dynamic from "next/dynamic";

const BarcodeScannerModal = dynamic(() => import("@/components/BarcodeScannerModal"), { ssr: false });

export default function WarehouseDetailView({ listId }: { listId: string }) {
  const {
    list_id,
    appUser,
    canUseScanner,
    canUseExcel,
    listName,
    folders,
    selectedFolderId,
    setSelectedFolderId,
    isScannerOpen,
    setIsScannerOpen,
    newFolderName,
    setNewFolderName,
    newFolderType,
    setNewFolderType,
    isAddingFolder,
    setIsAddingFolder,
    draggedOverFolderId,
    setDraggedOverFolderId,
    editingFolderId,
    setEditingFolderId,
    editingFolderName,
    setEditingFolderName,
    deletingFolder,
    setDeletingFolder,
    deleteOption,
    setDeleteOption,
    generalFolders,
    consumableFolders,
    handleAddFolder,
    handleDrop,
    handleSaveFolderName,
    handleDeleteFolder
  } = useWarehouseDetail(Promise.resolve({ id: listId }));

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      {/* Header */}
      <WarehouseHeader
        listName={listName}
        listId={list_id}
        selectedFolderId={selectedFolderId}
        folders={folders}
        appUser={appUser}
        canUseScanner={canUseScanner}
        canUseExcel={canUseExcel}
        setIsScannerOpen={setIsScannerOpen}
      />

      <div className="mt-2 flex justify-end">
        <WarehouseCapacityField listId={list_id} appUser={appUser} />
      </div>

      {/* Main Content Area */}
      <div className="flex flex-col md:flex-row gap-6 mt-6 flex-1 min-h-0">
        {/* Sidebar / Folder Navigation */}
        <WarehouseFolderList
          folders={folders}
          selectedFolderId={selectedFolderId}
          setSelectedFolderId={setSelectedFolderId}
          draggedOverFolderId={draggedOverFolderId}
          setDraggedOverFolderId={setDraggedOverFolderId}
          editingFolderId={editingFolderId}
          setEditingFolderId={setEditingFolderId}
          editingFolderName={editingFolderName}
          setEditingFolderName={setEditingFolderName}
          isAddingFolder={isAddingFolder}
          setIsAddingFolder={setIsAddingFolder}
          newFolderName={newFolderName}
          setNewFolderName={setNewFolderName}
          newFolderType={newFolderType}
          setNewFolderType={setNewFolderType}
          generalFolders={generalFolders}
          consumableFolders={consumableFolders}
          handleAddFolder={handleAddFolder}
          handleDrop={handleDrop}
          handleSaveFolderName={handleSaveFolderName}
          setDeletingFolder={setDeletingFolder}
        />

        {/* Data Table */}
        <section className="flex-1 flex flex-col min-w-0 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
          <ItemTable 
            listId={list_id} 
            folderId={selectedFolderId} 
            folderType={selectedFolderId === "all" ? "GENERAL" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_type || "GENERAL")}
            folders={folders}
          />
        </section>
      </div>

      {isScannerOpen && (
        <BarcodeScannerModal 
          onClose={() => setIsScannerOpen(false)} 
          listId={list_id} 
        />
      )}

      {/* Delete Folder Option Modal */}
      <DeleteFolderConfirmModal
        deletingFolder={deletingFolder}
        deleteOption={deleteOption}
        setDeleteOption={setDeleteOption}
        onClose={() => setDeletingFolder(null)}
        onConfirm={handleDeleteFolder}
      />
    </main>
  );
}
