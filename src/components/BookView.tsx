import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  MapPin,
  Phone,
  QrCode,
  RefreshCw,
  Search,
  Star,
  Stethoscope,
  Ticket,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  ClinicDatabase,
  ClinicDoctorRating,
  ConsultationRecord,
  SESS_NAME,
  SessionKey,
  TokenBooking,
} from '../types';
import {
  fmtDate,
  formatHolidayRange,
  formatTime12Hour,
  formatWorkingDays,
  getActiveClinics,
  getClinic,
  getClinicBookingOption,
  getClinicDoctors,
  getDoctorTimings,
  getHolidayForDate,
  getUpcomingHolidays,
  hasCustomDoctorTimings,
  inr,
  isAnyDoctorOnDuty,
  isClinicWorkingDay,
  isDoctorOnDuty,
  today,
} from '../lib/storage';
import {
  authEmailToDisplay,
  db as firestoreDb,
  describeAuthError,
  getAuthErrorCode,
  handleFirestoreError,
  isMobileAuthEmail,
  OperationType,
  registerWithMobilePassword,
  signInWithMobilePassword,
} from '../lib/firebase';
import {
  bookTokenTransaction,
  EligibleRepeatVisit,
  fetchAllRatingsCloud,
  fetchPatientPastVisits,
  findEligibleRepeatVisit,
  slotDocId,
} from '../lib/firestoreApi';
import { groupRatingsByClinic, groupRatingsByDoctor } from '../lib/ratings';
import { isValidUpiId } from '../lib/upi';
import { useLanguage } from '../lib/i18n';
import { DoctorAvatar } from './ui/DoctorAvatar';
import { DoctorDutyBadge } from './ui/DoctorDutyBadge';
import { Modal } from './ui/Modal';
const TicketModal = lazy(() =>
  import('./modals/TicketModal').then((m) => ({ default: m.TicketModal }))
);
const PatientUpiPayModal = lazy(() =>
  import('./modals/PatientUpiPayModal').then((m) => ({ default: m.PatientUpiPayModal }))
);
const ClinicRatingsModal = lazy(() =>
  import('./modals/ClinicRatingsModal').then((m) => ({ default: m.ClinicRatingsModal }))
);

interface BookViewProps {
  db: ClinicDatabase;
  loadingClinics: boolean;
  user: User | null;
  isAdmin: boolean;
  selectedClinicId: string | null;
  onSelectClinic: (id: string) => void;
  onSignIn: () => Promise<User | null>;
  onGoToMyTokens: () => void;
  onGoToAdmin: () => void;
  onToast: (msg: string) => void;
}

const CalendarClockBadge: React.FC = () => (
  <div
    aria-hidden="true"
    className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-white via-[#ecfaf9] to-[#bceee8] shadow-[0_6px_16px_rgba(4,54,66,0.3),inset_0_1px_1px_#ffffff] sm:h-16 sm:w-16"
  >
    <CalendarDays className="h-8 w-8 text-[#087f8c] sm:h-9 sm:w-9" />
    <span className="absolute -right-1.5 -bottom-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#23d2c1] to-[#08808a] text-white shadow-md">
      <Clock className="h-3.5 w-3.5" />
    </span>
  </div>
);

export const BookView: React.FC<BookViewProps> = ({
  db,
  loadingClinics,
  user,
  isAdmin,
  selectedClinicId,
  onSelectClinic,
  onSignIn,
  onGoToMyTokens,
  onGoToAdmin,
  onToast,
}) => {
  const { t } = useLanguage();
  const activeClinics = useMemo(() => getActiveClinics(db), [db]);

  const effectiveClinicId = useMemo(() => {
    if (selectedClinicId && activeClinics.some((c) => c.id === selectedClinicId)) {
      return selectedClinicId;
    }
    return '';
  }, [activeClinics, selectedClinicId]);

  const clinic = effectiveClinicId ? getClinic(db, effectiveClinicId) : null;

  const [clinicSearch, setClinicSearch] = useState('');
  const [clinicDropdownOpen, setClinicDropdownOpen] = useState(false);
  const clinicPickerRef = useRef<HTMLDivElement | null>(null);
  const clinicInputRef = useRef<HTMLInputElement | null>(null);

  const [genderDropdownOpen, setGenderDropdownOpen] = useState(false);
  const [dateDropdownOpen, setDateDropdownOpen] = useState(false);
  const genderPickerRef = useRef<HTMLDivElement | null>(null);
  const datePickerRef = useRef<HTMLDivElement | null>(null);
  const [allRatings, setAllRatings] = useState<ClinicDoctorRating[]>([]);
  const [ratingsModalOpen, setRatingsModalOpen] = useState(false);
  const [ratingsDoctorId, setRatingsDoctorId] = useState<string>('all');

  // Option 2 first-time password registration / quick sign-in modal state
  const [option2PwdOpen, setOption2PwdOpen] = useState(false);
  const [option2Pwd, setOption2Pwd] = useState('');
  const [option2ShowPwd, setOption2ShowPwd] = useState(false);
  const [option2PwdBusy, setOption2PwdBusy] = useState(false);
  const [option2PwdError, setOption2PwdError] = useState('');

  useEffect(() => {
    let active = true;
    fetchAllRatingsCloud(250)
      .then((list) => {
        if (active) setAllRatings(list);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  const ratingsByClinic = useMemo(() => groupRatingsByClinic(allRatings), [allRatings]);
  const doctorRatingsForClinic = useMemo(
    () => (effectiveClinicId ? groupRatingsByDoctor(allRatings, effectiveClinicId) : {}),
    [allRatings, effectiveClinicId]
  );

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (clinicPickerRef.current && !clinicPickerRef.current.contains(target)) {
        setClinicDropdownOpen(false);
      }
      if (genderPickerRef.current && !genderPickerRef.current.contains(target)) {
        setGenderDropdownOpen(false);
      }
      if (datePickerRef.current && !datePickerRef.current.contains(target)) {
        setDateDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const filteredClinics = useMemo(() => {
    const q = clinicSearch.trim().toLowerCase();
    if (!q) return [];
    const matchesWordInitial = (text: string) =>
      text
        .toLowerCase()
        .split(/[\s,.\-()/]+/)
        .some((word) => word.startsWith(q));
    const list = activeClinics.filter((c) => {
      const docNames = (c.doctors || []).map((d) => d.name).join(' ');
      return (
        matchesWordInitial(c.name) ||
        matchesWordInitial(c.doctor || '') ||
        matchesWordInitial(docNames) ||
        matchesWordInitial(c.city || '')
      );
    });
    return [...list].sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      return aStarts - bStarts || a.name.localeCompare(b.name);
    });
  }, [activeClinics, clinicSearch]);

  const days = useMemo(() => {
    const out: string[] = [];
    const base = new Date();
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      out.push(d.toLocaleDateString('en-CA'));
    }
    return out;
  }, []);
  const [date, setDate] = useState(today());
  const [session, setSession] = useState<SessionKey>('morning');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('Female');
  const [reason, setReason] = useState('');
  const [genderTouched, setGenderTouched] = useState(false);
  const [dateTouched, setDateTouched] = useState(false);
  const [sessionTouched, setSessionTouched] = useState(false);
  const [payTouched, setPayTouched] = useState(false);
  const [selectedDoctorId, setSelectedDoctorId] = useState('primary');
  const [doctorTouched, setDoctorTouched] = useState(false);
  const [pastRecords, setPastRecords] = useState<Array<ConsultationRecord & { ownerUid?: string }>>([]);
  const [pastTokens, setPastTokens] = useState<Array<TokenBooking & { ownerUid?: string }>>([]);
  const [checkingPastVisits, setCheckingPastVisits] = useState(false);
  const [slotCounts, setSlotCounts] = useState<Record<string, { bookedCount: number; nextNo: number }>>({});
  const [bookingBusy, setBookingBusy] = useState(false);
  const [payChoice, setPayChoice] = useState<'upi' | 'counter'>('upi');
  const [upiPayOpen, setUpiPayOpen] = useState(false);
  const [pendingBookingAuth, setPendingBookingAuth] = useState<{
    user: User;
    repeat: EligibleRepeatVisit | null;
  } | null>(null);

  const [bookedTicket, setBookedTicket] = useState<TokenBooking | null>(null);

  const registeredMobile =
    user && isMobileAuthEmail(user.email) ? authEmailToDisplay(user.email) : '';

  useEffect(() => {
    if (registeredMobile && !phone) {
      setPhone(registeredMobile);
    }
  }, [registeredMobile, phone]);

  useEffect(() => {
    setSelectedDoctorId('primary');
    setDoctorTouched(false);
    setSessionTouched(false);
    setPayTouched(false);
  }, [clinic?.id]);

  // Load past consultation records and completed tokens for verified registered mobile
  useEffect(() => {
    let active = true;
    if (!user?.uid || !registeredMobile) {
      setPastRecords([]);
      setPastTokens([]);
      return;
    }
    setCheckingPastVisits(true);
    fetchPatientPastVisits(user.uid, user.email)
      .then(({ records, tokens }) => {
        if (!active) return;
        setPastRecords(records);
        setPastTokens(tokens);
      })
      .catch(() => {
        if (!active) return;
        setPastRecords([]);
        setPastTokens([]);
      })
      .finally(() => {
        if (active) setCheckingPastVisits(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid, user?.email, registeredMobile, bookedTicket?.id]);

  // Live public slot counters (non-PII)
  useEffect(() => {
    if (!effectiveClinicId || !date) {
      setSlotCounts({});
      return;
    }
    const path = `clinics/${effectiveClinicId}/slots`;
    const q = query(collection(firestoreDb, path), where('date', '==', date));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<string, { bookedCount: number; nextNo: number }> = {};
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          next[docSnap.id] = {
            bookedCount: Number(data.bookedCount || 0),
            nextNo: Number(data.nextNo || 1),
          };
        });
        setSlotCounts(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [effectiveClinicId, date]);

  const repeatDays = clinic ? (typeof clinic.repeatDays === 'number' ? clinic.repeatDays : 7) : 7;
  const repeatFee = clinic ? (typeof clinic.repeatFee === 'number' ? clinic.repeatFee : 0) : 0;

  const eligibleRepeat: EligibleRepeatVisit | null = useMemo(() => {
    if (!user?.uid || !registeredMobile || !clinic?.id || repeatDays <= 0) return null;
    return findEligibleRepeatVisit({
      clinicId: clinic.id,
      repeatDays,
      bookingDate: date,
      holidays: clinic.holidays,
      workingDays: clinic.workingDays,
      formPhone: phone,
      userUid: user.uid,
      authEmail: user.email,
      requireRegisteredMobile: true,
      records: pastRecords,
      tokens: pastTokens,
    });
  }, [user?.uid, user?.email, registeredMobile, clinic?.id, clinic?.holidays, clinic?.workingDays, repeatDays, date, phone, pastRecords, pastTokens]);

  useEffect(() => {
    const docs = getClinicDoctors(clinic);
    const chosen = docs.find((d) => d.id === selectedDoctorId) || docs[0] || null;
    const tim = getDoctorTimings(clinic, chosen);
    const hasM = Boolean(tim.morning.trim());
    const hasA = Boolean(tim.afternoon.trim());
    const hasE = Boolean(tim.evening.trim());
    if (!hasM && !hasA && !hasE) return;
    if (
      (session === 'morning' && !hasM) ||
      (session === 'afternoon' && !hasA) ||
      (session === 'evening' && !hasE)
    ) {
      setSession(hasM ? 'morning' : hasA ? 'afternoon' : 'evening');
    }
  }, [clinic?.id, clinic?.morning, clinic?.afternoon, clinic?.evening, clinic?.doctors, selectedDoctorId, session]);

  if (loadingClinics) {
    return (
      <div className="card-3d rounded-[28px] p-8">
        <div className="h-20 w-full animate-pulse rounded-2xl bg-[#dbeff5] dark:bg-[#193038]" />
        <div className="mt-5 h-12 w-full animate-pulse rounded-full bg-[#e6f3fa] dark:bg-[#15282f]" />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="h-20 animate-pulse rounded-2xl bg-[#e6f3fa] dark:bg-[#15282f]" />
          <div className="h-20 animate-pulse rounded-2xl bg-[#e6f3fa] dark:bg-[#15282f]" />
        </div>
      </div>
    );
  }

  if (!activeClinics.length) {
    return (
      <section className="card-3d mx-auto max-w-lg rounded-[28px] p-8 text-center">
        <h1 className="text-xl font-bold text-[#0b334f] dark:text-[#e6f3f6]">
          {t('noClinicsYet')}
        </h1>
        <p className="mt-2 text-sm text-[#496d84] dark:text-[#8eb1c0]">
          Your Firestore database is live and connected. Sign in as the App Admin to add your first clinic or load the starter City Care Clinic.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {isAdmin ? (
            <button
              type="button"
              onClick={onGoToAdmin}
              className="btn-3d-teal rounded-full px-6 py-2.5 text-sm font-semibold"
            >
              {t('openAppAdmin')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSignIn()}
              className="btn-3d-teal rounded-full px-6 py-2.5 text-sm font-semibold"
            >
              {t('signIn')}
            </button>
          )}
        </div>
      </section>
    );
  }

  const clinicDoctors = getClinicDoctors(clinic);
  const hasNoDoctors = Boolean(clinic && clinicDoctors.length === 0);
  const hasMultipleDoctors = clinicDoctors.length > 1;
  const selectedDoctor =
    clinicDoctors.find((d) => d.id === selectedDoctorId) || clinicDoctors[0] || null;
  const activeDoctorKey =
    selectedDoctor && selectedDoctor.id !== 'primary' ? selectedDoctor.id : '';

  const selectedDoctorTimings = getDoctorTimings(clinic, selectedDoctor);
  const hasMorningSession = Boolean(selectedDoctorTimings.morning.trim());
  const hasAfternoonSession = Boolean(selectedDoctorTimings.afternoon.trim());
  const hasEveningSession = Boolean(selectedDoctorTimings.evening.trim());

  const morningBooked = clinic
    ? slotCounts[slotDocId(date, 'morning', activeDoctorKey)]?.bookedCount || 0
    : 0;
  const afternoonBooked = clinic
    ? slotCounts[slotDocId(date, 'afternoon', activeDoctorKey)]?.bookedCount || 0
    : 0;
  const eveningBooked = clinic
    ? slotCounts[slotDocId(date, 'evening', activeDoctorKey)]?.bookedCount || 0
    : 0;
  const morningLeft = clinic ? Math.max(0, clinic.max - morningBooked) : 0;
  const afternoonLeft = clinic ? Math.max(0, clinic.max - afternoonBooked) : 0;
  const eveningLeft = clinic ? Math.max(0, clinic.max - eveningBooked) : 0;

  const availableSessions: Array<[SessionKey, number]> = !clinic
    ? [
        ['morning', 0],
        ['evening', 0],
      ]
    : (() => {
        const list: Array<[SessionKey, number]> = [];
        if (hasMorningSession) list.push(['morning', morningLeft]);
        if (hasAfternoonSession) list.push(['afternoon', afternoonLeft]);
        if (hasEveningSession) list.push(['evening', eveningLeft]);
        if (list.length === 0) {
          return [
            ['morning', morningLeft],
            ['evening', eveningLeft],
          ];
        }
        return list;
      })();

  const selectedSession: SessionKey = availableSessions.some(([k]) => k === session)
    ? session
    : availableSessions[0][0];
  const selectedLeft =
    selectedSession === 'morning'
      ? morningLeft
      : selectedSession === 'afternoon'
        ? afternoonLeft
        : eveningLeft;
  const upcomingHolidays = clinic ? getUpcomingHolidays(clinic) : [];
  const selectedDateHoliday = clinic ? getHolidayForDate(clinic, date) : null;
  const selectedDateWorkingDay = clinic ? isClinicWorkingDay(clinic, date) : true;
  const selectedDateClosed = Boolean(selectedDateHoliday) || !selectedDateWorkingDay;
  const selectedWeekdayLabel = new Date(date + 'T00:00').toLocaleDateString('en-IN', {
    weekday: 'long',
  });

  const effectiveVisitType: 'new' | 'repeat' =
    clinic && repeatDays > 0 && Boolean(eligibleRepeat) ? 'repeat' : 'new';
  const effectiveFee = clinic ? (effectiveVisitType === 'repeat' ? repeatFee : clinic.fee) : 0;

  const hasDoctorUpi = Boolean(clinic && isValidUpiId(clinic.upiId || ''));
  const needsPayChoice = Boolean(clinic && effectiveFee > 0 && hasDoctorUpi);

  const isOption2 = Boolean(clinic && getClinicBookingOption(clinic) === 'option2');
  const isAgeValid = age.trim() !== '' && Number(age) >= 0 && Number(age) <= 120;
  const activeGuideStep:
    | 'clinic'
    | 'doctor'
    | 'name'
    | 'phone'
    | 'age'
    | 'gender'
    | 'date'
    | 'session'
    | 'pay'
    | 'submit' = !clinic
    ? 'clinic'
    : hasMultipleDoctors && !doctorTouched
      ? 'doctor'
      : !name.trim()
        ? 'name'
        : isOption2
          ? !/^\d{10}$/.test(phone.trim())
            ? 'phone'
            : !dateTouched || selectedDateClosed
              ? 'date'
              : !sessionTouched || selectedLeft <= 0
                ? 'session'
                : 'submit'
          : !/^\d{10}$/.test(phone.trim())
            ? 'phone'
            : !isAgeValid
              ? 'age'
              : !genderTouched
                ? 'gender'
                : !dateTouched || selectedDateClosed
                  ? 'date'
                  : !sessionTouched || selectedLeft <= 0
                    ? 'session'
                    : needsPayChoice && !payTouched
                      ? 'pay'
                      : 'submit';

  const bookToken = async (
    signedInUser: User,
    verifiedRepeat: EligibleRepeatVisit | null,
    paymentOpts?: {
      method: 'upi' | 'cash';
      pay: 'paid' | 'pending';
      txn: string;
      refundUpiId?: string;
    }
  ) => {
    if (!clinic) return;
    setBookingBusy(true);
    const chosenType: 'new' | 'repeat' =
      !isOption2 && repeatDays > 0 && Boolean(verifiedRepeat) ? 'repeat' : 'new';
    const chosenFee = chosenType === 'repeat' ? repeatFee : clinic.fee;
    const isFree = chosenFee === 0;
    const isOnlineUpiPaid =
      !isOption2 && !isFree && paymentOpts?.method === 'upi' && paymentOpts.pay === 'paid';
    const resolvedPhone = phone.trim();
    try {
      const createdToken = await bookTokenTransaction({
        clinicId: clinic.id,
        ownerUid: signedInUser.uid,
        doctorId: activeDoctorKey,
        doctorName: selectedDoctor?.name || clinic.doctor,
        name: name.trim(),
        phone: resolvedPhone,
        age: isOption2 ? 0 : Number(age),
        gender: isOption2 ? 'Other' : gender,
        reason: isOption2 ? '' : reason.trim(),
        date,
        session: selectedSession,
        fee: chosenFee,
        method: isOnlineUpiPaid ? 'upi' : 'cash',
        pay: isFree ? 'paid' : isOnlineUpiPaid ? 'paid' : 'pending',
        txn: isFree
          ? chosenType === 'repeat'
            ? 'REPEAT'
            : 'FREE'
          : isOnlineUpiPaid
            ? paymentOpts.txn
            : '',
        refundUpiId: isOnlineUpiPaid ? paymentOpts.refundUpiId : '',
        walkin: false,
        visitType: chosenType,
        prevVisitDate: chosenType === 'repeat' && verifiedRepeat ? verifiedRepeat.visitDate : '',
        repeatRefId: chosenType === 'repeat' && verifiedRepeat ? verifiedRepeat.refId : undefined,
        repeatRefType: chosenType === 'repeat' && verifiedRepeat ? verifiedRepeat.refType : undefined,
      });
      setUpiPayOpen(false);
      setPendingBookingAuth(null);
      setBookedTicket(createdToken);
      setName('');
      setPhone(isMobileAuthEmail(signedInUser.email) ? authEmailToDisplay(signedInUser.email) : '');
      setAge('');
      setReason('');
      setDoctorTouched(false);
      setGenderTouched(false);
      setDateTouched(false);
      setSessionTouched(false);
      setPayTouched(false);
      const shownNo = createdToken.displayNo ?? createdToken.no;
      onToast(
        isFree
          ? chosenType === 'repeat' && verifiedRepeat
            ? `Repeat token #${shownNo} booked (verified visit ${fmtDate(verifiedRepeat.visitDate)})`
            : `Token #${shownNo} booked (Free)`
          : isOnlineUpiPaid
            ? `${chosenType === 'repeat' ? 'Repeat token' : 'Token'} #${shownNo} booked & paid via UPI (UTR ${paymentOpts.txn})`
            : chosenType === 'repeat'
              ? `Repeat token #${shownNo} booked — please pay ${inr(chosenFee)} at the clinic counter`
              : `Token #${shownNo} booked — please pay ${inr(chosenFee)} at the clinic counter`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to book token');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clinic) {
      clinicInputRef.current?.focus();
      return onToast('Type the starting letters of a clinic name to select a clinic');
    }
    if (hasNoDoctors) {
      return onToast('No doctors have been added to this clinic yet. Please check back soon.');
    }
    if (hasMultipleDoctors && !doctorTouched) {
      return onToast('Please select a doctor to continue');
    }
    if (selectedDateHoliday) {
      return onToast(
        `Clinic closed on ${formatHolidayRange(selectedDateHoliday)}. Please choose another date.`
      );
    }
    if (!selectedDateWorkingDay) {
      return onToast(
        `Clinic is closed on ${selectedWeekdayLabel}s. Please pick a working day.`
      );
    }
    if (!name.trim()) return onToast('Please enter patient name');
    if (!/^\d{10}$/.test(phone.trim())) return onToast('Enter a valid 10-digit mobile number');
    if (!isOption2) {
      if (!age || Number(age) < 0 || Number(age) > 120) return onToast('Please enter a valid age');
    }
    if (selectedLeft <= 0) return onToast('That session is full. Please pick another.');

    let signedInUser = user;
    let verifiedRepeat = isOption2 ? null : eligibleRepeat;
    if (!signedInUser) {
      if (isOption2) {
        setOption2Pwd('');
        setOption2PwdError('');
        setOption2ShowPwd(false);
        setOption2PwdOpen(true);
        return;
      }
      signedInUser = await onSignIn();
      if (!signedInUser) return;
      if (isMobileAuthEmail(signedInUser.email)) {
        try {
          const fresh = await fetchPatientPastVisits(signedInUser.uid, signedInUser.email);
          setPastRecords(fresh.records);
          setPastTokens(fresh.tokens);
          verifiedRepeat = findEligibleRepeatVisit({
            clinicId: clinic.id,
            repeatDays,
            bookingDate: date,
            holidays: clinic.holidays,
            formPhone: phone.trim(),
            userUid: signedInUser.uid,
            authEmail: signedInUser.email,
            requireRegisteredMobile: true,
            records: fresh.records,
            tokens: fresh.tokens,
          });
        } catch {
          verifiedRepeat = null;
        }
      } else {
        verifiedRepeat = null;
      }
    }

    if (isOption2) {
      await bookToken(signedInUser, null);
      return;
    }

    const chosenType: 'new' | 'repeat' =
      repeatDays > 0 && Boolean(verifiedRepeat) ? 'repeat' : 'new';
    const chosenFee = chosenType === 'repeat' ? repeatFee : clinic.fee;

    if (chosenFee > 0 && hasDoctorUpi && payChoice === 'upi') {
      setPendingBookingAuth({ user: signedInUser, repeat: verifiedRepeat });
      setUpiPayOpen(true);
      return;
    }

    await bookToken(signedInUser, verifiedRepeat);
  };

  return (
    <div className="mx-auto w-full max-w-[860px] space-y-5">
      <section className="card-3d min-w-0 rounded-[28px] p-4 sm:p-6">
          {/* Reference Aqua Hero Banner inside Card */}
          <div className="banner-aqua-3d relative mb-5 overflow-hidden rounded-[22px] px-4 py-4 text-white sm:px-6 sm:py-5">
            <svg
              aria-hidden="true"
              viewBox="0 0 600 140"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
            >
              <path
                d="M280,140 C390,40 490,120 600,20 L600,140 Z"
                fill="#ffffff"
              />
            </svg>
            <div className="relative flex items-center gap-4">
              <CalendarClockBadge />
              <div className="min-w-0">
                <h1 className="font-display text-xl font-extrabold tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)] sm:text-2xl">
                  {t('bookTitle')}
                </h1>
                <p className="mt-0.5 text-xs leading-snug text-white/95 sm:text-sm">
                  {t('bookSubtitle')}
                </p>
              </div>
            </div>
          </div>

          {upcomingHolidays.length > 0 && (
            <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#e6b355]/60 bg-[#fef3e0] px-4 py-3 text-xs text-[#7c4d0f] dark:border-[#e6b355]/40 dark:bg-[#2c2414] dark:text-[#f2d089]">
              <CalendarOff className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-bold">Clinic holiday notice</div>
                {upcomingHolidays.slice(0, 3).map((h) => (
                  <div key={h.id} className="tabular-nums">
                    Closed: <strong>{formatHolidayRange(h)}</strong>
                    {h.note ? ` — ${h.note}` : ''}
                  </div>
                ))}
                {upcomingHolidays.length > 3 && (
                  <div className="opacity-80">
                    +{upcomingHolidays.length - 3} more closed date(s)
                  </div>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleContinue} className="space-y-4">
            {/* Attractive Searchable Clinic Selector (stationary search bar with peeking 3D doctor) */}
            <div ref={clinicPickerRef} className="relative">
              <div
                className={`mb-1.5 flex items-center justify-end gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm ${
                  !clinic && !clinicDropdownOpen && clinicSearch.trim().length === 0
                    ? 'mt-14 sm:mt-16'
                    : ''
                }`}
              >
                <span className="text-[11px] font-semibold text-[#0a8d96] dark:text-[#5ccbc6]">
                  {activeClinics.length} clinic{activeClinics.length === 1 ? '' : 's'} available
                </span>
              </div>

              <div className="relative">
                {/* Small peeking 3D doctor mascot: body slides behind bar, hands grip/point over top rim */}
                {!clinic && !clinicDropdownOpen && clinicSearch.trim().length === 0 && (
                  <>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[calc(100%-1px)] left-4 z-0 aspect-[160/161] w-[88px] overflow-hidden select-none sm:left-6 sm:w-[100px]"
                    >
                      <div className="peeking-mascot-body-sprite h-full w-full" />
                    </div>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-[1px] left-4 z-20 aspect-[160/22] w-[88px] select-none sm:left-6 sm:w-[100px]"
                    >
                      <div className="peeking-mascot-hands-sprite h-full w-full" />
                    </div>
                  </>
                )}

                <div className="input-3d relative z-10 flex items-center overflow-hidden rounded-full">
                  <span className="input-icon-well flex h-11 w-11 shrink-0 items-center justify-center text-[#0b5678] dark:text-[#5ccbc6]">
                    <Search className="h-4.5 w-4.5" />
                  </span>
                  <input
                    ref={clinicInputRef}
                    id="book-clinic-search"
                    aria-label={t('selectClinic')}
                    type="text"
                    autoComplete="off"
                    value={clinicDropdownOpen ? clinicSearch : clinic ? clinic.name : clinicSearch}
                    onFocus={() => {
                      if (clinicSearch.trim().length > 0) setClinicDropdownOpen(true);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setClinicSearch(val);
                      setClinicDropdownOpen(val.trim().length > 0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setClinicDropdownOpen(false);
                    }}
                    placeholder="Type starting letters of clinic name…"
                    className="w-full bg-transparent py-2.5 pr-12 pl-3.5 text-sm font-semibold text-[#0b334f] placeholder:font-normal placeholder:text-[#7a9ab0] focus:outline-none dark:text-[#e6f3f6] dark:placeholder:text-[#688796]"
                  />
                {(clinic || clinicSearch) && (
                  <div className="absolute right-2 flex items-center">
                    <button
                      type="button"
                      aria-label="Clear clinic search"
                      onClick={() => {
                        onSelectClinic('');
                        setClinicSearch('');
                        setClinicDropdownOpen(false);
                        clinicInputRef.current?.focus();
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[#5b7f95] transition-colors hover:bg-[#e1f1f7] hover:text-[#0b334f] dark:text-[#8eb1c0] dark:hover:bg-[#1b3640] dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                </div>
              </div>

              {/* Selected clinic highlight pill when chosen and dropdown closed */}
              {clinic && !clinicDropdownOpen && (
                <div className="tile-3d-active mt-2.5 flex items-center justify-between gap-3 rounded-2xl border-2 border-[#0b8a91] bg-gradient-to-r from-[#dff8f6] via-[#e8fbfb] to-[#eaf6fd] px-3.5 py-2.5 shadow-[0_8px_20px_-8px_rgba(8,128,136,0.45)] dark:border-[#35c8c0] dark:from-[#123338] dark:via-[#112c32] dark:to-[#132934]">
                  <div className="flex min-w-0 items-center gap-3">
                    <DoctorAvatar
                      name={selectedDoctor?.name || clinic.doctor}
                      image={
                        selectedDoctor?.doctorImage ||
                        (selectedDoctor?.id === 'primary' ? clinic.doctorImage : '')
                      }
                      sizeClass="h-10 w-10"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-extrabold text-[#0b334f] dark:text-[#e6f3f6]">
                          {clinic.name}
                        </span>
                        {clinic.city && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#0ea1a1]/15 px-2 py-0.5 text-[10px] font-bold text-[#086d75] dark:bg-[#35c8c0]/20 dark:text-[#66e0da]">
                            <MapPin className="h-2.5 w-2.5" />
                            {clinic.city}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs font-medium text-[#2b546c] dark:text-[#9ec0cf]">
                        {selectedDoctor?.name || clinic.doctor}
                        {selectedDoctor?.spec ? ` · ${selectedDoctor.spec}` : clinic.spec ? ` · ${clinic.spec}` : ''}
                        {hasMultipleDoctors ? ` · ${clinicDoctors.length} doctors` : ''}
                      </div>
                      {ratingsByClinic[clinic.id] && ratingsByClinic[clinic.id].count > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setRatingsDoctorId('all');
                            setRatingsModalOpen(true);
                          }}
                          className="mt-1 inline-flex items-center gap-1 rounded-md border border-[#cde3e2] bg-white/80 px-2 py-0.5 text-[11px] font-bold text-[#0a5c5c] tabular-nums hover:bg-[#e6f4f3] dark:border-[#24474a] dark:bg-[#142d31] dark:text-[#5ccbc6]"
                        >
                          <Star className="h-3 w-3 fill-current" />
                          {ratingsByClinic[clinic.id].overallAvg.toFixed(1)} ({ratingsByClinic[clinic.id].count})
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#087a82] dark:text-[#5ccbc6]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Selected
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setClinicSearch('');
                        setClinicDropdownOpen(false);
                        clinicInputRef.current?.focus();
                      }}
                      className="text-[11px] font-bold text-[#0a6d85] hover:underline dark:text-[#86e4de]"
                    >
                      Change
                    </button>
                  </div>
                </div>
              )}

              {/* Attractive 3D Clinic Search Results Dropdown */}
              {clinicDropdownOpen && clinicSearch.trim().length > 0 && (
                <div className="card-3d absolute right-0 left-0 z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-[#b8dce9] p-2.5 shadow-[0_20px_44px_-12px_rgba(7,52,72,0.38)] backdrop-blur-md dark:border-[#2a4f5c] dark:shadow-[0_20px_44px_-12px_rgba(0,0,0,0.7)]">
                  {filteredClinics.length === 0 ? (
                    <div className="px-3 py-6 text-center text-xs font-medium text-[#5c7d91] dark:text-[#8eb1c0]">
                      {t('noMatchingClinics')}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredClinics.map((c) => {
                        const isSelected = c.id === effectiveClinicId;
                        const cHoliday = getHolidayForDate(c, date);
                        const cWorking = isClinicWorkingDay(c, date);
                        const cClosed = Boolean(cHoliday) || !cWorking;
                        const cRepeatDays = typeof c.repeatDays === 'number' ? c.repeatDays : 7;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              onSelectClinic(c.id);
                              setClinicSearch('');
                              setClinicDropdownOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-all ${
                              isSelected
                                ? 'tile-3d-active border-2 border-[#0b8a91] bg-gradient-to-r from-[#d8f7f3] via-[#e4faf9] to-[#e6f4fd] ring-2 ring-[#0b8a91]/30 shadow-[0_8px_20px_-8px_rgba(8,128,136,0.45)] dark:border-[#35c8c0] dark:from-[#143a3f] dark:via-[#123238] dark:to-[#132c36] dark:ring-[#35c8c0]/30'
                                : 'tile-3d hover:-translate-y-0.5 hover:border-[#12b5af] hover:bg-[#edf9fa] dark:hover:border-[#35c8c0]/70 dark:hover:bg-[#173038]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <DoctorAvatar
                                name={c.doctor || c.doctors?.[0]?.name || c.name}
                                image={c.doctorImage || c.doctors?.[0]?.doctorImage}
                                sizeClass="h-11 w-11"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-sm font-extrabold text-[#0b334f] dark:text-[#e6f3f6]">
                                    {c.name}
                                  </span>
                                  {c.city && (
                                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#e3f5f8] px-2 py-0.5 text-[10px] font-bold text-[#086d75] dark:bg-[#193840] dark:text-[#66e0da]">
                                      <MapPin className="h-2.5 w-2.5" />
                                      {c.city}
                                    </span>
                                  )}
                                  {cClosed && (
                                    <span className="rounded bg-[#fdecea] px-1.5 py-0.5 text-[10px] font-bold text-[#b02a1d] dark:bg-[#3a1f1d] dark:text-[#f59a91]">
                                      Closed
                                    </span>
                                  )}
                                  {(c.doctor || (c.doctors && c.doctors.length > 0)) && (
                                    <DoctorDutyBadge onDuty={isAnyDoctorOnDuty(c)} />
                                  )}
                                </div>
                                <div className="mt-0.5 truncate text-xs font-semibold text-[#29516b] dark:text-[#b6d7e2]">
                                  {c.doctor ? (
                                    <>
                                      {c.doctor}
                                      {c.spec ? ` · ${c.spec}` : ''}
                                    </>
                                  ) : c.doctors && c.doctors.length > 0 ? (
                                    <>
                                      {c.doctors[0].name}
                                      {c.doctors[0].spec ? ` · ${c.doctors[0].spec}` : ''}
                                    </>
                                  ) : (
                                    'Doctors coming soon'
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#55778c] tabular-nums dark:text-[#8eb1c0]">
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3 text-[#0a8d96] dark:text-[#5ccbc6]" />
                                    {formatTime12Hour(c.morning)}
                                    {c.afternoon ? ` · ${formatTime12Hour(c.afternoon)}` : ''}
                                  </span>
                                  {cRepeatDays > 0 && (
                                    <span className="text-[#087a83] dark:text-[#5ccbc6]">
                                      · {cRepeatDays}d repeat
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {isSelected ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#0b8a91] px-2.5 py-1 text-[11px] font-bold text-white shadow-xs dark:bg-[#35c8c0] dark:text-[#08191b]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Selected
                              </span>
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-[#7ea1b6] dark:text-[#62899a]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {clinic && hasNoDoctors && (
              <div className="rounded-2xl border border-[#e8cfa0] bg-[#fff8ea] px-4 py-3 text-xs font-medium text-[#7b5314] dark:border-[#634b20] dark:bg-[#2a2112] dark:text-[#f0cb86]">
                No doctors have been added to this clinic yet. Please check back soon.
              </div>
            )}

            {clinic && hasMultipleDoctors && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm">
                    <Stethoscope className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                    <span>Select doctor</span>
                  </span>
                  <span className="text-[11px] font-semibold text-[#0a8d96] dark:text-[#5ccbc6]">
                    {clinicDoctors.length} doctors in this clinic
                  </span>
                </div>
                <div
                  className={`grid gap-2.5 rounded-2xl transition-all sm:grid-cols-2 ${
                    activeGuideStep === 'doctor' ? 'guide-glow-theme p-1.5' : ''
                  }`}
                >
                  {clinicDoctors.map((docItem) => {
                    const active = selectedDoctor?.id === docItem.id && doctorTouched;
                    return (
                      <button
                        key={docItem.id}
                        type="button"
                        onClick={() => {
                          setSelectedDoctorId(docItem.id);
                          setDoctorTouched(true);
                          setSessionTouched(false);
                        }}
                        aria-pressed={active}
                        className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition-all ${
                          active
                            ? 'tile-3d-active border-2 border-[#0b8a91] ring-2 ring-[#0b8a91]/25 dark:border-[#35c8c0] dark:ring-[#35c8c0]/25'
                            : 'tile-3d hover:-translate-y-0.5 hover:border-[#12b5af] dark:hover:border-[#35c8c0]/70'
                        }`}
                      >
                        <DoctorAvatar
                          name={docItem.name}
                          image={docItem.doctorImage || (docItem.id === 'primary' ? clinic.doctorImage : '')}
                          sizeClass="h-11 w-11 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-extrabold text-[#0b334f] dark:text-[#e6f3f6]">
                              {docItem.name}
                            </span>
                            <DoctorDutyBadge onDuty={isDoctorOnDuty(clinic, docItem.id)} />
                            {doctorRatingsForClinic[docItem.id] &&
                              doctorRatingsForClinic[docItem.id].count > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-[#e7f7f6] px-1.5 py-0.5 text-[10px] font-bold text-[#0a5c5c] tabular-nums dark:bg-[#173a3c] dark:text-[#5ccbc6]">
                                  <Star className="h-2.5 w-2.5 fill-current" />
                                  {doctorRatingsForClinic[docItem.id].doctorAvg.toFixed(1)} (
                                  {doctorRatingsForClinic[docItem.id].count})
                                </span>
                              )}
                          </div>
                          <div className="truncate text-xs text-[#456a80] dark:text-[#8eb1c0]">
                            {docItem.spec || 'Consulting doctor'}
                          </div>
                          {(() => {
                            const dt = getDoctorTimings(clinic, docItem);
                            const parts = [dt.morning, dt.afternoon, dt.evening].filter(Boolean);
                            if (parts.length === 0) return null;
                            const isCustom = hasCustomDoctorTimings(docItem);
                            return (
                              <div
                                className="mt-0.5 truncate text-[10px] font-medium text-[#087a83] tabular-nums dark:text-[#5ccbc6]"
                                title={isCustom ? 'Separate doctor timings' : 'Clinic timings'}
                              >
                                <Clock className="mr-1 inline h-2.5 w-2.5 align-[-1px]" />
                                {parts.join(' · ')}
                              </div>
                            );
                          })()}
                        </div>
                        {active ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0b8a91] dark:text-[#4dd8cf]" />
                        ) : (
                          <span className="h-4 w-4 shrink-0 rounded-full border-2 border-[#a9cbd9] dark:border-[#3e6472]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Only show booking fields once a clinic is selected */}
            {clinic && (
              <>
            {/* Automatic Repeat Token Verification via Registered Mobile Number (Option 1 only) */}
            {!isOption2 && (
            <div>
              <span className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm">
                <Stethoscope className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                <span>{t('visitType')}</span>
              </span>

              {!clinic ? (
                <div className="rounded-2xl border border-[#cfe3ee] bg-[#f4fafe] px-4 py-3 text-xs text-[#456a80] dark:border-[#24404a] dark:bg-[#11252c] dark:text-[#8eb1c0]">
                  Search and select a clinic above to see the consultation fee and verify repeat token eligibility.
                </div>
              ) : effectiveVisitType === 'repeat' && eligibleRepeat ? (
                <div className="tile-3d-active rounded-2xl px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0ea1a1]/15 text-[#088088] dark:text-[#4dd8cf]">
                      <RefreshCw className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#0b334f] dark:text-[#e6f3f6]">
                            {t('repeatToken')}
                          </span>
                          <span className="rounded-md bg-[#0ea1a1]/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#066f76] dark:bg-[#35c8c0]/20 dark:text-[#63e2da]">
                            Verified Mobile
                          </span>
                        </div>
                        <span className="font-mono text-sm font-extrabold text-[#067a64] tabular-nums dark:text-[#52e0c8]">
                          {repeatFee === 0 ? t('freeLabel') : inr(repeatFee)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#0b4b54] tabular-nums dark:text-[#b6e4e8]">
                        Registered mobile <strong>{registeredMobile}</strong> verified · Last visit on{' '}
                        <strong>{fmtDate(eligibleRepeat.visitDate)}</strong> (valid till{' '}
                        <strong>{fmtDate(eligibleRepeat.validTill)}</strong>
                        {eligibleRepeat.skippedClosedDays > 0
                          ? ` · ${eligibleRepeat.skippedClosedDays} closed day${eligibleRepeat.skippedClosedDays === 1 ? '' : 's'} excluded`
                          : ''}
                        ). Your token will be marked as a{' '}
                        <strong>Repeat Token</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="tile-3d rounded-2xl px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0ea1a1]/15 text-[#088088] dark:text-[#4dd8cf]">
                          <Ticket className="h-4.5 w-4.5" />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-[#0b334f] dark:text-[#e6f3f6]">
                            {t('newToken')}
                          </div>
                          <div className="text-xs text-[#456a80] dark:text-[#8eb1c0]">
                            Standard consultation
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-extrabold text-[#067a64] tabular-nums dark:text-[#52e0c8]">
                        {clinic.fee === 0 ? t('freeLabel') : inr(clinic.fee)}
                      </span>
                    </div>
                  </div>

                  {repeatDays > 0 && (
                    !registeredMobile ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#12b5af]/35 bg-[#ecf8fb]/90 px-4 py-3 text-xs text-[#0b4b54] dark:border-[#35c8c0]/30 dark:bg-[#132b32] dark:text-[#b6e4e8]">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[#0b8a91] dark:text-[#52e0c8]" />
                          <span>
                            <strong>Repeat Token ({repeatDays} working day{repeatDays === 1 ? '' : 's'}):</strong> Verify with your registered mobile number to unlock Repeat Token automatically if you visited recently (closed days excluded).
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSignIn()}
                          className="btn-3d-teal shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold"
                        >
                          Verify Mobile
                        </button>
                      </div>
                    ) : checkingPastVisits ? (
                      <div className="rounded-2xl border border-[#cfe3ee] bg-[#f4fafe] px-4 py-2.5 text-xs text-[#456a80] dark:border-[#24404a] dark:bg-[#11252c] dark:text-[#8eb1c0]">
                        Verifying registered mobile <strong className="font-mono">{registeredMobile}</strong> against previous consultation records…
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-[#cfe3ee] bg-[#f4fafe] px-4 py-2.5 text-xs text-[#456a80] dark:border-[#24404a] dark:bg-[#11252c] dark:text-[#8eb1c0]">
                        {phone.trim().length === 10 && phone.trim() !== registeredMobile ? (
                          <span>
                            Repeat token is verified only for your registered mobile{' '}
                            <strong className="font-mono">{registeredMobile}</strong>. Booking for{' '}
                            <strong className="font-mono">{phone.trim()}</strong> will be a New Token.
                          </span>
                        ) : (
                          <span>
                            Checked registered mobile <strong className="font-mono">{registeredMobile}</strong>: no consultation record found within the last {repeatDays} working day{repeatDays === 1 ? '' : 's'}.
                          </span>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
            )}

            {/* Patient Name & Mobile Number (shown for both Option 1 & Option 2) */}
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="book-name"
                  className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm"
                >
                  <UserIcon className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                  <span>{t('patientName')}</span>
                </label>
                <div
                  className={`input-3d flex items-center overflow-hidden rounded-full ${
                    activeGuideStep === 'name' ? 'guide-glow-theme' : ''
                  }`}
                >
                  <span className="input-icon-well flex h-11 w-11 shrink-0 items-center justify-center text-[#0b5678] dark:text-[#5ccbc6]">
                    <UserIcon className="h-4.5 w-4.5" />
                  </span>
                  <input
                    id="book-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter patient full name"
                    className="w-full bg-transparent px-3.5 py-2.5 text-sm text-[#0b334f] placeholder:text-[#7a9ab0] focus:outline-none dark:text-[#e6f3f6] dark:placeholder:text-[#688796]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="book-phone"
                  className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm"
                >
                  <Phone className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                  <span>{t('mobileNumber')}</span>
                  {registeredMobile && phone === registeredMobile && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#e3f6eb] px-1.5 py-0.5 text-[10px] font-bold text-[#156b3a] dark:bg-[#163526] dark:text-[#5cd690]">
                      <CheckCircle2 className="h-3 w-3" />
                      Registered
                    </span>
                  )}
                </label>
                <div
                  className={`input-3d flex items-center overflow-hidden rounded-full ${
                    activeGuideStep === 'phone' ? 'guide-glow-theme' : ''
                  }`}
                >
                  <span className="input-icon-well flex h-11 w-11 shrink-0 items-center justify-center text-[#0b5678] dark:text-[#5ccbc6]">
                    <Phone className="h-4.5 w-4.5" />
                  </span>
                  <input
                    id="book-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit mobile number"
                    className="w-full bg-transparent px-3.5 py-2.5 font-mono text-sm tabular-nums text-[#0b334f] placeholder:font-sans placeholder:text-[#7a9ab0] focus:outline-none dark:text-[#e6f3f6] dark:placeholder:text-[#688796]"
                  />
                </div>
              </div>
            </div>

            {/* Age, Gender, Date (Option 2 shows Date only) */}
            <div className={`grid gap-3.5 ${isOption2 ? '' : 'sm:grid-cols-[0.9fr_0.95fr_1.15fr]'}`}>
              {!isOption2 && (
              <>
              <div>
                <label
                  htmlFor="book-age"
                  className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm"
                >
                  <CalendarDays className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                  <span>{t('ageLabel')}</span>
                </label>
                <div
                  className={`input-3d flex items-center overflow-hidden rounded-full ${
                    activeGuideStep === 'age' ? 'guide-glow-theme' : ''
                  }`}
                >
                  <span className="input-icon-well flex h-11 w-11 shrink-0 items-center justify-center text-[#0b5678] dark:text-[#5ccbc6]">
                    <CalendarDays className="h-4 w-4" />
                  </span>
                  <input
                    id="book-age"
                    type="number"
                    min={0}
                    max={120}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="Age in years"
                    className="w-full bg-transparent px-3 py-2.5 text-sm tabular-nums text-[#0b334f] placeholder:text-[#7a9ab0] focus:outline-none dark:text-[#e6f3f6] dark:placeholder:text-[#688796]"
                  />
                </div>
              </div>

              {/* 3D Gender Selector & Dropdown Lines */}
              <div ref={genderPickerRef} className="relative">
                <label
                  htmlFor="book-gender-btn"
                  className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm"
                >
                  <Users className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                  <span>{t('genderLabel')}</span>
                </label>
                <button
                  id="book-gender-btn"
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={genderDropdownOpen}
                  onClick={() => {
                    setGenderDropdownOpen((open) => !open);
                    setDateDropdownOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setGenderDropdownOpen(false);
                  }}
                  className={`flex w-full items-center overflow-hidden rounded-full pr-3 text-left ${
                    activeGuideStep === 'gender'
                      ? 'tile-3d guide-glow-theme'
                      : genderDropdownOpen
                        ? 'tile-3d-active'
                        : 'tile-3d'
                  }`}
                >
                  <span className="input-icon-well flex h-11 w-11 shrink-0 items-center justify-center text-[#0b5678] dark:text-[#5ccbc6]">
                    <Users className="h-4 w-4" />
                  </span>
                  <span className="flex-1 truncate px-3 text-sm font-bold text-[#0b334f] dark:text-[#e6f3f6]">
                    {gender}
                  </span>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e4f3f9] text-[#087886] shadow-xs dark:bg-[#193842] dark:text-[#5ccbc6]">
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        genderDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {genderDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label={t('genderLabel')}
                    className="card-3d absolute right-0 left-0 z-30 mt-2 space-y-2 rounded-2xl border border-[#b8dce9] p-2.5 shadow-[0_18px_40px_-10px_rgba(7,52,72,0.36)] backdrop-blur-md dark:border-[#2a4f5c] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.72)]"
                  >
                    {(['Female', 'Male', 'Other'] as const).map((opt) => {
                      const isSelected = gender === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setGender(opt);
                            setGenderTouched(true);
                            setGenderDropdownOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-bold transition-all ${
                            isSelected
                              ? 'tile-3d-active text-[#065e68] dark:text-[#e6f3f6]'
                              : 'tile-3d text-[#0b334f] hover:-translate-y-0.5 dark:text-[#d6ebf3]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span
                              aria-hidden="true"
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                                isSelected
                                  ? 'border-[#0b8a91] bg-white'
                                  : 'border-[#9ab7c9] bg-white/80 dark:border-[#3c6270] dark:bg-transparent'
                              }`}
                            >
                              {isSelected && <span className="h-2 w-2 rounded-full bg-[#0b8a91]" />}
                            </span>
                            <span>{opt}</span>
                          </span>
                          {isSelected && (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#088088] dark:text-[#5ccbc6]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              </>
              )}

              {/* 3D Date Selector & Dropdown Lines */}
              <div ref={datePickerRef} className="relative">
                <label
                  htmlFor="book-date-btn"
                  className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm"
                >
                  <CalendarDays className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                  <span>{t('dateLabel')}</span>
                </label>
                <button
                  id="book-date-btn"
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={dateDropdownOpen}
                  onClick={() => {
                    setDateDropdownOpen((open) => !open);
                    setGenderDropdownOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setDateDropdownOpen(false);
                  }}
                  className={`flex w-full items-center overflow-hidden rounded-full pr-3 text-left ${
                    activeGuideStep === 'date'
                      ? 'tile-3d guide-glow-theme'
                      : dateDropdownOpen
                        ? 'tile-3d-active'
                        : 'tile-3d'
                  }`}
                >
                  <span className="input-icon-well flex h-11 w-11 shrink-0 items-center justify-center text-[#0b5678] dark:text-[#5ccbc6]">
                    <Clock className="h-4 w-4" />
                  </span>
                  <span className="flex-1 truncate px-3 text-sm font-bold tabular-nums text-[#0b334f] dark:text-[#e6f3f6]">
                    {date === today() ? 'Today – ' : ''}
                    {fmtDate(date)}
                    {selectedDateClosed ? ' (Closed)' : ''}
                  </span>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e4f3f9] text-[#087886] shadow-xs dark:bg-[#193842] dark:text-[#5ccbc6]">
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        dateDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {dateDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label={t('dateLabel')}
                    className="card-3d absolute right-0 left-0 z-30 mt-2 max-h-72 space-y-2 overflow-y-auto rounded-2xl border border-[#b8dce9] p-2.5 shadow-[0_18px_40px_-10px_rgba(7,52,72,0.36)] backdrop-blur-md dark:border-[#2a4f5c] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.72)] sm:-left-10"
                  >
                    {days.map((d) => {
                      const isSelected = date === d;
                      const hol = clinic ? getHolidayForDate(clinic, d) : null;
                      const isWorking = clinic ? isClinicWorkingDay(clinic, d) : true;
                      const isClosed = Boolean(hol) || !isWorking;
                      const isToday = d === today();
                      const dayLabel = new Date(d + 'T00:00').toLocaleDateString('en-IN', {
                        weekday: 'short',
                      });
                      return (
                        <button
                          key={d}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setDate(d);
                            setDateTouched(true);
                            setDateDropdownOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition-all ${
                            isSelected
                              ? 'tile-3d-active'
                              : 'tile-3d hover:-translate-y-0.5'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              aria-hidden="true"
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                                isSelected
                                  ? 'border-[#0b8a91] bg-white'
                                  : 'border-[#9ab7c9] bg-white/80 dark:border-[#3c6270] dark:bg-transparent'
                              }`}
                            >
                              {isSelected && <span className="h-2 w-2 rounded-full bg-[#0b8a91]" />}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold tabular-nums text-[#0b334f] dark:text-[#e6f3f6]">
                                {isToday ? 'Today – ' : `${dayLabel}, `}
                                {fmtDate(d)}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {isClosed ? (
                              <span className="rounded-md bg-[#fdecea] px-2 py-0.5 text-[10px] font-bold text-[#b02a1d] dark:bg-[#3a1f1d] dark:text-[#f59a91]">
                                {hol ? 'Closed' : 'Off'}
                              </span>
                            ) : isSelected ? (
                              <CheckCircle2 className="h-4 w-4 text-[#088088] dark:text-[#5ccbc6]" />
                            ) : (
                              <span className="rounded-md bg-[#e3f6eb] px-2 py-0.5 text-[10px] font-bold text-[#067a64] dark:bg-[#163526] dark:text-[#52e0c8]">
                                Open
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {selectedDateHoliday ? (
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#c0392b]/40 bg-[#fdecea] px-3.5 py-2.5 text-xs text-[#9b2c20] dark:border-[#ef7a6f]/40 dark:bg-[#2c1918] dark:text-[#f5a9a2]">
                <CalendarOff className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Clinic closed on {formatHolidayRange(selectedDateHoliday)}</strong>
                  {selectedDateHoliday.note ? ` (${selectedDateHoliday.note})` : ''}. Please pick another available date to book.
                </span>
              </div>
            ) : (
              !selectedDateWorkingDay && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#c0392b]/40 bg-[#fdecea] px-3.5 py-2.5 text-xs text-[#9b2c20] dark:border-[#ef7a6f]/40 dark:bg-[#2c1918] dark:text-[#f5a9a2]">
                  <CalendarOff className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>Clinic closed on {selectedWeekdayLabel}s.</strong> Working days:{' '}
                    {formatWorkingDays(clinic?.workingDays)}. Please pick a working day to book.
                  </span>
                </div>
              )
            )}

            {/* Session cards matching Visit Type 3D radio tiles */}
            <div>
              <span className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm">
                <Clock className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                <span>{t('sessionLabel')}</span>
              </span>
              <div
                className={`grid grid-cols-1 gap-3 rounded-2xl transition-all ${
                  availableSessions.length >= 3
                    ? 'sm:grid-cols-3'
                    : availableSessions.length === 2
                      ? 'sm:grid-cols-2'
                      : 'sm:grid-cols-1'
                } ${activeGuideStep === 'session' ? 'guide-glow-theme p-1.5' : ''}`}
              >
                {availableSessions.map(([k, left]) => {
                  const full = !clinic || left <= 0 || selectedDateClosed;
                  const active = Boolean(clinic) && selectedSession === k && !selectedDateClosed;
                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={full}
                      onClick={() => {
                        setSession(k);
                        setSessionTouched(true);
                      }}
                      className={`rounded-2xl px-3.5 py-3 text-left ${
                        active ? 'tile-3d-active' : 'tile-3d'
                      } ${full ? 'cursor-not-allowed opacity-55' : ''}`}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className={`mt-1 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border-2 ${
                            active
                              ? 'border-[#0b8a91] bg-white'
                              : 'border-[#9ab7c9] bg-white/80 dark:border-[#3c6270] dark:bg-transparent'
                          }`}
                        >
                          {active && <span className="h-2.5 w-2.5 rounded-full bg-[#0b8a91]" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-sm font-bold text-[#0b334f] dark:text-[#e6f3f6]">
                              {SESS_NAME[k]}
                            </span>
                            <span
                              className={`text-xs font-bold tabular-nums ${
                                !clinic
                                  ? 'text-[#5b7f95] dark:text-[#8eb1c0]'
                                  : selectedDateClosed || left <= 0
                                    ? 'text-[#c0392b] dark:text-[#ef7a6f]'
                                    : left <= 5
                                      ? 'text-[#b7791f] dark:text-[#e6b355]'
                                      : 'text-[#067a64] dark:text-[#52e0c8]'
                              }`}
                            >
                              {!clinic
                                ? 'Select clinic'
                                : selectedDateClosed
                                  ? 'Closed'
                                  : left <= 0
                                    ? 'Full'
                                    : `${left} left`}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-[#456a80] tabular-nums dark:text-[#8eb1c0]">
                            {clinic ? selectedDoctorTimings[k] || '—' : '—'}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Reason for visit matching 3D surface (Option 1 only) */}
            {!isOption2 && (
            <div>
              <label
                htmlFor="book-reason"
                className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm"
              >
                <FileText className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                <span>{t('reasonLabel')}</span>
              </label>
              <textarea
                id="book-reason"
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. fever for 3 days, follow-up, BP check"
                className="input-3d w-full rounded-2xl px-4 py-2.5 text-sm text-[#0b334f] placeholder:text-[#7a9ab0] dark:text-[#e6f3f6] dark:placeholder:text-[#688796]"
              />
            </div>
            )}

            {/* Payment Method Choice (Option 1 only, when clinic has Doctor UPI ID and fee > 0) */}
            {!isOption2 && clinic && effectiveFee > 0 && hasDoctorUpi && (
              <div>
                <span className="mb-1.5 flex items-center gap-2 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3] sm:text-sm">
                  <QrCode className="h-4 w-4 text-[#0b5678] dark:text-[#5ccbc6]" />
                  <span>Payment Method</span>
                </span>
                <div
                  className={`grid grid-cols-1 gap-2.5 rounded-2xl transition-all sm:grid-cols-2 ${
                    activeGuideStep === 'pay' ? 'guide-glow-theme p-1.5' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setPayChoice('upi');
                      setPayTouched(true);
                    }}
                    className={`rounded-2xl px-3.5 py-3 text-left ${
                      payChoice === 'upi' ? 'tile-3d-active' : 'tile-3d'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border-2 ${
                          payChoice === 'upi'
                            ? 'border-[#0b8a91] bg-white'
                            : 'border-[#9ab7c9] bg-white/80 dark:border-[#3c6270] dark:bg-transparent'
                        }`}
                      >
                        {payChoice === 'upi' && (
                          <span className="h-2.5 w-2.5 rounded-full bg-[#0b8a91]" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-sm font-bold text-[#0b334f] dark:text-[#e6f3f6]">
                          <QrCode className="h-3.5 w-3.5 text-[#088088] dark:text-[#5ccbc6]" />
                          Pay Online via UPI
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[#456a80] dark:text-[#8eb1c0]">
                          Direct to doctor ({clinic.upiId})
                        </div>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPayChoice('counter');
                      setPayTouched(true);
                    }}
                    className={`rounded-2xl px-3.5 py-3 text-left ${
                      payChoice === 'counter' ? 'tile-3d-active' : 'tile-3d'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border-2 ${
                          payChoice === 'counter'
                            ? 'border-[#0b8a91] bg-white'
                            : 'border-[#9ab7c9] bg-white/80 dark:border-[#3c6270] dark:bg-transparent'
                        }`}
                      >
                        {payChoice === 'counter' && (
                          <span className="h-2.5 w-2.5 rounded-full bg-[#0b8a91]" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-sm font-bold text-[#0b334f] dark:text-[#e6f3f6]">
                          <Wallet className="h-3.5 w-3.5 text-[#088088] dark:text-[#5ccbc6]" />
                          Pay at Clinic Counter
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#456a80] dark:text-[#8eb1c0]">
                          Cash or UPI at reception before turn
                        </div>
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* Glossy Pill Primary CTA Button matching reference Book Token Now */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={bookingBusy || selectedDateClosed || hasNoDoctors}
                className={`btn-3d-teal flex w-full items-center justify-between gap-3 rounded-full px-5 py-3 text-base font-bold disabled:cursor-not-allowed disabled:opacity-60 tabular-nums ${
                  activeGuideStep === 'submit' && !bookingBusy && !hasNoDoctors ? 'guide-glow-btn' : ''
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <Ticket className="h-4.5 w-4.5 text-white" />
                </span>
                <span className="flex-1 text-center">
                  {bookingBusy
                    ? 'Booking…'
                    : hasNoDoctors
                      ? 'No doctors added yet'
                      : selectedDateClosed
                        ? 'Clinic closed on selected date'
                        : isOption2
                          ? user
                            ? 'Book Token Now'
                            : 'Continue & Book Token'
                          : effectiveFee === 0
                            ? user
                              ? effectiveVisitType === 'repeat'
                                ? 'Book Free Repeat Token'
                                : 'Book Free Token Now'
                              : effectiveVisitType === 'repeat'
                                ? 'Sign In & Book Free Repeat Token'
                                : 'Sign In & Book Free Token'
                            : hasDoctorUpi && payChoice === 'upi'
                              ? user
                                ? effectiveVisitType === 'repeat'
                                  ? `Pay via UPI & Book Repeat · ${inr(effectiveFee)}`
                                  : `Pay via UPI & Book Token · ${inr(effectiveFee)}`
                                : `Continue to UPI Payment · ${inr(effectiveFee)}`
                              : user
                                ? effectiveVisitType === 'repeat'
                                  ? `Book Repeat Token Now · ${inr(effectiveFee)} at clinic`
                                  : `Book Token Now · ${inr(effectiveFee)} at clinic`
                                : `Book Token Now · ${inr(effectiveFee)}`}
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/40 bg-white/15">
                  <ChevronRight className="h-4.5 w-4.5 text-white" />
                </span>
              </button>
            </div>
              </>
            )}
          </form>
      </section>

      {/* Selected clinic details (only rendered once a clinic is picked, keeping the initial layout clean like the reference) */}
      {clinic && (
        <aside className="card-3d min-w-0 rounded-[28px] p-5 sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold tracking-wide text-[#088088] dark:text-[#5ccbc6]">
                {t('selectedClinic')}
              </div>
              <div className="mt-2.5 flex items-start gap-3.5">
                <DoctorAvatar
                  name={selectedDoctor?.name || clinic.doctor || clinic.name}
                  image={selectedDoctor?.doctorImage || clinic.doctorImage}
                  sizeClass="h-14 w-14"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-[#0b334f] dark:text-[#e6f3f6]">
                      {clinic.name}
                    </h2>
                    {clinicDoctors.length > 0 && (
                      <DoctorDutyBadge
                        size="sm"
                        onDuty={
                          selectedDoctor
                            ? isDoctorOnDuty(clinic, selectedDoctor.id)
                            : isAnyDoctorOnDuty(clinic)
                        }
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-sm font-semibold text-[#29516b] dark:text-[#b6d7e2]">
                    {selectedDoctor?.name || clinic.doctor || 'Doctors coming soon'}
                  </p>
                  {(selectedDoctor?.spec || clinic.spec) && (
                    <p className="text-xs text-[#4b6f84] dark:text-[#8eb1c0]">
                      {selectedDoctor?.spec || clinic.spec}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="shrink-0 sm:text-right">
              <div className="text-xs font-medium text-[#4b6f84] dark:text-[#8eb1c0]">
                {effectiveVisitType === 'repeat' ? 'Repeat token fee' : 'Consultation fee'}
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#067a64] tabular-nums dark:text-[#52e0c8]">
                {effectiveFee === 0 ? t('freeLabel') : inr(effectiveFee)}
              </div>
              {repeatDays > 0 && (
                <p className="mt-1 text-xs font-semibold text-[#088088] tabular-nums dark:text-[#5ccbc6]">
                  Repeat: {repeatFee === 0 ? t('freeLabel') : inr(repeatFee)} within {repeatDays} working day{repeatDays === 1 ? '' : 's'}
                </p>
              )}
            </div>
          </div>

          <div className="mt-5 grid gap-3 border-t border-[#d5e7f2] pt-4 text-sm text-[#29516b] sm:grid-cols-2 dark:border-[#223c46] dark:text-[#b6d7e2]">
            {(clinic.address || clinic.city) && (
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0a8d96] dark:text-[#5ccbc6]" />
                <span>{[clinic.address, clinic.city].filter(Boolean).join(', ')}</span>
              </div>
            )}
            {clinic.phone && (
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-[#0a8d96] dark:text-[#5ccbc6]" />
                <span className="font-mono text-xs tabular-nums">{clinic.phone}</span>
              </div>
            )}
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#0a8d96] dark:text-[#5ccbc6]" />
              <div className="space-y-0.5 text-xs tabular-nums">
                <div>Morning: {formatTime12Hour(clinic.morning)}</div>
                {clinic.afternoon && <div>Afternoon: {formatTime12Hour(clinic.afternoon)}</div>}
                <div>Evening: {formatTime12Hour(clinic.evening)}</div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[#0a8d96] dark:text-[#5ccbc6]" />
              <div className="space-y-0.5 text-xs tabular-nums">
                <div>Up to {clinic.max} tokens per session</div>
                <div>Days: {formatWorkingDays(clinic.workingDays)}</div>
              </div>
            </div>
          </div>

          <p className="mt-4 border-t border-[#d5e7f2] pt-3.5 text-xs leading-relaxed text-[#4b6f84] dark:border-[#223c46] dark:text-[#8eb1c0]">
            {hasDoctorUpi && effectiveFee > 0
              ? 'Pay directly to this doctor via UPI QR / app or choose to pay at the clinic counter. If you cancel or do not consult the doctor, the clinic cashier verifies and refunds your payment.'
              : 'No online payment required — consultation fees are paid directly at the clinic counter before your turn. Sign in with your mobile number and password to save bookings and view your consultation history on any device.'}
          </p>
        </aside>
      )}

      {upiPayOpen && (
        <Suspense fallback={null}>
          <PatientUpiPayModal
            open={upiPayOpen}
            clinic={clinic}
            patientName={name.trim()}
            bookingDate={date}
            session={selectedSession}
            amountInr={
              pendingBookingAuth
                ? repeatDays > 0 && Boolean(pendingBookingAuth.repeat)
                  ? repeatFee
                  : clinic?.fee || 0
                : effectiveFee
            }
            visitType={
              pendingBookingAuth
                ? repeatDays > 0 && Boolean(pendingBookingAuth.repeat)
                  ? 'repeat'
                  : 'new'
                : effectiveVisitType
            }
            busy={bookingBusy}
            onClose={() => {
              setUpiPayOpen(false);
              setPendingBookingAuth(null);
            }}
            onConfirmPaid={async ({ utr, refundUpiId }) => {
              const authCtx = pendingBookingAuth;
              if (!authCtx) return;
              await bookToken(authCtx.user, authCtx.repeat, {
                method: 'upi',
                pay: 'paid',
                txn: utr,
                refundUpiId,
              });
            }}
            onPayAtCounter={async () => {
              const authCtx = pendingBookingAuth;
              if (!authCtx) return;
              await bookToken(authCtx.user, authCtx.repeat);
            }}
            onToast={onToast}
          />
        </Suspense>
      )}

      {bookedTicket && (
        <Suspense fallback={null}>
          <TicketModal
            token={bookedTicket}
            db={db}
            onClose={() => setBookedTicket(null)}
            onDone={() => {
              setBookedTicket(null);
              onGoToMyTokens();
            }}
            onToast={onToast}
          />
        </Suspense>
      )}

      {clinic && ratingsModalOpen && (
        <Suspense fallback={null}>
          <ClinicRatingsModal
            open={ratingsModalOpen}
            clinic={clinic}
            initialDoctorId={ratingsDoctorId}
            onClose={() => setRatingsModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Option 2: Automatic registration / quick password prompt for signed-out patients */}
      <Modal
        open={option2PwdOpen}
        onClose={option2PwdBusy ? () => {} : () => setOption2PwdOpen(false)}
        title="Create password to book"
        subtitle={`${name.trim()} · ${phone.trim()}`}
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cleanPhone = phone.trim();
            if (!/^\d{10}$/.test(cleanPhone)) {
              setOption2PwdError('Enter a valid 10-digit mobile number.');
              return;
            }
            if (option2Pwd.length < 6) {
              setOption2PwdError('Create a password with at least 6 characters.');
              return;
            }
            setOption2PwdBusy(true);
            setOption2PwdError('');
            try {
              let authUser: User | null = null;
              let isNewAccount = false;
              try {
                authUser = await registerWithMobilePassword(cleanPhone, option2Pwd, name.trim());
                isNewAccount = true;
              } catch (regErr) {
                const code = getAuthErrorCode(regErr);
                if (code === 'auth/email-already-in-use') {
                  try {
                    authUser = await signInWithMobilePassword(cleanPhone, option2Pwd);
                  } catch (signInErr) {
                    const signInCode = getAuthErrorCode(signInErr);
                    if (
                      signInCode === 'auth/invalid-credential' ||
                      signInCode === 'auth/wrong-password'
                    ) {
                      setOption2PwdError(
                        'This mobile number is already registered. Please enter your existing password to book.'
                      );
                    } else {
                      setOption2PwdError(describeAuthError(signInErr).message);
                    }
                    return;
                  }
                } else {
                  setOption2PwdError(describeAuthError(regErr).message);
                  return;
                }
              }
              if (authUser) {
                setOption2PwdOpen(false);
                setOption2Pwd('');
                setOption2ShowPwd(false);
                if (isNewAccount) {
                  onToast('Account created & registered automatically!');
                }
                await bookToken(authUser, null);
              }
            } finally {
              setOption2PwdBusy(false);
            }
          }}
          className="space-y-4"
        >
          <p className="text-xs leading-relaxed text-[#4f6d70] dark:text-[#96b4b7]">
            First-time user? Enter a password below and your account will be registered automatically for <strong>{phone.trim()}</strong>. Already registered? Enter your existing password to continue booking.
          </p>

          <div>
            <label
              htmlFor="opt2-pwd"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#0b334f] dark:text-[#d6ebf3]"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
              Password (min 6 characters)
            </label>
            <div className="relative">
              <input
                id="opt2-pwd"
                type={option2ShowPwd ? 'text' : 'password'}
                autoComplete="new-password"
                autoFocus
                required
                minLength={6}
                value={option2Pwd}
                onChange={(e) => {
                  setOption2Pwd(e.target.value);
                  if (option2PwdError) setOption2PwdError('');
                }}
                placeholder="Create or enter your password"
                className="input-3d w-full rounded-xl py-2.5 pr-10 pl-3.5 text-sm text-[#0b334f] placeholder:text-[#7a9ab0] dark:text-[#e6f3f6]"
              />
              <button
                type="button"
                aria-label={option2ShowPwd ? 'Hide password' : 'Show password'}
                onClick={() => setOption2ShowPwd((v) => !v)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#566d6f] hover:text-[#0b334f] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]"
              >
                {option2ShowPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {option2PwdError && (
              <p className="mt-1.5 text-xs font-semibold text-[#c0392b] dark:text-[#f59a91]">
                {option2PwdError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={option2PwdBusy}
              onClick={() => setOption2PwdOpen(false)}
              className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={option2PwdBusy}
              className="btn-3d-teal rounded-xl px-5 py-2 text-sm font-bold disabled:opacity-60"
            >
              {option2PwdBusy ? 'Please wait…' : 'Register & Book Token'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
