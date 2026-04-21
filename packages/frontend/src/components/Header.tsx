import React from "react";

interface Props {
  onToggleSidebar: () => void;
  onNewChat: () => void;
}

const styles: Record<string, React.CSSProperties> = {
  header: {
    borderBottom: "1px solid #e2e8f0",
    padding: "12px 16px",
    background: "#fff",
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  menuBtn: {
    background: "none",
    border: "1px solid #e2e8f0",
    borderRadius: 6,
    padding: "6px 10px",
    cursor: "pointer",
    fontSize: 16,
    color: "#64748b",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  titleBlock: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: 700,
    color: "#0f172a",
    margin: 0,
  },
  subtitle: {
    fontSize: 13,
    color: "#64748b",
    margin: "2px 0 0",
  },
  newChatBtn: {
    background: "#f1f5f9",
    border: "1px solid #e2e8f0",
    borderRadius: 6,
    padding: "6px 14px",
    fontSize: 13,
    fontWeight: 500,
    color: "#475569",
    cursor: "pointer",
  },
};

export function Header({ onToggleSidebar, onNewChat }: Props) {
  return (
    <header style={styles.header}>
      <button style={styles.menuBtn} onClick={onToggleSidebar} title="Chat history">
        &#9776;
      </button>
      <div style={styles.titleBlock}>
        <h1 style={styles.title}>JCI Compliance Assistant</h1>
        <p style={styles.subtitle}>
          Powered by JCI Hospital Standards 8th Edition
        </p>
      </div>
      <button style={styles.newChatBtn} onClick={onNewChat}>
        + New Chat
      </button>
    </header>
  );
}
