import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from './Modal';
import { useApp } from '../store/AppContext';

interface RemoveDocumentModalProps {
  /** Remove every imported document instead of the one in modal.documentId. */
  clearAll?: boolean;
}

export function RemoveDocumentModal({ clearAll = false }: RemoveDocumentModalProps) {
  const { closeModal, modal, documents, getDocumentById, removeDocument, clearAllDocuments } = useApp();
  const [removing, setRemoving] = useState(false);

  const doc = !clearAll && modal.documentId ? getDocumentById(modal.documentId) : undefined;
  const count = documents.length;

  async function handleRemove() {
    setRemoving(true);
    try {
      if (clearAll) await clearAllDocuments();
      else if (doc) await removeDocument(doc.id);
    } finally {
      closeModal();
    }
  }

  return (
    <Modal onClose={closeModal}>
      <div className="flex flex-col items-center px-8 py-10">
        <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mb-5">
          <Trash2 className="w-7 h-7 text-red-500" strokeWidth={2} />
        </div>

        <h2 className="text-[1.125rem] font-semibold text-gray-900 mb-3">
          {clearAll ? 'Clear all documents?' : 'Remove document?'}
        </h2>

        <p className="text-sm text-gray-500 text-center mb-1 leading-relaxed wrap-break-word max-w-full">
          {clearAll ? (
            <>
              All <span className="font-medium text-gray-700">{count}</span>{' '}
              {count === 1 ? 'document' : 'documents'} will be removed from this device.
            </>
          ) : (
            <>
              <span className="font-medium text-gray-700">{doc?.name ?? 'This document'}</span> will be
              removed from this device.
            </>
          )}
        </p>
        <p className="text-sm text-gray-500 text-center mb-7 leading-relaxed">
          To open {clearAll ? 'them' : 'it'} again you'll need to import the file and enter the passkey.
        </p>

        <div className="w-full flex flex-col gap-2.5">
          <button
            onClick={handleRemove}
            disabled={removing}
            className="w-full py-3.5 bg-red-500 hover:bg-red-600 active:bg-red-700 disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer"
          >
            {removing ? 'Removing...' : clearAll ? 'Clear all' : 'Remove'}
          </button>
          <button
            onClick={closeModal}
            disabled={removing}
            className="w-full py-3.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-sm rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}
