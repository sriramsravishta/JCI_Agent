import React, { useState, useEffect } from "react";

const ANIMATION_CSS = `
@keyframes jci-pulse-glow {
  0%, 100% {
    opacity: 0.4;
    box-shadow: 0 0 0 0 rgba(59, 130, 246, 0);
    background: #eff6ff;
  }
  50% {
    opacity: 1;
    box-shadow: 0 0 12px 2px rgba(59, 130, 246, 0.15);
    background: #dbeafe;
  }
}

@keyframes jci-scan {
  0% { left: -20%; opacity: 0; }
  10% { opacity: 1; }
  90% { opacity: 1; }
  100% { left: 120%; opacity: 0; }
}

@keyframes jci-border-pulse {
  0%, 100% { border-color: #e2e8f0; }
  50% { border-color: #93c5fd; }
}

@keyframes jci-dot-bounce {
  0%, 80%, 100% { transform: scale(0); opacity: 0.5; }
  40% { transform: scale(1); opacity: 1; }
}

@keyframes jci-fade-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
`;

const phases = [
  "Searching JCI standards...",
  "Analyzing relevant sections...",
  "Generating response...",
];

const sourcePills = [
  "IPSG Standards",
  "Patient Care",
  "Facility Mgmt",
  "Staff Education",
];

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    display: "flex",
    justifyContent: "flex-start",
    marginBottom: 16,
  },
  card: {
    background: "#fff",
    borderRadius: 12,
    padding: "20px 24px",
    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
    border: "1.5px solid #e2e8f0",
    maxWidth: "75%",
    minWidth: 320,
    position: "relative" as const,
    overflow: "hidden",
    animation: "jci-fade-in 0.3s ease-out, jci-border-pulse 2s ease-in-out infinite",
  },
  pillRow: {
    display: "flex",
    gap: 8,
    marginBottom: 16,
    flexWrap: "wrap" as const,
  },
  pill: {
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 600,
    color: "#1d4ed8",
    background: "#eff6ff",
  },
  scanTrack: {
    position: "relative" as const,
    height: 2,
    background: "#f1f5f9",
    borderRadius: 1,
    marginBottom: 16,
    overflow: "hidden",
  },
  scanBar: {
    position: "absolute" as const,
    top: 0,
    width: "30%",
    height: "100%",
    background: "linear-gradient(90deg, transparent, #3b82f6, transparent)",
    borderRadius: 1,
    animation: "jci-scan 2s ease-in-out infinite",
  },
  phaseRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  phaseText: {
    fontSize: 13,
    color: "#64748b",
    fontWeight: 500,
  },
  dotsContainer: {
    display: "inline-flex",
    gap: 3,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: "50%",
    background: "#3b82f6",
    display: "inline-block",
  },
};

export function SearchAnimation() {
  const [phaseIndex, setPhaseIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setPhaseIndex((prev) => (prev + 1) % phases.length);
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <style>{ANIMATION_CSS}</style>
      <div style={styles.wrapper}>
        <div style={styles.card}>
          <div style={styles.pillRow}>
            {sourcePills.map((pill, i) => (
              <div
                key={pill}
                style={{
                  ...styles.pill,
                  animation: "jci-pulse-glow 2s ease-in-out infinite",
                  animationDelay: `${i * 0.4}s`,
                }}
              >
                {pill}
              </div>
            ))}
          </div>

          <div style={styles.scanTrack}>
            <div style={styles.scanBar} />
          </div>

          <div style={styles.phaseRow}>
            <span style={styles.phaseText}>{phases[phaseIndex]}</span>
            <span style={styles.dotsContainer}>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  style={{
                    ...styles.dot,
                    animation: "jci-dot-bounce 1.4s ease-in-out infinite",
                    animationDelay: `${i * 0.16}s`,
                  }}
                />
              ))}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
