'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  OFFICIAL_LEGEND,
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
  kind: 'lecture' | 'lab' | 'tutorial' | 'activity';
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

type ViewTab = 'dashboard' | 'mark' | 'timetable' | 'subjects' | 'exams' | 'calculator';

const DEFAULT_SUBJECTS: SubjectItem[] = [
  { id: 'bs231', code: 'BS231', name: 'Mathematics III', kind: 'lecture', faculty: 'Basic Science', attended_classes: 18, total_classes: 22, cancelled_classes: 1, holiday_classes: 1 },
  { id: 'bs232', code: 'BS232', name: 'Human Values', kind: 'lecture', faculty: 'Dr. Palak Jain', attended_classes: 16, total_classes: 20, cancelled_classes: 0, holiday_classes: 1 },
  { id: 'ee232', code: 'EE232', name: 'Electrical Measurement & Instruments', kind: 'lecture', faculty: 'Ms. Bhavini Sharma', attended_classes: 19, total_classes: 24, cancelled_classes: 1, holiday_classes: 0 },
  { id: 'ec234', code: 'EC234', name: 'Analog Electronics', kind: 'lecture', faculty: 'Dr. Suriti Gupta', attended_classes: 15, total_classes: 21, cancelled_classes: 2, holiday_classes: 0 },
  { id: 'cs235', code: 'CS235', name: 'Object Oriented Programming', kind: 'lecture', faculty: 'Ms Ruchi Hirat', attended_classes: 22, total_classes: 25, cancelled_classes: 0, holiday_classes: 1 },
  { id: 'cs236', code: 'CS236', name: 'Digital Logic Design', kind: 'lecture', faculty: 'Dr. Swati Jain', attended_classes: 20, total_classes: 24, cancelled_classes: 1, holiday_classes: 0 },
  { id: 'ee232_lab', code: 'EE232(P)', name: 'Electrical Measurement Lab', kind: 'lab', faculty: 'Ms. Bhavini Sharma', attended_classes: 8, total_classes: 9, cancelled_classes: 0, holiday_classes: 0 },
  { id: 'ec234_lab', code: 'EC234(P)', name: 'Analog Electronics Lab', kind: 'lab', faculty: 'Dr. Suriti Gupta', attended_classes: 7, total_classes: 9, cancelled_classes: 1, holiday_classes: 0 },
  { id: 'cs235_lab', code: 'CS235(P)', name: 'OOP Lab (C++/Java)', kind: 'lab', faculty: 'Ms Ruchi Hirat', attended_classes: 9, total_classes: 10, cancelled_classes: 0, holiday_classes: 0 },
  { id: 'cs236_lab', code: 'CS236(P)', name: 'Digital Logic Design Lab', kind: 'lab', faculty: 'Dr. Swati Jain', attended_classes: 8, total_classes: 10, cancelled_classes: 0, holiday_classes: 0 },
  { id: 'activity', code: 'ACT', name: 'NCC / NSS / NSO / YOGA / Scout', kind: 'activity', faculty: 'Sports & Activity', attended_classes: 6, total_classes: 8, cancelled_classes: 0, holiday_classes: 0 },
];

const INITIAL_LOGS: LogEntry[] = [
  { id: 'l1', subjectId: 'cs235', code: 'CS235', name: 'Object Oriented Programming', kind: 'lecture', date: '2026-12-21', time: '10:00 AM', status: 'present' },
  { id: 'l2', subjectId: 'ec234', code: 'EC234', name: 'Analog Electronics', kind: 'lecture', date: '2026-12-21', time: '09:00 AM', status: 'absent' },
  { id: 'l3', subjectId: 'cs236_lab', code: 'CS236(P)', name: 'Digital Logic Design Lab', kind: 'lab', date: '2026-12-21', time: '11:00 AM', status: 'present' },
  { id: 'l4', subjectId: 'bs231', code: 'BS231', name: 'Mathematics III', kind: 'lecture', date: '2026-12-19', time: '02:00 PM', status: 'cancelled' },
];

const INITIAL_EXAMS: ExamWeekItem[] = [
  { id: 'ex1', title: 'Mid-Semester Exams (Odd Sem)', start: '2026-10-12', end: '2026-10-17', category: 'Mid-Sem' },
];

function pct(attended: number, total: number): number {
  if (total <= 0) return 100;
  return Math.round((attended / total) * 1000) / 10;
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
    return {
      headline: `On the edge (${target}% threshold)`,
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
  ACT: 'Activity',
};

function getChartShortLabel(sub: SubjectItem): string {
  const key = sub.code.toUpperCase().replace(/\s+/g, '');
  return SHORT_CHART_LABELS[key] ?? sub.code;
}

const KIND_ORDER: Record<SubjectItem['kind'], number> = {
  lecture: 0,
  tutorial: 1,
  lab: 2,
  activity: 3,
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

const AVATAR_COLORS = ['#166a45', '#2573d8', '#7c3aed', '#d97706', '#0d9488', '#dc2626'];

export default function AttendEaseApp({
  initialUserEmail,
}: {
  initialUserEmail: string | null;
}) {
  const [userEmail, setUserEmail] = useState<string | null>(initialUserEmail);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const [activeView, setActiveView] = useState<ViewTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<'dark' | 'light' | 'system'>('dark');
  const [batch, setBatch] = useState<'A' | 'B'>('A');
  const [ttBatchFilter, setTtBatchFilter] = useState<'A' | 'B' | 'both'>('A');
  const [targetPct, setTargetPct] = useState<number>(75);
  const [subjects, setSubjects] = useState<SubjectItem[]>(DEFAULT_SUBJECTS);
  const [logs, setLogs] = useState<LogEntry[]>(INITIAL_LOGS);
  const [examWeeks, setExamWeeks] = useState<ExamWeekItem[]>(INITIAL_EXAMS);
  const [loading, setLoading] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [chartFilter, setChartFilter] = useState<'all' | 'lecture' | 'lab'>('all');
  const [subjectFilter, setSubjectFilter] = useState<'all' | 'lecture' | 'lab' | 'activity'>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // Quick edit undo history & Revert-to-Date modal for Subjects & Labs
  const [quickHistory, setQuickHistory] = useState<Record<string, QuickEditEntry>>({});
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [revertModal, setRevertModal] = useState<{ open: boolean; subjectId: string | null }>({
    open: false,
    subjectId: null,
  });
  const [revertDate, setRevertDate] = useState(() => shiftISODate(getLocalISODate(), -1));

  // Notifications dropdown state
  const [notifOpen, setNotifOpen] = useState(false);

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

  // Calculator state
  const [calcScope, setCalcScope] = useState<string>('overall');
  const [calcAttended, setCalcAttended] = useState(110);
  const [calcConducted, setCalcConducted] = useState(136);
  const [simAttend, setSimAttend] = useState(2);
  const [simMiss, setSimMiss] = useState(0);

  useEffect(() => {
    const saved = window.localStorage.getItem('attendease_theme');
    if (saved === 'dark' || saved === 'light' || saved === 'system') {
      setThemeMode(saved);
    }
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const resolved = themeMode === 'system' ? (media.matches ? 'dark' : 'light') : themeMode;
      document.documentElement.setAttribute('data-theme', resolved);
    };
    applyTheme();
    window.localStorage.setItem('attendease_theme', themeMode);
    if (themeMode === 'system') {
      media.addEventListener('change', applyTheme);
      return () => media.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [themeMode]);

  function cycleThemeMode() {
    setThemeMode((prev) => (prev === 'dark' ? 'light' : prev === 'light' ? 'system' : 'dark'));
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    if (authErr) {
      setAuthMsg({
        type: 'error',
        text: authErr === '1' ? 'Google sign-in callback failed. Check Supabase Redirect URLs & Vercel env vars.' : authErr,
      });
    }
  }, []);

  useEffect(() => {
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

  useEffect(() => {
    if (!userEmail) return;
    setLoading(true);
    Promise.all([
      fetch('/api/subjects').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/attendance').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/profile').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/exams').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([subData, logData, profData, examData]) => {
        if (subData?.subjects && Array.isArray(subData.subjects)) {
          setSubjects(subData.subjects);
        }
        if (logData?.logs && Array.isArray(logData.logs)) {
          setLogs(logData.logs);
        }
        if (profData?.profile) {
          if (profData.profile.batch === 'A' || profData.profile.batch === 'B') {
            setBatch(profData.profile.batch);
          }
          if (typeof profData.profile.target_percentage === 'number') {
            setTargetPct(profData.profile.target_percentage);
          }
        }
        if (examData?.exams && Array.isArray(examData.exams)) {
          setExamWeeks(examData.exams);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [userEmail]);

  const overall = useMemo(() => {
    const attended = subjects.reduce((s, x) => s + x.attended_classes, 0);
    const total = subjects.reduce((s, x) => s + x.total_classes, 0);
    const cancelled = subjects.reduce((s, x) => s + (x.cancelled_classes ?? 0), 0);
    const holiday = subjects.reduce((s, x) => s + (x.holiday_classes ?? 0), 0);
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

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return subjects.filter(
      (s) =>
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.faculty.toLowerCase().includes(q)
    );
  }, [subjects, searchQuery]);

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

  async function handleGoogleLogin() {
    setAuthMsg(null);
    setAuthLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) {
        setAuthMsg({ type: 'error', text: error.message });
        setStatusMsg(`Auth error: ${error.message}`);
      }
    } catch {
      const msg = 'Configure NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.';
      setAuthMsg({ type: 'error', text: msg });
      setStatusMsg(msg);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore client error when clearing session
    }
    setUserEmail(null);
    setSubjects(DEFAULT_SUBJECTS);
    setActiveView('dashboard');
    setAuthMsg(null);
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

    if (userEmail) {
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
        return;
      }
      const data = await res.json().catch(() => null);
      if (data?.logId && !existing && !willDelete) {
        setLogs((prev) =>
          prev.map((l) => (l.id === tempId ? { ...l, id: data.logId } : l))
        );
      }
    }
  }

  async function handleBulkDayAction(action: 'present' | 'absent' | 'cancelled' | 'holiday' | 'clear') {
    if (dayBusy) return;
    setDayBusy(true);
    try {
      if (action === 'clear') {
        const dayLogs = logs.filter((l) => l.date === markDate);
        if (dayLogs.length === 0) return;

        if (userEmail) {
          const res = await fetch(`/api/attendance?date=${encodeURIComponent(markDate)}`, {
            method: 'DELETE',
          });
          if (!res.ok) {
            setStatusMsg('Could not clear day attendance in Supabase.');
            return;
          }
          const [subData, logData] = await Promise.all([
            fetch('/api/subjects').then((r) => (r.ok ? r.json() : null)),
            fetch('/api/attendance').then((r) => (r.ok ? r.json() : null)),
          ]);
          if (subData?.subjects) setSubjects(subData.subjects);
          if (logData?.logs) setLogs(logData.logs);
        } else {
          dayLogs.forEach((l) => adjustSubjectLocally(l.subjectId, l.status, null));
          setLogs((prev) => prev.filter((l) => l.date !== markDate));
        }
        return;
      }

      if (scheduledForDay.length === 0) return;
      for (const slot of scheduledForDay) {
        const sub = resolveSubjectByCourseId(subjects, slot.courseId);
        if (!sub) continue;
        await markAttendance(sub.id, action, slot.key, slot.label, markDate, true);
      }
      if (userEmail) {
        const [subData, logData] = await Promise.all([
          fetch('/api/subjects').then((r) => (r.ok ? r.json() : null)),
          fetch('/api/attendance').then((r) => (r.ok ? r.json() : null)),
        ]);
        if (subData?.subjects) setSubjects(subData.subjects);
        if (logData?.logs) setLogs(logData.logs);
      }
    } finally {
      setDayBusy(false);
    }
  }

  async function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!newCode.trim() || !newName.trim()) return;

    if (userEmail) {
      const res = await fetch('/api/subjects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: newCode.trim(),
          name: newName.trim(),
          kind: newKind,
          faculty: newFaculty.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setSubjects((prev) => [...prev, data.subject]);
      }
    } else {
      setSubjects((prev) => [
        ...prev,
        {
          id: `local_${Date.now()}`,
          code: newCode.trim(),
          name: newName.trim(),
          kind: newKind,
          faculty: newFaculty.trim(),
          attended_classes: 0,
          total_classes: 0,
        },
      ]);
    }

    setNewCode('');
    setNewName('');
    setNewFaculty('');
    setShowAddForm(false);
  }

  async function handleQuickCourseMark(subject: SubjectItem, status: 'present' | 'absent') {
    const tempId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const todayDate = getLocalISODate();

    // Capture exact baseline before the very first quick edit on this subject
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

    if (userEmail) {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectId: subject.id,
          status,
          date: todayDate,
          note: 'Quick edit',
        }),
      });
      if (!res.ok) {
        setStatusMsg('Could not sync quick attendance edit to Supabase.');
        return;
      }
      const data = await res.json().catch(() => null);
      if (data?.logId) {
        setLogs((prev) => prev.map((l) => (l.id === tempId ? { ...l, id: data.logId } : l)));
        setQuickHistory((prev) => {
          const entry = prev[subject.id];
          if (!entry) return prev;
          return {
            ...prev,
            [subject.id]: {
              ...entry,
              steps: entry.steps.map((st) => (st.tempId === tempId ? { ...st, logId: data.logId } : st)),
            },
          };
        });
      }
    }
  }

  async function handleUndoQuickStep(subjectId: string) {
    const entry = quickHistory[subjectId];
    if (!entry || entry.steps.length === 0 || restoreBusy) return;
    const lastStep = entry.steps[entry.steps.length - 1];
    const remaining = entry.steps.slice(0, -1);

    setRestoreBusy(true);
    try {
      adjustSubjectLocally(subjectId, lastStep.status, null);
      setLogs((prev) => prev.filter((l) => l.id !== lastStep.tempId && l.id !== lastStep.logId));
      setQuickHistory((prev) => {
        if (remaining.length === 0) {
          const copy = { ...prev };
          delete copy[subjectId];
          return copy;
        }
        return { ...prev, [subjectId]: { ...entry, steps: remaining } };
      });

      if (userEmail && lastStep.logId) {
        await fetch(`/api/attendance?id=${encodeURIComponent(lastStep.logId)}`, { method: 'DELETE' });
      }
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
      if (userEmail) {
        const params = new URLSearchParams({ afterDate: revertDate });
        if (targetSubjectId) params.set('subjectId', targetSubjectId);
        const res = await fetch(`/api/attendance?${params.toString()}`, { method: 'DELETE' });
        if (!res.ok) {
          setStatusMsg('Could not revert attendance to selected date.');
          return;
        }
        const [subData, logData] = await Promise.all([
          fetch('/api/subjects').then((r) => (r.ok ? r.json() : null)),
          fetch('/api/attendance').then((r) => (r.ok ? r.json() : null)),
        ]);
        if (subData?.subjects) setSubjects(subData.subjects);
        if (logData?.logs) setLogs(logData.logs);
      } else {
        affectedLogs.forEach((l) => adjustSubjectLocally(l.subjectId, l.status, null));
        const delIds = new Set(affectedLogs.map((l) => l.id));
        setLogs((prev) => prev.filter((l) => !delIds.has(l.id)));
      }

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
    setSubjects((prev) => prev.filter((s) => s.id !== id));
    if (userEmail) {
      await fetch(`/api/subjects?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  }

  async function handleBatchChange(nextBatch: 'A' | 'B') {
    setBatch(nextBatch);
    if (userEmail) {
      await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batch: nextBatch }),
      }).catch(() => {});
    }
  }

  async function handleTargetChange(nextTarget: number) {
    setTargetPct(nextTarget);
    if (userEmail) {
      await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_percentage: nextTarget }),
      }).catch(() => {});
    }
  }

  async function handleAddExamWeek(e: React.FormEvent) {
    e.preventDefault();
    if (!examTitle.trim() || !examStart || !examEnd) return;
    if (userEmail) {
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
      if (res.ok) {
        const data = await res.json();
        setExamWeeks((prev) => [data.exam, ...prev]);
      } else {
        setStatusMsg('Failed to save exam week to Supabase.');
      }
    } else {
      setExamWeeks((prev) => [
        { id: `ex_${Date.now()}`, title: examTitle.trim(), start: examStart, end: examEnd, category: examCategory },
        ...prev,
      ]);
    }
    setExamTitle('');
    setExamStart('');
    setExamEnd('');
  }

  async function handleDeleteExamWeek(id: string) {
    setExamWeeks((prev) => prev.filter((ex) => ex.id !== id));
    if (userEmail) {
      await fetch(`/api/exams?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    }
  }

  function handleCalcScopeChange(val: string) {
    setCalcScope(val);
    if (val === 'overall') {
      setCalcAttended(overall.attended);
      setCalcConducted(overall.total);
    } else {
      const found = subjects.find((s) => s.id === val);
      if (found) {
        setCalcAttended(found.attended_classes);
        setCalcConducted(found.total_classes);
      }
    }
  }

  const calcPct = pct(calcAttended, calcConducted);
  const calcInsightResult = calcInsight(calcAttended, calcConducted, targetPct);
  const simPct = pct(calcAttended + simAttend, calcConducted + simAttend + simMiss);

  const pageMeta: Record<ViewTab, { title: string; sub: string }> = {
    dashboard: { title: 'Dashboard', sub: "Here's what's happening with your classes & labs today." },
    mark: { title: 'Mark Attendance', sub: 'Log daily lectures, labs, cancellations, and holidays.' },
    timetable: { title: 'Weekly Timetable', sub: 'Official IInd Yr. CSE timetable • CTAE' },
    subjects: { title: 'Subjects & Labs', sub: 'Manage all theory courses, practical labs, and activities.' },
    exams: { title: 'Exam Week', sub: 'Track mid-sem and end-sem schedules excluded from regular classes.' },
    calculator: { title: 'Attendance Calculator', sub: 'Plan skips and run What-If scenarios for your target %.' },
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
            setCalcScope(sub.id);
            setCalcAttended(sub.attended_classes);
            setCalcConducted(sub.total_classes);
            setActiveView('calculator');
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
            setActiveView('exams');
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
              setActiveView('exams');
              setNotifOpen(false);
            },
          });
        }
      }
    });

    // 3. Today's unmarked classes reminder
    const markedTodayCount = logs.filter((l) => l.date === todayISO).length;
    if (todaySchedule.length > 0 && markedTodayCount === 0) {
      items.push({
        id: 'today_unmarked',
        severity: 'info',
        title: "Today's attendance pending",
        sub: `${todaySchedule.length} scheduled ${todaySchedule.length === 1 ? 'class' : 'classes'} not marked yet for Batch ${batch}.`,
        action: () => {
          selectMarkDate(todayISO, true);
          setActiveView('mark');
          setNotifOpen(false);
        },
      });
    }

    return items;
  }, [subjects, examWeeks, logs, todaySchedule, todayISO, targetPct, batch]);

  if (!userEmail) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: '24px',
          background: 'var(--bg)',
        }}
      >
        <div className="card" style={{ width: '100%', maxWidth: '430px', padding: '28px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
            <div className="brand" style={{ padding: 0 }}>
              <div className="brand-logo" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
              </div>
              <div className="brand-info">
                <span className="brand-name">attendEase</span>
              </div>
            </div>
            <button
              className="chip"
              type="button"
              aria-label="Toggle theme"
              title="Switch theme (Dark / Light / System)"
              onClick={cycleThemeMode}
            >
              Theme: <strong>{themeMode === 'dark' ? 'Dark' : themeMode === 'light' ? 'Light' : 'System'}</strong>
            </button>
          </div>

          <h1 className="page-title" style={{ fontSize: '21px', marginBottom: '4px' }}>
            {authMode === 'login' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="page-subtitle" style={{ marginBottom: '18px' }}>
            {authMode === 'login'
              ? 'Sign in with your Google account to open your attendance dashboard.'
              : 'New here? Register with Google to create your profile and sync attendance.'}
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

          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={handleGoogleLogin}
            disabled={authLoading}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path fill="#fff" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-2H12z" />
            </svg>
            <span>
              {authLoading
                ? 'Redirecting to Google...'
                : authMode === 'login'
                  ? 'Login with Google'
                  : 'Register with Google'}
            </span>
          </button>

          <p className="muted" style={{ textAlign: 'center', marginTop: '14px', fontSize: '12px' }}>
            {authMode === 'login' ? 'New to attendEase? ' : 'Already have an account? '}
            <button
              type="button"
              className="btn-link"
              onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthMsg(null); }}
            >
              {authMode === 'login' ? 'Register with Google' : 'Login instead'}
            </button>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell" id="appShell">
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar Navigation */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} id="sidebar">
        <div className="brand">
          <div className="brand-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
            </svg>
          </div>
          <div className="brand-info">
            <span className="brand-name">attendEase</span>
          </div>
          <button className="icon-btn mobile-only" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="nav-section-label">Menu</div>
        <nav className="nav" aria-label="Primary Navigation">
          <button className={`nav-item ${activeView === 'dashboard' ? 'active' : ''}`} onClick={() => { setActiveView('dashboard'); setSidebarOpen(false); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span>Dashboard</span>
          </button>

          <button className={`nav-item ${activeView === 'mark' ? 'active' : ''}`} onClick={() => { setActiveView('mark'); setSidebarOpen(false); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <path d="m9 16 2 2 4-4" />
            </svg>
            <span>Mark Attendance</span>
          </button>

          <button className={`nav-item ${activeView === 'timetable' ? 'active' : ''}`} onClick={() => { setActiveView('timetable'); setSidebarOpen(false); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="3" y1="9" x2="21" y2="9" />
              <line x1="3" y1="15" x2="21" y2="15" />
              <line x1="9" y1="3" x2="9" y2="21" />
              <line x1="15" y1="9" x2="15" y2="21" />
            </svg>
            <span>Weekly Timetable</span>
          </button>

          <button className={`nav-item ${activeView === 'subjects' ? 'active' : ''}`} onClick={() => { setActiveView('subjects'); setSidebarOpen(false); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            <span>Subjects &amp; Labs</span>
            <span className="nav-badge">{subjects.length}</span>
          </button>

          <button className={`nav-item ${activeView === 'exams' ? 'active' : ''}`} onClick={() => { setActiveView('exams'); setSidebarOpen(false); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
            <span>Exam Week</span>
            <span className="nav-badge nav-badge-amber">{examWeeks.length}</span>
          </button>

          <button className={`nav-item ${activeView === 'calculator' ? 'active' : ''}`} onClick={() => { setActiveView('calculator'); setSidebarOpen(false); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="2" width="16" height="20" rx="2" />
              <line x1="8" y1="6" x2="16" y2="6" />
              <line x1="16" y1="14" x2="16" y2="18" />
              <path d="M8 14h.01M12 14h.01M8 18h.01M12 18h.01M8 10h.01M12 10h.01M16 10h.01" />
            </svg>
            <span>Calculator</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="nav-section-label nav-section-system">System</div>
          <button
            className="nav-item nav-system-item"
            type="button"
            onClick={cycleThemeMode}
            title="Switch theme (Dark / Light / System)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
            <span>Theme: {themeMode === 'dark' ? 'Dark' : themeMode === 'light' ? 'Light' : 'System'}</span>
          </button>
          <button className="nav-item nav-system-item nav-system-reset" onClick={handleSignOut} title="Logout">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-wrap">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-btn mobile-only" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            <div className="topbar-search">
              <svg className="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="search"
                className="topbar-search-input"
                placeholder="Search subjects, labs, faculty..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search subjects, labs, or faculty"
              />
              {searchResults.length > 0 && (
                <div className="search-dropdown" role="listbox">
                  {searchResults.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="filter-option"
                      onClick={() => {
                        setActiveView('subjects');
                        setSearchQuery('');
                      }}
                    >
                      <span><strong>{s.code}</strong> — {s.name}</span>
                      <span className="badge badge-neutral">{pct(s.attended_classes, s.total_classes)}%</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="topbar-right">
            <div className="segmented batch-toggle" title="Switch lab batch">
              <button className={`seg-btn ${batch === 'A' ? 'active' : ''}`} onClick={() => handleBatchChange('A')}>Batch A</button>
              <button className={`seg-btn ${batch === 'B' ? 'active' : ''}`} onClick={() => handleBatchChange('B')}>Batch B</button>
            </div>

            <button
              className="chip"
              title="Cycle minimum target percentage"
              onClick={() => handleTargetChange(targetPct >= 85 ? 65 : targetPct + 5)}
            >
              Target: <strong>{targetPct}%</strong>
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

            <button
              className="chip"
              aria-label="Toggle theme"
              title="Switch theme (Dark / Light / System)"
              onClick={cycleThemeMode}
            >
              Theme: <strong>{themeMode === 'dark' ? 'Dark' : themeMode === 'light' ? 'Light' : 'System'}</strong>
            </button>

            <div className="topbar-profile" title={`Signed in as ${userEmail}`}>
              <div className="avatar avatar-topbar">{getInitials(userEmail.split('@')[0])}</div>
              <div className="profile-meta">
                <div className="profile-name">{userEmail.split('@')[0]}</div>
                <div className="profile-sub">{loading ? 'Syncing...' : 'Synced • Supabase'}</div>
              </div>
            </div>

            <button
              className="btn btn-sm btn-outline"
              type="button"
              onClick={handleSignOut}
              title="Logout and return to login screen"
            >
              Logout
            </button>
          </div>
        </header>

        <main className="content">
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
                  setActiveView('mark');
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

          {statusMsg && (
            <div className="banner banner-exam" style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{statusMsg}</span>
              <button className="btn btn-xs btn-outline" onClick={() => setStatusMsg('')}>Dismiss</button>
            </div>
          )}

          {/* VIEW 1: DASHBOARD */}
          {activeView === 'dashboard' && (
            <section className="view active">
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
                    <span className="kpi-big-num">{overall.percent}</span>
                    <span className="kpi-big-unit">%</span>
                  </div>
                  <div className="kpi-card-foot">
                    <span className={`kpi-trend-pill ${overall.percent >= targetPct ? '' : 'is-danger'}`}>
                      {overall.percent >= targetPct ? 'Safe' : 'Below Target'}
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
                    <span className="kpi-big-num">{theoryStats.percent}%</span>
                    <span className="kpi-big-unit">{theoryStats.attended} / {theoryStats.total}</span>
                  </div>
                  <div className="kpi-card-foot">
                    <span className="kpi-trend-up">{theoryStats.count} Courses</span>
                  </div>
                  <div className="progress-bar progress-bar-thin">
                    <div className="progress-fill" style={{ width: `${Math.min(100, theoryStats.percent)}%` }} />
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
                    <span className="kpi-big-num">{labStats.percent}%</span>
                    <span className="kpi-big-unit">{labStats.attended} / {labStats.total}</span>
                  </div>
                  <div className="kpi-card-foot">
                    <span className="dot dot-present" />
                    <span className="kpi-foot-text">{labStats.count} Labs</span>
                  </div>
                  <div className="progress-bar progress-bar-thin">
                    <div className="progress-fill" style={{ width: `${Math.min(100, labStats.percent)}%` }} />
                  </div>
                </div>

                <div
                  className="card kpi-stat-card kpi-clickable"
                  role="button"
                  tabIndex={0}
                  title="Click to view holiday & excluded days calendar"
                  onClick={() => {
                    const now = new Date();
                    setExclCalYear(now.getFullYear());
                    setExclCalMonth(now.getMonth());
                    setExclCalOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      const now = new Date();
                      setExclCalYear(now.getFullYear());
                      setExclCalMonth(now.getMonth());
                      setExclCalOpen(true);
                    }
                  }}
                >
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">Excluded days</span>
                    <span className="kpi-stat-icon kpi-stat-icon-green" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="4" width="18" height="18" rx="2" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                    </span>
                  </div>
                  <div className="kpi-big-figure">
                    <span className="kpi-big-num">{overall.cancelled + overall.holiday}</span>
                    <span className="kpi-big-unit">days</span>
                  </div>
                  <div className="kpi-card-foot kpi-excl-mini">
                    <span><strong>{overall.cancelled}</strong> canc.</span>
                    <span><strong>{overall.holiday}</strong> hol.</span>
                    <span><strong>{examWeeks.length}</strong> exam</span>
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
                      <span className="chart-summary-val">{overall.percent}%</span>
                      <span className={`chart-summary-delta ${overall.percent >= targetPct ? '' : 'is-down'}`}>
                        {overall.percent >= targetPct ? `+${(overall.percent - targetPct).toFixed(1)}%` : `${(overall.percent - targetPct).toFixed(1)}%`} vs target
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
                                  title={`${sub.code} — ${sub.name}: ${p}% (${sub.attended_classes}/${sub.total_classes})`}
                                  onClick={() => setActiveView('subjects')}
                                >
                                  <div className={`vchart-tooltip ${tipAlign}`}>
                                    <strong>{getChartShortLabel(sub)}</strong>
                                    <span className="vchart-tooltip-sep">•</span>
                                    <span>{p}%</span>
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
                  </div>

                  {/* Session Status Overview */}
                  <div className="card">
                    <div className="card-header">
                      <div>
                        <h2 className="card-title">Session Status Overview</h2>
                        <p className="card-desc">Live status across all logged classes &amp; labs</p>
                      </div>
                    </div>
                    <div className="status-tiles-grid">
                      <div className="status-tile status-tile-present">
                        <span className="status-tile-label"><i className="dot dot-present" />Present</span>
                        <div className="status-tile-val"><strong>{overall.attended}</strong><span>classes</span></div>
                      </div>
                      <div className="status-tile status-tile-cancelled">
                        <span className="status-tile-label"><i className="dot dot-cancelled" />Cancelled</span>
                        <div className="status-tile-val"><strong>{overall.cancelled}</strong><span>classes</span></div>
                      </div>
                      <div className="status-tile status-tile-holiday">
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
                        <p className="card-desc">Batch {batch}</p>
                      </div>
                      <button className="btn-link" onClick={() => setActiveView('mark')}>Full Log →</button>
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

                  <div className="card">
                    <div className="card-header" style={{ marginBottom: '12px' }}>
                      <h2 className="card-title">Quick actions</h2>
                    </div>
                    <button className="btn btn-primary btn-block" onClick={() => setActiveView('mark')}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                      <span>Mark Attendance</span>
                    </button>
                    <div className="quick-actions-grid">
                      <button className="qa-tile" onClick={() => setActiveView('timetable')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                          <line x1="3" y1="9" x2="21" y2="9" />
                          <line x1="9" y1="3" x2="9" y2="21" />
                        </svg>
                        <span>Timetable</span>
                      </button>
                      <button className="qa-tile" onClick={() => setActiveView('subjects')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                        </svg>
                        <span>Subjects</span>
                      </button>
                      <button className="qa-tile" onClick={() => setActiveView('calculator')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <rect x="4" y="2" width="16" height="20" rx="2" />
                          <line x1="8" y1="6" x2="16" y2="6" />
                        </svg>
                        <span>Calculator</span>
                      </button>
                      <button className="qa-tile" onClick={() => setActiveView('exams')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                        </svg>
                        <span>Exam Week</span>
                      </button>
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
                        <button className="btn btn-sm btn-outline" onClick={() => setActiveView('exams')}>View Exams</button>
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
                          <p className="muted" style={{ marginTop: '4px' }}>Pick any weekday (Mon–Sat) on the calendar to mark attendance for that day.</p>
                        </div>
                      ) : (
                        resolvedRows.map((row) => {
                          const sub = row.subject;
                          const existingLog = getSlotLog(markDate, sub.id, row.key);
                          const curStatus = existingLog?.status;
                          const p = pct(sub.attended_classes, sub.total_classes);
                          const tone = p >= targetPct ? 'safe' : p >= targetPct - 5 ? 'warning' : 'danger';
                          return (
                            <div key={row.key} className="mark-row">
                              <div className="mark-row-info">
                                <div className="mark-row-title">
                                  <span className="slot-time-pill">{row.label}</span>
                                  <span>{sub.code} — {sub.name}</span>
                                  <span className="badge badge-neutral" style={{ textTransform: 'capitalize' }}>
                                    {row.kind === 'lab' ? `Lab • Batch ${row.batch}` : row.kind}
                                  </span>
                                  <span className={`badge badge-${tone}`}>{p}%</span>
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
                    <div className="eyebrow">No. / CTAE / CSE / 2026 / 1548</div>
                    <h2 className="card-title" style={{ fontSize: '18px', marginTop: '2px' }}>Room No. IInd Yr. CS Class Room</h2>
                    <p className="card-desc">Effective from <strong>14/07/2026</strong> • Dept. of Computer Science &amp; Engineering</p>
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
                    <p className="card-desc">Mapped directly from your IInd Yr. CSE timetable</p>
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
                        const p = found ? pct(found.attended_classes, found.total_classes) : 100;
                        return (
                          <tr key={item.courseId}>
                            <td><strong>{item.code}</strong></td>
                            <td>{item.title}</td>
                            <td>{item.lpt}</td>
                            <td>{item.faculty}</td>
                            <td>
                              <span className={`badge ${p >= targetPct ? 'badge-safe' : 'badge-danger'}`}>{p}%</span>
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
                  <button className={`seg-btn ${subjectFilter === 'activity' ? 'active' : ''}`} onClick={() => setSubjectFilter('activity')}>Activity ({subjects.filter((s) => s.kind === 'activity').length})</button>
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
                      <label>Course Code</label>
                      <input className="input" placeholder="e.g. CS235" value={newCode} onChange={(e) => setNewCode(e.target.value)} required />
                    </div>
                    <div className="form-field">
                      <label>Course Name</label>
                      <input className="input" placeholder="e.g. Object Oriented Programming" value={newName} onChange={(e) => setNewName(e.target.value)} required />
                    </div>
                    <div className="form-field">
                      <label>Type</label>
                      <select className="input" value={newKind} onChange={(e) => setNewKind(e.target.value as SubjectItem['kind'])}>
                        <option value="lecture">Lecture</option>
                        <option value="lab">Lab</option>
                        <option value="tutorial">Tutorial</option>
                        <option value="activity">Activity</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label>Faculty</label>
                      <input className="input" placeholder="Faculty Name" value={newFaculty} onChange={(e) => setNewFaculty(e.target.value)} />
                    </div>
                    <div className="form-actions span-2">
                      <button type="submit" className="btn btn-primary">Save Subject</button>
                    </div>
                  </form>
                </div>
              )}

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
                        <div className="course-pct-big" style={{ color: p >= targetPct ? 'var(--present-text)' : 'var(--absent-text)' }}>
                          {p}%
                        </div>
                      </div>

                      <div className="progress-bar">
                        <div className="progress-fill" style={{ width: `${Math.min(100, p)}%`, background: p >= targetPct ? 'var(--present)' : 'var(--absent)' }} />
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
                        <button className="btn btn-xs btn-danger-ghost" style={{ marginLeft: 'auto' }} onClick={() => handleDeleteSubject(sub.id)}>Delete</button>
                      </div>
                    </div>
                  );
                })}
              </div>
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
                      <label>Exam Week Title</label>
                      <input className="input" placeholder="e.g., Mid-Semester Exams (Odd Sem)" value={examTitle} onChange={(e) => setExamTitle(e.target.value)} required />
                    </div>
                    <div className="form-field">
                      <label>Start Date</label>
                      <input className="input" type="date" value={examStart} onChange={(e) => setExamStart(e.target.value)} required />
                    </div>
                    <div className="form-field">
                      <label>End Date</label>
                      <input className="input" type="date" value={examEnd} onChange={(e) => setExamEnd(e.target.value)} required />
                    </div>
                    <div className="form-field span-2">
                      <label>Category</label>
                      <select className="input" value={examCategory} onChange={(e) => setExamCategory(e.target.value)}>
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
                    {examWeeks.map((ex) => (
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
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* VIEW 6: ATTENDANCE CALCULATOR */}
          {activeView === 'calculator' && (
            <section className="view active">
              <div className="calc-grid">
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Attendance Calculator</h2>
                      <p className="card-desc">Find out how many classes you can safely skip or need to attend</p>
                    </div>
                  </div>
                  <div className="form-grid">
                    <div className="form-field span-2">
                      <label>Load Data From</label>
                      <select className="input" value={calcScope} onChange={(e) => handleCalcScopeChange(e.target.value)}>
                        <option value="overall">Overall Attendance ({overall.attended}/{overall.total})</option>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>{s.code} — {s.name} ({s.attended_classes}/{s.total_classes})</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-field">
                      <label>Classes Attended</label>
                      <input className="input" type="number" min={0} value={calcAttended} onChange={(e) => setCalcAttended(Math.max(0, Number(e.target.value)))} />
                    </div>
                    <div className="form-field">
                      <label>Classes Conducted</label>
                      <input className="input" type="number" min={0} value={calcConducted} onChange={(e) => setCalcConducted(Math.max(0, Number(e.target.value)))} />
                    </div>
                    <div className="form-field span-2">
                      <div className="slider-header">
                        <label>Target Attendance %</label>
                        <strong>{targetPct}%</strong>
                      </div>
                      <input className="slider" type="range" min={50} max={95} value={targetPct} onChange={(e) => handleTargetChange(Number(e.target.value))} />
                      <div className="preset-pills">
                        {[65, 70, 75, 80, 85, 90].map((val) => (
                          <button key={val} type="button" className={`pill-btn ${targetPct === val ? 'active' : ''}`} onClick={() => handleTargetChange(val)}>
                            {val}%
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="divider" />
                  <h3 className="sub-heading">What-If Simulator</h3>
                  <div className="sim-controls">
                    <div className="sim-row">
                      <span>If I <strong>attend</strong> next</span>
                      <div className="stepper">
                        <button type="button" onClick={() => setSimAttend((n) => Math.max(0, n - 1))}>-</button>
                        <input type="number" value={simAttend} readOnly />
                        <button type="button" onClick={() => setSimAttend((n) => n + 1)}>+</button>
                      </div>
                      <span>classes</span>
                    </div>
                    <div className="sim-row">
                      <span>and <strong>miss</strong> next</span>
                      <div className="stepper">
                        <button type="button" onClick={() => setSimMiss((n) => Math.max(0, n - 1))}>-</button>
                        <input type="number" value={simMiss} readOnly />
                        <button type="button" onClick={() => setSimMiss((n) => n + 1)}>+</button>
                      </div>
                      <span>classes</span>
                    </div>
                  </div>
                  <div className="sim-result-bar">
                    <span>Projected Attendance:</span>
                    <strong>{simPct}% ({calcAttended + simAttend}/{calcConducted + simAttend + simMiss})</strong>
                  </div>
                </div>

                <div className="card calc-result-card">
                  <div className="calc-hero">
                    <div className="calc-big-num" style={{ color: calcPct >= targetPct ? 'var(--present-text)' : 'var(--absent-text)' }}>
                      {calcPct}%
                    </div>
                    <div className="calc-headline">{calcInsightResult.headline}</div>
                    <p className="calc-sub">{calcInsightResult.sub}</p>
                  </div>
                  <div className="formula-box">
                    <strong>How it works:</strong><br />
                    • <code>Safe Skips = floor((Attended × 100 − Target × Conducted) / Target)</code><br />
                    • <code>Required = ceil((Target × Conducted − 100 × Attended) / (100 − Target))</code>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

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
                <h3 id="exclCalModalTitle">Holidays &amp; Excluded Days</h3>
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
                        setActiveView('mark');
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
                        setActiveView('mark');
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
                        {sub.attended_classes}/{sub.total_classes} → <strong>{nextAtt}/{nextTot} ({pct(nextAtt, nextTot)}%)</strong>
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
