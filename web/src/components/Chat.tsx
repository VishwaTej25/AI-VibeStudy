import React, { useState, useEffect, useRef } from "react";
import { Send, Bot, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { db } from "../firebase";
import { collection, onSnapshot, query, orderBy, limit, doc, writeBatch } from "firebase/firestore";
import { askGroqChat, transcribeAudioWithGroq } from "../utils/groq";
import type { GroqChatMessage } from "../utils/groq";
import { getLocal, setLocal } from "../utils/localStore";

interface ChatProps {
  userId: string;
}

interface ChatEntry {
  id: string;
  text: string;
  userMessage: boolean;
  createdAt: number;
}

export const Chat: React.FC<ChatProps> = ({ userId }) => {
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [inputText, setInputText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const speakReply = (text: string) => {
    if (!voiceReplyEnabled || !("speechSynthesis" in window) || !text.trim()) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    const cleaned = text.replace(/[#*`]/g, " ").replace(/\s+/g, " ").trim();
    const chunks = (cleaned.match(/[^.!?]+[.!?]*/g) || [cleaned]).map((c) => c.trim()).filter(Boolean);
    let idx = 0;
    const speakNext = () => {
      if (idx >= chunks.length) return;
      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      utterance.volume = 1.0;
      utterance.onend = () => {
        idx += 1;
        speakNext();
      };
      window.speechSynthesis.speak(utterance);
    };
    speakNext();
  };

  const handleVoiceInput = async () => {
    if (isListening && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsListening(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (audioBlob.size === 0) return;
        try {
          const transcript = await transcribeAudioWithGroq(audioBlob);
          if (transcript) {
            setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
        } catch (err: any) {
          setError(err?.message || "Voice transcription failed.");
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
    } catch {
      setError("Microphone access denied. Please allow microphone permission in your browser.");
    }
  };

  useEffect(() => {
    const localChats = getLocal<ChatEntry[]>(userId, "chats", []);
    if (localChats.length > 0) {
      setMessages(localChats);
    }

    const chatsRef = collection(db, "users", userId, "chats");
    const q = query(chatsRef, orderBy("createdAt", "asc"), limit(100));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data()
      })) as ChatEntry[];

      if (fetched.length === 0) {
        if (localChats.length === 0) {
          setMessages([
            {
              id: "welcome",
              text: "Hello! I am your AI Study Assistant. Ask me any study doubt!",
              userMessage: false,
              createdAt: Date.now()
            }
          ]);
        }
      } else {
        setMessages(fetched);
        setLocal(userId, "chats", fetched);
      }
    }, (err: any) => {
      if (err?.code === "permission-denied") {
        setMessages((prev) =>
          prev.length > 0
            ? prev
            : [
                {
                  id: "welcome",
                  text: "Hello! I am your AI Study Assistant. Ask me any study doubt!",
                  userMessage: false,
                  createdAt: Date.now()
                }
              ]
        );
      } else {
        setError(err.message);
      }
    });

    return () => unsubscribe();
  }, [userId]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const textToSend = inputText.trim();
    setInputText("");
    setError(null);

    const chatRef = collection(db, "users", userId, "chats");
    const userMsgDoc = doc(chatRef);
    const aiMsgDoc = doc(chatRef);
    const now = Date.now();

    const userEntry: ChatEntry = {
      id: userMsgDoc.id,
      text: textToSend,
      userMessage: true,
      createdAt: now
    };
    const thinkingEntry: ChatEntry = {
      id: aiMsgDoc.id,
      text: "🤖 Thinking...",
      userMessage: false,
      createdAt: now + 50
    };

    // Show immediately in local UI state even if Firestore write is blocked
    setMessages((prev) => {
      const next = [...prev, userEntry, thinkingEntry];
      setLocal(userId, "chats", next);
      return next;
    });

    let firestoreWritable = true;
    try {
      const batch = writeBatch(db);
      batch.set(userMsgDoc, userEntry);
      batch.set(aiMsgDoc, thinkingEntry);
      await batch.commit();
    } catch (err: any) {
      firestoreWritable = false;
      console.warn("Chat Firestore write blocked; continuing locally:", err?.code || err?.message);
    }

    try {
      // Build full conversational history (like ChatGPT / Gemini)
      const history: GroqChatMessage[] = [
        {
          role: "system",
          content:
            "You are SmartStudy AI, a friendly, knowledgeable, conversational AI assistant (similar to ChatGPT and Gemini). Answer any question clearly and naturally—whether it's a casual greeting, a general question, coding help, math problem, or computer science concept. Use clear structure, examples, and step-by-step explanations when helpful."
        },
        ...messages
          .filter((m) => m.id !== "welcome" && m.text !== "🤖 Thinking...")
          .slice(-12)
          .map((m) => ({
            role: (m.userMessage ? "user" : "assistant") as "user" | "assistant",
            content: m.text
          })),
        { role: "user", content: textToSend }
      ];

      const responseText = await askGroqChat(history);
      const finalEntry: ChatEntry = {
        id: aiMsgDoc.id,
        text: responseText,
        userMessage: false,
        createdAt: now + 100
      };

      setMessages((prev) => {
        const next = prev.map((m) => (m.id === aiMsgDoc.id ? finalEntry : m));
        setLocal(userId, "chats", next);
        return next;
      });
      speakReply(responseText);

      if (firestoreWritable) {
        const finalBatch = writeBatch(db);
        finalBatch.set(aiMsgDoc, finalEntry);
        await finalBatch.commit();
      }
    } catch (err: any) {
      setError(err.message || "Failed to generate AI response.");
    }
  };

  return (
    <div style={styles.container} className="animate-fade-in">
      <div style={styles.header}>
        <Bot size={28} color="#8b3dff" />
        <div>
          <h1 style={styles.title}>AI Study Assistant 🤖</h1>
          <p style={styles.subtitle}>Ask questions about Java, DSA, DBMS, or any core computer science topic.</p>
        </div>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      <div className="glass-panel" style={styles.chatBox}>
        <div style={styles.messagesContainer}>
          {messages.map((msg) => (
            <div 
              key={msg.id} 
              style={{
                ...styles.messageRow,
                justifyContent: msg.userMessage ? "flex-end" : "flex-start",
              }}
            >
              {!msg.userMessage && (
                <div style={styles.botAvatar}>🤖</div>
              )}
              <div 
                style={{
                  ...styles.bubble,
                  backgroundColor: msg.userMessage ? "#8b5cf6" : "rgba(27, 34, 53, 0.8)",
                  borderRadius: msg.userMessage ? "18px 18px 2px 18px" : "18px 18px 18px 2px",
                  border: msg.userMessage ? "none" : "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                {msg.text}
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSendMessage} style={styles.inputForm}>
          <button
            type="button"
            onClick={handleVoiceInput}
            title="Talk to AI Assistant"
            style={{
              ...styles.sendBtn,
              backgroundColor: isListening ? "#ef4444" : "rgba(139, 61, 255, 0.25)",
              border: "1px solid rgba(139, 61, 255, 0.45)",
            }}
          >
            {isListening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (voiceReplyEnabled && "speechSynthesis" in window) window.speechSynthesis.cancel();
              setVoiceReplyEnabled(!voiceReplyEnabled);
            }}
            title={voiceReplyEnabled ? "Mute AI Voice Replies" : "Enable AI Voice Replies"}
            style={{
              ...styles.sendBtn,
              backgroundColor: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
            }}
          >
            {voiceReplyEnabled ? <Volume2 size={18} color="#a78bfa" /> : <VolumeX size={18} color="#9ca3af" />}
          </button>
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={isListening ? "Listening..." : "Ask your doubt or tap Mic to speak..."}
            style={styles.input}
          />
          <button type="submit" style={styles.sendBtn}>
            <Send size={18} />
          </button>
        </form>
      </div>
    </div>
  );
};

const styles = {
  container: {
    maxWidth: "800px",
    margin: "0 auto",
    height: "calc(100vh - 80px)",
    display: "flex",
    flexDirection: "column" as const,
    gap: "20px",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
  },
  title: {
    fontSize: "1.8rem",
    fontWeight: 800,
    color: "#fff",
  },
  subtitle: {
    fontSize: "0.95rem",
    color: "#9ca3af",
  },
  error: {
    background: "rgba(239, 68, 68, 0.15)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    borderRadius: "10px",
    color: "#f87171",
    padding: "10px",
    fontSize: "0.85rem",
  },
  chatBox: {
    flexGrow: 1,
    display: "flex",
    flexDirection: "column" as const,
    overflow: "hidden",
    height: "100%",
  },
  messagesContainer: {
    flexGrow: 1,
    overflowY: "auto" as const,
    padding: "24px",
    display: "flex",
    flexDirection: "column" as const,
    gap: "16px",
  },
  messageRow: {
    display: "flex",
    alignItems: "flex-end",
    gap: "10px",
    maxWidth: "80%",
  },
  botAvatar: {
    width: "36px",
    height: "36px",
    borderRadius: "50%",
    background: "rgba(139, 61, 255, 0.15)",
    border: "1px solid rgba(139, 61, 255, 0.3)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "1.1rem",
  },
  bubble: {
    padding: "14px 18px",
    color: "#fff",
    fontSize: "0.98rem",
    lineHeight: "1.5",
    wordBreak: "break-word" as const,
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.15)",
  },
  inputForm: {
    display: "flex",
    padding: "16px 24px",
    background: "rgba(10, 27, 85, 0.3)",
    borderTop: "1px solid rgba(255, 255, 255, 0.05)",
    gap: "12px",
    alignItems: "center",
  },
  input: {
    flexGrow: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    borderRadius: "24px",
    padding: "14px 20px",
    fontSize: "0.95rem",
  },
  sendBtn: {
    background: "#8b3dff",
    color: "#fff",
    border: "none",
    borderRadius: "50%",
    width: "48px",
    height: "48px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 4px 12px rgba(139, 61, 255, 0.3)",
  },
};
