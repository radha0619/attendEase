(() => {
  'use strict';

  const STORAGE_KEY = 'attendtrack_ctae_cse_v2';

  /* =========================================================
     Official Timetable: No./CTAE/CSE/2026/1548 (w.e.f. 14/07/2026)
     Room No. IInd Yr. CS Class Room
     dayIndex: 1 = Monday ... 6 = Saturday (0 = Sunday)
     ========================================================= */
  const TIMETABLE_DAYS = [
    { dayIndex: 1, name: 'Monday' },
    { dayIndex: 2, name: 'Tuesday' },
    { dayIndex: 3, name: 'Wednesday' },
    { dayIndex: 4, name: 'Thursday' },
    { dayIndex: 5, name: 'Friday' },
    { dayIndex: 6, name: 'Saturday' }
  ];

  // Exact cell-by-cell schedule matching the uploaded timetable image
  // colSpan handles 2-hour lab & activity blocks cleanly
  const WEEKLY_TIMETABLE = {
    1: [ // Monday
      { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ec234', kind: 'lecture', batch: 'all' }] },
      { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
      { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [
        { courseId: 'ee232_lab', kind: 'lab', batch: 'B' },
        { courseId: 'cs236_lab', kind: 'lab', batch: 'A' }
      ]},
      { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'lecture', batch: 'all' }] },
      { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
      { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] }
    ],
    2: [ // Tuesday
      { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ec234', kind: 'lecture', batch: 'all' }] },
      { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
      { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [
        { courseId: 'ee232_lab', kind: 'lab', batch: 'A' },
        { courseId: 'cs235_lab', kind: 'lab', batch: 'B' }
      ]},
      { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'ee232', kind: 'lecture', batch: 'all' }] },
      { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
      { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] }
    ],
    3: [ // Wednesday
      { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'bs232', kind: 'lecture', batch: 'all' }] },
      { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
      { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [
        { courseId: 'ec234_lab', kind: 'lab', batch: 'A' },
        { courseId: 'cs236_lab', kind: 'lab', batch: 'B' }
      ]},
      { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'tutorial', batch: 'all' }] },
      { start: '15:00', end: '17:00', label: '3–5 PM', colSpan: 2, entries: [
        { courseId: 'cs235_lab', kind: 'lab', batch: 'A' }
      ]}
    ],
    4: [ // Thursday
      { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'bs232', kind: 'lecture', batch: 'all' }] },
      { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
      { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [
        { courseId: 'ec234_lab', kind: 'lab', batch: 'B' },
        { courseId: 'cs236_lab', kind: 'lab', batch: 'A' }
      ]},
      { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'lecture', batch: 'all' }] },
      { start: '15:00', end: '17:00', label: '3–5 PM', colSpan: 2, entries: [
        { courseId: 'cs235_lab', kind: 'lab', batch: 'B' }
      ]}
    ],
    5: [ // Friday
      { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ee232', kind: 'lecture', batch: 'all' }] },
      { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
      { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [
        { courseId: 'cs235_lab', kind: 'lab', batch: 'A' },
        { courseId: 'cs236_lab', kind: 'lab', batch: 'B' }
      ]},
      { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
      { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
      { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] }
    ],
    6: [ // Saturday
      { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [] },
      { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [] },
      { start: '11:00', end: '12:00', label: '11–12 PM', colSpan: 1, entries: [] },
      { start: '12:00', end: '13:00', label: '12–1 PM', colSpan: 1, entries: [] },
      { start: '14:00', end: '16:00', label: '2–4 PM', colSpan: 2, entries: [{ courseId: 'activity', kind: 'activity', batch: 'all' }] },
      { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] }
    ]
  };

  // Official subject catalog (used in Timetable legend table)
  const OFFICIAL_LEGEND = [
    { code: 'BS231 (BSC)', courseId: 'bs231', title: 'Mathematics III', lpt: '2 + 0 + 1', faculty: 'Basic Science' },
    { code: 'BS232 (HSM)', courseId: 'bs232', title: 'Human Values', lpt: '2 + 0 + 0', faculty: 'Basic Science (Dr. Palak Jain)' },
    { code: 'EE232 (ESC)', courseId: 'ee232', title: 'Electrical Measurement & Instruments', lpt: '2 + 1 + 0', faculty: 'EE Dept (Ms. Bhavini Sharma)' },
    { code: 'EC234 (ESC)', courseId: 'ec234', title: 'Analog Electronics', lpt: '2 + 1 + 0', faculty: 'ECE Dept (Dr. Suriti Gupta)' },
    { code: 'CS235 (PCC)', courseId: 'cs235', title: 'Object Oriented Programming', lpt: '3 + 2 + 0', faculty: 'Ms Ruchi Hirat' },
    { code: 'CS236 (PCC)', courseId: 'cs236', title: 'Digital Logic Design', lpt: '3 + 2 + 0', faculty: 'Dr. Swati Jain' }
  ];

  /* =========================================================
     Utility Helpers
     ========================================================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toISODate(d) {
    const dt = d instanceof Date ? d : new Date(d);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseISODate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(iso, delta) {
    const dt = parseISODate(iso);
    dt.setDate(dt.getDate() + delta);
    return toISODate(dt);
  }

  function formatPrettyDate(iso, withWeekday = true) {
    const dt = parseISODate(iso);
    return dt.toLocaleDateString('en-IN', withWeekday
      ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
      : { day: 'numeric', month: 'short', year: 'numeric' }
    );
  }

  function getInitials(name) {
    return String(name || 'ST')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(w => w[0]?.toUpperCase() || '')
      .join('') || 'ST';
  }

  function showToast(msg) {
    const container = $('#toastContainer');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 2600);
  }

  function getScheduledSlotsForDate(dateStr, batch) {
    const dow = parseISODate(dateStr).getDay();
    const rawSlots = WEEKLY_TIMETABLE[dow] || [];
    const result = [];
    for (const slot of rawSlots) {
      for (const entry of slot.entries) {
        if (entry.batch === 'all' || entry.batch === batch) {
          result.push({
            slotKey: `${slot.start}-${entry.courseId}-${entry.kind}`,
            timeLabel: slot.label,
            start: slot.start,
            end: slot.end,
            courseId: entry.courseId,
            kind: entry.kind,
            batch: entry.batch
          });
        }
      }
    }
    return result;
  }

  function findMostRecentDateForWeekday(dayIndex) {
    const today = toISODate(new Date());
    for (let i = 0; i <= 6; i++) {
      const d = addDays(today, -i);
      if (parseISODate(d).getDay() === dayIndex) return d;
    }
    return today;
  }

  /* =========================================================
     Demo Data Generator (Strictly Follows CTAE/CSE Timetable)
     ========================================================= */
  function buildDefaultState() {
    const today = toISODate(new Date());
    const batch = 'A';

    const courses = [
      { id: 'bs231', name: 'Mathematics III', code: 'BS231', type: 'subject', instructor: 'Basic Science', lpt: '2+0+1', color: '#166a45' },
      { id: 'bs232', name: 'Human Values', code: 'BS232', type: 'subject', instructor: 'Dr. Palak Jain', lpt: '2+0+0', color: '#2573d8' },
      { id: 'ee232', name: 'Electrical Measurement & Instruments', code: 'EE232', type: 'subject', instructor: 'Ms. Bhavini Sharma', lpt: '2+1+0', color: '#d44e33' },
      { id: 'ec234', name: 'Analog Electronics', code: 'EC234', type: 'subject', instructor: 'Dr. Suriti Gupta', lpt: '2+1+0', color: '#d99e1f' },
      { id: 'cs235', name: 'Object Oriented Programming', code: 'CS235', type: 'subject', instructor: 'Ms Ruchi Hirat', lpt: '3+2+0', color: '#1f7a52' },
      { id: 'cs236', name: 'Digital Logic Design', code: 'CS236', type: 'subject', instructor: 'Dr. Swati Jain', lpt: '3+2+0', color: '#373f3b' },
      { id: 'ee232_lab', name: 'EMI Lab', code: 'EE232 (P)', type: 'lab', instructor: 'Ms. Bhavini Sharma', lpt: '1 Lab/wk', color: '#2d8a61' },
      { id: 'ec234_lab', name: 'Analog Electronics Lab', code: 'EC234 (P)', type: 'lab', instructor: 'Dr. Suriti Gupta', lpt: '1 Lab/wk', color: '#1b59ab' },
      { id: 'cs235_lab', name: 'OOP Lab', code: 'CS235 (P)', type: 'lab', instructor: 'Ms Ruchi Hirat', lpt: '2 Labs/wk', color: '#0f4c31' },
      { id: 'cs236_lab', name: 'DLD Lab', code: 'CS236 (P)', type: 'lab', instructor: 'Dr. Swati Jain', lpt: '2 Labs/wk', color: '#b57f12' },
      { id: 'activity', name: 'NCC / NSS / NSO / YOGA / Scout', code: 'SAT ACT', type: 'activity', instructor: 'Activity Coordinator', lpt: 'Sat 2–4 PM', color: '#4b5650' }
    ];

    // Generate ~4 weeks of realistic attendance matching actual weekday slots
    const logs = [];
    const counters = {};
    const patterns = {
      bs231: ['P','P','P','A','P','P','P','P','P','A','P','P'],         // ~83%
      bs232: ['P','P','A','P','P','P','T','P','P'],                     // ~87.5%
      ee232: ['P','A','P','A','P','A','P','P'],                         // 62.5% (Low - shows danger alert!)
      ec234: ['P','P','P','A','P','P','P','P'],                         // 87.5%
      cs235: ['P','P','A','P','P','P','P','A','P','P','P','P'],         // ~83%
      cs236: ['P','A','P','P','A','P','A','P','P','P','P','P'],         // 75% (Warning edge!)
      ee232_lab: ['P','P','P','P'],                                     // 100%
      ec234_lab: ['P','T','P','P'],                                     // 100% (1 teacher cancelled)
      cs235_lab: ['P','P','A','P','P','P','P','P'],                     // 87.5%
      cs236_lab: ['P','A','P','P','P','A','P','P'],                     // 75%
      activity: ['P','P','A','P']                                       // 75%
    };
    const statusMap = { P: 'present', A: 'absent', T: 'cancelled', H: 'holiday' };

    const pastDays = [];
    let cursor = addDays(today, -1);
    while (pastDays.length < 28) {
      if (parseISODate(cursor).getDay() !== 0) { // Mon–Sat
        pastDays.push(cursor);
      }
      cursor = addDays(cursor, -1);
    }
    pastDays.reverse();

    const holidayDate = pastDays[9]; // 1 full demo holiday

    pastDays.forEach(date => {
      const slots = getScheduledSlotsForDate(date, batch);
      if (date === holidayDate) {
        slots.forEach(sl => {
          logs.push({
            id: uid('log'),
            date,
            courseId: sl.courseId,
            slotKey: sl.slotKey,
            timeLabel: sl.timeLabel,
            kind: sl.kind,
            status: 'holiday',
            note: 'College Holiday',
            extra: false
          });
        });
        return;
      }

      slots.forEach(sl => {
        const idx = counters[sl.courseId] || 0;
        const seq = patterns[sl.courseId] || ['P'];
        const code = seq[idx % seq.length];
        counters[sl.courseId] = idx + 1;
        const status = statusMap[code];
        let note = '';
        if (status === 'cancelled') note = 'Faculty on leave — class cancelled';
        else if (sl.kind === 'tutorial' && status === 'present') note = 'BS231 Tutorial session';
        logs.push({
          id: uid('log'),
          date,
          courseId: sl.courseId,
          slotKey: sl.slotKey,
          timeLabel: sl.timeLabel,
          kind: sl.kind,
          status,
          note,
          extra: false
        });
      });
    });

    // Upcoming sample Exam Week using real CTAE course IDs
    const examStart = addDays(today, 5);
    const examEnd = addDays(today, 11);
    const examWeeks = [
      {
        id: uid('exam'),
        title: 'Mid-Semester Examinations (IInd Yr. CSE)',
        startDate: examStart,
        endDate: examEnd,
        type: 'Mid-Sem',
        excludeAttendance: true,
        file: null,
        papers: [
          { id: uid('ppr'), courseId: 'bs231', date: examStart, time: '10:00 AM - 12:00 PM', room: 'IInd Yr. CS Class Room' },
          { id: uid('ppr'), courseId: 'ec234', date: addDays(examStart, 1), time: '10:00 AM - 12:00 PM', room: 'IInd Yr. CS Class Room' },
          { id: uid('ppr'), courseId: 'cs235', date: addDays(examStart, 2), time: '10:00 AM - 12:00 PM', room: 'IInd Yr. CS Class Room' },
          { id: uid('ppr'), courseId: 'cs236', date: addDays(examStart, 3), time: '10:00 AM - 12:00 PM', room: 'IInd Yr. CS Class Room' },
          { id: uid('ppr'), courseId: 'ee232', date: addDays(examStart, 4), time: '10:00 AM - 12:00 PM', room: 'IInd Yr. CS Class Room' }
        ]
      }
    ];

    const sharedWith = [
      {
        id: uid('shr'),
        name: 'Riya Sharma',
        rollNo: '25CS058',
        email: 'riya.25cs058@ctae.ac.in',
        permission: 'full',
        active: true,
        token: 'rsh-92k4'
      },
      {
        id: uid('shr'),
        name: 'Kabir Malhotra',
        rollNo: '25CS019',
        email: 'kabir.25cs019@ctae.ac.in',
        permission: 'overall',
        active: true,
        token: 'kml-48p7'
      }
    ];

    return {
      profile: {
        name: 'Aarav Kumar',
        rollNo: '25CS041',
        semester: 'IInd Yr. CSE',
        batch: 'A',
        targetPct: 75,
        countActivity: false
      },
      theme: 'light',
      courses,
      logs,
      examWeeks,
      shareSettings: {
        enabled: true,
        hideNotes: true,
        hideReasons: false,
        showExams: true
      },
      sharedWith
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return buildDefaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.courses)) return buildDefaultState();
      if (!parsed.profile.batch) parsed.profile.batch = 'A';
      if (typeof parsed.profile.countActivity !== 'boolean') parsed.profile.countActivity = false;
      return parsed;
    } catch {
      return buildDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not persist to localStorage:', err);
      showToast('Storage almost full — try a smaller timetable file');
    }
  }

  /* =========================================================
     Runtime State
     ========================================================= */
  let state = loadState();
  let activeView = 'dashboard';
  let selectedDate = toISODate(new Date());
  let calYear = new Date().getFullYear();
  let calMonth = new Date().getMonth();
  let chartFilter = 'all';
  let recentFilter = 'all';
  let subjectFilter = 'all';
  let ttBatchView = state.profile.batch || 'A';
  let pendingExamFile = null;
  let previewViewer = null;

  /* =========================================================
     Attendance Calculation Engine
     ========================================================= */
  function getExamWeekForDate(dateStr) {
    return state.examWeeks.find(ew => dateStr >= ew.startDate && dateStr <= ew.endDate) || null;
  }

  function isDateExcludedByExam(dateStr) {
    const ew = getExamWeekForDate(dateStr);
    return !!(ew && ew.excludeAttendance);
  }

  function countTotalExamDays() {
    const set = new Set();
    state.examWeeks.forEach(ew => {
      if (!ew.excludeAttendance) return;
      let cur = ew.startDate;
      let guard = 0;
      while (cur <= ew.endDate && guard < 180) {
        set.add(cur);
        cur = addDays(cur, 1);
        guard++;
      }
    });
    return set.size;
  }

  function computeStats(logs) {
    let present = 0;
    let absent = 0;
    let cancelled = 0;
    let holiday = 0;
    let examSkipped = 0;

    for (const log of logs) {
      if (isDateExcludedByExam(log.date) && (log.status === 'present' || log.status === 'absent')) {
        examSkipped++;
        continue;
      }
      if (log.status === 'present') present++;
      else if (log.status === 'absent') absent++;
      else if (log.status === 'cancelled') cancelled++;
      else if (log.status === 'holiday') holiday++;
    }

    const conducted = present + absent;
    const pct = conducted === 0 ? 100 : (present / conducted) * 100;
    return { present, absent, cancelled, holiday, examSkipped, conducted, pct };
  }

  function getCourseStats(courseId) {
    return computeStats(state.logs.filter(l => l.courseId === courseId));
  }

  function getOverallStats(typeFilter = null) {
    if (!typeFilter) {
      if (state.profile.countActivity) return computeStats(state.logs);
      const actIds = new Set(state.courses.filter(c => c.type === 'activity').map(c => c.id));
      return computeStats(state.logs.filter(l => !actIds.has(l.courseId)));
    }
    const ids = new Set(state.courses.filter(c => c.type === typeFilter).map(c => c.id));
    return computeStats(state.logs.filter(l => ids.has(l.courseId)));
  }

  function computeTargetAdvice(present, conducted, targetPct) {
    const t = targetPct / 100;
    if (conducted === 0) {
      return { status: 'safe', canSkip: 0, needAttend: 0, pct: 100, msg: 'No counted classes yet.' };
    }
    const pct = (present / conducted) * 100;
    const eps = 1e-9;

    if (present / conducted + eps >= t) {
      const canSkip = Math.max(0, Math.floor((present - t * conducted + eps) / t));
      const newPct = (present / (conducted + canSkip)) * 100;
      const msg = canSkip === 0
        ? `Right on the edge! Don't miss the next class to stay ≥ ${targetPct}%.`
        : `You can safely miss ${canSkip} more ${canSkip === 1 ? 'class' : 'classes'} (drops to ${newPct.toFixed(1)}%).`;
      const status = pct < targetPct + 3 ? 'warning' : 'safe';
      return { status, canSkip, needAttend: 0, pct, newPct, msg };
    } else {
      const needAttend = t >= 1 ? 999 : Math.max(1, Math.ceil((t * conducted - present - eps) / (1 - t)));
      const newPct = ((present + needAttend) / (conducted + needAttend)) * 100;
      const msg = `Attend the next ${needAttend} consecutive ${needAttend === 1 ? 'class' : 'classes'} to reach ${newPct.toFixed(1)}%.`;
      const status = pct >= targetPct - 5 ? 'warning' : 'danger';
      return { status, canSkip: 0, needAttend, pct, newPct, msg };
    }
  }

  function getStatusMeta(pct, conducted) {
    const t = state.profile.targetPct;
    if (conducted === 0) return { key: 'safe', label: 'No Data', color: 'var(--text-3)' };
    if (pct + 1e-9 >= t) return { key: 'safe', label: 'Safe', color: 'var(--present)' };
    if (pct >= t - 5) return { key: 'warning', label: 'At Risk', color: 'var(--warning)' };
    return { key: 'danger', label: 'Low', color: 'var(--absent)' };
  }

  function getCourseById(id) {
    return state.courses.find(c => c.id === id) || null;
  }

  function findSlotLog(date, courseId, slotKey) {
    return state.logs.find(l => l.date === date && !l.extra && l.courseId === courseId && (l.slotKey === slotKey || (!l.slotKey && !slotKey)))
      || state.logs.find(l => l.date === date && !l.extra && l.courseId === courseId && !l.slotKey);
  }

  /* =========================================================
     Theme & Navigation
     ========================================================= */
  function applyTheme() {
    const theme = state.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    $('#themeIconMoon').classList.toggle('hidden', theme === 'dark');
    $('#themeIconSun').classList.toggle('hidden', theme !== 'dark');
  }

  const VIEW_META = {
    dashboard: { title: 'Dashboard', sub: 'IInd Yr. CSE (CTAE) — Class & lab attendance snapshot' },
    mark: { title: 'Mark Attendance', sub: 'Auto-loaded from your daily timetable & lab batch' },
    timetable: { title: 'Weekly Timetable', sub: 'Official No./CTAE/CSE/2026/1548 • w.e.f. 14/07/2026' },
    subjects: { title: 'Subjects & Labs', sub: '6 subjects (incl. BS231 tutorial), 4 labs & Saturday activity' },
    exams: { title: 'Exam Week', sub: 'Upload exam timetables and mark exam week dates separately' },
    calculator: { title: 'Attendance Calculator', sub: 'Calculate safe bunks, recovery classes & what-if scenarios' },
    share: { title: 'Share Access', sub: 'Give selective read-only visibility to trusted classmates' }
  };

  function switchView(viewName) {
    if (previewViewer) {
      const allowed = previewViewer.permission === 'overall'
        ? ['dashboard', 'timetable', ...(state.shareSettings.showExams ? ['exams'] : [])]
        : ['dashboard', 'timetable', 'subjects', ...(state.shareSettings.showExams ? ['exams'] : [])];
      if (!allowed.includes(viewName)) viewName = 'dashboard';
    }

    activeView = viewName;
    $$('.view').forEach(v => v.classList.remove('active'));
    const target = $(`#view-${viewName}`);
    if (target) target.classList.add('active');

    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === viewName));

    const meta = VIEW_META[viewName] || VIEW_META.dashboard;
    $('#pageTitle').textContent = meta.title;
    $('#pageSubtitle').textContent = previewViewer
      ? `Read-only view for ${previewViewer.name} (${previewViewer.rollNo})`
      : meta.sub;

    closeSidebar();
    renderActiveView();
  }

  function openSidebar() {
    $('#sidebar').classList.add('open');
    $('#sidebarOverlay').classList.remove('hidden');
  }
  function closeSidebar() {
    $('#sidebar').classList.remove('open');
    $('#sidebarOverlay').classList.add('hidden');
  }

  function updateChrome() {
    $('#profileAvatar').textContent = getInitials(state.profile.name);
    $('#profileName').textContent = state.profile.name;
    $('#profileSub').textContent = `${state.profile.semester} • Batch ${state.profile.batch} • ${state.profile.rollNo}`;
    $('#topbarTargetVal').textContent = `${state.profile.targetPct}%`;
    $('#chartTargetText').textContent = `${state.profile.targetPct}%`;
    $('#tblTargetText').textContent = `${state.profile.targetPct}%`;

    $$('#topbarBatchToggle .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.batch === state.profile.batch));

    $('#navSubjectCount').textContent = state.courses.length;
    $('#navExamCount').textContent = state.examWeeks.length;
    $('#navShareCount').textContent = state.sharedWith.filter(s => s.active).length;

    const today = toISODate(new Date());
    const activeExam = getExamWeekForDate(today);
    $('#examStatusPill').classList.toggle('hidden', !activeExam);
    if (activeExam) {
      $('#examStatusPill').textContent = `${activeExam.type} Active`;
    }
    const notifDot = $('#notifExamDot');
    if (notifDot) notifDot.classList.toggle('hidden', state.examWeeks.length === 0);

    $$('.nav-item').forEach(btn => {
      const v = btn.dataset.view;
      if (!previewViewer) {
        if (btn.dataset.ownerOnly !== 'true') btn.classList.remove('hidden');
        return;
      }
      if (v === 'subjects') btn.classList.toggle('hidden', previewViewer.permission === 'overall');
      if (v === 'exams') btn.classList.toggle('hidden', !state.shareSettings.showExams);
    });
  }

  function renderActiveView() {
    updateChrome();
    switch (activeView) {
      case 'dashboard': renderDashboard(); break;
      case 'mark': renderMarkView(); break;
      case 'timetable': renderTimetableView(); break;
      case 'subjects': renderSubjectsView(); break;
      case 'exams': renderExamsView(); break;
      case 'calculator': renderCalculatorView(); break;
      case 'share': renderShareView(); break;
    }
  }

  /* =========================================================
     1. DASHBOARD VIEW — Reference Emerald SaaS Architecture
     ========================================================= */
  function renderDashboard() {
    const target = state.profile.targetPct;
    const overall = getOverallStats();
    const theory = getOverallStats('subject');
    const lab = getOverallStats('lab');
    const advice = computeTargetAdvice(overall.present, overall.conducted, target);
    const meta = getStatusMeta(overall.pct, overall.conducted);

    // Card 1: Emerald Hero KPI
    const pctNumEl = $('#overallPctNum');
    if (pctNumEl) pctNumEl.textContent = overall.conducted === 0 ? '—' : overall.pct.toFixed(1);

    const badge = $('#overallStatusBadge');
    badge.className = `kpi-trend-pill ${meta.key === 'warning' ? 'is-warning' : meta.key === 'danger' ? 'is-danger' : ''}`;
    const trendArrow = meta.key === 'safe' ? '↗' : meta.key === 'warning' ? '→' : '↘';
    badge.textContent = `${trendArrow} ${meta.label}`;
    $('#overallFraction').textContent = `${overall.present} / ${overall.conducted} counted (Batch ${state.profile.batch})`;

    // Insight line under chart headline
    $('#overallInsight').textContent = advice.msg;

    // Card 2: Theory Subjects KPI
    const tMeta = getStatusMeta(theory.pct, theory.conducted);
    const subjCount = state.courses.filter(c => c.type === 'subject').length;
    $('#theoryPct').textContent = theory.conducted === 0 ? '—' : `${theory.pct.toFixed(1)}%`;
    $('#theoryFrac').textContent = `${theory.present}/${theory.conducted}`;
    $('#theoryBar').style.width = `${Math.min(100, theory.pct)}%`;
    $('#theoryBar').style.background = tMeta.color;
    const tTag = $('#theoryTag');
    if (tTag) {
      const tDiff = theory.pct - target;
      tTag.textContent = theory.conducted === 0 ? `${subjCount} Courses` : `${tDiff >= 0 ? '↗ +' : '↘ '}${tDiff.toFixed(1)}% vs target`;
      tTag.style.color = tDiff >= 0 ? 'var(--primary-text)' : 'var(--absent-text)';
    }

    // Card 3: Practical Labs KPI
    const lMeta = getStatusMeta(lab.pct, lab.conducted);
    const labCount = state.courses.filter(c => c.type === 'lab').length;
    $('#labPct').textContent = lab.conducted === 0 ? '—' : `${lab.pct.toFixed(1)}%`;
    $('#labFrac').textContent = `${lab.present}/${lab.conducted}`;
    $('#labBar').style.width = `${Math.min(100, lab.pct)}%`;
    $('#labBar').style.background = lMeta.color;
    const lTag = $('#labTag');
    if (lTag) lTag.textContent = lab.conducted === 0 ? `${labCount} Labs` : `${labCount} Labs • ${lMeta.label}`;
    const lDot = $('#labStatusDot');
    if (lDot) lDot.style.background = lMeta.color;

    // Card 4: Excluded Days KPI
    const hideReasons = previewViewer && state.shareSettings.hideReasons;
    const examDays = countTotalExamDays();
    const exclTotal = hideReasons ? examDays : (overall.cancelled + overall.holiday + examDays);
    const exclTotalEl = $('#exclTotal');
    if (exclTotalEl) exclTotalEl.textContent = hideReasons ? '—' : exclTotal;
    $('#exclCancelled').textContent = hideReasons ? '—' : overall.cancelled;
    $('#exclHoliday').textContent = hideReasons ? '—' : overall.holiday;
    $('#exclExamDays').textContent = examDays;

    // Status Overview 4 Sub-cards + Stacked Bar
    $('#sumPresent').textContent = overall.present;
    $('#sumAbsent').textContent = overall.absent;
    $('#sumCancelled').textContent = hideReasons ? '—' : overall.cancelled;
    $('#sumHoliday').textContent = hideReasons ? '—' : overall.holiday;
    $('#legendCancelled').classList.toggle('hidden', hideReasons);
    $('#legendHoliday').classList.toggle('hidden', hideReasons);

    const statusSegments = [
      { key: 'present', label: 'Present', count: overall.present, color: 'var(--present)' },
      ...(!hideReasons ? [
        { key: 'cancelled', label: 'Cancelled', count: overall.cancelled, color: 'var(--cancelled)' },
        { key: 'holiday', label: 'Holiday', count: overall.holiday, color: 'var(--holiday)' }
      ] : []),
      { key: 'absent', label: 'Absent', count: overall.absent, color: 'var(--absent)' }
    ];
    const totalSessions = statusSegments.reduce((s, x) => s + x.count, 0);
    const descEl = $('#statusOverviewDesc');
    if (descEl) descEl.textContent = `Live status across ${totalSessions} logged ${totalSessions === 1 ? 'session' : 'sessions'}`;

    const stackedBar = $('#statusStackedBar');
    const stackedLegend = $('#statusStackedLegend');
    if (stackedBar && stackedLegend) {
      if (totalSessions === 0) {
        stackedBar.innerHTML = `<div class="stacked-seg" style="width:100%;background:var(--surface-3)"></div>`;
        stackedLegend.innerHTML = `<span>No sessions logged yet</span>`;
      } else {
        stackedBar.innerHTML = statusSegments
          .filter(seg => seg.count > 0)
          .map(seg => `<div class="stacked-seg" style="width:${((seg.count / totalSessions) * 100).toFixed(2)}%;background:${seg.color}" title="${seg.label}: ${seg.count} (${Math.round((seg.count / totalSessions) * 100)}%)"></div>`)
          .join('');
        stackedLegend.innerHTML = statusSegments
          .map(seg => `<span><i class="dot" style="background:${seg.color}"></i>${seg.label} ${Math.round((seg.count / totalSessions) * 100)}%</span>`)
          .join('');
      }
    }

    // Exam Week Banner
    const showExamBanner = (!previewViewer || state.shareSettings.showExams) && state.examWeeks.length > 0;
    const dashBanner = $('#dashExamBanner');
    if (showExamBanner) {
      const today = toISODate(new Date());
      const upcoming = state.examWeeks
        .filter(ew => ew.endDate >= today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
      if (upcoming) {
        const isNow = today >= upcoming.startDate && today <= upcoming.endDate;
        const diffDays = Math.round((parseISODate(upcoming.startDate) - parseISODate(today)) / 86400000);
        dashBanner.classList.remove('hidden');
        dashBanner.innerHTML = `
          <div class="banner-left">
            <span class="banner-icon">📅</span>
            <div>
              <div class="banner-title">${escapeHtml(upcoming.title)} (${escapeHtml(upcoming.type)}) ${isNow ? '— Active Now' : `— Starts in ${diffDays} day${diffDays === 1 ? '' : 's'}`}</div>
              <div class="banner-sub">${formatPrettyDate(upcoming.startDate, false)} to ${formatPrettyDate(upcoming.endDate, false)} • ${upcoming.excludeAttendance ? 'Regular attendance paused' : 'Tracked normally'} • ${upcoming.papers.length} paper(s) added</div>
            </div>
          </div>
          <button class="btn btn-sm btn-outline" data-goto="exams">View Exam Week →</button>
        `;
      } else {
        dashBanner.classList.add('hidden');
      }
    } else {
      dashBanner.classList.add('hidden');
    }

    const restricted = previewViewer && previewViewer.permission === 'overall';
    const wsGrid = $('#dashWorkspaceGrid');
    if (wsGrid) wsGrid.classList.toggle('hidden', restricted);
    $('#overallOnlyNotice').classList.toggle('hidden', !restricted);
    if (restricted) return;

    // Vertical Bar Chart ("Attendance Overview")
    const chartTabAll = $('#chartFilterTabs .seg-btn[data-filter="all"]');
    const chartCoursesBase = state.courses.filter(c => c.type !== 'activity' || state.profile.countActivity);
    if (chartTabAll) chartTabAll.textContent = `All (${chartCoursesBase.length})`;
    const chartCourses = chartFilter === 'all'
      ? chartCoursesBase
      : state.courses.filter(c => c.type === chartFilter);

    const filterStats = chartFilter === 'all' ? overall : chartFilter === 'subject' ? theory : lab;
    const headVal = $('#chartHeadlineVal');
    const headDelta = $('#chartHeadlineDelta');
    if (headVal) headVal.textContent = filterStats.conducted === 0 ? '—' : `${filterStats.pct.toFixed(1)}%`;
    if (headDelta) {
      if (filterStats.conducted === 0) {
        headDelta.textContent = `Target: ${target}%`;
        headDelta.classList.remove('is-down');
      } else {
        const diff = filterStats.pct - target;
        headDelta.textContent = `${diff >= 0 ? '▲ +' : '▼ '}${diff.toFixed(1)}% vs ${target}% target`;
        headDelta.classList.toggle('is-down', diff < 0);
      }
    }

    const enriched = chartCourses.map(c => ({ c, st: getCourseStats(c.id) }));
    const peakPct = Math.max(0, ...enriched.map(x => x.st.conducted > 0 ? x.st.pct : 0));
    const peakIdx = peakPct > 0 ? enriched.findIndex(x => x.st.conducted > 0 && Math.abs(x.st.pct - peakPct) < 1e-6) : -1;

    $('#breakdownChart').innerHTML = `
      <div class="vchart-plot">
        <div class="vchart-target-line" style="bottom:${Math.min(100, Math.max(0, target))}%">
          <span class="vchart-target-tag">Target ${target}%</span>
        </div>
        ${enriched.map(({ c, st }, idx) => {
          const pctVal = st.conducted === 0 ? 0 : st.pct;
          const isPeak = idx === peakIdx;
          const cm = getStatusMeta(st.pct, st.conducted);
          const barCls = st.conducted === 0
            ? 'is-empty'
            : isPeak
              ? 'is-peak'
              : cm.key === 'danger'
                ? 'is-danger'
                : cm.key === 'warning'
                  ? 'is-warning'
                  : '';
          const h = st.conducted === 0 ? 6 : Math.max(8, pctVal);
          return `
            <div class="vchart-col ${isPeak ? 'is-peak' : ''}" data-goto="subjects" title="${escapeHtml(c.code)} — ${escapeHtml(c.name)}: ${st.present}/${st.conducted} (${st.conducted === 0 ? 'No data' : pctVal.toFixed(1) + '%'})">
              <div class="vchart-bar-wrap">
                <div class="vchart-bar ${barCls}" style="height:${h.toFixed(1)}%">
                  <span class="vchart-tooltip">${st.conducted === 0 ? '—' : Math.round(pctVal) + '%'}</span>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
      <div class="vchart-labels">
        ${enriched.map(({ c }, idx) => {
          const labelName = c.name || c.code;
          return `<div class="vchart-label ${idx === peakIdx ? 'is-peak' : ''}" title="${escapeHtml(c.code)} — ${escapeHtml(c.name)}">${escapeHtml(labelName)}</div>`;
        }).join('')}
      </div>
    `;

    // Today's Schedule Feed (grouped into Lectures & Tutorials vs Labs & Activities)
    if (!previewViewer) {
      const today = toISODate(new Date());
      $('#todayDateLabel').textContent = `${formatPrettyDate(today)} • Batch ${state.profile.batch}`;
      const todayExam = getExamWeekForDate(today);
      const todaySlots = getScheduledSlotsForDate(today, state.profile.batch);

      if (todayExam && todayExam.excludeAttendance) {
        $('#todayQuickList').innerHTML = `
          <div class="empty-state">
            <div class="empty-icon">📝</div>
            <h3>Exam Week Active</h3>
            <p>${escapeHtml(todayExam.title)} is active today. Regular attendance is paused.</p>
          </div>`;
      } else if (todaySlots.length === 0) {
        $('#todayQuickList').innerHTML = `
          <div class="empty-state">
            <div class="empty-icon">😎</div>
            <h3>No Classes Today</h3>
            <p>Sunday is off according to your IInd Yr. CSE timetable.</p>
          </div>`;
      } else {
        const badgePalette = ['#166a45', '#2573d8', '#373f3b', '#d99e1f'];
        const renderScheduleGroup = (title, slots, colorOffset) => {
          if (slots.length === 0) return '';
          const statusWord = { present: 'Present', absent: 'Absent', cancelled: 'Cancelled', holiday: 'Holiday' };
          return `
            <div>
              <div class="schedule-group-title">${title}</div>
              <div class="schedule-group-list">
                ${slots.map((sl, i) => {
                  const c = getCourseById(sl.courseId);
                  if (!c) return '';
                  const rec = findSlotLog(today, sl.courseId, sl.slotKey);
                  const s = rec?.status || '';
                  const bg = badgePalette[(i + colorOffset) % badgePalette.length];
                  const initials = (c.code || 'CL').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase();
                  const kindTag = sl.kind === 'lab' ? 'Lab' : sl.kind === 'tutorial' ? 'Tutorial' : sl.kind === 'activity' ? 'Activity' : 'Lecture';
                  return `
                    <div class="schedule-item">
                      <div class="schedule-badge" style="background:${bg}">${escapeHtml(initials)}</div>
                      <div class="schedule-meta">
                        <div class="schedule-name" title="${escapeHtml(c.name)}">${escapeHtml(c.code)}${sl.kind === 'tutorial' ? ' (T)' : ''} — ${escapeHtml(c.name)}</div>
                        <div class="schedule-sub">${escapeHtml(sl.timeLabel)} • ${kindTag}</div>
                      </div>
                      <div class="schedule-right">
                        <span class="schedule-status-text st-${s || 'none'}">${s ? statusWord[s] : 'Pending'}</span>
                        <div class="status-btns">
                          ${['present', 'absent', 'cancelled', 'holiday'].map(st => {
                            const lbl = st === 'present' ? 'P' : st === 'absent' ? 'A' : st === 'cancelled' ? 'T' : 'H';
                            const titleTxt = st === 'present' ? 'Present' : st === 'absent' ? 'Absent' : st === 'cancelled' ? 'Teacher Absent' : 'Holiday';
                            return `<button class="st-btn ${s === st ? `active-${st}` : ''}" data-quick-date="${today}" data-quick-course="${c.id}" data-quick-slot="${sl.slotKey}" data-quick-time="${sl.timeLabel}" data-quick-kind="${sl.kind}" data-quick-status="${st}" title="${titleTxt}">${lbl}</button>`;
                          }).join('')}
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        };
        const lectureSlots = todaySlots.filter(sl => sl.kind === 'lecture' || sl.kind === 'tutorial');
        const labSlots = todaySlots.filter(sl => sl.kind === 'lab' || sl.kind === 'activity');
        $('#todayQuickList').innerHTML =
          renderScheduleGroup('Lectures & Tutorials', lectureSlots, 0) +
          renderScheduleGroup('Labs & Activities', labSlots, 2);
      }
    }

    // Subject Health Progress List (mirrors "Housekeeping status")
    const healthCourses = state.courses
      .filter(c => c.type !== 'activity' || state.profile.countActivity)
      .map(c => ({ course: c, st: getCourseStats(c.id) }))
      .filter(item => item.st.conducted > 0)
      .sort((a, b) => a.st.pct - b.st.pct)
      .slice(0, 4);

    if (healthCourses.length === 0) {
      $('#attentionList').innerHTML = `<div class="empty-state"><p>Mark attendance to see subject health bars.</p></div>`;
    } else {
      const icons = {
        danger: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
        warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
        safe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`
      };
      $('#attentionList').innerHTML = healthCourses.map(({ course, st }) => {
        const cm = getStatusMeta(st.pct, st.conducted);
        const iconCls = cm.key === 'danger' ? 'health-icon-danger' : cm.key === 'warning' ? 'health-icon-warning' : 'health-icon-safe';
        const adv = computeTargetAdvice(st.present, st.conducted, target);
        return `
          <div class="health-item" title="${escapeHtml(adv.msg)}">
            <div class="health-icon ${iconCls}">${icons[cm.key] || icons.safe}</div>
            <div class="health-body">
              <div class="health-label-row">
                <span class="health-name">${escapeHtml(course.code)} — ${escapeHtml(course.name)}</span>
                <span class="health-val" style="color:${cm.color}">${st.pct.toFixed(0)}%</span>
              </div>
              <div class="health-track">
                <div class="health-fill" style="width:${Math.min(100, st.pct).toFixed(1)}%;background:${cm.color}"></div>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    // Recent Attendance Logs Table (mirrors "Recent Reservations")
    const hideNotes = previewViewer && state.shareSettings.hideNotes;
    if (hideReasons && (recentFilter === 'cancelled' || recentFilter === 'holiday')) {
      recentFilter = 'all';
    }
    const filterLabels = { all: 'All Logs', present: 'Present', absent: 'Absent', cancelled: 'Cancelled', holiday: 'Holiday' };
    const filterBtnEl = $('#recentFilterBtn');
    const filterLblEl = $('#recentFilterLabel');
    if (filterBtnEl) {
      const isFiltered = recentFilter !== 'all';
      filterBtnEl.classList.toggle('is-filtered', isFiltered);
      filterBtnEl.title = `Filter: ${filterLabels[recentFilter] || 'All Logs'}`;
    }
    if (filterLblEl) {
      filterLblEl.textContent = filterLabels[recentFilter] || '';
      filterLblEl.classList.toggle('hidden', recentFilter === 'all');
    }
    $$('#recentFilterMenu [data-recent-filter]').forEach(opt => {
      const isActive = opt.dataset.recentFilter === recentFilter;
      opt.classList.toggle('active', isActive);
      opt.setAttribute('aria-checked', String(isActive));
      if (opt.dataset.reasonFilter === 'true') {
        opt.classList.toggle('hidden', hideReasons);
      }
    });

    const recentAll = [...state.logs]
      .filter(l => !(hideReasons && (l.status === 'cancelled' || l.status === 'holiday')))
      .filter(l => recentFilter === 'all' ? true : l.status === recentFilter)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
      .slice(0, 6);

    if (recentAll.length === 0) {
      $('#recentLogsList').innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-3);">No matching logs${recentFilter !== 'all' ? ` for "${recentFilter}"` : ''}.</td></tr>`;
    } else {
      const badgeCls = { present: 'badge-safe', absent: 'badge-danger', cancelled: 'badge-cancelled', holiday: 'badge-holiday' };
      const labelTxt = { present: 'Present', absent: 'Absent', cancelled: 'Cancelled', holiday: 'Holiday' };
      const avPalette = ['#166a45', '#2573d8', '#d99e1f', '#373f3b'];
      $('#recentLogsList').innerHTML = recentAll.map((l, i) => {
        const c = getCourseById(l.courseId);
        const initials = (c?.code || 'CL').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase();
        const typeTxt = l.extra ? 'Extra' : l.kind === 'lab' ? 'Lab' : l.kind === 'tutorial' ? 'Tutorial' : l.kind === 'activity' ? 'Activity' : 'Lecture';
        return `
          <tr>
            <td>
              <div class="table-entity">
                <div class="table-avatar" style="background:${avPalette[i % avPalette.length]}">${escapeHtml(initials)}</div>
                <div>
                  <div class="table-entity-name">${escapeHtml(c?.name || c?.code || 'Course')}</div>
                  <div class="table-entity-sub">${escapeHtml(c?.code || '')}${!hideNotes && l.note ? ` • ${escapeHtml(l.note)}` : ''}</div>
                </div>
              </div>
            </td>
            <td style="white-space:nowrap;color:var(--text-2);font-size:12px;">${escapeHtml(l.timeLabel || '—')}</td>
            <td style="white-space:nowrap;font-size:12px;">${formatPrettyDate(l.date, false)}</td>
            <td style="font-size:12px;color:var(--text-2);">${typeTxt}</td>
            <td><span class="badge ${badgeCls[l.status]}">${labelTxt[l.status]}</span></td>
          </tr>
        `;
      }).join('');
    }
  }

  /* =========================================================
     2. MARK ATTENDANCE VIEW (Timetable-Aware)
     ========================================================= */
  function setSlotLog(date, courseId, slotKey, timeLabel, kind, status, noteOverride = undefined) {
    const idx = state.logs.findIndex(l => l.date === date && !l.extra && l.courseId === courseId && (l.slotKey === slotKey || (!l.slotKey && !slotKey)));
    if (!status) {
      if (idx !== -1) state.logs.splice(idx, 1);
      saveState();
      return;
    }
    if (idx !== -1) {
      if (noteOverride === undefined && state.logs[idx].status === status) {
        state.logs.splice(idx, 1);
      } else {
        state.logs[idx].status = status;
        state.logs[idx].slotKey = slotKey;
        state.logs[idx].timeLabel = timeLabel;
        state.logs[idx].kind = kind;
        if (noteOverride !== undefined) state.logs[idx].note = noteOverride;
      }
    } else {
      state.logs.push({
        id: uid('log'),
        date,
        courseId,
        slotKey,
        timeLabel,
        kind,
        status,
        note: noteOverride || '',
        extra: false
      });
    }
    saveState();
  }

  function renderScheduledRow(sl) {
    const c = getCourseById(sl.courseId);
    if (!c) return '';
    const rec = findSlotLog(selectedDate, sl.courseId, sl.slotKey);
    const st = getCourseStats(c.id);
    const cm = getStatusMeta(st.pct, st.conducted);
    const s = rec?.status || '';
    const kindBadge = sl.kind === 'lab'
      ? `<span class="badge badge-safe">2-Hr Lab • Batch ${sl.batch}</span>`
      : sl.kind === 'tutorial'
        ? `<span class="badge badge-warning">Tutorial (T)</span>`
        : sl.kind === 'activity'
          ? `<span class="badge badge-holiday">Co-curricular</span>`
          : `<span class="badge badge-primary">Lecture</span>`;

    return `
      <div class="mark-row">
        <div class="mark-row-info">
          <div class="mark-row-title">
            <span class="slot-time-pill">${escapeHtml(sl.timeLabel)}</span>
            <i class="chart-type-dot" style="background:${c.color}"></i>
            <span>${escapeHtml(c.code)} — ${escapeHtml(c.name)}</span>
            ${kindBadge}
            <span class="badge badge-${cm.key}">${st.conducted === 0 ? '—' : st.pct.toFixed(1) + '%'}</span>
          </div>
          <div class="mark-row-stats">Faculty: ${escapeHtml(c.instructor || '—')} • P: ${st.present} • A: ${st.absent} • Cancelled: ${st.cancelled} • Holiday: ${st.holiday}</div>
        </div>
        <div class="status-btns">
          ${[
            { k: 'present', l: 'P', t: 'Present' },
            { k: 'absent', l: 'A', t: 'Absent (I skipped)' },
            { k: 'cancelled', l: 'T', t: 'Teacher Absent / Cancelled' },
            { k: 'holiday', l: 'H', t: 'Holiday' }
          ].map(opt => `<button class="st-btn ${s === opt.k ? `active-${opt.k}` : ''}" data-mark-course="${c.id}" data-mark-slot="${sl.slotKey}" data-mark-time="${sl.timeLabel}" data-mark-kind="${sl.kind}" data-mark-status="${opt.k}" title="${opt.t}">${opt.l}</button>`).join('')}
        </div>
        ${rec ? `
          <div class="mark-row-note">
            <input class="note-input" type="text" placeholder="Optional note (e.g., Faculty on leave, medical, festival...)" value="${escapeHtml(rec.note || '')}" data-note-log="${rec.id}" />
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderMarkView() {
    $('#markDateInput').value = selectedDate;
    $('#markDatePretty').textContent = `${formatPrettyDate(selectedDate)} • Batch ${state.profile.batch}`;

    const ew = getExamWeekForDate(selectedDate);
    const alertBox = $('#markExamAlert');
    if (ew) {
      const papersToday = ew.papers.filter(p => p.date === selectedDate);
      const papersText = papersToday.length > 0
        ? ` Scheduled today: ${papersToday.map(p => `${getCourseById(p.courseId)?.code || 'Paper'} (${p.time})`).join(', ')}.`
        : '';
      alertBox.classList.remove('hidden');
      alertBox.innerHTML = `
        <div class="banner-left">
          <span class="banner-icon">🟠</span>
          <div>
            <div class="banner-title">Exam Week: ${escapeHtml(ew.title)} (${escapeHtml(ew.type)})</div>
            <div class="banner-sub">${ew.excludeAttendance ? 'Regular attendance logged on this day is paused & excluded from %.' : 'Marked as exam week.'}${escapeHtml(papersText)}</div>
          </div>
        </div>
        <button class="btn btn-sm btn-outline" data-goto="exams">Manage Exams</button>
      `;
    } else {
      alertBox.classList.add('hidden');
    }

    const dayName = parseISODate(selectedDate).toLocaleDateString('en-IN', { weekday: 'long' });
    const slots = getScheduledSlotsForDate(selectedDate, state.profile.batch);
    $('#markScheduledHeading').textContent = `${dayName} Schedule — Batch ${state.profile.batch} (${slots.length} ${slots.length === 1 ? 'Slot' : 'Slots'})`;

    if (slots.length === 0) {
      $('#markScheduledList').innerHTML = `
        <div class="card" style="background:var(--surface-2);text-align:center;padding:28px;">
          <div style="font-size:28px;margin-bottom:6px;">🎉</div>
          <strong>No Regular Classes Scheduled on ${dayName}</strong>
          <p class="muted" style="margin-top:4px;">Need to record a makeup / extra class? Use the button below.</p>
        </div>
      `;
    } else {
      $('#markScheduledList').innerHTML = slots.map(renderScheduledRow).join('');
    }

    // Extra classes on this date
    const extras = state.logs.filter(l => l.date === selectedDate && l.extra);
    const badgeCls = { present: 'badge-safe', absent: 'badge-danger', cancelled: 'badge-cancelled', holiday: 'badge-holiday' };
    const labelTxt = { present: 'Present', absent: 'Absent', cancelled: 'Teacher Absent', holiday: 'Holiday' };
    $('#extraClassesList').innerHTML = extras.map(l => {
      const c = getCourseById(l.courseId);
      return `
        <div class="recent-row">
          <div class="att-row-left">
            <div class="att-name">${escapeHtml(c?.code || 'Course')} — ${escapeHtml(c?.name || '')} <span class="badge badge-primary">Extra / Makeup</span></div>
            <div class="att-sub">${escapeHtml(l.note || 'Extra session')}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="badge ${badgeCls[l.status]}">${labelTxt[l.status]}</span>
            <button class="btn btn-xs btn-danger-ghost" data-del-log="${l.id}">Remove</button>
          </div>
        </div>
      `;
    }).join('');

    renderCalendar();
  }

  function renderCalendar() {
    const first = new Date(calYear, calMonth, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const today = toISODate(new Date());

    $('#calMonthTitle').textContent = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    let html = '';
    for (let i = 0; i < startDow; i++) {
      html += `<div class="cal-day empty"></div>`;
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayLogs = state.logs.filter(l => l.date === iso);
      const isExam = !!getExamWeekForDate(iso);
      const hasAbsent = dayLogs.some(l => l.status === 'absent');
      const hasPresent = dayLogs.some(l => l.status === 'present');
      const allHoliday = dayLogs.length > 0 && dayLogs.every(l => l.status === 'holiday');
      const allCancelled = dayLogs.length > 0 && dayLogs.every(l => l.status === 'cancelled');

      const classes = ['cal-day'];
      if (iso === today) classes.push('is-today');
      if (iso === selectedDate) classes.push('is-selected');
      if (isExam) classes.push('is-exam');
      else if (allHoliday) classes.push('is-holiday');
      else if (allCancelled) classes.push('is-cancelled');

      let dots = '';
      if (hasPresent) dots += `<i style="background:var(--present)"></i>`;
      if (hasAbsent) dots += `<i style="background:var(--absent)"></i>`;
      if (dayLogs.some(l => l.status === 'cancelled')) dots += `<i style="background:var(--cancelled)"></i>`;
      if (dayLogs.some(l => l.status === 'holiday')) dots += `<i style="background:var(--holiday)"></i>`;
      if (isExam && !dots) dots += `<i style="background:var(--exam)"></i>`;

      html += `<button class="${classes.join(' ')}" data-cal-date="${iso}" title="${formatPrettyDate(iso)}"><span>${d}</span><span class="cal-dots">${dots}</span></button>`;
    }
    $('#calGrid').innerHTML = html;
  }

  /* =========================================================
     2B. WEEKLY TIMETABLE VIEW (Exact CTAE/CSE/2026/1548 Grid)
     ========================================================= */
  function renderTimetableView() {
    $$('#ttBatchTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.ttBatch === ttBatchView));

    const todayDow = new Date().getDay();
    const thead = `
      <thead>
        <tr>
          <th>Day</th>
          <th>9–10</th>
          <th>10–11</th>
          <th>11–12</th>
          <th>12–1</th>
          <th>1–2</th>
          <th>2–3</th>
          <th>3–4</th>
          <th>4–5</th>
        </tr>
      </thead>
    `;

    const rowsHtml = TIMETABLE_DAYS.map((dayObj, rowIdx) => {
      const cells = WEEKLY_TIMETABLE[dayObj.dayIndex];
      const beforeLunch = cells.filter(s => s.start < '13:00');
      const afterLunch = cells.filter(s => s.start >= '14:00');

      const renderCell = slot => {
        if (slot.entries.length === 0) {
          return `<td colspan="${slot.colSpan}" class="tt-empty-cell">—</td>`;
        }
        const slotsHtml = slot.entries.map(entry => {
          const c = getCourseById(entry.courseId);
          const muted = ttBatchView !== 'both' && entry.batch !== 'all' && entry.batch !== ttBatchView;
          const kindCls = entry.kind === 'lab'
            ? 'tt-slot-lab'
            : entry.kind === 'tutorial'
              ? 'tt-slot-tutorial'
              : entry.kind === 'activity'
                ? 'tt-slot-activity'
                : '';
          const displayCode = entry.kind === 'lab'
            ? `${(c?.code || '').replace(' (P)', '')} (${entry.batch})`
            : entry.kind === 'tutorial'
              ? `${c?.code || 'BS231'}(T)`
              : entry.kind === 'activity'
                ? 'NCC / NSS / NSO / YOGA / Scout'
                : (c?.code || '');
          const shortTitle = entry.kind === 'activity' ? '2–4 PM Activity' : (c?.name || '');

          return `
            <button class="tt-slot ${kindCls} ${muted ? 'tt-slot-muted' : ''}"
              data-tt-day="${dayObj.dayIndex}"
              title="Click to mark ${dayObj.name}'s attendance (${slot.label})">
              <span class="tt-slot-code">${escapeHtml(displayCode)}</span>
              <span class="tt-slot-name">${escapeHtml(shortTitle)}</span>
            </button>
          `;
        }).join('');

        return `<td colspan="${slot.colSpan}"><div class="tt-slot-stack">${slotsHtml}</div></td>`;
      };

      const lunchCell = rowIdx === 0
        ? `<td rowspan="${TIMETABLE_DAYS.length}" class="tt-lunch-cell">LUNCH</td>`
        : '';

      return `
        <tr>
          <td class="tt-day-cell ${todayDow === dayObj.dayIndex ? 'is-today-row' : ''}">${dayObj.name}${todayDow === dayObj.dayIndex ? ' •' : ''}</td>
          ${beforeLunch.map(renderCell).join('')}
          ${lunchCell}
          ${afterLunch.map(renderCell).join('')}
        </tr>
      `;
    }).join('');

    $('#weeklyTimetableTable').innerHTML = thead + `<tbody>${rowsHtml}</tbody>`;

    // Official Course Legend Table
    $('#ttLegendBody').innerHTML = OFFICIAL_LEGEND.map(item => {
      const c = getCourseById(item.courseId);
      const st = getCourseStats(item.courseId);
      const cm = getStatusMeta(st.pct, st.conducted);
      return `
        <tr>
          <td><strong>${escapeHtml(item.code)}</strong></td>
          <td>${escapeHtml(c?.name || item.title)}</td>
          <td><span class="badge badge-neutral">${escapeHtml(item.lpt)}</span></td>
          <td>${escapeHtml(c?.instructor || item.faculty)}</td>
          <td><strong style="color:${cm.color}">${st.conducted === 0 ? '—' : st.pct.toFixed(1) + '%'}</strong></td>
        </tr>
      `;
    }).join('');
  }

  /* =========================================================
     3. SUBJECTS & LABS VIEW
     ========================================================= */
  function renderSubjectsView() {
    const target = state.profile.targetPct;
    const subjCount = state.courses.filter(c => c.type === 'subject').length;
    const labCount = state.courses.filter(c => c.type === 'lab').length;
    const actCount = state.courses.filter(c => c.type === 'activity').length;
    const btns = $$('#subjectFilterTabs .seg-btn');
    if (btns[0]) btns[0].textContent = `All (${state.courses.length})`;
    if (btns[1]) btns[1].textContent = `Subjects (${subjCount})`;
    if (btns[2]) btns[2].textContent = `Labs (${labCount})`;
    if (btns[3]) btns[3].textContent = `Activity (${actCount})`;

    const list = subjectFilter === 'all'
      ? state.courses
      : state.courses.filter(c => c.type === subjectFilter);

    $('#subjectsGrid').innerHTML = list.map(c => {
      const st = getCourseStats(c.id);
      const cm = getStatusMeta(st.pct, st.conducted);
      const adv = computeTargetAdvice(st.present, st.conducted, target);
      const typeLabel = c.type === 'lab' ? 'Lab' : c.type === 'activity' ? 'Activity' : 'Subject';
      return `
        <div class="card course-card">
          <div class="course-top">
            <div>
              <div class="course-name" style="display:flex;align-items:center;gap:7px;">
                <i class="chart-type-dot" style="background:${c.color};width:9px;height:9px;"></i>
                ${escapeHtml(c.code)} — ${escapeHtml(c.name)}
              </div>
              <div class="course-code">${typeLabel}${c.lpt ? ` • ${escapeHtml(c.lpt)}` : ''}${c.instructor ? ` • ${escapeHtml(c.instructor)}` : ''}</div>
            </div>
            <div style="text-align:right;">
              <div class="course-pct-big" style="color:${cm.color}">${st.conducted === 0 ? '—' : st.pct.toFixed(1) + '%'}</div>
              <span class="badge badge-${cm.key}">${cm.label}</span>
            </div>
          </div>
          <div class="progress-bar"><div class="progress-fill" style="width:${st.conducted === 0 ? 0 : Math.min(100, st.pct)}%;background:${cm.color}"></div></div>
          <div class="course-stats-mini">
            <div><strong>${st.present}</strong><span>Present</span></div>
            <div><strong>${st.absent}</strong><span>Absent</span></div>
            <div><strong>${st.cancelled}</strong><span>Cancelled</span></div>
            <div><strong>${st.holiday}</strong><span>Holiday</span></div>
          </div>
          <div class="course-insight">${adv.msg}</div>
          ${!previewViewer ? `
            <div class="course-actions">
              <button class="btn btn-xs btn-outline" data-edit-course="${c.id}">Edit</button>
              <button class="btn btn-xs btn-outline" data-calc-course="${c.id}">Calculator</button>
              <button class="btn btn-xs btn-danger-ghost" style="margin-left:auto" data-del-course="${c.id}">Delete</button>
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
  }

  /* =========================================================
     4. EXAM WEEK VIEW
     ========================================================= */
  function renderExamsView() {
    const weekSel = $('#paperWeekSelect');
    const courseSel = $('#paperCourseSelect');
    if (weekSel) {
      if (state.examWeeks.length === 0) {
        weekSel.innerHTML = `<option value="">Create an Exam Week first</option>`;
      } else {
        weekSel.innerHTML = state.examWeeks.map(ew => `<option value="${ew.id}">${escapeHtml(ew.title)} (${ew.startDate})</option>`).join('');
      }
    }
    if (courseSel) {
      courseSel.innerHTML = state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.code)} — ${escapeHtml(c.name)}</option>`).join('');
    }

    const listEl = $('#examWeeksList');
    if (state.examWeeks.length === 0) {
      listEl.innerHTML = `<div class="card"><div class="empty-state"><div class="empty-icon">📄</div><h3>No Exam Weeks Marked</h3><p>Add an exam week above whenever your college publishes a new timetable.</p></div></div>`;
      return;
    }

    const sorted = [...state.examWeeks].sort((a, b) => a.startDate.localeCompare(b.startDate));
    listEl.innerHTML = sorted.map(ew => {
      const sortedPapers = [...ew.papers].sort((a, b) => a.date.localeCompare(b.date));
      const fileBtn = ew.file
        ? `<button class="exam-file-chip" data-preview-file="${ew.id}">📎 ${escapeHtml(ew.file.name)} (${Math.max(1, Math.round(ew.file.size / 1024))} KB)</button>`
        : `<span class="badge badge-neutral">No timetable file attached</span>`;
      return `
        <div class="card exam-week-card">
          <div class="card-header" style="margin-bottom:10px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h3 class="card-title">${escapeHtml(ew.title)}</h3>
                <span class="badge badge-exam">${escapeHtml(ew.type)}</span>
                <span class="badge ${ew.excludeAttendance ? 'badge-safe' : 'badge-neutral'}">${ew.excludeAttendance ? 'Attendance Paused' : 'Counted Normally'}</span>
              </div>
              <div class="exam-week-meta">
                <span>🗓️ ${formatPrettyDate(ew.startDate, false)} — ${formatPrettyDate(ew.endDate, false)}</span>
                <span>• ${sortedPapers.length} paper${sortedPapers.length === 1 ? '' : 's'} scheduled</span>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${fileBtn}
              ${!previewViewer ? `<button class="btn btn-xs btn-danger-ghost" data-del-exam="${ew.id}">Delete</button>` : ''}
            </div>
          </div>

          ${sortedPapers.length > 0 ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>Date</th><th>Subject / Lab</th><th>Time</th><th>Room / Hall</th>${!previewViewer ? '<th></th>' : ''}</tr>
                </thead>
                <tbody>
                  ${sortedPapers.map(p => {
                    const c = getCourseById(p.courseId);
                    return `
                      <tr>
                        <td><strong>${formatPrettyDate(p.date)}</strong></td>
                        <td>${escapeHtml(c?.code || '')} — ${escapeHtml(c?.name || 'Course')}</td>
                        <td>${escapeHtml(p.time || '—')}</td>
                        <td>${escapeHtml(p.room || '—')}</td>
                        ${!previewViewer ? `<td style="text-align:right"><button class="btn btn-xs btn-danger-ghost" data-del-paper="${ew.id}|${p.id}">Remove</button></td>` : ''}
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          ` : `<p class="muted">No individual papers added yet — use the form above to list each exam slot.</p>`}
        </div>
      `;
    }).join('');
  }

  /* =========================================================
     5. ATTENDANCE CALCULATOR VIEW
     ========================================================= */
  let calcScopeLoaded = false;

  function populateCalcScope() {
    const sel = $('#calcScopeSelect');
    const prev = sel.value || 'overall';
    sel.innerHTML = `
      <option value="overall">Overall (All Subjects & Labs)</option>
      <option value="subjects">All Subjects (Theory + Tutorial)</option>
      <option value="labs">All Labs (Practical Only)</option>
      <option value="manual">Manual Custom Entry</option>
      <optgroup label="Individual Courses">
        ${state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.code)} — ${escapeHtml(c.name)}</option>`).join('')}
      </optgroup>
    `;
    sel.value = [...sel.options].some(o => o.value === prev) ? prev : 'overall';
  }

  function loadScopeIntoCalculator(scopeVal) {
    if (scopeVal === 'manual') return;
    let st;
    if (scopeVal === 'overall') st = getOverallStats();
    else if (scopeVal === 'subjects') st = getOverallStats('subject');
    else if (scopeVal === 'labs') st = getOverallStats('lab');
    else st = getCourseStats(scopeVal);
    $('#calcAttended').value = st.present;
    $('#calcConducted').value = st.conducted;
    $('#simAttend').value = 0;
    $('#simSkip').value = 0;
    $('#simCancel').value = 0;
  }

  function updateCalculatorOutput() {
    let attended = Math.max(0, parseInt($('#calcAttended').value || '0', 10));
    let conducted = Math.max(0, parseInt($('#calcConducted').value || '0', 10));
    if (attended > conducted) {
      conducted = attended;
      $('#calcConducted').value = conducted;
    }
    const target = Math.min(95, Math.max(50, parseInt($('#calcTargetSlider').value || '75', 10)));
    $('#calcTargetVal').textContent = `${target}%`;
    $$('.preset-pills .pill-btn').forEach(p => p.classList.toggle('active', Number(p.dataset.target) === target));

    const adv = computeTargetAdvice(attended, conducted, target);
    const curPctStr = conducted === 0 ? '—' : `${adv.pct.toFixed(2)}%`;

    if (conducted === 0) {
      $('#calcHeroResult').innerHTML = `
        <span class="badge badge-neutral">Enter Values</span>
        <div class="calc-big-num">0</div>
        <div class="calc-headline">No classes conducted yet</div>
        <div class="calc-sub">Enter attended and conducted classes to compute safe bunks or recovery classes.</div>
      `;
    } else if (adv.canSkip > 0 || (adv.needAttend === 0 && adv.pct + 1e-9 >= target)) {
      const color = adv.canSkip === 0 ? 'var(--warning)' : 'var(--present)';
      $('#calcHeroResult').innerHTML = `
        <span class="badge ${adv.canSkip === 0 ? 'badge-warning' : 'badge-safe'}">Current: ${curPctStr} (≥ ${target}%)</span>
        <div class="calc-big-num" style="color:${color}">${adv.canSkip}</div>
        <div class="calc-headline">${adv.canSkip === 0 ? 'Zero Safe Bunks Left' : `Safe ${adv.canSkip === 1 ? 'Class' : 'Classes'} You Can Skip`}</div>
        <div class="calc-sub">${adv.msg}</div>
      `;
    } else {
      $('#calcHeroResult').innerHTML = `
        <span class="badge badge-danger">Current: ${curPctStr} (< ${target}%)</span>
        <div class="calc-big-num" style="color:var(--absent)">${adv.needAttend}</div>
        <div class="calc-headline">Consecutive Classes Needed</div>
        <div class="calc-sub">${adv.msg}</div>
      `;
    }

    const tDec = (target / 100).toFixed(2);
    $('#calcFormulaBox').innerHTML = `
      <strong>Formula Used (Holidays & Teacher Cancelled Excluded):</strong><br/>
      • Current % = <code>(${attended} ÷ ${conducted}) × 100 = ${curPctStr}</code><br/>
      • Safe bunks = <code>⌊(Attended − ${tDec} × Conducted) ÷ ${tDec}⌋</code><br/>
      • Classes needed = <code>⌈(${tDec} × Conducted − Attended) ÷ (1 − ${tDec})⌉</code>
    `;

    const simA = Math.max(0, parseInt($('#simAttend').value || '0', 10));
    const simS = Math.max(0, parseInt($('#simSkip').value || '0', 10));
    const simC = Math.max(0, parseInt($('#simCancel').value || '0', 10));
    const newA = attended + simA;
    const newC = conducted + simA + simS;
    const simPct = newC === 0 ? 100 : (newA / newC) * 100;
    const diff = conducted === 0 ? 0 : simPct - adv.pct;
    const simMeta = simPct + 1e-9 >= target ? { cls: 'badge-safe', txt: 'Meets Target' } : { cls: 'badge-danger', txt: 'Below Target' };
    $('#simResultBar').innerHTML = `
      <div>
        <strong>Projected:</strong> ${newA} / ${newC} counted
        <span class="muted">(${simC} cancelled/holiday ignored)</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <strong style="font-size:16px;font-variant-numeric:tabular-nums;">${simPct.toFixed(2)}%</strong>
        <span class="muted">(${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%)</span>
        <span class="badge ${simMeta.cls}">${simMeta.txt}</span>
      </div>
    `;
  }

  function renderCalculatorView() {
    populateCalcScope();
    if (!calcScopeLoaded) {
      $('#calcTargetSlider').value = state.profile.targetPct;
      loadScopeIntoCalculator($('#calcScopeSelect').value);
      calcScopeLoaded = true;
    }
    updateCalculatorOutput();

    const target = state.profile.targetPct;
    $('#calcTableBody').innerHTML = state.courses.map(c => {
      const st = getCourseStats(c.id);
      const cm = getStatusMeta(st.pct, st.conducted);
      const adv = computeTargetAdvice(st.present, st.conducted, target);
      const typeLabel = c.type === 'lab' ? 'Lab' : c.type === 'activity' ? 'Activity' : 'Subject';
      return `
        <tr style="cursor:pointer;" data-calc-row="${c.id}">
          <td><strong>${escapeHtml(c.code)}</strong> <span class="muted">${escapeHtml(c.name)}</span></td>
          <td><span class="badge badge-neutral">${typeLabel}</span></td>
          <td>${st.present} / ${st.conducted}</td>
          <td>${st.cancelled} cancelled • ${st.holiday} holiday</td>
          <td><strong style="color:${cm.color}">${st.conducted === 0 ? '—' : st.pct.toFixed(1) + '%'}</strong></td>
          <td>${st.conducted === 0 ? '—' : adv.needAttend > 0 ? `<span class="badge badge-danger">Attend ${adv.needAttend}</span>` : `<span class="badge badge-safe">Can skip ${adv.canSkip}</span>`}</td>
          <td style="text-align:right"><button class="btn btn-xs btn-outline" data-calc-row="${c.id}">Load</button></td>
        </tr>
      `;
    }).join('');
  }

  /* =========================================================
     6. SHARE ACCESS VIEW & PREVIEW MODE
     ========================================================= */
  function renderShareView() {
    $('#globalShareToggle').checked = !!state.shareSettings.enabled;
    $('#hideNotesToggle').checked = !!state.shareSettings.hideNotes;
    $('#hideReasonsToggle').checked = !!state.shareSettings.hideReasons;
    $('#showExamsToggle').checked = !!state.shareSettings.showExams;

    const listEl = $('#sharedList');
    if (state.sharedWith.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><div class="empty-icon">👥</div><h3>No Classmates Added</h3><p>Your attendance is completely private. Add a trusted classmate above to share read-only access.</p></div>`;
      return;
    }

    listEl.innerHTML = state.sharedWith.map(s => `
      <div class="shared-row" style="opacity:${s.active && state.shareSettings.enabled ? 1 : 0.65}">
        <div class="shared-user">
          <div class="avatar">${getInitials(s.name)}</div>
          <div>
            <div class="shared-name">${escapeHtml(s.name)} <span class="badge badge-neutral">${escapeHtml(s.rollNo)}</span></div>
            <div class="shared-meta">${escapeHtml(s.email)} • ${s.permission === 'full' ? 'Overall + Subjects & Labs' : 'Overall % Only'}</div>
          </div>
        </div>
        <div class="shared-controls">
          <span class="badge ${s.active && state.shareSettings.enabled ? 'badge-safe' : 'badge-neutral'}">
            ${!state.shareSettings.enabled ? 'Paused Globally' : s.active ? 'Active Access' : 'Paused'}
          </span>
          <button class="btn btn-xs btn-outline" data-preview-as="${s.id}">Preview View</button>
          <button class="btn btn-xs btn-outline" data-copy-link="${s.token}">Copy Link</button>
          <label class="switch" title="Pause or enable access">
            <input type="checkbox" ${s.active ? 'checked' : ''} data-toggle-share="${s.id}" />
            <span class="switch-slider"></span>
          </label>
          <button class="btn btn-xs btn-danger-ghost" data-del-share="${s.id}">Revoke</button>
        </div>
      </div>
    `).join('');
  }

  function enterPreviewMode(classmate) {
    if (!state.shareSettings.enabled) {
      showToast('Turn on "Enable Selective Sharing" first to preview');
      return;
    }
    if (!classmate.active) {
      showToast(`Enable access for ${classmate.name} first`);
      return;
    }
    previewViewer = classmate;
    document.body.classList.add('preview-mode');
    $('#previewBanner').classList.remove('hidden');
    $('#previewBannerMsg').textContent = `Viewing as ${classmate.name} (${classmate.rollNo}) • Access: ${classmate.permission === 'full' ? 'Overall + Subjects & Labs' : 'Overall % Only'}`;
    switchView('dashboard');
  }

  function exitPreviewMode() {
    previewViewer = null;
    document.body.classList.remove('preview-mode');
    $('#previewBanner').classList.add('hidden');
    switchView('share');
  }

  /* =========================================================
     Modal Helpers
     ========================================================= */
  function openModal(id) { $(`#${id}`).classList.remove('hidden'); }
  function closeModal(id) { $(`#${id}`).classList.add('hidden'); }

  function openProfileModal() {
    $('#profNameInput').value = state.profile.name;
    $('#profRollInput').value = state.profile.rollNo;
    $('#profSemInput').value = state.profile.semester;
    $('#profBatchInput').value = state.profile.batch || 'A';
    $('#profTargetInput').value = state.profile.targetPct;
    $('#profCountActivity').checked = !!state.profile.countActivity;
    openModal('profileModal');
  }

  /* =========================================================
     Event Binding
     ========================================================= */
  function bindEvents() {
    $$('.nav-item').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
    $('#openSidebarBtn').addEventListener('click', openSidebar);
    $('#closeSidebarBtn').addEventListener('click', closeSidebar);
    $('#sidebarOverlay').addEventListener('click', closeSidebar);

    document.body.addEventListener('click', e => {
      const gotoBtn = e.target.closest('[data-goto]');
      if (gotoBtn) switchView(gotoBtn.dataset.goto);

      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) closeModal(closeBtn.dataset.closeModal);
    });

    // Topbar Batch Toggle
    $$('#topbarBatchToggle .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.profile.batch = btn.dataset.batch;
        ttBatchView = btn.dataset.batch;
        saveState();
        renderActiveView();
        showToast(`Switched to Batch ${btn.dataset.batch}`);
      });
    });

    // Weekly Timetable Batch Tabs & Slot Clicks
    $$('#ttBatchTabs .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        ttBatchView = btn.dataset.ttBatch;
        renderTimetableView();
      });
    });

    $('#weeklyTimetableTable').addEventListener('click', e => {
      const slotBtn = e.target.closest('[data-tt-day]');
      if (!slotBtn || previewViewer) return;
      const dayIdx = Number(slotBtn.dataset.ttDay);
      selectedDate = findMostRecentDateForWeekday(dayIdx);
      const dt = parseISODate(selectedDate);
      calYear = dt.getFullYear();
      calMonth = dt.getMonth();
      switchView('mark');
    });

    $('#quickMarkBtn').addEventListener('click', () => {
      selectedDate = toISODate(new Date());
      calYear = new Date().getFullYear();
      calMonth = new Date().getMonth();
      switchView('mark');
    });

    $('#themeToggleBtn').addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      saveState();
      applyTheme();
    });

    $('#targetChipBtn').addEventListener('click', () => {
      if (previewViewer) return;
      openProfileModal();
    });
    $('#editProfileBtn').addEventListener('click', openProfileModal);
    const topbarProf = $('#topbarProfileBtn');
    if (topbarProf) topbarProf.addEventListener('click', () => {
      if (!previewViewer) openProfileModal();
    });
    $('#exitPreviewBtn').addEventListener('click', exitPreviewMode);

    // Recent Logs Filter Dropdown Menu
    const recentFilterBtn = $('#recentFilterBtn');
    const recentFilterMenu = $('#recentFilterMenu');
    if (recentFilterBtn && recentFilterMenu) {
      const labels = { all: 'All Logs', present: 'Present', absent: 'Absent', cancelled: 'Cancelled', holiday: 'Holiday' };
      const closeFilterMenu = () => {
        recentFilterMenu.classList.add('hidden');
        recentFilterBtn.setAttribute('aria-expanded', 'false');
      };
      recentFilterBtn.addEventListener('click', e => {
        e.stopPropagation();
        const willOpen = recentFilterMenu.classList.contains('hidden');
        recentFilterMenu.classList.toggle('hidden', !willOpen);
        recentFilterBtn.setAttribute('aria-expanded', String(willOpen));
      });
      recentFilterMenu.addEventListener('click', e => {
        const opt = e.target.closest('[data-recent-filter]');
        if (!opt) return;
        recentFilter = opt.dataset.recentFilter;
        closeFilterMenu();
        renderDashboard();
        showToast(`Recent logs filter: ${labels[recentFilter] || recentFilter}`);
      });
      document.addEventListener('click', e => {
        if (!e.target.closest('#recentFilterWrap')) closeFilterMenu();
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape') closeFilterMenu();
      });
    }

    // Global Topbar Search (Subjects, Labs, Faculty)
    const searchInput = $('#globalSearchInput');
    const searchDrop = $('#globalSearchResults');
    if (searchInput && searchDrop) {
      const closeSearch = () => searchDrop.classList.add('hidden');
      searchInput.addEventListener('input', () => {
        const q = searchInput.value.trim().toLowerCase();
        if (!q) { closeSearch(); return; }
        const matches = state.courses.filter(c =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.code || '').toLowerCase().includes(q) ||
          (c.instructor || '').toLowerCase().includes(q) ||
          (c.type || '').toLowerCase().includes(q)
        ).slice(0, 7);
        searchDrop.classList.remove('hidden');
        if (matches.length === 0) {
          searchDrop.innerHTML = `<div class="search-empty">No matching subjects, labs, or faculty</div>`;
          return;
        }
        searchDrop.innerHTML = matches.map(c => {
          const st = getCourseStats(c.id);
          const cm = getStatusMeta(st.pct, st.conducted);
          return `
            <button type="button" class="search-result-item" data-search-course="${c.id}">
              <div>
                <div class="search-res-title">${escapeHtml(c.code)} — ${escapeHtml(c.name)}</div>
                <div class="search-res-sub">${escapeHtml(c.type)} • ${escapeHtml(c.instructor || 'Faculty')}</div>
              </div>
              <span class="badge badge-${cm.key}">${st.conducted === 0 ? '—' : st.pct.toFixed(0) + '%'}</span>
            </button>
          `;
        }).join('');
      });
      searchDrop.addEventListener('click', e => {
        const item = e.target.closest('[data-search-course]');
        if (!item) return;
        closeSearch();
        searchInput.value = '';
        switchView('subjects');
      });
      document.addEventListener('click', e => {
        if (!e.target.closest('#globalSearchWrap')) closeSearch();
      });
      searchInput.addEventListener('keydown', e => {
        if (e.key === 'Escape') { closeSearch(); searchInput.blur(); }
      });
    }

    $('#exportDataBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendease-ctae-backup-${toISODate(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup JSON downloaded');
    });

    $('#resetDemoBtn').addEventListener('click', () => {
      if (!confirm('Reset all data back to the default CTAE IInd Yr. CSE timetable demo?')) return;
      state = buildDefaultState();
      ttBatchView = state.profile.batch;
      saveState();
      calcScopeLoaded = false;
      applyTheme();
      renderActiveView();
      showToast('Timetable demo data restored');
    });

    $('#profileForm').addEventListener('submit', e => {
      e.preventDefault();
      state.profile.name = $('#profNameInput').value.trim() || 'Student';
      state.profile.rollNo = $('#profRollInput').value.trim();
      state.profile.semester = $('#profSemInput').value.trim();
      state.profile.batch = $('#profBatchInput').value;
      ttBatchView = state.profile.batch;
      state.profile.targetPct = Math.min(95, Math.max(50, parseInt($('#profTargetInput').value, 10) || 75));
      state.profile.countActivity = $('#profCountActivity').checked;
      saveState();
      calcScopeLoaded = false;
      closeModal('profileModal');
      renderActiveView();
      showToast('Profile & batch settings updated');
    });

    $$('#chartFilterTabs .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('#chartFilterTabs .seg-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        chartFilter = btn.dataset.filter;
        renderDashboard();
      });
    });

    $('#todayQuickList').addEventListener('click', e => {
      const btn = e.target.closest('[data-quick-course]');
      if (!btn) return;
      setSlotLog(
        btn.dataset.quickDate,
        btn.dataset.quickCourse,
        btn.dataset.quickSlot,
        btn.dataset.quickTime,
        btn.dataset.quickKind,
        btn.dataset.quickStatus
      );
      renderDashboard();
      showToast('Attendance updated');
    });

    // Mark Attendance View controls
    $('#markDateInput').addEventListener('change', e => {
      if (!e.target.value) return;
      selectedDate = e.target.value;
      const dt = parseISODate(selectedDate);
      calYear = dt.getFullYear();
      calMonth = dt.getMonth();
      renderMarkView();
    });
    $('#prevDayBtn').addEventListener('click', () => {
      selectedDate = addDays(selectedDate, -1);
      const dt = parseISODate(selectedDate);
      calYear = dt.getFullYear();
      calMonth = dt.getMonth();
      renderMarkView();
    });
    $('#nextDayBtn').addEventListener('click', () => {
      selectedDate = addDays(selectedDate, 1);
      const dt = parseISODate(selectedDate);
      calYear = dt.getFullYear();
      calMonth = dt.getMonth();
      renderMarkView();
    });
    $('#goTodayBtn').addEventListener('click', () => {
      selectedDate = toISODate(new Date());
      calYear = new Date().getFullYear();
      calMonth = new Date().getMonth();
      renderMarkView();
    });

    $$('[data-bulk]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.bulk;
        if (action === 'clear') {
          state.logs = state.logs.filter(l => l.date !== selectedDate);
          saveState();
          renderMarkView();
          showToast('Day cleared');
          return;
        }
        const slots = getScheduledSlotsForDate(selectedDate, state.profile.batch);
        if (slots.length === 0) {
          showToast('No scheduled classes on this day');
          return;
        }
        slots.forEach(sl => {
          const note = action === 'holiday' ? 'Holiday' : action === 'cancelled' ? 'Teacher absent / cancelled' : '';
          setSlotLog(selectedDate, sl.courseId, sl.slotKey, sl.timeLabel, sl.kind, action, note);
        });
        renderMarkView();
        showToast(`All ${slots.length} scheduled slots marked as ${action === 'cancelled' ? 'Teacher Absent' : action}`);
      });
    });

    $('#view-mark').addEventListener('click', e => {
      const stBtn = e.target.closest('[data-mark-course]');
      if (stBtn) {
        setSlotLog(
          selectedDate,
          stBtn.dataset.markCourse,
          stBtn.dataset.markSlot,
          stBtn.dataset.markTime,
          stBtn.dataset.markKind,
          stBtn.dataset.markStatus
        );
        renderMarkView();
        return;
      }
      const calBtn = e.target.closest('[data-cal-date]');
      if (calBtn) {
        selectedDate = calBtn.dataset.calDate;
        renderMarkView();
        return;
      }
      const delLogBtn = e.target.closest('[data-del-log]');
      if (delLogBtn) {
        state.logs = state.logs.filter(l => l.id !== delLogBtn.dataset.delLog);
        saveState();
        renderMarkView();
        showToast('Extra class removed');
      }
    });

    $('#view-mark').addEventListener('change', e => {
      const noteId = e.target.dataset?.noteLog;
      if (!noteId) return;
      const log = state.logs.find(l => l.id === noteId);
      if (log) {
        log.note = e.target.value.trim();
        saveState();
      }
    });

    $('#calPrevBtn').addEventListener('click', () => {
      calMonth--;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      renderCalendar();
    });
    $('#calNextBtn').addEventListener('click', () => {
      calMonth++;
      if (calMonth > 11) { calMonth = 0; calYear++; }
      renderCalendar();
    });

    $('#openExtraClassBtn').addEventListener('click', () => {
      $('#extraCourseSelect').innerHTML = state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.code)} — ${escapeHtml(c.name)}</option>`).join('');
      $('#extraNoteInput').value = '';
      openModal('extraClassModal');
    });
    $('#extraClassForm').addEventListener('submit', e => {
      e.preventDefault();
      state.logs.push({
        id: uid('log'),
        date: selectedDate,
        courseId: $('#extraCourseSelect').value,
        slotKey: uid('ext'),
        timeLabel: 'Extra Class',
        kind: 'lecture',
        status: $('#extraStatusSelect').value,
        note: $('#extraNoteInput').value.trim(),
        extra: true
      });
      saveState();
      closeModal('extraClassModal');
      renderMarkView();
      showToast('Extra / makeup class logged');
    });

    // Subjects & Labs View
    $$('#subjectFilterTabs .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('#subjectFilterTabs .seg-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        subjectFilter = btn.dataset.type;
        renderSubjectsView();
      });
    });

    $('#addCourseBtn').addEventListener('click', () => {
      $('#courseModalTitle').textContent = 'Add Subject / Lab';
      $('#courseEditId').value = '';
      $('#courseNameInput').value = '';
      $('#courseCodeInput').value = '';
      $('#courseTypeInput').value = 'subject';
      $('#courseInstructorInput').value = '';
      openModal('courseModal');
    });

    $('#subjectsGrid').addEventListener('click', e => {
      const editBtn = e.target.closest('[data-edit-course]');
      if (editBtn) {
        const c = getCourseById(editBtn.dataset.editCourse);
        if (!c) return;
        $('#courseModalTitle').textContent = 'Edit Course / Faculty';
        $('#courseEditId').value = c.id;
        $('#courseNameInput').value = c.name;
        $('#courseCodeInput').value = c.code;
        $('#courseTypeInput').value = c.type;
        $('#courseInstructorInput').value = c.instructor || '';
        openModal('courseModal');
        return;
      }
      const calcBtn = e.target.closest('[data-calc-course]');
      if (calcBtn) {
        calcScopeLoaded = true;
        populateCalcScope();
        $('#calcScopeSelect').value = calcBtn.dataset.calcCourse;
        loadScopeIntoCalculator(calcBtn.dataset.calcCourse);
        switchView('calculator');
        return;
      }
      const delBtn = e.target.closest('[data-del-course]');
      if (delBtn) {
        const c = getCourseById(delBtn.dataset.delCourse);
        if (!c || !confirm(`Delete "${c.code} — ${c.name}" and its attendance logs?`)) return;
        state.courses = state.courses.filter(item => item.id !== c.id);
        state.logs = state.logs.filter(l => l.courseId !== c.id);
        state.examWeeks.forEach(ew => { ew.papers = ew.papers.filter(p => p.courseId !== c.id); });
        saveState();
        calcScopeLoaded = false;
        renderSubjectsView();
        updateChrome();
        showToast(`${c.code} deleted`);
      }
    });

    $('#courseForm').addEventListener('submit', e => {
      e.preventDefault();
      const id = $('#courseEditId').value;
      const name = $('#courseNameInput').value.trim();
      const code = $('#courseCodeInput').value.trim() || 'COURSE';
      const type = $('#courseTypeInput').value;
      const instructor = $('#courseInstructorInput').value.trim();

      if (id) {
        const c = getCourseById(id);
        if (c) Object.assign(c, { name, code, type, instructor });
        showToast('Course updated');
      } else {
        const palette = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316'];
        state.courses.push({
          id: uid('crs'),
          name,
          code,
          type,
          instructor,
          lpt: '',
          color: palette[state.courses.length % palette.length]
        });
        showToast('New course added');
      }
      saveState();
      calcScopeLoaded = false;
      closeModal('courseModal');
      renderSubjectsView();
      updateChrome();
    });

    // Exam Week file upload
    const fileInput = $('#examFileInput');
    const dropzone = $('#examDropzone');
    function handleExamFile(file) {
      if (!file) return;
      if (file.size > 2.2 * 1024 * 1024) {
        pendingExamFile = { name: file.name, type: file.type, size: file.size, dataUrl: null };
        $('#dropzoneText').textContent = `Attached: ${file.name} (too large for inline preview, metadata saved)`;
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        pendingExamFile = { name: file.name, type: file.type, size: file.size, dataUrl: reader.result };
        $('#dropzoneText').textContent = `Ready: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
      };
      reader.readAsDataURL(file);
    }
    fileInput.addEventListener('change', e => handleExamFile(e.target.files[0]));
    dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', e => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      handleExamFile(e.dataTransfer.files[0]);
    });

    $('#examWeekForm').addEventListener('submit', e => {
      e.preventDefault();
      const startDate = $('#examStart').value;
      const endDate = $('#examEnd').value;
      if (endDate < startDate) {
        showToast('End date must be on or after start date');
        return;
      }
      state.examWeeks.push({
        id: uid('exam'),
        title: $('#examTitle').value.trim(),
        startDate,
        endDate,
        type: $('#examType').value,
        excludeAttendance: $('#examExclude').checked,
        file: pendingExamFile,
        papers: []
      });
      saveState();
      e.target.reset();
      $('#examExclude').checked = true;
      pendingExamFile = null;
      $('#dropzoneText').textContent = 'Click to upload timetable image, PDF, or CSV';
      renderExamsView();
      updateChrome();
      showToast('Exam week saved & highlighted on calendar');
    });

    $('#examPaperForm').addEventListener('submit', e => {
      e.preventDefault();
      const ewId = $('#paperWeekSelect').value;
      const ew = state.examWeeks.find(item => item.id === ewId);
      if (!ew) { showToast('Create an exam week first'); return; }
      ew.papers.push({
        id: uid('ppr'),
        courseId: $('#paperCourseSelect').value,
        date: $('#paperDate').value,
        time: $('#paperTime').value.trim(),
        room: $('#paperRoom').value.trim()
      });
      saveState();
      $('#paperRoom').value = '';
      renderExamsView();
      showToast('Exam paper entry added');
    });

    $('#examWeeksList').addEventListener('click', e => {
      const delExam = e.target.closest('[data-del-exam]');
      if (delExam) {
        if (!confirm('Delete this exam week and its schedule?')) return;
        state.examWeeks = state.examWeeks.filter(ew => ew.id !== delExam.dataset.delExam);
        saveState();
        renderExamsView();
        updateChrome();
        showToast('Exam week deleted');
        return;
      }
      const delPaper = e.target.closest('[data-del-paper]');
      if (delPaper) {
        const [ewId, pId] = delPaper.dataset.delPaper.split('|');
        const ew = state.examWeeks.find(item => item.id === ewId);
        if (ew) {
          ew.papers = ew.papers.filter(p => p.id !== pId);
          saveState();
          renderExamsView();
          showToast('Paper removed');
        }
        return;
      }
      const prevBtn = e.target.closest('[data-preview-file]');
      if (prevBtn) {
        const ew = state.examWeeks.find(item => item.id === prevBtn.dataset.previewFile);
        if (!ew || !ew.file) return;
        $('#previewFileTitle').textContent = ew.file.name;
        const body = $('#previewFileBody');
        if (!ew.file.dataUrl) {
          body.innerHTML = `<div class="empty-state"><p>File metadata saved (${escapeHtml(ew.file.name)}). Full preview is skipped for files larger than 2 MB in the browser prototype.</p></div>`;
        } else if (ew.file.type.startsWith('image/')) {
          body.innerHTML = `<img src="${ew.file.dataUrl}" alt="${escapeHtml(ew.file.name)}" />`;
        } else if (ew.file.type === 'application/pdf') {
          body.innerHTML = `<iframe src="${ew.file.dataUrl}" title="Timetable PDF"></iframe>`;
        } else {
          try {
            const base64 = ew.file.dataUrl.split(',')[1];
            body.innerHTML = `<pre>${escapeHtml(atob(base64))}</pre>`;
          } catch {
            body.innerHTML = `<p>Preview unavailable for this file type.</p>`;
          }
        }
        openModal('previewFileModal');
      }
    });

    // Calculator View events
    $('#calcScopeSelect').addEventListener('change', e => {
      loadScopeIntoCalculator(e.target.value);
      updateCalculatorOutput();
    });
    $('#calcAttended').addEventListener('input', () => {
      $('#calcScopeSelect').value = 'manual';
      updateCalculatorOutput();
    });
    $('#calcConducted').addEventListener('input', () => {
      $('#calcScopeSelect').value = 'manual';
      updateCalculatorOutput();
    });
    $('#calcTargetSlider').addEventListener('input', updateCalculatorOutput);
    $$('.preset-pills .pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $('#calcTargetSlider').value = btn.dataset.target;
        updateCalculatorOutput();
      });
    });

    $$('[data-sim]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.sim;
        const inp = key === 'attend' ? $('#simAttend') : key === 'skip' ? $('#simSkip') : $('#simCancel');
        inp.value = Math.max(0, (parseInt(inp.value || '0', 10)) + Number(btn.dataset.delta));
        updateCalculatorOutput();
      });
    });
    ['#simAttend', '#simSkip', '#simCancel'].forEach(id => {
      $(id).addEventListener('input', updateCalculatorOutput);
    });

    $('#calcTableBody').addEventListener('click', e => {
      const row = e.target.closest('[data-calc-row]');
      if (!row) return;
      const cid = row.dataset.calcRow;
      $('#calcScopeSelect').value = cid;
      loadScopeIntoCalculator(cid);
      updateCalculatorOutput();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Share View events
    $('#shareForm').addEventListener('submit', e => {
      e.preventDefault();
      const name = $('#shareName').value.trim();
      const rollNo = $('#shareRoll').value.trim().toUpperCase();
      const email = $('#shareEmail').value.trim();
      const permission = $('#sharePermission').value;
      const token = `${rollNo.toLowerCase().replace(/[^a-z0-9]/g, '').slice(-4) || 'usr'}-${Math.random().toString(36).slice(2, 6)}`;
      state.sharedWith.unshift({
        id: uid('shr'),
        name,
        rollNo,
        email,
        permission,
        active: true,
        token
      });
      saveState();
      e.target.reset();
      renderShareView();
      updateChrome();
      showToast(`View access granted to ${name}`);
    });

    $('#globalShareToggle').addEventListener('change', e => {
      state.shareSettings.enabled = e.target.checked;
      saveState();
      renderShareView();
      showToast(e.target.checked ? 'Selective sharing enabled' : 'All sharing paused');
    });
    $('#hideNotesToggle').addEventListener('change', e => {
      state.shareSettings.hideNotes = e.target.checked;
      saveState();
    });
    $('#hideReasonsToggle').addEventListener('change', e => {
      state.shareSettings.hideReasons = e.target.checked;
      saveState();
    });
    $('#showExamsToggle').addEventListener('change', e => {
      state.shareSettings.showExams = e.target.checked;
      saveState();
    });

    $('#sharedList').addEventListener('click', e => {
      const prevBtn = e.target.closest('[data-preview-as]');
      if (prevBtn) {
        const cm = state.sharedWith.find(s => s.id === prevBtn.dataset.previewAs);
        if (cm) enterPreviewMode(cm);
        return;
      }
      const copyBtn = e.target.closest('[data-copy-link]');
      if (copyBtn) {
        const link = `https://attendease.app/shared/${copyBtn.dataset.copyLink}`;
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(link).then(() => showToast(`Copied demo link: ${link}`)).catch(() => showToast(link));
        } else {
          showToast(link);
        }
        return;
      }
      const delBtn = e.target.closest('[data-del-share]');
      if (delBtn) {
        state.sharedWith = state.sharedWith.filter(s => s.id !== delBtn.dataset.delShare);
        saveState();
        renderShareView();
        updateChrome();
        showToast('Access revoked');
      }
    });

    $('#sharedList').addEventListener('change', e => {
      const sid = e.target.dataset?.toggleShare;
      if (!sid) return;
      const cm = state.sharedWith.find(s => s.id === sid);
      if (cm) {
        cm.active = e.target.checked;
        saveState();
        renderShareView();
        updateChrome();
        showToast(cm.active ? `Access enabled for ${cm.name}` : `Access paused for ${cm.name}`);
      }
    });
  }

  /* =========================================================
     Init
     ========================================================= */
  function init() {
    applyTheme();
    bindEvents();
    renderActiveView();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
