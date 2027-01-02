'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createClient } from '@/lib/supabase/client';
import MotivationLogo from '@/components/MotivationLogo';
import {
  OFFICIAL_LEGEND,
  TIMETABLE_CATALOG_COURSES,
  TIMETABLE_DAYS,
  WEEKLY_TIMETABLE,
  type TimetableEntry,
  getLocalISODate,
  resolveSubjectByCourseId,
  shiftISODate,
} from '@/lib/timetable';

type TimetableEntryKind = TimetableEntry['kind'];

export interface SubjectItem {
  id: string;
  code: string;
  name: string;
  kind: 'lecture' | 'lab' | 'tutorial';
  faculty: string;
  attended_classes: number;
  total_classes: number;
  cancelled_classes?: number;
  holiday_classes?: number;
}

export interface LogEntry {
  id: string;
  subjectId: string;
  code: string;
  name: string;
  kind: SubjectItem['kind'];
  date: string;
  time: string;
  status: 'present' | 'absent' | 'cancelled' | 'holiday';
  slotKey?: string;
  note?: string;
}

export interface ExamWeekItem {
  id: string;
  title: string;
  start: string;
  end: string;
  category: string;
}

type ViewTab = 'dashboard' | 'mark' | 'timetable' | 'subjects' | 'exams';
const VIEW_ORDER: ViewTab[] = ['dashboard', 'mark', 'timetable', 'subjects', 'exams'];

function pct(attended: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((attended / total) * 1000) / 10;
}

function formatPctLabel(attended: number, total: number): string {
  return total <= 0 ? '—' : `${pct(attended, total)}%`;
}

function calcInsight(attended: number, total: number, target = 75): { headline: string; sub: string; status: 'safe' | 'warning' | 'danger' } {
  if (total === 0) {
    return { headline: 'No classes logged yet', sub: 'Start marking classes to track your percentage.', status: 'safe' };
  }
  const current = (attended / total) * 100;
  if (current >= target) {
    const canSkip = Math.floor((attended * 100 - target * total) / target);
    if (canSkip > 0) {
      return {
        headline: `Safe — Can skip ${canSkip} class${canSkip > 1 ? 'es' : ''}`,
        sub: `You stay at or above ${target}% even if you miss ${canSkip} upcoming class${canSkip > 1 ? 'es' : ''}.`,
        status: current - target < 4 ? 'warning' : 'safe',
      };
    }
    if (current > target + 0.5) {
      return {
        headline: '0 safe skips left',
        sub: `Currently at ${Math.round(current)}% (above ${target}%). Attend the next class to earn a skip.`,
        status: 'safe',
      };
    }
    return {
      headline: `Right at ${target}% threshold`,
      sub: `Attending the next class builds a safe buffer above ${target}%.`,
      status: 'warning',
    };
  }
  const need = Math.ceil((target * total - 100 * attended) / (100 - target));
  return {
    headline: `Attend next ${need} class${need > 1 ? 'es' : ''} straight`,
    sub: `You need ${need} consecutive present class${need > 1 ? 'es' : ''} to reach ${target}%.`,
    status: 'danger',
  };
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'ST'
  );
}

const SHORT_CHART_LABELS: Record<string, string> = {
  BS231: 'Maths',
  BS232: 'HV',
  EE232: 'EMI',
  EC234: 'Analog',
  CS235: 'OOPs',
  CS236: 'DLD',
  'EE232(P)': 'EMI Lab',
  'EC234(P)': 'Analog Lab',
  'CS235(P)': 'OOPs Lab',
  'CS236(P)': 'DLD Lab',
};

function getChartShortLabel(sub: SubjectItem): string {
  const key = sub.code.toUpperCase().replace(/\s+/g, '');
  return SHORT_CHART_LABELS[key] ?? sub.code;
}

const KIND_ORDER: Record<SubjectItem['kind'], number> = {
  lecture: 0,
  tutorial: 1,
  lab: 2,
};

interface QuickEditStep {
  tempId: string;
  logId: string | null;
  status: 'present' | 'absent';
}

interface QuickEditEntry {
  baseline: { attended: number; total: number };
  steps: QuickEditStep[];
}

const AVATAR_COLORS = ['#3e7480', '#558e99', '#304c57', '#b0803a', '#4c7390', '#b45a4c'];

export default function AttendEaseApp({
  initialUserEmail,
}: {
  initialUserEmail: string | null;
}) {
  const [userEmail, setUserEmail] = useState<string | null>(initialUserEmail);
  const [userName, setUserName] = useState<string>('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loginBatch, setLoginBatch] = useState<'A' | 'B'>('A');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [authSpot, setAuthSpot] = useState<{ x: number; y: number; rx: number; ry: number; active: boolean }>({
    x: 50,
    y: 50,
    rx: 0,
    ry: 0,
    active: false,
  });
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntilMs, setLockUntilMs] = useState(0);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [dataHydrated, setDataHydrated] = useState(false);

  const [activeView, setActiveView] = useState<ViewTab>('dashboard');
  const [vSlideDir, setVSlideDir] = useState<'down' | 'up' | 'initial'>('initial');

  function navigateToView(nextView: ViewTab) {
    if (nextView === activeView) return;
    const prevIdx = VIEW_ORDER.indexOf(activeView);
    const nextIdx = VIEW_ORDER.indexOf(nextView);
    setVSlideDir(nextIdx >= prevIdx ? 'down' : 'up');
    setActiveView(nextView);
  }
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('dark');
  const [batch, setBatch] = useState<'A' | 'B'>('A');
  const [ttBatchFilter, setTtBatchFilter] = useState<'A' | 'B' | 'both'>('A');
  const [targetPct, setTargetPct] = useState<number>(75);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [examWeeks, setExamWeeks] = useState<ExamWeekItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const demoBackupRef = useRef<{ subjects: SubjectItem[]; logs: LogEntry[]; examWeeks: ExamWeekItem[] } | null>(null);

  // Filters
  const [chartFilter, setChartFilter] = useState<'all' | 'lecture' | 'lab'>('all');
  const [subjectFilter, setSubjectFilter] = useState<'all' | 'lecture' | 'lab'>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // Quick edit undo history & Revert-to-Date modal for Subjects & Labs
  const [quickHistory, setQuickHistory] = useState<Record<string, QuickEditEntry>>({});
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [revertModal, setRevertModal] = useState<{ open: boolean; subjectId: string | null }>({
    open: false,
    subjectId: null,
  });
  const [revertDate, setRevertDate] = useState(() => shiftISODate(getLocalISODate(), -1));

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  // Notifications dropdown state
  const [notifOpen, setNotifOpen] = useState(false);

  // Three-dots ("More") dropdown state in top bar
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.more-menu-wrap')) setMoreMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreMenuOpen]);

  useEffect(() => {
    if (!notifOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.notif-wrap')) setNotifOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen]);

  // Excluded days & holidays popup calendar on Dashboard
  const [exclCalOpen, setExclCalOpen] = useState(false);
  const [exclCalYear, setExclCalYear] = useState(() => new Date().getFullYear());
  const [exclCalMonth, setExclCalMonth] = useState(() => new Date().getMonth());

  // Weekly timetable quick-view popup on Dashboard
  const [ttModalOpen, setTtModalOpen] = useState(false);
  const [ttModalTab, setTtModalTab] = useState<'A' | 'B' | 'both' | 'faculty'>('A');

  useEffect(() => {
    if (!ttModalOpen) return;
    setTtModalTab(batch);
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTtModalOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.paddingRight = prevBodyPaddingRight;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [ttModalOpen, batch]);

  function changeExclCalMonth(delta: number) {
    let nextMonth = exclCalMonth + delta;
    let nextYear = exclCalYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setExclCalMonth(nextMonth);
    setExclCalYear(nextYear);
  }

  // Mark attendance date & calendar
  const [markDate, setMarkDate] = useState(() => getLocalISODate());
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [dayBusy, setDayBusy] = useState(false);

  function selectMarkDate(nextIso: string, syncCalendar = true) {
    setMarkDate(nextIso);
    if (syncCalendar) {
      const [y, m] = nextIso.split('-').map(Number);
      if (y && m) {
        setCalYear(y);
        setCalMonth(m - 1);
      }
    }
  }

  function changeCalendarMonth(delta: number) {
    let nextMonth = calMonth + delta;
    let nextYear = calYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setCalMonth(nextMonth);
    setCalYear(nextYear);
  }

  // Add subject form
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<SubjectItem['kind']>('lecture');
  const [newFaculty, setNewFaculty] = useState('');

  // Exam form
  const [examTitle, setExamTitle] = useState('');
  const [examStart, setExamStart] = useState('');
  const [examEnd, setExamEnd] = useState('');
  const [examCategory, setExamCategory] = useState('Mid-Sem');

  useEffect(() => {
    const saved = window.localStorage.getItem('attendease_theme');
    if (saved === 'dark' || saved === 'light') {
      setThemeMode(saved);
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeMode);
    window.localStorage.setItem('attendease_theme', themeMode);
  }, [themeMode]);

  function cycleThemeMode(e?: React.MouseEvent<HTMLButtonElement>) {
    const nextTheme: 'dark' | 'light' = themeMode === 'dark' ? 'light' : 'dark';
    const root = document.documentElement;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & {
      startViewTransition?: (updateCallback: () => void) => { finished: Promise<void> };
    };

    if (!doc.startViewTransition || prefersReduced) {
      setThemeMode(nextTheme);
      return;
    }

    // Start from the top-right corner (or the clicked top-right Theme button) and sweep diagonally to bottom-left
    let originX = window.innerWidth;
    let originY = 0;
    if (e?.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.left > window.innerWidth / 2 && rect.top < window.innerHeight / 2) {
        originX = rect.left + rect.width / 2;
        originY = rect.top + rect.height / 2;
      }
    }

    const endRadius =
      Math.hypot(
        Math.max(originX, window.innerWidth - originX),
        Math.max(originY, window.innerHeight - originY)
      ) + 340;

    root.style.setProperty('--theme-x', `${originX}px`);
    root.style.setProperty('--theme-y', `${originY}px`);
    root.style.setProperty('--theme-r', `${endRadius}px`);
    root.classList.add('theme-transitioning');

    const transition = doc.startViewTransition(() => {
      root.setAttribute('data-theme', nextTheme);
      window.localStorage.setItem('attendease_theme', nextTheme);
      flushSync(() => {
        setThemeMode(nextTheme);
      });
    });

    transition.finished.finally(() => {
      root.classList.remove('theme-transitioning');
    });
  }

  useEffect(() => {
    try {
      window.localStorage.removeItem('attendease_dev_users');
      window.localStorage.removeItem('attendease_dev_session');
      for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith('attendease_dev_data_')) {
          window.localStorage.removeItem(k);
        }
      }
    } catch {
      // Ignore storage errors
    }
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    if (authErr) {
      setAuthMsg({
        type: 'error',
        text: authErr === '1' ? 'Google sign-in failed. Check Supabase Redirect URLs.' : authErr,
      });
      window.history.replaceState({}, '', window.location.pathname);
    }
    try {
      const supabase = createClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        setUserEmail(session?.user?.email ?? null);
      });
      return () => subscription.unsubscribe();
    } catch {
      return undefined;
    }
  }, []);

  const cacheKeyFor = (email: string) => `attendease_cache_${email.toLowerCase()}`;

  const isRemovedActivity = (s: { id: string; code: string; name?: string; kind: string }) => {
    const code = String(s.code || '').toUpperCase().trim();
    const name = String(s.name || '').toUpperCase();
    return (
      String(s.kind) === 'activity' ||
      s.id === 'activity' ||
      code === 'ACT' ||
      /\b(NCC|NSS|NSO|SCOUT|YOGA)\b/.test(name)
    );
  };

  async function refreshFromServer() {
    let removedIds = new Set<string>();
    let latestLogs: LogEntry[] | null = null;

    const subTask = fetch('/api/subjects')
      .then((r) => (r.ok ? r.json() : null))
      .then((subData) => {
        if (subData?.subjects && Array.isArray(subData.subjects)) {
          const rawSubs = subData.subjects as Array<SubjectItem & { kind: string }>;
          const cleanSubs = rawSubs.filter((s) => !isRemovedActivity(s));
          removedIds = new Set(rawSubs.filter(isRemovedActivity).map((s) => s.id));
          setSubjects(cleanSubs);
          if (latestLogs) {
            setLogs(latestLogs.filter((l) => !removedIds.has(l.subjectId)));
          }
        }
      });

    const logTask = fetch('/api/attendance')
      .then((r) => (r.ok ? r.json() : null))
      .then((logData) => {
        if (logData?.logs && Array.isArray(logData.logs)) {
          const cleanLogs = (logData.logs as LogEntry[]).filter(
            (l) => !isRemovedActivity({ id: l.subjectId, code: l.code, name: l.name, kind: l.kind })
          );
          latestLogs = cleanLogs;
          setLogs(removedIds.size > 0 ? cleanLogs.filter((l) => !removedIds.has(l.subjectId)) : cleanLogs);
        }
      });

    const profTask = fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((profData) => {
        if (profData?.profile) {
          const pBatch = profData.profile.batch === 'B' ? 'B' : 'A';
          setBatch(pBatch);
          setTtBatchFilter(pBatch);
          setUserName(profData.profile.full_name || userEmail?.split('@')[0] || 'Student');
          if (typeof profData.profile.target_percentage === 'number') {
            setTargetPct(profData.profile.target_percentage);
          }
        } else if (userEmail) {
          setUserName(userEmail.split('@')[0]);
        }
      });

    const examTask = fetch('/api/exams')
      .then((r) => (r.ok ? r.json() : null))
      .then((examData) => {
        if (examData?.exams && Array.isArray(examData.exams)) {
          setExamWeeks(examData.exams);
        }
      });

    await Promise.all([subTask, logTask, profTask, examTask]);
  }

  // Instant stale-while-revalidate hydrate from per-user cache, then sync fresh data from Supabase
  useEffect(() => {
    if (!userEmail) {
      setDataHydrated(false);
      return;
    }

    let hasCachedData = false;
    try {
      const raw = window.localStorage.getItem(cacheKeyFor(userEmail));
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached.subjects) && cached.subjects.length > 0) {
          setSubjects(cached.subjects);
          hasCachedData = true;
        }
        if (Array.isArray(cached.logs)) setLogs(cached.logs);
        if (Array.isArray(cached.examWeeks)) setExamWeeks(cached.examWeeks);
        if (cached.batch === 'A' || cached.batch === 'B') {
          setBatch(cached.batch);
          setTtBatchFilter(cached.batch);
        }
        if (typeof cached.targetPct === 'number') setTargetPct(cached.targetPct);
        if (typeof cached.userName === 'string' && cached.userName) setUserName(cached.userName);
      }
    } catch {
      // Ignore corrupt cache entries
    }

    let cancelled = false;
    setLoading(!hasCachedData);
    refreshFromServer()
      .catch(() => {
        if (!cancelled && !hasCachedData) setStatusMsg('Could not sync data from Supabase.');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setDataHydrated(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userEmail]);

  // Persist fresh synced state per user so next refresh paints Subject banners instantaneously
  useEffect(() => {
    if (!userEmail || !dataHydrated || demoMode) return;
    try {
      window.localStorage.setItem(
        cacheKeyFor(userEmail),
        JSON.stringify({ subjects, logs, examWeeks, batch, targetPct, userName })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [userEmail, dataHydrated, demoMode, subjects, logs, examWeeks, batch, targetPct, userName]);

  function toggleDemoData() {
    if (demoMode) {
      const backup = demoBackupRef.current;
      if (backup) {
        setSubjects(backup.subjects);
        setLogs(backup.logs);
        setExamWeeks(backup.examWeeks);
      }
      demoBackupRef.current = null;
      setDemoMode(false);
      setQuickHistory({});
      setStatusMsg('');
      return;
    }

    demoBackupRef.current = { subjects, logs, examWeeks };

    // Build subject list from existing subjects or official timetable catalog
    const baseSubjects: SubjectItem[] = (subjects.length > 0 ? subjects : TIMETABLE_CATALOG_COURSES.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      kind: c.kind,
      faculty: c.faculty,
      attended_classes: 0,
      total_classes: 0,
      cancelled_classes: 0,
      holiday_classes: 0,
    }))).map((s) => ({
      ...s,
      attended_classes: 0,
      total_classes: 0,
      cancelled_classes: 0,
      holiday_classes: 0,
    }));

    const subMap = new Map<string, SubjectItem>(baseSubjects.map((s) => [s.id, s]));
    const demoLogs: LogEntry[] = [];
    const today = getLocalISODate();

    // Deterministic target attendance pattern per course so Safe / At-Risk / Danger bars all show up
    const coursePresentPattern: Record<string, number[]> = {
      BS231: [1, 1, 1, 1, 1, 1, 1, 0, 1],
      BS232: [1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      EE232: [1, 1, 1, 0, 1, 1, 1, 1, 0],
      EC234: [1, 1, 0, 1, 1, 0, 1],
      CS235: [1, 1, 1, 1, 0, 1, 1, 1, 1, 0],
      CS236: [1, 0, 1, 1, 0, 1, 0, 1],
      'EE232(P)': [1, 1, 1, 1],
      'EC234(P)': [1, 1, 1, 0],
      'CS235(P)': [1, 1, 1, 1, 0],
      'CS236(P)': [1, 0, 1],
    };
    const slotCounters = new Map<string, number>();

    // Walk back 28 days (4 weeks) ending today using exact WEEKLY_TIMETABLE for active batch
    let holidayAssigned = false;
    for (let offset = 27; offset >= 0; offset -= 1) {
      const iso = shiftISODate(today, -offset);
      const dow = new Date(`${iso}T00:00:00`).getDay();
      const daySlots = WEEKLY_TIMETABLE[dow] ?? [];
      if (daySlots.length === 0) continue;

      const isHolidayDay = !holidayAssigned && offset <= 11 && offset >= 8;
      if (isHolidayDay) holidayAssigned = true;

      daySlots.forEach((slot) => {
        slot.entries.forEach((entry) => {
          if (entry.batch !== 'all' && entry.batch !== batch) return;
          const sub = resolveSubjectByCourseId(baseSubjects, entry.courseId);
          if (!sub) return;
          const target = subMap.get(sub.id);
          if (!target) return;

          const count = slotCounters.get(sub.code) ?? 0;
          slotCounters.set(sub.code, count + 1);

          let status: LogEntry['status'] = 'present';
          if (isHolidayDay) {
            status = 'holiday';
          } else if (offset === 6 && entry.courseId === 'ee232') {
            status = 'cancelled';
          } else if (offset === 14 && entry.courseId === 'cs235') {
            status = 'cancelled';
          } else if (offset === 19 && entry.courseId === 'bs231') {
            status = 'cancelled';
          } else {
            const pattern = coursePresentPattern[sub.code.toUpperCase().replace(/\s+/g, '')] ?? [1, 1, 1, 0];
            status = pattern[count % pattern.length] === 1 ? 'present' : 'absent';
          }

          if (status === 'present') {
            target.attended_classes += 1;
            target.total_classes += 1;
          } else if (status === 'absent') {
            target.total_classes += 1;
          } else if (status === 'cancelled') {
            target.cancelled_classes = (target.cancelled_classes ?? 0) + 1;
          } else if (status === 'holiday') {
            target.holiday_classes = (target.holiday_classes ?? 0) + 1;
          }

          demoLogs.push({
            id: `demo_${iso}_${entry.courseId}_${entry.kind}`,
            subjectId: sub.id,
            code: sub.code,
            name: sub.name,
            kind: sub.kind,
            date: iso,
            time: slot.label,
            status,
            slotKey: `${slot.start}-${entry.courseId}-${entry.kind}`,
            note: 'Sample timetable data',
          });
        });
      });
    }

    const demoExams: ExamWeekItem[] = [
      {
        id: 'demo_exam_midsem',
        title: 'Mid-Semester Exams (Sample)',
        start: shiftISODate(today, 5),
        end: shiftISODate(today, 9),
        category: 'Mid-Sem',
      },
    ];

    setSubjects(Array.from(subMap.values()));
    setLogs(demoLogs.reverse());
    setExamWeeks(demoExams);
    setQuickHistory({});
    setDemoMode(true);
    setStatusMsg('');
  }

  const overall = useMemo(() => {
    const countable = subjects.filter((s) => {
      const code = s.code.toUpperCase().trim();
      const name = s.name.toUpperCase();
      return s.id !== 'activity' && code !== 'ACT' && !/\b(NCC|NSS|NSO|SCOUT|YOGA)\b/.test(name);
    });
    const attended = countable.reduce((s, x) => s + x.attended_classes, 0);
    const total = countable.reduce((s, x) => s + x.total_classes, 0);
    const cancelled = countable.reduce((s, x) => s + (x.cancelled_classes ?? 0), 0);
    const holiday = countable.reduce((s, x) => s + (x.holiday_classes ?? 0), 0);
    return { attended, total, cancelled, holiday, percent: pct(attended, total) };
  }, [subjects]);

  const theoryStats = useMemo(() => {
    const list = subjects.filter((s) => s.kind === 'lecture' || s.kind === 'tutorial');
    const attended = list.reduce((s, x) => s + x.attended_classes, 0);
    const total = list.reduce((s, x) => s + x.total_classes, 0);
    return { count: list.length, attended, total, percent: pct(attended, total) };
  }, [subjects]);

  const labStats = useMemo(() => {
    const list = subjects.filter((s) => s.kind === 'lab');
    const attended = list.reduce((s, x) => s + x.attended_classes, 0);
    const total = list.reduce((s, x) => s + x.total_classes, 0);
    return { count: list.length, attended, total, percent: pct(attended, total) };
  }, [subjects]);

  const excludedDayStats = useMemo(() => {
    const holidayDates = new Set(logs.filter((l) => l.status === 'holiday').map((l) => l.date));
    const cancelledDates = new Set(logs.filter((l) => l.status === 'cancelled').map((l) => l.date));
    const examDates = new Set<string>();
    examWeeks.forEach((ew) => {
      if (!ew.start || !ew.end || ew.end < ew.start) return;
      let cur = ew.start;
      let guard = 0;
      while (cur <= ew.end && guard < 120) {
        examDates.add(cur);
        cur = shiftISODate(cur, 1);
        guard += 1;
      }
    });
    const totalDays = new Set([...holidayDates, ...cancelledDates, ...examDates]).size;
    return {
      totalDays,
      holidayDays: holidayDates.size,
      cancelledDays: cancelledDates.size,
      examDays: examDates.size,
    };
  }, [logs, examWeeks]);

  const marginStats = useMemo(() => {
    if (overall.total <= 0) {
      return {
        mode: 'empty' as const,
        label: 'Safe skips',
        value: '—',
        unit: '',
        sub: `Log classes to see margin for ${targetPct}%`,
      };
    }
    const current = (overall.attended / overall.total) * 100;
    if (current >= targetPct) {
      const canSkip = Math.floor((overall.attended * 100 - targetPct * overall.total) / targetPct);
      return {
        mode: 'safe' as const,
        label: 'Safe skips',
        value: String(canSkip),
        unit: `class${canSkip === 1 ? '' : 'es'}`,
        sub:
          canSkip > 0
            ? `Can skip ${canSkip} & stay ≥ ${targetPct}%`
            : current > targetPct + 0.5
              ? `At ${Math.round(current)}% — attend next for buffer`
              : `Right at ${targetPct}% — don't miss next class`,
      };
    }
    const need = Math.ceil((targetPct * overall.total - 100 * overall.attended) / (100 - targetPct));
    return {
      mode: 'need' as const,
      label: 'Classes needed',
      value: String(need),
      unit: `class${need === 1 ? '' : 'es'}`,
      sub: `Attend next ${need} straight for ${targetPct}%`,
    };
  }, [overall.attended, overall.total, targetPct]);

  const chartSubjects = useMemo(() => {
    if (chartFilter === 'lecture') return subjects.filter((s) => s.kind === 'lecture' || s.kind === 'tutorial');
    if (chartFilter === 'lab') return subjects.filter((s) => s.kind === 'lab');
    return subjects;
  }, [subjects, chartFilter]);

  const filteredSubjects = useMemo(() => {
    const base =
      subjectFilter === 'all'
        ? subjects
        : subjectFilter === 'lecture'
          ? subjects.filter((s) => s.kind === 'lecture' || s.kind === 'tutorial')
          : subjects.filter((s) => s.kind === subjectFilter);
    return [...base].sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9));
  }, [subjects, subjectFilter]);

  const modifiedSubjectIds = useMemo(
    () => Object.keys(quickHistory).filter((id) => (quickHistory[id]?.steps.length ?? 0) > 0),
    [quickHistory]
  );

  const selectedDayOfWeek = useMemo(() => {
    const d = new Date(markDate + 'T00:00:00').getDay();
    return d; // 1=Mon .. 6=Sat, 0=Sun
  }, [markDate]);

  const scheduledForDay = useMemo(() => {
    const slots = WEEKLY_TIMETABLE[selectedDayOfWeek] ?? [];
    const list: { key: string; label: string; courseId: string; kind: TimetableEntryKind; batch: string }[] = [];
    slots.forEach((slot) => {
      slot.entries.forEach((entry) => {
        if (entry.batch === 'all' || entry.batch === batch) {
          list.push({
            key: `${slot.start}-${entry.courseId}-${entry.kind}`,
            label: slot.label,
            courseId: entry.courseId,
            kind: entry.kind,
            batch: entry.batch,
          });
        }
      });
    });
    return list;
  }, [selectedDayOfWeek, batch]);

  const todayISO = getLocalISODate();
  const activeExamToday = useMemo(
    () => examWeeks.find((ew) => ew.start && ew.end && todayISO >= ew.start && todayISO <= ew.end) ?? null,
    [examWeeks, todayISO]
  );
  const todaySchedule = useMemo(() => {
    const d = new Date().getDay();
    const slots = WEEKLY_TIMETABLE[d] ?? [];
    const list: { key: string; label: string; courseId: string; kind: TimetableEntryKind; batch: string }[] = [];
    slots.forEach((slot) => {
      slot.entries.forEach((entry) => {
        if (entry.batch === 'all' || entry.batch === batch) {
          list.push({
            key: `${slot.start}-${entry.courseId}-${entry.kind}`,
            label: slot.label,
            courseId: entry.courseId,
            kind: entry.kind,
            batch: entry.batch,
          });
        }
      });
    });
    return list;
  }, [batch]);

  function getSlotLog(date: string, subjectId: string, slotKey: string): LogEntry | undefined {
    return logs.find((l) => l.date === date && l.subjectId === subjectId && l.slotKey === slotKey);
  }

  function normalizeEmail(raw: string): string {
    return raw.replace(/[\s\u200B-\u200D\uFEFF]+/g, '').toLowerCase();
  }

  async function handleGoogleAuth() {
    setAuthMsg(null);
    setAuthLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback?mode=${authMode}` },
      });
      if (error) {
        setAuthMsg({ type: 'error', text: error.message });
      }
    } catch {
      setAuthMsg({
        type: 'error',
        text: 'Configure NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY in environment variables.',
      });
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleEmailAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthMsg(null);
    if (Date.now() < lockUntilMs) {
      const secs = Math.ceil((lockUntilMs - Date.now()) / 1000);
      setAuthMsg({ type: 'error', text: `Too many failed attempts. Please wait ${secs}s before trying again.` });
      return;
    }
    const cleanEmail = normalizeEmail(authEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthMsg({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }

    setAuthLoading(true);
    try {
      const supabase = createClient();
      if (authMode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: authPassword,
        });
        if (error) {
          const nextFails = failedAttempts + 1;
          setFailedAttempts(nextFails);
          if (nextFails >= 5) {
            setLockUntilMs(Date.now() + 30000);
            setFailedAttempts(0);
            setAuthMsg({ type: 'error', text: 'Too many failed attempts. Login locked for 30 seconds.' });
          } else {
            setAuthMsg({ type: 'error', text: error.message });
          }
          return;
        }
        setFailedAttempts(0);
        setLockUntilMs(0);
        setUserEmail(data.user?.email ?? cleanEmail);
        setAuthPassword('');
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: authPassword,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              full_name: authName.trim() || cleanEmail.split('@')[0],
              batch: loginBatch,
            },
          },
        });
        if (error) {
          setAuthMsg({ type: 'error', text: error.message });
          return;
        }
        if (data.session && data.user?.email) {
          setUserEmail(data.user.email);
          setAuthPassword('');
        } else {
          setAuthMsg({
            type: 'info',
            text: 'Account created! Please check your email to confirm, then sign in.',
          });
          setAuthMode('login');
          setAuthPassword('');
        }
      }
    } catch {
      setAuthMsg({
        type: 'error',
        text: 'Supabase auth is unavailable. Check NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY.',
      });
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    if (userEmail) {
      try {
        window.localStorage.removeItem(cacheKeyFor(userEmail));
      } catch {
        // Ignore storage error
      }
    }
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore client error when clearing session
    }
    setUserEmail(null);
    setUserName('');
    setDataHydrated(false);
    setSubjects([]);
    setLogs([]);
    setExamWeeks([]);
    setQuickHistory({});
    setConfirmDeleteId(null);
    setVSlideDir('initial');
    setActiveView('dashboard');
    setAuthMode('login');
    setAuthName('');
    setAuthEmail('');
    setAuthPassword('');
    setAuthMsg(null);
  }

  async function handleDeleteAccount() {
    if (!userEmail) return;
    try {
      const res = await fetch('/api/profile', { method: 'DELETE' });
      if (!res.ok) {
        setStatusMsg('Could not delete account data from server.');
        return;
      }
    } catch {
      setStatusMsg('Network error deleting account.');
      return;
    }
    await handleSignOut();
  }

  function adjustSubjectLocally(
    subjectId: string,
    prevStatus: LogEntry['status'] | null,
    nextStatus: LogEntry['status'] | null
  ) {
    const contrib = (st: LogEntry['status'] | null) => ({
      attended: st === 'present' ? 1 : 0,
      total: st === 'present' || st === 'absent' ? 1 : 0,
      cancelled: st === 'cancelled' ? 1 : 0,
      holiday: st === 'holiday' ? 1 : 0,
    });
    const prev = contrib(prevStatus);
    const next = contrib(nextStatus);
    setSubjects((items) =>
      items.map((s) => {
        if (s.id !== subjectId) return s;
        const attended = Math.max(0, s.attended_classes + next.attended - prev.attended);
        const total = Math.max(attended, s.total_classes + next.total - prev.total);
        const cancelled = Math.max(0, (s.cancelled_classes ?? 0) + next.cancelled - prev.cancelled);
        const holiday = Math.max(0, (s.holiday_classes ?? 0) + next.holiday - prev.holiday);
        return { ...s, attended_classes: attended, total_classes: total, cancelled_classes: cancelled, holiday_classes: holiday };
      })
    );
  }

  async function markAttendance(
    subjectId: string,
    status: 'present' | 'absent' | 'cancelled' | 'holiday',
    slotKey?: string,
    timeLabel = 'Scheduled',
    dateOverride?: string,
    forceSet = false
  ) {
    const targetDate = dateOverride ?? markDate;
    const targetSub = subjects.find((s) => s.id === subjectId);
    if (!targetSub) return;

    const existing = slotKey
      ? logs.find((l) => l.date === targetDate && l.subjectId === subjectId && l.slotKey === slotKey)
      : undefined;

    const willDelete = Boolean(existing && existing.status === status && !forceSet);

    const tempId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (willDelete && existing) {
      adjustSubjectLocally(subjectId, existing.status, null);
      setLogs((prev) => prev.filter((l) => l.id !== existing.id));
    } else if (existing) {
      adjustSubjectLocally(subjectId, existing.status, status);
      setLogs((prev) =>
        prev.map((l) => (l.id === existing.id ? { ...l, status, time: timeLabel } : l))
      );
    } else {
      adjustSubjectLocally(subjectId, null, status);
      setLogs((prev) => [
        {
          id: tempId,
          subjectId: targetSub.id,
          code: targetSub.code,
          name: targetSub.name,
          kind: targetSub.kind,
          date: targetDate,
          time: timeLabel,
          status,
          slotKey,
        },
        ...prev,
      ]);
    }

    if (userEmail && !demoMode) {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectId,
          status,
          date: targetDate,
          slotKey,
          toggleIfSame: !forceSet,
        }),
      });
      if (!res.ok) {
        setStatusMsg('Could not sync attendance to Supabase.');
        await refreshFromServer().catch(() => null);
        return;
      }
      const data = await res.json().catch(() => null);
      if (data?.logId && !existing && !willDelete) {
        setLogs((prev) => prev.map((l) => (l.id === tempId ? { ...l, id: data.logId } : l)));
      }
    }
  }

  async function handleBulkDayAction(action: 'present' | 'absent' | 'cancelled' | 'holiday' | 'clear') {
    if (dayBusy) return;
    if (demoMode) {
      if (action === 'clear') {
        const dayLogs = logs.filter((l) => l.date === markDate);
        dayLogs.forEach((l) => adjustSubjectLocally(l.subjectId, l.status, null));
        setLogs((prev) => prev.filter((l) => l.date !== markDate));
        return;
      }
      for (const slot of scheduledForDay) {
        const sub = resolveSubjectByCourseId(subjects, slot.courseId);
        if (sub) markAttendance(sub.id, action, slot.key, slot.label, markDate, true);
      }
      return;
    }
    setDayBusy(true);
    try {
      if (action === 'clear') {
        const res = await fetch(`/api/attendance?date=${encodeURIComponent(markDate)}`, { method: 'DELETE' });
        if (!res.ok) {
          setStatusMsg('Could not clear day attendance in Supabase.');
          return;
        }
        await refreshFromServer();
        return;
      }

      if (scheduledForDay.length === 0) return;
      const requests: Promise<Response>[] = [];
      for (const slot of scheduledForDay) {
        const sub = resolveSubjectByCourseId(subjects, slot.courseId);
        if (!sub) continue;
        requests.push(
          fetch('/api/attendance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subjectId: sub.id,
              status: action,
              date: markDate,
              slotKey: slot.key,
              toggleIfSame: false,
            }),
          })
        );
      }
      const responses = await Promise.all(requests);
      if (responses.some((r) => !r.ok)) {
        setStatusMsg('Some day attendance slots failed to sync.');
      }
      await refreshFromServer();
    } finally {
      setDayBusy(false);
    }
  }

  async function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    const cleanCode = newCode.trim();
    const cleanName = newName.trim();
    if (!cleanCode || !cleanName) return;

    if (subjects.some((s) => s.code.trim().toLowerCase() === cleanCode.toLowerCase())) {
      setStatusMsg(`Course code "${cleanCode.toUpperCase()}" already exists in your list.`);
      return;
    }

    const res = await fetch('/api/subjects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: cleanCode,
        name: cleanName,
        kind: newKind,
        faculty: newFaculty.trim(),
      }),
    });
    if (!res.ok) {
      setStatusMsg('Could not save subject to Supabase.');
      return;
    }
    const data = await res.json().catch(() => null);
    if (data?.subject) {
      setSubjects((prev) => [...prev, data.subject]);
    }

    setNewCode('');
    setNewName('');
    setNewFaculty('');
    setStatusMsg('');
    setShowAddForm(false);
  }

  async function handleQuickCourseMark(subject: SubjectItem, status: 'present' | 'absent') {
    const tempId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const todayDate = getLocalISODate();

    setQuickHistory((prev) => {
      const existing = prev[subject.id];
      const baseline = existing?.baseline ?? {
        attended: subject.attended_classes,
        total: subject.total_classes,
      };
      return {
        ...prev,
        [subject.id]: {
          baseline,
          steps: [...(existing?.steps ?? []), { tempId, logId: null, status }],
        },
      };
    });

    adjustSubjectLocally(subject.id, null, status);
    setLogs((prev) => [
      {
        id: tempId,
        subjectId: subject.id,
        code: subject.code,
        name: subject.name,
        kind: subject.kind,
        date: todayDate,
        time: 'Quick',
        status,
      },
      ...prev,
    ]);

    if (demoMode) return;

    const res = await fetch('/api/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subjectId: subject.id, status, date: todayDate }),
    });
    if (!res.ok) {
      setStatusMsg('Could not sync quick attendance edit to Supabase.');
      await refreshFromServer().catch(() => null);
      return;
    }
    const data = await res.json().catch(() => null);
    if (data?.logId) {
      setLogs((prev) => prev.map((l) => (l.id === tempId ? { ...l, id: data.logId } : l)));
      setQuickHistory((prev) => {
        const cur = prev[subject.id];
        if (!cur) return prev;
        return {
          ...prev,
          [subject.id]: {
            ...cur,
            steps: cur.steps.map((st) => (st.tempId === tempId ? { ...st, logId: data.logId } : st)),
          },
        };
      });
    }
  }

  async function handleUndoQuickStep(subjectId: string) {
    const entry = quickHistory[subjectId];
    if (!entry || entry.steps.length === 0 || restoreBusy) return;
    const lastStep = entry.steps[entry.steps.length - 1];
    const remaining = entry.steps.slice(0, -1);

    setRestoreBusy(true);
    try {
      if (lastStep.logId) {
        const res = await fetch(`/api/attendance?id=${encodeURIComponent(lastStep.logId)}`, { method: 'DELETE' });
        if (!res.ok) {
          setStatusMsg('Could not undo quick mark in Supabase.');
          return;
        }
        await refreshFromServer();
      } else {
        adjustSubjectLocally(subjectId, lastStep.status, null);
        setLogs((prev) => prev.filter((l) => l.id !== lastStep.tempId));
      }
      setQuickHistory((prev) => {
        if (remaining.length === 0) {
          const copy = { ...prev };
          delete copy[subjectId];
          return copy;
        }
        return { ...prev, [subjectId]: { ...entry, steps: remaining } };
      });
    } finally {
      setRestoreBusy(false);
    }
  }

  async function handleRevertToDate() {
    if (!revertDate || restoreBusy) return;
    const targetSubjectId = revertModal.subjectId;
    const affectedLogs = logs.filter(
      (l) => l.date > revertDate && (!targetSubjectId || l.subjectId === targetSubjectId)
    );
    if (affectedLogs.length === 0) return;

    setRestoreBusy(true);
    try {
      const url = targetSubjectId
        ? `/api/attendance?afterDate=${encodeURIComponent(revertDate)}&subjectId=${encodeURIComponent(targetSubjectId)}`
        : `/api/attendance?afterDate=${encodeURIComponent(revertDate)}`;
      const res = await fetch(url, { method: 'DELETE' });
      if (!res.ok) {
        setStatusMsg('Failed to revert attendance in Supabase.');
        return;
      }
      await refreshFromServer();

      if (targetSubjectId) {
        setQuickHistory((prev) => {
          const copy = { ...prev };
          delete copy[targetSubjectId];
          return copy;
        });
      } else {
        setQuickHistory({});
      }
      setRevertModal({ open: false, subjectId: null });
    } finally {
      setRestoreBusy(false);
    }
  }

  async function handleDeleteSubject(id: string) {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    const res = await fetch(`/api/subjects?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) {
      setStatusMsg('Could not delete subject from Supabase.');
      return;
    }
    setSubjects((prev) => prev.filter((s) => s.id !== id));
    setLogs((prev) => prev.filter((l) => l.subjectId !== id));
    setQuickHistory((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }

  async function handleBatchChange(nextBatch: 'A' | 'B') {
    setBatch(nextBatch);
    await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch: nextBatch }),
    }).catch(() => null);
  }

  async function handleTargetChange(nextTarget: number) {
    setTargetPct(nextTarget);
    await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_percentage: nextTarget }),
    }).catch(() => null);
  }

  async function handleAddExamWeek(e: React.FormEvent) {
    e.preventDefault();
    if (!examTitle.trim() || !examStart || !examEnd) return;
    if (examEnd < examStart) {
      setStatusMsg('End Date cannot be earlier than Start Date for an exam week.');
      return;
    }
    const res = await fetch('/api/exams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: examTitle.trim(),
        start: examStart,
        end: examEnd,
        category: examCategory,
      }),
    });
    if (!res.ok) {
      setStatusMsg('Failed to save exam week to Supabase.');
      return;
    }
    const data = await res.json().catch(() => null);
    if (data?.exam) {
      setExamWeeks((prev) => [data.exam, ...prev]);
    }
    setExamTitle('');
    setExamStart('');
    setExamEnd('');
    setStatusMsg('');
  }

  async function handleDeleteExamWeek(id: string) {
    const res = await fetch(`/api/exams?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) {
      setStatusMsg('Failed to delete exam week from Supabase.');
      return;
    }
    setExamWeeks((prev) => prev.filter((ex) => ex.id !== id));
  }

  const pageMeta: Record<ViewTab, { title: string; sub: string }> = {
    dashboard: { title: 'Dashboard', sub: "Here's what's happening with your classes & labs today." },
    mark: { title: 'Mark Attendance', sub: 'Log daily lectures, labs, cancellations, and holidays.' },
    timetable: { title: 'Weekly Timetable', sub: 'Weekly lecture, tutorial & practical lab schedule' },
    subjects: { title: 'Subjects & Labs', sub: 'Manage all theory courses and practical labs.' },
    exams: { title: 'Exam Week', sub: 'Track mid-sem and end-sem schedules excluded from regular classes.' },
  };

  const totalSessionCount = overall.attended + Math.max(0, overall.total - overall.attended) + overall.cancelled + overall.holiday;
  const absentCount = Math.max(0, overall.total - overall.attended);
  const overallInsight = calcInsight(overall.attended, overall.total, targetPct);

  const notifications = useMemo(() => {
    const items: {
      id: string;
      severity: 'danger' | 'warning' | 'exam' | 'info';
      title: string;
      sub: string;
      action: () => void;
    }[] = [];

    // 1. Low & at-risk attendance alerts
    subjects.forEach((sub) => {
      if (sub.total_classes <= 0) return;
      const p = pct(sub.attended_classes, sub.total_classes);
      if (p < targetPct) {
        const insight = calcInsight(sub.attended_classes, sub.total_classes, targetPct);
        const isDanger = p < targetPct - 5;
        items.push({
          id: `att_${sub.id}`,
          severity: isDanger ? 'danger' : 'warning',
          title: `${getChartShortLabel(sub)} (${sub.code}) is at ${p}%`,
          sub: insight.headline,
          action: () => {
            navigateToView('subjects');
            setNotifOpen(false);
          },
        });
      }
    });

    // 2. Active & upcoming exam weeks (within 14 days)
    const todayStart = new Date(todayISO + 'T00:00:00').getTime();
    examWeeks.forEach((ew) => {
      const startMs = new Date(ew.start + 'T00:00:00').getTime();
      const endMs = new Date(ew.end + 'T00:00:00').getTime();
      if (todayStart >= startMs && todayStart <= endMs) {
        items.push({
          id: `exam_${ew.id}`,
          severity: 'exam',
          title: `${ew.title} — Active Now`,
          sub: `${ew.category} • ${ew.start} → ${ew.end}`,
          action: () => {
            navigateToView('exams');
            setNotifOpen(false);
          },
        });
      } else {
        const diffDays = Math.round((startMs - todayStart) / 86400000);
        if (diffDays > 0 && diffDays <= 14) {
          items.push({
            id: `exam_${ew.id}`,
            severity: 'exam',
            title: `${ew.title} in ${diffDays} day${diffDays === 1 ? '' : 's'}`,
            sub: `${ew.category} • Starts ${ew.start}`,
            action: () => {
              navigateToView('exams');
              setNotifOpen(false);
            },
          });
        }
      }
    });

    // 3. Today's unmarked classes reminder (suppressed during exam week)
    const markedTodayCount = logs.filter((l) => l.date === todayISO).length;
    if (!activeExamToday && todaySchedule.length > 0 && markedTodayCount === 0) {
      items.push({
        id: 'today_unmarked',
        severity: 'info',
        title: "Today's attendance pending",
        sub: `${todaySchedule.length} scheduled ${todaySchedule.length === 1 ? 'class' : 'classes'} not marked yet for Batch ${batch}.`,
        action: () => {
          selectMarkDate(todayISO, true);
          navigateToView('mark');
          setNotifOpen(false);
        },
      });
    }

    return items;
  }, [subjects, examWeeks, logs, todaySchedule, todayISO, targetPct, batch]);

  if (!userEmail) {
    const handleAuthPointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const x = (px / rect.width) * 100;
      const y = (py / rect.height) * 100;
      const ry = ((x - 50) / 50) * 5;
      const rx = -((y - 50) / 50) * 5;
      setAuthSpot({ x, y, rx, ry, active: true });
    };

    const handleAuthPointerLeave = () => {
      setAuthSpot((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
    };

    return (
      <div
        className={`auth-shell ${authSpot.active ? 'is-active' : ''}`}
        style={
          {
            minHeight: '100dvh',
            display: 'grid',
            placeItems: 'center',
            padding: '16px',
            '--mx': `${authSpot.x}%`,
            '--my': `${authSpot.y}%`,
            '--rx': `${authSpot.rx}deg`,
            '--ry': `${authSpot.ry}deg`,
          } as React.CSSProperties
        }
        onMouseMove={handleAuthPointerMove}
        onMouseLeave={handleAuthPointerLeave}
      >
        {/* Full-screen ambient animated scene behind login card */}
        <div className="auth-bg-fx" aria-hidden="true">
          <div className="auth-grid-plane" />
          <span className="auth-orb auth-orb-1" />
          <span className="auth-orb auth-orb-2" />
          <span className="auth-orb auth-orb-3" />
        </div>

        <div className="auth-card-stage">
          <div className="auth-card-beam" aria-hidden="true" />
          <div className="card auth-card" style={{ width: '100%', maxWidth: '430px' }}>
            <div className="auth-card-spot" aria-hidden="true" />
          <div className="auth-header-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '20px' }}>
            <div className="brand" style={{ padding: 0 }}>
              <MotivationLogo size="lg" />
            </div>
            <button
              className="chip"
              type="button"
              aria-label="Toggle theme"
              title="Switch theme (Dark / Light)"
              onClick={cycleThemeMode}
              style={{ whiteSpace: 'nowrap' }}
            >
              Theme: <strong>{themeMode === 'dark' ? 'Dark' : 'Light'}</strong>
            </button>
          </div>

          <h1 className="page-title" style={{ fontSize: '21px', marginBottom: '4px' }}>
            {authMode === 'login' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="page-subtitle" style={{ marginBottom: '18px' }}>
            {authMode === 'login'
              ? 'Sign in with your email and password to open your attendance dashboard.'
              : 'Register with your email and password to start tracking attendance.'}
          </p>

          <div className="segmented" style={{ width: '100%', marginBottom: '18px' }}>
            <button
              type="button"
              className={`seg-btn ${authMode === 'login' ? 'active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => { setAuthMode('login'); setAuthMsg(null); }}
            >
              Login
            </button>
            <button
              type="button"
              className={`seg-btn ${authMode === 'register' ? 'active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => { setAuthMode('register'); setAuthMsg(null); }}
            >
              Register
            </button>
          </div>

          {authMsg && (
            <div
              className="banner banner-exam"
              style={{
                marginBottom: '14px',
                padding: '10px 12px',
                fontSize: '12.5px',
                borderColor: authMsg.type === 'error' ? 'var(--absent)' : 'var(--primary)',
              }}
            >
              {authMsg.text}
            </div>
          )}

          <form key={authMode} className="auth-form-fade" onSubmit={handleEmailAuth} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {authMode === 'register' && (
              <div className="form-field">
                <label htmlFor="authName">Full Name</label>
                <input
                  id="authName"
                  name="name"
                  autoComplete="name"
                  className="input"
                  type="text"
                  placeholder="Your Name"
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  required
                />
              </div>
            )}
            <div className="form-field">
              <label htmlFor="authEmail">Email</label>
              <input
                id="authEmail"
                name="email"
                autoComplete="email"
                className="input"
                type="email"
                placeholder="you@example.com"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="authPassword">Password</label>
              <input
                id="authPassword"
                name="password"
                autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                className="input"
                type="password"
                placeholder="Minimum 6 characters"
                minLength={6}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                required
              />
            </div>
            {authMode === 'register' && (
              <div className="form-field">
                <label>Select your lab batch</label>
                <div className="segmented" style={{ width: '100%' }}>
                  <button
                    type="button"
                    className={`seg-btn ${loginBatch === 'A' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setLoginBatch('A')}
                  >
                    Batch A
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${loginBatch === 'B' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setLoginBatch('B')}
                  >
                    Batch B
                  </button>
                </div>
                <span className="muted" style={{ fontSize: '11px', marginTop: '4px', display: 'block' }}>
                  Used to load your lab timetable automatically.
                </span>
              </div>
            )}
            <button type="submit" className="btn btn-primary btn-block" disabled={authLoading}>
              {authLoading ? 'Please wait...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '14px 0' }}>
            <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
            <span className="muted" style={{ fontSize: '11.5px' }}>or</span>
            <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
          </div>

          <button
            type="button"
            className="btn btn-outline btn-block"
            disabled={authLoading}
            onClick={handleGoogleAuth}
          >
            Continue with Google
          </button>

          <p className="muted" style={{ textAlign: 'center', marginTop: '14px', fontSize: '12px' }}>
            {authMode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              className="btn-link"
              onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthMsg(null); }}
            >
              {authMode === 'login' ? 'Register here' : 'Login instead'}
            </button>
          </p>
          <p className="muted" style={{ textAlign: 'center', marginTop: '10px', fontSize: '11px' }}>
            By continuing, you agree to our{' '}
            <button type="button" className="btn-link" style={{ fontSize: '11px' }} onClick={() => setLegalModal('terms')}>
              Terms
            </button>
            {' & '}
            <button type="button" className="btn-link" style={{ fontSize: '11px' }} onClick={() => setLegalModal('privacy')}>
              Privacy Policy
            </button>.
          </p>
        </div>
        </div>
        {legalModal && (
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="legalModalTitle">
            <div className="modal-backdrop" onClick={() => setLegalModal(null)} />
            <div className="modal-box">
              <div className="modal-header">
                <h3 id="legalModalTitle">{legalModal === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}</h3>
                <button className="icon-btn" type="button" onClick={() => setLegalModal(null)} aria-label="Close">✕</button>
              </div>
              <p className="muted" style={{ fontSize: '13px', lineHeight: 1.6 }}>
                {legalModal === 'privacy'
                  ? 'Motivation stores your name, email, batch, and attendance records solely to provide your attendance dashboard. You can delete your account and all associated data at any time from the sidebar.'
                  : 'Motivation is provided as an attendance tracking utility. You are responsible for verifying official college attendance records.'}
              </p>
              <div className="form-actions" style={{ marginTop: '16px' }}>
                <button type="button" className="btn btn-primary" onClick={() => setLegalModal(null)}>Close</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app-shell app-shell-topnav" id="appShell">
      {/* Sticky Top Bar: Motivation logo, Sample Data, Target, Bell, Account & 3-dots menu */}
      <header className="top-main-bar">
        <div className="top-main-inner">
          <div className="top-main-left">
            <MotivationLogo />
          </div>

          <div className="topbar-right">
            <button
              className={`chip chip-sample ${demoMode ? 'is-active' : ''}`}
              type="button"
              onClick={() => toggleDemoData()}
              title={demoMode ? 'Exit sample data preview and restore your real data' : 'Preview dashboard with 4 weeks of sample timetable data'}
            >
              {demoMode ? 'Exit Sample Data' : 'Load Sample Data'}
            </button>

            <button
              className="chip"
              title="Cycle minimum target percentage"
              onClick={() => handleTargetChange(targetPct >= 85 ? 65 : targetPct + 5)}
            >
              Target: <strong>{targetPct}%</strong>
            </button>

            <button
              className="icon-btn icon-btn-round"
              type="button"
              title={`Switch to ${themeMode === 'dark' ? 'Light' : 'Dark'} theme`}
              aria-label={`Switch to ${themeMode === 'dark' ? 'Light' : 'Dark'} theme`}
              onClick={(e) => {
                e.currentTarget.blur();
                cycleThemeMode(e);
              }}
            >
              {themeMode === 'dark' ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>

            <div className="notif-wrap">
              <button
                className="icon-btn icon-btn-round"
                type="button"
                title="Notifications"
                aria-label="Notifications"
                aria-haspopup="menu"
                aria-expanded={notifOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  setMoreMenuOpen(false);
                  setNotifOpen((v) => !v);
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {notifications.length > 0 && (
                  <span className="notif-count-badge">
                    {notifications.length > 9 ? '9+' : notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="notif-dropdown" role="menu" aria-label="Notifications">
                  <div className="notif-head">
                    <strong>Notifications</strong>
                    <span className="badge badge-neutral">
                      {notifications.length} {notifications.length === 1 ? 'alert' : 'alerts'}
                    </span>
                  </div>
                  <div className="notif-list">
                    {notifications.length === 0 ? (
                      <div className="notif-empty">
                        <strong>All caught up!</strong>
                        <span>No low-attendance alerts or upcoming exams right now.</span>
                      </div>
                    ) : (
                      notifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="notif-item"
                          onClick={item.action}
                        >
                          <span className={`notif-item-dot is-${item.severity}`} aria-hidden="true" />
                          <div className="notif-item-body">
                            <div className="notif-item-title">{item.title}</div>
                            <div className="notif-item-sub">{item.sub}</div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="topbar-profile" title={`Signed in as ${userName ? `${userName} (${userEmail})` : userEmail}`}>
              <div className="avatar avatar-topbar">{getInitials(userName || userEmail.split('@')[0])}</div>
              <div className="profile-meta">
                <div className="profile-name">{userName || userEmail.split('@')[0]}</div>
                <div className="profile-sub">{loading ? 'Syncing...' : `Batch ${batch} • Supabase`}</div>
              </div>
            </div>

            {/* Three-dots menu: Theme, Delete Account, Logout */}
            <div className="more-menu-wrap">
              <button
                className="icon-btn icon-btn-round"
                type="button"
                title="More options"
                aria-label="More options"
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  setNotifOpen(false);
                  setMoreMenuOpen((v) => !v);
                }}
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="5" r="1.9" />
                  <circle cx="12" cy="12" r="1.9" />
                  <circle cx="12" cy="19" r="1.9" />
                </svg>
              </button>

              {moreMenuOpen && (
                <div className="more-menu-dropdown" role="menu" aria-label="More options">
                  <button
                    type="button"
                    role="menuitem"
                    className="more-menu-item is-danger"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleDeleteAccount();
                    }}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                      <path d="M10 11v6M14 11v6" />
                    </svg>
                    <span>Delete Account</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="more-menu-item is-danger"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleSignOut();
                    }}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Secondary Horizontal Navigation Pills */}
      <nav className="sub-nav-bar" aria-label="Primary Navigation">
        <div className="sub-nav-inner">
          <button
            type="button"
            className={`sub-nav-btn ${activeView === 'dashboard' ? 'active' : ''}`}
            onClick={() => navigateToView('dashboard')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span>Dashboard</span>
          </button>

          <button
            type="button"
            className={`sub-nav-btn ${activeView === 'mark' ? 'active' : ''}`}
            onClick={() => navigateToView('mark')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <path d="m9 16 2 2 4-4" />
            </svg>
            <span>Mark Attendance</span>
          </button>

          <button
            type="button"
            className={`sub-nav-btn ${activeView === 'subjects' ? 'active' : ''}`}
            onClick={() => navigateToView('subjects')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            <span>Subjects &amp; Labs</span>
            <span className="nav-badge">{subjects.length}</span>
          </button>

          <button
            type="button"
            className={`sub-nav-btn ${activeView === 'exams' ? 'active' : ''}`}
            onClick={() => navigateToView('exams')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
            <span>Exam Week</span>
            <span className="nav-badge nav-badge-amber">{examWeeks.length}</span>
          </button>
        </div>
      </nav>

      {/* Main Content Area */}
      <div className="main-wrap main-wrap-topnav">
        <main className="content">
          <div key={activeView} className={`page-sheet vslide-${vSlideDir}`}>
          <div className="page-head-row">
            <div>
              <h1 className="page-title">{pageMeta[activeView].title}</h1>
              <p className="page-subtitle">{pageMeta[activeView].sub}</p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="btn btn-primary"
                onClick={() => {
                  selectMarkDate(getLocalISODate(), true);
                  navigateToView('mark');
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span>Mark Today</span>
              </button>
            </div>
          </div>

          {demoMode && (
            <div className="banner banner-exam" style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Previewing 4 weeks of sample timetable data (Batch {batch}). Your real Supabase data is untouched.</span>
              <button className="btn btn-xs btn-outline" onClick={toggleDemoData}>Exit Sample Data</button>
            </div>
          )}

          {statusMsg && (
            <div className="banner banner-exam" style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{statusMsg}</span>
              <button className="btn btn-xs btn-outline" onClick={() => setStatusMsg('')}>Dismiss</button>
            </div>
          )}

          {/* VIEW 1: DASHBOARD */}
          {activeView === 'dashboard' && (
            <section className="view active">
              {activeExamToday && (
                <div className="banner banner-exam" style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="banner-left">
                    <span className="banner-icon">🟠</span>
                    <div>
                      <div className="banner-title">{activeExamToday.title} — Exam Week Active</div>
                      <div className="banner-sub">{activeExamToday.category} ({activeExamToday.start} → {activeExamToday.end}) • Regular classes are excluded during exam week.</div>
                    </div>
                  </div>
                  <button className="btn btn-sm btn-outline" onClick={() => navigateToView('exams')}>View Exams</button>
                </div>
              )}

              {/* Top 4 KPI Cards Row */}
              <div className="kpi-row-grid">
                <div className="kpi-hero-card">
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">Overall attendance</span>
                    <span className="kpi-hero-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                        <polyline points="22 4 12 14.01 9 11.01" />
                      </svg>
                    </span>
                  </div>
                  <div className="kpi-big-figure">
                    <span className="kpi-big-num">{overall.total > 0 ? overall.percent : '—'}</span>
                    {overall.total > 0 && <span className="kpi-big-unit">%</span>}
                  </div>
                  <div className="kpi-card-foot">
                    <span className={`kpi-trend-pill ${overall.total === 0 ? '' : overall.percent >= targetPct ? '' : 'is-danger'}`}>
                      {overall.total === 0 ? 'No classes yet' : overall.percent >= targetPct ? 'Safe' : 'Below Target'}
                    </span>
                    <span className="kpi-foot-text">{overall.attended} / {overall.total} classes counted</span>
                  </div>
                </div>

                <div className="card kpi-stat-card">
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">Theory subjects</span>
                    <span className="kpi-stat-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                      </svg>
                    </span>
                  </div>
                  <div className="kpi-big-figure">
                    <span className="kpi-big-num">{theoryStats.total > 0 ? `${theoryStats.percent}%` : '—'}</span>
                    <span className="kpi-big-unit">{theoryStats.attended} / {theoryStats.total}</span>
                  </div>
                  <div className="kpi-card-foot">
                    <span className="kpi-trend-up">{theoryStats.count} Courses</span>
                  </div>
                  <div className="progress-bar progress-bar-thin">
                    <div className="progress-fill" style={{ width: `${theoryStats.total > 0 ? Math.min(100, theoryStats.percent) : 0}%` }} />
                  </div>
                </div>

                <div className="card kpi-stat-card">
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">Practical labs</span>
                    <span className="kpi-stat-icon kpi-stat-icon-green" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <path d="m9 12 2 2 4-4" />
                      </svg>
                    </span>
                  </div>
                  <div className="kpi-big-figure">
                    <span className="kpi-big-num">{labStats.total > 0 ? `${labStats.percent}%` : '—'}</span>
                    <span className="kpi-big-unit">{labStats.attended} / {labStats.total}</span>
                  </div>
                  <div className="kpi-card-foot">
                    <span className="dot dot-present" />
                    <span className="kpi-foot-text">{labStats.count} Labs</span>
                  </div>
                  <div className="progress-bar progress-bar-thin">
                    <div className="progress-fill" style={{ width: `${labStats.total > 0 ? Math.min(100, labStats.percent) : 0}%` }} />
                  </div>
                </div>

                <div
                  className="card kpi-stat-card kpi-clickable"
                  role="button"
                  tabIndex={0}
                  title="Open weekly timetable popup"
                  onClick={() => setTtModalOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setTtModalOpen(true);
                    }
                  }}
                >
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">Timetable</span>
                    <span className="kpi-stat-icon kpi-stat-icon-green" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <line x1="3" y1="9" x2="21" y2="9" />
                        <line x1="3" y1="15" x2="21" y2="15" />
                        <line x1="9" y1="3" x2="9" y2="21" />
                        <line x1="15" y1="9" x2="15" y2="21" />
                      </svg>
                    </span>
                  </div>
                  <div className="kpi-big-figure">
                    <span className="kpi-big-num">{todaySchedule.length > 0 ? todaySchedule.length : 'Week'}</span>
                    <span className="kpi-big-unit">{todaySchedule.length > 0 ? `slot${todaySchedule.length === 1 ? '' : 's'} today` : 'schedule'}</span>
                  </div>
                  <div className="kpi-card-foot">
                    <span className="dot dot-present" />
                    <span className="kpi-foot-text">Batch {batch} • Click to view week →</span>
                  </div>
                </div>
              </div>

              {/* Asymmetric 2-Column Workspace */}
              <div className="dash-workspace-grid">
                <div className="dash-col-main">
                  {/* Vertical Bar Chart */}
                  <div className="card">
                    <div className="card-header">
                      <div>
                        <h2 className="card-title">Attendance Overview</h2>
                        <p className="card-desc">Track attendance across your {targetPct}% target threshold</p>
                      </div>
                      <div className="segmented">
                        <button className={`seg-btn ${chartFilter === 'all' ? 'active' : ''}`} onClick={() => setChartFilter('all')}>All ({subjects.length})</button>
                        <button className={`seg-btn ${chartFilter === 'lecture' ? 'active' : ''}`} onClick={() => setChartFilter('lecture')}>Subjects</button>
                        <button className={`seg-btn ${chartFilter === 'lab' ? 'active' : ''}`} onClick={() => setChartFilter('lab')}>Labs</button>
                      </div>
                    </div>

                    <div className="chart-summary-row">
                      <span className="chart-summary-val">{overall.total > 0 ? `${overall.percent}%` : '—'}</span>
                      <span className={`chart-summary-delta ${overall.total === 0 || overall.percent >= targetPct ? '' : 'is-down'}`}>
                        {overall.total === 0
                          ? 'No classes logged yet'
                          : `${overall.percent >= targetPct ? '+' : ''}${(overall.percent - targetPct).toFixed(1)}% vs target`}
                      </span>
                      <span className="chart-target-legend">
                        <span className="chart-target-dash" aria-hidden="true" />
                        Target: {targetPct}%
                      </span>
                    </div>
                    <p className="chart-insight-line">{overallInsight.headline} — {overallInsight.sub}</p>

                    <div className="chart-legend-row">
                      <span className="chart-legend-item">
                        <i className="chart-legend-dot is-safe" />
                        Safe (≥ {targetPct}%)
                      </span>
                      <span className="chart-legend-item">
                        <i className="chart-legend-dot is-warning" />
                        At Risk ({Math.max(0, targetPct - 5)}–{targetPct - 1}%)
                      </span>
                      <span className="chart-legend-item">
                        <i className="chart-legend-dot is-danger" />
                        Below {Math.max(0, targetPct - 5)}%
                      </span>
                    </div>

                    {chartSubjects.length === 0 ? (
                      <div className="empty-state" style={{ padding: '28px 12px' }}>
                        <p className="muted" style={{ marginBottom: '10px' }}>
                          No subjects added yet. Add your courses in Subjects &amp; Labs to view the chart.
                        </p>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => navigateToView('subjects')}>
                          + Add Subject / Lab
                        </button>
                      </div>
                    ) : (
                      <div className="vchart-wrap">
                      <div className="vchart-outer">
                        <div className="vchart-yaxis" aria-hidden="true">
                          <span>100%</span>
                          <span>75%</span>
                          <span>50%</span>
                          <span>25%</span>
                          <span>0%</span>
                        </div>

                        <div className="vchart-main">
                          <div className="vchart-top-vals">
                            {chartSubjects.map((sub) => {
                              const p = pct(sub.attended_classes, sub.total_classes);
                              const chipCls =
                                sub.total_classes === 0
                                  ? ''
                                  : p >= targetPct + 5
                                    ? 'is-peak'
                                    : p >= targetPct
                                      ? ''
                                      : p >= targetPct - 5
                                        ? 'is-warning'
                                        : 'is-danger';
                              return (
                                <span key={sub.id} className={`vchart-val-chip ${chipCls}`}>
                                  {sub.total_classes === 0 ? '—' : `${Math.round(p)}%`}
                                </span>
                              );
                            })}
                          </div>

                          <div className="vchart-plot">
                            <div className="vchart-gridlines" aria-hidden="true">
                              <span />
                              <span />
                              <span />
                              <span />
                              <span />
                            </div>
                            <div className="vchart-target-line" style={{ bottom: `${Math.min(100, Math.max(0, targetPct))}%` }}>
                              <span className="vchart-target-tag">Target {targetPct}%</span>
                            </div>
                            {chartSubjects.map((sub, idx) => {
                              const p = pct(sub.attended_classes, sub.total_classes);
                              const barClass =
                                sub.total_classes === 0
                                  ? 'is-empty'
                                  : p >= targetPct + 5
                                    ? 'is-peak'
                                    : p >= targetPct
                                      ? ''
                                      : p >= targetPct - 5
                                        ? 'is-warning'
                                        : 'is-danger';
                              const tipAlign =
                                idx <= 1 ? 'align-left' : idx >= chartSubjects.length - 2 ? 'align-right' : '';
                                return (
                                <div
                                  key={sub.id}
                                  className="vchart-col"
                                  title={`${sub.code} — ${sub.name}: ${formatPctLabel(sub.attended_classes, sub.total_classes)} (${sub.attended_classes}/${sub.total_classes})`}
                                  onClick={() => navigateToView('subjects')}
                                >
                                  <div className={`vchart-tooltip ${tipAlign}`}>
                                    <strong>{getChartShortLabel(sub)}</strong>
                                    <span className="vchart-tooltip-sep">•</span>
                                    <span>{formatPctLabel(sub.attended_classes, sub.total_classes)}</span>
                                    <span className="vchart-tooltip-sep">•</span>
                                    <span>{sub.attended_classes}/{sub.total_classes}</span>
                                  </div>
                                  <div className="vchart-bar-wrap">
                                    <div
                                      className={`vchart-bar ${barClass}`}
                                      style={{ height: sub.total_classes === 0 ? '4%' : `${Math.max(5, Math.min(100, p))}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="vchart-labels">
                            {chartSubjects.map((sub) => (
                              <div key={sub.id} className="vchart-label" title={`${sub.code} — ${sub.name}`}>
                                {getChartShortLabel(sub)}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                    )}
                  </div>

                  {/* Session Status Overview */}
                  <div className="card">
                    <div className="card-header">
                      <div>
                        <h2 className="card-title">Session Status Overview</h2>
                        <p className="card-desc">Live status across all logged classes &amp; labs</p>
                      </div>
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => {
                          const now = new Date();
                          setExclCalYear(now.getFullYear());
                          setExclCalMonth(now.getMonth());
                          setExclCalOpen(true);
                        }}
                      >
                        Excluded ({excludedDayStats.totalDays}d) →
                      </button>
                    </div>
                    <div className="status-tiles-grid">
                      <div className="status-tile status-tile-present">
                        <span className="status-tile-label"><i className="dot dot-present" />Present</span>
                        <div className="status-tile-val"><strong>{overall.attended}</strong><span>classes</span></div>
                      </div>
                      <div
                        className="status-tile status-tile-cancelled"
                        style={{ cursor: 'pointer' }}
                        title={`${excludedDayStats.cancelledDays} day(s) — click to view calendar`}
                        onClick={() => {
                          const now = new Date();
                          setExclCalYear(now.getFullYear());
                          setExclCalMonth(now.getMonth());
                          setExclCalOpen(true);
                        }}
                      >
                        <span className="status-tile-label"><i className="dot dot-cancelled" />Cancelled</span>
                        <div className="status-tile-val"><strong>{overall.cancelled}</strong><span>classes</span></div>
                      </div>
                      <div
                        className="status-tile status-tile-holiday"
                        style={{ cursor: 'pointer' }}
                        title={`${excludedDayStats.holidayDays} day(s) — click to view calendar`}
                        onClick={() => {
                          const now = new Date();
                          setExclCalYear(now.getFullYear());
                          setExclCalMonth(now.getMonth());
                          setExclCalOpen(true);
                        }}
                      >
                        <span className="status-tile-label"><i className="dot dot-holiday" />Holiday</span>
                        <div className="status-tile-val"><strong>{overall.holiday}</strong><span>classes</span></div>
                      </div>
                      <div className="status-tile status-tile-absent">
                        <span className="status-tile-label"><i className="dot dot-absent" />Absent</span>
                        <div className="status-tile-val"><strong>{absentCount}</strong><span>classes</span></div>
                      </div>
                    </div>
                    <div className="stacked-bar">
                      {totalSessionCount > 0 && (
                        <>
                          <div className="stacked-seg" style={{ width: `${(overall.attended / totalSessionCount) * 100}%`, background: 'var(--present)' }} />
                          <div className="stacked-seg" style={{ width: `${(overall.cancelled / totalSessionCount) * 100}%`, background: 'var(--cancelled)' }} />
                          <div className="stacked-seg" style={{ width: `${(overall.holiday / totalSessionCount) * 100}%`, background: 'var(--holiday)' }} />
                          <div className="stacked-seg" style={{ width: `${(absentCount / totalSessionCount) * 100}%`, background: 'var(--absent)' }} />
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Rail Column */}
                <div className="dash-col-side">
                  <div className="card">
                      <div className="card-header">
                        <div>
                          <h2 className="card-title">Today&apos;s schedule</h2>
                          <p className="card-desc">Batch {batch}{activeExamToday ? ' • Exam Week Active' : ''}</p>
                        </div>
                        <button className="btn-link" onClick={() => navigateToView('mark')}>Full Log →</button>
                      </div>
                    <div className="schedule-feed">
                      {todaySchedule.length === 0 ? (
                        <div className="empty-state" style={{ padding: '20px 8px' }}>
                          <p className="muted">No regular classes scheduled today.</p>
                        </div>
                      ) : (
                        todaySchedule.map((slot, idx) => {
                          const sub = resolveSubjectByCourseId(subjects, slot.courseId);
                          if (!sub) return null;
                          const curLog = getSlotLog(todayISO, sub.id, slot.key);
                          const st = curLog?.status;
                          return (
                            <div key={slot.key} className="schedule-item">
                              <div className="schedule-badge" style={{ background: AVATAR_COLORS[idx % AVATAR_COLORS.length] }}>
                                {sub.code.slice(0, 4)}
                              </div>
                              <div className="schedule-meta">
                                <div className="schedule-name">{sub.name}</div>
                                <div className="schedule-sub">{slot.label} • {slot.kind}</div>
                              </div>
                              <div className="status-btns">
                                <button
                                  className={`st-btn ${st === 'present' ? 'active-present' : ''}`}
                                  title="Present"
                                  onClick={() => markAttendance(sub.id, 'present', slot.key, slot.label, todayISO)}
                                >P</button>
                                <button
                                  className={`st-btn ${st === 'absent' ? 'active-absent' : ''}`}
                                  title="Absent"
                                  onClick={() => markAttendance(sub.id, 'absent', slot.key, slot.label, todayISO)}
                                >A</button>
                                <button
                                  className={`st-btn ${st === 'cancelled' ? 'active-cancelled' : ''}`}
                                  title="Cancelled"
                                  onClick={() => markAttendance(sub.id, 'cancelled', slot.key, slot.label, todayISO)}
                                >T</button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* VIEW 2: MARK ATTENDANCE */}
          {activeView === 'mark' && (() => {
            const firstOfMonth = new Date(calYear, calMonth, 1);
            const startDow = firstOfMonth.getDay();
            const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
            const isExamDate = (iso: string) => examWeeks.some((ew) => iso >= ew.start && iso <= ew.end);
            const dayNameLabel = TIMETABLE_DAYS.find((d) => d.dayIndex === selectedDayOfWeek)?.name ?? 'Sunday';
            const resolvedRows = scheduledForDay
              .map((slot) => ({
                key: slot.key,
                label: slot.label,
                kind: slot.kind,
                batch: slot.batch,
                subject: resolveSubjectByCourseId(subjects, slot.courseId),
              }))
              .filter((r): r is typeof r & { subject: SubjectItem } => Boolean(r.subject));

            return (
              <section className="view active">
                <div className="mark-layout">
                  <div className="card mark-logger-card">
                    <div className="mark-date-bar">
                      <button
                        className="icon-btn"
                        type="button"
                        title="Previous day"
                        aria-label="Previous day"
                        onClick={() => selectMarkDate(shiftISODate(markDate, -1), true)}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="15 18 9 12 15 6" />
                        </svg>
                      </button>
                      <div className="date-input-group">
                        <input
                          id="markDateInput"
                          name="markDate"
                          aria-label="Attendance date"
                          type="date"
                          className="input date-input"
                          value={markDate}
                          onChange={(e) => e.target.value && selectMarkDate(e.target.value, true)}
                        />
                        <span className="date-pretty">
                          {new Date(markDate + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })} • Batch {batch}
                        </span>
                      </div>
                      <button
                        className="icon-btn"
                        type="button"
                        title="Next day"
                        aria-label="Next day"
                        onClick={() => selectMarkDate(shiftISODate(markDate, 1), true)}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>
                      <button className="btn btn-sm btn-outline" onClick={() => selectMarkDate(getLocalISODate(), true)}>Today</button>
                    </div>

                    {isExamDate(markDate) && (
                      <div className="banner banner-exam">
                        <div className="banner-left">
                          <span className="banner-icon">🟠</span>
                          <div>
                            <div className="banner-title">Exam Week Date</div>
                            <div className="banner-sub">This date falls inside your marked exam week schedule.</div>
                          </div>
                        </div>
                        <button className="btn btn-sm btn-outline" onClick={() => navigateToView('exams')}>View Exams</button>
                      </div>
                    )}

                    {resolvedRows.length > 0 && (
                      <div className="bulk-bar">
                        <span className="bulk-label">Mark entire day:</span>
                        <button className="btn btn-xs btn-soft-present" disabled={dayBusy} onClick={() => handleBulkDayAction('present')}>All Present</button>
                        <button className="btn btn-xs btn-soft-absent" disabled={dayBusy} onClick={() => handleBulkDayAction('absent')}>All Absent</button>
                        <button className="btn btn-xs btn-soft-cancelled" disabled={dayBusy} onClick={() => handleBulkDayAction('cancelled')}>All Cancelled</button>
                        <button className="btn btn-xs btn-outline" disabled={dayBusy} onClick={() => handleBulkDayAction('clear')}>Clear Day</button>
                      </div>
                    )}

                    <div className="status-key">
                      <span><strong className="key-pill key-present">P</strong> Present (+1/+1)</span>
                      <span><strong className="key-pill key-absent">A</strong> Absent (0/+1)</span>
                      <span><strong className="key-pill key-cancelled">T</strong> Cancelled (ignored)</span>
                    </div>

                    <div className="mark-group-title">
                      {resolvedRows.length > 0
                        ? `${dayNameLabel} Schedule — Batch ${batch} (${resolvedRows.length} ${resolvedRows.length === 1 ? 'Slot' : 'Slots'})`
                        : `No Regular Classes on ${dayNameLabel}`}
                    </div>

                    <div className="mark-list">
                      {resolvedRows.length === 0 ? (
                        <div className="card" style={{ background: 'var(--surface-2)', textAlign: 'center', padding: '28px' }}>
                          <div style={{ fontSize: '28px', marginBottom: '6px' }}>🎉</div>
                          <strong>No scheduled classes on {dayNameLabel}</strong>
                          <p className="muted" style={{ marginTop: '4px' }}>Pick any weekday (Mon–Fri) on the calendar to mark attendance for that day.</p>
                        </div>
                      ) : (
                        resolvedRows.map((row) => {
                          const sub = row.subject;
                          const existingLog = getSlotLog(markDate, sub.id, row.key);
                          const curStatus = existingLog?.status;
                          const p = pct(sub.attended_classes, sub.total_classes);
                          const tone = sub.total_classes === 0 ? 'neutral' : p >= targetPct ? 'safe' : p >= targetPct - 5 ? 'warning' : 'danger';
                          return (
                            <div key={row.key} className="mark-row">
                              <div className="mark-row-info">
                                <div className="mark-row-title">
                                  <span className="slot-time-pill">{row.label}</span>
                                  <span>{sub.code} — {sub.name}</span>
                                  <span className="badge badge-neutral" style={{ textTransform: 'capitalize' }}>
                                    {row.kind === 'lab' ? `Lab • Batch ${row.batch}` : row.kind}
                                  </span>
                                  <span className={`badge badge-${tone}`}>{formatPctLabel(sub.attended_classes, sub.total_classes)}</span>
                                </div>
                                <div className="mark-row-stats">
                                  {sub.attended_classes} / {sub.total_classes} counted{sub.faculty ? ` • ${sub.faculty}` : ''}
                                  {curStatus ? ` • Marked: ${curStatus.toUpperCase()} (click again to clear)` : ' • Not marked for this day'}
                                </div>
                              </div>
                              <div className="status-btns">
                                <button
                                  className={`st-btn ${curStatus === 'present' ? 'active-present' : ''}`}
                                  title="Present"
                                  onClick={() => markAttendance(sub.id, 'present', row.key, row.label, markDate)}
                                >P</button>
                                <button
                                  className={`st-btn ${curStatus === 'absent' ? 'active-absent' : ''}`}
                                  title="Absent (I skipped)"
                                  onClick={() => markAttendance(sub.id, 'absent', row.key, row.label, markDate)}
                                >A</button>
                                <button
                                  className={`st-btn ${curStatus === 'cancelled' ? 'active-cancelled' : ''}`}
                                  title="Teacher Absent / Cancelled"
                                  onClick={() => markAttendance(sub.id, 'cancelled', row.key, row.label, markDate)}
                                >T</button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Interactive Month Calendar */}
                  <div className="card calendar-card">
                    <div className="cal-header">
                      <button
                        className="icon-btn"
                        type="button"
                        aria-label="Previous month"
                        onClick={() => changeCalendarMonth(-1)}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="15 18 9 12 15 6" />
                        </svg>
                      </button>
                      <h2 className="cal-title">
                        {firstOfMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
                      </h2>
                      <button
                        className="icon-btn"
                        type="button"
                        aria-label="Next month"
                        onClick={() => changeCalendarMonth(1)}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>
                    </div>
                    <div className="cal-weekdays">
                      <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
                    </div>
                    <div className="cal-grid">
                      {Array.from({ length: startDow }).map((_, i) => (
                        <div key={`empty-${i}`} className="cal-day empty" />
                      ))}
                      {Array.from({ length: daysInMonth }).map((_, idx) => {
                        const d = idx + 1;
                        const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                        const dayLogs = logs.filter((l) => l.date === iso);
                        const exam = isExamDate(iso);
                        const hasPresent = dayLogs.some((l) => l.status === 'present');
                        const hasAbsent = dayLogs.some((l) => l.status === 'absent');
                        const hasCancelled = dayLogs.some((l) => l.status === 'cancelled');
                        const hasHoliday = dayLogs.some((l) => l.status === 'holiday');
                        const allHoliday = dayLogs.length > 0 && dayLogs.every((l) => l.status === 'holiday');
                        const allCancelled = dayLogs.length > 0 && dayLogs.every((l) => l.status === 'cancelled');

                        const cls = ['cal-day'];
                        if (iso === todayISO) cls.push('is-today');
                        if (iso === markDate) cls.push('is-selected');
                        if (exam) cls.push('is-exam');
                        else if (allHoliday) cls.push('is-holiday');
                        else if (allCancelled) cls.push('is-cancelled');

                        return (
                          <button
                            key={iso}
                            type="button"
                            className={cls.join(' ')}
                            title={new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                            onClick={() => selectMarkDate(iso, false)}
                          >
                            <span>{d}</span>
                            <span className="cal-dots">
                              {hasPresent && <i style={{ background: 'var(--present)' }} />}
                              {hasAbsent && <i style={{ background: 'var(--absent)' }} />}
                              {hasCancelled && <i style={{ background: 'var(--cancelled)' }} />}
                              {hasHoliday && <i style={{ background: 'var(--holiday)' }} />}
                              {exam && dayLogs.length === 0 && <i style={{ background: 'var(--exam)' }} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {resolvedRows.length > 0 && (() => {
                      const selectedDayLogs = logs.filter((l) => l.date === markDate);
                      const isDayHoliday =
                        selectedDayLogs.length > 0 && selectedDayLogs.every((l) => l.status === 'holiday');
                      const shortSelDate = new Date(markDate + 'T00:00:00').toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      });
                      return (
                        <div style={{ marginTop: '12px' }}>
                          <button
                            type="button"
                            className={`btn btn-sm btn-block ${isDayHoliday ? 'btn-outline' : 'btn-soft-holiday'}`}
                            disabled={dayBusy}
                            onClick={() => handleBulkDayAction(isDayHoliday ? 'clear' : 'holiday')}
                          >
                            {isDayHoliday
                              ? `Remove Holiday (${shortSelDate})`
                              : `Mark ${shortSelDate} as Holiday`}
                          </button>
                        </div>
                      );
                    })()}
                    <div className="cal-legend">
                      <span><i className="dot dot-present" />Present</span>
                      <span><i className="dot dot-absent" />Absent</span>
                      <span><i className="dot dot-cancelled" />Cancelled</span>
                      <span><i className="dot dot-holiday" />Holiday</span>
                      <span><i className="dot dot-exam" />Exam Week</span>
                    </div>
                    <div className="cal-tip">Click any date to view or mark attendance for that specific day.</div>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* VIEW 3: WEEKLY TIMETABLE */}
          {activeView === 'timetable' && (
            <section className="view active">
              <div className="card tt-header-card">
                <div className="tt-meta-row">
                  <div>
                    <h2 className="card-title" style={{ fontSize: '18px' }}>Weekly Class &amp; Lab Schedule</h2>
                    <p className="card-desc">Switch between Batch A, Batch B, or view all slots together</p>
                  </div>
                  <div className="segmented">
                    <button className={`seg-btn ${ttBatchFilter === 'A' ? 'active' : ''}`} onClick={() => setTtBatchFilter('A')}>Batch A</button>
                    <button className={`seg-btn ${ttBatchFilter === 'B' ? 'active' : ''}`} onClick={() => setTtBatchFilter('B')}>Batch B</button>
                    <button className={`seg-btn ${ttBatchFilter === 'both' ? 'active' : ''}`} onClick={() => setTtBatchFilter('both')}>Show Both</button>
                  </div>
                </div>
              </div>

              <div className="card tt-grid-card" style={{ marginTop: '18px' }}>
                <div className="table-wrap">
                  <table className="tt-table">
                    <thead>
                      <tr>
                        <th>Day</th>
                        <th>9–10 AM</th>
                        <th>10–11 AM</th>
                        <th>11–12 PM</th>
                        <th>12–1 PM</th>
                        <th>2–3 PM</th>
                        <th>3–4 PM</th>
                        <th>4–5 PM</th>
                      </tr>
                    </thead>
                    <tbody>
                      {TIMETABLE_DAYS.map((day) => (
                        <tr key={day.dayIndex}>
                          <th>{day.name}</th>
                          {WEEKLY_TIMETABLE[day.dayIndex].map((slot, idx) => {
                            const visibleEntries = slot.entries.filter(
                              (e) => ttBatchFilter === 'both' || e.batch === 'all' || e.batch === ttBatchFilter
                            );
                            return (
                              <td key={idx} colSpan={slot.colSpan}>
                                {visibleEntries.length === 0 ? (
                                  <span className="muted">—</span>
                                ) : (
                                  visibleEntries.map((e, eIdx) => (
                                    <div key={eIdx} style={{ marginBottom: eIdx < visibleEntries.length - 1 ? '4px' : 0 }}>
                                      <strong>{e.courseId.toUpperCase()}</strong>
                                      <div className="muted" style={{ fontSize: '11px' }}>
                                        {e.kind} {e.batch !== 'all' ? `• Batch ${e.batch}` : ''}
                                      </div>
                                    </div>
                                  ))
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card" style={{ marginTop: '18px' }}>
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Subject Codes, L+P+T &amp; Faculty</h2>
                    <p className="card-desc">Live attendance mapped to each course in your timetable</p>
                  </div>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Course Title</th>
                        <th>L + P + T</th>
                        <th>Faculty</th>
                        <th>Your Current %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {OFFICIAL_LEGEND.map((item) => {
                        const found = resolveSubjectByCourseId(subjects, item.courseId);
                        const hasLogs = Boolean(found && found.total_classes > 0);
                        const p = found ? pct(found.attended_classes, found.total_classes) : 0;
                        return (
                          <tr key={item.courseId}>
                            <td><strong>{item.code}</strong></td>
                            <td>{item.title}</td>
                            <td>{item.lpt}</td>
                            <td>{item.faculty}</td>
                            <td>
                              <span className={`badge ${!hasLogs ? 'badge-neutral' : p >= targetPct ? 'badge-safe' : 'badge-danger'}`}>
                                {hasLogs ? `${p}%` : '—'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* VIEW 4: SUBJECTS & LABS */}
          {activeView === 'subjects' && (
            <section className="view active">
              <div className="section-toolbar">
                <div className="segmented">
                  <button className={`seg-btn ${subjectFilter === 'all' ? 'active' : ''}`} onClick={() => setSubjectFilter('all')}>All ({subjects.length})</button>
                  <button className={`seg-btn ${subjectFilter === 'lecture' ? 'active' : ''}`} onClick={() => setSubjectFilter('lecture')}>Subjects ({subjects.filter((s) => s.kind === 'lecture' || s.kind === 'tutorial').length})</button>
                  <button className={`seg-btn ${subjectFilter === 'lab' ? 'active' : ''}`} onClick={() => setSubjectFilter('lab')}>Labs ({subjects.filter((s) => s.kind === 'lab').length})</button>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setRevertDate(shiftISODate(getLocalISODate(), -1));
                      setRevertModal({ open: true, subjectId: null });
                    }}
                  >
                    Revert to Date
                  </button>
                  <button className="btn btn-primary btn-sm" onClick={() => setShowAddForm((v) => !v)}>
                    {showAddForm ? 'Close Form' : '+ Add Subject / Lab'}
                  </button>
                </div>
              </div>

              {showAddForm && (
                <div className="card" style={{ marginBottom: '18px' }}>
                  <form onSubmit={handleAddSubject} className="form-grid">
                    <div className="form-field">
                      <label htmlFor="newSubCode">Course Code</label>
                      <input id="newSubCode" name="courseCode" className="input" placeholder="e.g. CS235" value={newCode} onChange={(e) => setNewCode(e.target.value)} required />
                    </div>
                    <div className="form-field">
                      <label htmlFor="newSubName">Course Name</label>
                      <input id="newSubName" name="courseName" className="input" placeholder="e.g. Object Oriented Programming" value={newName} onChange={(e) => setNewName(e.target.value)} required />
                    </div>
                    <div className="form-field">
                      <label htmlFor="newSubKind">Type</label>
                      <select id="newSubKind" name="courseKind" className="input" value={newKind} onChange={(e) => setNewKind(e.target.value as SubjectItem['kind'])}>
                        <option value="lecture">Lecture</option>
                        <option value="lab">Lab</option>
                        <option value="tutorial">Tutorial</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label htmlFor="newSubFaculty">Faculty</label>
                      <input id="newSubFaculty" name="faculty" className="input" placeholder="Faculty Name" value={newFaculty} onChange={(e) => setNewFaculty(e.target.value)} />
                    </div>
                    <div className="form-actions span-2">
                      <button type="submit" className="btn btn-primary">Save Subject</button>
                    </div>
                  </form>
                </div>
              )}

              {loading && filteredSubjects.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: '28px' }}>
                  <p className="muted">Loading your subjects &amp; labs...</p>
                </div>
              ) : (
              <div className="course-grid">
                {filteredSubjects.map((sub) => {
                  const p = pct(sub.attended_classes, sub.total_classes);
                  const insight = calcInsight(sub.attended_classes, sub.total_classes, targetPct);
                  const missed = Math.max(0, sub.total_classes - sub.attended_classes);
                  const hist = quickHistory[sub.id];
                  const addedP = hist ? hist.steps.filter((st) => st.status === 'present').length : 0;
                  const addedA = hist ? hist.steps.filter((st) => st.status === 'absent').length : 0;

                  return (
                    <div key={sub.id} className="card course-card">
                      <div className="course-top">
                        <div>
                          <div className="course-name">{sub.name}</div>
                          <div className="course-code">{sub.code} • {sub.faculty || sub.kind}</div>
                        </div>
                        <div className="course-pct-big" style={{ color: sub.total_classes === 0 ? 'var(--text-3)' : p >= targetPct ? 'var(--present-text)' : 'var(--absent-text)' }}>
                          {formatPctLabel(sub.attended_classes, sub.total_classes)}
                        </div>
                      </div>

                      <div className="progress-bar">
                        <div className="progress-fill" style={{ width: `${sub.total_classes > 0 ? Math.min(100, p) : 0}%`, background: p >= targetPct ? 'var(--present)' : 'var(--absent)' }} />
                      </div>

                      <div className="course-stats-mini">
                        <div><strong>{sub.attended_classes}</strong><span>Present</span></div>
                        <div><strong>{missed}</strong><span>Absent</span></div>
                        <div><strong>{sub.total_classes}</strong><span>Total</span></div>
                        <div><strong>{sub.cancelled_classes ?? 0}</strong><span>Canc.</span></div>
                      </div>

                      <div className="course-insight">{insight.headline}</div>

                      {hist && hist.steps.length > 0 && (
                        <div className="course-history-bar">
                          <span>
                            Added:{addedP > 0 ? ` +${addedP}P` : ''}{addedA > 0 ? ` +${addedA}A` : ''}
                          </span>
                          <div className="course-history-btns">
                            <button
                              className="btn btn-xs btn-outline"
                              disabled={restoreBusy}
                              onClick={() => handleUndoQuickStep(sub.id)}
                              title="Undo last quick click"
                            >
                              Undo
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="course-actions">
                        <button className="btn btn-xs btn-soft-present" onClick={() => handleQuickCourseMark(sub, 'present')}>+ Present</button>
                        <button className="btn btn-xs btn-soft-absent" onClick={() => handleQuickCourseMark(sub, 'absent')}>+ Absent</button>
                        <button
                          className="btn btn-xs btn-outline"
                          onClick={() => {
                            setRevertDate(shiftISODate(getLocalISODate(), -1));
                            setRevertModal({ open: true, subjectId: sub.id });
                          }}
                          title="Revert this course back to its counts as of a specific date"
                        >
                          Revert to Date
                        </button>
                        <button
                          className={`btn btn-xs ${confirmDeleteId === sub.id ? 'btn-soft-absent' : 'btn-danger-ghost'}`}
                          style={{ marginLeft: 'auto' }}
                          onClick={() => handleDeleteSubject(sub.id)}
                          title={confirmDeleteId === sub.id ? 'Click again to confirm deletion' : 'Delete this subject and its logs'}
                        >
                          {confirmDeleteId === sub.id ? 'Confirm?' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </section>
          )}

          {/* VIEW 5: EXAM WEEK */}
          {activeView === 'exams' && (
            <section className="view active">
              <div className="exam-top-grid">
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Mark Exam Week</h2>
                      <p className="card-desc">Exam week dates are highlighted and excluded from regular attendance %</p>
                    </div>
                  </div>
                  <form onSubmit={handleAddExamWeek} className="form-grid">
                    <div className="form-field span-2">
                      <label htmlFor="examTitleInput">Exam Week Title</label>
                      <input id="examTitleInput" name="examTitle" className="input" placeholder="e.g., Mid-Semester Exams (Odd Sem)" value={examTitle} onChange={(e) => setExamTitle(e.target.value)} required />
                    </div>
                    <div className="form-field">
                      <label htmlFor="examStartInput">Start Date</label>
                      <input id="examStartInput" name="examStart" className="input" type="date" value={examStart} onChange={(e) => setExamStart(e.target.value)} required />
                    </div>
                    <div className="form-field">
                      <label htmlFor="examEndInput">End Date</label>
                      <input id="examEndInput" name="examEnd" className="input" type="date" min={examStart || undefined} value={examEnd} onChange={(e) => setExamEnd(e.target.value)} required />
                    </div>
                    <div className="form-field span-2">
                      <label htmlFor="examCatSelect">Category</label>
                      <select id="examCatSelect" name="examCategory" className="input" value={examCategory} onChange={(e) => setExamCategory(e.target.value)}>
                        <option value="Mid-Sem">Mid-Semester Exam</option>
                        <option value="End-Sem">End-Semester Exam</option>
                        <option value="Practical">Practical / Viva Week</option>
                      </select>
                    </div>
                    <div className="form-actions span-2">
                      <button type="submit" className="btn btn-primary">Save Exam Week</button>
                    </div>
                  </form>
                </div>

                <div className="card">
                  <div className="card-header">
                    <h2 className="card-title">Scheduled Exam Weeks</h2>
                  </div>
                  <div className="exam-weeks-list">
                    {examWeeks.length === 0 ? (
                      <p className="muted" style={{ padding: '12px 0' }}>
                        No exam weeks scheduled yet.
                      </p>
                    ) : (
                      examWeeks.map((ex) => (
                        <div key={ex.id} className="card exam-week-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <strong>{ex.title}</strong>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span className="badge badge-exam">{ex.category}</span>
                              <button className="btn btn-xs btn-danger-ghost" onClick={() => handleDeleteExamWeek(ex.id)}>Delete</button>
                            </div>
                          </div>
                          <div className="exam-week-meta">
                            <span>{ex.start} → {ex.end}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}
          </div>
        </main>
      </div>

      {/* Weekly Timetable Quick-View Popup */}
      {ttModalOpen && (() => {
        const todayDow = new Date().getDay();
        return (
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="ttModalTitle">
            <div className="modal-backdrop" onClick={() => setTtModalOpen(false)} />
            <div className="modal-box modal-tt-popup">
              <div className="modal-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h3 id="ttModalTitle">
                    {ttModalTab === 'faculty' ? 'Subject Codes, L+P+T & Faculty' : 'Weekly Timetable'}
                  </h3>
                  <p className="muted" style={{ fontSize: '12px', marginTop: '2px' }}>
                    {ttModalTab === 'faculty'
                      ? 'Live attendance mapped to each course in your timetable'
                      : 'Mon–Sat class & lab schedule • Today is highlighted'}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginLeft: 'auto', flexWrap: 'wrap' }}>
                  <div className="segmented">
                    <button type="button" className={`seg-btn ${ttModalTab === 'A' ? 'active' : ''}`} onClick={() => setTtModalTab('A')}>Batch A</button>
                    <button type="button" className={`seg-btn ${ttModalTab === 'B' ? 'active' : ''}`} onClick={() => setTtModalTab('B')}>Batch B</button>
                    <button type="button" className={`seg-btn ${ttModalTab === 'both' ? 'active' : ''}`} onClick={() => setTtModalTab('both')}>Both</button>
                    <button type="button" className={`seg-btn ${ttModalTab === 'faculty' ? 'active' : ''}`} onClick={() => setTtModalTab('faculty')}>Faculty</button>
                  </div>
                  <button className="icon-btn" type="button" onClick={() => setTtModalOpen(false)} aria-label="Close timetable">
                    ✕
                  </button>
                </div>
              </div>

              <div key={ttModalTab} className="table-wrap tt-popup-wrap tt-popup-tab-fade">
                {ttModalTab === 'faculty' ? (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Course Title</th>
                        <th>L + P + T</th>
                        <th>Faculty</th>
                        <th>Your Current %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {OFFICIAL_LEGEND.map((item) => {
                        const found = resolveSubjectByCourseId(subjects, item.courseId);
                        const hasLogs = Boolean(found && found.total_classes > 0);
                        const p = found ? pct(found.attended_classes, found.total_classes) : 0;
                        return (
                          <tr key={item.courseId}>
                            <td><strong>{item.code}</strong></td>
                            <td>{item.title}</td>
                            <td>{item.lpt}</td>
                            <td>{item.faculty}</td>
                            <td>
                              <span className={`badge ${!hasLogs ? 'badge-neutral' : p >= targetPct ? 'badge-safe' : 'badge-danger'}`}>
                                {hasLogs ? `${p}%` : '—'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <table className="tt-table">
                    <thead>
                      <tr>
                        <th>Day</th>
                        <th>9–10 AM</th>
                        <th>10–11 AM</th>
                        <th>11–12 PM</th>
                        <th>12–1 PM</th>
                        <th>2–3 PM</th>
                        <th>3–4 PM</th>
                        <th>4–5 PM</th>
                      </tr>
                    </thead>
                    <tbody>
                      {TIMETABLE_DAYS.map((day) => {
                        const isToday = day.dayIndex === todayDow;
                        return (
                          <tr key={day.dayIndex} className={isToday ? 'tt-row-today' : ''}>
                            <th>
                              {day.name}
                              {isToday && <span className="tt-today-pill">Today</span>}
                            </th>
                            {WEEKLY_TIMETABLE[day.dayIndex].map((slot, idx) => {
                              const visibleEntries = slot.entries.filter(
                                (e) => ttModalTab === 'both' || e.batch === 'all' || e.batch === ttModalTab
                              );
                              return (
                                <td key={idx} colSpan={slot.colSpan}>
                                  {visibleEntries.length === 0 ? (
                                    <span className="muted">—</span>
                                  ) : (
                                    visibleEntries.map((e, eIdx) => (
                                      <div key={eIdx} style={{ marginBottom: eIdx < visibleEntries.length - 1 ? '4px' : 0 }}>
                                        <strong>{e.courseId.toUpperCase()}</strong>
                                        <div className="muted" style={{ fontSize: '11px' }}>
                                          {e.kind} {e.batch !== 'all' ? `• Batch ${e.batch}` : ''}
                                        </div>
                                      </div>
                                    ))
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Excluded Days & Holidays Calendar Popup */}
      {exclCalOpen && (() => {
        const first = new Date(exclCalYear, exclCalMonth, 1);
        const startDow = first.getDay();
        const daysInMonth = new Date(exclCalYear, exclCalMonth + 1, 0).getDate();
        const monthPrefix = `${exclCalYear}-${String(exclCalMonth + 1).padStart(2, '0')}-`;
        const monthTitle = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
        const isExamDay = (iso: string) => examWeeks.some((ew) => iso >= ew.start && iso <= ew.end);

        // Build per-date excluded summary for the month list
        const excludedDates: { iso: string; kind: 'holiday' | 'cancelled' | 'exam'; label: string }[] = [];
        for (let d = 1; d <= daysInMonth; d++) {
          const iso = `${monthPrefix}${String(d).padStart(2, '0')}`;
          const dLogs = logs.filter((l) => l.date === iso);
          const hasHol = dLogs.some((l) => l.status === 'holiday');
          const hasCanc = dLogs.some((l) => l.status === 'cancelled');
          const examObj = examWeeks.find((ew) => iso >= ew.start && iso <= ew.end);
          if (hasHol) {
            excludedDates.push({ iso, kind: 'holiday', label: 'Holiday' });
          } else if (examObj) {
            excludedDates.push({ iso, kind: 'exam', label: examObj.title });
          } else if (hasCanc) {
            const count = dLogs.filter((l) => l.status === 'cancelled').length;
            excludedDates.push({ iso, kind: 'cancelled', label: `${count} cancelled ${count === 1 ? 'class' : 'classes'}` });
          }
        }

        return (
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="exclCalModalTitle">
            <div className="modal-backdrop" onClick={() => setExclCalOpen(false)} />
            <div className="modal-box">
              <div className="modal-header">
                <div>
                  <h3 id="exclCalModalTitle">Holidays &amp; Excluded Days</h3>
                  <p className="muted" style={{ fontSize: '12px', marginTop: '2px' }}>
                    {excludedDayStats.totalDays} real day{excludedDayStats.totalDays === 1 ? '' : 's'} total • {excludedDayStats.holidayDays} hol. • {excludedDayStats.cancelledDays} canc. • {excludedDayStats.examDays} exam
                  </p>
                </div>
                <button className="icon-btn" type="button" onClick={() => setExclCalOpen(false)} aria-label="Close calendar">
                  ✕
                </button>
              </div>

              <div className="cal-header" style={{ marginTop: '4px' }}>
                <button className="icon-btn" type="button" aria-label="Previous month" onClick={() => changeExclCalMonth(-1)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
                <h2 className="cal-title">{monthTitle}</h2>
                <button className="icon-btn" type="button" aria-label="Next month" onClick={() => changeExclCalMonth(1)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>

              <div className="cal-weekdays">
                <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
              </div>
              <div className="cal-grid">
                {Array.from({ length: startDow }).map((_, i) => (
                  <div key={`excl-empty-${i}`} className="cal-day empty" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const d = idx + 1;
                  const iso = `${monthPrefix}${String(d).padStart(2, '0')}`;
                  const dayLogs = logs.filter((l) => l.date === iso);
                  const hasHoliday = dayLogs.some((l) => l.status === 'holiday');
                  const hasCancelled = dayLogs.some((l) => l.status === 'cancelled');
                  const exam = isExamDay(iso);

                  const cls = ['cal-day'];
                  if (iso === todayISO) cls.push('is-today');
                  if (hasHoliday) cls.push('is-holiday');
                  else if (exam) cls.push('is-exam');
                  else if (hasCancelled) cls.push('is-cancelled');

                  const titleParts = [
                    new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
                  ];
                  if (hasHoliday) titleParts.push('Holiday');
                  if (exam) titleParts.push('Exam Week');
                  if (hasCancelled) titleParts.push('Cancelled');

                  return (
                    <button
                      key={iso}
                      type="button"
                      className={cls.join(' ')}
                      title={titleParts.join(' • ')}
                      onClick={() => {
                        selectMarkDate(iso, true);
                        setExclCalOpen(false);
                        navigateToView('mark');
                      }}
                    >
                      <span>{d}</span>
                      <span className="cal-dots">
                        {hasHoliday && <i style={{ background: 'var(--holiday)' }} />}
                        {hasCancelled && <i style={{ background: 'var(--cancelled)' }} />}
                        {exam && <i style={{ background: 'var(--exam)' }} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="cal-legend">
                <span><i className="dot dot-holiday" />Holiday</span>
                <span><i className="dot dot-cancelled" />Cancelled</span>
                <span><i className="dot dot-exam" />Exam Week</span>
              </div>

              <div className="excl-cal-list">
                {excludedDates.length === 0 ? (
                  <p className="muted" style={{ textAlign: 'center', fontSize: '12px', padding: '8px 0' }}>
                    No holidays, cancellations, or exam days in {monthTitle}.
                  </p>
                ) : (
                  excludedDates.map((item) => (
                    <button
                      key={item.iso}
                      type="button"
                      className="excl-cal-item"
                      onClick={() => {
                        selectMarkDate(item.iso, true);
                        setExclCalOpen(false);
                        navigateToView('mark');
                      }}
                    >
                      <span>
                        <strong>
                          {new Date(item.iso + 'T00:00:00').toLocaleDateString('en-IN', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                          })}
                        </strong>{' '}
                        — {item.label}
                      </span>
                      <span className={`badge ${item.kind === 'holiday' ? 'badge-holiday' : item.kind === 'exam' ? 'badge-exam' : 'badge-cancelled'}`}>
                        {item.kind === 'holiday' ? 'Holiday' : item.kind === 'exam' ? 'Exam' : 'Cancelled'}
                      </span>
                    </button>
                  ))
                )}
              </div>
              <div className="cal-tip" style={{ marginTop: '10px' }}>
                Click any date to open it in Mark Attendance.
              </div>
            </div>
          </div>
        );
      })()}

      {/* Revert Attendance to Specific Date Modal */}
      {revertModal.open && (() => {
        const targetSub = revertModal.subjectId
          ? subjects.find((s) => s.id === revertModal.subjectId) ?? null
          : null;
        const afterLogs = logs.filter(
          (l) => l.date > revertDate && (!revertModal.subjectId || l.subjectId === revertModal.subjectId)
        );
        const targetList = targetSub ? [targetSub] : subjects;
        const previews = targetList
          .map((sub) => {
            const subAfter = afterLogs.filter((l) => l.subjectId === sub.id);
            if (subAfter.length === 0) return null;
            const remP = subAfter.filter((l) => l.status === 'present').length;
            const remA = subAfter.filter((l) => l.status === 'absent').length;
            const remExcl = subAfter.filter((l) => l.status === 'cancelled' || l.status === 'holiday').length;
            const nextAtt = Math.max(0, sub.attended_classes - remP);
            const nextTot = Math.max(nextAtt, sub.total_classes - (remP + remA));
            return { sub, remP, remA, remExcl, nextAtt, nextTot };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        const prettyDate = revertDate
          ? new Date(revertDate + 'T00:00:00').toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })
          : '';

        return (
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="revertModalTitle">
            <div className="modal-backdrop" onClick={() => !restoreBusy && setRevertModal({ open: false, subjectId: null })} />
            <div className="modal-box">
              <div className="modal-header">
                <h3 id="revertModalTitle">
                  {targetSub ? `Revert ${targetSub.code} to Date` : 'Revert All Courses to Date'}
                </h3>
                <button
                  className="icon-btn"
                  type="button"
                  disabled={restoreBusy}
                  onClick={() => setRevertModal({ open: false, subjectId: null })}
                >
                  ✕
                </button>
              </div>
              <p className="card-desc" style={{ marginBottom: '12px' }}>
                Select a date. All attendance entries logged <strong>after</strong> that date will be removed so your counts match the exact state till <strong>{prettyDate}</strong>.
              </p>
              <div className="form-field">
                <label htmlFor="revertDateInput">Keep attendance till (inclusive)</label>
                <input
                  id="revertDateInput"
                  className="input"
                  type="date"
                  max={getLocalISODate()}
                  value={revertDate}
                  onChange={(e) => e.target.value && setRevertDate(e.target.value)}
                />
              </div>

              <div className="revert-preview-box">
                {previews.length === 0 ? (
                  <div className="muted" style={{ textAlign: 'center', padding: '12px 0' }}>
                    No attendance logs found after {prettyDate}. Nothing to revert.
                  </div>
                ) : (
                  previews.map(({ sub, remP, remA, remExcl, nextAtt, nextTot }) => (
                    <div className="revert-preview-row" key={sub.id}>
                      <div>
                        <div className="revert-preview-name">{sub.code} — {sub.name}</div>
                        <div className="revert-preview-sub">
                          Removing:{remP > 0 ? ` ${remP}P` : ''}{remA > 0 ? ` ${remA}A` : ''}{remExcl > 0 ? ` ${remExcl} excl.` : ''}
                        </div>
                      </div>
                      <div className="revert-preview-counts">
                        {sub.attended_classes}/{sub.total_classes} → <strong>{nextAtt}/{nextTot} ({formatPctLabel(nextAtt, nextTot)})</strong>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="form-actions" style={{ marginTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={restoreBusy}
                  onClick={() => setRevertModal({ open: false, subjectId: null })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={restoreBusy || previews.length === 0}
                  onClick={handleRevertToDate}
                >
                  {restoreBusy ? 'Reverting...' : `Revert to ${prettyDate}`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
