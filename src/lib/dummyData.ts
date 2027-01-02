/**
 * Connected Dummy / Demo Dataset for Motivation Attendance System
 *
 * Used when Demo Mode (`demoMode === true`) is active so anyone inspecting or
 * testing the app has full context on what mock data is generated:
 * - Default demo user: "Garv Gupta" (Batch A or B)
 * - Courses & Labs: Built from `TIMETABLE_CATALOG_COURSES`
 * - Attendance Logs: Deterministic 28-day history (leaving today clean for quick-mark)
 *   - Low-margin (~66%): `ee232`, `ec234_lab`
 *   - High-margin (~88%): `bs231`, `cs236`
 *   - Standard (~82–85%): remaining courses
 *   - Campus Holiday & Cancelled slots included for realism
 * - Exam Weeks: 2 upcoming exam windows (Mid-Sem & Practical Viva)
 */

import {
  TIMETABLE_CATALOG_COURSES,
  WEEKLY_TIMETABLE,
  getLocalISODate,
  shiftISODate,
} from '@/lib/timetable';

export interface DummySubjectSeed {
  id: string;
  code: string;
  name: string;
  kind: 'lecture' | 'lab' | 'tutorial';
  faculty: string;
  attended_classes: number;
  total_classes: number;
  cancelled_classes: number;
  holiday_classes: number;
}

export interface DummyLogSeed {
  id: string;
  subjectId: string;
  code: string;
  name: string;
  kind: 'lecture' | 'lab' | 'tutorial';
  date: string;
  time: string;
  status: 'present' | 'absent' | 'cancelled' | 'holiday';
  slotKey?: string;
  note?: string;
}

export interface DummyExamWeekSeed {
  id: string;
  title: string;
  start: string;
  end: string;
  category: string;
}

export function buildDummyDataset(batch: 'A' | 'B' = 'A'): {
  subjects: DummySubjectSeed[];
  logs: DummyLogSeed[];
  examWeeks: DummyExamWeekSeed[];
} {
  const today = getLocalISODate();
  const subjectsMap = new Map<string, DummySubjectSeed>();
  for (const c of TIMETABLE_CATALOG_COURSES) {
    subjectsMap.set(c.id, {
      id: c.id,
      code: c.code,
      name: c.name,
      kind: c.kind,
      faculty: c.faculty,
      attended_classes: 0,
      total_classes: 0,
      cancelled_classes: 0,
      holiday_classes: 0,
    });
  }

  // Deterministic attendance pattern per course so some stay >= 75% and 2 sit below 75%
  const lowMarginCourses = new Set(['ee232', 'ec234_lab']);
  const logs: DummyLogSeed[] = [];
  let seq = 1;

  // Walk past 28 days (leaving today clean for quick-mark & notifications)
  for (let offset = 1; offset <= 28; offset++) {
    const dateISO = shiftISODate(today, -offset);
    const dt = new Date(dateISO + 'T00:00:00');
    const dow = dt.getDay();
    const slots = WEEKLY_TIMETABLE[dow] ?? [];
    if (slots.length === 0) continue;

    // Treat day offset 11 (or nearest weekday) as an official campus holiday
    const isHolidayDay = offset === 10 || (offset === 11 && dow !== 0 && dow !== 6);
    const holidayTriggered = offset === 11 && dow !== 0 && dow !== 6;

    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const slot = slots[sIdx];
      for (const entry of slot.entries) {
        if (entry.batch !== 'all' && entry.batch !== batch) continue;
        const sub = subjectsMap.get(entry.courseId);
        if (!sub) continue;

        let status: DummyLogSeed['status'] = 'present';
        if (holidayTriggered || (isHolidayDay && offset === 10 && dow === 5)) {
          status = 'holiday';
        } else if ((offset === 4 && sIdx === 3) || (offset === 16 && sIdx === 3)) {
          status = 'cancelled';
        } else if (lowMarginCourses.has(entry.courseId)) {
          // ~66% attendance for low-margin courses
          status = (offset + sIdx) % 3 === 0 ? 'absent' : 'present';
        } else if (entry.courseId === 'bs231' || entry.courseId === 'cs236') {
          // ~88% attendance
          status = (offset + sIdx) % 8 === 0 ? 'absent' : 'present';
        } else {
          // ~82–85% attendance
          status = (offset + sIdx) % 6 === 0 ? 'absent' : 'present';
        }

        if (status === 'present') {
          sub.attended_classes += 1;
          sub.total_classes += 1;
        } else if (status === 'absent') {
          sub.total_classes += 1;
        } else if (status === 'cancelled') {
          sub.cancelled_classes += 1;
        } else if (status === 'holiday') {
          sub.holiday_classes += 1;
        }

        logs.push({
          id: `demo_log_${seq++}`,
          subjectId: sub.id,
          code: sub.code,
          name: sub.name,
          kind: sub.kind,
          date: dateISO,
          time: slot.label,
          status,
          slotKey: `${slot.start}-${entry.courseId}-${entry.kind}`,
          note: status === 'holiday' ? 'Campus Holiday' : undefined,
        });
      }
    }
  }

  // Ensure every catalog lab/subject has connected logs even if batch filter skipped some days
  for (const sub of subjectsMap.values()) {
    if (sub.total_classes === 0) {
      const fallbackDate = shiftISODate(today, -3);
      const isLow = lowMarginCourses.has(sub.id);
      const statuses: Array<'present' | 'absent'> = isLow
        ? ['present', 'present', 'absent']
        : ['present', 'present', 'present', 'present', 'absent'];
      statuses.forEach((st, i) => {
        if (st === 'present') sub.attended_classes += 1;
        sub.total_classes += 1;
        logs.push({
          id: `demo_log_${seq++}`,
          subjectId: sub.id,
          code: sub.code,
          name: sub.name,
          kind: sub.kind,
          date: shiftISODate(fallbackDate, -(i * 2)),
          time: '11 AM–1 PM',
          status: st,
        });
      });
    }
  }

  const examWeeks: DummyExamWeekSeed[] = [
    {
      id: 'demo_exam_midsem',
      title: 'Mid-Sem Examinations',
      start: shiftISODate(today, 8),
      end: shiftISODate(today, 13),
      category: 'Mid-Sem',
    },
    {
      id: 'demo_exam_practical',
      title: 'Practical Viva & Lab Assessment',
      start: shiftISODate(today, 22),
      end: shiftISODate(today, 25),
      category: 'Practical',
    },
  ];

  return {
    subjects: Array.from(subjectsMap.values()),
    logs,
    examWeeks,
  };
}
