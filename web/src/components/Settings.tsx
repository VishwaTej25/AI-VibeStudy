import React, { useState } from "react";
import {
  Settings as SettingsIcon,
  LogOut,
  Eye,
  Mic,
  Bell,
  Shield,
  Sliders,
  Download,
  Trash2,
  Check,
} from "lucide-react";
import { auth, db } from "../firebase";
import { doc, setDoc } from "firebase/firestore";
import { setLocal } from "../utils/localStore";

interface SettingsProps {
  userId: string;
  settings: any;
  onUpdateSettings?: (next: any) => void;
  onLogout: () => void;
}

export const Settings: React.FC<SettingsProps> = ({
  userId,
  settings,
  onUpdateSettings,
  onLogout,
}) => {
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const updateSetting = async (key: string, value: any) => {
    const nextSettings = {
      ...settings,
      [key]: value,
      updatedAt: Date.now(),
    };
    onUpdateSettings?.(nextSettings);
    setLocal(userId, "settings", nextSettings);
    setSavedToast("Saved");
    setTimeout(() => setSavedToast(null), 1500);

    try {
      const settingsRef = doc(db, "users", userId, "private", "settings");
      await setDoc(settingsRef, nextSettings, { merge: true });
    } catch (err) {
      console.warn("Settings saved locally (Firestore write blocked):", err);
    }
  };

  const handleExportData = () => {
    const data: Record<string, any> = {};
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(`smartstudy_${userId}_`)) {
        try {
          data[k] = JSON.parse(window.localStorage.getItem(k) || "null");
        } catch {
          data[k] = window.localStorage.getItem(k);
        }
      }
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smartstudy_backup_${userId.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearCache = () => {
    if (!window.confirm("Clear local study cache for this browser?")) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(`smartstudy_${userId}_`)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    setSavedToast("Cache cleared");
    setTimeout(() => setSavedToast(null), 2000);
  };

  const handleLogout = async () => {
    await auth.signOut();
    onLogout();
  };

  return (
    <div style={styles.container} className="animate-fade-in">
      <div style={styles.headerRow}>
        <div style={styles.header}>
          <SettingsIcon size={28} color="#8b3dff" />
          <div>
            <h1 style={styles.title}>Settings ⚙️</h1>
            <p style={styles.subtitle}>Customize your learning experience, privacy, notifications, and account.</p>
          </div>
        </div>
        {savedToast && (
          <span style={styles.toast}>
            <Check size={14} /> {savedToast}
          </span>
        )}
      </div>

      {/* Appearance & Accessibility */}
      <div style={styles.section}>
        <h3 style={styles.sectionTitle}>Appearance & Accessibility</h3>
        <div className="glass-panel" style={styles.card}>
          <div style={styles.cardLeft}>
            <Eye size={20} color="#8b3dff" />
            <div>
              <div style={styles.settingTitle}>Dark Mode</div>
              <div style={styles.settingDesc}>Use low-light visual styles across all screens.</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.darkMode !== false}
            onChange={() => updateSetting("darkMode", !(settings.darkMode !== false))}
            style={styles.checkbox}
          />
        </div>
        <div className="glass-panel" style={styles.card}>
          <div style={styles.cardLeft}>
            <Sliders size={20} color="#3b82f6" />
            <div>
              <div style={styles.settingTitle}>Font Size</div>
              <div style={styles.settingDesc}>Adjust reading comfort for notes and quizzes.</div>
            </div>
          </div>
          <select
            value={settings.fontSize || "Medium"}
            onChange={(e) => updateSetting("fontSize", e.target.value)}
            style={styles.select}
          >
            <option value="Small">Small</option>
            <option value="Medium">Medium</option>
            <option value="Large">Large</option>
          </select>
        </div>
      </div>

      {/* AI & Learning Preferences */}
      <div style={styles.section}>
        <h3 style={styles.sectionTitle}>AI & Learning Preferences</h3>
        <div className="glass-panel" style={styles.card}>
          <div style={styles.cardLeft}>
            <Mic size={20} color="#00b894" />
            <div>
              <div style={styles.settingTitle}>AI Voice Assistant</div>
              <div style={styles.settingDesc}>Hear study guides and explanations read aloud.</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.aiVoice !== false}
            onChange={() => updateSetting("aiVoice", !(settings.aiVoice !== false))}
            style={styles.checkbox}
          />
        </div>
        <div className="glass-panel" style={styles.card}>
          <div style={styles.cardLeft}>
            <Sliders size={20} color="#f59e0b" />
            <div>
              <div style={styles.settingTitle}>Quiz Difficulty</div>
              <div style={styles.settingDesc}>Control default challenge level for Practice & Assessments.</div>
            </div>
          </div>
          <select
            value={settings.quizDifficulty || "Adaptive"}
            onChange={(e) => updateSetting("quizDifficulty", e.target.value)}
            style={styles.select}
          >
            <option value="Standard">Standard</option>
            <option value="Adaptive">Adaptive</option>
            <option value="Challenge">Challenge</option>
          </select>
        </div>
        <div className="glass-panel" style={styles.card}>
          <div style={styles.cardLeft}>
            <Sliders size={20} color="#ec4899" />
            <div>
              <div style={styles.settingTitle}>Daily Study Goal</div>
              <div style={styles.settingDesc}>Target study minutes per day for your timetable.</div>
            </div>
          </div>
          <select
            value={settings.dailyGoalMinutes || 60}
            onChange={(e) => updateSetting("dailyGoalMinutes", Number(e.target.value))}
            style={styles.select}
          >
            <option value={30}>30 mins/day</option>
            <option value={60}>60 mins/day</option>
            <option value={90}>90 mins/day</option>
            <option value={120}>120 mins/day</option>
          </select>
        </div>
      </div>

      {/* Notifications & Privacy */}
      <div style={styles.section}>
        <h3 style={styles.sectionTitle}>Notifications & Privacy</h3>
        <div className="glass-panel" style={styles.card}>
          <div style={styles.cardLeft}>
            <Bell size={20} color="#ec4899" />
            <div>
              <div style={styles.settingTitle}>Smart Study & Streak Alerts</div>
              <div style={styles.settingDesc}>Receive reminders for timetable sessions and streaks.</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.notifications !== false}
            onChange={() => updateSetting("notifications", !(settings.notifications !== false))}
            style={styles.checkbox}
          />
        </div>
        <div className="glass-panel" style={styles.card}>
          <div style={styles.cardLeft}>
            <Shield size={20} color="#10b981" />
            <div>
              <div style={styles.settingTitle}>Show on College Leaderboard</div>
              <div style={styles.settingDesc}>Allow classmates in your college to see your rank & XP.</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.showOnLeaderboard !== false}
            onChange={() => updateSetting("showOnLeaderboard", !(settings.showOnLeaderboard !== false))}
            style={styles.checkbox}
          />
        </div>
        <div className="glass-panel" style={styles.card}>
          <div style={styles.cardLeft}>
            <Shield size={20} color="#60a5fa" />
            <div>
              <div style={styles.settingTitle}>Allow Friend Requests by UID</div>
              <div style={styles.settingDesc}>Let other students find you using your Student UID.</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.allowFriendRequests !== false}
            onChange={() => updateSetting("allowFriendRequests", !(settings.allowFriendRequests !== false))}
            style={styles.checkbox}
          />
        </div>
      </div>

      {/* Account & Data */}
      <div style={styles.section}>
        <h3 style={styles.sectionTitle}>Account & Data</h3>
        <div style={styles.actionRow}>
          <button onClick={handleExportData} style={styles.secondaryBtn}>
            <Download size={16} /> Export Study Data
          </button>
          <button onClick={handleClearCache} style={styles.secondaryBtn}>
            <Trash2 size={16} /> Clear Local Cache
          </button>
        </div>
        <button onClick={handleLogout} style={styles.logoutBtn}>
          <LogOut size={20} />
          Logout from Account
        </button>
      </div>
    </div>
  );
};

const styles = {
  container: { maxWidth: "760px", margin: "0 auto", display: "flex", flexDirection: "column" as const, gap: "24px" },
  headerRow: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" },
  header: { display: "flex", alignItems: "center", gap: "14px" },
  title: { fontSize: "2.2rem", color: "#fff" },
  subtitle: { fontSize: "0.95rem", color: "#9ca3af", marginTop: "4px" },
  toast: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 12px",
    borderRadius: "999px",
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    color: "#34d399",
    fontSize: "0.85rem",
    fontWeight: 600,
  },
  section: { display: "flex", flexDirection: "column" as const, gap: "10px" },
  sectionTitle: { fontSize: "0.95rem", color: "#a78bfa", textTransform: "uppercase" as const, letterSpacing: "0.06em" },
  card: { padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" },
  cardLeft: { display: "flex", alignItems: "center", gap: "14px" },
  settingTitle: { fontSize: "1rem", fontWeight: 600, color: "#fff" },
  settingDesc: { fontSize: "0.85rem", color: "#9ca3af", marginTop: "2px" },
  checkbox: { width: "20px", height: "20px", accentColor: "#8b3dff", cursor: "pointer" },
  select: {
    padding: "8px 12px",
    borderRadius: "8px",
    border: "1px solid rgba(255,255,255,0.14)",
    backgroundColor: "#141b33",
    color: "#fff",
    fontSize: "0.9rem",
  },
  actionRow: { display: "flex", gap: "12px", flexWrap: "wrap" as const },
  secondaryBtn: {
    flex: 1,
    minWidth: "180px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
    padding: "12px",
    borderRadius: "10px",
    border: "1px solid rgba(255,255,255,0.14)",
    backgroundColor: "rgba(255,255,255,0.05)",
    color: "#e5e7eb",
    fontWeight: 600,
    cursor: "pointer",
  },
  logoutBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "10px",
    padding: "14px",
    borderRadius: "12px",
    border: "none",
    backgroundColor: "#ef4444",
    color: "#fff",
    fontWeight: 700,
    fontSize: "1rem",
    cursor: "pointer",
    marginTop: "6px",
  },
};
