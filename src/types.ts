export type StaffRole = 'clinic_admin' | 'doctor' | 'cashier' | 'rec1' | 'rec2' | 'rec3';

export type SessionKey = 'morning' | 'afternoon' | 'evening';

export type TokenStatus = 'waiting' | 'inroom' | 'done' | 'cancelled' | 'noshow';

export type PaymentState = 'paid' | 'pending';

export type PaymentMethod = 'upi' | 'card' | 'cash';

export type BookingOption = 'option1' | 'option2';

export type AppTab = 'book' | 'my' | 'doc' | 'clinics' | 'labs' | 'privacy';

export type DoctorTab = 'queue' | 'pts' | 'hist' | 'pay' | 'labs' | 'ratings' | 'staff' | 'holidays' | 'set';

export type PlanKey = 'd30' | 'd60' | 'd360' | 'trial' | 'custom';

export type LabPlanKey = 'd30' | 'd60' | 'trial' | 'custom';

export type TenureUnit = 'days' | 'months' | 'years';

export interface ClinicHoliday {
  id: string;
  from: string; // YYYY-MM-DD
  to: string;   // YYYY-MM-DD
  note: string;
}

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  pin?: string;
  email?: string;
}

export interface StockItem {
  id: string;
  name: string;
  unit: string;
  qty: number;
  low: number;
}

export interface Subscription {
  plan: string;
  expires: string; // YYYY-MM-DD
  suspended: boolean;
}

export interface ClinicDoctor {
  id: string;
  name: string;
  spec: string;
  doctorImage?: string;
  morning?: string;
  afternoon?: string;
  evening?: string;
}

export interface Clinic {
  id: string;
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
  pin?: string;
  staff: StaffMember[];
  stock: StockItem[];
  sub: Subscription | null;
  staffRoles?: Record<string, StaffRole>;
  ownerEmail?: string;
  doctorImage?: string;
  doctors?: ClinicDoctor[];
  doctorDuty?: Record<string, boolean>;
  holidays?: ClinicHoliday[];
  repeatDays?: number;
  repeatFee?: number;
  upiId?: string;
  bookingOption?: BookingOption;
}

export interface TokenBooking {
  id: string;
  clinic: string;
  ownerUid?: string;
  doctorId?: string;
  doctorName?: string;
  name: string;
  phone: string;
  age: string | number;
  gender: string;
  reason: string;
  date: string; // YYYY-MM-DD
  session: SessionKey;
  fee: number;
  no: number;
  method: PaymentMethod;
  pay: PaymentState;
  at?: 'clinic' | 'online' | '';
  txn: string;
  status: TokenStatus;
  created: number;
  walkin?: boolean;
  addedBy?: string;
  paidAt?: number;
  paidBy?: string;
  refund?: boolean;
  refundDone?: boolean;
  refundUpiId?: string;
  refundMethod?: 'upi' | 'cash' | '';
  refundTxn?: string;
  refundBy?: string;
  refundVerified?: boolean;
  visitType?: 'new' | 'repeat';
  prevVisitDate?: string;
  repeatRefId?: string;
  repeatRefType?: 'record' | 'token' | '';
  emergency?: boolean;
  emergencyLabel?: string;
  insertAfterNo?: number;
  displayNo?: number;
}

export interface PrescribedMed {
  n: string;
  d: string;
  days: string;
  qty?: number;
}

export interface ConsultationRecord {
  id: string;
  clinic: string;
  tokenId: string | null;
  ownerUid?: string;
  phone: string;
  name: string;
  date: string; // YYYY-MM-DD
  created: number;
  vitals: string;
  diagnosis: string;
  meds: PrescribedMed[];
  treatment: string;
  advice: string;
  follow: string;
  by?: string;
  role?: StaffRole;
}

export interface SubscriptionPayment {
  id: string;
  clinic: string;
  clinicName: string;
  plan: string;
  amount: number;
  from: string;
  to: string;
  date: string;
  method: string;
  ref: string;
}

export interface ClinicDatabase {
  clinics: Clinic[];
  tokens: TokenBooking[];
  records: ConsultationRecord[];
  admin: { pin: string };
  subs: SubscriptionPayment[];
}

export interface PatientSummary {
  phone: string;
  name: string;
  age: string | number;
  gender: string;
  visits: number;
}

export interface PlanDefinition {
  name: string;
  days?: number;
  months?: number;
  price: number;
  tenureValue: number;
  tenureUnit: TenureUnit;
}

export const PLANS: Record<Exclude<PlanKey, 'custom'>, PlanDefinition> = {
  d30: { name: '30 Days Plan', days: 30, price: 499, tenureValue: 30, tenureUnit: 'days' },
  d60: { name: '60 Days Plan', days: 60, price: 899, tenureValue: 60, tenureUnit: 'days' },
  d360: { name: '360 Days Plan', days: 360, price: 4799, tenureValue: 360, tenureUnit: 'days' },
  trial: { name: 'Free trial (14 days)', days: 14, price: 0, tenureValue: 14, tenureUnit: 'days' },
};

export const LAB_PLANS: Record<Exclude<LabPlanKey, 'custom'>, PlanDefinition> = {
  d30: { name: '30 Days Plan', days: 30, price: 199, tenureValue: 30, tenureUnit: 'days' },
  d60: { name: '60 Days Plan', days: 60, price: 349, tenureValue: 60, tenureUnit: 'days' },
  trial: { name: 'Free trial (14 days)', days: 14, price: 0, tenureValue: 14, tenureUnit: 'days' },
};

export const ROLE_NAME: Record<StaffRole, string> = {
  clinic_admin: 'Clinic Administrator',
  doctor: 'Doctor',
  cashier: 'Cashier',
  rec1: 'Receptionist 1',
  rec2: 'Receptionist 2',
  rec3: 'Receptionist 3',
};

export const SESS_NAME: Record<SessionKey, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

export const SESSION_ORDER: Record<SessionKey, number> = {
  morning: 0,
  afternoon: 1,
  evening: 2,
};

export const WEEKDAY_LABELS: Array<{ day: number; short: string; label: string }> = [
  { day: 0, short: 'Sun', label: 'Sunday' },
  { day: 1, short: 'Mon', label: 'Monday' },
  { day: 2, short: 'Tue', label: 'Tuesday' },
  { day: 3, short: 'Wed', label: 'Wednesday' },
  { day: 4, short: 'Thu', label: 'Thursday' },
  { day: 5, short: 'Fri', label: 'Friday' },
  { day: 6, short: 'Sat', label: 'Saturday' },
];

export const DEFAULT_WORKING_DAYS: number[] = [1, 2, 3, 4, 5, 6];

export const STOCK_UNITS = [
  'tablets',
  'capsules',
  'bottles',
  'strips',
  'sachets',
  'vials',
  'tubes',
  'units',
];

export const STARTER_STOCK: Array<[string, string, number, number]> = [
  ['Paracetamol 650 mg', 'tablets', 200, 30],
  ['Paracetamol 500 mg', 'tablets', 200, 30],
  ['Ibuprofen 400 mg', 'tablets', 80, 20],
  ['Cetirizine 10 mg', 'tablets', 120, 20],
  ['Amoxicillin 500 mg', 'capsules', 90, 20],
  ['Azithromycin 500 mg', 'tablets', 40, 10],
  ['Pantoprazole 40 mg', 'tablets', 100, 20],
  ['Amlodipine 5 mg', 'tablets', 150, 30],
  ['Metformin 500 mg', 'tablets', 120, 30],
  ['Ambroxol syrup 100 ml', 'bottles', 25, 5],
  ['ORS sachet', 'sachets', 60, 15],
  ['Vitamin D3 60000 IU', 'sachets', 30, 8],
];

export function tabsForRole(role?: StaffRole, isClinicAdmin = false): Array<[DoctorTab, string]> {
  if (role === 'clinic_admin' || isClinicAdmin) {
    return [
      ['queue', 'Queue'],
      ['pts', 'Patients'],
      ['hist', 'Treatment history'],
      ['pay', 'Payments'],
      ['labs', 'Tied labs'],
      ['ratings', 'Ratings'],
      ['staff', 'Staff'],
      ['holidays', 'Holidays'],
      ['set', 'Settings'],
    ];
  }
  if (role === 'doctor') {
    return [
      ['queue', 'Queue'],
      ['pts', 'Patients'],
      ['hist', 'Treatment history'],
      ['pay', 'Payments'],
      ['labs', 'Tied labs'],
      ['ratings', 'Ratings'],
    ];
  }
  if (role === 'cashier') {
    return [['pay', 'Payments']];
  }
  return [
    ['queue', 'Queue'],
    ['pts', 'Patients'],
    ['hist', 'Treatment history'],
  ];
}

export type LabRole = 'lab_manager' | 'lab_tech';

export type LabReportStatus = 'pending' | 'ready';

export interface LabStaffMember {
  id: string;
  name: string;
  email: string;
  role: LabRole;
}

export interface Lab {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  timings: string;
  services: string;
  suspended: boolean;
  sub: Subscription | null;
  ownerEmail: string;
  staffRoles: Record<string, LabRole>;
  tiedClinicIds: string[];
}

export interface LabSubscriptionPayment {
  id: string;
  labId: string;
  labName: string;
  plan: string;
  amount: number;
  from: string;
  to: string;
  date: string;
  method: string;
  ref: string;
}

export interface LabReportValue {
  name: string;
  value: string;
  unit: string;
  range: string;
}

export interface LabReport {
  id: string;
  labId: string;
  labName: string;
  clinicId: string;
  patientUid: string;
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
  reportDate: string; // YYYY-MM-DD
  updatedBy: string;
  created: number;
  updated: number;
}

export const LAB_ROLE_NAME: Record<LabRole, string> = {
  lab_manager: 'Lab Manager',
  lab_tech: 'Lab Technician',
};

export const LAB_CATEGORIES = [
  'Blood Report / CBC',
  'Diabetes / Sugar',
  'Lipid Profile',
  'Thyroid Profile',
  'Liver Function (LFT)',
  'Kidney Function (KFT)',
  'Urine Test',
  'Fever / Dengue / Malaria',
  'Vitamin / Hormone',
  'X-Ray / Scan / Other',
];

export type LabOrderStatus = 'ordered' | 'received' | 'completed';

export interface ClinicLabTest {
  id: string;
  name: string;
  category: string;
  notes: string;
}

export interface LabTestOrder {
  id: string;
  clinicId: string;
  clinicName: string;
  doctorName: string;
  labId: string;
  labName: string;
  patientUid: string;
  patientName: string;
  patientPhone: string;
  patientAge: number;
  patientGender: string;
  tests: string[];
  notes: string;
  status: LabOrderStatus;
  reportId: string;
  orderDate: string; // YYYY-MM-DD
  created: number;
  updated: number;
}

export const STARTER_LAB_TESTS: Array<{ name: string; category: string; notes: string }> = [
  { name: 'Sugar Test (FBS)', category: 'Diabetes / Sugar', notes: 'Fasting 8–10 hours' },
  { name: 'Sugar Test (PPBS)', category: 'Diabetes / Sugar', notes: '2 hours after meal' },
  { name: 'HbA1c', category: 'Diabetes / Sugar', notes: '3-month average sugar' },
  { name: 'White Blood Count (WBC)', category: 'Blood Report / CBC', notes: '' },
  { name: 'Complete Blood Count (CBC)', category: 'Blood Report / CBC', notes: '' },
  { name: 'Hemoglobin (Hb)', category: 'Blood Report / CBC', notes: '' },
  { name: 'Platelet Count', category: 'Blood Report / CBC', notes: '' },
  { name: 'Lipid Profile', category: 'Lipid Profile', notes: 'Fasting preferred' },
  { name: 'Thyroid Profile (TSH)', category: 'Thyroid Profile', notes: '' },
  { name: 'Urine Routine', category: 'Urine Test', notes: 'Mid-stream sample' },
  { name: 'Liver Function Test (LFT)', category: 'Liver Function (LFT)', notes: '' },
  { name: 'Kidney Function Test (KFT)', category: 'Kidney Function (KFT)', notes: '' },
];

export type RatingTickLevel = 'good' | 'ok' | 'poor';

export interface RatingTickCategory {
  key: string;
  label: string;
  options: Array<{ value: RatingTickLevel; label: string }>;
}

export const CLINIC_RATING_CATEGORIES: RatingTickCategory[] = [
  {
    key: 'cleanliness',
    label: 'Cleanliness & hygiene',
    options: [
      { value: 'good', label: 'Clean & hygienic' },
      { value: 'ok', label: 'Average' },
      { value: 'poor', label: 'Needs cleaning' },
    ],
  },
  {
    key: 'waiting',
    label: 'Waiting time',
    options: [
      { value: 'good', label: 'Quick & smooth' },
      { value: 'ok', label: 'Moderate wait' },
      { value: 'poor', label: 'Long wait' },
    ],
  },
  {
    key: 'staff',
    label: 'Staff behaviour',
    options: [
      { value: 'good', label: 'Polite & helpful' },
      { value: 'ok', label: 'Okay' },
      { value: 'poor', label: 'Needs improvement' },
    ],
  },
  {
    key: 'comfort',
    label: 'Comfort & seating',
    options: [
      { value: 'good', label: 'Comfortable' },
      { value: 'ok', label: 'Average' },
      { value: 'poor', label: 'Needs upgrade' },
    ],
  },
];

export const DOCTOR_RATING_CATEGORIES: RatingTickCategory[] = [
  {
    key: 'treatment',
    label: 'Treatment quality',
    options: [
      { value: 'good', label: 'Very effective' },
      { value: 'ok', label: 'Good' },
      { value: 'poor', label: 'Needs follow-up' },
    ],
  },
  {
    key: 'explanation',
    label: 'Explanation & clarity',
    options: [
      { value: 'good', label: 'Explained clearly' },
      { value: 'ok', label: 'Brief' },
      { value: 'poor', label: 'Unclear' },
    ],
  },
  {
    key: 'listening',
    label: 'Listening & care',
    options: [
      { value: 'good', label: 'Listened patiently' },
      { value: 'ok', label: 'Okay' },
      { value: 'poor', label: 'Rushed' },
    ],
  },
  {
    key: 'prescription',
    label: 'Prescription & advice',
    options: [
      { value: 'good', label: 'Clear & helpful' },
      { value: 'ok', label: 'Okay' },
      { value: 'poor', label: 'Confusing' },
    ],
  },
];

export interface ClinicDoctorRating {
  id: string;
  clinicId: string;
  doctorId: string;
  doctorName: string;
  tokenId: string;
  ownerUid: string;
  clinicTicks: Record<string, RatingTickLevel>;
  doctorTicks: Record<string, RatingTickLevel>;
  clinicScore: number; // 1..5 computed from ticks
  doctorScore: number; // 1..5 computed from ticks
  feedback: string;
  visitDate: string; // YYYY-MM-DD
  created: number;
}

