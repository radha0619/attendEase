export interface TimetableEntry {
  courseId: string;
  kind: 'lecture' | 'lab' | 'tutorial' | 'activity';
  batch: 'all' | 'A' | 'B';
}

export interface TimetableSlot {
  start: string;
  end: string;
  label: string;
  colSpan: number;
  entries: TimetableEntry[];
}

export const COURSE_ID_TO_CODE: Record<string, string> = {
  bs231: 'BS231',
  bs232: 'BS232',
  ee232: 'EE232',
  ec234: 'EC234',
  cs235: 'CS235',
  cs236: 'CS236',
  ee232_lab: 'EE232(P)',
  ec234_lab: 'EC234(P)',
  cs235_lab: 'CS235(P)',
  cs236_lab: 'CS236(P)',
  activity: 'ACT',
};

export const TIMETABLE_CATALOG_COURSES = [
  { id: 'bs231', code: 'BS231', name: 'Mathematics III', kind: 'lecture' as const, faculty: 'Basic Science' },
  { id: 'bs232', code: 'BS232', name: 'Human Values', kind: 'lecture' as const, faculty: 'Dr. Palak Jain' },
  { id: 'ee232', code: 'EE232', name: 'Electrical Measurement & Instruments', kind: 'lecture' as const, faculty: 'Ms. Bhavini Sharma' },
  { id: 'ec234', code: 'EC234', name: 'Analog Electronics', kind: 'lecture' as const, faculty: 'Dr. Suriti Gupta' },
  { id: 'cs235', code: 'CS235', name: 'Object Oriented Programming', kind: 'lecture' as const, faculty: 'Ms Ruchi Hirat' },
  { id: 'cs236', code: 'CS236', name: 'Digital Logic Design', kind: 'lecture' as const, faculty: 'Dr. Swati Jain' },
  { id: 'ee232_lab', code: 'EE232(P)', name: 'Electrical Measurement Lab', kind: 'lab' as const, faculty: 'Ms. Bhavini Sharma' },
  { id: 'ec234_lab', code: 'EC234(P)', name: 'Analog Electronics Lab', kind: 'lab' as const, faculty: 'Dr. Suriti Gupta' },
  { id: 'cs235_lab', code: 'CS235(P)', name: 'OOP Lab (C++/Java)', kind: 'lab' as const, faculty: 'Ms Ruchi Hirat' },
  { id: 'cs236_lab', code: 'CS236(P)', name: 'Digital Logic Design Lab', kind: 'lab' as const, faculty: 'Dr. Swati Jain' },
  { id: 'activity', code: 'ACT', name: 'NCC / NSS / NSO / YOGA / Scout', kind: 'activity' as const, faculty: 'Sports & Activity' },
] as const;

export function normalizeCode(code: string): string {
  return String(code || '').toUpperCase().replace(/\s+/g, '');
}

export function resolveSubjectByCourseId<T extends { id: string; code: string }>(
  subjects: T[],
  courseId: string
): T | undefined {
  const byId = subjects.find((s) => s.id === courseId);
  if (byId) return byId;

  const expectedCode = COURSE_ID_TO_CODE[courseId] ?? courseId;
  const target = normalizeCode(expectedCode);
  return subjects.find((s) => normalizeCode(s.code) === target);
}

const SLOT_TAG_RE = /^\[slot:([^\]]+)\]\s*/;

export function parseSlotNote(rawNote: string | null | undefined): { slotKey: string | null; note: string } {
  const text = String(rawNote ?? '');
  const match = text.match(SLOT_TAG_RE);
  if (!match) return { slotKey: null, note: text };
  return { slotKey: match[1], note: text.slice(match[0].length) };
}

export function formatSlotNote(slotKey: string | null | undefined, note: string): string {
  const clean = String(note ?? '').trim().slice(0, 140);
  if (!slotKey) return clean;
  return clean ? `[slot:${slotKey}] ${clean}` : `[slot:${slotKey}]`;
}

export function getLocalISODate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftISODate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalISODate(dt);
}

export const TIMETABLE_DAYS = [
  { dayIndex: 1, name: 'Monday' },
  { dayIndex: 2, name: 'Tuesday' },
  { dayIndex: 3, name: 'Wednesday' },
  { dayIndex: 4, name: 'Thursday' },
  { dayIndex: 5, name: 'Friday' },
  { dayIndex: 6, name: 'Saturday' },
] as const;

export const OFFICIAL_LEGEND = [
  { code: 'BS231 (BSC)', courseId: 'bs231', title: 'Mathematics III', lpt: '2 + 0 + 1', faculty: 'Basic Science' },
  { code: 'BS232 (HSM)', courseId: 'bs232', title: 'Human Values', lpt: '2 + 0 + 0', faculty: 'Basic Science (Dr. Palak Jain)' },
  { code: 'EE232 (ESC)', courseId: 'ee232', title: 'Electrical Measurement & Instruments', lpt: '2 + 1 + 0', faculty: 'EE Dept (Ms. Bhavini Sharma)' },
  { code: 'EC234 (ESC)', courseId: 'ec234', title: 'Analog Electronics', lpt: '2 + 1 + 0', faculty: 'ECE Dept (Dr. Suriti Gupta)' },
  { code: 'CS235 (PCC)', courseId: 'cs235', title: 'Object Oriented Programming', lpt: '3 + 2 + 0', faculty: 'Ms Ruchi Hirat' },
  { code: 'CS236 (PCC)', courseId: 'cs236', title: 'Digital Logic Design', lpt: '3 + 2 + 0', faculty: 'Dr. Swati Jain' },
] as const;

export const WEEKLY_TIMETABLE: Record<number, TimetableSlot[]> = {
  1: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ec234', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'ee232_lab', kind: 'lab', batch: 'B' }, { courseId: 'cs236_lab', kind: 'lab', batch: 'A' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'lecture', batch: 'all' }] },
    { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
    { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] },
  ],
  2: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ec234', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'ee232_lab', kind: 'lab', batch: 'A' }, { courseId: 'cs235_lab', kind: 'lab', batch: 'B' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'ee232', kind: 'lecture', batch: 'all' }] },
    { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
    { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] },
  ],
  3: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'bs232', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'ec234_lab', kind: 'lab', batch: 'A' }, { courseId: 'cs236_lab', kind: 'lab', batch: 'B' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'tutorial', batch: 'all' }] },
    { start: '15:00', end: '17:00', label: '3–5 PM', colSpan: 2, entries: [{ courseId: 'cs235_lab', kind: 'lab', batch: 'A' }] },
  ],
  4: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'bs232', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'ec234_lab', kind: 'lab', batch: 'B' }, { courseId: 'cs236_lab', kind: 'lab', batch: 'A' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'lecture', batch: 'all' }] },
    { start: '15:00', end: '17:00', label: '3–5 PM', colSpan: 2, entries: [{ courseId: 'cs235_lab', kind: 'lab', batch: 'B' }] },
  ],
  5: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ee232', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'cs235_lab', kind: 'lab', batch: 'A' }, { courseId: 'cs236_lab', kind: 'lab', batch: 'B' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
    { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
    { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] },
  ],
  6: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [] },
    { start: '11:00', end: '12:00', label: '11–12 PM', colSpan: 1, entries: [] },
    { start: '12:00', end: '13:00', label: '12–1 PM', colSpan: 1, entries: [] },
    { start: '14:00', end: '16:00', label: '2–4 PM', colSpan: 2, entries: [{ courseId: 'activity', kind: 'activity', batch: 'all' }] },
    { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] },
  ],
};
