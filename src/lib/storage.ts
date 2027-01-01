import {
  BookingOption,
  Clinic,
  ClinicDatabase,
  ClinicDoctor,
  ClinicHoliday,
  ConsultationRecord,
  DEFAULT_WORKING_DAYS,
  Lab,
  PatientSummary,
  PLANS,
  PlanKey,
  SessionKey,
  STARTER_STOCK,
  StockItem,
  TokenBooking,
  WEEKDAY_LABELS,
} from '../types';

export const STORAGE_KEY = 'clinic_v1';
export const THEME_KEY = 'clinic_theme';

export const uid = (): string => Math.random().toString(36).slice(2, 8).toUpperCase();

export const ds = (d: Date): string => d.toLocaleDateString('en-CA');

export const today = (): string => ds(new Date());

export const addDays = (n: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return ds(d);
};

export const addMonths = (dateStr: string, n: number): string => {
  const x = new Date(dateStr + 'T00:00');
  x.setMonth(x.getMonth() + n);
  return ds(x);
};

export const fmtDate = (d: string): string => {
  if (!d) return '—';
  const parsed = new Date(d + 'T00:00');
  if (Number.isNaN(parsed.getTime())) return d;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const inr = (n: number | undefined | null): string =>
  '₹' + Number(n || 0).toLocaleString('en-IN');

export const mkStock = (name: string, unit: string, qty: number, low: number): StockItem => ({
  id: 'm' + Math.random().toString(36).slice(2, 8),
  name,
  unit,
  qty,
  low,
});

export const mkClinic = (overrides: Partial<Clinic>): Clinic => ({
  id: 'c' + uid(),
  name: '',
  doctor: '',
  spec: '',
  city: '',
  address: '',
  phone: '',
  fee: 300,
  max: 20,
  morning: '9:00 AM – 1:00 PM',
  afternoon: '',
  evening: '5:00 PM – 8:00 PM',
  workingDays: [...DEFAULT_WORKING_DAYS],
  pin: '1234',
  staff: [],
  stock: [],
  sub: null,
  ...overrides,
});

export const createDefaultDatabase = (): ClinicDatabase => ({
  clinics: [
    mkClinic({
      id: 'c1',
      name: 'City Care Clinic',
      doctor: 'Dr. A. Sharma',
      spec: 'General Physician (MBBS, MD)',
      city: 'Kolkata',
      address: '12 Park Street',
      phone: '9800000001',
      sub: { plan: 'Yearly', expires: addDays(365), suspended: false },
      stock: STARTER_STOCK.map((item) => mkStock(...item)),
      staff: [
        { id: 's1', name: 'Dr. A. Sharma', role: 'doctor', pin: '1234' },
        { id: 's2', name: 'Reena', role: 'cashier', pin: '2222' },
        { id: 's3', name: 'Priya', role: 'rec1', pin: '3333' },
      ],
    }),
  ],
  tokens: [],
  records: [],
  admin: { pin: '9999' },
  subs: [],
});

export function migrateDatabase(raw: unknown): ClinicDatabase {
  if (!raw || typeof raw !== 'object') return createDefaultDatabase();
  const d = structuredClone(raw) as ClinicDatabase & { s?: Partial<Clinic> & { clinic?: string } };

  if (d.s && !d.clinics) {
    d.clinics = [
      mkClinic({
        id: 'c1',
        ...d.s,
        name: d.s.clinic || d.s.name || 'Clinic',
      }),
    ];
    delete d.s;
    d.tokens = (d.tokens || []).map((t) => ({ ...t, clinic: 'c1' }));
    d.records = (d.records || []).map((r) => ({ ...r, clinic: 'c1' }));
  }

  if (!Array.isArray(d.clinics)) d.clinics = [];
  if (!Array.isArray(d.tokens)) d.tokens = [];
  if (!Array.isArray(d.records)) d.records = [];
  if (!Array.isArray(d.subs)) d.subs = [];
  if (!d.admin || !d.admin.pin) d.admin = { pin: '9999' };

  d.clinics = d.clinics.map((c) => {
    const staff = (c.staff || []).map((s) => {
      const legacyRole = s.role as string;
      if (legacyRole === 'admin') return { ...s, role: 'doctor' as const };
      if (legacyRole === 'reception') return { ...s, role: 'cashier' as const };
      return s;
    });
    return {
      ...c,
      stock: Array.isArray(c.stock) ? c.stock : [],
      sub: c.sub || { plan: 'Free trial (14 days)', expires: addDays(30), suspended: false },
      staff:
        staff.length > 0
          ? staff
          : [{ id: 's' + uid(), name: c.doctor || 'Admin', role: 'doctor' as const, pin: c.pin || '1234' }],
    };
  });

  return d;
}

export function loadDatabase(): ClinicDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return migrateDatabase(JSON.parse(raw));
  } catch {
    // Fallback to defaults
  }
  return createDefaultDatabase();
}

export function saveDatabase(db: ClinicDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors
  }
}

export const getClinic = (db: ClinicDatabase, id: string | null | undefined): Clinic =>
  db.clinics.find((c) => c.id === id) ||
  mkClinic({ id: id || '', name: '(removed clinic)', fee: 0, max: 0, morning: '', evening: '', pin: '' });

export const clinicLabel = (c: Clinic): string => c.name + (c.city ? ' – ' + c.city : '');

export const isClinicActive = (c: Clinic): boolean =>
  Boolean(c.sub && !c.sub.suspended && c.sub.expires >= today());

export const getActiveClinics = (db: ClinicDatabase): Clinic[] => db.clinics.filter(isClinicActive);

export const daysLeft = (c: Clinic): number => {
  if (!c.sub) return -1;
  return Math.round(
    (new Date(c.sub.expires + 'T00:00').getTime() - new Date(today() + 'T00:00').getTime()) / 864e5
  );
};

export const isLabActive = (l: Lab): boolean =>
  Boolean(!l.suspended && l.sub && l.sub.expires >= today());

export const labDaysLeft = (l: Lab): number => {
  if (!l.sub) return -1;
  return Math.round(
    (new Date(l.sub.expires + 'T00:00').getTime() - new Date(today() + 'T00:00').getTime()) / 864e5
  );
};

export function applyPlanToClinic(
  db: ClinicDatabase,
  clinicId: string,
  planKey: Exclude<PlanKey, 'custom'>,
  method: string,
  ref: string
): ClinicDatabase {
  const p = PLANS[planKey];
  const nextClinics = db.clinics.map((c) => {
    if (c.id !== clinicId) return c;
    const base = c.sub && c.sub.expires >= today() ? c.sub.expires : today();
    const to = p.days ? addDaysFrom(base, p.days) : addMonths(base, p.months || 1);
    return {
      ...c,
      sub: { plan: p.name, expires: to, suspended: false },
    };
  });
  const target = db.clinics.find((c) => c.id === clinicId);
  const updated = nextClinics.find((c) => c.id === clinicId);
  if (!target || !updated || !updated.sub) return { ...db, clinics: nextClinics };
  const base = target.sub && target.sub.expires >= today() ? target.sub.expires : today();
  return {
    ...db,
    clinics: nextClinics,
    subs: [
      ...db.subs,
      {
        id: uid(),
        clinic: target.id,
        clinicName: target.name,
        plan: p.name,
        amount: p.price,
        from: base,
        to: updated.sub.expires,
        date: today(),
        method,
        ref,
      },
    ],
  };
}

function addDaysFrom(dateStr: string, days: number): string {
  const x = new Date(dateStr + 'T00:00');
  x.setDate(x.getDate() + days);
  return ds(x);
}

export const usedTokens = (
  db: ClinicDatabase,
  clinicId: string,
  date: string,
  session: SessionKey
): number =>
  db.tokens.filter(
    (t) => t.clinic === clinicId && t.date === date && t.session === session && t.status !== 'cancelled'
  ).length;

export const historyOfPatient = (
  db: ClinicDatabase,
  phone: string,
  clinicId?: string
): ConsultationRecord[] =>
  db.records
    .filter((r) => r.phone === phone && (!clinicId || r.clinic === clinicId))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);

export const patientsForClinic = (db: ClinicDatabase, clinicId: string): PatientSummary[] => {
  const map: Record<string, PatientSummary> = {};
  db.tokens
    .filter((t) => t.clinic === clinicId)
    .slice()
    .sort((a, b) => a.created - b.created)
    .forEach((t) => {
      const key = t.phone || `tok:${t.id}`;
      map[key] = {
        phone: t.phone,
        name: t.name,
        age: t.age,
        gender: t.gender,
        visits: 0,
      };
    });
  db.records
    .filter((r) => r.clinic === clinicId)
    .forEach((r) => {
      if (!r.phone) return;
      if (!map[r.phone]) {
        map[r.phone] = { phone: r.phone, name: r.name, age: '', gender: '', visits: 0 };
      }
      map[r.phone].visits += 1;
    });
  return Object.values(map);
};

export function getClinicBookingOption(clinic?: Clinic | null): BookingOption {
  return clinic?.bookingOption === 'option2' ? 'option2' : 'option1';
}

export function addSampleDataToClinic(db: ClinicDatabase, clinicId: string): ClinicDatabase {
  const c = getClinic(db, clinicId);
  const t0 = today();
  const d1 = addDays(-14);
  const d2 = addDays(-3);

  const mk = (
    date: string,
    session: SessionKey,
    no: number,
    name: string,
    phone: string,
    age: number,
    gender: string,
    reason: string,
    method: 'upi' | 'card' | 'cash',
    status: TokenBooking['status']
  ): TokenBooking => ({
    id: uid(),
    clinic: clinicId,
    date,
    session,
    no,
    name,
    phone,
    age,
    gender,
    reason,
    fee: c.fee,
    method,
    pay: method === 'cash' ? 'pending' : 'paid',
    txn: method === 'cash' ? '' : 'TXN' + uid(),
    status,
    created: Date.now() - Math.floor(Math.random() * 1e6),
  });

  const a = mk(d1, 'morning', 1, 'Ravi Kumar', '9876500001', 42, 'Male', 'Fever and cough', 'upi', 'done');
  const b = mk(d2, 'evening', 1, 'Ravi Kumar', '9876500001', 42, 'Male', 'Follow-up, BP check', 'card', 'done');

  const newTokens = [
    a,
    b,
    mk(t0, 'morning', 1, 'Anita Das', '9876500002', 29, 'Female', 'Skin rash', 'upi', 'waiting'),
    mk(t0, 'morning', 2, 'Ravi Kumar', '9876500001', 42, 'Male', 'Cough not fully gone', 'cash', 'waiting'),
    mk(t0, 'evening', 1, 'Meena Iyer', '9876500003', 61, 'Female', 'Knee pain', 'upi', 'waiting'),
  ];

  const newRecords: ConsultationRecord[] = [
    {
      id: uid(),
      clinic: clinicId,
      tokenId: a.id,
      phone: a.phone,
      name: a.name,
      date: d1,
      created: Date.now() - 864e5 * 14,
      vitals: 'BP 138/88, Temp 101°F',
      diagnosis: 'Viral fever with productive cough',
      meds: [
        { n: 'Paracetamol 650 mg', d: '1-1-1 after food', days: '3' },
        { n: 'Cetirizine 10 mg', d: '0-0-1', days: '5' },
        { n: 'Ambroxol syrup 100 ml', d: '10 ml twice daily', days: '5' },
      ],
      treatment: 'Steam inhalation, plenty of fluids',
      advice: 'Rest. Return if fever lasts beyond 3 days.',
      follow: '',
      by: c.doctor,
      role: 'doctor',
    },
    {
      id: uid(),
      clinic: clinicId,
      tokenId: b.id,
      phone: b.phone,
      name: b.name,
      date: d2,
      created: Date.now() - 864e5 * 3,
      vitals: 'BP 142/90, Wt 78 kg',
      diagnosis: 'Stage 1 hypertension (newly noted)',
      meds: [{ n: 'Amlodipine 5 mg', d: '1-0-0', days: '30' }],
      treatment: 'Blood tests ordered: lipid profile, HbA1c',
      advice: 'Cut salt, walk 30 min daily.',
      follow: addDays(27),
      by: c.doctor,
      role: 'doctor',
    },
  ];

  return {
    ...db,
    tokens: [...db.tokens, ...newTokens],
    records: [...db.records, ...newRecords],
  };
}

export function exportDatabaseJson(db: ClinicDatabase): void {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `clinic-token-backup-${today()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function getHolidayForDate(clinic: Clinic | null | undefined, dateStr: string): ClinicHoliday | null {
  if (!clinic || !Array.isArray(clinic.holidays) || !dateStr) return null;
  return clinic.holidays.find((h) => h.from <= dateStr && dateStr <= h.to) || null;
}

export function getUpcomingHolidays(clinic: Clinic | null | undefined): ClinicHoliday[] {
  if (!clinic || !Array.isArray(clinic.holidays)) return [];
  const t = today();
  return clinic.holidays
    .filter((h) => h.to >= t)
    .slice()
    .sort((a, b) => a.from.localeCompare(b.from));
}

export function formatHolidayRange(h: ClinicHoliday): string {
  if (!h.to || h.from === h.to) return fmtDate(h.from);
  return `${fmtDate(h.from)} – ${fmtDate(h.to)}`;
}

export function normalizeWorkingDays(days?: number[] | null): number[] {
  if (!Array.isArray(days)) return [];
  const unique = new Set<number>();
  days.forEach((d) => {
    const n = Math.round(Number(d));
    if (Number.isFinite(n) && n >= 0 && n <= 6) unique.add(n);
  });
  return Array.from(unique).sort((a, b) => a - b);
}

export function isDateOnWorkingDay(
  dateStr: string,
  workingDays?: number[] | null
): boolean {
  if (!dateStr) return true;
  const normalized = normalizeWorkingDays(workingDays);
  if (normalized.length === 0 || normalized.length === 7) return true;
  const parsed = new Date(dateStr + 'T00:00');
  if (Number.isNaN(parsed.getTime())) return true;
  return normalized.includes(parsed.getDay());
}

export function isClinicWorkingDay(
  clinic: Clinic | null | undefined,
  dateStr: string
): boolean {
  if (!clinic) return true;
  return isDateOnWorkingDay(dateStr, clinic.workingDays);
}

export function formatWorkingDays(days?: number[] | null): string {
  const normalized = normalizeWorkingDays(days);
  if (normalized.length === 0 || normalized.length === 7) return 'All days (Sun–Sat)';
  const labelMap = new Map(WEEKDAY_LABELS.map((w) => [w.day, w.short]));
  const monToSunOrder = [1, 2, 3, 4, 5, 6, 0].filter((d) => normalized.includes(d));
  const isMonToSat =
    monToSunOrder.length === 6 &&
    monToSunOrder.every((d, i) => d === [1, 2, 3, 4, 5, 6][i]);
  if (isMonToSat) return 'Mon – Sat';
  const isMonToFri =
    monToSunOrder.length === 5 &&
    monToSunOrder.every((d, i) => d === [1, 2, 3, 4, 5][i]);
  if (isMonToFri) return 'Mon – Fri';
  return monToSunOrder.map((d) => labelMap.get(d) || '').filter(Boolean).join(', ');
}

/**
 * Converts 24-hour time tokens (e.g. "09:00 – 13:00", "17:00 – 20:00")
 * into 12-hour AM/PM format (e.g. "9:00 AM – 1:00 PM", "5:00 PM – 8:00 PM").
 * Leaves strings that already specify AM/PM intact.
 */
export function formatTime12Hour(raw?: string | null): string {
  const input = String(raw || '').trim();
  if (!input) return '';
  return input.replace(
    /\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*[AaPp][Mm]\b)/g,
    (_match, hStr: string, mStr: string) => {
      const hour24 = Number(hStr);
      const period = hour24 >= 12 ? 'PM' : 'AM';
      const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
      return `${hour12}:${mStr} ${period}`;
    }
  );
}

export function sanitizeDoctorId(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 40);
}

/**
 * Canonical slot/queue key for a doctor inside a clinic.
 * Primary/legacy doctor maps to '' so existing slot IDs stay `${date}_${session}`.
 */
export function normalizeDoctorKey(raw?: string | null): string {
  const clean = sanitizeDoctorId(raw);
  return !clean || clean === 'primary' ? '' : clean;
}

export function sanitizeClinicDoctors(
  doctors?: ClinicDoctor[] | null
): ClinicDoctor[] {
  if (!Array.isArray(doctors)) return [];
  const seen = new Set<string>();
  const out: ClinicDoctor[] = [];
  for (const d of doctors) {
    if (!d || typeof d !== 'object') continue;
    const name = String(d.name || '').trim().slice(0, 120);
    if (!name) continue;
    const rawId = sanitizeDoctorId(d.id) || `d${uid().toLowerCase()}`;
    if (seen.has(rawId)) continue;
    seen.add(rawId);
    const entry: ClinicDoctor = {
      id: rawId,
      name,
      spec: String(d.spec || '').trim().slice(0, 160),
    };
    const img = String(d.doctorImage || '').trim();
    if (img && img.length <= 320000) {
      entry.doctorImage = img;
    }
    const morning = formatTime12Hour(String(d.morning || '')).slice(0, 60);
    const afternoon = formatTime12Hour(String(d.afternoon || '')).slice(0, 60);
    const evening = formatTime12Hour(String(d.evening || '')).slice(0, 60);
    if (morning) entry.morning = morning;
    if (afternoon) entry.afternoon = afternoon;
    if (evening) entry.evening = evening;
    out.push(entry);
    if (out.length >= 20) break;
  }
  return out;
}

export function getClinicDoctors(clinic?: Clinic | null): ClinicDoctor[] {
  if (!clinic) return [];
  const primaryName = String(clinic.doctor || '').trim();
  const extras = sanitizeClinicDoctors(clinic.doctors).filter(
    (d) => d.id !== 'primary' && d.name.trim()
  );
  if (!primaryName) {
    return extras;
  }
  const primary: ClinicDoctor = {
    id: 'primary',
    name: primaryName,
    spec: String(clinic.spec || '').trim(),
    doctorImage: clinic.doctorImage || '',
    morning: formatTime12Hour(clinic.morning),
    afternoon: formatTime12Hour(clinic.afternoon || ''),
    evening: formatTime12Hour(clinic.evening),
  };
  return [primary, ...extras];
}

export function hasCustomDoctorTimings(doctor?: ClinicDoctor | null): boolean {
  if (!doctor || doctor.id === 'primary') return false;
  return Boolean(
    (doctor.morning || '').trim() ||
      (doctor.afternoon || '').trim() ||
      (doctor.evening || '').trim()
  );
}

export function getDoctorTimings(
  clinic?: Clinic | null,
  doctor?: ClinicDoctor | null
): { morning: string; afternoon: string; evening: string } {
  if (!clinic) return { morning: '', afternoon: '', evening: '' };
  if (doctor && doctor.id !== 'primary' && hasCustomDoctorTimings(doctor)) {
    return {
      morning: formatTime12Hour(doctor.morning || ''),
      afternoon: formatTime12Hour(doctor.afternoon || ''),
      evening: formatTime12Hour(doctor.evening || ''),
    };
  }
  return {
    morning: formatTime12Hour(clinic.morning),
    afternoon: formatTime12Hour(clinic.afternoon || ''),
    evening: formatTime12Hour(clinic.evening),
  };
}

export function clinicSlotKey(
  clinicId: string,
  date: string,
  session: SessionKey,
  doctorId?: string | null
): string {
  const dk = normalizeDoctorKey(doctorId);
  return dk ? `${clinicId}|${date}|${session}|${dk}` : `${clinicId}|${date}|${session}`;
}

export function isDoctorOnDuty(clinic?: Clinic | null, doctorId?: string | null): boolean {
  if (!clinic?.doctorDuty) return false;
  const key = normalizeDoctorKey(doctorId) || 'primary';
  return clinic.doctorDuty[key] === true;
}

export function isAnyDoctorOnDuty(clinic?: Clinic | null): boolean {
  if (!clinic?.doctorDuty) return false;
  const docs = getClinicDoctors(clinic);
  if (docs.length === 0) return false;
  return docs.some((d) => isDoctorOnDuty(clinic, d.id));
}
