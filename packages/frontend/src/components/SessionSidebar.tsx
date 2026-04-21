import React from "react";
import { SavedSession } from "../types";

interface Props {
  sessions: SavedSession[];
  currentSessionId: string | null;
  onSelect: (session: SavedSession) => void;
  onNewChat: () => void;
  onDelete: (sessionId: string) => void;
  isOpen: boolean;
  onClose: () => void;
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.2)",
    zIndex: 100,
  },
  sidebar: {
    position: "fixed",
    top: 0,
    left: 0,
    bottom: 0,
    width: 300,
    background: "#fff",
    borderRight: "1px solid #e2e8f0",
    zIndex: 101,
    display: "flex",
    flexDirection: "column",
    boxShadow: "4px 0 12px rgba(0,0,0,0.05)",
  },
  header: {
    padding: "16px 20px",
    borderBottom: "1px solid #e2e8f0",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontSize: 15,
    fontWeight: 700,
    color: "#0f172a",
    margin: 0,
  },
  newBtn: {
    background: "#2563eb",
    color: "#fff",
    border: "none",
    borderRadius: 6,
    padding: "6px 14px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
  list: {
    flex: 1,
    overflowY: "auto",
    padding: "8px 0",
  },
  item: {
    padding: "12px 20px",
    cursor: "pointer",
    borderBottom: "1px solid #f1f5f9",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  itemActive: {
    background: "#eff6ff",
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: 500,
    color: "#1e293b",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  itemDate: {
    fontSize: 11,
    color: "#94a3b8",
    marginTop: 2,
  },
  deleteBtn: {
    background: "none",
    border: "none",
    color: "#94a3b8",
    cursor: "pointer",
    fontSize: 16,
    padding: "2px 6px",
    borderRadius: 4,
    flexShrink: 0,
    marginLeft: 8,
    lineHeight: 1,
  },
  empty: {
    padding: 20,
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 13,
  },
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return d.toLocaleDateString();
}

export function SessionSidebar({
  sessions,
  currentSessionId,
  onSelect,
  onNewChat,
  onDelete,
  isOpen,
  onClose,
}: Props) {
  if (!isOpen) return null;

  return (
    <>
      <div style={styles.overlay} onClick={onClose} />
      <div style={styles.sidebar}>
        <div style={styles.header}>
          <h2 style={styles.title}>Chat History</h2>
          <button
            style={styles.newBtn}
            onClick={() => {
              onNewChat();
              onClose();
            }}
          >
            + New Chat
          </button>
        </div>
        <div style={styles.list}>
          {sessions.length === 0 ? (
            <div style={styles.empty}>No conversations yet</div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                style={{
                  ...styles.item,
                  ...(s.id === currentSessionId ? styles.itemActive : {}),
                }}
                onClick={() => {
                  onSelect(s);
                  onClose();
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={styles.itemTitle}>{s.title}</div>
                  <div style={styles.itemDate}>{formatDate(s.updatedAt)}</div>
                </div>
                <button
                  style={styles.deleteBtn}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(s.id);
                  }}
                  title="Delete"
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
