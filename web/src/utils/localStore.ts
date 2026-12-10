export interface LocalEnrollment {
  courseId: string;
  progress: number;
  enrolledAt: number;
}

export interface LocalStudyPlan {
  id: string;
  subject: string;
  time: string;
  priority: "High" | "Medium" | "Low";
  completed: boolean;
  createdAt: number;
}

export interface LocalTestAttempt {
  id: string;
  testId: string;
  courseId: string;
  title: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  createdAt: number;
}

export interface LocalChatEntry {
  id: string;
  text: string;
  userMessage: boolean;
  createdAt: number;
}

const EVENT_NAME = "smartstudy-local-store";

function storageKey(userId: string, key: string): string {
  return `smartstudy_${userId}_${key}`;
}

export function getLocal<T>(userId: string, key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(storageKey(userId, key));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function setLocal<T>(userId: string, key: string, value: T): void {
  try {
    window.localStorage.setItem(storageKey(userId, key), JSON.stringify(value));
    window.dispatchEvent(
      new CustomEvent(EVENT_NAME, { detail: { userId, key } })
    );
  } catch (err) {
    console.warn("Failed to write localStorage:", err);
  }
}

export function subscribeLocal(
  userId: string,
  key: string,
  onChange: () => void
): () => void {
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<{ userId: string; key: string }>).detail;
    if (!detail || (detail.userId === userId && detail.key === key)) {
      onChange();
    }
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

export interface DirectoryUser {
  uid: string;
  fullName: string;
  email?: string;
  collegeName?: string;
  photoUrl?: string;
  xp: number;
  streak: number;
}

const DIRECTORY_KEY = "smartstudy_global_users_directory";

export function getDirectoryUsers(): DirectoryUser[] {
  try {
    const raw = window.localStorage.getItem(DIRECTORY_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as DirectoryUser[];
  } catch {
    return [];
  }
}

export function registerDirectoryUser(user: DirectoryUser): void {
  try {
    const list = getDirectoryUsers();
    const idx = list.findIndex((u) => u.uid === user.uid);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...user };
    } else {
      list.push(user);
    }
    window.localStorage.setItem(DIRECTORY_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}
