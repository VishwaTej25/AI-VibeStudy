import React, { useState, useEffect, useMemo } from "react";
import { UserPlus, Search, MessageSquare, Send, Users, Play, Pause, Check, X, BookOpen, Code2 } from "lucide-react";
import { db } from "../firebase";
import { collection, doc, getDoc, getDocs, limit, query } from "firebase/firestore";
import { getLocal, setLocal, getDirectoryUsers } from "../utils/localStore";
import { defaultCourses } from "./Courses";
import type { Course } from "./Courses";
import { getTopicsForCourse } from "./topicsData";
import { TopicLearn } from "./TopicLearn";
import { TopicTest } from "./TopicTest";

interface FriendsProps {
  userId: string;
  userProfile?: any;
  enrolledCourseIds: Set<string>;
}

interface FriendItem {
  uid: string;
  fullName: string;
  email?: string;
  collegeName?: string;
  photoUrl?: string;
  xp: number;
  streak: number;
  status: "pending_incoming" | "pending_outgoing" | "accepted";
}

interface FriendMessage {
  id: string;
  senderId: string;
  text: string;
  createdAt: number;
}

const directoryUsers = [
  { uid: "stu_vishwa_101", fullName: "Vishwa", collegeName: "SmartStudy Academy", photoUrl: "", xp: 9800, streak: 15 },
  { uid: "stu_rahul_102", fullName: "Rahul", collegeName: "IIT Madras", photoUrl: "", xp: 9200, streak: 13 },
  { uid: "stu_kiran_103", fullName: "Kiran", collegeName: "NIT Trichy", photoUrl: "", xp: 8900, streak: 12 },
  { uid: "stu_sneha_104", fullName: "Sneha", collegeName: "SmartStudy Academy", photoUrl: "", xp: 8600, streak: 10 },
  { uid: "stu_arjun_105", fullName: "Arjun", collegeName: "BITS Pilani", photoUrl: "", xp: 8200, streak: 9 },
];

export const Friends: React.FC<FriendsProps> = ({ userId, userProfile, enrolledCourseIds }) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [allKnownUsers, setAllKnownUsers] = useState<typeof directoryUsers>(directoryUsers);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [activeFriend, setActiveFriend] = useState<FriendItem | null>(null);
  const [chatText, setChatText] = useState("");
  const [messages, setMessages] = useState<FriendMessage[]>([]);

  // Study Together live session state
  const availableCourses: Course[] = useMemo(() => {
    const enrolled = defaultCourses.filter((c) => enrolledCourseIds.has(c.id));
    return enrolled.length > 0 ? enrolled : defaultCourses.slice(0, 6);
  }, [enrolledCourseIds]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(availableCourses[0]?.id || "java");
  const selectedCourse = availableCourses.find((c) => c.id === selectedCourseId) || availableCourses[0];
  const courseTopics = useMemo(
    () => getTopicsForCourse(selectedCourse.id, selectedCourse.title),
    [selectedCourse]
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string>(courseTopics[0]?.id || "");
  const selectedTopic = courseTopics.find((t) => t.id === selectedTopicId) || courseTopics[0];

  const [studyMode, setStudyMode] = useState<"none" | "learn" | "practice">("none");
  const [studyRunning, setStudyRunning] = useState(false);
  const [studySeconds, setStudySeconds] = useState(25 * 60);

  useEffect(() => {
    const saved = getLocal<FriendItem[]>(userId, "friends", [
      { ...directoryUsers[3], status: "pending_incoming" },
    ]);
    setFriends(saved);

    const localDir = getDirectoryUsers().map((u) => ({
      uid: u.uid,
      fullName: u.fullName,
      collegeName: u.collegeName || "SmartStudy Academy",
      photoUrl: u.photoUrl || "",
      xp: u.xp || 0,
      streak: u.streak || 1,
    }));
    const initialMap = new Map<string, typeof directoryUsers[number]>();
    directoryUsers.forEach((u) => initialMap.set(u.uid, u));
    localDir.forEach((u) => initialMap.set(u.uid, u));
    setAllKnownUsers(Array.from(initialMap.values()));

    // Fetch real users from Firestore when available
    (async () => {
      try {
        const snap = await getDocs(query(collection(db, "users"), limit(50)));
        const fetched = snap.docs.map((d) => {
          const data = d.data() as any;
          return {
            uid: d.id,
            fullName: data.fullName || data.email?.split("@")[0] || "Learner",
            collegeName: data.collegeName || "SmartStudy Academy",
            photoUrl: data.photoUrl || "",
            xp: data.xp || 0,
            streak: data.streak || 1,
          };
        });
        if (fetched.length > 0) {
          const map = new Map<string, typeof directoryUsers[number]>();
          directoryUsers.forEach((u) => map.set(u.uid, u));
          fetched.forEach((u) => map.set(u.uid, u));
          setAllKnownUsers(Array.from(map.values()));
        }
      } catch {
        // Fallback to directoryUsers when Firestore read is blocked
      }
    })();
    // Poll shared dev-server social API every 2.5s for cross-window real-time sync
    const syncSocialApi = async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}api/social`);
        if (!res.ok) return;
        const data = await res.json();
        const apiUsers: typeof directoryUsers = (data.users || []).map((u: any) => ({
          uid: u.uid,
          fullName: u.fullName || "Learner",
          collegeName: u.collegeName || "SmartStudy Academy",
          photoUrl: u.photoUrl || "",
          xp: u.xp || 0,
          streak: u.streak || 1,
        }));

        const mergedUsers = new Map<string, typeof directoryUsers[number]>();
        directoryUsers.forEach((u) => mergedUsers.set(u.uid, u));
        localDir.forEach((u) => mergedUsers.set(u.uid, u));
        apiUsers.forEach((u) => mergedUsers.set(u.uid, u));
        setAllKnownUsers(Array.from(mergedUsers.values()));

        const apiReqs = (data.requests || []) as Array<{ fromUid: string; toUid: string; status: "pending" | "accepted" }>;

        // Sync any local pending_outgoing requests that weren't on the server yet
        const localFriends = getLocal<FriendItem[]>(userId, "friends", []);
        localFriends.forEach((lf) => {
          if (
            lf.status === "pending_outgoing" &&
            !apiReqs.some(
              (r) =>
                (r.fromUid === userId && r.toUid === lf.uid) ||
                (r.fromUid === lf.uid && r.toUid === userId)
            )
          ) {
            fetch(`${import.meta.env.BASE_URL}api/social`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "request", fromUid: userId, toUid: lf.uid }),
            }).catch(() => {});
          }
        });

        if (apiReqs.length > 0) {
          const nextFriends: FriendItem[] = [];
          apiReqs.forEach((r) => {
            if (r.toUid === userId) {
              const other = mergedUsers.get(r.fromUid);
              nextFriends.push({
                uid: r.fromUid,
                fullName: other?.fullName || `Student (${r.fromUid.slice(0, 6)})`,
                collegeName: other?.collegeName || "SmartStudy Academy",
                photoUrl: other?.photoUrl || "",
                xp: other?.xp || 0,
                streak: other?.streak || 1,
                status: r.status === "accepted" ? "accepted" : "pending_incoming",
              });
            } else if (r.fromUid === userId) {
              const other = mergedUsers.get(r.toUid);
              nextFriends.push({
                uid: r.toUid,
                fullName: other?.fullName || `Student (${r.toUid.slice(0, 6)})`,
                collegeName: other?.collegeName || "SmartStudy Academy",
                photoUrl: other?.photoUrl || "",
                xp: other?.xp || 0,
                streak: other?.streak || 1,
                status: r.status === "accepted" ? "accepted" : "pending_outgoing",
              });
            }
          });
          if (nextFriends.length > 0) {
            setFriends(nextFriends);
            setLocal(userId, "friends", nextFriends);
          }
        }
        const apiMsgs = (data.messages || []) as Array<{
          id: string;
          fromUid: string;
          toUid: string;
          text: string;
          createdAt: number;
        }>;
        if (activeFriend) {
          const thread = apiMsgs
            .filter(
              (m) =>
                (m.fromUid === userId && m.toUid === activeFriend.uid) ||
                (m.fromUid === activeFriend.uid && m.toUid === userId)
            )
            .map((m) => ({
              id: m.id,
              senderId: m.fromUid,
              text: m.text,
              createdAt: m.createdAt,
            }));
          if (thread.length > 0) {
            setMessages(thread);
            setLocal(userId, `friend_chat_${activeFriend.uid}`, thread);
          }
        }
      } catch {
        // Ignore if not running Vite dev server
      }
    };

    syncSocialApi();
    const poll = setInterval(syncSocialApi, 2500);
    return () => clearInterval(poll);
  }, [userId, activeFriend]);

  // Direct UID lookup if user pastes an exact UID not yet in allKnownUsers
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 10 || allKnownUsers.some((u) => u.uid === q)) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, "users", q));
        if (snap.exists()) {
          const data = snap.data() as any;
          setAllKnownUsers((prev) => [
            ...prev,
            {
              uid: snap.id,
              fullName: data.fullName || data.email?.split("@")[0] || "Learner",
              collegeName: data.collegeName || "SmartStudy Academy",
              photoUrl: data.photoUrl || "",
              xp: data.xp || 0,
              streak: data.streak || 1,
            },
          ]);
        }
      } catch {
        // Ignore permission-denied
      }
    })();
  }, [searchQuery, allKnownUsers]);

  useEffect(() => {
    if (!activeFriend) return;
    const savedMsgs = getLocal<FriendMessage[]>(userId, `friend_chat_${activeFriend.uid}`, []);
    setMessages(savedMsgs);
  }, [userId, activeFriend]);

  useEffect(() => {
    if (!studyRunning) return;
    const timer = setInterval(() => {
      setStudySeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [studyRunning]);

  const updateFriends = (next: FriendItem[]) => {
    setFriends(next);
    setLocal(userId, "friends", next);
  };

  const searchResults = allKnownUsers.filter((u) => {
    if (u.uid === userId) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return false;
    return u.fullName.toLowerCase().includes(q) || u.uid.toLowerCase().includes(q);
  });

  const handleSendRequest = (u: typeof directoryUsers[number]) => {
    if (friends.some((f) => f.uid === u.uid)) return;
    updateFriends([...friends, { ...u, status: "pending_outgoing" }]);

    fetch(`${import.meta.env.BASE_URL}api/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request", fromUid: userId, toUid: u.uid }),
    }).catch(() => {});

    // Also deliver incoming request to the target user's localStore so they can Accept/Decline
    const targetFriends = getLocal<FriendItem[]>(u.uid, "friends", []);
    if (!targetFriends.some((f) => f.uid === userId)) {
      setLocal(u.uid, "friends", [
        ...targetFriends,
        {
          uid: userId,
          fullName: userProfile?.fullName || "Learner",
          email: userProfile?.email || "",
          collegeName: userProfile?.collegeName || "SmartStudy Academy",
          photoUrl: userProfile?.photoUrl || "",
          xp: userProfile?.xp ?? 0,
          streak: userProfile?.streak ?? 1,
          status: "pending_incoming",
        },
      ]);
    }
  };

  const handleAccept = (uid: string) => {
    updateFriends(friends.map((f) => (f.uid === uid ? { ...f, status: "accepted" as const } : f)));

    fetch(`${import.meta.env.BASE_URL}api/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "accept", fromUid: uid, toUid: userId }),
    }).catch(() => {});

    // Also mark accepted on the sender's friend list
    const senderFriends = getLocal<FriendItem[]>(uid, "friends", []);
    if (senderFriends.some((f) => f.uid === userId)) {
      setLocal(
        uid,
        "friends",
        senderFriends.map((f) => (f.uid === userId ? { ...f, status: "accepted" as const } : f))
      );
    }
  };

  const handleDecline = (uid: string) => {
    updateFriends(friends.filter((f) => f.uid !== uid));
    if (activeFriend?.uid === uid) setActiveFriend(null);
    fetch(`${import.meta.env.BASE_URL}api/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "decline", fromUid: uid, toUid: userId }),
    }).catch(() => {});
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFriend || activeFriend.status !== "accepted" || !chatText.trim()) return;
    const msg: FriendMessage = {
      id: `m_${Date.now()}`,
      senderId: userId,
      text: chatText.trim(),
      createdAt: Date.now(),
    };
    const next = [...messages, msg];
    setMessages(next);
    setLocal(userId, `friend_chat_${activeFriend.uid}`, next);
    setChatText("");
    fetch(`${import.meta.env.BASE_URL}api/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "message",
        message: { id: msg.id, fromUid: userId, toUid: activeFriend.uid, text: msg.text, createdAt: msg.createdAt },
      }),
    }).catch(() => {});
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const renderAvatar = (name: string, photoUrl?: string) =>
    photoUrl ? (
      <img
        src={photoUrl}
        alt={name}
        style={{ width: "38px", height: "38px", borderRadius: "10px", objectFit: "cover" }}
      />
    ) : (
      <div style={styles.avatarFallback}>{name?.[0]?.toUpperCase() || "L"}</div>
    );

  const acceptedFriends = friends.filter((f) => f.status === "accepted");
  const incomingRequests = friends.filter((f) => f.status === "pending_incoming");

  if (studyMode === "learn" && selectedTopic) {
    return (
      <TopicLearn
        course={selectedCourse}
        topic={selectedTopic}
        onBack={() => setStudyMode("none")}
      />
    );
  }

  if (studyMode === "practice" && selectedTopic) {
    return (
      <TopicTest
        course={selectedCourse}
        topic={selectedTopic}
        userId={userId}
        onBack={() => setStudyMode("none")}
      />
    );
  }

  return (
    <div style={styles.container} className="animate-fade-in">
      <div>
        <h1 style={styles.title}>Friends & Study Together 🤝</h1>
        <p style={styles.subtitle}>
          Search classmates by Name or UID, accept chat requests, and learn or practice enrolled courses together.
        </p>
        <div style={styles.myUidBar}>
          Your Student UID: <code>{userId}</code>
        </div>
      </div>

      {/* Search by Name or UID */}
      <div className="glass-panel" style={styles.card}>
        <div style={styles.searchRow}>
          <Search size={18} color="#9ca3af" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search friend by Name (e.g. Rahul) or exact Student UID..."
            style={styles.searchInput}
          />
        </div>
        {searchQuery.trim() && searchResults.length === 0 && (
          searchQuery.trim().length >= 20 && /^[A-Za-z0-9_-]+$/.test(searchQuery.trim()) && searchQuery.trim() !== userId ? (
            <div style={styles.rowItem}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                {renderAvatar("Student", "")}
                <div>
                  <div style={styles.name}>Student ({searchQuery.trim().slice(0, 8)}...)</div>
                  <div style={styles.meta}>UID: {searchQuery.trim()}</div>
                </div>
              </div>
              {friends.some((f) => f.uid === searchQuery.trim()) ? (
                <span style={styles.statusTag}>Request Sent</span>
              ) : (
                <button
                  onClick={() =>
                    handleSendRequest({
                      uid: searchQuery.trim(),
                      fullName: `Student (${searchQuery.trim().slice(0, 6)})`,
                      collegeName: "SmartStudy Academy",
                      photoUrl: "",
                      xp: 0,
                      streak: 1,
                    })
                  }
                  style={styles.primaryBtn}
                >
                  <UserPlus size={15} /> Add Friend
                </button>
              )}
            </div>
          ) : (
            <p style={styles.meta}>No matching student found for "{searchQuery.trim()}".</p>
          )
        )}
        {searchResults.length > 0 && (
          <div style={styles.list}>
            {searchResults.map((u) => {
              const existing = friends.find((f) => f.uid === u.uid);
              return (
                <div key={u.uid} style={styles.rowItem}>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    {renderAvatar(u.fullName, u.photoUrl)}
                    <div>
                      <div style={styles.name}>{u.fullName}</div>
                      <div style={styles.meta}>UID: {u.uid} • {u.collegeName}</div>
                    </div>
                  </div>
                  {existing ? (
                    <span style={styles.statusTag}>
                      {existing.status === "accepted" ? "Friends ✓" : "Request Sent"}
                    </span>
                  ) : (
                    <button onClick={() => handleSendRequest(u)} style={styles.primaryBtn}>
                      <UserPlus size={15} /> Add Friend
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Incoming Friend Requests */}
      {incomingRequests.length > 0 && (
        <div className="glass-panel" style={styles.card}>
          <h3 style={styles.sectionTitle}>Incoming Chat & Friend Requests</h3>
          <div style={styles.list}>
            {incomingRequests.map((req) => (
              <div key={req.uid} style={styles.rowItem}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  {renderAvatar(req.fullName, req.photoUrl)}
                  <div>
                    <div style={styles.name}>{req.fullName}</div>
                    <div style={styles.meta}>UID: {req.uid} • {req.collegeName}</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button onClick={() => handleAccept(req.uid)} style={styles.acceptBtn}>
                    <Check size={14} /> Accept
                  </button>
                  <button onClick={() => handleDecline(req.uid)} style={styles.declineBtn}>
                    <X size={14} /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friends List + Consent-Gated Chat & Real Study Together */}
      <div style={styles.splitGrid}>
        <div className="glass-panel" style={styles.card}>
          <h3 style={styles.sectionTitle}>
            <Users size={16} /> Your Friends ({acceptedFriends.length})
          </h3>
          {acceptedFriends.length === 0 ? (
            <p style={styles.meta}>Accept a request or search by UID to start chatting and studying together.</p>
          ) : (
            <div style={styles.list}>
              {acceptedFriends.map((f) => (
                <div
                  key={f.uid}
                  onClick={() => setActiveFriend(f)}
                  style={{
                    ...styles.rowItem,
                    cursor: "pointer",
                    borderColor: activeFriend?.uid === f.uid ? "#8b3dff" : "rgba(255,255,255,0.08)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    {renderAvatar(f.fullName, f.photoUrl)}
                    <div>
                      <div style={styles.name}>{f.fullName}</div>
                      <div style={styles.meta}>{f.collegeName} • {f.xp} XP</div>
                    </div>
                  </div>
                  <MessageSquare size={16} color="#a78bfa" />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel" style={styles.card}>
          {!activeFriend ? (
            <p style={styles.meta}>Select an accepted friend to open private chat and Study Together.</p>
          ) : (
            <>
              <div style={styles.studyBox}>
                <div>
                  <div style={styles.name}>📚 Study Together with {activeFriend.fullName}</div>
                  <div style={styles.meta}>
                    {userProfile?.fullName || "You"} & {activeFriend.fullName} • {studyRunning ? "Live Studying" : "Ready"}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span style={styles.timerBadge}>{formatTimer(studySeconds)}</span>
                  <button onClick={() => setStudyRunning(!studyRunning)} style={styles.primaryBtn}>
                    {studyRunning ? <Pause size={14} /> : <Play size={14} />}
                    {studyRunning ? "Pause" : "Start Timer"}
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <select
                  value={selectedCourse.id}
                  onChange={(e) => {
                    setSelectedCourseId(e.target.value);
                    const nextTopics = getTopicsForCourse(e.target.value, e.target.value);
                    setSelectedTopicId(nextTopics[0]?.id || "");
                  }}
                  style={styles.topicInput}
                >
                  {availableCourses.map((c) => (
                    <option key={c.id} value={c.id}>{c.emoji} {c.title}</option>
                  ))}
                </select>
                <select
                  value={selectedTopic?.id || ""}
                  onChange={(e) => setSelectedTopicId(e.target.value)}
                  style={styles.topicInput}
                >
                  {courseTopics.map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => {
                    setStudyRunning(true);
                    setStudyMode("learn");
                  }}
                  style={styles.primaryBtn}
                >
                  <BookOpen size={15} /> Open & Learn Together
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStudyRunning(true);
                    setStudyMode("practice");
                  }}
                  style={styles.acceptBtn}
                >
                  <Code2 size={15} /> Practice Test Together
                </button>
              </div>

              <div style={styles.chatMessages}>
                {messages.length === 0 ? (
                  <p style={styles.meta}>Say hi to {activeFriend.fullName} and start a course together!</p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        ...styles.msgBubble,
                        alignSelf: m.senderId === userId ? "flex-end" : "flex-start",
                        backgroundColor: m.senderId === userId ? "#8b5cf6" : "rgba(255,255,255,0.08)",
                      }}
                    >
                      {m.text}
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendChat} style={styles.chatForm}>
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={`Message ${activeFriend.fullName}...`}
                  style={styles.searchInput}
                />
                <button type="submit" style={styles.primaryBtn}>
                  <Send size={15} />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const styles = {
  container: { maxWidth: "960px", margin: "0 auto", display: "flex", flexDirection: "column" as const, gap: "20px" },
  title: { fontSize: "2.2rem", color: "#fff" },
  subtitle: { fontSize: "0.98rem", color: "#9ca3af", marginTop: "4px" },
  myUidBar: {
    marginTop: "10px",
    display: "inline-block",
    padding: "6px 12px",
    borderRadius: "8px",
    backgroundColor: "rgba(139,61,255,0.14)",
    color: "#ddd6fe",
    fontSize: "0.85rem",
  },
  card: { padding: "20px", display: "flex", flexDirection: "column" as const, gap: "14px" },
  searchRow: { display: "flex", alignItems: "center", gap: "10px" },
  searchInput: {
    flex: 1,
    padding: "10px 12px",
    borderRadius: "10px",
    border: "1px solid rgba(255,255,255,0.12)",
    backgroundColor: "#141b33",
    color: "#fff",
  },
  list: { display: "flex", flexDirection: "column" as const, gap: "10px" },
  rowItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px 14px",
    borderRadius: "10px",
    border: "1px solid rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.03)",
    gap: "10px",
  },
  avatarFallback: {
    width: "38px",
    height: "38px",
    borderRadius: "10px",
    backgroundColor: "#8b3dff",
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    flexShrink: 0,
  },
  name: { color: "#fff", fontWeight: 600, fontSize: "0.98rem" },
  meta: { color: "#9ca3af", fontSize: "0.83rem" },
  statusTag: { fontSize: "0.8rem", color: "#a78bfa", fontWeight: 600 },
  sectionTitle: { color: "#fff", fontSize: "1.02rem", display: "flex", alignItems: "center", gap: "8px" },
  primaryBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "8px 14px",
    borderRadius: "8px",
    border: "none",
    backgroundColor: "#8b3dff",
    color: "#fff",
    fontWeight: 600,
    cursor: "pointer",
  },
  acceptBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "6px 12px",
    borderRadius: "8px",
    border: "none",
    backgroundColor: "#10b981",
    color: "#fff",
    fontWeight: 600,
    cursor: "pointer",
  },
  declineBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "6px 12px",
    borderRadius: "8px",
    border: "1px solid rgba(239,68,68,0.4)",
    backgroundColor: "rgba(239,68,68,0.12)",
    color: "#f87171",
    fontWeight: 600,
    cursor: "pointer",
  },
  splitGrid: { display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: "16px" },
  studyBox: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px",
    borderRadius: "10px",
    backgroundColor: "rgba(139,61,255,0.12)",
    border: "1px solid rgba(139,61,255,0.3)",
    gap: "10px",
    flexWrap: "wrap" as const,
  },
  timerBadge: { fontFamily: "monospace", fontSize: "1.1rem", fontWeight: 700, color: "#34d399" },
  topicInput: {
    flex: 1,
    minWidth: "160px",
    padding: "8px 12px",
    borderRadius: "8px",
    border: "1px solid rgba(255,255,255,0.1)",
    backgroundColor: "#141b33",
    color: "#e5e7eb",
    fontSize: "0.88rem",
  },
  chatMessages: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "8px",
    minHeight: "160px",
    maxHeight: "240px",
    overflowY: "auto" as const,
    padding: "8px",
  },
  msgBubble: { padding: "8px 12px", borderRadius: "12px", color: "#fff", maxWidth: "80%", fontSize: "0.9rem" },
  chatForm: { display: "flex", gap: "8px" },
};
