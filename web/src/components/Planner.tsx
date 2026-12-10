import React, { useState, useEffect, useMemo } from "react";
import { db } from "../firebase";
import { collection, onSnapshot, addDoc, doc, updateDoc, query, orderBy } from "firebase/firestore";
import { getLocal, setLocal, subscribeLocal } from "../utils/localStore";
import { defaultCourses } from "./Courses";
import { Calendar, BookOpen, Code2, ClipboardList, CheckCircle2, Circle, Sparkles } from "lucide-react";

interface PlannerProps {
  userId: string;
  enrolledCourseIds: Set<string>;
}

type SessionType = "Learn" | "Practice" | "Assessment";

interface TimetableSlot {
  id: string;
  day: string;
  subject: string;
  courseId?: string;
  type: SessionType;
  time: string;
  priority: "High" | "Medium" | "Low";
  completed: boolean;
  createdAt: number;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function buildCourseTimetable(enrolledCourseIds: Set<string>): TimetableSlot[] {
  const enrolledCourses = defaultCourses.filter((c) => enrolledCourseIds.has(c.id));
  if (enrolledCourses.length === 0) return [];

  const slots: TimetableSlot[] = [];
  const now = Date.now();

  enrolledCourses.forEach((course, idx) => {
    const learnDay = DAYS[idx % 5];
    const practiceDay = DAYS[(idx + 2) % 6];
    const assessmentDay = DAYS[Math.min(5 + (idx % 2), 6)];

    slots.push({
      id: `auto_${course.id}_learn`,
      day: learnDay,
      subject: `${course.emoji} ${course.title} — Concept Study`,
      courseId: course.id,
      type: "Learn",
      time: `${9 + (idx % 3) * 2}:00 AM`,
      priority: "High",
      completed: false,
      createdAt: now - idx * 30,
    });

    slots.push({
      id: `auto_${course.id}_practice`,
      day: practiceDay,
      subject: `${course.emoji} ${course.title} — Practice Test`,
      courseId: course.id,
      type: "Practice",
      time: `${2 + (idx % 3)}:00 PM`,
      priority: "Medium",
      completed: false,
      createdAt: now - idx * 30 - 10,
    });

    slots.push({
      id: `auto_${course.id}_assess`,
      day: assessmentDay,
      subject: `${course.emoji} ${course.title} — Weekly Assessment`,
      courseId: course.id,
      type: "Assessment",
      time: `${5 + (idx % 2)}:00 PM`,
      priority: "High",
      completed: false,
      createdAt: now - idx * 30 - 20,
    });
  });

  return slots;
}

export const Planner: React.FC<PlannerProps> = ({ userId, enrolledCourseIds }) => {
  const [plans, setPlans] = useState<TimetableSlot[]>([]);
  const [selectedDay, setSelectedDay] = useState<string>("All");
  const [selectedType, setSelectedType] = useState<"All" | SessionType>("All");
  const [subject, setSubject] = useState("");
  const [day, setDay] = useState("Mon");
  const [type, setType] = useState<SessionType>("Learn");
  const [time, setTime] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadLocal = () => {
      const saved = getLocal<TimetableSlot[]>(userId, "plans", []);
      setPlans(saved);
    };
    loadLocal();
    const unsubLocal = subscribeLocal(userId, "plans", loadLocal);

    const plansRef = collection(db, "users", userId, "plans");
    const q = query(plansRef, orderBy("createdAt", "desc"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fetched = snapshot.docs.map((d) => ({
          id: d.id,
          day: "Mon",
          type: "Learn" as SessionType,
          ...d.data(),
        })) as TimetableSlot[];
        if (fetched.length > 0) {
          setPlans(fetched);
          setLocal(userId, "plans", fetched);
        }
      },
      (err: any) => {
        if (err?.code === "permission-denied") {
          console.warn("Planner using local storage (Firestore read blocked).");
        } else {
          setError(err.message);
        }
      }
    );

    return () => {
      unsubLocal();
      unsubscribe();
    };
  }, [userId]);

  // Auto-populate timetable slots for newly enrolled courses
  useEffect(() => {
    if (enrolledCourseIds.size === 0) return;
    const autoSlots = buildCourseTimetable(enrolledCourseIds);
    const existingIds = new Set(plans.map((p) => p.id));
    const missing = autoSlots.filter((s) => !existingIds.has(s.id));
    if (missing.length > 0) {
      const merged = [...plans, ...missing];
      setPlans(merged);
      setLocal(userId, "plans", merged);
    }
  }, [enrolledCourseIds, plans, userId]);

  const handleGenerateTimetable = () => {
    const autoSlots = buildCourseTimetable(enrolledCourseIds);
    const customSlots = plans.filter((p) => !p.id.startsWith("auto_"));
    const merged = [...autoSlots, ...customSlots];
    setPlans(merged);
    setLocal(userId, "plans", merged);
  };

  const handleAddCustomSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !time.trim()) return;
    setError(null);

    const newSlot: TimetableSlot = {
      id: `local_${Date.now()}`,
      day,
      subject: subject.trim(),
      type,
      time: time.trim(),
      priority: type === "Assessment" ? "High" : "Medium",
      completed: false,
      createdAt: Date.now(),
    };

    const next = [newSlot, ...plans];
    setPlans(next);
    setLocal(userId, "plans", next);
    setSubject("");
    setTime("");

    try {
      await addDoc(collection(db, "users", userId, "plans"), {
        day: newSlot.day,
        subject: newSlot.subject,
        type: newSlot.type,
        time: newSlot.time,
        priority: newSlot.priority,
        completed: false,
        createdAt: newSlot.createdAt,
      });
    } catch (err: any) {
      if (err?.code !== "permission-denied") {
        setError(err.message || "Failed to save schedule slot.");
      }
    }
  };

  const handleToggleComplete = async (slot: TimetableSlot) => {
    const next = plans.map((p) =>
      p.id === slot.id ? { ...p, completed: !p.completed } : p
    );
    setPlans(next);
    setLocal(userId, "plans", next);

    if (slot.id.startsWith("local_") || slot.id.startsWith("auto_")) return;

    try {
      await updateDoc(doc(db, "users", userId, "plans", slot.id), {
        completed: !slot.completed,
      });
    } catch (err: any) {
      if (err?.code !== "permission-denied") {
        setError(err.message || "Failed to update slot.");
      }
    }
  };

  const filteredPlans = useMemo(() => {
    return plans.filter((p) => {
      const slotDay = p.day || "Mon";
      const slotType = p.type || "Learn";
      const dayMatch = selectedDay === "All" || slotDay === selectedDay;
      const typeMatch = selectedType === "All" || slotType === selectedType;
      return dayMatch && typeMatch;
    });
  }, [plans, selectedDay, selectedType]);

  const completedCount = plans.filter((p) => p.completed).length;
  const progressPercent = plans.length > 0 ? Math.round((completedCount / plans.length) * 100) : 0;

  const typeBadge = (t: SessionType) => {
    if (t === "Assessment") return { bg: "rgba(239, 68, 68, 0.16)", color: "#f87171", icon: ClipboardList };
    if (t === "Practice") return { bg: "rgba(59, 130, 246, 0.16)", color: "#60a5fa", icon: Code2 };
    return { bg: "rgba(139, 92, 246, 0.16)", color: "#c4b5fd", icon: BookOpen };
  };

  return (
    <div style={styles.container} className="animate-fade-in">
      <div style={styles.headerRow}>
        <div>
          <h1 style={styles.title}>Weekly Study Timetable 📅</h1>
          <p style={styles.subtitle}>
            Structured schedule for your enrolled courses, practice tests, and weekly assessments.
          </p>
        </div>
        {enrolledCourseIds.size > 0 && (
          <button onClick={handleGenerateTimetable} style={styles.regenBtn}>
            <Sparkles size={16} />
            Sync Enrolled Courses
          </button>
        )}
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {/* Progress Overview */}
      <div className="glass-panel" style={styles.progressCard}>
        <div style={styles.progressHeader}>
          <span style={styles.progressLabel}>Weekly Completion</span>
          <span style={styles.progressValue}>{completedCount} / {plans.length} Sessions ({progressPercent}%)</span>
        </div>
        <div style={styles.progressBarBg}>
          <div style={{ ...styles.progressBarFill, width: `${progressPercent}%` }} />
        </div>
      </div>

      {/* Filters */}
      <div style={styles.filtersWrap}>
        <div style={styles.filterGroup}>
          {["All", ...DAYS].map((d) => (
            <button
              key={d}
              onClick={() => setSelectedDay(d)}
              style={{
                ...styles.filterPill,
                ...(selectedDay === d ? styles.filterPillActive : {}),
              }}
            >
              {d}
            </button>
          ))}
        </div>
        <div style={styles.filterGroup}>
          {(["All", "Learn", "Practice", "Assessment"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setSelectedType(t)}
              style={{
                ...styles.filterPill,
                ...(selectedType === t ? styles.filterPillActive : {}),
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Timetable List */}
      <div style={styles.list}>
        {filteredPlans.length === 0 ? (
          <div className="glass-panel" style={styles.emptyCard}>
            <Calendar size={32} color="#8b3dff" />
            <p style={{ color: "#e5e7eb", fontWeight: 600 }}>
              {enrolledCourseIds.size === 0
                ? "Enroll in a course from the Courses tab to auto-generate your weekly timetable."
                : "No sessions match the selected day or type filter."}
            </p>
          </div>
        ) : (
          filteredPlans.map((slot) => {
            const badge = typeBadge(slot.type || "Learn");
            const BadgeIcon = badge.icon;
            return (
              <div
                key={slot.id}
                className="glass-panel"
                onClick={() => handleToggleComplete(slot)}
                style={{
                  ...styles.slotCard,
                  opacity: slot.completed ? 0.65 : 1,
                }}
              >
                <div style={styles.slotLeft}>
                  {slot.completed ? (
                    <CheckCircle2 size={22} color="#10b981" />
                  ) : (
                    <Circle size={22} color="#6b7280" />
                  )}
                  <div>
                    <div style={{ ...styles.slotTitle, textDecoration: slot.completed ? "line-through" : "none" }}>
                      {slot.subject}
                    </div>
                    <div style={styles.slotMeta}>
                      <span style={styles.dayTag}>{slot.day || "Mon"}</span>
                      <span>{slot.time}</span>
                    </div>
                  </div>
                </div>
                <span style={{ ...styles.typeBadge, backgroundColor: badge.bg, color: badge.color }}>
                  <BadgeIcon size={14} />
                  {slot.type || "Learn"}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Add Custom Timetable Slot */}
      <form onSubmit={handleAddCustomSlot} className="glass-panel" style={styles.formCard}>
        <h3 style={styles.formTitle}>Add Custom Timetable Slot</h3>
        <div style={styles.formRow}>
          <select value={day} onChange={(e) => setDay(e.target.value)} style={styles.select}>
            {DAYS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select value={type} onChange={(e) => setType(e.target.value as SessionType)} style={styles.select}>
            <option value="Learn">Learn</option>
            <option value="Practice">Practice Test</option>
            <option value="Assessment">Assessment</option>
          </select>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Topic or subject (e.g. Graph Theory)"
            required
            style={styles.input}
          />
          <input
            type="text"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            placeholder="Time (e.g. 6:30 PM)"
            required
            style={styles.inputSmall}
          />
          <button type="submit" style={styles.addBtn}>Add</button>
        </div>
      </form>
    </div>
  );
};

const styles = {
  container: {
    maxWidth: "960px",
    margin: "0 auto",
    display: "flex",
    flexDirection: "column" as const,
    gap: "20px",
  },
  headerRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap" as const,
    gap: "12px",
  },
  title: { fontSize: "2.2rem", color: "#fff" },
  subtitle: { fontSize: "1rem", color: "#9ca3af", marginTop: "4px" },
  regenBtn: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 16px",
    borderRadius: "10px",
    border: "1px solid rgba(139, 61, 255, 0.5)",
    backgroundColor: "rgba(139, 61, 255, 0.18)",
    color: "#e9d5ff",
    fontWeight: 600,
    cursor: "pointer",
  },
  error: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    color: "#f87171",
    padding: "12px",
    borderRadius: "10px",
  },
  progressCard: { padding: "18px 22px", display: "flex", flexDirection: "column" as const, gap: "10px" },
  progressHeader: { display: "flex", justifyContent: "space-between", fontSize: "0.95rem" },
  progressLabel: { color: "#9ca3af", fontWeight: 600 },
  progressValue: { color: "#10b981", fontWeight: 700 },
  progressBarBg: { height: "8px", borderRadius: "999px", backgroundColor: "rgba(255,255,255,0.08)", overflow: "hidden" },
  progressBarFill: { height: "100%", backgroundColor: "#8b5cf6", transition: "width 0.3s ease" },
  filtersWrap: { display: "flex", justifyContent: "space-between", flexWrap: "wrap" as const, gap: "10px" },
  filterGroup: { display: "flex", flexWrap: "wrap" as const, gap: "6px" },
  filterPill: {
    padding: "6px 12px",
    borderRadius: "8px",
    border: "1px solid rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.04)",
    color: "#9ca3af",
    cursor: "pointer",
    fontSize: "0.85rem",
    fontWeight: 600,
  },
  filterPillActive: {
    backgroundColor: "#8b3dff",
    borderColor: "#8b3dff",
    color: "#fff",
  },
  list: { display: "flex", flexDirection: "column" as const, gap: "10px" },
  emptyCard: { padding: "36px", display: "flex", flexDirection: "column" as const, alignItems: "center", gap: "10px", textAlign: "center" as const },
  slotCard: {
    padding: "16px 20px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    cursor: "pointer",
    gap: "12px",
  },
  slotLeft: { display: "flex", alignItems: "center", gap: "14px" },
  slotTitle: { color: "#fff", fontWeight: 600, fontSize: "1rem" },
  slotMeta: { display: "flex", alignItems: "center", gap: "10px", marginTop: "4px", fontSize: "0.85rem", color: "#9ca3af" },
  dayTag: {
    backgroundColor: "rgba(255,255,255,0.08)",
    color: "#e5e7eb",
    padding: "2px 8px",
    borderRadius: "6px",
    fontWeight: 600,
  },
  typeBadge: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 12px",
    borderRadius: "999px",
    fontSize: "0.82rem",
    fontWeight: 600,
    flexShrink: 0,
  },
  formCard: { padding: "20px", display: "flex", flexDirection: "column" as const, gap: "12px" },
  formTitle: { fontSize: "1.05rem", color: "#fff" },
  formRow: { display: "flex", flexWrap: "wrap" as const, gap: "10px" },
  select: {
    padding: "10px 12px",
    borderRadius: "10px",
    border: "1px solid rgba(255,255,255,0.12)",
    backgroundColor: "#141b33",
    color: "#fff",
  },
  input: {
    flex: 1,
    minWidth: "200px",
    padding: "10px 12px",
    borderRadius: "10px",
    border: "1px solid rgba(255,255,255,0.12)",
    backgroundColor: "#141b33",
    color: "#fff",
  },
  inputSmall: {
    width: "140px",
    padding: "10px 12px",
    borderRadius: "10px",
    border: "1px solid rgba(255,255,255,0.12)",
    backgroundColor: "#141b33",
    color: "#fff",
  },
  addBtn: {
    padding: "10px 18px",
    borderRadius: "10px",
    border: "none",
    backgroundColor: "#8b3dff",
    color: "#fff",
    fontWeight: 600,
    cursor: "pointer",
  },
};
