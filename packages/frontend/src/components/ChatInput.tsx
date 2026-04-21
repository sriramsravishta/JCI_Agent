import React, { useRef, useCallback } from "react";

interface Props {
  onSend: (message: string) => void;
  isLoading: boolean;
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    borderTop: "1px solid #e2e8f0",
    padding: 16,
    background: "#fff",
  },
  form: {
    display: "flex",
    gap: 8,
    maxWidth: 800,
    margin: "0 auto",
    alignItems: "flex-end",
  },
  textarea: {
    flex: 1,
    resize: "none",
    border: "1px solid #cbd5e1",
    borderRadius: 8,
    padding: "10px 14px",
    fontSize: 14,
    fontFamily: "inherit",
    lineHeight: 1.5,
    outline: "none",
    overflow: "hidden",
  },
  button: {
    background: "#2563eb",
    color: "#fff",
    border: "none",
    borderRadius: 8,
    padding: "10px 20px",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  buttonDisabled: {
    background: "#94a3b8",
    cursor: "not-allowed",
  },
};

export function ChatInput({ onSend, isLoading }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const maxHeight = parseFloat(getComputedStyle(el).lineHeight) * 4 + 20;
    el.style.height = Math.min(el.scrollHeight, maxHeight) + "px";
  }, []);

  const submit = useCallback(() => {
    const el = ref.current;
    if (!el || isLoading) return;
    const text = el.value.trim();
    if (!text) return;
    onSend(text);
    el.value = "";
    resize();
  }, [onSend, isLoading, resize]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submit();
      }
    },
    [submit]
  );

  return (
    <div style={styles.wrapper}>
      <div style={styles.form}>
        <textarea
          ref={ref}
          rows={1}
          placeholder="Ask about JCI standards..."
          onInput={resize}
          onKeyDown={handleKeyDown}
          style={styles.textarea}
        />
        <button
          onClick={submit}
          disabled={isLoading}
          style={{
            ...styles.button,
            ...(isLoading ? styles.buttonDisabled : {}),
          }}
        >
          Send
        </button>
      </div>
    </div>
  );
}
