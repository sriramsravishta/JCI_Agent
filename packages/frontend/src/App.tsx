import { useReducer, useRef, useEffect, useCallback, useState } from "react";
import { ChatState, ChatMessage, SavedSession } from "./types";
import { streamChat } from "./api/chatApi";
import { Header } from "./components/Header";
import { MessageBubble } from "./components/MessageBubble";
import { ChatInput } from "./components/ChatInput";
import { LoadingBubble, EmptyState } from "./components/MessageBubble";
import { SessionSidebar } from "./components/SessionSidebar";

// --- localStorage helpers ---

const SESSIONS_INDEX_KEY = "jci_sessions_index";
const SESSION_KEY = "jci_session_id";
const messagesKey = (id: string) => `jci_messages_${id}`;

function getSavedSessions(): SavedSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_INDEX_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSessionToStorage(sessionId: string, messages: ChatMessage[]): void {
  localStorage.setItem(messagesKey(sessionId), JSON.stringify(messages));

  const sessions = getSavedSessions();
  const firstUserMsg = messages.find((m) => m.role === "user");
  const title = firstUserMsg
    ? firstUserMsg.content.slice(0, 60) + (firstUserMsg.content.length > 60 ? "..." : "")
    : "New conversation";

  const existing = sessions.findIndex((s) => s.id === sessionId);
  const entry: SavedSession = { id: sessionId, title, updatedAt: new Date().toISOString() };

  if (existing >= 0) {
    sessions[existing] = entry;
  } else {
    sessions.unshift(entry);
  }

  localStorage.setItem(SESSIONS_INDEX_KEY, JSON.stringify(sessions));
}

function loadSessionMessages(sessionId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(messagesKey(sessionId));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function deleteSessionFromStorage(sessionId: string): void {
  localStorage.removeItem(messagesKey(sessionId));
  const sessions = getSavedSessions().filter((s) => s.id !== sessionId);
  localStorage.setItem(SESSIONS_INDEX_KEY, JSON.stringify(sessions));
}

// --- Reducer ---

type Action =
  | { type: "SET_SESSION"; sessionId: string }
  | { type: "ADD_MESSAGE"; message: ChatMessage }
  | { type: "APPEND_TOKEN"; token: string }
  | { type: "FINISH"; citations: ChatMessage["citations"]; confidence: ChatMessage["confidence"] }
  | { type: "SET_LOADING"; isLoading: boolean }
  | { type: "SET_ERROR"; error: string }
  | { type: "LOAD_SESSION"; sessionId: string; messages: ChatMessage[] }
  | { type: "NEW_CHAT" };

function reducer(state: ChatState, action: Action): ChatState {
  switch (action.type) {
    case "SET_SESSION":
      return { ...state, sessionId: action.sessionId };
    case "ADD_MESSAGE":
      return { ...state, messages: [...state.messages, action.message] };
    case "APPEND_TOKEN": {
      const msgs = [...state.messages];
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant") {
        msgs[msgs.length - 1] = { ...last, content: last.content + action.token };
      }
      return { ...state, messages: msgs };
    }
    case "FINISH": {
      const msgs = [...state.messages];
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant") {
        msgs[msgs.length - 1] = {
          ...last,
          citations: action.citations,
          confidence: action.confidence,
        };
      }
      return { ...state, messages: msgs, isLoading: false };
    }
    case "SET_LOADING":
      return { ...state, isLoading: action.isLoading, error: null };
    case "SET_ERROR": {
      let msgs = state.messages;
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant" && last.content === "") {
        msgs = msgs.slice(0, -1);
      }
      return { ...state, messages: msgs, error: action.error, isLoading: false };
    }
    case "LOAD_SESSION":
      return { sessionId: action.sessionId, messages: action.messages, isLoading: false, error: null };
    case "NEW_CHAT":
      return { sessionId: null, messages: [], isLoading: false, error: null };
  }
}

function getInitialState(): ChatState {
  const sessionId = localStorage.getItem(SESSION_KEY);
  if (sessionId) {
    const messages = loadSessionMessages(sessionId);
    if (messages.length > 0) {
      return { sessionId, messages, isLoading: false, error: null };
    }
  }
  return { sessionId, messages: [], isLoading: false, error: null };
}

// --- Styles ---
// (Moved to index.css + Tailwind classes on JSX)

// --- Component ---

export default function App() {
  const [state, dispatch] = useReducer(reducer, null, getInitialState);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessions, setSessions] = useState<SavedSession[]>(getSavedSessions);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state.messages]);

  useEffect(() => {
    if (state.sessionId) {
      localStorage.setItem(SESSION_KEY, state.sessionId);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }, [state.sessionId]);

  useEffect(() => {
    if (state.sessionId && state.messages.length > 0 && !state.isLoading) {
      const last = state.messages[state.messages.length - 1];
      if (!(last.role === "assistant" && last.content === "")) {
        saveSessionToStorage(state.sessionId, state.messages);
        setSessions(getSavedSessions());
      }
    }
  }, [state.sessionId, state.messages, state.isLoading]);

  const handleSend = useCallback(
    async (text: string) => {
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: text,
        timestamp: new Date().toISOString(),
      };
      dispatch({ type: "ADD_MESSAGE", message: userMsg });

      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "",
        timestamp: new Date().toISOString(),
      };
      dispatch({ type: "ADD_MESSAGE", message: assistantMsg });
      dispatch({ type: "SET_LOADING", isLoading: true });

      const history = state.messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({ role: m.role, content: m.content }));

      try {
        await streamChat(
          text,
          state.sessionId,
          history,
          (token) => dispatch({ type: "APPEND_TOKEN", token }),
          (payload) => {
            dispatch({ type: "SET_SESSION", sessionId: payload.sessionId });
            dispatch({
              type: "FINISH",
              citations: payload.citations,
              confidence: payload.confidence,
            });
          }
        );
      } catch (err) {
        dispatch({
          type: "SET_ERROR",
          error: err instanceof Error ? err.message : "Something went wrong",
        });
      }
    },
    [state.sessionId, state.messages]
  );

  const handleNewChat = useCallback(() => {
    dispatch({ type: "NEW_CHAT" });
  }, []);

  const handleLoadSession = useCallback((session: SavedSession) => {
    const messages = loadSessionMessages(session.id);
    dispatch({ type: "LOAD_SESSION", sessionId: session.id, messages });
  }, []);

  const handleDeleteSession = useCallback(
    (sessionId: string) => {
      deleteSessionFromStorage(sessionId);
      setSessions(getSavedSessions());
      if (state.sessionId === sessionId) {
        dispatch({ type: "NEW_CHAT" });
      }
    },
    [state.sessionId]
  );

  const lastMessage = state.messages[state.messages.length - 1];
  const showAnimation =
    state.isLoading && lastMessage?.role === "assistant" && lastMessage.content === "";
  const visibleMessages = showAnimation ? state.messages.slice(0, -1) : state.messages;

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      <Header
        onToggleSidebar={() => setSidebarOpen(true)}
        onNewChat={handleNewChat}
      />

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto py-6 px-4">
        <div className="max-w-3xl mx-auto">
          {/* Empty state */}
          {visibleMessages.length === 0 && !state.isLoading && (
            <EmptyState onSend={handleSend} />
          )}

          {/* Message list */}
          {visibleMessages.map((m) => (
            <MessageBubble key={m.id} message={m} />
          ))}

          {/* Loading indicator */}
          {showAnimation && <LoadingBubble />}

          {/* Error state */}
          {state.error && (
            <p className="text-sm text-red-500 text-center py-4">
              {state.error}
            </p>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      <ChatInput onSend={handleSend} isLoading={state.isLoading} />
      <SessionSidebar
        sessions={sessions}
        currentSessionId={state.sessionId}
        onSelect={handleLoadSession}
        onNewChat={handleNewChat}
        onDelete={handleDeleteSession}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
    </div>
  );
}
