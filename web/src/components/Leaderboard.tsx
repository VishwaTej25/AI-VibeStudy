import React, { useState, useEffect, useMemo } from "react";
import { db } from "../firebase";
import { collection, onSnapshot, query, orderBy, limit } from "firebase/firestore";
import { Trophy, Building2, GraduationCap, Users } from "lucide-react";
import { getLocal, subscribeLocal } from "../utils/localStore";

interface LeaderboardProps {
  userId: string;
  userProfile?: any;
}

interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  collegeName?: string;
  xp: number;
  streak: number;
}

const sampleUsers: UserProfile[] = [
  { uid: "stu_vishwa_101", fullName: "Vishwa", email: "vishwa@example.com", collegeName: "SmartStudy Academy", xp: 9800, streak: 15 },
  { uid: "stu_rahul_102", fullName: "Rahul", email: "rahul@example.com", collegeName: "IIT Madras", xp: 9200, streak: 13 },
  { uid: "stu_kiran_103", fullName: "Kiran", email: "kiran@example.com", collegeName: "NIT Trichy", xp: 8900, streak: 12 },
  { uid: "stu_sneha_104", fullName: "Sneha", email: "sneha@example.com", collegeName: "SmartStudy Academy", xp: 8600, streak: 10 },
  { uid: "stu_arjun_105", fullName: "Arjun", email: "arjun@example.com", collegeName: "BITS Pilani", xp: 8200, streak: 9 },
];

export const Leaderboard: React.FC<LeaderboardProps> = ({ userId, userProfile }) => {
  const [activeTab, setActiveTab] = useState<"colleges" | "myCollege" | "friends">("colleges");
  const [users, setUsers] = useState<UserProfile[]>(sampleUsers);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const myCollege = (userProfile?.collegeName || "SmartStudy Academy").trim();

  useEffect(() => {
    const loadFriends = () => {
      const saved = getLocal<any[]>(userId, "friends", []);
      setFriends(
        saved
          .filter((f) => f.status === "accepted")
          .map((f) => ({
            uid: f.uid,
            fullName: f.fullName,
            email: f.email || "",
            collegeName: f.collegeName || "SmartStudy Academy",
            xp: f.xp || 0,
            streak: f.streak || 1,
          }))
      );
    };
    loadFriends();
    const unsubLocal = subscribeLocal(userId, "friends", loadFriends);

    const usersRef = collection(db, "users");
    const q = query(usersRef, orderBy("xp", "desc"), limit(50));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fetched = snapshot.docs.map((doc) => ({
          uid: doc.id,
          ...doc.data(),
        })) as UserProfile[];
        if (fetched.length > 0) {
          setUsers(fetched);
        }
      },
      (err: any) => {
        if (err?.code === "permission-denied") {
          setNotice("Showing local & sample rankings (live cross-user sync requires Firestore read access).");
        } else {
          setNotice(err.message);
        }
      }
    );

    return () => {
      unsubLocal();
      unsubscribe();
    };
  }, [userId]);

  const mergedUsers = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.uid, u));
    if (userProfile) {
      map.set(userId, {
        uid: userId,
        fullName: userProfile.fullName || "You",
        email: userProfile.email || "",
        collegeName: myCollege,
        xp: userProfile.xp ?? 0,
        streak: userProfile.streak ?? 1,
      });
    }
    return Array.from(map.values()).sort((a, b) => (b.xp || 0) - (a.xp || 0));
  }, [users, userProfile, userId, myCollege]);

  const collegeRankings = useMemo(() => {
    const byCollege = new Map<string, { college: string; totalXp: number; students: number }>();
    mergedUsers.forEach((u) => {
      const col = (u.collegeName || "SmartStudy Academy").trim();
      const prev = byCollege.get(col) || { college: col, totalXp: 0, students: 0 };
      byCollege.set(col, {
        college: col,
        totalXp: prev.totalXp + (u.xp || 0),
        students: prev.students + 1,
      });
    });
    return Array.from(byCollege.values()).sort((a, b) => b.totalXp - a.totalXp);
  }, [mergedUsers]);

  const myCollegeUsers = useMemo(() => {
    return mergedUsers.filter(
      (u) => (u.collegeName || "SmartStudy Academy").trim().toLowerCase() === myCollege.toLowerCase()
    );
  }, [mergedUsers, myCollege]);

  const friendRankings = useMemo(() => {
    const map = new Map<string, UserProfile>();
    friends.forEach((f) => map.set(f.uid, f));
    if (userProfile) {
      map.set(userId, {
        uid: userId,
        fullName: userProfile.fullName || "You",
        email: userProfile.email || "",
        collegeName: myCollege,
        xp: userProfile.xp ?? 0,
        streak: userProfile.streak ?? 1,
      });
    }
    return Array.from(map.values()).sort((a, b) => (b.xp || 0) - (a.xp || 0));
  }, [friends, userProfile, userId, myCollege]);

  const renderUserRows = (list: UserProfile[]) => (
    <div style={styles.list}>
      {list.length === 0 ? (
        <div className="glass-panel" style={{ padding: "28px", textAlign: "center", color: "#9ca3af" }}>
          No rankings yet.
        </div>
      ) : (
        list.map((u, index) => {
          const rank = index + 1;
          const isCurrentUser = u.uid === userId;
          return (
            <div
              key={u.uid}
              className="glass-panel"
              style={{
                ...styles.card,
                ...(isCurrentUser ? styles.currentUserCard : {}),
              }}
            >
              <div style={styles.cardLeft}>
                <div
                  style={{
                    ...styles.rankBadge,
                    backgroundColor:
                      rank === 1 ? "#facc15" : rank === 2 ? "#e2e8f0" : rank === 3 ? "#cd7f32" : "#7c3aed",
                  }}
                >
                  #{rank}
                </div>
                <div style={styles.userDetails}>
                  <span style={styles.name}>
                    {u.fullName || u.email?.split("@")[0] || "Learner"}
                    {isCurrentUser && <span style={styles.youBadge}>You</span>}
                  </span>
                  <span style={styles.meta}>
                    {u.xp || 0} XP • {u.streak || 1} Day Streak • {u.collegeName || "SmartStudy Academy"}
                  </span>
                </div>
              </div>
              <Trophy
                size={22}
                color={
                  rank === 1 ? "#facc15" : rank === 2 ? "#94a3b8" : rank === 3 ? "#b45309" : "rgba(255,255,255,0.12)"
                }
              />
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <div style={styles.container} className="animate-fade-in">
      <div style={styles.header}>
        <h1 style={styles.title}>Competitive Leaderboards 🏆</h1>
        <p style={styles.subtitle}>
          Compete college vs. college, climb your own college rankings, and challenge your friends.
        </p>
      </div>

      {notice && <div style={styles.notice}>{notice}</div>}

      {/* 3 Leaderboard Tabs */}
      <div style={styles.tabsRow}>
        <button
          onClick={() => setActiveTab("colleges")}
          style={{ ...styles.tabBtn, ...(activeTab === "colleges" ? styles.tabBtnActive : {}) }}
        >
          <Building2 size={16} /> College vs College
        </button>
        <button
          onClick={() => setActiveTab("myCollege")}
          style={{ ...styles.tabBtn, ...(activeTab === "myCollege" ? styles.tabBtnActive : {}) }}
        >
          <GraduationCap size={16} /> {myCollege}
        </button>
        <button
          onClick={() => setActiveTab("friends")}
          style={{ ...styles.tabBtn, ...(activeTab === "friends" ? styles.tabBtnActive : {}) }}
        >
          <Users size={16} /> Friends ({friendRankings.length})
        </button>
      </div>

      {activeTab === "colleges" && (
        <div style={styles.list}>
          {collegeRankings.map((c, index) => {
            const rank = index + 1;
            const isMyCollege = c.college.toLowerCase() === myCollege.toLowerCase();
            return (
              <div
                key={c.college}
                className="glass-panel"
                style={{
                  ...styles.card,
                  ...(isMyCollege ? styles.currentUserCard : {}),
                }}
              >
                <div style={styles.cardLeft}>
                  <div
                    style={{
                      ...styles.rankBadge,
                      backgroundColor:
                        rank === 1 ? "#facc15" : rank === 2 ? "#e2e8f0" : rank === 3 ? "#cd7f32" : "#7c3aed",
                    }}
                  >
                    #{rank}
                  </div>
                  <div style={styles.userDetails}>
                    <span style={styles.name}>
                      {c.college}
                      {isMyCollege && <span style={styles.youBadge}>Your College</span>}
                    </span>
                    <span style={styles.meta}>
                      {c.totalXp} Total XP • {c.students} {c.students === 1 ? "Student" : "Students"}
                    </span>
                  </div>
                </div>
                <Trophy
                  size={22}
                  color={
                    rank === 1 ? "#facc15" : rank === 2 ? "#94a3b8" : rank === 3 ? "#b45309" : "rgba(255,255,255,0.12)"
                  }
                />
              </div>
            );
          })}
        </div>
      )}

      {activeTab === "myCollege" && renderUserRows(myCollegeUsers)}
      {activeTab === "friends" && renderUserRows(friendRankings)}
    </div>
  );
};

const styles = {
  container: { maxWidth: "820px", margin: "0 auto", display: "flex", flexDirection: "column" as const, gap: "20px" },
  header: { marginBottom: "4px" },
  title: { fontSize: "2.2rem", color: "#fff" },
  subtitle: { fontSize: "1rem", color: "#9ca3af", marginTop: "4px" },
  notice: {
    backgroundColor: "rgba(139, 92, 246, 0.12)",
    border: "1px solid rgba(139, 92, 246, 0.3)",
    color: "#c4b5fd",
    padding: "10px 14px",
    borderRadius: "10px",
    fontSize: "0.88rem",
  },
  tabsRow: { display: "flex", gap: "10px", flexWrap: "wrap" as const },
  tabBtn: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 16px",
    borderRadius: "10px",
    border: "1px solid rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.04)",
    color: "#9ca3af",
    fontWeight: 600,
    cursor: "pointer",
  },
  tabBtnActive: {
    backgroundColor: "#8b3dff",
    borderColor: "#8b3dff",
    color: "#fff",
  },
  list: { display: "flex", flexDirection: "column" as const, gap: "12px" },
  card: { padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center" },
  currentUserCard: { border: "1px solid #8b5cf6", backgroundColor: "rgba(139, 92, 246, 0.12)" },
  cardLeft: { display: "flex", alignItems: "center", gap: "16px" },
  rankBadge: {
    width: "40px",
    height: "40px",
    borderRadius: "10px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 800,
    fontSize: "1rem",
    color: "#111827",
  },
  userDetails: { display: "flex", flexDirection: "column" as const },
  name: { fontSize: "1.08rem", fontWeight: 700, color: "#fff", display: "flex", alignItems: "center", gap: "8px" },
  youBadge: {
    fontSize: "0.75rem",
    backgroundColor: "#8b3dff",
    color: "#fff",
    padding: "2px 8px",
    borderRadius: "999px",
    fontWeight: 600,
  },
  meta: { fontSize: "0.85rem", color: "#9ca3af", marginTop: "2px" },
};
