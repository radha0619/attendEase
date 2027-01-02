'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import MotivationLogo from '@/components/MotivationLogo';
import {
  computeShorelinePaths,
  createShorelineSolver,
  type WipeDirection,
} from '@/lib/shorelineReveal';
import {
  OFFICIAL_LEGEND,
  TIMETABLE_DAYS,
  WEEKLY_TIMETABLE,
  type TimetableEntry,
  getLocalISODate,
  resolveSubjectByCourseId,
  shiftISODate,
} from '@/lib/timetable';
import { buildDummyDataset } from '@/lib/dummyData';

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
// Set > 0 to simulate database latency and preview skeleton loaders cleanly before Z-axis entry
const TEST_DB_LOAD_DELAY_MS = 3000;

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

const StaticNumbersContext = React.createContext(false);

function AnimatedNumber({
  value,
  decimals,
  prefix = '',
  suffix = '',
  duration = 900,
  delayMs = 0,
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  delayMs?: number;
}) {
  const isStatic = React.useContext(StaticNumbersContext);
  const safeTarget = Number.isFinite(value) ? value : 0;
  const dec =
    decimals ??
    (Number.isInteger(safeTarget)
      ? 0
      : Math.min(2, (String(safeTarget).split('.')[1] || '').length));
  const [display, setDisplay] = useState(0);
  const currentRef = useRef(0);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    const startVal = hasAnimatedRef.current ? currentRef.current : 0;
    const endVal = safeTarget;

    if (
      isStatic ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    ) {
      currentRef.current = endVal;
      setDisplay(endVal);
      hasAnimatedRef.current = true;
      return;
    }

    if (startVal === endVal && hasAnimatedRef.current) {
      setDisplay(endVal);
      return;
    }

    let rafId = 0;
    let delayTimer = 0;
    const effectiveDelay = hasAnimatedRef.current ? 0 : delayMs;

    const runAnimation = () => {
      hasAnimatedRef.current = true;
      const startTime = performance.now();
      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = duration > 0 ? Math.min(1, elapsed / duration) : 1;
        const eased = 1 - Math.pow(1 - progress, 4);
        const nextVal = startVal + (endVal - startVal) * eased;
        currentRef.current = nextVal;
        setDisplay(nextVal);
        if (progress < 1) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          currentRef.current = endVal;
          setDisplay(endVal);
        }
      };
      rafId = window.requestAnimationFrame(tick);
    };

    if (effectiveDelay > 0) {
      setDisplay(startVal);
      delayTimer = window.setTimeout(runAnimation, effectiveDelay);
    } else {
      runAnimation();
    }

    return () => {
      if (delayTimer) window.clearTimeout(delayTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [safeTarget, duration, delayMs, isStatic]);

  const shownVal = isStatic ? safeTarget : display;
  const formatted =
    dec > 0
      ? Number(shownVal.toFixed(dec)).toFixed(dec).replace(/\.0+$/, '')
      : String(Math.round(shownVal));

  return (
    <>
      {prefix}
      {formatted}
      {suffix}
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-skeleton" aria-busy="true" aria-label="Loading attendance data">
      <div className="kpi-row-grid">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className={`kpi-card ${idx === 0 ? 'kpi-card-hero' : ''} skeleton-card skeleton-kpi`}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="skeleton-box" />
              <div className="skeleton-line skeleton-xs" />
            </div>
            <div className="skeleton-line skeleton-lg" />
            <div className="skeleton-line skeleton-sm" />
          </div>
        ))}
      </div>

      <section className="card skeleton-panel" style={{ marginTop: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div className="skeleton-line skeleton-md" style={{ width: '210px' }} />
          <div className="skeleton-line skeleton-xs" style={{ width: '110px' }} />
        </div>
        <div className="stock-grid">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="skeleton-stock-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="skeleton-box" />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div className="skeleton-line skeleton-md" />
                  <div className="skeleton-line skeleton-xs" />
                </div>
              </div>
              <div className="skeleton-line skeleton-bar" />
              <div className="skeleton-line skeleton-bar" style={{ width: '82%' }} />
            </div>
          ))}
        </div>
      </section>

      <div className="dash-workspace-grid" style={{ marginTop: '14px' }}>
        <div className="dash-col-main">
          <div className="card skeleton-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div className="skeleton-line skeleton-md" style={{ width: '180px' }} />
              <div className="skeleton-line skeleton-sm" style={{ width: '140px' }} />
            </div>
            <div className="skeleton-chart-area" />
          </div>
          <div className="card skeleton-panel" style={{ marginTop: '14px' }}>
            <div className="skeleton-line skeleton-md" style={{ width: '190px' }} />
            <div className="skeleton-row skeleton-line" />
            <div className="skeleton-row skeleton-line" />
          </div>
        </div>
        <div className="dash-col-side">
          <div className="card skeleton-panel">
            <div className="skeleton-line skeleton-md" style={{ width: '150px' }} />
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="skeleton-row skeleton-line" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface QuickEditStep {
  tempId: string;
  logId: string | null;
  status: 'present' | 'absent';
}

interface QuickEditEntry {
  baseline: { attended: number; total: number };
  steps: QuickEditStep[];
}

const AVATAR_COLORS = ['#f58733', '#f79d57', '#27272a', '#d97706', '#52525b', '#e6731e'];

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
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntilMs, setLockUntilMs] = useState(0);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [dataHydrated, setDataHydrated] = useState(false);

  const [activeView, setActiveViewState] = useState<ViewTab>('dashboard');
  const [vSlideDir, setVSlideDir] = useState<'down' | 'up' | 'initial'>('initial');
  const [leavingView, setLeavingView] = useState<ViewTab | null>(null);
  const [wipeTransition, setWipeTransition] = useState<{ id: number; dir: WipeDirection } | null>(null);
  const activeViewRef = useRef<ViewTab>('dashboard');
  activeViewRef.current = activeView;
  const wipeIdRef = useRef(0);
  const clipPathRef = useRef<SVGPathElement | null>(null);
  const crestPathRef = useRef<SVGPathElement | null>(null);
  const [donutSweep, setDonutSweep] = useState(false);
  const [ttModalOpen, setTtModalOpen] = useState(false);
  const [ttModalTab, setTtModalTab] = useState<'A' | 'B' | 'both' | 'faculty'>('A');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [demoMode, setDemoMode] = useState<boolean>(Boolean(initialUserEmail));
  const [authClientChecked, setAuthClientChecked] = useState<boolean>(Boolean(initialUserEmail));
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('dark');
  const [batch, setBatch] = useState<'A' | 'B'>('A');
  const [ttBatchFilter, setTtBatchFilter] = useState<'A' | 'B' | 'both'>('A');
  const [targetPct, setTargetPct] = useState<number>(75);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [examWeeks, setExamWeeks] = useState<ExamWeekItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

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

  const isViewDataLoading = (!dataHydrated || loading) && subjects.length === 0;

  useEffect(() => {
    if (isViewDataLoading) {
      setDonutSweep(false);
      return;
    }
    setDonutSweep(false);
    const timer = window.setTimeout(() => setDonutSweep(true), 340);
    return () => window.clearTimeout(timer);
  }, [activeView, isViewDataLoading]);

  // Excluded days & holidays popup calendar on Dashboard
  const [exclCalOpen, setExclCalOpen] = useState(false);
  const [exclCalYear, setExclCalYear] = useState(() => new Date().getFullYear());
  const [exclCalMonth, setExclCalMonth] = useState(() => new Date().getMonth());
  const [exclCalSlideDir, setExclCalSlideDir] = useState<'next' | 'prev' | null>(null);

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
    setExclCalSlideDir(delta >= 0 ? 'next' : 'prev');
    setExclCalMonth(nextMonth);
    setExclCalYear(nextYear);
  }

  // Mark attendance date & calendar
  const [markDate, setMarkDate] = useState(() => getLocalISODate());
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [calSlideDir, setCalSlideDir] = useState<'next' | 'prev' | null>(null);
  const [dayBusy, setDayBusy] = useState(false);

  function selectMarkDate(nextIso: string, syncCalendar = true) {
    setMarkDate(nextIso);
    if (syncCalendar) {
      const [y, m] = nextIso.split('-').map(Number);
      if (y && m) {
        const nextMonthIdx = m - 1;
        if (y !== calYear || nextMonthIdx !== calMonth) {
          const isForward = y > calYear || (y === calYear && nextMonthIdx > calMonth);
          setCalSlideDir(isForward ? 'next' : 'prev');
        }
        setCalYear(y);
        setCalMonth(nextMonthIdx);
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
    setCalSlideDir(delta >= 0 ? 'next' : 'prev');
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

  function cycleThemeMode() {
    const nextTheme = themeMode === 'dark' ? 'light' : 'dark';
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!doc.startViewTransition || prefersReducedMotion) {
      setThemeMode(nextTheme);
      return;
    }
    doc.startViewTransition(() => {
      document.documentElement.setAttribute('data-theme', nextTheme);
      setThemeMode(nextTheme);
    });
  }

  function startWipe(prevView: ViewTab, nextView: ViewTab, slideDir: 'down' | 'up') {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || prevView === nextView) {
      setLeavingView(null);
      setWipeTransition(null);
      return;
    }
    const wipeDir: WipeDirection = slideDir === 'down' ? 'bottom-to-top' : 'top-to-bottom';
    wipeIdRef.current += 1;
    setLeavingView(prevView);
    setWipeTransition({ id: wipeIdRef.current, dir: wipeDir });
  }

  useLayoutEffect(() => {
    if (!wipeTransition) return;
    const clipEl = clipPathRef.current;
    const crestEl = crestPathRef.current;
    if (!clipEl) return;

    const solver = createShorelineSolver(wipeTransition.id * 1013 + 7);
    const initial = computeShorelinePaths(solver, 0, wipeTransition.dir);
    clipEl.setAttribute('d', initial.clipPath);
    if (crestEl) crestEl.setAttribute('d', initial.crestPath);

    const durationMs = 1350;
    const startTs = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const rawT = Math.min(1, (now - startTs) / durationMs);
      const eased = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
      const { clipPath, crestPath } = computeShorelinePaths(solver, eased, wipeTransition.dir);
      clipEl.setAttribute('d', clipPath);
      if (crestEl) crestEl.setAttribute('d', crestPath);

      if (rawT < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setWipeTransition(null);
        setLeavingView(null);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [wipeTransition]);

  function setActiveView(next: ViewTab) {
    if (next === activeView) return;
    const prevIdx = VIEW_ORDER.indexOf(activeView);
    const nextIdx = VIEW_ORDER.indexOf(next);
    const dir: 'down' | 'up' = nextIdx >= prevIdx ? 'down' : 'up';
    setVSlideDir(dir);
    startWipe(activeView, next, dir);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
      const nextUrl =
        next === 'dashboard'
          ? `${window.location.pathname}${window.location.search}`
          : `${window.location.pathname}${window.location.search}#${next}`;
      window.history.pushState({ view: next }, '', nextUrl);
    }
    setActiveViewState(next);
  }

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

  useEffect(() => {
    const VALID_VIEWS = new Set<ViewTab>(['dashboard', 'mark', 'timetable', 'subjects', 'exams']);
    const viewFromHash = (): ViewTab => {
      const h = window.location.hash.replace(/^#/, '') as ViewTab;
      return VALID_VIEWS.has(h) ? h : 'dashboard';
    };
    const initial = viewFromHash();
    if (initial !== 'dashboard') {
      setActiveViewState(initial);
    }
    window.history.replaceState({ view: initial }, '', window.location.href);

    const onPopState = (ev: PopStateEvent) => {
      const stateView = ev.state?.view as ViewTab | undefined;
      const resolved = stateView && VALID_VIEWS.has(stateView) ? stateView : viewFromHash();
      const prev = activeViewRef.current;
      if (prev !== resolved) {
        const prevIdx = VIEW_ORDER.indexOf(prev);
        const nextIdx = VIEW_ORDER.indexOf(resolved);
        const dir: 'down' | 'up' = nextIdx >= prevIdx ? 'down' : 'up';
        setVSlideDir(dir);
        startWipe(prev, resolved, dir);
        window.scrollTo({ top: 0, behavior: 'auto' });
        setActiveViewState(resolved);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    try {
      const savedDemo = window.localStorage.getItem('attendease_demo_mode');
      if (savedDemo === 'false') {
        setDemoMode(false);
      } else if (savedDemo === 'true') {
        setDemoMode(true);
      } else {
        setDemoMode(Boolean(initialUserEmail));
      }
    } catch {
      setDemoMode(Boolean(initialUserEmail));
    } finally {
      setAuthClientChecked(true);
    }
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

  const batchRef = useRef(batch);
  batchRef.current = batch;

  // Hydrate either connected dummy dataset (demoMode) or Supabase data
  useEffect(() => {
    if (demoMode) {
      let cancelled = false;
      setSubjects([]);
      setLogs([]);
      setExamWeeks([]);
      setQuickHistory({});
      setDataHydrated(false);
      setLoading(true);
      const timer = window.setTimeout(() => {
        if (cancelled) return;
        const dummy = buildDummyDataset(batchRef.current);
        setSubjects(dummy.subjects);
        setLogs(dummy.logs);
        setExamWeeks(dummy.examWeeks);
        setQuickHistory({});
        setLoading(false);
        setDataHydrated(true);
        if (!userName) setUserName('Garv Gupta');
      }, TEST_DB_LOAD_DELAY_MS);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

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
    let delayTimer = 0;
    setLoading(!hasCachedData);
    const delayPromise =
      !hasCachedData && TEST_DB_LOAD_DELAY_MS > 0
        ? new Promise<void>((resolve) => {
            delayTimer = window.setTimeout(resolve, TEST_DB_LOAD_DELAY_MS);
          })
        : Promise.resolve();

    Promise.all([refreshFromServer(), delayPromise])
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
      if (delayTimer) window.clearTimeout(delayTimer);
    };
  }, [userEmail, demoMode]);

  // Persist fresh synced state per user (skipped during demoMode so live cache stays untouched)
  useEffect(() => {
    if (demoMode || !userEmail || !dataHydrated) return;
    try {
      window.localStorage.setItem(
        cacheKeyFor(userEmail),
        JSON.stringify({ subjects, logs, examWeeks, batch, targetPct, userName })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [demoMode, userEmail, dataHydrated, subjects, logs, examWeeks, batch, targetPct, userName]);

  function toggleDemoMode() {
    const next = !demoMode;
    try {
      window.localStorage.setItem('attendease_demo_mode', String(next));
    } catch {
      // Ignore storage errors
    }
    setDemoMode(next);
    setStatusMsg('');
    if (next) {
      setSubjects([]);
      setLogs([]);
      setExamWeeks([]);
      setQuickHistory({});
      setDataHydrated(false);
      setLoading(true);
    } else {
      setSubjects([]);
      setLogs([]);
      setExamWeeks([]);
      setDataHydrated(false);
      setLoading(true);
    }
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
    try {
      window.localStorage.setItem('attendease_demo_mode', 'false');
    } catch {
      // Ignore storage error
    }
    setDemoMode(false);
    setUserEmail(null);
    setUserName('');
    setDataHydrated(false);
    setSubjects([]);
    setLogs([]);
    setExamWeeks([]);
    setQuickHistory({});
    setConfirmDeleteId(null);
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

    if (demoMode) return;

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
    setDayBusy(true);
    try {
      if (demoMode) {
        if (action === 'clear') {
          const removed = logs.filter((l) => l.date === markDate);
          removed.forEach((l) => adjustSubjectLocally(l.subjectId, l.status, null));
          setLogs((prev) => prev.filter((l) => l.date !== markDate));
          return;
        }
        for (const slot of scheduledForDay) {
          const sub = resolveSubjectByCourseId(subjects, slot.courseId);
          if (!sub) continue;
          await markAttendance(sub.id, action, slot.key, slot.label, markDate, true);
        }
        return;
      }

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

    if (demoMode) {
      setSubjects((prev) => [
        ...prev,
        {
          id: `demo_sub_${Date.now()}`,
          code: cleanCode.toUpperCase(),
          name: cleanName,
          kind: newKind,
          faculty: newFaculty.trim() || 'Faculty',
          attended_classes: 0,
          total_classes: 0,
          cancelled_classes: 0,
          holiday_classes: 0,
        },
      ]);
      setNewCode('');
      setNewName('');
      setNewFaculty('');
      setStatusMsg('');
      setShowAddForm(false);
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
      if (!demoMode && lastStep.logId) {
        const res = await fetch(`/api/attendance?id=${encodeURIComponent(lastStep.logId)}`, { method: 'DELETE' });
        if (!res.ok) {
          setStatusMsg('Could not undo quick mark in Supabase.');
          return;
        }
        await refreshFromServer();
      } else {
        adjustSubjectLocally(subjectId, lastStep.status, null);
        setLogs((prev) => prev.filter((l) => l.id !== lastStep.tempId && l.id !== lastStep.logId));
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
      if (demoMode) {
        affectedLogs.forEach((l) => adjustSubjectLocally(l.subjectId, l.status, null));
        setLogs((prev) =>
          prev.filter((l) => !(l.date > revertDate && (!targetSubjectId || l.subjectId === targetSubjectId)))
        );
      } else {
        const url = targetSubjectId
          ? `/api/attendance?afterDate=${encodeURIComponent(revertDate)}&subjectId=${encodeURIComponent(targetSubjectId)}`
          : `/api/attendance?afterDate=${encodeURIComponent(revertDate)}`;
        const res = await fetch(url, { method: 'DELETE' });
        if (!res.ok) {
          setStatusMsg('Failed to revert attendance in Supabase.');
          return;
        }
        await refreshFromServer();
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
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    if (!demoMode) {
      const res = await fetch(`/api/subjects?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        setStatusMsg('Could not delete subject from Supabase.');
        return;
      }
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
    setTtBatchFilter(nextBatch);
    if (demoMode) {
      const dummy = buildDummyDataset(nextBatch);
      setSubjects(dummy.subjects);
      setLogs(dummy.logs);
      setExamWeeks(dummy.examWeeks);
      setQuickHistory({});
      return;
    }
    await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch: nextBatch }),
    }).catch(() => null);
  }

  async function handleTargetChange(nextTarget: number) {
    setTargetPct(nextTarget);
    if (demoMode) return;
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
    if (demoMode) {
      setExamWeeks((prev) => [
        {
          id: `demo_exam_${Date.now()}`,
          title: examTitle.trim(),
          start: examStart,
          end: examEnd,
          category: examCategory,
        },
        ...prev,
      ]);
      setExamTitle('');
      setExamStart('');
      setExamEnd('');
      setStatusMsg('');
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
    if (!demoMode) {
      const res = await fetch(`/api/exams?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        setStatusMsg('Failed to delete exam week from Supabase.');
        return;
      }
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
            setActiveView('subjects');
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
          setActiveView('mark');
          setNotifOpen(false);
        },
      });
    }

    return items;
  }, [subjects, examWeeks, logs, todaySchedule, todayISO, targetPct, batch]);

  if (!userEmail && !authClientChecked) {
    return (
      <div
        className="auth-shell"
        style={{
          minHeight: '100dvh',
          background: 'var(--bg)',
        }}
      />
    );
  }

  if (!userEmail && !demoMode) {
    return (
      <div
        className="auth-shell"
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: '16px',
        }}
      >
        <div className="auth-bg-fx" aria-hidden="true">
          <span className="auth-orb auth-orb-1" />
          <span className="auth-orb auth-orb-2" />
          <span className="auth-orb auth-orb-3" />
        </div>

        <div className="auth-card-stage">
          <div className="auth-card-beam" aria-hidden="true" />
          <div className="card auth-card" style={{ width: '100%', maxWidth: '430px' }}>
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

          <button
            type="button"
            className="btn btn-outline btn-block"
            style={{ marginTop: '8px' }}
            onClick={() => {
              try {
                window.localStorage.setItem('attendease_demo_mode', 'true');
              } catch {
                // Ignore storage errors
              }
              setDemoMode(true);
            }}
          >
            Open Connected Demo Data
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
    <div className={`app-shell ${sidebarHidden ? 'sidebar-hidden' : ''}`} id="appShell">
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar Navigation */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''} ${sidebarHidden ? 'is-hidden' : ''}`} id="sidebar">
        <div className="brand">
          <MotivationLogo />
          <button className="icon-btn mobile-only" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="nav-section-label">Menu</div>
        <nav className="nav" aria-label="Primary Navigation">
          <button
            type="button"
            className={`nav-item ${activeView === 'dashboard' ? 'active' : ''}`}
            title="Dashboard"
            onClick={(e) => {
              e.currentTarget.blur();
              setActiveView('dashboard');
              setSidebarOpen(false);
            }}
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
            className={`nav-item ${activeView === 'mark' ? 'active' : ''}`}
            title="Mark Attendance"
            onClick={(e) => {
              e.currentTarget.blur();
              setActiveView('mark');
              setSidebarOpen(false);
            }}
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
            className={`nav-item ${activeView === 'timetable' ? 'active' : ''}`}
            title="Weekly Timetable"
            onClick={(e) => {
              e.currentTarget.blur();
              setActiveView('timetable');
              setSidebarOpen(false);
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="3" y1="9" x2="21" y2="9" />
              <line x1="3" y1="15" x2="21" y2="15" />
              <line x1="9" y1="3" x2="9" y2="21" />
              <line x1="15" y1="9" x2="15" y2="21" />
            </svg>
            <span>Weekly Timetable</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'subjects' ? 'active' : ''}`}
            title="Subjects & Labs"
            onClick={(e) => {
              e.currentTarget.blur();
              setActiveView('subjects');
              setSidebarOpen(false);
            }}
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
            className={`nav-item ${activeView === 'exams' ? 'active' : ''}`}
            title="Exam Week"
            onClick={(e) => {
              e.currentTarget.blur();
              setActiveView('exams');
              setSidebarOpen(false);
            }}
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
        </nav>

        <div className="sidebar-footer">
          <div className="nav-section-label nav-section-system">System</div>
          <button
            className="nav-item nav-system-item"
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              toggleDemoMode();
            }}
            title="Toggle connected dummy dataset vs live data"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <ellipse cx="12" cy="5" rx="9" ry="3" />
              <path d="M3 5v14a9 3 0 0 0 18 0V5" />
              <path d="M3 12a9 3 0 0 0 18 0" />
            </svg>
            <span>Demo Data: {demoMode ? 'ON' : 'OFF'}</span>
          </button>
          <button
            className="nav-item nav-system-item"
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              cycleThemeMode();
            }}
            title="Switch theme (Dark / Light)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
            <span>Theme: {themeMode === 'dark' ? 'Dark' : 'Light'}</span>
          </button>
          <button
            type="button"
            className="nav-item nav-system-item nav-system-reset"
            onClick={(e) => {
              e.currentTarget.blur();
              handleDeleteAccount();
            }}
            title="Delete Account & Data"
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
            className="nav-item nav-system-item nav-system-reset"
            onClick={(e) => {
              e.currentTarget.blur();
              handleSignOut();
            }}
            title="Logout"
          >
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
            <button
              type="button"
              className="icon-btn desktop-only"
              title={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
              aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
              onClick={() => setSidebarHidden((v) => !v)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="9" y1="3" x2="9" y2="21" />
                {sidebarHidden ? <path d="m14 9 3 3-3 3" /> : <path d="m16 15-3-3 3-3" />}
              </svg>
            </button>
            <button className="icon-btn mobile-only" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <span className="topbar-crumb">{pageMeta[activeView].title}</span>
          </div>

          <div className="topbar-right">
            <button
              className="icon-btn icon-btn-round"
              type="button"
              title={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle theme"
              onClick={cycleThemeMode}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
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

            <div className="topbar-profile" title={`Signed in as ${userName || userEmail || 'Garv Gupta'}`}>
              <div className="avatar avatar-topbar">{getInitials(userName || userEmail?.split('@')[0] || 'Garv Gupta')}</div>
              <div className="profile-meta">
                <div className="profile-name">{userName || userEmail?.split('@')[0] || 'Garv Gupta'}</div>
                <div className="profile-sub">{loading ? 'Syncing...' : `Batch ${batch} • ${demoMode ? 'Demo Data' : 'Live Sync'}`}</div>
              </div>
            </div>
          </div>
        </header>

        <main className={`content ${activeView === 'mark' ? 'is-mark-view' : ''}`}>
          {isViewDataLoading && activeView !== 'timetable' ? (
            <div key={`${activeView}-skeleton`} className="page-sheet">
              <DashboardSkeleton />
            </div>
          ) : (() => {
            const renderSheetBody = (sheetView: ViewTab, isUnderlay = false) => (
              <>
          <div className="page-head-row">
            <div>
              <h1 className="page-title">
                {sheetView === 'dashboard'
                  ? `Welcome back, ${(userName || userEmail?.split('@')[0] || 'Garv').split(' ')[0]}`
                  : pageMeta[sheetView].title}
              </h1>
              {sheetView !== 'dashboard' && <p className="page-subtitle">{pageMeta[sheetView].sub}</p>}
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setTtModalOpen(true)}
                title="Open quick weekly timetable popup"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <line x1="3" y1="9" x2="21" y2="9" />
                  <line x1="9" y1="9" x2="9" y2="21" />
                </svg>
                <span>Timetable</span>
              </button>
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
          {sheetView === 'dashboard' && (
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
                  <button className="btn btn-sm btn-outline" onClick={() => setActiveView('exams')}>View Exams</button>
                </div>
              )}

              {/* Top 4 KPI Cards Row — Triqua Orange / White+Sparkline / White+Ring / Deep Black */}
              <div className="kpi-row-grid">
                <div className="kpi-hero-card">
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">Overall attendance</span>
                    <span className="kpi-info-dot" title={`Target threshold: ${targetPct}%`}>i</span>
                  </div>
                  <div className="kpi-mid-row">
                    <div className="kpi-big-figure">
                      <span className="kpi-big-num">{overall.total > 0 ? <AnimatedNumber value={overall.percent} delayMs={340} /> : '—'}</span>
                      {overall.total > 0 && <span className="kpi-big-unit">%</span>}
                    </div>
                    <div className="kpi-mini-bars" aria-hidden="true">
                      <span style={{ height: '58%' }} />
                      <span style={{ height: '92%' }} />
                      <span style={{ height: '44%' }} />
                    </div>
                  </div>
                  <div className="kpi-card-foot">
                    <span className="kpi-foot-link" onClick={() => setActiveView('mark')}>
                      {overall.total === 0 ? 'Log classes →' : (<><AnimatedNumber value={overall.attended} delayMs={340} /> / <AnimatedNumber value={overall.total} delayMs={340} /> counted →</>)}
                    </span>
                  </div>
                </div>

                <div className="card kpi-stat-card kpi-clickable" onClick={() => setActiveView('subjects')}>
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">Theory subjects</span>
                    <span className="kpi-info-dot" title={`${theoryStats.count} theory courses`}>i</span>
                  </div>
                  <div className="kpi-mid-row">
                    <div>
                      <div className="kpi-big-figure">
                        <span className="kpi-big-num">{theoryStats.total > 0 ? <AnimatedNumber value={theoryStats.percent} delayMs={340} suffix="%" /> : '—'}</span>
                      </div>
                      <div className="kpi-delta-row">
                        <span className={theoryStats.total > 0 && theoryStats.percent < targetPct ? 'delta-down' : 'delta-up'}>
                          {theoryStats.total > 0 ? (<><AnimatedNumber value={theoryStats.attended} delayMs={340} />/<AnimatedNumber value={theoryStats.total} delayMs={340} /></>) : '0/0'}
                        </span>
                        <span className="kpi-foot-text"><AnimatedNumber value={theoryStats.count} delayMs={340} /> courses</span>
                      </div>
                    </div>
                    <svg className="kpi-sparkline" viewBox="0 0 84 36" fill="none" aria-hidden="true">
                      <path
                        d="M2 28 L18 18 L28 29 L42 10 L56 26 L68 18 L80 24"
                        stroke="var(--primary)"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle cx="80" cy="24" r="2.5" fill="var(--surface)" stroke="var(--primary)" strokeWidth="1.6" />
                    </svg>
                  </div>
                  <div className="kpi-card-foot">
                    <span className="kpi-foot-link">See subjects →</span>
                  </div>
                </div>

                <div className="card kpi-stat-card kpi-clickable" onClick={() => setActiveView('subjects')}>
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">Practical labs</span>
                    <span className="kpi-info-dot" title={`${labStats.count} practical labs`}>i</span>
                  </div>
                  <div className="kpi-mid-row">
                    <div className="kpi-big-figure">
                      <span className="kpi-big-num">{labStats.total > 0 ? <AnimatedNumber value={labStats.percent} delayMs={340} suffix="%" /> : '—'}</span>
                    </div>
                    {(() => {
                      const ringPct = labStats.total > 0 ? Math.min(100, Math.max(0, Math.round(labStats.percent))) : 0;
                      const r = 23;
                      const c = 2 * Math.PI * r;
                      const offset = (isUnderlay || donutSweep) ? c - (ringPct / 100) * c : c;
                      return (
                        <div className="kpi-donut-wrap" aria-hidden="true">
                          <svg viewBox="0 0 58 58" className="kpi-donut-svg">
                            <circle cx="29" cy="29" r={r} className="kpi-donut-track" />
                            <circle
                              cx="29"
                              cy="29"
                              r={r}
                              className="kpi-donut-fill"
                              strokeDasharray={c}
                              strokeDashoffset={offset}
                            />
                          </svg>
                          <span className="kpi-donut-text"><AnimatedNumber value={ringPct} delayMs={340} suffix="%" /></span>
                        </div>
                      );
                    })()}
                  </div>
                  <div className="kpi-card-foot">
                    <span className="kpi-foot-text"><AnimatedNumber value={labStats.attended} delayMs={340} /> / <AnimatedNumber value={labStats.total} delayMs={340} /> lab sessions</span>
                  </div>
                </div>

                <div
                  className="kpi-dark-card kpi-clickable"
                  role="button"
                  tabIndex={0}
                  title="View per-subject margin in Subjects & Labs"
                  onClick={() => setActiveView('subjects')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveView('subjects');
                    }
                  }}
                >
                  <div className="kpi-card-top">
                    <span className="kpi-card-label">{marginStats.label}</span>
                    <span className="kpi-info-dot" title={`Target: ${targetPct}%`}>i</span>
                  </div>
                  <div className="kpi-mid-row">
                    <div>
                      <div className="kpi-big-figure">
                        <span className="kpi-big-num">{marginStats.mode === 'empty' ? '—' : <AnimatedNumber value={Number(marginStats.value) || 0} delayMs={340} />}</span>
                        {marginStats.unit && <span className="kpi-big-unit">{marginStats.unit}</span>}
                      </div>
                      <span className="kpi-dark-pill">
                        {marginStats.mode === 'safe' ? 'Safe buffer' : marginStats.mode === 'need' ? 'Action needed' : `Target ${targetPct}%`}
                      </span>
                    </div>
                    <div className="kpi-dark-bars" aria-hidden="true">
                      <span style={{ height: '42%' }} />
                      <span style={{ height: '65%' }} />
                      <span style={{ height: '50%' }} />
                      <span style={{ height: '78%' }} />
                      <span style={{ height: '46%' }} />
                      <span style={{ height: '90%' }} className="is-accent" />
                    </div>
                  </div>
                  <div className="kpi-card-foot">
                    <span className="kpi-foot-link">{marginStats.sub} →</span>
                  </div>
                </div>
              </div>

              {/* Subject Attendance Progress — Unified Single Card per Subject (Classes + Lab bars) */}
              {subjects.length > 0 && (() => {
                const baseCode = (s: SubjectItem) =>
                  s.code.toUpperCase().replace(/\s*\(P\)\s*|\s*\(L\)\s*|_LAB$/gi, '').replace(/[^A-Z0-9]/g, '');

                const classSubjects = subjects.filter((s) => s.kind !== 'lab');
                const labSubjects = subjects.filter((s) => s.kind === 'lab');
                const matchedLabIds = new Set<string>();

                const cards: Array<{
                  key: string;
                  primary: SubjectItem;
                  theory?: SubjectItem;
                  lab?: SubjectItem;
                }> = classSubjects.map((cls) => {
                  const clsBase = baseCode(cls);
                  const pairedLab = labSubjects.find((lb) => !matchedLabIds.has(lb.id) && baseCode(lb) === clsBase);
                  if (pairedLab) matchedLabIds.add(pairedLab.id);
                  return {
                    key: cls.id,
                    primary: cls,
                    theory: cls,
                    lab: pairedLab,
                  };
                });

                labSubjects.forEach((lb) => {
                  if (!matchedLabIds.has(lb.id)) {
                    cards.push({ key: lb.id, primary: lb, lab: lb });
                  }
                });

                const renderBarRow = (item: SubjectItem, variant: 'class' | 'lab') => {
                  const p = pct(item.attended_classes, item.total_classes);
                  const isSafe = item.total_classes === 0 || p >= targetPct;
                  const barPct = item.total_classes === 0 ? 0 : Math.min(100, Math.max(4, p));
                  return (
                    <div className="stock-bar-row" key={`${item.id}-${variant}`}>
                      <div className="stock-bar-head">
                        <span className="stock-bar-label">
                          <i className={`stock-dot is-${variant}`} />
                          {variant === 'lab' ? 'Lab' : 'Classes'}
                          <span className="stock-bar-count">
                            (<AnimatedNumber value={item.attended_classes} delayMs={340} />/<AnimatedNumber value={item.total_classes} delayMs={340} />)
                          </span>
                        </span>
                        <strong className={`stock-bar-pct ${item.total_classes === 0 ? 'is-neutral' : isSafe ? 'is-safe' : 'is-low'}`}>
                          {item.total_classes > 0 ? <AnimatedNumber value={Number(p.toFixed(1))} decimals={1} delayMs={340} suffix="%" /> : '0%'}
                        </strong>
                      </div>
                      <div className={`stock-track stock-track-${variant}`}>
                        <div
                          className={`stock-fill is-${variant} ${isSafe ? 'is-safe' : 'is-low'}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                };

                return (
                  <section className="stock-section" aria-label="Subject attendance progress">
                    <div className="stock-head">
                      <div className="stock-head-left">
                        <h2 className="stock-title">Subject attendance progress</h2>
                        <div className="stock-legend">
                          <span className="stock-legend-pill"><i className="stock-dot is-class" />Classes</span>
                          <span className="stock-legend-pill"><i className="stock-dot is-lab" />Lab</span>
                        </div>
                      </div>
                      <button type="button" className="btn-link" onClick={() => setActiveView('subjects')}>
                        Manage subjects →
                      </button>
                    </div>

                    <div className="stock-grid">
                      {cards.map((card, idx) => (
                        <div
                          key={card.key}
                          className="stock-item"
                          onClick={() => setActiveView('subjects')}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setActiveView('subjects');
                            }
                          }}
                        >
                          <div className="stock-item-top">
                            <div className="stock-item-badge" style={{ background: AVATAR_COLORS[idx % AVATAR_COLORS.length] }}>
                              {card.primary.code.slice(0, 3)}
                            </div>
                            <div className="stock-item-meta">
                              <div className="stock-item-name">{card.primary.name}</div>
                              <div className="stock-item-sub">
                                {card.primary.code}
                                {card.lab && card.theory ? ' • Class & Lab' : ` • ${card.primary.kind}`}
                              </div>
                            </div>
                          </div>

                          <div className="stock-bars-stack">
                            {card.theory && renderBarRow(card.theory, 'class')}
                            {card.lab && renderBarRow(card.lab, 'lab')}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })()}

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
                      <span className="chart-summary-val">{overall.total > 0 ? <AnimatedNumber value={overall.percent} delayMs={340} suffix="%" /> : '—'}</span>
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
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveView('subjects')}>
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
                                  {sub.total_classes === 0 ? '—' : <AnimatedNumber value={Math.round(p)} delayMs={340} suffix="%" />}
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
                                  onClick={() => setActiveView('subjects')}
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
                        Excluded (<AnimatedNumber value={excludedDayStats.totalDays} delayMs={340} suffix="d" />) →
                      </button>
                    </div>
                    <div className="status-tiles-grid">
                      <div className="status-tile status-tile-present">
                        <span className="status-tile-label"><i className="dot dot-present" />Present</span>
                        <div className="status-tile-val"><strong><AnimatedNumber value={overall.attended} delayMs={340} /></strong><span>classes</span></div>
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
                        <div className="status-tile-val"><strong><AnimatedNumber value={overall.cancelled} delayMs={340} /></strong><span>classes</span></div>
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
                        <div className="status-tile-val"><strong><AnimatedNumber value={overall.holiday} delayMs={340} /></strong><span>classes</span></div>
                      </div>
                      <div className="status-tile status-tile-absent">
                        <span className="status-tile-label"><i className="dot dot-absent" />Absent</span>
                        <div className="status-tile-val"><strong><AnimatedNumber value={absentCount} delayMs={340} /></strong><span>classes</span></div>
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
                </div>
              </div>
            </section>
          )}

          {/* VIEW 2: MARK ATTENDANCE */}
          {sheetView === 'mark' && (() => {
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
              <section className="view active view-mark">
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
                        <span key={markDate} className="date-pretty date-pretty-anim">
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

                    <div key={markDate} className="mark-group-title mark-title-anim">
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
                                  <span className={`badge badge-${tone}`}>{sub.total_classes === 0 ? '—' : <AnimatedNumber value={pct(sub.attended_classes, sub.total_classes)} delayMs={240} suffix="%" />}</span>
                                </div>
                                <div className="mark-row-stats">
                                  <AnimatedNumber value={sub.attended_classes} delayMs={240} /> / <AnimatedNumber value={sub.total_classes} delayMs={240} /> counted{sub.faculty ? ` • ${sub.faculty}` : ''}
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
                      <h2 key={`${calYear}-${calMonth}`} className="cal-title cal-title-anim">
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
                    <div className="cal-stage">
                      <div key={`${calYear}-${calMonth}`} className={`cal-grid ${calSlideDir ? `cal-grid-${calSlideDir}` : ''}`}>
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
          {sheetView === 'timetable' && (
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
                                {hasLogs ? <AnimatedNumber value={p} delayMs={200} suffix="%" /> : '—'}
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
          {sheetView === 'subjects' && (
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
                          {sub.total_classes === 0 ? '—' : <AnimatedNumber value={p} delayMs={240} suffix="%" />}
                        </div>
                      </div>

                      <div className="progress-bar">
                        <div className="progress-fill" style={{ width: `${sub.total_classes > 0 ? Math.min(100, p) : 0}%`, background: p >= targetPct ? 'var(--present)' : 'var(--absent)' }} />
                      </div>

                      <div className="course-stats-mini">
                        <div><strong><AnimatedNumber value={sub.attended_classes} delayMs={240} /></strong><span>Present</span></div>
                        <div><strong><AnimatedNumber value={missed} delayMs={240} /></strong><span>Absent</span></div>
                        <div><strong><AnimatedNumber value={sub.total_classes} delayMs={240} /></strong><span>Total</span></div>
                        <div><strong><AnimatedNumber value={sub.cancelled_classes ?? 0} delayMs={240} /></strong><span>Canc.</span></div>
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
          {sheetView === 'exams' && (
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
              </>
            );

            const wipeDirClass = wipeTransition ? `is-shoreline-wiping wipe-dir-${wipeTransition.dir}` : '';
            const incomingClass = wipeTransition
              ? `page-sheet ${wipeDirClass} ${activeView === 'mark' ? 'is-mark-sheet' : ''}`
              : `page-sheet ${vSlideDir === 'initial' ? 'vslide-initial' : ''} ${activeView === 'mark' ? 'is-mark-sheet' : ''}`;

            return (
              <div className="view-wipe-stage">
                {wipeTransition && (
                  <svg className="shoreline-defs-svg" aria-hidden="true">
                    <defs>
                      <clipPath id="shorelineRevealClip" clipPathUnits="objectBoundingBox">
                        <path
                          key={wipeTransition.id}
                          ref={clipPathRef}
                          d="M0,0 L0,0 Z"
                          clipRule="evenodd"
                          fillRule="evenodd"
                        />
                      </clipPath>
                    </defs>
                  </svg>
                )}

                {wipeTransition && leavingView && leavingView !== activeView && (
                  <div
                    key={`${leavingView}-underlay-${wipeTransition.id}`}
                    className={`page-sheet view-underlay ${leavingView === 'mark' ? 'is-mark-sheet' : ''}`}
                    aria-hidden="true"
                  >
                    <StaticNumbersContext.Provider value={true}>
                      {renderSheetBody(leavingView, true)}
                    </StaticNumbersContext.Provider>
                  </div>
                )}

                <div key={`${activeView}-ready`} className={incomingClass}>
                  {renderSheetBody(activeView, false)}
                </div>

                {wipeTransition && (
                  <svg
                    key={`crest-${wipeTransition.id}`}
                    className="shoreline-crest-svg"
                    viewBox="0 0 1 1"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path
                      ref={crestPathRef}
                      d=""
                      fill="none"
                      stroke="var(--primary)"
                      strokeOpacity="0.46"
                      strokeWidth="1.8"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}
              </div>
            );
          })()}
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
                                {hasLogs ? <AnimatedNumber value={p} delayMs={200} suffix="%" /> : '—'}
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

              <div className="tt-popup-foot">
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => {
                    setTtModalOpen(false);
                    setActiveView('timetable');
                  }}
                >
                  Open Full Timetable Page →
                </button>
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
                <h2 key={`${exclCalYear}-${exclCalMonth}`} className="cal-title cal-title-anim">{monthTitle}</h2>
                <button className="icon-btn" type="button" aria-label="Next month" onClick={() => changeExclCalMonth(1)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>

              <div className="cal-weekdays">
                <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
              </div>
              <div className="cal-stage">
                <div key={`${exclCalYear}-${exclCalMonth}`} className={`cal-grid ${exclCalSlideDir ? `cal-grid-${exclCalSlideDir}` : ''}`}>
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

        const totalRemP = previews.reduce((s, x) => s + x.remP, 0);
        const totalRemA = previews.reduce((s, x) => s + x.remA, 0);
        const totalRemExcl = previews.reduce((s, x) => s + x.remExcl, 0);

        const todayStr = getLocalISODate();
        const presets = [
          { label: 'Yesterday', iso: shiftISODate(todayStr, -1) },
          { label: '3 Days Ago', iso: shiftISODate(todayStr, -3) },
          { label: '1 Week Ago', iso: shiftISODate(todayStr, -7) },
          { label: '2 Weeks Ago', iso: shiftISODate(todayStr, -14) },
        ];

        const curPct = targetSub
          ? pct(targetSub.attended_classes, targetSub.total_classes)
          : overall.percent;
        const projectedPct = targetSub
          ? previews[0]
            ? pct(previews[0].nextAtt, previews[0].nextTot)
            : curPct
          : (() => {
              const previewMap = new Map(previews.map((p) => [p.sub.id, p]));
              const countable = subjects.filter((s) => {
                const code = s.code.toUpperCase().trim();
                const name = s.name.toUpperCase();
                return s.id !== 'activity' && code !== 'ACT' && !/\b(NCC|NSS|NSO|SCOUT|YOGA)\b/.test(name);
              });
              const nextAtt = countable.reduce(
                (s, x) => s + (previewMap.get(x.id)?.nextAtt ?? x.attended_classes),
                0
              );
              const nextTot = countable.reduce(
                (s, x) => s + (previewMap.get(x.id)?.nextTot ?? x.total_classes),
                0
              );
              return pct(nextAtt, nextTot);
            })();
        const hasTotalDenominator = targetSub
          ? (previews[0]?.nextTot ?? targetSub.total_classes) > 0
          : overall.total > 0;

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
            <div className="modal-box modal-revert">
              <div className="modal-header" style={{ alignItems: 'flex-start', marginBottom: '10px' }}>
                <div>
                  <span className="revert-eyebrow">
                    Time-Travel Rollback • {targetSub ? targetSub.code : 'All Courses'}
                  </span>
                  <h3 id="revertModalTitle">
                    {targetSub ? `Revert ${targetSub.code} to Date` : 'Revert All Courses to Date'}
                  </h3>
                </div>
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
                Entries logged <strong>after</strong> the chosen date are removed so counts match your exact state till <strong>{prettyDate}</strong>.
              </p>

              <div className="form-field">
                <label htmlFor="revertDateInput">Keep attendance till (inclusive)</label>
                <input
                  id="revertDateInput"
                  className="input"
                  type="date"
                  max={todayStr}
                  value={revertDate}
                  onChange={(e) => e.target.value && setRevertDate(e.target.value)}
                />
                <div className="revert-presets">
                  {presets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className={`revert-preset-btn ${revertDate === preset.iso ? 'is-active' : ''}`}
                      onClick={() => setRevertDate(preset.iso)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="revert-summary-grid">
                <div className="revert-summary-card">
                  <span className="revert-summary-label">Logs Removed</span>
                  <div className="revert-summary-val">
                    <AnimatedNumber value={afterLogs.length} duration={360} />
                  </div>
                  <span className="revert-summary-sub">
                    {totalRemP}P • {totalRemA}A • {totalRemExcl} excl.
                  </span>
                </div>
                <div className="revert-summary-card">
                  <span className="revert-summary-label">Impacted</span>
                  <div className="revert-summary-val">
                    <AnimatedNumber value={previews.length} duration={360} />
                  </div>
                  <span className="revert-summary-sub">
                    {previews.length === 1 ? 'course affected' : 'courses affected'}
                  </span>
                </div>
                <div className="revert-summary-card">
                  <span className="revert-summary-label">Projected</span>
                  <div className="revert-summary-val">
                    {hasTotalDenominator ? (
                      <AnimatedNumber value={projectedPct} duration={420} suffix="%" />
                    ) : (
                      '—'
                    )}
                    {hasTotalDenominator && (
                      <span className={`badge ${projectedPct >= targetPct ? 'badge-safe' : 'badge-danger'}`}>
                        {projectedPct >= curPct ? '↗' : '↘'}
                      </span>
                    )}
                  </div>
                  <span className="revert-summary-sub">
                    Now {curPct}%
                  </span>
                </div>
              </div>

              <div className="revert-preview-box">
                {previews.length === 0 ? (
                  <div className="muted" style={{ textAlign: 'center', padding: '14px 0' }}>
                    No attendance logs found after {prettyDate}. Nothing to revert.
                  </div>
                ) : (
                  previews.map(({ sub, remP, remA, remExcl, nextAtt, nextTot }) => {
                    const nextP = pct(nextAtt, nextTot);
                    const hasNext = nextTot > 0;
                    return (
                      <div className="revert-preview-row" key={sub.id}>
                        <div>
                          <div className="revert-preview-name">
                            <span className="revert-code-pill">{sub.code}</span>
                            <span>{sub.name}</span>
                          </div>
                          <div className="revert-preview-sub">
                            {remP > 0 && <span className="revert-rem-tag">−{remP}P</span>}
                            {remA > 0 && <span className="revert-rem-tag">−{remA}A</span>}
                            {remExcl > 0 && <span className="revert-rem-tag">−{remExcl} excl.</span>}
                          </div>
                        </div>
                        <div className="revert-preview-counts">
                          <span>{sub.attended_classes}/{sub.total_classes}</span>
                          <span>→</span>
                          <strong>
                            <AnimatedNumber value={nextAtt} duration={380} />/
                            <AnimatedNumber value={nextTot} duration={380} />
                          </strong>
                          <span className={`badge ${!hasNext ? 'badge-neutral' : nextP >= targetPct ? 'badge-safe' : 'badge-danger'}`}>
                            {hasNext ? <AnimatedNumber value={nextP} duration={380} suffix="%" /> : '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })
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
