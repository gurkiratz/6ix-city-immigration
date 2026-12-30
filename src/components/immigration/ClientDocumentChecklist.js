import React, { useState } from "react";
import { getAnswers, isDocumentVisible } from "../../utils/immigration/formRules";
const ClientDocumentChecklist = ({ initialDocs, sections = [] }) => {
  const [documents, setDocuments] = useState(initialDocs);
  const [isSaving, setIsSaving] = useState(false);
  const answers = getAnswers(sections);
  const visibleDocuments = documents.filter((doc) => isDocumentVisible(doc, answers));
  const handleToggle = async (docId, currentStatus) => {
    const newStatus = !currentStatus;
    setDocuments(
      (prev) => prev.map((doc) => doc.id === docId ? { ...doc, is_client_completed: newStatus } : doc)
    );
    setIsSaving(true);
    try {
      const res = await fetch("/api/immigration/update-client-document-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: docId,
          is_client_completed: newStatus
        })
      });
      if (!res.ok) throw new Error("Failed to update document status.");
    } catch (error) {
      console.error("Failed to update document status:", error);
      setDocuments(
        (prev) => prev.map((doc) => doc.id === docId ? { ...doc, is_client_completed: currentStatus } : doc)
      );
      alert("Failed to save your checklist progress. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };
  return <div className="client-checklist-container">
      <div className="checklist-header">
        <h2>Document Checklist</h2>
        <p>You can check off the documents as you gather them for your own record keeping.</p>
      </div>

      <ul className="client-doc-list">
        {visibleDocuments.map((doc) => <li
    key={doc.id}
    className={`client-doc-item ${doc.is_client_completed ? "completed" : ""}`}
  >
            <label className="checkbox-label">
              <input
    type="checkbox"
    className="doc-checkbox"
    checked={doc.is_client_completed}
    onChange={() => handleToggle(doc.id, doc.is_client_completed)}
    disabled={isSaving}
  />
              <div className="doc-details">
                <span className="doc-name">{doc.label}</span>
                {doc.description && <span className="doc-description">{doc.description}</span>}
              </div>
            </label>
          </li>)}
      </ul>
    </div>;
};
var ClientDocumentChecklist_default = ClientDocumentChecklist;
export {
  ClientDocumentChecklist_default as default
};
