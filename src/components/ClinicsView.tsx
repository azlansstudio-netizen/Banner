import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarOff, Clock, Edit3, Eye, EyeOff, KeyRound, MapPin, Plus, QrCode, Shield, Star, Trash2, Upload } from 'lucide-react';
import { User } from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  BookingOption,
  Clinic,
  ClinicDatabase,
  ClinicDoctor,
  ClinicDoctorRating,
  DEFAULT_WORKING_DAYS,
  PLANS,
  PlanKey,
  SubscriptionPayment,
  TenureUnit,
  WEEKDAY_LABELS,
} from '../types';
import {
  fmtDate,
  formatHolidayRange,
  formatTime12Hour,
  formatWorkingDays,
  getActiveClinics,
  getClinicBookingOption,
  getUpcomingHolidays,
  inr,
  isAnyDoctorOnDuty,
  isClinicActive,
  normalizeWorkingDays,
  sanitizeClinicDoctors,
} from '../lib/storage';
import {
  authEmailToDisplay,
  db as firestoreDb,
  handleFirestoreError,
  isFourDigitPin,
  isValidMobileNumber,
  normalizeMobileInput,
  OperationType,
  provisionMobileAdminAuthUid,
  provisionStaffAuthAccount,
  resolveAccountIdentifier,
} from '../lib/firebase';
import {
  AdminAccount,
  CloudClinic,
  computeCustomPlanExpiry,
  createClinicInCloud,
  deleteClinicDoc,
  fetchAllRatingsCloud,
  formatTenureLabel,
  grantMobileAdminCloud,
  mapAdminDoc,
  mapSubDoc,
  mapUpiRequestDoc,
  renewClinicSubscription,
  revokeAdminCloud,
  seedStarterClinic,
  toggleClinicSuspend,
  updateClinicSettings,
  updateClinicUpiIdCloud,
  UpiPaymentRequest,
} from '../lib/firestoreApi';
import { groupRatingsByClinic } from '../lib/ratings';
import { isValidUpiId, normalizeUpiId } from '../lib/upi';
import { compressDoctorPhoto } from '../lib/imageUpload';
import { useLanguage } from '../lib/i18n';
import { AdditionalDoctorsEditor } from './ui/AdditionalDoctorsEditor';
import { DoctorAvatar } from './ui/DoctorAvatar';
import { DoctorDutyBadge } from './ui/DoctorDutyBadge';
import { Modal } from './ui/Modal';
import { UpiRenewModal } from './modals/UpiRenewModal';
import { AdminContactCard } from './ui/AdminContactCard';
import { AdBannerSettingsCard } from './ui/AdBannerSettingsCard';
import { UpiGatewaySettingsCard } from './ui/UpiGatewaySettingsCard';
import { SubStatusText } from './ui/StatusText';

const ClinicRatingsModal = lazy(() =>
  import('./modals/ClinicRatingsModal').then((m) => ({ default: m.ClinicRatingsModal }))
);

interface ClinicsViewProps {
  db: ClinicDatabase;
  cloudClinics: CloudClinic[];
  user: User | null;
  isAdmin: boolean;
  onSignIn: () => Promise<User | null>;
  onAdminSignIn: () => Promise<User | null>;
  onBookClinic: (clinicId: string) => void;
  onStaffLoginClinic: (clinicId: string) => void;
  onToast: (msg: string) => void;
}

export const ClinicsView: React.FC<ClinicsViewProps> = ({
  db,
  cloudClinics,
  user,
  isAdmin,
  onAdminSignIn,
  onBookClinic,
  onStaffLoginClinic,
  onToast,
}) => {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [adminOpen, setAdminOpen] = useState(false);
  const [subs, setSubs] = useState<SubscriptionPayment[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [allRatings, setAllRatings] = useState<ClinicDoctorRating[]>([]);
  const [ratingsModalClinic, setRatingsModalClinic] = useState<Clinic | null>(null);

  useEffect(() => {
    let active = true;
    fetchAllRatingsCloud(250)
      .then((list) => {
        if (active) setAllRatings(list);
      })
      .catch(() => {
        // Non-fatal: directory works without ratings summary
      });
    return () => {
      active = false;
    };
  }, []);

  const ratingsByClinic = useMemo(() => groupRatingsByClinic(allRatings), [allRatings]);

  const doctorPhotoRef = useRef<HTMLInputElement | null>(null);
  const clinicFormRef = useRef<HTMLElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  const [addFormOpen, setAddFormOpen] = useState(false);
  const [editingClinicId, setEditingClinicId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kForm, setKForm] = useState({
    name: '',
    doctor: '',
    spec: '',
    city: '',
    address: '',
    phone: '',
    fee: '300',
    max: '20',
    morning: '9:00 AM – 1:00 PM',
    afternoon: '',
    evening: '5:00 PM – 8:00 PM',
    workingDays: [...DEFAULT_WORKING_DAYS],
    adminName: '',
    doctorEmail: '',
    adminPin: '',
    doctorImage: '',
    doctorImageInfo: '',
    extraDoctors: [] as ClinicDoctor[],
    repeatDays: '7',
    repeatFee: '0',
    upiId: '',
    bookingOption: 'option1' as BookingOption,
    plan: 'trial' as PlanKey,
    planName: PLANS.trial.name,
    subPrice: String(PLANS.trial.price),
    tenureValue: String(PLANS.trial.tenureValue),
    tenureUnit: PLANS.trial.tenureUnit as TenureUnit,
    method: 'UPI',
  });

  const [renewClinic, setRenewClinic] = useState<CloudClinic | null>(null);
  const [upiEditClinic, setUpiEditClinic] = useState<CloudClinic | null>(null);
  const [upiEditValue, setUpiEditValue] = useState('');
  const [upiEditBusy, setUpiEditBusy] = useState(false);
  const [upiRequests, setUpiRequests] = useState<UpiPaymentRequest[]>([]);

  const [deleteTarget, setDeleteTarget] = useState<CloudClinic | null>(null);

  const [adminAccounts, setAdminAccounts] = useState<AdminAccount[]>([]);
  const [adminName, setAdminName] = useState('');
  const [adminMobile, setAdminMobile] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [showClinicAdminPin, setShowClinicAdminPin] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);

  useEffect(() => {
    if (!isAdmin || !adminOpen) return;
    const q = query(collection(firestoreDb, 'subs'), orderBy('createdAt', 'desc'), limit(30));
    const unsubSubs = onSnapshot(
      q,
      (snap) => {
        setSubs(snap.docs.map((d) => mapSubDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'subs');
      }
    );

    const aq = query(collection(firestoreDb, 'admins'), limit(50));
    const unsubAdmins = onSnapshot(
      aq,
      (snap) => {
        const list = snap.docs
          .map((d) => mapAdminDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.created - a.created);
        setAdminAccounts(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'admins');
      }
    );

    const uq = query(collection(firestoreDb, 'upiRequests'), orderBy('createdAt', 'desc'), limit(40));
    const unsubUpiReqs = onSnapshot(
      uq,
      (snap) => {
        setUpiRequests(
          snap.docs.map((d) => mapUpiRequestDoc(d.id, d.data() as Record<string, unknown>))
        );
      },
      () => {
        // non-fatal before first request
      }
    );

    return () => {
      unsubSubs();
      unsubAdmins();
      unsubUpiReqs();
    };
  }, [isAdmin, adminOpen]);

  const handleAddMobileAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = normalizeMobileInput(adminMobile);
    if (!isValidMobileNumber(digits)) {
      onToast('Enter a valid 10-digit mobile number.');
      return;
    }
    if (adminPassword.length < 6) {
      onToast('Password must be at least 6 characters.');
      return;
    }
    setAdminBusy(true);
    try {
      const displayName = adminName.trim() || 'App Admin';
      const targetUid = await provisionMobileAdminAuthUid(digits, adminPassword, displayName);
      await grantMobileAdminCloud(targetUid, digits, displayName);
      onToast(`Admin login enabled for ${digits}`);
      setAdminName('');
      setAdminMobile('');
      setAdminPassword('');
      setShowAdminPassword(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add mobile admin login');
    } finally {
      setAdminBusy(false);
    }
  };

  const activeClinics = useMemo(() => {
    const q = search.toLowerCase().trim();
    return getActiveClinics(db).filter(
      (c) =>
        !q ||
        `${c.name} ${c.doctor} ${c.spec} ${c.city} ${c.address}`.toLowerCase().includes(q)
    );
  }, [db, search]);

  const handleSeedStarter = async () => {
    if (!user?.email) return;
    setSeeding(true);
    try {
      await seedStarterClinic(user.email);
      onToast('Starter clinic City Care Clinic created');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to seed starter clinic');
    } finally {
      setSeeding(false);
    }
  };

  const handleDoctorPhotoFile = async (file: File) => {
    setPhotoBusy(true);
    try {
      const compressed = await compressDoctorPhoto(file);
      const kb = Math.max(1, Math.round(compressed.approxBytes / 1024));
      setKForm((p) => ({
        ...p,
        doctorImage: compressed.dataUrl,
        doctorImageInfo: `${compressed.width}×${compressed.height} · ${kb} KB`,
      }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to process doctor image');
    } finally {
      setPhotoBusy(false);
    }
  };

  const applyPresetToAddForm = (preset: PlanKey) => {
    if (preset === 'custom') {
      setKForm((p) => ({ ...p, plan: 'custom', planName: '' }));
      return;
    }
    const def = PLANS[preset];
    setKForm((p) => ({
      ...p,
      plan: preset,
      planName: def.name,
      subPrice: String(def.price),
      tenureValue: String(def.tenureValue),
      tenureUnit: def.tenureUnit,
    }));
  };

  const addPreview = useMemo(
    () =>
      computeCustomPlanExpiry(null, {
        planName: kForm.planName,
        price: Number(kForm.subPrice) || 0,
        tenureValue: Number(kForm.tenureValue) || 1,
        tenureUnit: kForm.tenureUnit,
      }),
    [kForm.planName, kForm.subPrice, kForm.tenureValue, kForm.tenureUnit]
  );

  const createEmptyClinicForm = () => ({
    name: '',
    doctor: '',
    spec: '',
    city: '',
    address: '',
    phone: '',
    fee: '300',
    max: '20',
    morning: '9:00 AM – 1:00 PM',
    afternoon: '',
    evening: '5:00 PM – 8:00 PM',
    workingDays: [...DEFAULT_WORKING_DAYS],
    adminName: '',
    doctorEmail: '',
    adminPin: '',
    doctorImage: '',
    doctorImageInfo: '',
    extraDoctors: [] as ClinicDoctor[],
    repeatDays: '7',
    repeatFee: '0',
    upiId: '',
    bookingOption: 'option1' as BookingOption,
    plan: 'trial' as PlanKey,
    planName: PLANS.trial.name,
    subPrice: String(PLANS.trial.price),
    tenureValue: String(PLANS.trial.tenureValue),
    tenureUnit: PLANS.trial.tenureUnit as TenureUnit,
    method: 'UPI',
  });

  const resetClinicForm = () => {
    setKForm(createEmptyClinicForm());
    setShowClinicAdminPin(false);
    setEditingClinicId(null);
  };

  const openEditClinic = (c: CloudClinic) => {
    setEditingClinicId(c.id);
    setKForm({
      ...createEmptyClinicForm(),
      name: c.name || '',
      doctor: c.doctor || '',
      spec: c.spec || '',
      city: c.city || '',
      address: c.address || '',
      phone: c.phone || '',
      fee: String(c.fee ?? 0),
      max: String(c.max ?? 20),
      morning: formatTime12Hour(c.morning || ''),
      afternoon: formatTime12Hour(c.afternoon || ''),
      evening: formatTime12Hour(c.evening || ''),
      workingDays:
        Array.isArray(c.workingDays) && c.workingDays.length > 0
          ? normalizeWorkingDays(c.workingDays)
          : [...DEFAULT_WORKING_DAYS],
      doctorEmail: authEmailToDisplay(c.ownerEmail) || '',
      doctorImage: c.doctorImage || '',
      doctorImageInfo: '',
      extraDoctors: sanitizeClinicDoctors(c.doctors).filter((d) => d.id !== 'primary'),
      repeatDays: String(typeof c.repeatDays === 'number' ? c.repeatDays : 7),
      repeatFee: String(typeof c.repeatFee === 'number' ? c.repeatFee : 0),
      upiId: c.upiId || '',
      bookingOption: getClinicBookingOption(c),
    });
    setAddFormOpen(true);
    setTimeout(() => {
      clinicFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleAddClinicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kForm.name.trim()) return onToast('Clinic name is required');
    if (kForm.phone.trim() && !/^\d{10}$/.test(kForm.phone.trim())) {
      return onToast('Clinic phone must be 10 digits');
    }
    if (kForm.workingDays.length === 0) {
      return onToast('Select at least one working day for the clinic');
    }

    if (editingClinicId) {
      const cleanUpi = normalizeUpiId(kForm.upiId);
      if (cleanUpi && !isValidUpiId(cleanUpi)) {
        return onToast('Enter a valid Doctor / Clinic UPI ID (e.g. drsharma@okaxis) or leave blank');
      }
      setBusy(true);
      try {
        await updateClinicSettings(editingClinicId, {
          name: kForm.name.trim(),
          doctor: kForm.doctor.trim(),
          spec: kForm.spec.trim(),
          city: kForm.city.trim(),
          address: kForm.address.trim(),
          phone: kForm.phone.trim(),
          fee: Math.max(0, Number(kForm.fee) || 0),
          max: Math.max(1, Number(kForm.max) || 1),
          morning: formatTime12Hour(kForm.morning.trim()) || '9:00 AM – 1:00 PM',
          afternoon: formatTime12Hour(kForm.afternoon.trim()),
          evening: formatTime12Hour(kForm.evening.trim()) || '5:00 PM – 8:00 PM',
          workingDays: normalizeWorkingDays(kForm.workingDays),
          upiId: cleanUpi,
          doctorImage: kForm.doctorImage,
          doctors: sanitizeClinicDoctors(kForm.extraDoctors),
          repeatDays: Math.max(0, Math.min(365, Math.round(Number(kForm.repeatDays) || 0))),
          repeatFee: Math.max(0, Math.min(100000, Math.round(Number(kForm.repeatFee) || 0))),
        });
        onToast(`${kForm.name.trim()} updated`);
        resetClinicForm();
        setAddFormOpen(false);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Unable to update clinic');
      } finally {
        setBusy(false);
      }
      return;
    }

    const resolvedDoctor = resolveAccountIdentifier(kForm.doctorEmail);
    if (!resolvedDoctor) {
      return onToast('Enter a valid 10-digit Clinic Administrator mobile number');
    }
    if (!isFourDigitPin(kForm.adminPin)) {
      return onToast('Enter a 4-digit numeric login PIN for the Clinic Administrator');
    }
    const parsedPrice = Number(kForm.subPrice);
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      return onToast('Subscription price must be 0 or more');
    }
    const parsedTenure = Math.round(Number(kForm.tenureValue));
    if (Number.isNaN(parsedTenure) || parsedTenure < 1) {
      return onToast('Tenure duration must be at least 1');
    }

    setBusy(true);
    try {
      await provisionStaffAuthAccount(
        resolvedDoctor.authEmail,
        kForm.adminPin,
        kForm.adminName.trim() || 'Clinic Administrator'
      );
      await createClinicInCloud({
        name: kForm.name.trim(),
        doctor: '',
        spec: '',
        city: kForm.city.trim(),
        address: kForm.address.trim(),
        phone: kForm.phone.trim(),
        fee: 0,
        max: 20,
        morning: '9:00 AM – 1:00 PM',
        afternoon: '',
        evening: '5:00 PM – 8:00 PM',
        workingDays: normalizeWorkingDays(kForm.workingDays),
        adminName: kForm.adminName.trim(),
        doctorEmail: resolvedDoctor.authEmail,
        doctorImage: '',
        doctors: [],
        repeatDays: 7,
        repeatFee: 0,
        upiId: '',
        bookingOption: kForm.bookingOption,
        planName: kForm.planName.trim() || undefined,
        price: parsedPrice,
        tenureValue: parsedTenure,
        tenureUnit: kForm.tenureUnit,
        method: kForm.method,
      });
      onToast(`${kForm.name.trim()} added — administrator can sign in with mobile & 4-digit PIN to add doctors and staff`);
      resetClinicForm();
      setAddFormOpen(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add clinic');
    } finally {
      setBusy(false);
    }
  };

  if (adminOpen && isAdmin) {
    const activeCount = cloudClinics.filter(isClinicActive).length;
    const revenue = subs.reduce((acc, s) => acc + s.amount, 0);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dbe6e6] pb-3 dark:border-[#24393b]">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">App admin</h1>
            <p className="break-all text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              Signed in as {authEmailToDisplay(user?.email)} · Live Firestore console
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAdminOpen(false)}
            className="rounded-lg border border-[#d6e4e4] px-3.5 py-1.5 text-xs font-semibold text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd]"
          >
            Back to directory
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <div className="min-w-0 border-t-2 border-[#0f7b7b]/40 bg-white px-3 py-3 dark:border-[#3cb6b0]/40 dark:bg-[#142224] sm:px-4">
            <div className="break-words font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
              {cloudClinics.length}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Total clinics</div>
          </div>
          <div className="min-w-0 border-t-2 border-[#1b8a4b]/50 bg-white px-3 py-3 dark:border-[#52cc86]/40 dark:bg-[#142224] sm:px-4">
            <div className="break-words font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
              {activeCount}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Active (visible)</div>
          </div>
          <div className="min-w-0 border-t-2 border-[#c0392b]/50 bg-white px-3 py-3 dark:border-[#ef7a6f]/40 dark:bg-[#142224] sm:px-4">
            <div className="break-words font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
              {cloudClinics.length - activeCount}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Expired / suspended</div>
          </div>
          <div className="min-w-0 border-t-2 border-[#0f7b7b]/40 bg-white px-3 py-3 dark:border-[#3cb6b0]/40 dark:bg-[#142224] sm:px-4">
            <div className="break-words font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
              {inr(revenue)}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Subscription revenue</div>
          </div>
        </div>

        <section className="min-w-0 rounded-xl border border-[#dbe6e6] bg-white p-4 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">All clinics</h2>
            <div className="flex flex-wrap items-center gap-2">
              {cloudClinics.length === 0 && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedStarter}
                  className="rounded-lg border border-[#0f7b7b] px-3.5 py-2 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] disabled:opacity-60 dark:border-[#3cb6b0] dark:text-[#5ccbc6]"
                >
                  {seeding ? 'Creating…' : 'Create starter City Care Clinic'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (addFormOpen && !editingClinicId) {
                    setAddFormOpen(false);
                  } else {
                    resetClinicForm();
                    setAddFormOpen(true);
                    setTimeout(() => {
                      clinicFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 50);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213]"
              >
                <Plus className="h-4 w-4" />
                {addFormOpen && !editingClinicId ? 'Close form' : 'Add a clinic'}
              </button>
            </div>
          </div>

          {cloudClinics.length === 0 ? (
            <p className="py-4 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              No clinics yet. Click "Create starter City Care Clinic" or "Add a clinic" to get started.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                    <th className="py-2 pr-3 font-medium">Clinic</th>
                    <th className="py-2 pr-3 font-medium">Plan</th>
                    <th className="py-2 pr-3 font-medium">Valid till</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {cloudClinics.map((c) => (
                    <tr
                      key={c.id}
                      className="border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133]"
                    >
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          <DoctorAvatar
                            name={c.doctor || c.doctors?.[0]?.name || c.name}
                            image={c.doctorImage || c.doctors?.[0]?.doctorImage}
                            sizeClass="h-9 w-9"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                              {c.name}
                            </div>
                            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                              {c.doctor ? (
                                <>
                                  {c.doctor}
                                  {c.doctors && c.doctors.length > 0
                                    ? ` + ${c.doctors.length} more`
                                    : ''}
                                </>
                              ) : c.doctors && c.doctors.length > 0 ? (
                                <>
                                  {c.doctors[0].name}
                                  {c.doctors.length > 1 ? ` + ${c.doctors.length - 1} more` : ''}
                                </>
                              ) : (
                                'No doctors added yet'
                              )}
                              {c.city ? ` · ${c.city}` : ''}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#0a5c5c] dark:text-[#5ccbc6]">
                              <span>{c.upiId ? `UPI: ${c.upiId}` : 'UPI: Not set (counter only)'}</span>
                              <span className="rounded bg-[#e6f4f3] px-1.5 py-0.5 font-sans text-[10px] font-bold text-[#0a5c5c] dark:bg-[#173638] dark:text-[#5ccbc6]">
                                {getClinicBookingOption(c) === 'option2'
                                  ? 'Booking Option 2 (Quick)'
                                  : 'Booking Option 1'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-[#395254] dark:text-[#b6cbcd]">
                        {c.sub ? c.sub.plan : '—'}
                      </td>
                      <td className="py-3 pr-3 tabular-nums text-[#395254] dark:text-[#b6cbcd]">
                        {c.sub ? fmtDate(c.sub.expires) : '—'}
                      </td>
                      <td className="py-3 pr-3">
                        <SubStatusText clinic={c} />
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditClinic(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#0f7b7b]/60 px-2.5 py-1 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0]/60 dark:text-[#5ccbc6]"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setUpiEditClinic(c);
                              setUpiEditValue(c.upiId || '');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[#0f7b7b]/60 px-2.5 py-1 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0]/60 dark:text-[#5ccbc6]"
                          >
                            <QrCode className="h-3 w-3" />
                            UPI ID
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenewClinic(c)}
                            className="rounded-md bg-[#0f7b7b] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213]"
                          >
                            Renew
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await toggleClinicSuspend(c);
                                onToast(c.sub?.suspended ? 'Clinic reactivated' : 'Clinic suspended');
                              } catch (err) {
                                onToast(err instanceof Error ? err.message : 'Action failed');
                              }
                            }}
                            className="rounded-md border border-[#d6e4e4] px-2.5 py-1 text-xs font-medium text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd]"
                          >
                            {c.sub?.suspended ? 'Reactivate' : 'Suspend'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            className="rounded-md border border-[#c0392b]/60 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {addFormOpen && (
          <section
            ref={clinicFormRef}
            className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  {editingClinicId ? 'Edit clinic' : 'Add a clinic'}
                </h2>
                <p className="mt-1 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                  {editingClinicId
                    ? 'Update clinic details, doctors, photos, separate timings, working days, fees, and UPI ID. Only the clinic name and doctors are shown to patients.'
                    : 'Enter clinic details, assign a Clinic Administrator login, and set the subscription. After onboarding, the Clinic Administrator signs in to add doctors (with mobile & 4-digit PIN) and staff.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetClinicForm();
                  setAddFormOpen(false);
                }}
                className="rounded-lg border border-[#d6e4e4] px-3 py-1.5 text-xs font-semibold text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd]"
              >
                Cancel
              </button>
            </div>
            <form onSubmit={handleAddClinicSubmit} className="mt-4 space-y-5">
              {/* Step 1: Clinic details */}
              <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-4 dark:border-[#24393b] dark:bg-[#0e1718]">
                <div className="mb-3">
                  <h3 className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                    1. Clinic details
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                    Clinic name, location, contact number, and weekly working days.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Clinic name *
                    </label>
                    <input
                      type="text"
                      value={kForm.name}
                      onChange={(e) => setKForm((p) => ({ ...p, name: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      City
                    </label>
                    <input
                      type="text"
                      value={kForm.city}
                      onChange={(e) => setKForm((p) => ({ ...p, city: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Clinic phone (10 digits)
                    </label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={kForm.phone}
                      onChange={(e) =>
                        setKForm((p) => ({
                          ...p,
                          phone: e.target.value.replace(/\D/g, '').slice(0, 10),
                        }))
                      }
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Address
                    </label>
                    <input
                      type="text"
                      value={kForm.address}
                      onChange={(e) => setKForm((p) => ({ ...p, address: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        Working days *
                      </label>
                      <span className="text-[11px] font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]">
                        {formatWorkingDays(kForm.workingDays)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {WEEKDAY_LABELS.map(({ day, short, label }) => {
                        const active = kForm.workingDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            aria-pressed={active}
                            aria-label={label}
                            onClick={() => {
                              setKForm((p) => {
                                const exists = p.workingDays.includes(day);
                                if (exists && p.workingDays.length === 1) {
                                  return p;
                                }
                                const next = exists
                                  ? p.workingDays.filter((d) => d !== day)
                                  : [...p.workingDays, day];
                                return { ...p, workingDays: normalizeWorkingDays(next) };
                              });
                            }}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-[#0f7b7b] bg-[#0f7b7b] text-white dark:border-[#2fa59f] dark:bg-[#2fa59f] dark:text-[#081213]'
                                : 'border-[#d6e4e4] bg-white text-[#566d6f] hover:border-[#0f7b7b]/50 hover:text-[#0f7b7b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#8ea8aa]'
                            }`}
                          >
                            {short}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    {!editingClinicId ? (
                      <div>
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                            Booking option *
                          </label>
                          <span className="text-[11px] font-medium text-[#b7791f] dark:text-[#e6b355]">
                            Selectable only during clinic onboarding (locked after saving)
                          </span>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <button
                            type="button"
                            aria-pressed={kForm.bookingOption === 'option1'}
                            onClick={() => setKForm((p) => ({ ...p, bookingOption: 'option1' }))}
                            className={`rounded-xl border p-3 text-left transition-all ${
                              kForm.bookingOption === 'option1'
                                ? 'border-[#0f7b7b] bg-[#e6f4f3] ring-2 ring-[#0f7b7b]/25 dark:border-[#3cb6b0] dark:bg-[#143436] dark:ring-[#3cb6b0]/25'
                                : 'border-[#d6e4e4] bg-white hover:border-[#0f7b7b]/50 dark:border-[#294043] dark:bg-[#142224]'
                            }`}
                          >
                            <div className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                              Option 1 — Full Booking Form
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                              Patient name, mobile number, age, gender, reason, date, timings &amp; payment.
                            </p>
                          </button>
                          <button
                            type="button"
                            aria-pressed={kForm.bookingOption === 'option2'}
                            onClick={() => setKForm((p) => ({ ...p, bookingOption: 'option2' }))}
                            className={`rounded-xl border p-3 text-left transition-all ${
                              kForm.bookingOption === 'option2'
                                ? 'border-[#0f7b7b] bg-[#e6f4f3] ring-2 ring-[#0f7b7b]/25 dark:border-[#3cb6b0] dark:bg-[#143436] dark:ring-[#3cb6b0]/25'
                                : 'border-[#d6e4e4] bg-white hover:border-[#0f7b7b]/50 dark:border-[#294043] dark:bg-[#142224]'
                            }`}
                          >
                            <div className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                              Option 2 — Quick Booking
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                              Patient name, mobile number &amp; timings only (first-time users create a password to register).
                            </p>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-xs dark:border-[#294043] dark:bg-[#142224]">
                        <span className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                          Booking option:{' '}
                          <span className="text-[#0a5c5c] dark:text-[#5ccbc6]">
                            {kForm.bookingOption === 'option2'
                              ? 'Option 2 — Patient name, mobile & timings'
                              : 'Option 1 — Full booking form'}
                          </span>
                        </span>
                        <span className="text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                          Locked at onboarding
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Step 2: Clinic Administrator login (new clinic only) */}
              {!editingClinicId && (
                <div className="rounded-xl border border-[#b8dbd9] bg-[#f4fbfa] p-4 dark:border-[#264b4e] dark:bg-[#0d1f21]">
                  <div className="mb-3">
                    <h3 className="text-sm font-bold text-[#0a5c5c] dark:text-[#5ccbc6]">
                      2. Clinic Administrator login (internal — never shown to patients)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                      The Clinic Administrator oversees the clinic and is the only role allowed to add or remove doctors and staff. Patients only see the clinic name and doctors.
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        Administrator name (internal only)
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        placeholder="e.g. Clinic Manager"
                        value={kForm.adminName}
                        onChange={(e) => setKForm((p) => ({ ...p, adminName: e.target.value }))}
                        className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        Administrator mobile number *
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="10-digit mobile number"
                        value={kForm.doctorEmail}
                        onChange={(e) =>
                          setKForm((p) => ({
                            ...p,
                            doctorEmail: e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 14),
                          }))
                        }
                        className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        4-digit login PIN *
                      </label>
                      <div className="relative">
                        <input
                          type={showClinicAdminPin ? 'text' : 'password'}
                          inputMode="numeric"
                          autoComplete="new-password"
                          maxLength={4}
                          placeholder="e.g. 4821"
                          value={kForm.adminPin}
                          onChange={(e) =>
                            setKForm((p) => ({
                              ...p,
                              adminPin: e.target.value.replace(/\D/g, '').slice(0, 4),
                            }))
                          }
                          className="w-full rounded-lg border border-[#d6e4e4] bg-white py-2 pr-9 pl-3 font-mono text-sm tracking-widest tabular-nums text-[#12292b] placeholder:tracking-normal placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                        />
                        <button
                          type="button"
                          aria-label={showClinicAdminPin ? 'Hide PIN' : 'Show PIN'}
                          onClick={() => setShowClinicAdminPin((v) => !v)}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#566d6f] hover:text-[#12292b] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]"
                        >
                          {showClinicAdminPin ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Doctor details, fee & timings (edit existing clinic only; new clinics are populated by Clinic Administrator) */}
              {editingClinicId && (
              <div className="space-y-4 rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-4 dark:border-[#24393b] dark:bg-[#0e1718]">
                <div>
                  <h3 className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                    2. Doctor details, fee &amp; timings
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                    Update the primary doctor&apos;s photo, speciality, consultation fee, timings, repeat token settings, UPI ID, and any additional doctors.
                  </p>
                </div>

                {/* Doctor photo upload */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleDoctorPhotoFile(file);
                  }}
                  className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-[#c6dada] bg-white p-4 dark:border-[#2a4547] dark:bg-[#142224]"
                >
                  <DoctorAvatar
                    name={kForm.doctor || 'Doctor'}
                    image={kForm.doctorImage}
                    sizeClass="h-16 w-16"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                      Doctor photo (optional)
                    </div>
                    <p className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                      Upload any portrait photo (JPG, PNG, WebP). Shown on the clinic directory and booking page.
                      {kForm.doctorImageInfo ? ` (${kForm.doctorImageInfo})` : ''}
                    </p>
                  </div>
                  <input
                    ref={doctorPhotoRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) handleDoctorPhotoFile(file);
                    }}
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => doctorPhotoRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#0f7b7b] px-3 py-1.5 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] disabled:opacity-60 dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#173638]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {photoBusy
                        ? 'Optimizing…'
                        : kForm.doctorImage
                          ? 'Change photo'
                          : 'Upload photo'}
                    </button>
                    {kForm.doctorImage && (
                      <button
                        type="button"
                        onClick={() =>
                          setKForm((p) => ({ ...p, doctorImage: '', doctorImageInfo: '' }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#c0392b]/50 px-2.5 py-1.5 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                        title="Remove doctor photo"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Primary doctor name
                    </label>
                    <input
                      type="text"
                      value={kForm.doctor}
                      onChange={(e) => setKForm((p) => ({ ...p, doctor: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Speciality
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Pediatrician (MBBS, DCH)"
                      value={kForm.spec}
                      onChange={(e) => setKForm((p) => ({ ...p, spec: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Consultation fee (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={kForm.fee}
                      onChange={(e) => setKForm((p) => ({ ...p, fee: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Tokens per session
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={kForm.max}
                      onChange={(e) => setKForm((p) => ({ ...p, max: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Morning timing
                    </label>
                    <input
                      type="text"
                      value={kForm.morning}
                      onChange={(e) => setKForm((p) => ({ ...p, morning: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Afternoon timing (optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 1:30 PM – 4:30 PM"
                      value={kForm.afternoon}
                      onChange={(e) => setKForm((p) => ({ ...p, afternoon: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm tabular-nums text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Evening timing
                    </label>
                    <input
                      type="text"
                      value={kForm.evening}
                      onChange={(e) => setKForm((p) => ({ ...p, evening: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Repeat token tenure (working days)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={kForm.repeatDays}
                      onChange={(e) => setKForm((p) => ({ ...p, repeatDays: e.target.value }))}
                      placeholder="0 = disabled"
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Repeat token fee (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={kForm.repeatFee}
                      onChange={(e) => setKForm((p) => ({ ...p, repeatFee: e.target.value }))}
                      placeholder="0 for free"
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]">
                      <QrCode className="h-3.5 w-3.5" />
                      Doctor / Clinic UPI ID for patient token payments (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={kForm.upiId}
                      onChange={(e) => setKForm((p) => ({ ...p, upiId: e.target.value }))}
                      placeholder="e.g. drsharma@okaxis or 9800000001@ybl"
                      className="w-full rounded-lg border border-[#b8dbd9] bg-white px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#264b4e] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                    <p className="mt-1 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                      Patients booking tokens for this doctor can pay directly to this UPI ID via QR code or UPI app. Leave blank for pay-at-counter only.
                    </p>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <AdditionalDoctorsEditor
                      doctors={kForm.extraDoctors}
                      onChange={(next) => setKForm((p) => ({ ...p, extraDoctors: next }))}
                      onToast={onToast}
                    />
                  </div>
                </div>
              </div>
              )}

              {/* Step 3: Subscription pricing & tenure section (new clinic only) */}
              {!editingClinicId && (
                <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-4 dark:border-[#24393b] dark:bg-[#0e1718]">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                      3. Subscription price &amp; tenure
                    </h3>
                  <span className="font-mono text-xs font-semibold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                    {addPreview.planName} · {inr(addPreview.price)} · valid till {fmtDate(addPreview.to)}
                  </span>
                </div>
                {/* Quick preset plan buttons matching ₹499 / 30 days, ₹899 / 60 days & ₹4,799 / 360 days */}
                <div className="mb-3 flex flex-wrap gap-2">
                  {(['d30', 'd60', 'd360', 'trial'] as Array<Exclude<PlanKey, 'custom'>>).map((key) => {
                    const def = PLANS[key];
                    const active = kForm.plan === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyPresetToAddForm(key)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                          active
                            ? 'border-[#0f7b7b] bg-[#0f7b7b] text-white shadow-sm dark:border-[#3cb6b0] dark:bg-[#2fa59f] dark:text-[#071415]'
                            : 'border-[#d6e4e4] bg-white text-[#12292b] hover:border-[#0f7b7b]/50 dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]'
                        }`}
                      >
                        {def.name} · {def.price ? inr(def.price) : 'Free'}
                      </button>
                    );
                  })}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Plan preset
                    </label>
                    <select
                      value={kForm.plan}
                      onChange={(e) => applyPresetToAddForm(e.target.value as PlanKey)}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    >
                      {(Object.keys(PLANS) as Array<Exclude<PlanKey, 'custom'>>).map((key) => (
                        <option key={key} value={key}>
                          {PLANS[key].name}
                          {PLANS[key].price ? ` · ${inr(PLANS[key].price)}` : ' · Free'}
                        </option>
                      ))}
                      <option value="custom">Custom price &amp; tenure</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Subscription price (₹) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={kForm.subPrice}
                      onChange={(e) =>
                        setKForm((p) => ({
                          ...p,
                          subPrice: e.target.value,
                          plan: 'custom',
                        }))
                      }
                      placeholder="0 for free"
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Tenure *
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        max={1200}
                        value={kForm.tenureValue}
                        onChange={(e) =>
                          setKForm((p) => ({
                            ...p,
                            tenureValue: e.target.value,
                            plan: 'custom',
                          }))
                        }
                        className="w-24 rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                      />
                      <select
                        value={kForm.tenureUnit}
                        onChange={(e) =>
                          setKForm((p) => ({
                            ...p,
                            tenureUnit: e.target.value as TenureUnit,
                            plan: 'custom',
                          }))
                        }
                        className="flex-1 rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                      >
                        <option value="days">Days</option>
                        <option value="months">Months</option>
                        <option value="years">Years</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Plan label (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={kForm.planName}
                      onChange={(e) => setKForm((p) => ({ ...p, planName: e.target.value }))}
                      placeholder={`Custom (${formatTenureLabel(Number(kForm.tenureValue) || 1, kForm.tenureUnit)})`}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Payment received via
                    </label>
                    <select
                      value={kForm.method}
                      onChange={(e) => setKForm((p) => ({ ...p, method: e.target.value }))}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                    >
                      <option>UPI</option>
                      <option>Bank transfer</option>
                      <option>Cash</option>
                    </select>
                  </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={busy || photoBusy}
                  className="rounded-lg bg-[#0f7b7b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0a5c5c] disabled:opacity-60 dark:bg-[#2fa59f] dark:text-[#081213]"
                >
                  {editingClinicId
                    ? busy
                      ? 'Saving…'
                      : 'Save changes'
                    : busy
                      ? 'Adding…'
                      : 'Add clinic'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetClinicForm();
                    setAddFormOpen(false);
                  }}
                  className="rounded-lg border border-[#d6e4e4] px-4 py-2.5 text-sm font-semibold text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd]"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
          <h2 className="mb-3 text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            Subscription payments
          </h2>
          {subs.length === 0 ? (
            <p className="text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              No subscription payments recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Clinic</th>
                    <th className="py-2 pr-3 font-medium">Plan</th>
                    <th className="py-2 pr-3 font-medium">Period</th>
                    <th className="py-2 pr-3 font-medium">Via</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {subs.map((x) => (
                    <tr
                      key={x.id}
                      className="border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133]"
                    >
                      <td className="py-2.5 pr-3 tabular-nums">{fmtDate(x.date)}</td>
                      <td className="py-2.5 pr-3 font-medium">{x.clinicName}</td>
                      <td className="py-2.5 pr-3">{x.plan}</td>
                      <td className="py-2.5 pr-3 text-xs tabular-nums text-[#566d6f] dark:text-[#8ea8aa]">
                        {fmtDate(x.from)} → {fmtDate(x.to)}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[#395254] dark:text-[#b6cbcd]">
                        {x.method || '—'}
                        {x.ref ? ` · ${x.ref}` : ''}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                        {inr(x.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
                <KeyRound className="h-4.5 w-4.5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                {t('adminMobileAccessTitle')}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#566d6f] dark:text-[#8ea8aa]">
                {t('adminMobileAccessDesc')}
              </p>
            </div>
          </div>

          <form onSubmit={handleAddMobileAdmin} className="mt-4 grid gap-3 sm:grid-cols-4 sm:items-end">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                {t('adminNameLabel')}
              </label>
              <input
                type="text"
                maxLength={100}
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder={t('adminNamePlaceholder')}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                {t('mobileNumber')}
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={14}
                value={adminMobile}
                onChange={(e) => setAdminMobile(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 14))}
                placeholder={t('mobilePlaceholder')}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                {t('password')}
              </label>
              <div className="relative">
                <input
                  type={showAdminPassword ? 'text' : 'password'}
                  minLength={6}
                  autoComplete="new-password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder={t('passwordMinHint')}
                  className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] py-2 pr-9 pl-3 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                />
                <button
                  type="button"
                  aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowAdminPassword((v) => !v)}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-[#566d6f] hover:text-[#12292b] dark:text-[#8ea8aa]"
                >
                  {showAdminPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={adminBusy}
              className="rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c] disabled:opacity-60 dark:bg-[#2fa59f] dark:text-[#081213]"
            >
              {adminBusy ? t('addingAdminBtn') : t('addAdminMobileBtn')}
            </button>
          </form>

          <div className="mt-4 space-y-2">
            {adminAccounts.length === 0 ? (
              <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                {t('noMobileAdminsYet')}
              </p>
            ) : (
              <div className="divide-y divide-[#edf3f3] rounded-lg border border-[#edf3f3] dark:divide-[#1e3133] dark:border-[#1e3133]">
                {adminAccounts.map((acc) => {
                  const isSelf = acc.uid === user?.uid;
                  return (
                    <div
                      key={acc.uid}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                          <span>{acc.name}</span>
                          {isSelf && (
                            <span className="rounded bg-[#e6f4f3] px-1.5 py-0.5 text-[11px] font-semibold text-[#0a5c5c] dark:bg-[#1a3335] dark:text-[#5ccbc6]">
                              {t('youBadge')}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                          {acc.mobile}
                        </div>
                      </div>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await revokeAdminCloud(acc.uid);
                              onToast(`Removed admin access for ${acc.mobile}`);
                            } catch (err) {
                              onToast(err instanceof Error ? err.message : 'Unable to remove admin');
                            }
                          }}
                          className="rounded-lg border border-[#d6e4e4] px-2.5 py-1 text-xs font-medium text-[#c0392b] hover:bg-[#fdecea] dark:border-[#294043] dark:text-[#ef7a6f]"
                        >
                          {t('removeBtn')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <AdBannerSettingsCard onToast={onToast} />

        <UpiGatewaySettingsCard
          targetFilter="clinic"
          requests={upiRequests}
          getCurrentExpiry={(req) => {
            const found = cloudClinics.find((c) => c.id === req.targetId);
            return found?.sub?.expires || null;
          }}
          onToast={onToast}
        />

        <UpiRenewModal
          open={Boolean(renewClinic)}
          isAdmin={isAdmin}
          targetType="clinic"
          targetId={renewClinic?.id || ''}
          targetName={renewClinic?.name || ''}
          currentExpires={renewClinic?.sub?.expires || null}
          currentPlanLabel={renewClinic?.sub?.plan}
          presets={(['d30', 'd60', 'd360', 'trial'] as Array<Exclude<PlanKey, 'custom'>>).map((k) => ({
            key: k,
            name: PLANS[k].name,
            price: PLANS[k].price,
            tenureValue: PLANS[k].tenureValue,
            tenureUnit: PLANS[k].tenureUnit,
          }))}
          defaultPresetKey="d30"
          prefillName={renewClinic?.doctor}
          onClose={() => setRenewClinic(null)}
          onRenewComplete={async ({ planName, price, tenureValue, tenureUnit, method, ref }) => {
            if (!renewClinic) throw new Error('Clinic not selected');
            return renewClinicSubscription(
              renewClinic,
              { planName, price, tenureValue, tenureUnit },
              method,
              ref
            );
          }}
          onToast={onToast}
        />

        <Modal
          open={Boolean(upiEditClinic)}
          onClose={() => (upiEditBusy ? undefined : setUpiEditClinic(null))}
          title={`Doctor UPI ID · ${upiEditClinic?.name || ''}`}
          subtitle={upiEditClinic ? upiEditClinic.doctor : undefined}
          maxWidthClass="max-w-md"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!upiEditClinic) return;
              const cleaned = normalizeUpiId(upiEditValue);
              if (cleaned && !isValidUpiId(cleaned)) {
                return onToast('Enter a valid UPI ID (e.g. drsharma@okaxis) or leave blank to disable.');
              }
              setUpiEditBusy(true);
              try {
                await updateClinicUpiIdCloud(upiEditClinic.id, cleaned);
                onToast(
                  cleaned
                    ? `Updated UPI ID for ${upiEditClinic.name}: ${cleaned}`
                    : `Online UPI disabled for ${upiEditClinic.name} (counter only)`
                );
                setUpiEditClinic(null);
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Failed to update UPI ID');
              } finally {
                setUpiEditBusy(false);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                UPI ID for patient token payments
              </label>
              <input
                type="text"
                maxLength={100}
                value={upiEditValue}
                onChange={(e) => setUpiEditValue(e.target.value)}
                placeholder="e.g. drsharma@okaxis or 9800000001@ybl"
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
              <p className="mt-1.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                Each doctor has a separate UPI ID. Patients will scan this doctor&apos;s QR code or open their UPI app to pay the consultation fee directly. Clear this field to accept clinic-counter payment only.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={upiEditBusy}
                className="rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c] disabled:opacity-60 dark:bg-[#2fa59f] dark:text-[#081213]"
              >
                {upiEditBusy ? 'Saving…' : 'Save UPI ID'}
              </button>
              {upiEditValue && (
                <button
                  type="button"
                  disabled={upiEditBusy}
                  onClick={() => setUpiEditValue('')}
                  className="rounded-lg border border-[#c0392b]/50 px-3 py-2 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={upiEditBusy}
                onClick={() => setUpiEditClinic(null)}
                className="rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#395254] dark:border-[#294043] dark:text-[#b6cbcd]"
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>

        <Modal
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title={`Delete ${deleteTarget?.name || ''}?`}
          maxWidthClass="max-w-md"
        >
          <p className="text-sm text-[#395254] dark:text-[#b6cbcd]">
            This removes the clinic from the directory. To hide it temporarily while preserving everything, use Suspend instead.
          </p>
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  await deleteClinicDoc(deleteTarget.id);
                  onToast('Clinic deleted');
                  setDeleteTarget(null);
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Delete failed');
                }
              }}
              className="rounded-lg bg-[#c0392b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#a53024]"
            >
              Delete clinic
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#395254] dark:border-[#294043] dark:text-[#b6cbcd]"
            >
              Keep
            </button>
          </div>
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#12292b] dark:text-[#e6f1f1]">
            {t('clinicsTitle')} ({activeClinics.length})
          </h1>
          <p className="mt-0.5 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            {t('clinicsSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (isAdmin && user) {
              setAdminOpen(true);
              return;
            }
            const u = await onAdminSignIn();
            if (u) setAdminOpen(true);
          }}
          className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#395254] transition-colors hover:text-[#0f7b7b] dark:text-[#b6cbcd] dark:hover:text-[#5ccbc6]"
        >
          <Shield className="h-3.5 w-3.5" />
          {t('appAdmin')}
        </button>
      </div>

      {getActiveClinics(db).length > 1 && (
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('searchClinics')}
          className="input-3d w-full max-w-md rounded-xl px-4 py-2.5 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
        />
      )}

      {activeClinics.length === 0 ? (
        <div className="card-3d rounded-2xl p-8 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
          {t('noClinicsAvailable')}
          {isAdmin && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="btn-3d-teal rounded-xl px-4 py-2 text-sm font-semibold"
              >
                {t('openAppAdmin')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {activeClinics.map((c) => (
            <article
              key={c.id}
              className="card-3d card-3d-interactive flex min-w-0 flex-col justify-between rounded-2xl p-4 sm:p-5"
            >
              <div>
                <div className="flex items-start gap-3">
                  <DoctorAvatar
                    name={c.doctor || c.doctors?.[0]?.name || c.name}
                    image={c.doctorImage || c.doctors?.[0]?.doctorImage}
                    sizeClass="h-12 w-12"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <h2 className="truncate text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
                        {c.name}
                      </h2>
                      {(c.doctor || (c.doctors && c.doctors.length > 0)) && (
                        <DoctorDutyBadge onDuty={isAnyDoctorOnDuty(c)} />
                      )}
                    </div>
                    <p className="mt-0.5 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]">
                      {c.doctor ? (
                        <>
                          {c.doctor}
                          {c.doctors && c.doctors.length > 0 && (
                            <span className="ml-1.5 text-xs font-semibold text-[#0f7b7b] dark:text-[#5ccbc6]">
                              + {c.doctors.length} more
                            </span>
                          )}
                        </>
                      ) : c.doctors && c.doctors.length > 0 ? (
                        <>
                          {c.doctors[0].name}
                          {c.doctors.length > 1 && (
                            <span className="ml-1.5 text-xs font-semibold text-[#0f7b7b] dark:text-[#5ccbc6]">
                              + {c.doctors.length - 1} more
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-[#6d8587] dark:text-[#8ea8aa]">
                          Doctors coming soon
                        </span>
                      )}
                    </p>
                    {(c.spec || (!c.doctor && c.doctors?.[0]?.spec)) && (
                      <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                        {c.spec || c.doctors?.[0]?.spec}
                      </p>
                    )}
                    {(() => {
                      const rs = ratingsByClinic[c.id];
                      if (!rs || rs.count === 0) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => setRatingsModalClinic(c)}
                          className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[#cde3e2] bg-[#edf8f7] px-2 py-0.5 text-[11px] font-bold text-[#0a5c5c] tabular-nums transition-colors hover:bg-[#daf0ee] dark:border-[#24474a] dark:bg-[#153134] dark:text-[#5ccbc6]"
                        >
                          <Star className="h-3 w-3 fill-current" />
                          {rs.overallAvg.toFixed(1)} ({rs.count})
                        </button>
                      );
                    })()}
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                  {(c.address || c.city || c.phone) && (
                    <div className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                      <span>
                        {[c.address, c.city].filter(Boolean).join(', ')}
                        {c.phone ? ` · ${c.phone}` : ''}
                      </span>
                    </div>
                  )}
                  <div className="flex items-start gap-1.5 tabular-nums">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                    <span>
                      Morning {formatTime12Hour(c.morning)}
                      {c.afternoon ? ` · Afternoon ${formatTime12Hour(c.afternoon)}` : ''} · Evening {formatTime12Hour(c.evening)}
                      {Array.isArray(c.workingDays) && c.workingDays.length > 0 && c.workingDays.length < 7
                        ? ` · ${formatWorkingDays(c.workingDays)}`
                        : ''}
                    </span>
                  </div>
                  {(() => {
                    const nextHoliday = getUpcomingHolidays(c)[0];
                    if (!nextHoliday) return null;
                    return (
                      <div className="flex items-start gap-1.5 text-[#b7791f] dark:text-[#e6b355]">
                        <CalendarOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Closed: {formatHolidayRange(nextHoliday)}
                          {nextHoliday.note ? ` (${nextHoliday.note})` : ''}
                        </span>
                      </div>
                    );
                  })()}
                  {typeof c.repeatDays === 'number' && c.repeatDays > 0 && (
                    <div className="text-xs text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                      Repeat token: {c.repeatFee ? inr(c.repeatFee) : 'Free'} within {c.repeatDays} working day{c.repeatDays === 1 ? '' : 's'}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf3f3] pt-3.5 dark:border-[#1e3133]">
                <span className="font-mono text-sm font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                  {c.doctor || (c.doctors && c.doctors.length > 0) ? `Fee ${inr(c.fee)}` : 'Doctors pending'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onStaffLoginClinic(c.id)}
                    className="btn-3d-surface rounded-xl px-3 py-1.5 text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
                  >
                    {t('staffLogin')}
                  </button>
                  <button
                    type="button"
                    disabled={!c.doctor && (!c.doctors || c.doctors.length === 0)}
                    onClick={() => onBookClinic(c.id)}
                    className="btn-3d-teal rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {c.doctor || (c.doctors && c.doctors.length > 0) ? t('bookToken') : 'No doctors yet'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <AdminContactCard audience="clinic" onToast={onToast} />

      {ratingsModalClinic && (
        <Suspense fallback={null}>
          <ClinicRatingsModal
            open={Boolean(ratingsModalClinic)}
            clinic={ratingsModalClinic}
            onClose={() => setRatingsModalClinic(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
