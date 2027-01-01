import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BookingOption,
  Clinic,
  ClinicDoctor,
  ClinicDoctorRating,
  ClinicHoliday,
  ClinicLabTest,
  ConsultationRecord,
  Lab,
  LAB_PLANS,
  LabOrderStatus,
  LabReport,
  LabReportStatus,
  LabReportValue,
  LabRole,
  LabStaffMember,
  LabSubscriptionPayment,
  LabTestOrder,
  PaymentMethod,
  PaymentState,
  PlanKey,
  PLANS,
  RatingTickLevel,
  SessionKey,
  StaffMember,
  StaffRole,
  STARTER_LAB_TESTS,
  STARTER_STOCK,
  StockItem,
  SubscriptionPayment,
  TenureUnit,
  TokenBooking,
} from '../types';
import {
  addDays,
  addMonths,
  clinicSlotKey,
  formatTime12Hour,
  isDateOnWorkingDay,
  normalizeDoctorKey,
  normalizeWorkingDays,
  sanitizeClinicDoctors,
  today,
  uid,
} from './storage';
import { computeScoreFromTicks } from './ratings';
import {
  auth,
  db,
  handleFirestoreError,
  isMobileAuthEmail,
  mobileToAuthEmail,
  normalizeMobileInput,
  OperationType,
} from './firebase';

export interface CloudClinic extends Clinic {
  staffRoles: Record<string, StaffRole>;
  ownerEmail: string;
}

export interface SlotCounter {
  id: string;
  clinicId: string;
  date: string;
  session: SessionKey;
  bookedCount: number;
  nextNo: number;
}

export function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export function slotDocId(date: string, session: SessionKey, doctorId?: string): string {
  const dk = normalizeDoctorKey(doctorId);
  return dk ? `${date}_${session}_${dk}` : `${date}_${session}`;
}

export function mapClinicDoc(id: string, data: Record<string, unknown>): CloudClinic {
  return {
    id,
    name: String(data.name || ''),
    doctor: String(data.doctor || ''),
    spec: String(data.spec || ''),
    city: String(data.city || ''),
    address: String(data.address || ''),
    phone: String(data.phone || ''),
    fee: Number(data.fee || 0),
    max: Number(data.max || 20),
    morning: formatTime12Hour(String(data.morning || '9:00 AM – 1:00 PM')),
    afternoon: typeof data.afternoon === 'string' ? formatTime12Hour(data.afternoon) : '',
    evening: formatTime12Hour(String(data.evening || '5:00 PM – 8:00 PM')),
    workingDays: Array.isArray(data.workingDays)
      ? normalizeWorkingDays(data.workingDays as number[])
      : [],
    sub: {
      plan: String(data.subPlan || 'Free trial (14 days)'),
      expires: String(data.subExpires || today()),
      suspended: Boolean(data.subSuspended),
    },
    ownerEmail: String(data.ownerEmail || ''),
    staffRoles: (data.staffRoles as Record<string, StaffRole>) || {},
    doctorImage: String(data.doctorImage || ''),
    doctors: Array.isArray(data.doctors)
      ? sanitizeClinicDoctors(data.doctors as ClinicDoctor[])
      : [],
    doctorDuty:
      data.doctorDuty && typeof data.doctorDuty === 'object' && !Array.isArray(data.doctorDuty)
        ? Object.entries(data.doctorDuty as Record<string, unknown>).reduce<Record<string, boolean>>(
            (acc, [k, v]) => {
              if (/^[a-zA-Z0-9_-]{1,64}$/.test(k) && typeof v === 'boolean') {
                acc[k] = v;
              }
              return acc;
            },
            {}
          )
        : {},
    holidays: Array.isArray(data.holidays)
      ? data.holidays
          .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
          .map((h) => ({
            id: String(h.id || uid()),
            from: String(h.from || ''),
            to: String(h.to || h.from || ''),
            note: String(h.note || ''),
          }))
          .filter((h) => h.from && h.to)
      : [],
    repeatDays: typeof data.repeatDays === 'number' ? data.repeatDays : 7,
    repeatFee: typeof data.repeatFee === 'number' ? data.repeatFee : 0,
    upiId: typeof data.upiId === 'string' ? data.upiId.trim() : '',
    bookingOption: data.bookingOption === 'option2' ? 'option2' : 'option1',
    staff: [],
    stock: [],
  };
}

export function mapTokenDoc(id: string, data: Record<string, unknown>): TokenBooking & { ownerUid: string } {
  return {
    id,
    clinic: String(data.clinicId || ''),
    ownerUid: String(data.ownerUid || ''),
    doctorId: normalizeDoctorKey(String(data.doctorId || '')),
    doctorName: String(data.doctorName || ''),
    name: String(data.name || ''),
    phone: String(data.phone || ''),
    age: Number(data.age || 0),
    gender: String(data.gender || 'Female'),
    reason: String(data.reason || ''),
    date: String(data.date || today()),
    session: (data.session === 'evening'
      ? 'evening'
      : data.session === 'afternoon'
        ? 'afternoon'
        : 'morning') as SessionKey,
    fee: Number(data.fee || 0),
    no: Number(data.no || 1),
    method: (data.method === 'card' || data.method === 'upi' ? data.method : 'cash') as PaymentMethod,
    pay: (data.pay === 'paid' ? 'paid' : 'pending') as PaymentState,
    at: (data.at === 'clinic' || data.at === 'online' ? data.at : '') as '' | 'clinic' | 'online',
    txn: String(data.txn || ''),
    status: (data.status as TokenBooking['status']) || 'waiting',
    walkin: Boolean(data.walkin),
    addedBy: String(data.addedBy || ''),
    paidBy: String(data.paidBy || ''),
    refund: Boolean(data.refund),
    refundDone: Boolean(data.refundDone),
    refundUpiId: typeof data.refundUpiId === 'string' ? data.refundUpiId.trim() : '',
    refundMethod:
      data.refundMethod === 'upi' || data.refundMethod === 'cash' ? data.refundMethod : '',
    refundTxn: typeof data.refundTxn === 'string' ? data.refundTxn : '',
    refundBy: typeof data.refundBy === 'string' ? data.refundBy : '',
    refundVerified: Boolean(data.refundVerified),
    visitType: data.visitType === 'repeat' ? 'repeat' : 'new',
    prevVisitDate: String(data.prevVisitDate || ''),
    repeatRefId: String(data.repeatRefId || ''),
    repeatRefType:
      data.repeatRefType === 'record' || data.repeatRefType === 'token'
        ? data.repeatRefType
        : '',
    emergency: Boolean(data.emergency),
    emergencyLabel: String(data.emergencyLabel || ''),
    insertAfterNo: typeof data.insertAfterNo === 'number' ? data.insertAfterNo : 0,
    created: tsToMs(data.createdAt),
  };
}

export function mapRecordDoc(
  id: string,
  data: Record<string, unknown>
): ConsultationRecord & { ownerUid: string } {
  return {
    id,
    clinic: String(data.clinicId || ''),
    tokenId: data.tokenId ? String(data.tokenId) : null,
    ownerUid: String(data.ownerUid || ''),
    phone: String(data.phone || ''),
    name: String(data.name || ''),
    date: String(data.date || today()),
    vitals: String(data.vitals || ''),
    diagnosis: String(data.diagnosis || ''),
    meds: Array.isArray(data.meds) ? data.meds : [],
    treatment: String(data.treatment || ''),
    advice: String(data.advice || ''),
    follow: String(data.follow || ''),
    by: String(data.by || ''),
    role: (data.role as StaffRole) || 'doctor',
    created: tsToMs(data.createdAt),
  };
}

export function mapSubDoc(id: string, data: Record<string, unknown>): SubscriptionPayment {
  return {
    id,
    clinic: String(data.clinicId || ''),
    clinicName: String(data.clinicName || ''),
    plan: String(data.plan || ''),
    amount: Number(data.amount || 0),
    from: String(data.from || ''),
    to: String(data.to || ''),
    date: String(data.date || ''),
    method: String(data.method || ''),
    ref: String(data.ref || ''),
  };
}

function addDaysFrom(dateStr: string, days: number): string {
  const x = new Date(dateStr + 'T00:00');
  x.setDate(x.getDate() + days);
  return x.toLocaleDateString('en-CA');
}

export function formatTenureLabel(value: number, unit: TenureUnit): string {
  const safeVal = Math.max(1, Math.round(value || 1));
  const singular = unit === 'days' ? 'day' : unit === 'months' ? 'month' : 'year';
  return `${safeVal} ${safeVal === 1 ? singular : unit}`;
}

export function computeCustomPlanExpiry(
  currentExpiry: string | null,
  options: {
    planName?: string;
    price: number;
    tenureValue: number;
    tenureUnit: TenureUnit;
  }
): { from: string; to: string; planName: string; price: number } {
  const safeVal = Math.max(1, Math.min(1200, Math.round(options.tenureValue || 1)));
  const base = currentExpiry && currentExpiry >= today() ? currentExpiry : today();
  let to: string;
  if (options.tenureUnit === 'days') {
    to = addDaysFrom(base, safeVal);
  } else if (options.tenureUnit === 'months') {
    to = addMonths(base, safeVal);
  } else {
    to = addMonths(base, safeVal * 12);
  }
  const label = (options.planName || '').trim() || `Custom (${formatTenureLabel(safeVal, options.tenureUnit)})`;
  return {
    from: base,
    to,
    planName: label.slice(0, 80),
    price: Math.max(0, Math.min(1000000, Math.round(Number(options.price) || 0))),
  };
}

export function computePlanExpiry(currentExpiry: string | null, planKey: Exclude<PlanKey, 'custom'>): { from: string; to: string; planName: string; price: number } {
  const p = PLANS[planKey];
  return computeCustomPlanExpiry(currentExpiry, {
    planName: p.name,
    price: p.price,
    tenureValue: p.tenureValue,
    tenureUnit: p.tenureUnit,
  });
}

export async function seedStarterClinic(adminEmail: string): Promise<void> {
  const clinicId = 'c1';
  const clinicRef = doc(db, 'clinics', clinicId);
  try {
    const existing = await getDoc(clinicRef);
    if (existing.exists()) return;

    const batch = writeBatch(db);
    const emailKey = adminEmail.toLowerCase();
    batch.set(clinicRef, {
      name: 'City Care Clinic',
      doctor: 'Dr. A. Sharma',
      spec: 'General Physician (MBBS, MD)',
      city: 'Kolkata',
      address: '12 Park Street',
      phone: '9800000001',
      fee: 300,
      max: 20,
      morning: '9:00 AM – 1:00 PM',
      evening: '5:00 PM – 8:00 PM',
      subPlan: 'Yearly',
      subExpires: addDays(365),
      subSuspended: false,
      ownerEmail: emailKey,
      staffRoles: { [emailKey]: 'clinic_admin' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const staffRef = doc(db, 'clinics', clinicId, 'staff', 's_owner');
    batch.set(staffRef, {
      name: 'Clinic Administrator',
      email: emailKey,
      role: 'clinic_admin',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    STARTER_STOCK.slice(0, 8).forEach(([name, unit, qty, low], i) => {
      const mRef = doc(db, 'clinics', clinicId, 'stock', `med_${i + 1}`);
      batch.set(mRef, {
        name,
        unit,
        qty,
        low,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `clinics/${clinicId}`);
  }
}

export async function createClinicInCloud(input: {
  name: string;
  doctor: string;
  spec: string;
  city: string;
  address: string;
  phone: string;
  fee: number;
  max: number;
  morning: string;
  afternoon?: string;
  evening: string;
  workingDays?: number[];
  adminName?: string;
  doctorEmail: string;
  doctorImage?: string;
  doctors?: ClinicDoctor[];
  repeatDays?: number;
  repeatFee?: number;
  upiId?: string;
  bookingOption?: BookingOption;
  planName?: string;
  price: number;
  tenureValue: number;
  tenureUnit: TenureUnit;
  method: string;
}): Promise<string> {
  const clinicId = 'c' + uid();
  const subId = 'sub' + uid();
  const staffId = 's' + uid();
  const emailLower = input.doctorEmail.trim().toLowerCase();
  const cleanUpi = (input.upiId || '').replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
  if (cleanUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanUpi)) {
    throw new Error('Enter a valid doctor UPI ID (e.g. drsharma@okaxis) or leave it blank.');
  }
  const { from, to, planName, price } = computeCustomPlanExpiry(null, {
    planName: input.planName,
    price: input.price,
    tenureValue: input.tenureValue,
    tenureUnit: input.tenureUnit,
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'clinics', clinicId), {
      name: input.name.slice(0, 120),
      doctor: input.doctor.slice(0, 120),
      spec: input.spec.slice(0, 160),
      city: input.city.slice(0, 80),
      address: input.address.slice(0, 240),
      phone: input.phone.slice(0, 20),
      fee: Math.max(0, Math.min(100000, input.fee)),
      max: Math.max(1, Math.min(500, input.max)),
      morning: formatTime12Hour(input.morning.slice(0, 60)) || '9:00 AM – 1:00 PM',
      afternoon: formatTime12Hour((input.afternoon || '').trim()).slice(0, 60),
      evening: formatTime12Hour(input.evening.slice(0, 60)) || '5:00 PM – 8:00 PM',
      workingDays: normalizeWorkingDays(input.workingDays),
      subPlan: planName,
      subExpires: to,
      subSuspended: false,
      ownerEmail: emailLower,
      staffRoles: emailLower ? { [emailLower]: 'clinic_admin' } : {},
      upiId: cleanUpi,
      doctorImage: input.doctorImage || '',
      ...(sanitizeClinicDoctors(input.doctors).length > 0
        ? { doctors: sanitizeClinicDoctors(input.doctors) }
        : {}),
      repeatDays: Math.max(0, Math.min(365, Math.round(input.repeatDays ?? 7))),
      repeatFee: Math.max(0, Math.min(100000, Math.round(input.repeatFee ?? 0))),
      bookingOption: input.bookingOption === 'option2' ? 'option2' : 'option1',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (emailLower) {
      batch.set(doc(db, 'clinics', clinicId, 'staff', staffId), {
        name: (input.adminName || '').trim().slice(0, 100) || 'Clinic Administrator',
        email: emailLower,
        role: 'clinic_admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'subs', subId), {
      clinicId,
      clinicName: input.name.slice(0, 120),
      plan: planName,
      amount: price,
      from,
      to,
      date: today(),
      method: input.method.slice(0, 60),
      ref: '',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return clinicId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clinics/${clinicId}`);
  }
}

export async function renewClinicSubscription(
  clinic: CloudClinic,
  options: {
    planName?: string;
    price: number;
    tenureValue: number;
    tenureUnit: TenureUnit;
  },
  method: string,
  ref: string
): Promise<string> {
  const { from, to, planName, price } = computeCustomPlanExpiry(clinic.sub?.expires || null, options);
  const subId = 'sub' + uid();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'clinics', clinic.id), {
      subPlan: planName,
      subExpires: to,
      subSuspended: false,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'subs', subId), {
      clinicId: clinic.id,
      clinicName: clinic.name.slice(0, 120),
      plan: planName,
      amount: price,
      from,
      to,
      date: today(),
      method: method.slice(0, 60),
      ref: ref.slice(0, 120),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return to;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinics/${clinic.id}`);
  }
}

export async function toggleClinicSuspend(clinic: CloudClinic): Promise<void> {
  try {
    await updateDoc(doc(db, 'clinics', clinic.id), {
      subSuspended: !clinic.sub?.suspended,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinics/${clinic.id}`);
  }
}

export async function deleteClinicDoc(clinicId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clinics', clinicId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clinics/${clinicId}`);
  }
}

export async function updateClinicHolidays(
  clinicId: string,
  holidays: ClinicHoliday[]
): Promise<void> {
  const sanitized = holidays
    .slice(0, 30)
    .map((h) => ({
      id: (h.id || uid()).slice(0, 40),
      from: h.from,
      to: h.to >= h.from ? h.to : h.from,
      note: (h.note || '').trim().slice(0, 120),
    }))
    .sort((a, b) => a.from.localeCompare(b.from));

  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      holidays: sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinics/${clinicId}`);
  }
}

export async function updateClinicSettings(
  clinicId: string,
  patch: {
    name: string;
    doctor: string;
    spec: string;
    city: string;
    address: string;
    phone: string;
    fee: number;
    max: number;
    morning: string;
    afternoon?: string;
    evening: string;
    workingDays?: number[];
    upiId?: string;
    doctorImage?: string;
    doctors?: ClinicDoctor[];
    repeatDays?: number;
    repeatFee?: number;
  }
): Promise<void> {
  const payload: Record<string, unknown> = { ...patch };
  if (typeof patch.afternoon === 'string') {
    payload.afternoon = patch.afternoon.trim().slice(0, 60);
  }
  if (Array.isArray(patch.workingDays)) {
    payload.workingDays = normalizeWorkingDays(patch.workingDays);
  }
  if (Array.isArray(patch.doctors)) {
    payload.doctors = sanitizeClinicDoctors(patch.doctors);
  }
  if (typeof patch.upiId === 'string') {
    const cleanUpi = patch.upiId.replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
    if (cleanUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanUpi)) {
      throw new Error('Enter a valid doctor UPI ID (e.g. drsharma@okaxis) or leave it blank.');
    }
    payload.upiId = cleanUpi;
  }
  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinics/${clinicId}`);
  }
}

export async function updateDoctorDutyCloud(
  clinicId: string,
  currentDuty: Record<string, boolean> | undefined,
  doctorId: string,
  onDuty: boolean
): Promise<void> {
  const key = normalizeDoctorKey(doctorId) || 'primary';
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key)) {
    throw new Error('Invalid doctor identifier.');
  }
  const nextDuty: Record<string, boolean> = {};
  if (currentDuty && typeof currentDuty === 'object') {
    for (const [k, v] of Object.entries(currentDuty)) {
      if (/^[a-zA-Z0-9_-]{1,64}$/.test(k) && typeof v === 'boolean') {
        nextDuty[k] = v;
      }
    }
  }
  nextDuty[key] = Boolean(onDuty);
  if (Object.keys(nextDuty).length > 25) {
    throw new Error('Too many doctor status entries.');
  }
  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      doctorDuty: nextDuty,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinics/${clinicId}`);
  }
}

export async function updateClinicUpiIdCloud(clinicId: string, rawUpiId: string): Promise<string> {
  const cleanUpi = rawUpiId.replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
  if (cleanUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanUpi)) {
    throw new Error('Enter a valid UPI ID (e.g. drsharma@okaxis) or leave blank to disable online UPI.');
  }
  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      upiId: cleanUpi,
      updatedAt: serverTimestamp(),
    });
    return cleanUpi;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinics/${clinicId}`);
  }
}

export async function addStaffMemberCloud(
  clinic: CloudClinic,
  name: string,
  email: string,
  role: StaffRole
): Promise<void> {
  const emailLower = email.trim().toLowerCase();
  const staffId = 's' + uid();
  const nextRoles = { ...clinic.staffRoles, [emailLower]: role };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'clinics', clinic.id, 'staff', staffId), {
      name: name.trim().slice(0, 100),
      email: emailLower.slice(0, 160),
      role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'clinics', clinic.id), {
      staffRoles: nextRoles,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `clinics/${clinic.id}/staff/${staffId}`);
  }
}

export async function removeStaffMemberCloud(
  clinic: CloudClinic,
  staff: StaffMember & { email?: string }
): Promise<void> {
  const emailLower = (staff.email || '').trim().toLowerCase();
  const nextRoles = { ...clinic.staffRoles };
  if (emailLower) delete nextRoles[emailLower];
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'clinics', clinic.id, 'staff', staff.id));
    batch.update(doc(db, 'clinics', clinic.id), {
      staffRoles: nextRoles,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clinics/${clinic.id}/staff/${staff.id}`);
  }
}

export interface EligibleRepeatVisit {
  refType: 'record' | 'token';
  refId: string;
  visitDate: string;
  validTill: string;
  skippedClosedDays: number;
  patientPhone: string;
  patientName: string;
}

export function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function isoDateToUtcMs(dateStr: string): number | null {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

export function isDateClosedByHolidays(
  dateStr: string,
  holidays?: Array<{ from?: string; to?: string }> | null
): boolean {
  if (!dateStr || !Array.isArray(holidays) || holidays.length === 0) return false;
  return holidays.some(
    (h) => Boolean(h && h.from && h.to && h.from <= dateStr && dateStr <= h.to)
  );
}

/**
 * Counts clinic working days strictly after `fromDate` up to and including `toDate`,
 * skipping any date inside `holidays` or weekly non-working days.
 */
export function countWorkingDaysBetween(
  fromDate: string,
  toDate: string,
  holidays?: Array<{ from?: string; to?: string }> | null,
  workingDays?: number[] | null
): number {
  if (!fromDate || !toDate || toDate <= fromDate) return 0;
  const fromMs = isoDateToUtcMs(fromDate);
  const toMs = isoDateToUtcMs(toDate);
  if (fromMs === null || toMs === null) return 0;
  const calendarDiff = Math.round((toMs - fromMs) / 86400000);
  if (calendarDiff <= 0) return 0;
  const hasHolidays = Array.isArray(holidays) && holidays.length > 0;
  const normalizedWorking = normalizeWorkingDays(workingDays);
  const hasWeeklyOff = normalizedWorking.length > 0 && normalizedWorking.length < 7;
  if (!hasHolidays && !hasWeeklyOff) return calendarDiff;
  if (calendarDiff > 730) return calendarDiff;

  let working = 0;
  for (let i = 1; i <= calendarDiff; i += 1) {
    const cur = shiftIsoDate(fromDate, i);
    if (
      !isDateClosedByHolidays(cur, holidays) &&
      (!hasWeeklyOff || isDateOnWorkingDay(cur, normalizedWorking))
    ) {
      working += 1;
    }
  }
  return working;
}

/**
 * Returns the last valid ISO date for a repeat token counted in clinic working days
 * (excluding any date marked closed in `holidays` or weekly off days), plus how many
 * closed days were skipped.
 */
export function computeRepeatValidTill(
  visitDate: string,
  repeatDays: number,
  holidays?: Array<{ from?: string; to?: string }> | null,
  workingDays?: number[] | null
): { validTill: string; skippedClosedDays: number } {
  if (!visitDate || repeatDays <= 0) {
    return { validTill: visitDate, skippedClosedDays: 0 };
  }
  const hasHolidays = Array.isArray(holidays) && holidays.length > 0;
  const normalizedWorking = normalizeWorkingDays(workingDays);
  const hasWeeklyOff = normalizedWorking.length > 0 && normalizedWorking.length < 7;
  if (!hasHolidays && !hasWeeklyOff) {
    return { validTill: shiftIsoDate(visitDate, repeatDays), skippedClosedDays: 0 };
  }

  let working = 0;
  let skipped = 0;
  let cur = visitDate;
  const maxSteps = Math.min(1095, repeatDays + 365);

  for (let step = 1; step <= maxSteps && working < repeatDays; step += 1) {
    cur = shiftIsoDate(visitDate, step);
    if (
      isDateClosedByHolidays(cur, holidays) ||
      (hasWeeklyOff && !isDateOnWorkingDay(cur, normalizedWorking))
    ) {
      skipped += 1;
    } else {
      working += 1;
    }
  }
  return { validTill: cur, skippedClosedDays: skipped };
}

export function isRepeatDateEligible(
  visitDate: string,
  bookingDate: string,
  repeatDays: number,
  holidays?: Array<{ from?: string; to?: string }> | null,
  workingDays?: number[] | null
): boolean {
  if (!visitDate || !bookingDate || repeatDays <= 0) return false;
  if (visitDate > bookingDate) return false;
  return countWorkingDaysBetween(visitDate, bookingDate, holidays, workingDays) <= repeatDays;
}

export async function fetchPatientPastVisits(
  userUid: string,
  authEmail?: string | null
): Promise<{
  records: Array<ConsultationRecord & { ownerUid: string }>;
  tokens: Array<TokenBooking & { ownerUid: string }>;
}> {
  const authMobile = isMobileAuthEmail(authEmail) && authEmail ? authEmail.trim().split('@')[0] : '';
  if (!/^\d{10}$/.test(authMobile)) {
    return { records: [], tokens: [] };
  }

  const [recSnap, tokSnap] = await Promise.all([
    getDocs(query(collection(db, 'records'), where('phone', '==', authMobile), limit(50))),
    getDocs(query(collection(db, 'tokens'), where('phone', '==', authMobile), limit(50))),
  ]);

  const recMap = new Map<string, ConsultationRecord & { ownerUid: string }>();
  recSnap.docs.forEach((d) => {
    recMap.set(d.id, mapRecordDoc(d.id, d.data() as Record<string, unknown>));
  });

  const tokMap = new Map<string, TokenBooking & { ownerUid: string }>();
  tokSnap.docs.forEach((d) => {
    tokMap.set(d.id, mapTokenDoc(d.id, d.data() as Record<string, unknown>));
  });

  void userUid;
  return {
    records: Array.from(recMap.values()),
    tokens: Array.from(tokMap.values()),
  };
}

export function findEligibleRepeatVisit(params: {
  clinicId: string;
  repeatDays: number;
  bookingDate: string;
  holidays?: ClinicHoliday[];
  workingDays?: number[];
  formPhone?: string;
  userUid: string;
  authEmail?: string | null;
  requireRegisteredMobile?: boolean;
  records: Array<ConsultationRecord & { ownerUid?: string }>;
  tokens: Array<TokenBooking & { ownerUid?: string }>;
}): EligibleRepeatVisit | null {
  const {
    clinicId,
    repeatDays,
    bookingDate,
    holidays,
    workingDays,
    records,
    tokens,
    requireRegisteredMobile = true,
  } = params;
  if (!clinicId || repeatDays <= 0 || !bookingDate) return null;

  const cleanFormPhone = normalizeMobileInput(params.formPhone || '');
  const hasExplicitPhone = /^\d{10}$/.test(cleanFormPhone);
  const authMobile =
    isMobileAuthEmail(params.authEmail) && params.authEmail
      ? params.authEmail.trim().split('@')[0]
      : '';

  if (requireRegisteredMobile) {
    if (!/^\d{10}$/.test(authMobile)) return null;
    if (hasExplicitPhone && cleanFormPhone !== authMobile) return null;
  } else if (!hasExplicitPhone) {
    return null;
  }

  const verifiedPhone = requireRegisteredMobile ? authMobile : cleanFormPhone;

  const matchesPatient = (itemPhone: string) => itemPhone === verifiedPhone;

  const repeatTokenIds = new Set(
    tokens.filter((t) => t.visitType === 'repeat').map((t) => t.id)
  );

  const candidates: Array<{
    refType: 'record' | 'token';
    refId: string;
    visitDate: string;
    phone: string;
    name: string;
    priority: number;
  }> = [];

  records.forEach((r) => {
    if (r.clinic !== clinicId) return;
    if (r.tokenId && repeatTokenIds.has(r.tokenId)) return;
    if (!/^\d{10}$/.test(r.phone)) return;
    if (!matchesPatient(r.phone)) return;
    if (isRepeatDateEligible(r.date, bookingDate, repeatDays, holidays, workingDays)) {
      candidates.push({
        refType: 'record',
        refId: r.id,
        visitDate: r.date,
        phone: r.phone,
        name: r.name,
        priority: 2,
      });
    }
  });

  tokens.forEach((t) => {
    if (t.clinic !== clinicId) return;
    if (t.status !== 'done') return;
    if (t.visitType === 'repeat') return;
    if (!/^\d{10}$/.test(t.phone)) return;
    if (!matchesPatient(t.phone)) return;
    if (isRepeatDateEligible(t.date, bookingDate, repeatDays, holidays, workingDays)) {
      candidates.push({
        refType: 'token',
        refId: t.id,
        visitDate: t.date,
        phone: t.phone,
        name: t.name,
        priority: 1,
      });
    }
  });

  if (candidates.length === 0) return null;

  candidates.sort(
    (a, b) => b.visitDate.localeCompare(a.visitDate) || b.priority - a.priority
  );
  const best = candidates[0];
  const { validTill, skippedClosedDays } = computeRepeatValidTill(
    best.visitDate,
    repeatDays,
    holidays,
    workingDays
  );
  return {
    refType: best.refType,
    refId: best.refId,
    visitDate: best.visitDate,
    validTill,
    skippedClosedDays,
    patientPhone: best.phone,
    patientName: best.name,
  };
}

export async function bookTokenTransaction(params: {
  clinicId: string;
  ownerUid: string;
  doctorId?: string;
  doctorName?: string;
  name: string;
  phone: string;
  age: number;
  gender: string;
  reason: string;
  date: string;
  session: SessionKey;
  fee: number;
  method: PaymentMethod;
  pay: PaymentState;
  txn: string;
  refundUpiId?: string;
  walkin: boolean;
  addedBy?: string;
  visitType?: 'new' | 'repeat';
  prevVisitDate?: string;
  repeatRefId?: string;
  repeatRefType?: 'record' | 'token';
  emergency?: boolean;
  emergencyLabel?: string;
  insertAfterNo?: number;
}): Promise<TokenBooking> {
  const tokenId = 't' + uid() + Date.now().toString(36).slice(-4).toUpperCase();
  const doctorKey = normalizeDoctorKey(params.doctorId);
  const cleanDoctorName = (params.doctorName || '').trim().slice(0, 120);
  const sId = slotDocId(params.date, params.session, doctorKey);
  const clinicRef = doc(db, 'clinics', params.clinicId);
  const slotRef = doc(db, 'clinics', params.clinicId, 'slots', sId);
  const tokenRef = doc(db, 'tokens', tokenId);
  const visitType = params.visitType === 'repeat' ? 'repeat' : 'new';
  const isEmergency = Boolean(params.emergency && params.walkin);
  const emergencyLabel = isEmergency ? (params.emergencyLabel || 'E1').slice(0, 16) : '';
  const insertAfterNo = isEmergency ? Math.max(0, Math.min(1000, Math.round(params.insertAfterNo ?? 0))) : 0;
  const cleanRefundUpi = (params.refundUpiId || '').replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
  if (cleanRefundUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanRefundUpi)) {
    throw new Error('Enter a valid Refund UPI ID (e.g. name@okaxis) or leave it blank.');
  }
  const cleanTxnInput = params.txn.trim().replace(/\s+/g, '').toUpperCase().slice(0, 80);

  try {
    const { bookedNo, displayNo, chargedFee } = await runTransaction(db, async (transaction) => {
      const cSnap = await transaction.get(clinicRef);
      if (!cSnap.exists()) throw new Error('Clinic no longer exists');
      const clinicData = cSnap.data();
      const maxTokens = Number(clinicData.max || 20);
      const clinicFee = Number(clinicData.fee || 0);
      const repeatDays = typeof clinicData.repeatDays === 'number' ? clinicData.repeatDays : 7;
      const repeatFee = typeof clinicData.repeatFee === 'number' ? clinicData.repeatFee : 0;

      const clinicHolidays = Array.isArray(clinicData.holidays)
        ? (clinicData.holidays as Array<{ from?: string; to?: string; note?: string }>)
        : [];
      const clinicWorkingDays = Array.isArray(clinicData.workingDays)
        ? normalizeWorkingDays(clinicData.workingDays as number[])
        : [];

      if (visitType === 'repeat') {
        if (repeatDays <= 0) {
          throw new Error('This clinic does not offer repeat tokens.');
        }
        if (!params.walkin) {
          if (!params.repeatRefId || !params.repeatRefType || !params.prevVisitDate) {
            throw new Error(
              'Repeat token requires a verified previous consultation record within the free follow-up window.'
            );
          }
          if (
            !isRepeatDateEligible(
              params.prevVisitDate,
              params.date,
              repeatDays,
              clinicHolidays,
              clinicWorkingDays
            )
          ) {
            throw new Error(
              `Repeat token is only valid within ${repeatDays} clinic working day${repeatDays === 1 ? '' : 's'} of your previous consultation.`
            );
          }
        }
      }
      const effectiveFee = visitType === 'repeat' ? repeatFee : clinicFee;

      if (!isEmergency) {
        const docsList = Array.isArray(clinicData.doctors)
          ? (clinicData.doctors as Array<Record<string, unknown>>)
          : [];
        const matchedDoc = doctorKey
          ? docsList.find((d) => d && String(d.id || '') === doctorKey)
          : null;
        const docHasCustomTimings = Boolean(
          matchedDoc &&
            (String(matchedDoc.morning || '').trim() ||
              String(matchedDoc.afternoon || '').trim() ||
              String(matchedDoc.evening || '').trim())
        );
        const effMorning = docHasCustomTimings
          ? String(matchedDoc?.morning || '').trim()
          : String(clinicData.morning || '').trim();
        const effAfternoon = docHasCustomTimings
          ? String(matchedDoc?.afternoon || '').trim()
          : String(clinicData.afternoon || '').trim();
        const effEvening = docHasCustomTimings
          ? String(matchedDoc?.evening || '').trim()
          : String(clinicData.evening || '').trim();

        if (params.session === 'morning' && !effMorning) {
          throw new Error('This doctor does not have a morning session.');
        }
        if (params.session === 'afternoon' && !effAfternoon) {
          throw new Error('This doctor does not have an afternoon session.');
        }
        if (params.session === 'evening' && !effEvening) {
          throw new Error('This doctor does not have an evening session.');
        }
        if (!isDateOnWorkingDay(params.date, clinicWorkingDays)) {
          throw new Error(
            'Clinic is closed on this weekday. Please select a working day.'
          );
        }
        const hitHoliday = clinicHolidays.find(
          (h) => h && h.from && h.to && h.from <= params.date && params.date <= h.to
        );
        if (hitHoliday) {
          const range =
            hitHoliday.from === hitHoliday.to
              ? hitHoliday.from
              : `${hitHoliday.from} to ${hitHoliday.to}`;
          throw new Error(
            `Clinic is closed on ${range}${hitHoliday.note ? ` (${hitHoliday.note})` : ''}. Please select another date.`
          );
        }
      }

      const sSnap = await transaction.get(slotRef);
      const currentBooked = sSnap.exists() ? Number(sSnap.data().bookedCount || 0) : 0;
      const currentNextNo = sSnap.exists() ? Number(sSnap.data().nextNo || 1) : 1;
      const existingCancelled: number[] =
        sSnap.exists() && Array.isArray(sSnap.data().cancelledNos)
          ? (sSnap.data().cancelledNos as unknown[])
              .map((n) => Number(n))
              .filter((n) => Number.isFinite(n) && n >= 1)
          : [];

      if (!isEmergency && currentBooked >= maxTokens) {
        throw new Error('Sorry, that session is now full.');
      }

      if (!sSnap.exists()) {
        transaction.set(slotRef, {
          clinicId: params.clinicId,
          date: params.date,
          session: params.session,
          ...(doctorKey ? { doctorId: doctorKey } : {}),
          bookedCount: 1,
          nextNo: 2,
          currentNo: 0,
          lastDoneNo: 0,
          cancelledNos: [],
          updatedAt: serverTimestamp(),
        });
      } else {
        transaction.update(slotRef, {
          bookedCount: currentBooked + 1,
          nextNo: currentNextNo + 1,
          updatedAt: serverTimestamp(),
        });
      }

      const isFree = effectiveFee === 0;
      const isOnlineUpiPaid =
        !isFree && !params.walkin && params.pay === 'paid' && params.method === 'upi';
      if (isOnlineUpiPaid) {
        const clinicUpi = typeof clinicData.upiId === 'string' ? clinicData.upiId.trim() : '';
        if (!clinicUpi) {
          throw new Error('This doctor has not configured a UPI ID yet. Please choose Pay at clinic counter.');
        }
        if (!/^[A-Z0-9\-_]{6,45}$/.test(cleanTxnInput)) {
          throw new Error('Enter a valid 6–45 character UPI UTR / Transaction ID.');
        }
      }
      const freeTxn = visitType === 'repeat' ? 'REPEAT' : 'FREE';
      const finalTxn = isFree ? freeTxn : isOnlineUpiPaid ? cleanTxnInput : params.txn.slice(0, 80);
      transaction.set(tokenRef, {
        clinicId: params.clinicId,
        ownerUid: params.ownerUid,
        ...(doctorKey ? { doctorId: doctorKey } : {}),
        ...(cleanDoctorName ? { doctorName: cleanDoctorName } : {}),
        name: params.name.trim().slice(0, 120),
        phone: params.phone.trim(),
        age: Math.max(0, Math.min(120, Math.round(params.age))),
        gender: params.gender,
        reason: params.reason.trim().slice(0, 500),
        date: params.date,
        session: params.session,
        fee: effectiveFee,
        no: currentNextNo,
        method: isFree ? 'cash' : params.method,
        pay: isFree ? 'paid' : params.pay,
        at: isFree ? 'clinic' : params.pay === 'paid' ? (params.walkin ? 'clinic' : 'online') : '',
        txn: finalTxn,
        status: 'waiting',
        walkin: params.walkin,
        addedBy: (params.addedBy || '').slice(0, 100),
        paidBy: '',
        refund: false,
        refundDone: false,
        refundUpiId: cleanRefundUpi,
        refundMethod: '',
        refundTxn: '',
        refundBy: '',
        refundVerified: false,
        visitType,
        prevVisitDate: visitType === 'repeat' ? (params.prevVisitDate || '').slice(0, 10) : '',
        repeatRefId: visitType === 'repeat' ? (params.repeatRefId || '').slice(0, 128) : '',
        repeatRefType:
          visitType === 'repeat' && params.repeatRefType ? params.repeatRefType : '',
        emergency: isEmergency,
        emergencyLabel,
        insertAfterNo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const displayNo = isEmergency
        ? currentNextNo
        : computeEffectiveTokenNo(currentNextNo, existingCancelled);

      return { bookedNo: currentNextNo, displayNo, chargedFee: effectiveFee };
    });

    const isFreeFinal = chargedFee === 0;
    const isOnlineUpiFinal = !isFreeFinal && !params.walkin && params.pay === 'paid' && params.method === 'upi';
    return {
      id: tokenId,
      clinic: params.clinicId,
      ...(doctorKey ? { doctorId: doctorKey } : {}),
      ...(cleanDoctorName ? { doctorName: cleanDoctorName } : {}),
      name: params.name.trim(),
      phone: params.phone.trim(),
      age: params.age,
      gender: params.gender,
      reason: params.reason.trim(),
      date: params.date,
      session: params.session,
      fee: chargedFee,
      no: bookedNo,
      displayNo,
      method: isFreeFinal ? 'cash' : params.method,
      pay: isFreeFinal ? 'paid' : params.pay,
      at: isFreeFinal ? 'clinic' : params.pay === 'paid' ? (params.walkin ? 'clinic' : 'online') : '',
      txn: isFreeFinal ? (visitType === 'repeat' ? 'REPEAT' : 'FREE') : isOnlineUpiFinal ? cleanTxnInput : params.txn,
      status: 'waiting',
      walkin: params.walkin,
      addedBy: params.addedBy,
      refund: false,
      refundDone: false,
      refundUpiId: cleanRefundUpi,
      refundMethod: '',
      refundTxn: '',
      refundBy: '',
      refundVerified: false,
      visitType,
      prevVisitDate: visitType === 'repeat' ? params.prevVisitDate || '' : '',
      repeatRefId: visitType === 'repeat' ? params.repeatRefId || '' : '',
      repeatRefType:
        visitType === 'repeat' && params.repeatRefType ? params.repeatRefType : '',
      emergency: isEmergency,
      emergencyLabel,
      insertAfterNo,
      created: Date.now(),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('session is now full') ||
        error.message.includes('Clinic is closed') ||
        error.message.includes('does not offer repeat') ||
        error.message.includes('Repeat token') ||
        error.message.includes('UPI'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `tokens/${tokenId}`);
  }
}

export function computeEffectiveTokenNo(rawNo: number, cancelledNos?: number[]): number {
  if (!Number.isFinite(rawNo) || rawNo <= 0) return 0;
  if (!cancelledNos || cancelledNos.length === 0) return rawNo;
  let cancelledBefore = 0;
  const seen = new Set<number>();
  for (const c of cancelledNos) {
    if (Number.isFinite(c) && c >= 1 && c < rawNo && !seen.has(c)) {
      seen.add(c);
      cancelledBefore += 1;
    }
  }
  return Math.max(1, rawNo - cancelledBefore);
}

export function buildCancelledNosMap(tokens: TokenBooking[]): Record<string, number[]> {
  const map: Record<string, number[]> = {};
  for (const t of tokens) {
    if (!t.emergency && t.status === 'cancelled' && t.no >= 1) {
      const key = clinicSlotKey(t.clinic, t.date, t.session, t.doctorId);
      if (!map[key]) map[key] = [];
      if (!map[key].includes(t.no)) {
        map[key].push(t.no);
      }
    }
  }
  return map;
}

export async function cancelTokenTransaction(
  token: TokenBooking,
  refundUpiId?: string
): Promise<void> {
  const tokenRef = doc(db, 'tokens', token.id);
  const slotRef = doc(
    db,
    'clinics',
    token.clinic,
    'slots',
    slotDocId(token.date, token.session, token.doctorId)
  );
  const cleanRefundUpi = (refundUpiId || '').replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
  if (cleanRefundUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanRefundUpi)) {
    throw new Error('Enter a valid UPI ID (e.g. yourname@okaxis) or leave it blank.');
  }
  try {
    await runTransaction(db, async (tx) => {
      const tSnap = await tx.get(tokenRef);
      const sSnap = await tx.get(slotRef);
      if (!tSnap.exists()) {
        throw new Error('Token not found');
      }
      const tData = tSnap.data();
      if (tData.status !== 'waiting') {
        throw new Error('Only waiting tokens can be cancelled');
      }
      const rawNo = Number(tData.no || token.no);
      const isEmergency = Boolean(tData.emergency ?? token.emergency);
      const isPaidFee = tData.pay === 'paid' && Number(tData.fee || 0) > 0;
      const updatePayload: Record<string, unknown> = {
        status: 'cancelled',
        refund: isPaidFee,
        updatedAt: serverTimestamp(),
      };
      if (cleanRefundUpi) {
        updatePayload.refundUpiId = cleanRefundUpi;
      }

      tx.update(tokenRef, updatePayload);
      if (sSnap.exists()) {
        const sData = sSnap.data();
        const cur = Number(sData.bookedCount || 0);
        const existingCancelled: number[] = Array.isArray(sData.cancelledNos)
          ? (sData.cancelledNos as unknown[])
              .map((n) => Number(n))
              .filter((n) => Number.isFinite(n) && n >= 1)
          : [];
        const slotPayload: Record<string, unknown> = {
          bookedCount: Math.max(0, cur - 1),
          updatedAt: serverTimestamp(),
        };
        if (!isEmergency && rawNo >= 1 && !existingCancelled.includes(rawNo)) {
          slotPayload.cancelledNos = [...existingCancelled, rawNo].sort((a, b) => a - b);
        }
        tx.update(slotRef, slotPayload);
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'Token not found' || error.message.includes('Only waiting'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `tokens/${token.id}`);
  }
}

export async function updateTokenStatusCloud(
  tokenId: string,
  status: TokenBooking['status'],
  slotMeta?: {
    clinicId: string;
    date: string;
    session: SessionKey;
    no: number;
    emergency?: boolean;
    doctorId?: string;
  },
  isPaidFee?: boolean
): Promise<void> {
  try {
    const tokenPatch: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (status === 'noshow' && isPaidFee) {
      tokenPatch.refund = true;
    }

    if (!slotMeta || slotMeta.emergency) {
      await updateDoc(doc(db, 'tokens', tokenId), tokenPatch);
      return;
    }

    const tokenRef = doc(db, 'tokens', tokenId);
    const doctorKey = normalizeDoctorKey(slotMeta.doctorId);
    const slotRef = doc(
      db,
      'clinics',
      slotMeta.clinicId,
      'slots',
      slotDocId(slotMeta.date, slotMeta.session, doctorKey)
    );
    await runTransaction(db, async (tx) => {
      const sSnap = await tx.get(slotRef);
      if (status === 'noshow' && isPaidFee === undefined) {
        const tSnap = await tx.get(tokenRef);
        if (tSnap.exists() && tSnap.data().pay === 'paid' && Number(tSnap.data().fee || 0) > 0) {
          tokenPatch.refund = true;
        }
      }
      tx.update(tokenRef, tokenPatch);
      const prevCurrent = sSnap.exists() ? Number(sSnap.data().currentNo || 0) : 0;
      const prevLastDone = sSnap.exists() ? Number(sSnap.data().lastDoneNo || 0) : 0;

      let nextCurrent = prevCurrent;
      let nextLastDone = prevLastDone;
      if (status === 'inroom') {
        nextCurrent = slotMeta.no;
      } else if (status === 'done' || status === 'noshow') {
        nextLastDone = Math.max(prevLastDone, slotMeta.no);
        if (prevCurrent === slotMeta.no) nextCurrent = 0;
      }

      if (sSnap.exists()) {
        tx.update(slotRef, {
          currentNo: nextCurrent,
          lastDoneNo: nextLastDone,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(slotRef, {
          clinicId: slotMeta.clinicId,
          date: slotMeta.date,
          session: slotMeta.session,
          ...(doctorKey ? { doctorId: doctorKey } : {}),
          bookedCount: 1,
          nextNo: Math.max(2, slotMeta.no + 1),
          currentNo: nextCurrent,
          lastDoneNo: nextLastDone,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tokens/${tokenId}`);
  }
}

export async function receiveClinicPaymentCloud(
  tokenId: string,
  method: PaymentMethod,
  txn: string,
  staffName: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tokens', tokenId), {
      pay: 'paid',
      method,
      at: 'clinic',
      txn: txn.slice(0, 80),
      paidBy: staffName.slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tokens/${tokenId}`);
  }
}

export async function markTokenUnpaidCloud(tokenId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'tokens', tokenId), {
      pay: 'pending',
      method: 'cash',
      at: '',
      txn: '',
      paidBy: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tokens/${tokenId}`);
  }
}

export async function requestTokenRefundCloud(
  tokenId: string,
  refundUpiId: string
): Promise<void> {
  const cleanUpi = refundUpiId.replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
  if (cleanUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanUpi)) {
    throw new Error('Enter a valid UPI ID (e.g. yourname@okaxis) to receive your refund.');
  }
  try {
    await updateDoc(doc(db, 'tokens', tokenId), {
      refund: true,
      refundUpiId: cleanUpi,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tokens/${tokenId}`);
  }
}

export async function processRefundCloud(params: {
  token: TokenBooking;
  method: 'upi' | 'cash';
  refundUpiId: string;
  refundTxn: string;
  staffName: string;
  markNoShow?: boolean;
}): Promise<void> {
  const cleanUpi = params.refundUpiId.replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
  const cleanTxn = params.refundTxn.trim().slice(0, 80);
  if (params.token.status === 'done') {
    throw new Error('Cannot refund a token after the patient has already consulted the doctor.');
  }
  if (params.method === 'upi' && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanUpi)) {
    throw new Error('Enter a valid patient Refund UPI ID before confirming a UPI refund.');
  }
  if (!cleanTxn) {
    throw new Error(
      params.method === 'upi'
        ? 'Enter the refund UPI UTR / transaction reference ID.'
        : 'Enter a cash refund receipt or reference note.'
    );
  }

  const payload: Record<string, unknown> = {
    refund: true,
    refundDone: true,
    refundVerified: true,
    refundMethod: params.method,
    refundUpiId: params.method === 'upi' ? cleanUpi : cleanUpi || '',
    refundTxn: cleanTxn,
    refundBy: (params.staffName || 'Cashier').trim().slice(0, 100),
    updatedAt: serverTimestamp(),
  };
  if (params.markNoShow && (params.token.status === 'waiting' || params.token.status === 'inroom')) {
    payload.status = 'noshow';
  }

  try {
    await updateDoc(doc(db, 'tokens', params.token.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tokens/${params.token.id}`);
  }
}

export async function markRefundDoneCloud(tokenId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'tokens', tokenId), {
      refund: true,
      refundDone: true,
      refundVerified: true,
      refundMethod: 'cash',
      refundTxn: 'REF-' + uid().slice(0, 8).toUpperCase(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tokens/${tokenId}`);
  }
}

export async function saveConsultationRecordCloud(
  record: ConsultationRecord & { ownerUid?: string },
  currentStock: StockItem[],
  deductMap: Record<string, number>,
  slotMeta?: { clinicId: string; date: string; session: SessionKey; no: number; doctorId?: string }
): Promise<void> {
  const recId = record.id || 'r' + uid();
  try {
    await runTransaction(db, async (tx) => {
      let sSnap = null;
      const doctorKey = slotMeta ? normalizeDoctorKey(slotMeta.doctorId) : '';
      const slotRef = slotMeta
        ? doc(
            db,
            'clinics',
            slotMeta.clinicId,
            'slots',
            slotDocId(slotMeta.date, slotMeta.session, doctorKey)
          )
        : null;
      if (slotRef) {
        sSnap = await tx.get(slotRef);
      }

      tx.set(doc(db, 'records', recId), {
        clinicId: record.clinic,
        tokenId: record.tokenId || '',
        ownerUid: record.ownerUid || '',
        phone: record.phone,
        name: record.name.slice(0, 120),
        date: record.date,
        vitals: record.vitals.slice(0, 240),
        diagnosis: record.diagnosis.slice(0, 400),
        meds: record.meds.slice(0, 30),
        treatment: record.treatment.slice(0, 1000),
        advice: record.advice.slice(0, 1000),
        follow: record.follow.slice(0, 20),
        by: (record.by || '').slice(0, 100),
        role: record.role || 'doctor',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (record.tokenId) {
        tx.update(doc(db, 'tokens', record.tokenId), {
          status: 'done',
          updatedAt: serverTimestamp(),
        });
      }

      if (slotRef && slotMeta) {
        const prevCurrent = sSnap && sSnap.exists() ? Number(sSnap.data().currentNo || 0) : 0;
        const prevLastDone = sSnap && sSnap.exists() ? Number(sSnap.data().lastDoneNo || 0) : 0;
        const nextLastDone = Math.max(prevLastDone, slotMeta.no);
        const nextCurrent = prevCurrent === slotMeta.no ? 0 : prevCurrent;
        if (sSnap && sSnap.exists()) {
          tx.update(slotRef, {
            currentNo: nextCurrent,
            lastDoneNo: nextLastDone,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(slotRef, {
            clinicId: slotMeta.clinicId,
            date: slotMeta.date,
            session: slotMeta.session,
            ...(doctorKey ? { doctorId: doctorKey } : {}),
            bookedCount: 1,
            nextNo: Math.max(2, slotMeta.no + 1),
            currentNo: nextCurrent,
            lastDoneNo: nextLastDone,
            updatedAt: serverTimestamp(),
          });
        }
      }

      Object.entries(deductMap).forEach(([stockId, deductQty]) => {
        const item = currentStock.find((s) => s.id === stockId);
        if (item && deductQty > 0) {
          tx.update(doc(db, 'clinics', record.clinic, 'stock', stockId), {
            qty: Math.max(0, item.qty - deductQty),
            updatedAt: serverTimestamp(),
          });
        }
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `records/${recId}`);
  }
}

export async function addStockItemCloud(
  clinicId: string,
  item: { name: string; unit: string; qty: number; low: number }
): Promise<void> {
  const id = 'm' + uid();
  try {
    await setDoc(doc(db, 'clinics', clinicId, 'stock', id), {
      name: item.name.slice(0, 140),
      unit: item.unit.slice(0, 40),
      qty: Math.max(0, item.qty),
      low: Math.max(0, item.low),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clinics/${clinicId}/stock/${id}`);
  }
}

export async function updateStockItemCloud(
  clinicId: string,
  stockId: string,
  patch: { name?: string; unit?: string; qty?: number; low?: number }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'clinics', clinicId, 'stock', stockId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinics/${clinicId}/stock/${stockId}`);
  }
}

export async function deleteStockItemCloud(clinicId: string, stockId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clinics', clinicId, 'stock', stockId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clinics/${clinicId}/stock/${stockId}`);
  }
}

export async function loadStarterStockCloud(
  clinicId: string,
  existingNames: Set<string>
): Promise<void> {
  try {
    const batch = writeBatch(db);
    STARTER_STOCK.forEach(([name, unit, qty, low], i) => {
      if (existingNames.has(name.toLowerCase())) return;
      const id = `med_${i + 1}_${uid().slice(0, 3)}`;
      batch.set(doc(db, 'clinics', clinicId, 'stock', id), {
        name,
        unit,
        qty,
        low,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `clinics/${clinicId}/stock`);
  }
}

export interface AdBannerData {
  imageData: string;
  alt: string;
  linkUrl: string;
  fit: 'cover' | 'contain';
  enabled: boolean;
  updatedAt?: number;
}

export function mapAdBannerDoc(data: Record<string, unknown>): AdBannerData {
  return {
    imageData: String(data.imageData || ''),
    alt: String(data.alt || ''),
    linkUrl: String(data.linkUrl || ''),
    fit: data.fit === 'contain' ? 'contain' : 'cover',
    enabled: data.enabled !== false,
    updatedAt: tsToMs(data.updatedAt),
  };
}

export async function saveAdBannerCloud(banner: {
  imageData: string;
  alt: string;
  linkUrl: string;
  fit: 'cover' | 'contain';
  enabled: boolean;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'adBanner'), {
      imageData: banner.imageData,
      alt: banner.alt.trim().slice(0, 160),
      linkUrl: banner.linkUrl.trim().slice(0, 500),
      fit: banner.fit === 'contain' ? 'contain' : 'cover',
      enabled: Boolean(banner.enabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/adBanner');
  }
}

export async function deleteAdBannerCloud(): Promise<void> {
  try {
    await deleteDoc(doc(db, 'settings', 'adBanner'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'settings/adBanner');
  }
}

// ---------- Labs, Lab Staff, Doctor Tie-ups & Lab Reports ----------

export function mapLabDoc(id: string, data: Record<string, unknown>): Lab {
  const suspended = Boolean(data.suspended);
  const subExpires = typeof data.subExpires === 'string' ? data.subExpires : '';
  const subPlan = typeof data.subPlan === 'string' ? data.subPlan : '';
  return {
    id,
    name: String(data.name || ''),
    city: String(data.city || ''),
    address: String(data.address || ''),
    phone: String(data.phone || ''),
    timings: formatTime12Hour(String(data.timings || '8:00 AM – 8:00 PM')),
    services: String(data.services || ''),
    suspended,
    sub: subExpires
      ? {
          plan: subPlan || LAB_PLANS.d30.name,
          expires: subExpires,
          suspended,
        }
      : null,
    ownerEmail: String(data.ownerEmail || ''),
    staffRoles: (data.staffRoles as Record<string, LabRole>) || {},
    tiedClinicIds: Array.isArray(data.tiedClinicIds)
      ? data.tiedClinicIds.map((x) => String(x)).filter(Boolean).slice(0, 50)
      : [],
  };
}

export function mapLabSubDoc(id: string, data: Record<string, unknown>): LabSubscriptionPayment {
  return {
    id,
    labId: String(data.labId || ''),
    labName: String(data.labName || ''),
    plan: String(data.plan || ''),
    amount: Number(data.amount || 0),
    from: String(data.from || ''),
    to: String(data.to || ''),
    date: String(data.date || ''),
    method: String(data.method || ''),
    ref: String(data.ref || ''),
  };
}

export function mapLabStaffDoc(id: string, data: Record<string, unknown>): LabStaffMember {
  return {
    id,
    name: String(data.name || ''),
    email: String(data.email || ''),
    role: data.role === 'lab_manager' ? 'lab_manager' : 'lab_tech',
  };
}

export function mapLabReportDoc(id: string, data: Record<string, unknown>): LabReport {
  const rawValues = Array.isArray(data.values) ? data.values : [];
  const values: LabReportValue[] = rawValues
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
    .slice(0, 30)
    .map((v) => ({
      name: String(v.name || '').slice(0, 80),
      value: String(v.value || '').slice(0, 60),
      unit: String(v.unit || '').slice(0, 30),
      range: String(v.range || '').slice(0, 60),
    }));

  return {
    id,
    labId: String(data.labId || ''),
    labName: String(data.labName || ''),
    clinicId: String(data.clinicId || ''),
    patientUid: String(data.patientUid || ''),
    patientName: String(data.patientName || ''),
    patientPhone: String(data.patientPhone || ''),
    testType: String(data.testType || ''),
    category: String(data.category || 'Blood Report / CBC'),
    status: data.status === 'ready' ? 'ready' : 'pending',
    summary: String(data.summary || ''),
    values,
    remarks: String(data.remarks || ''),
    attachmentData: String(data.attachmentData || ''),
    attachmentName: String(data.attachmentName || ''),
    reportDate: String(data.reportDate || today()),
    updatedBy: String(data.updatedBy || ''),
    created: tsToMs(data.createdAt),
    updated: tsToMs(data.updatedAt),
  };
}

export async function createLabInCloud(input: {
  name: string;
  city: string;
  address: string;
  phone: string;
  timings: string;
  services: string;
  ownerEmail: string;
  ownerName?: string;
  tiedClinicIds: string[];
  planName?: string;
  price?: number;
  tenureValue?: number;
  tenureUnit?: TenureUnit;
  method?: string;
}): Promise<string> {
  const labId = 'lab_' + uid();
  const subId = 'lsub_' + uid();
  const ownerEmail = input.ownerEmail.trim().toLowerCase();
  const staffRoles: Record<string, LabRole> = ownerEmail ? { [ownerEmail]: 'lab_manager' } : {};
  const tiedClinicIds = Array.from(new Set(input.tiedClinicIds.filter(Boolean))).slice(0, 50);

  const { from, to, planName, price } = computeCustomPlanExpiry(null, {
    planName: input.planName ?? LAB_PLANS.d30.name,
    price: typeof input.price === 'number' ? input.price : LAB_PLANS.d30.price,
    tenureValue: typeof input.tenureValue === 'number' ? input.tenureValue : LAB_PLANS.d30.tenureValue,
    tenureUnit: input.tenureUnit ?? LAB_PLANS.d30.tenureUnit,
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'labs', labId), {
      name: input.name.trim().slice(0, 120),
      city: input.city.trim().slice(0, 80),
      address: input.address.trim().slice(0, 240),
      phone: input.phone.trim().slice(0, 20),
      timings: formatTime12Hour(input.timings.trim()).slice(0, 120) || '8:00 AM – 8:00 PM',
      services: input.services.trim().slice(0, 400),
      suspended: false,
      subPlan: planName,
      subExpires: to,
      ownerEmail: ownerEmail.slice(0, 160),
      staffRoles,
      tiedClinicIds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (ownerEmail) {
      const staffId = 'ls_' + uid();
      batch.set(doc(db, 'labs', labId, 'staff', staffId), {
        name: (input.ownerName || 'Lab Manager').trim().slice(0, 100),
        email: ownerEmail.slice(0, 160),
        role: 'lab_manager',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'labSubs', subId), {
      labId,
      labName: input.name.trim().slice(0, 120),
      plan: planName,
      amount: price,
      from,
      to,
      date: today(),
      method: (input.method || 'UPI').slice(0, 60),
      ref: '',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return labId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `labs/${labId}`);
  }
}

export async function renewLabSubscription(
  lab: Lab,
  options: {
    planName?: string;
    price: number;
    tenureValue: number;
    tenureUnit: TenureUnit;
  },
  method: string,
  ref: string
): Promise<string> {
  const { from, to, planName, price } = computeCustomPlanExpiry(lab.sub?.expires || null, options);
  const subId = 'lsub_' + uid();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'labs', lab.id), {
      subPlan: planName,
      subExpires: to,
      suspended: false,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'labSubs', subId), {
      labId: lab.id,
      labName: lab.name.slice(0, 120),
      plan: planName,
      amount: price,
      from,
      to,
      date: today(),
      method: method.slice(0, 60),
      ref: ref.slice(0, 120),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return to;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `labs/${lab.id}`);
  }
}

export async function updateLabInCloud(
  labId: string,
  patch: {
    name?: string;
    city?: string;
    address?: string;
    phone?: string;
    timings?: string;
    services?: string;
    suspended?: boolean;
    tiedClinicIds?: string[];
  }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.name === 'string') payload.name = patch.name.trim().slice(0, 120);
  if (typeof patch.city === 'string') payload.city = patch.city.trim().slice(0, 80);
  if (typeof patch.address === 'string') payload.address = patch.address.trim().slice(0, 240);
  if (typeof patch.phone === 'string') payload.phone = patch.phone.trim().slice(0, 20);
  if (typeof patch.timings === 'string') payload.timings = patch.timings.trim().slice(0, 120);
  if (typeof patch.services === 'string') payload.services = patch.services.trim().slice(0, 400);
  if (typeof patch.suspended === 'boolean') payload.suspended = patch.suspended;
  if (Array.isArray(patch.tiedClinicIds)) {
    payload.tiedClinicIds = Array.from(new Set(patch.tiedClinicIds.filter(Boolean))).slice(0, 50);
  }
  try {
    await updateDoc(doc(db, 'labs', labId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `labs/${labId}`);
  }
}

export async function deleteLabDoc(labId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'labs', labId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `labs/${labId}`);
  }
}

export async function addLabStaffMemberCloud(
  lab: Lab,
  name: string,
  email: string,
  role: LabRole
): Promise<void> {
  const emailLower = email.trim().toLowerCase();
  const staffId = 'ls_' + uid();
  const nextRoles: Record<string, LabRole> = { ...lab.staffRoles, [emailLower]: role };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'labs', lab.id, 'staff', staffId), {
      name: name.trim().slice(0, 100),
      email: emailLower.slice(0, 160),
      role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'labs', lab.id), {
      staffRoles: nextRoles,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `labs/${lab.id}/staff/${staffId}`);
  }
}

export async function removeLabStaffMemberCloud(
  lab: Lab,
  staff: LabStaffMember
): Promise<void> {
  const emailLower = (staff.email || '').trim().toLowerCase();
  const nextRoles: Record<string, LabRole> = { ...lab.staffRoles };
  if (emailLower) delete nextRoles[emailLower];
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'labs', lab.id, 'staff', staff.id));
    batch.update(doc(db, 'labs', lab.id), {
      staffRoles: nextRoles,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `labs/${lab.id}/staff/${staff.id}`);
  }
}

export async function saveLabReportCloud(input: {
  id?: string;
  labId: string;
  labName: string;
  clinicId: string;
  patientUid?: string;
  patientName: string;
  patientPhone: string;
  testType: string;
  category: string;
  status: LabReportStatus;
  summary: string;
  values: LabReportValue[];
  remarks: string;
  attachmentData: string;
  attachmentName: string;
  reportDate: string;
  updatedBy: string;
}): Promise<string> {
  const isUpdate = Boolean(input.id);
  const reportId = input.id || 'lr_' + uid() + Date.now().toString(36).slice(-4);
  const cleanValues = input.values
    .filter((v) => v.name.trim() || v.value.trim())
    .slice(0, 30)
    .map((v) => ({
      name: v.name.trim().slice(0, 80),
      value: v.value.trim().slice(0, 60),
      unit: v.unit.trim().slice(0, 30),
      range: v.range.trim().slice(0, 60),
    }));

  const payload = {
    labId: input.labId,
    labName: input.labName.trim().slice(0, 120),
    clinicId: (input.clinicId || '').trim().slice(0, 128),
    patientUid: (input.patientUid || '').trim().slice(0, 128),
    patientName: input.patientName.trim().slice(0, 120),
    patientPhone: input.patientPhone.trim().slice(0, 10),
    testType: input.testType.trim().slice(0, 160),
    category: (input.category || 'Blood Report / CBC').trim().slice(0, 60),
    status: input.status,
    summary: input.summary.trim().slice(0, 1000),
    values: cleanValues,
    remarks: input.remarks.trim().slice(0, 1000),
    attachmentData: input.attachmentData || '',
    attachmentName: (input.attachmentName || '').trim().slice(0, 120),
    reportDate: input.reportDate || today(),
    updatedBy: (input.updatedBy || '').trim().slice(0, 100),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isUpdate) {
      await updateDoc(doc(db, 'labReports', reportId), payload);
    } else {
      await setDoc(doc(db, 'labReports', reportId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return reportId;
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      `labReports/${reportId}`
    );
  }
}

export async function deleteLabReportCloud(reportId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'labReports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `labReports/${reportId}`);
  }
}

export async function incrementLabReferralCount(
  labId: string,
  clinicId: string
): Promise<number> {
  const ref = doc(db, 'labs', labId, 'referrals', clinicId);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const nextCount = snap.exists() ? Number(snap.data().count || 0) + 1 : 1;
      if (!snap.exists()) {
        tx.set(ref, {
          labId,
          clinicId,
          count: 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(ref, {
          count: nextCount,
          updatedAt: serverTimestamp(),
        });
      }
      return nextCount;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `labs/${labId}/referrals/${clinicId}`);
  }
}

// ---------- Clinic Pre-recorded Lab Tests & Doctor -> Lab Test Orders ----------

export function mapClinicLabTestDoc(id: string, data: Record<string, unknown>): ClinicLabTest {
  return {
    id,
    name: String(data.name || ''),
    category: String(data.category || 'Blood Report / CBC'),
    notes: String(data.notes || ''),
  };
}

export function mapLabOrderDoc(id: string, data: Record<string, unknown>): LabTestOrder {
  const rawTests = Array.isArray(data.tests) ? data.tests : [];
  return {
    id,
    clinicId: String(data.clinicId || ''),
    clinicName: String(data.clinicName || ''),
    doctorName: String(data.doctorName || ''),
    labId: String(data.labId || ''),
    labName: String(data.labName || ''),
    patientUid: String(data.patientUid || ''),
    patientName: String(data.patientName || ''),
    patientPhone: String(data.patientPhone || ''),
    patientAge: Number(data.patientAge || 0),
    patientGender: String(data.patientGender || ''),
    tests: rawTests.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 30),
    notes: String(data.notes || ''),
    status:
      data.status === 'completed'
        ? 'completed'
        : data.status === 'received'
          ? 'received'
          : 'ordered',
    reportId: String(data.reportId || ''),
    orderDate: String(data.orderDate || today()),
    created: tsToMs(data.createdAt),
    updated: tsToMs(data.updatedAt),
  };
}

export async function addClinicLabTestCloud(
  clinicId: string,
  input: { name: string; category: string; notes: string }
): Promise<string> {
  const id = 'lt_' + uid();
  try {
    await setDoc(doc(db, 'clinics', clinicId, 'labTests', id), {
      name: input.name.trim().slice(0, 120),
      category: (input.category || 'Blood Report / CBC').trim().slice(0, 60),
      notes: input.notes.trim().slice(0, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clinics/${clinicId}/labTests/${id}`);
  }
}

export async function deleteClinicLabTestCloud(clinicId: string, testId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clinics', clinicId, 'labTests', testId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clinics/${clinicId}/labTests/${testId}`);
  }
}

export async function loadStarterLabTestsCloud(
  clinicId: string,
  existingNames: Set<string>
): Promise<number> {
  let added = 0;
  try {
    const batch = writeBatch(db);
    STARTER_LAB_TESTS.forEach((item, i) => {
      if (existingNames.has(item.name.toLowerCase())) return;
      added += 1;
      const id = `lt_std_${i + 1}_${uid().slice(0, 3)}`;
      batch.set(doc(db, 'clinics', clinicId, 'labTests', id), {
        name: item.name.slice(0, 120),
        category: item.category.slice(0, 60),
        notes: item.notes.slice(0, 240),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    if (added > 0) await batch.commit();
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `clinics/${clinicId}/labTests`);
  }
}

export async function createLabOrderCloud(input: {
  clinicId: string;
  clinicName: string;
  doctorName: string;
  labId: string;
  labName: string;
  patientUid?: string;
  patientName: string;
  patientPhone: string;
  patientAge: number;
  patientGender: string;
  tests: string[];
  notes: string;
}): Promise<string> {
  const orderId = 'lo_' + uid() + Date.now().toString(36).slice(-4);
  const orderRef = doc(db, 'labOrders', orderId);
  const referralRef = doc(db, 'labs', input.labId, 'referrals', input.clinicId);
  const cleanTests = Array.from(
    new Set(input.tests.map((t) => t.trim().slice(0, 120)).filter(Boolean))
  ).slice(0, 30);
  const allowedGender =
    input.patientGender === 'Female' ||
    input.patientGender === 'Male' ||
    input.patientGender === 'Other'
      ? input.patientGender
      : '';
  const safeAge = Math.max(0, Math.min(120, Math.round(Number(input.patientAge) || 0)));

  try {
    await runTransaction(db, async (tx) => {
      const refSnap = await tx.get(referralRef);
      tx.set(orderRef, {
        clinicId: input.clinicId,
        clinicName: input.clinicName.trim().slice(0, 120),
        doctorName: input.doctorName.trim().slice(0, 120),
        labId: input.labId,
        labName: input.labName.trim().slice(0, 120),
        patientUid: (input.patientUid || '').trim().slice(0, 128),
        patientName: input.patientName.trim().slice(0, 120),
        patientPhone: input.patientPhone.trim().slice(0, 10),
        patientAge: safeAge,
        patientGender: allowedGender,
        tests: cleanTests,
        notes: input.notes.trim().slice(0, 500),
        status: 'ordered',
        reportId: '',
        orderDate: today(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (!refSnap.exists()) {
        tx.set(referralRef, {
          labId: input.labId,
          clinicId: input.clinicId,
          count: 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(referralRef, {
          count: Number(refSnap.data().count || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `labOrders/${orderId}`);
  }
}

export async function updateLabOrderStatusCloud(
  orderId: string,
  status: LabOrderStatus,
  reportId?: string
): Promise<void> {
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (typeof reportId === 'string') {
    payload.reportId = reportId.slice(0, 128);
  }
  try {
    await updateDoc(doc(db, 'labOrders', orderId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `labOrders/${orderId}`);
  }
}

export async function deleteLabOrderCloud(orderId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'labOrders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `labOrders/${orderId}`);
  }
}

// ---------- Mobile-Number App Admins (/admins/{uid}) ----------

export interface AdminAccount {
  uid: string;
  mobile: string;
  email: string;
  name: string;
  createdBy: string;
  created: number;
}

export function mapAdminDoc(uidValue: string, data: Record<string, unknown>): AdminAccount {
  return {
    uid: uidValue,
    mobile: String(data.mobile || ''),
    email: String(data.email || ''),
    name: String(data.name || 'App Admin'),
    createdBy: String(data.createdBy || ''),
    created: tsToMs(data.createdAt),
  };
}

export async function grantMobileAdminCloud(
  targetUid: string,
  mobile: string,
  name: string
): Promise<void> {
  const digits = normalizeMobileInput(mobile);
  if (!/^\d{10}$/.test(digits)) {
    throw new Error('Enter a valid 10-digit mobile number.');
  }
  const creatorUid = auth.currentUser?.uid;
  if (!creatorUid) {
    throw new Error('Sign in as an active App Admin first.');
  }
  const email = mobileToAuthEmail(digits);
  const cleanName = (name || 'App Admin').trim().slice(0, 100) || 'App Admin';

  try {
    await setDoc(doc(db, 'admins', targetUid), {
      mobile: digits,
      email,
      name: cleanName,
      createdBy: creatorUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admins/${targetUid}`);
  }
}

export async function revokeAdminCloud(targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${targetUid}`);
  }
}

// ---------- Admin UPI Payment Gateway Settings & Partner UTR Renewal Requests ----------

export interface UpiGatewayConfig {
  upiId: string;
  payeeName: string;
  notePrefix: string;
  updatedAt?: number;
}

export interface UpiPaymentRequest {
  id: string;
  targetType: 'clinic' | 'lab';
  targetId: string;
  targetName: string;
  planKey: string;
  planName: string;
  amount: number;
  tenureValue: number;
  tenureUnit: TenureUnit;
  upiId: string;
  txnRef: string;
  utr: string;
  submittedByUid: string;
  submittedByName: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  created: number;
  updated: number;
}

export function mapUpiGatewayDoc(data: Record<string, unknown>): UpiGatewayConfig {
  return {
    upiId: String(data.upiId || '').trim(),
    payeeName: String(data.payeeName || 'DVG Doctors Appointment').trim() || 'DVG Doctors Appointment',
    notePrefix: String(data.notePrefix || '').trim(),
    updatedAt: tsToMs(data.updatedAt),
  };
}

export async function saveUpiGatewayConfigCloud(input: {
  upiId: string;
  payeeName: string;
  notePrefix?: string;
}): Promise<void> {
  const cleanUpi = input.upiId.replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
  if (cleanUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanUpi)) {
    throw new Error('Enter a valid UPI ID (for example, yourname@okaxis or 9740080800@ybl).');
  }
  const cleanPayee =
    input.payeeName.trim().slice(0, 80) || 'DVG Doctors Appointment';
  const cleanPrefix = (input.notePrefix || '').trim().slice(0, 40);

  try {
    await setDoc(doc(db, 'settings', 'upiGateway'), {
      upiId: cleanUpi,
      payeeName: cleanPayee,
      notePrefix: cleanPrefix,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/upiGateway');
  }
}

export function mapUpiRequestDoc(
  id: string,
  data: Record<string, unknown>
): UpiPaymentRequest {
  const unit = data.tenureUnit;
  const status = data.status;
  return {
    id,
    targetType: data.targetType === 'lab' ? 'lab' : 'clinic',
    targetId: String(data.targetId || ''),
    targetName: String(data.targetName || ''),
    planKey: String(data.planKey || 'custom'),
    planName: String(data.planName || ''),
    amount: Number(data.amount || 0),
    tenureValue: Math.max(1, Number(data.tenureValue || 30)),
    tenureUnit: unit === 'months' || unit === 'years' ? unit : 'days',
    upiId: String(data.upiId || ''),
    txnRef: String(data.txnRef || ''),
    utr: String(data.utr || ''),
    submittedByUid: String(data.submittedByUid || ''),
    submittedByName: String(data.submittedByName || ''),
    status: status === 'approved' || status === 'rejected' ? status : 'pending',
    adminNote: String(data.adminNote || ''),
    created: tsToMs(data.createdAt),
    updated: tsToMs(data.updatedAt),
  };
}

export async function submitUpiPaymentRequestCloud(input: {
  targetType: 'clinic' | 'lab';
  targetId: string;
  targetName: string;
  planKey: string;
  planName: string;
  amount: number;
  tenureValue: number;
  tenureUnit: TenureUnit;
  upiId: string;
  txnRef: string;
  utr: string;
  submittedByUid: string;
  submittedByName: string;
}): Promise<string> {
  const reqId = 'upireq_' + uid() + Date.now().toString(36).slice(-4);
  const cleanUtr = input.utr.trim().replace(/\s+/g, '').slice(0, 45);
  if (!/^[a-zA-Z0-9\-_]{6,45}$/.test(cleanUtr)) {
    throw new Error('Enter a valid 6–45 character UPI UTR / transaction reference ID.');
  }

  try {
    await setDoc(doc(db, 'upiRequests', reqId), {
      targetType: input.targetType,
      targetId: input.targetId.slice(0, 128),
      targetName: input.targetName.trim().slice(0, 120),
      planKey: (input.planKey || 'custom').trim().slice(0, 24),
      planName: input.planName.trim().slice(0, 80),
      amount: Math.max(1, Math.min(1000000, Math.round(input.amount))),
      tenureValue: Math.max(1, Math.min(1200, Math.round(input.tenureValue))),
      tenureUnit: input.tenureUnit,
      upiId: input.upiId.trim().slice(0, 100),
      txnRef: input.txnRef.trim().slice(0, 45),
      utr: cleanUtr,
      submittedByUid: input.submittedByUid.slice(0, 128),
      submittedByName: input.submittedByName.trim().slice(0, 100),
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reqId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `upiRequests/${reqId}`);
  }
}

export async function approveUpiPaymentRequestCloud(
  reqItem: UpiPaymentRequest,
  currentExpires: string | null
): Promise<string> {
  const { from, to, planName, price } = computeCustomPlanExpiry(currentExpires, {
    planName: reqItem.planName,
    price: reqItem.amount,
    tenureValue: reqItem.tenureValue,
    tenureUnit: reqItem.tenureUnit,
  });

  const subId = (reqItem.targetType === 'lab' ? 'lsub_' : 'sub') + uid();
  const methodLabel = `UPI (${reqItem.upiId})`.slice(0, 60);
  const refLabel = reqItem.utr.slice(0, 120);

  try {
    const batch = writeBatch(db);
    if (reqItem.targetType === 'clinic') {
      batch.update(doc(db, 'clinics', reqItem.targetId), {
        subPlan: planName,
        subExpires: to,
        subSuspended: false,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'subs', subId), {
        clinicId: reqItem.targetId,
        clinicName: reqItem.targetName.slice(0, 120),
        plan: planName,
        amount: price,
        from,
        to,
        date: today(),
        method: methodLabel,
        ref: refLabel,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'labs', reqItem.targetId), {
        subPlan: planName,
        subExpires: to,
        suspended: false,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'labSubs', subId), {
        labId: reqItem.targetId,
        labName: reqItem.targetName.slice(0, 120),
        plan: planName,
        amount: price,
        from,
        to,
        date: today(),
        method: methodLabel,
        ref: refLabel,
        createdAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'upiRequests', reqItem.id), {
      status: 'approved',
      adminNote: `Activated till ${to}`.slice(0, 240),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return to;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `upiRequests/${reqItem.id}`);
  }
}

export async function rejectUpiPaymentRequestCloud(
  reqId: string,
  adminNote: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'upiRequests', reqId), {
      status: 'rejected',
      adminNote: (adminNote || 'UTR could not be verified').trim().slice(0, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `upiRequests/${reqId}`);
  }
}

export async function autoRenewWithUpiCloud(input: {
  targetType: 'clinic' | 'lab';
  targetId: string;
  targetName: string;
  currentExpires: string | null;
  planKey: string;
  planName: string;
  amount: number;
  tenureValue: number;
  tenureUnit: TenureUnit;
  upiId: string;
  txnRef: string;
  utr: string;
  submittedByUid: string;
  submittedByName: string;
}): Promise<string> {
  const cleanUtr = input.utr.trim().replace(/\s+/g, '').toUpperCase().slice(0, 45);
  if (!/^[A-Z0-9\-_]{6,45}$/.test(cleanUtr)) {
    throw new Error('Enter a valid 6–45 character UPI UTR / transaction reference ID.');
  }

  const reqId = `upi_${cleanUtr}`;
  const cleanUpi = input.upiId.trim().toLowerCase().slice(0, 100);
  const { from, to, planName, price } = computeCustomPlanExpiry(input.currentExpires, {
    planName: input.planName,
    price: input.amount,
    tenureValue: input.tenureValue,
    tenureUnit: input.tenureUnit,
  });

  if (input.currentExpires && to <= input.currentExpires) {
    throw new Error('Selected plan must extend your subscription beyond its current expiry.');
  }

  const existingOwn = await getDoc(doc(db, 'upiRequests', reqId)).catch(() => null);
  if (existingOwn && existingOwn.exists()) {
    throw new Error(
      'This UPI UTR has already been used for a renewal. Please enter your new payment UTR.'
    );
  }

  const safeTargetName =
    input.targetName.trim().slice(0, 120) || (input.targetType === 'lab' ? 'Lab' : 'Clinic');
  const methodLabel = `UPI (${cleanUpi})`.slice(0, 60);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'upiRequests', reqId), {
      targetType: input.targetType,
      targetId: input.targetId.slice(0, 128),
      targetName: safeTargetName,
      planKey: (input.planKey || 'd30').trim().slice(0, 24),
      planName,
      amount: price,
      tenureValue: Math.max(1, Math.min(1200, Math.round(input.tenureValue))),
      tenureUnit: input.tenureUnit,
      upiId: cleanUpi,
      txnRef: input.txnRef.trim().slice(0, 45),
      utr: cleanUtr,
      submittedByUid: input.submittedByUid.slice(0, 128),
      submittedByName: input.submittedByName.trim().slice(0, 100),
      status: 'approved',
      adminNote: `Instant UPI renewal · Valid till ${to}`.slice(0, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.targetType === 'clinic') {
      batch.update(doc(db, 'clinics', input.targetId), {
        subPlan: planName,
        subExpires: to,
        subSuspended: false,
        lastRenewRef: reqId,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'subs', reqId), {
        clinicId: input.targetId,
        clinicName: safeTargetName,
        plan: planName,
        amount: price,
        from,
        to,
        date: today(),
        method: methodLabel,
        ref: cleanUtr,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'labs', input.targetId), {
        subPlan: planName,
        subExpires: to,
        suspended: false,
        lastRenewRef: reqId,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'labSubs', reqId), {
        labId: input.targetId,
        labName: safeTargetName,
        plan: planName,
        amount: price,
        from,
        to,
        date: today(),
        method: methodLabel,
        ref: cleanUtr,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return to;
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    if (code === 'already-exists') {
      throw new Error(
        'This UPI UTR has already been used for a renewal. Please enter your new payment UTR.'
      );
    }
    handleFirestoreError(error, OperationType.WRITE, `upiRequests/${reqId}`);
  }
}

function sanitizeTicksMap(
  raw: unknown
): Record<string, RatingTickLevel> {
  const out: Record<string, RatingTickLevel> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (
      /^[a-zA-Z0-9_-]{1,32}$/.test(k) &&
      (v === 'good' || v === 'ok' || v === 'poor')
    ) {
      out[k] = v;
    }
    if (Object.keys(out).length >= 10) break;
  }
  return out;
}

export function mapRatingDoc(
  id: string,
  data: Record<string, unknown>
): ClinicDoctorRating {
  return {
    id,
    clinicId: String(data.clinicId || ''),
    doctorId: String(data.doctorId || 'primary'),
    doctorName: String(data.doctorName || ''),
    tokenId: String(data.tokenId || ''),
    ownerUid: String(data.ownerUid || ''),
    clinicTicks: sanitizeTicksMap(data.clinicTicks),
    doctorTicks: sanitizeTicksMap(data.doctorTicks),
    clinicScore: Number(data.clinicScore || 0),
    doctorScore: Number(data.doctorScore || 0),
    feedback: String(data.feedback || ''),
    visitDate: String(data.visitDate || today()),
    created: tsToMs(data.createdAt),
  };
}

export async function submitVisitRatingCloud(input: {
  token: TokenBooking;
  ownerUid: string;
  doctorName: string;
  clinicTicks: Record<string, RatingTickLevel>;
  doctorTicks: Record<string, RatingTickLevel>;
  feedback: string;
}): Promise<ClinicDoctorRating> {
  const cleanClinicTicks = sanitizeTicksMap(input.clinicTicks);
  const cleanDoctorTicks = sanitizeTicksMap(input.doctorTicks);
  if (Object.keys(cleanClinicTicks).length === 0) {
    throw new Error('Please tick at least one clinic rating option.');
  }
  if (Object.keys(cleanDoctorTicks).length === 0) {
    throw new Error('Please tick at least one doctor rating option.');
  }
  const clinicScore = computeScoreFromTicks(cleanClinicTicks);
  const doctorScore = computeScoreFromTicks(cleanDoctorTicks);
  const doctorId = (normalizeDoctorKey(input.token.doctorId) || 'primary').slice(0, 64);
  const cleanDoctorName = input.doctorName.trim().slice(0, 120);
  const cleanFeedback = input.feedback.trim().slice(0, 500);
  const ratingId = `rate_${input.token.id}`;

  try {
    await setDoc(doc(db, 'ratings', ratingId), {
      clinicId: input.token.clinic,
      doctorId,
      doctorName: cleanDoctorName,
      tokenId: input.token.id,
      ownerUid: input.ownerUid,
      clinicTicks: cleanClinicTicks,
      doctorTicks: cleanDoctorTicks,
      clinicScore,
      doctorScore,
      feedback: cleanFeedback,
      visitDate: input.token.date || today(),
      createdAt: serverTimestamp(),
    });
    return {
      id: ratingId,
      clinicId: input.token.clinic,
      doctorId,
      doctorName: cleanDoctorName,
      tokenId: input.token.id,
      ownerUid: input.ownerUid,
      clinicTicks: cleanClinicTicks,
      doctorTicks: cleanDoctorTicks,
      clinicScore,
      doctorScore,
      feedback: cleanFeedback,
      visitDate: input.token.date || today(),
      created: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `ratings/${ratingId}`);
  }
}

export async function fetchClinicRatingsCloud(
  clinicId: string,
  maxItems = 100
): Promise<ClinicDoctorRating[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'ratings'),
        where('clinicId', '==', clinicId),
        limit(maxItems)
      )
    );
    return snap.docs
      .map((d) => mapRatingDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.created - a.created);
  } catch {
    return [];
  }
}

export async function fetchAllRatingsCloud(
  maxItems = 250
): Promise<ClinicDoctorRating[]> {
  try {
    const snap = await getDocs(query(collection(db, 'ratings'), limit(maxItems)));
    return snap.docs
      .map((d) => mapRatingDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.created - a.created);
  } catch {
    return [];
  }
}

