// Ported from ../immigration (immigrationAccelerator/Accelerator.tsx).
// Admin dashboard: lists all client files.
import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/router";
import { FaSyncAlt, FaPlus, FaSignOutAlt } from "react-icons/fa";
import NewFileModal from "./NewFileModal";
import { getSupabaseBrowser } from "@utils/supabaseClient";

const BASEURL = "/admin";

const Accelerator = () => {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const router = useRouter();

  useEffect(() => {
    fetchFiles();
  }, []);

  const fetchFiles = async () => {
    setLoading(true);
    setFetchError("");
    try {
      const response = await fetch("/api/immigration/get-files");
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok) {
        throw new Error(data?.error || `Failed to load files (HTTP ${response.status}).`);
      }
      setFiles(data);
    } catch (error) {
      console.error("Error fetching files:", error);
      setFetchError(error?.message || "Failed to load files.");
    } finally {
      setLoading(false);
    }
  };

  const sortedFiles = useMemo(() => {
    return [...files]
      .filter(
        (f) =>
          (showArchived || f.status !== "Archived") &&
          f.name.toLowerCase().includes(searchTerm.toLowerCase())
      )
      .sort((a, b) => {
        const dateA = new Date(a.last_edited).getTime();
        const dateB = new Date(b.last_edited).getTime();
        if (dateA !== dateB) return dateB - dateA;

        if (a.type !== b.type) return a.type.localeCompare(b.type);

        return a.name.localeCompare(b.name);
      });
  }, [files, searchTerm, showArchived]);

  if (loading) return <div className="loading-state">Loading your files...</div>;

  const handleCreationSuccess = (id) => {
    router.push(`${BASEURL}/${id}`);
  };

  const handleSignOut = async () => {
    await getSupabaseBrowser().auth.signOut();
    router.push("/admin/login");
  };

  return (
    <div className="immigration-page">
      <header className="dashboard-header">
        <h1>Client Files</h1>
        <div className="header-controls">
          <input
            type="text"
            placeholder="Search by name..."
            className="search-input"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <label className="archive-toggle">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Show archived
          </label>
          <button onClick={fetchFiles} className="refresh-btn">
            <FaSyncAlt />
          </button>
          <button className="btn-primary main-cta" onClick={() => setIsModalOpen(true)}>
            <div className="cta-Icon">
              <FaPlus />
            </div>
          </button>
          <button onClick={handleSignOut} className="refresh-btn" title="Sign out">
            <FaSignOutAlt />
          </button>
        </div>
      </header>

      <NewFileModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={handleCreationSuccess}
      />

      {fetchError && (
        <div className="error-state" role="alert">
          <strong>Could not load files:</strong> {fetchError}
          <button className="btn-secondary" onClick={fetchFiles}>
            Retry
          </button>
        </div>
      )}

      <div className="file-list-container">
        {sortedFiles.length > 0 ? (
          sortedFiles.map((file) => (
            <div
              key={file.id}
              className="file-card"
              onClick={() => router.push(`${BASEURL}/${file.id}`)}
            >
              <div className="file-info">
                <span className="file-name">{file.name}</span>
                <span className="file-type">{file.type}</span>
              </div>
              <div
                className={`status-badge status-${file.status
                  .replace(/\s+/g, "-")
                  .toLowerCase()}`}
              >
                {file.status}
              </div>
            </div>
          ))
        ) : searchTerm.length > 0 ? (
          <div className="empty-state">No files found matching &quot;{searchTerm}&quot;</div>
        ) : (
          <div></div>
        )}
      </div>
    </div>
  );
};

export default Accelerator;
