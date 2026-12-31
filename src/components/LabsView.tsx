import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  Link2,
  MapPin,
  Phone,
  Plus,
  Shield,
  Stethoscope,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import {
  Clinic,
  LAB_CATEGORIES,
  LAB_PLANS,
  LAB_ROLE_NAME,
  Lab,
  LabPlanKey,
  LabReport,
  LabReportStatus,
  LabReportValue,
  LabRole,
  LabStaffMember,
  LabSubscriptionPayment,
  LabTestOrder,
  TenureUnit,
} from '../types';
import {
  authEmailToDisplay,
  db as firestoreDb,
  handleFirestoreError,
  isFourDigitPin,
  OperationType,
  provisionStaffAuthAccount,
  resolveAccountIdentifier,
} from '../lib/firebase';
import {
  addLabStaffMemberCloud,
  computeCustomPlanExpiry,
  createLabInCloud,
  deleteLabDoc,
  deleteLabReportCloud,
  formatTenureLabel,
  mapLabOrderDoc,
  mapLabReportDoc,
  mapLabStaffDoc,
  mapLabSubDoc,
  mapUpiRequestDoc,
  removeLabStaffMemberCloud,
  renewLabSubscription,
  saveLabReportCloud,
  updateLabInCloud,
  updateLabOrderStatusCloud,
  UpiPaymentRequest,
} from '../lib/firestoreApi';
import { compressReportAttachment } from '../lib/imageUpload';
import { fmtDate, formatTime12Hour, inr, isLabActive, labDaysLeft, today } from '../lib/storage';
import { useLanguage } from '../lib/i18n';
import { Modal } from './ui/Modal';
import { AdminContactCard } from './ui/AdminContactCard';
import { UpiGatewaySettingsCard } from './ui/UpiGatewaySettingsCard';
import { LabSubStatusText } from './ui/StatusText';
import { LabReportModal } from './modals/LabReportModal';
import { UpiRenewModal } from './modals/UpiRenewModal';

interface LabsViewProps {
  labs: Lab[];
  clinics: Clinic[];
  patientReports: LabReport[];
  user: User | null;
  isAdmin: boolean;
  onSignIn: () => Promise<User | null>;
  onAdminSignIn: () => Promise<User | null>;
  onGoToMyReports: () => void;
  onToast: (msg: string) => void;
}

type LabViewMode = 'directory' | 'staff' | 'admin';

export const LabsView: React.FC<LabsViewProps> = ({
  labs,
  clinics,
  patientReports,
  user,
  isAdmin,
  onSignIn,
  onAdminSignIn,
  onGoToMyReports,
  onToast,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<LabViewMode>('directory');
  const [search, setSearch] = useState('');
  const [viewingReport, setViewingReport] = useState<LabReport | null>(null);

  const userEmail = user?.email?.toLowerCase() || '';

  // Consulted clinic IDs strictly for the signed-in patient (status 'done' tokens + consultation records)
  const [consultedClinicIds, setConsultedClinicIds] = useState<Set<string>>(new Set());
  const [consultedLoading, setConsultedLoading] = useState(false);

  useEffect(() => {
    if (!user || isAdmin) {
      setConsultedClinicIds(new Set());
      setConsultedLoading(false);
      return;
    }
    setConsultedLoading(true);
    let doneTokenClinics = new Set<string>();
    let recordClinics = new Set<string>();
    let tokensLoaded = false;
    let recordsLoaded = false;

    const syncUnion = () => {
      const merged = new Set<string>();
      doneTokenClinics.forEach((id) => merged.add(id));
      recordClinics.forEach((id) => merged.add(id));
      setConsultedClinicIds(merged);
      if (tokensLoaded && recordsLoaded) setConsultedLoading(false);
    };

    const unsubTokens = onSnapshot(
      query(collection(firestoreDb, 'tokens'), where('ownerUid', '==', user.uid), limit(100)),
      (snap) => {
        const next = new Set<string>();
        snap.docs.forEach((d) => {
          const data = d.data();
          if (data.status === 'done' && data.clinicId) {
            next.add(String(data.clinicId));
          }
        });
        doneTokenClinics = next;
        tokensLoaded = true;
        syncUnion();
      },
      () => {
        tokensLoaded = true;
        syncUnion();
      }
    );

    const unsubRecords = onSnapshot(
      query(collection(firestoreDb, 'records'), where('ownerUid', '==', user.uid), limit(100)),
      (snap) => {
        const next = new Set<string>();
        snap.docs.forEach((d) => {
          const cid = d.data().clinicId;
          if (cid) next.add(String(cid));
        });
        recordClinics = next;
        recordsLoaded = true;
        syncUnion();
      },
      () => {
        recordsLoaded = true;
        syncUnion();
      }
    );

    return () => {
      unsubTokens();
      unsubRecords();
    };
  }, [user, isAdmin]);

  const staffLabs = useMemo(() => {
    if (!user) return [];
    if (isAdmin) return labs;
    return labs.filter((l) => Boolean(l.staffRoles && l.staffRoles[userEmail]));
  }, [labs, user, isAdmin, userEmail]);

  const activeLabs = useMemo(() => {
    const q = search.toLowerCase().trim();
    return labs.filter((l) => {
      if (!isLabActive(l)) return false;
      // Patients ONLY see labs tied up with doctors they have actually consulted
      if (!isAdmin) {
        if (!user) return false;
        const matchesConsulted = l.tiedClinicIds.some((cid) => consultedClinicIds.has(cid));
        if (!matchesConsulted) return false;
      }
      if (!q) return true;
      const visibleClinicIds = isAdmin
        ? l.tiedClinicIds
        : l.tiedClinicIds.filter((cid) => consultedClinicIds.has(cid));
      const clinicNames = visibleClinicIds
        .map((cid) => clinics.find((c) => c.id === cid))
        .filter(Boolean)
        .map((c) => `${c!.name} ${c!.doctor}`)
        .join(' ');
      return `${l.name} ${l.city} ${l.address} ${l.services} ${clinicNames}`
        .toLowerCase()
        .includes(q);
    });
  }, [labs, clinics, search, isAdmin, user, consultedClinicIds]);

  // ---------- ADMIN LAB MANAGEMENT STATE ----------
  const [labFormOpen, setLabFormOpen] = useState(false);
  const [editingLabId, setEditingLabId] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [labForm, setLabForm] = useState({
    name: '',
    city: '',
    address: '',
    phone: '',
    timings: '8:00 AM – 8:00 PM',
    services: 'Blood Test, CBC, Thyroid, Diabetes / Sugar, Lipid Profile, Urine Test',
    ownerName: '',
    ownerMobile: '',
    ownerPin: '',
    tiedClinicIds: [] as string[],
    plan: 'd30' as LabPlanKey,
    planName: LAB_PLANS.d30.name,
    subPrice: String(LAB_PLANS.d30.price),
    tenureValue: String(LAB_PLANS.d30.tenureValue),
    tenureUnit: LAB_PLANS.d30.tenureUnit as TenureUnit,
    method: 'UPI',
  });
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const [selectedAdminLabId, setSelectedAdminLabId] = useState<string | null>(null);
  const [adminLabStaff, setAdminLabStaff] = useState<LabStaffMember[]>([]);
  const [labSubs, setLabSubs] = useState<LabSubscriptionPayment[]>([]);
  const [upiRequests, setUpiRequests] = useState<UpiPaymentRequest[]>([]);
  const [renewLab, setRenewLab] = useState<Lab | null>(null);
  const [staffForm, setStaffForm] = useState({
    name: '',
    mobile: '',
    pin: '',
    role: 'lab_tech' as LabRole,
  });
  const [showStaffPin, setShowStaffPin] = useState(false);
  const [tieUpDraft, setTieUpDraft] = useState<string[]>([]);
  const [deleteLabTarget, setDeleteLabTarget] = useState<Lab | null>(null);

  const selectedAdminLab = useMemo(
    () => labs.find((l) => l.id === selectedAdminLabId) || null,
    [labs, selectedAdminLabId]
  );

  const applyPresetToAddLabForm = (preset: LabPlanKey) => {
    if (preset === 'custom') {
      setLabForm((p) => ({ ...p, plan: 'custom', planName: '' }));
      return;
    }
    const def = LAB_PLANS[preset];
    setLabForm((p) => ({
      ...p,
      plan: preset,
      planName: def.name,
      subPrice: String(def.price),
      tenureValue: String(def.tenureValue),
      tenureUnit: def.tenureUnit,
    }));
  };

  const addSubPreview = useMemo(
    () =>
      computeCustomPlanExpiry(null, {
        planName: labForm.planName,
        price: Number(labForm.subPrice) || 0,
        tenureValue: Number(labForm.tenureValue) || 1,
        tenureUnit: labForm.tenureUnit,
      }),
    [labForm.planName, labForm.subPrice, labForm.tenureValue, labForm.tenureUnit]
  );

  useEffect(() => {
    if (!isAdmin || mode !== 'admin') {
      setLabSubs([]);
      setUpiRequests([]);
      return;
    }
    const q = query(collection(firestoreDb, 'labSubs'), orderBy('createdAt', 'desc'), limit(30));
    const unsubSubs = onSnapshot(
      q,
      (snap) => {
        setLabSubs(snap.docs.map((d) => mapLabSubDoc(d.id, d.data() as Record<string, unknown>)));
      },
      () => {
        // non-fatal before first payment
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
      unsubUpiReqs();
    };
  }, [isAdmin, mode]);

  useEffect(() => {
    if (!isAdmin || mode !== 'admin' || !selectedAdminLabId) {
      setAdminLabStaff([]);
      return;
    }
    const lab = labs.find((l) => l.id === selectedAdminLabId);
    if (lab) setTieUpDraft(lab.tiedClinicIds);

    const unsub = onSnapshot(
      query(collection(firestoreDb, `labs/${selectedAdminLabId}/staff`), limit(50)),
      (snap) => {
        setAdminLabStaff(
          snap.docs.map((d) => mapLabStaffDoc(d.id, d.data() as Record<string, unknown>))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `labs/${selectedAdminLabId}/staff`);
      }
    );
    return unsub;
  }, [isAdmin, mode, selectedAdminLabId, labs]);

  // ---------- LAB STAFF REPORT PORTAL STATE ----------
  const [selectedStaffLabId, setSelectedStaffLabId] = useState<string>('');
  const [labReports, setLabReports] = useState<LabReport[]>([]);
  const [labOrders, setLabOrders] = useState<LabTestOrder[]>([]);
  const [labReferralCounts, setLabReferralCounts] = useState<Record<string, number>>({});
  const [reportSearch, setReportSearch] = useState('');
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [attachBusy, setAttachBusy] = useState(false);
  const attachInputRef = useRef<HTMLInputElement | null>(null);

  const [reportForm, setReportForm] = useState({
    patientName: '',
    patientPhone: '',
    patientUid: '',
    clinicId: '',
    testType: '',
    category: LAB_CATEGORIES[0],
    reportDate: today(),
    status: 'ready' as LabReportStatus,
    summary: '',
    remarks: '',
    values: [] as LabReportValue[],
    attachmentData: '',
    attachmentName: '',
  });

  useEffect(() => {
    if (staffLabs.length === 0) {
      setSelectedStaffLabId('');
      return;
    }
    if (!staffLabs.some((l) => l.id === selectedStaffLabId)) {
      setSelectedStaffLabId(staffLabs[0].id);
    }
  }, [staffLabs, selectedStaffLabId]);

  const activeStaffLab = useMemo(
    () => staffLabs.find((l) => l.id === selectedStaffLabId) || null,
    [staffLabs, selectedStaffLabId]
  );

  const effectiveLabRole: LabRole = useMemo(() => {
    if (!activeStaffLab || !user) return 'lab_tech';
    if (activeStaffLab.staffRoles[userEmail]) return activeStaffLab.staffRoles[userEmail];
    if (isAdmin) return 'lab_manager';
    return 'lab_tech';
  }, [activeStaffLab, user, userEmail, isAdmin]);

  useEffect(() => {
    if (mode !== 'staff' || !user || !activeStaffLab) {
      setLabReports([]);
      setLabOrders([]);
      setLabReferralCounts({});
      return;
    }
    const q = query(
      collection(firestoreDb, 'labReports'),
      where('labId', '==', activeStaffLab.id),
      limit(100)
    );
    const unsubReports = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => mapLabReportDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.updated - a.updated);
        setLabReports(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'labReports')
    );

    const unsubOrders = onSnapshot(
      query(
        collection(firestoreDb, 'labOrders'),
        where('labId', '==', activeStaffLab.id),
        limit(150)
      ),
      (snap) => {
        const items = snap.docs
          .map((d) => mapLabOrderDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.created - a.created);
        setLabOrders(items);
      },
      () => {
        // non-fatal
      }
    );

    const unsubReferrals = onSnapshot(
      query(collection(firestoreDb, `labs/${activeStaffLab.id}/referrals`), limit(50)),
      (snap) => {
        const next: Record<string, number> = {};
        snap.docs.forEach((d) => {
          next[d.id] = Number(d.data().count || 0);
        });
        setLabReferralCounts(next);
      },
      () => {
        // non-fatal
      }
    );

    return () => {
      unsubReports();
      unsubOrders();
      unsubReferrals();
    };
  }, [mode, user, activeStaffLab]);

  const filteredLabReports = useMemo(() => {
    const q = reportSearch.toLowerCase().trim();
    if (!q) return labReports;
    return labReports.filter((r) =>
      `${r.patientName} ${r.patientPhone} ${r.testType} ${r.category}`
        .toLowerCase()
        .includes(q)
    );
  }, [labReports, reportSearch]);

  const openNewReportForm = () => {
    setEditingReportId(null);
    setActiveOrderId(null);
    setReportForm({
      patientName: '',
      patientPhone: '',
      patientUid: '',
      clinicId: activeStaffLab?.tiedClinicIds[0] || '',
      testType: '',
      category: LAB_CATEGORIES[0],
      reportDate: today(),
      status: 'ready',
      summary: '',
      remarks: '',
      values: [{ name: '', value: '', unit: '', range: '' }],
      attachmentData: '',
      attachmentName: '',
    });
    setReportModalOpen(true);
  };

  const openReportFromOrder = (order: LabTestOrder) => {
    setEditingReportId(null);
    setActiveOrderId(order.id);
    setReportForm({
      patientName: order.patientName,
      patientPhone: order.patientPhone,
      patientUid: order.patientUid || '',
      clinicId: order.clinicId || '',
      testType: order.tests.join(', ').slice(0, 160),
      category: LAB_CATEGORIES[0],
      reportDate: today(),
      status: 'ready',
      summary: '',
      remarks: order.notes || '',
      values: order.tests.slice(0, 30).map((name) => ({
        name,
        value: '',
        unit: '',
        range: '',
      })),
      attachmentData: '',
      attachmentName: '',
    });
    setReportModalOpen(true);
  };

  const openEditReportForm = (r: LabReport) => {
    setEditingReportId(r.id);
    setActiveOrderId(null);
    setReportForm({
      patientName: r.patientName,
      patientPhone: r.patientPhone,
      patientUid: r.patientUid || '',
      clinicId: r.clinicId || '',
      testType: r.testType,
      category: r.category || LAB_CATEGORIES[0],
      reportDate: r.reportDate || today(),
      status: r.status,
      summary: r.summary,
      remarks: r.remarks,
      values: r.values.length > 0 ? r.values.map((v) => ({ ...v })) : [],
      attachmentData: r.attachmentData,
      attachmentName: r.attachmentName,
    });
    setReportModalOpen(true);
  };

  const handleReportAttachment = async (file: File) => {
    setAttachBusy(true);
    try {
      const compressed = await compressReportAttachment(file);
      setReportForm((p) => ({
        ...p,
        attachmentData: compressed.dataUrl,
        attachmentName: file.name.slice(0, 120),
      }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to process report image');
    } finally {
      setAttachBusy(false);
    }
  };

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStaffLab) return;
    if (!reportForm.patientName.trim()) return onToast('Enter patient name');
    if (!/^\d{10}$/.test(reportForm.patientPhone.trim())) {
      return onToast('Enter a valid 10-digit patient mobile number');
    }
    if (!reportForm.testType.trim()) return onToast('Enter test / report name');

    setReportBusy(true);
    try {
      const savedId = await saveLabReportCloud({
        id: editingReportId || undefined,
        labId: activeStaffLab.id,
        labName: activeStaffLab.name,
        clinicId: reportForm.clinicId,
        patientUid: reportForm.patientUid,
        patientName: reportForm.patientName,
        patientPhone: reportForm.patientPhone,
        testType: reportForm.testType,
        category: reportForm.category,
        status: reportForm.status,
        summary: reportForm.summary,
        values: reportForm.values,
        remarks: reportForm.remarks,
        attachmentData: reportForm.attachmentData,
        attachmentName: reportForm.attachmentName,
        reportDate: reportForm.reportDate,
        updatedBy: user?.displayName || authEmailToDisplay(user?.email) || 'Lab Staff',
      });
      if (activeOrderId) {
        await updateLabOrderStatusCloud(activeOrderId, 'completed', savedId);
        setActiveOrderId(null);
      }
      onToast(
        reportForm.status === 'ready'
          ? 'Report saved — patient will receive a popup notification'
          : 'Pending report saved'
      );
      setReportModalOpen(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save report');
    } finally {
      setReportBusy(false);
    }
  };

  // ---------- ADMIN HANDLERS ----------
  const handleSaveLab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labForm.name.trim()) return onToast('Lab name is required');
    if (labForm.phone.trim() && !/^\d{10}$/.test(labForm.phone.trim())) {
      return onToast('Lab phone must be 10 digits');
    }

    if (!editingLabId) {
      const parsedPrice = Number(labForm.subPrice);
      if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
        return onToast('Subscription price must be 0 or more');
      }
      const parsedTenure = Math.round(Number(labForm.tenureValue));
      if (Number.isNaN(parsedTenure) || parsedTenure < 1) {
        return onToast('Tenure duration must be at least 1');
      }
    }

    setAdminBusy(true);
    try {
      if (editingLabId) {
        await updateLabInCloud(editingLabId, {
          name: labForm.name,
          city: labForm.city,
          address: labForm.address,
          phone: labForm.phone,
          timings: labForm.timings,
          services: labForm.services,
          tiedClinicIds: labForm.tiedClinicIds,
        });
        onToast('Lab updated');
      } else {
        const resolved = labForm.ownerMobile.trim()
          ? resolveAccountIdentifier(labForm.ownerMobile)
          : null;
        if (labForm.ownerMobile.trim() && !resolved) {
          setAdminBusy(false);
          return onToast('Enter a valid 10-digit lab manager mobile number');
        }
        if (resolved && !isFourDigitPin(labForm.ownerPin)) {
          setAdminBusy(false);
          return onToast('Enter a 4-digit login PIN for the lab manager');
        }
        if (resolved) {
          await provisionStaffAuthAccount(
            resolved.authEmail,
            labForm.ownerPin,
            labForm.ownerName.trim() || 'Lab Manager'
          );
        }
        await createLabInCloud({
          name: labForm.name,
          city: labForm.city,
          address: labForm.address,
          phone: labForm.phone,
          timings: labForm.timings,
          services: labForm.services,
          ownerEmail: resolved?.authEmail || '',
          ownerName: labForm.ownerName.trim() || 'Lab Manager',
          tiedClinicIds: labForm.tiedClinicIds,
          planName: labForm.planName.trim() || undefined,
          price: Number(labForm.subPrice) || 0,
          tenureValue: Math.max(1, Math.round(Number(labForm.tenureValue) || 30)),
          tenureUnit: labForm.tenureUnit,
          method: labForm.method,
        });
        onToast(
          resolved
            ? 'Lab created — manager can sign in with mobile & 4-digit PIN'
            : 'Lab created with active subscription'
        );
      }
      setLabFormOpen(false);
      setEditingLabId(null);
      setShowOwnerPin(false);
      setLabForm({
        name: '',
        city: '',
        address: '',
        phone: '',
        timings: '8:00 AM – 8:00 PM',
        services: 'Blood Test, CBC, Thyroid, Diabetes / Sugar, Lipid Profile, Urine Test',
        ownerName: '',
        ownerMobile: '',
        ownerPin: '',
        tiedClinicIds: [],
        plan: 'd30',
        planName: LAB_PLANS.d30.name,
        subPrice: String(LAB_PLANS.d30.price),
        tenureValue: String(LAB_PLANS.d30.tenureValue),
        tenureUnit: LAB_PLANS.d30.tenureUnit,
        method: 'UPI',
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save lab');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAddAdminLabStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdminLab) return;
    if (!staffForm.name.trim()) return onToast('Enter staff name');
    const resolved = resolveAccountIdentifier(staffForm.mobile);
    if (!resolved) return onToast('Enter a valid 10-digit mobile number');
    if (!isFourDigitPin(staffForm.pin)) {
      return onToast('Enter a 4-digit login PIN for lab staff');
    }

    try {
      await provisionStaffAuthAccount(
        resolved.authEmail,
        staffForm.pin,
        staffForm.name.trim()
      );
      await addLabStaffMemberCloud(
        selectedAdminLab,
        staffForm.name,
        resolved.authEmail,
        staffForm.role
      );
      setStaffForm({ name: '', mobile: '', pin: '', role: 'lab_tech' });
      setShowStaffPin(false);
      onToast('Lab staff added — login enabled with mobile & 4-digit PIN');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add lab staff');
    }
  };

  const handleSaveTieUps = async () => {
    if (!selectedAdminLab) return;
    try {
      await updateLabInCloud(selectedAdminLab.id, { tiedClinicIds: tieUpDraft });
      onToast('Doctor / clinic tie-ups saved');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save tie-ups');
    }
  };

  const upiRenewModalNode = (
    <UpiRenewModal
      open={Boolean(renewLab)}
      isAdmin={isAdmin}
      targetType="lab"
      targetId={renewLab?.id || ''}
      targetName={renewLab?.name || ''}
      currentExpires={renewLab?.sub?.expires || null}
      currentPlanLabel={renewLab?.sub?.plan}
      presets={(['d30', 'd60', 'trial'] as Array<Exclude<LabPlanKey, 'custom'>>).map((k) => ({
        key: k,
        name: LAB_PLANS[k].name,
        price: LAB_PLANS[k].price,
        tenureValue: LAB_PLANS[k].tenureValue,
        tenureUnit: LAB_PLANS[k].tenureUnit,
      }))}
      defaultPresetKey="d30"
      prefillName={renewLab?.name}
      onClose={() => setRenewLab(null)}
      onRenewComplete={
        isAdmin
          ? async ({ planName, price, tenureValue, tenureUnit, method, ref }) => {
              if (!renewLab) throw new Error('Lab not selected');
              return renewLabSubscription(
                renewLab,
                { planName, price, tenureValue, tenureUnit },
                method,
                ref
              );
            }
          : undefined
      }
      onToast={onToast}
    />
  );

  // =========================================================================
  // 1. APP ADMIN LAB MANAGEMENT (STRICTLY APP ADMIN ONLY)
  // =========================================================================
  if (mode === 'admin' && isAdmin) {
    const activeCount = labs.filter(isLabActive).length;
    const revenue = labSubs.reduce((acc, s) => acc + s.amount, 0);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dbe6e6] pb-3 dark:border-[#24393b]">
          <div>
            <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('manageLabsAdmin')}
            </h1>
            <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              {t('adminLabsOnlyNote')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMode('directory')}
            className="btn-3d-surface rounded-xl px-3.5 py-1.5 text-xs font-semibold text-[#395254] dark:text-[#b6cbcd]"
          >
            {t('backToLabs')}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <div className="card-3d rounded-2xl px-3 py-3 sm:px-4">
            <div className="font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
              {labs.length}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">{t('totalLabs')}</div>
          </div>
          <div className="card-3d rounded-2xl px-3 py-3 sm:px-4">
            <div className="font-mono text-xl font-bold text-[#1b8a4b] tabular-nums dark:text-[#52cc86] sm:text-2xl">
              {activeCount}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              {t('activeVisibleLabs')}
            </div>
          </div>
          <div className="card-3d rounded-2xl px-3 py-3 sm:px-4">
            <div className="font-mono text-xl font-bold text-[#c0392b] tabular-nums dark:text-[#ef7a6f] sm:text-2xl">
              {labs.length - activeCount}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              {t('expiredSuspendedLabs')}
            </div>
          </div>
          <div className="card-3d rounded-2xl px-3 py-3 sm:px-4">
            <div className="font-mono text-xl font-bold text-[#0f7b7b] tabular-nums dark:text-[#5ccbc6] sm:text-2xl">
              {inr(revenue)}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">{t('subRevenueLabel')}</div>
          </div>
        </div>

        <section className="card-3d rounded-2xl p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('allLabs')}
            </h2>
            <button
              type="button"
              onClick={() => {
                setEditingLabId(null);
                setLabForm({
                  name: '',
                  city: '',
                  address: '',
                  phone: '',
                  timings: '8:00 AM – 8:00 PM',
                  services: 'Blood Test, CBC, Thyroid, Diabetes / Sugar, Lipid Profile, Urine Test',
                  ownerName: '',
                  ownerMobile: '',
                  ownerPin: '',
                  tiedClinicIds: [],
                  plan: 'd30',
                  planName: LAB_PLANS.d30.name,
                  subPrice: String(LAB_PLANS.d30.price),
                  tenureValue: String(LAB_PLANS.d30.tenureValue),
                  tenureUnit: LAB_PLANS.d30.tenureUnit,
                  method: 'UPI',
                });
                setShowOwnerPin(false);
                setLabFormOpen((v) => !v);
              }}
              className="btn-3d-teal inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold"
            >
              <Plus className="h-4 w-4" />
              {labFormOpen && !editingLabId ? t('closeForm') : t('addLab')}
            </button>
          </div>

          {labs.length === 0 ? (
            <p className="py-4 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              {t('noLabsAvailable')}
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {labs.map((lab) => {
                const isSelected = selectedAdminLabId === lab.id;
                return (
                  <div
                    key={lab.id}
                    className={`rounded-2xl p-4 transition-all ${
                      isSelected ? 'tile-3d-active' : 'tile-3d'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="truncate font-display text-base font-bold text-[#12292b] dark:text-[#e6f1f1]">
                            {lab.name}
                          </span>
                          <LabSubStatusText lab={lab} />
                        </div>
                        <div className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                          {[lab.city, lab.phone].filter(Boolean).join(' · ') || '—'}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#395254] dark:text-[#b6cbcd]">
                          <span className="font-semibold">
                            {lab.sub ? lab.sub.plan : 'No subscription plan'}
                          </span>
                          {lab.sub && (
                            <span className="tabular-nums text-[#566d6f] dark:text-[#8ea8aa]">
                              · valid till {fmtDate(lab.sub.expires)}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs font-medium text-[#0a5c5c] dark:text-[#5ccbc6]">
                          {lab.tiedClinicIds.length} {t('tiedDoctors').toLowerCase()} ·{' '}
                          {Object.keys(lab.staffRoles).length} staff
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRenewLab(lab)}
                        className="btn-3d-teal inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold"
                      >
                        {t('renewSubBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedAdminLabId(isSelected ? null : lab.id)}
                        className="btn-3d-surface inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]"
                      >
                        <Users className="h-3 w-3" />
                        Staff &amp; tie-ups
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLabId(lab.id);
                          setLabForm({
                            name: lab.name,
                            city: lab.city,
                            address: lab.address,
                            phone: lab.phone,
                            timings: lab.timings,
                            services: lab.services,
                            ownerName: '',
                            ownerMobile: '',
                            ownerPin: '',
                            tiedClinicIds: [...lab.tiedClinicIds],
                            plan: 'd30',
                            planName: LAB_PLANS.d30.name,
                            subPrice: String(LAB_PLANS.d30.price),
                            tenureValue: String(LAB_PLANS.d30.tenureValue),
                            tenureUnit: LAB_PLANS.d30.tenureUnit,
                            method: 'UPI',
                          });
                          setShowOwnerPin(false);
                          setLabFormOpen(true);
                        }}
                        className="btn-3d-surface rounded-lg px-2.5 py-1 text-xs font-semibold text-[#395254] dark:text-[#b6cbcd]"
                      >
                        {t('editLab')}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateLabInCloud(lab.id, { suspended: !lab.suspended });
                            onToast(lab.suspended ? 'Lab reactivated' : 'Lab suspended');
                          } catch (err) {
                            onToast(err instanceof Error ? err.message : 'Action failed');
                          }
                        }}
                        className="btn-3d-surface rounded-lg px-2.5 py-1 text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
                      >
                        {lab.suspended ? t('reactivate') : t('suspend')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteLabTarget(lab)}
                        className="rounded-lg border border-[#c0392b]/50 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                      >
                        {t('deleteBtn')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {labFormOpen && (
          <section className="card-3d rounded-2xl p-5 sm:p-6">
            <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {editingLabId ? t('editLab') : t('addLab')}
            </h2>
            <form onSubmit={handleSaveLab} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                    {t('labName')} *
                  </label>
                  <input
                    type="text"
                    value={labForm.name}
                    onChange={(e) => setLabForm((p) => ({ ...p, name: e.target.value }))}
                    className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                    {t('cityLabel')}
                  </label>
                  <input
                    type="text"
                    value={labForm.city}
                    onChange={(e) => setLabForm((p) => ({ ...p, city: e.target.value }))}
                    className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                    {t('phoneLabel')}
                  </label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={labForm.phone}
                    onChange={(e) =>
                      setLabForm((p) => ({
                        ...p,
                        phone: e.target.value.replace(/\D/g, '').slice(0, 10),
                      }))
                    }
                    className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                    {t('addressLabel')}
                  </label>
                  <input
                    type="text"
                    value={labForm.address}
                    onChange={(e) => setLabForm((p) => ({ ...p, address: e.target.value }))}
                    className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                    {t('timingsLabel')}
                  </label>
                  <input
                    type="text"
                    value={labForm.timings}
                    onChange={(e) => setLabForm((p) => ({ ...p, timings: e.target.value }))}
                    className="input-3d w-full rounded-xl px-3 py-2 text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                    {t('servicesOffered')}
                  </label>
                  <input
                    type="text"
                    value={labForm.services}
                    onChange={(e) => setLabForm((p) => ({ ...p, services: e.target.value }))}
                    placeholder="Blood Test, CBC, Thyroid, Sugar, Urine Test..."
                    className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                  />
                </div>

                {!editingLabId && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        Lab Manager name (optional)
                      </label>
                      <input
                        type="text"
                        value={labForm.ownerName}
                        onChange={(e) => setLabForm((p) => ({ ...p, ownerName: e.target.value }))}
                        className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        Lab Manager mobile (10 digits)
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        placeholder="10-digit mobile number"
                        value={labForm.ownerMobile}
                        onChange={(e) =>
                          setLabForm((p) => ({
                            ...p,
                            ownerMobile: e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 14),
                          }))
                        }
                        className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        Lab Manager 4-digit login PIN {labForm.ownerMobile.trim() ? '*' : '(required with mobile)'}
                      </label>
                      <div className="relative">
                        <input
                          type={showOwnerPin ? 'text' : 'password'}
                          inputMode="numeric"
                          maxLength={4}
                          placeholder="4-digit PIN (e.g. 1234)"
                          value={labForm.ownerPin}
                          onChange={(e) =>
                            setLabForm((p) => ({
                              ...p,
                              ownerPin: e.target.value.replace(/\D/g, '').slice(0, 4),
                            }))
                          }
                          className="input-3d w-full rounded-xl px-3 py-2 pr-10 font-mono text-sm tracking-widest tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowOwnerPin((v) => !v)}
                          aria-label={showOwnerPin ? 'Hide PIN' : 'Show PIN'}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#566d6f] hover:text-[#0f7b7b] dark:text-[#8ea8aa] dark:hover:text-[#5ccbc6]"
                        >
                          {showOwnerPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {clinics.length > 0 && (
                <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-4 dark:border-[#24393b] dark:bg-[#0e1718]">
                  <div className="mb-2 text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                    {t('tieUpDoctors')}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {clinics.map((c) => {
                      const checked = labForm.tiedClinicIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-xs dark:border-[#294043] dark:bg-[#142224]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setLabForm((p) => ({
                                ...p,
                                tiedClinicIds: e.target.checked
                                  ? [...p.tiedClinicIds, c.id]
                                  : p.tiedClinicIds.filter((id) => id !== c.id),
                              }))
                            }
                            className="h-4 w-4 accent-[#0f7b7b]"
                          />
                          <span className="min-w-0 truncate">
                            <strong>{c.name}</strong> ({c.doctor})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {!editingLabId && (
                <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-4 dark:border-[#24393b] dark:bg-[#0e1718]">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                      {t('labSubPricingTitle')}
                    </h3>
                    <span className="font-mono text-xs font-semibold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                      {addSubPreview.planName} · {inr(addSubPreview.price)} · valid till {fmtDate(addSubPreview.to)}
                    </span>
                  </div>

                  {/* Quick preset plan buttons matching requested ₹199 / 30 days & ₹349 / 60 days */}
                  <div className="mb-3 flex flex-wrap gap-2">
                    {(['d30', 'd60', 'trial'] as Array<Exclude<LabPlanKey, 'custom'>>).map((key) => {
                      const def = LAB_PLANS[key];
                      const active = labForm.plan === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => applyPresetToAddLabForm(key)}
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
                        value={labForm.plan}
                        onChange={(e) => applyPresetToAddLabForm(e.target.value as LabPlanKey)}
                        className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                      >
                        {(Object.keys(LAB_PLANS) as Array<Exclude<LabPlanKey, 'custom'>>).map((key) => (
                          <option key={key} value={key}>
                            {LAB_PLANS[key].name}
                            {LAB_PLANS[key].price ? ` · ${inr(LAB_PLANS[key].price)}` : ' · Free'}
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
                        value={labForm.subPrice}
                        onChange={(e) =>
                          setLabForm((p) => ({
                            ...p,
                            subPrice: e.target.value,
                            plan: 'custom',
                          }))
                        }
                        placeholder="0 for free"
                        className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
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
                          value={labForm.tenureValue}
                          onChange={(e) =>
                            setLabForm((p) => ({
                              ...p,
                              tenureValue: e.target.value,
                              plan: 'custom',
                            }))
                          }
                          className="input-3d w-24 rounded-xl px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                        />
                        <select
                          value={labForm.tenureUnit}
                          onChange={(e) =>
                            setLabForm((p) => ({
                              ...p,
                              tenureUnit: e.target.value as TenureUnit,
                              plan: 'custom',
                            }))
                          }
                          className="input-3d flex-1 rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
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
                        value={labForm.planName}
                        onChange={(e) => setLabForm((p) => ({ ...p, planName: e.target.value }))}
                        placeholder={`Custom (${formatTenureLabel(Number(labForm.tenureValue) || 1, labForm.tenureUnit)})`}
                        className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        Payment received via
                      </label>
                      <select
                        value={labForm.method}
                        onChange={(e) => setLabForm((p) => ({ ...p, method: e.target.value }))}
                        className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                      >
                        <option>UPI</option>
                        <option>Bank transfer</option>
                        <option>Cash</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="submit"
                  disabled={adminBusy}
                  className="btn-3d-teal rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {adminBusy ? t('loading') : t('saveLab')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLabFormOpen(false);
                    setEditingLabId(null);
                  }}
                  className="btn-3d-surface rounded-xl px-4 py-2.5 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
                >
                  {t('cancel')}
                </button>
              </div>
            </form>
          </section>
        )}

        {selectedAdminLab && (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Admin-only Lab Staff Manager */}
            <section className="card-3d rounded-2xl p-5">
              <div className="mb-3 flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                <h3 className="text-base font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  {t('labStaffSection')} — {selectedAdminLab.name}
                </h3>
              </div>

              <form onSubmit={handleAddAdminLabStaff} className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder={t('fullName')}
                  value={staffForm.name}
                  onChange={(e) => setStaffForm((p) => ({ ...p, name: e.target.value }))}
                  className="input-3d rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                />
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder={t('mobilePlaceholder')}
                  value={staffForm.mobile}
                  onChange={(e) =>
                    setStaffForm((p) => ({
                      ...p,
                      mobile: e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 14),
                    }))
                  }
                  className="input-3d rounded-xl px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                />
                <div className="relative">
                  <input
                    type={showStaffPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="4-digit login PIN *"
                    value={staffForm.pin}
                    onChange={(e) =>
                      setStaffForm((p) => ({
                        ...p,
                        pin: e.target.value.replace(/\D/g, '').slice(0, 4),
                      }))
                    }
                    className="input-3d w-full rounded-xl px-3 py-2 pr-10 font-mono text-sm tracking-widest tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPin((v) => !v)}
                    aria-label={showStaffPin ? 'Hide PIN' : 'Show PIN'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#566d6f] hover:text-[#0f7b7b] dark:text-[#8ea8aa] dark:hover:text-[#5ccbc6]"
                  >
                    {showStaffPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <select
                  value={staffForm.role}
                  onChange={(e) => setStaffForm((p) => ({ ...p, role: e.target.value as LabRole }))}
                  className="input-3d rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                >
                  <option value="lab_tech">{t('roleTech')}</option>
                  <option value="lab_manager">{t('roleManager')}</option>
                </select>
                <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                  <button
                    type="submit"
                    className="btn-3d-teal rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    {t('addLabStaff')}
                  </button>
                  <span className="text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                    Lab staff sign in using mobile number &amp; 4-digit PIN.
                  </span>
                </div>
              </form>

              <div className="mt-4 divide-y divide-[#e5efef] dark:divide-[#1e3133]">
                {adminLabStaff.length === 0 ? (
                  <p className="py-3 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                    No lab staff assigned yet.
                  </p>
                ) : (
                  adminLabStaff.map((st) => (
                    <div key={st.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                          {st.name}
                        </div>
                        <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                          <span className="font-mono tabular-nums">
                            {authEmailToDisplay(st.email)}
                          </span>{' '}
                          · {LAB_ROLE_NAME[st.role]}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await removeLabStaffMemberCloud(selectedAdminLab, st);
                            onToast('Lab staff removed');
                          } catch (err) {
                            onToast(err instanceof Error ? err.message : 'Remove failed');
                          }
                        }}
                        className="rounded-lg border border-[#c0392b]/50 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                      >
                        {t('removeBtn')}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Admin-only Doctor / Clinic Tie-up Manager */}
            <section className="card-3d rounded-2xl p-5">
              <div className="mb-3 flex items-center gap-2">
                <Link2 className="h-5 w-5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                <h3 className="text-base font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  {t('tieUpDoctors')} — {selectedAdminLab.name}
                </h3>
              </div>
              {clinics.length === 0 ? (
                <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                  No clinics available to tie up yet.
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    {clinics.map((c) => {
                      const checked = tieUpDraft.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2.5 text-sm dark:border-[#294043] dark:bg-[#0e1718]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setTieUpDraft((prev) =>
                                  e.target.checked
                                    ? [...prev, c.id]
                                    : prev.filter((id) => id !== c.id)
                                )
                              }
                              className="h-4 w-4 accent-[#0f7b7b]"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                                {c.name}
                              </div>
                              <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                                {c.doctor}
                                {c.city ? ` · ${c.city}` : ''}
                              </div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveTieUps}
                    className="btn-3d-teal mt-4 rounded-xl px-4 py-2 text-sm font-semibold"
                  >
                    {t('saveTieUps')}
                  </button>
                </>
              )}
            </section>
          </div>
        )}

        <section className="card-3d rounded-2xl p-5 sm:p-6">
          <h2 className="mb-3 text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            {t('labSubPaymentsTitle')}
          </h2>
          {labSubs.length === 0 ? (
            <p className="text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              {t('noLabSubPayments')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Lab</th>
                    <th className="py-2 pr-3 font-medium">Plan</th>
                    <th className="py-2 pr-3 font-medium">Period</th>
                    <th className="py-2 pr-3 font-medium">Via</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {labSubs.map((x) => (
                    <tr
                      key={x.id}
                      className="border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133]"
                    >
                      <td className="py-2.5 pr-3 tabular-nums">{fmtDate(x.date)}</td>
                      <td className="py-2.5 pr-3 font-medium">{x.labName}</td>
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

        <UpiGatewaySettingsCard
          targetFilter="lab"
          requests={upiRequests}
          getCurrentExpiry={(req) => {
            const found = labs.find((l) => l.id === req.targetId);
            return found?.sub?.expires || null;
          }}
          onToast={onToast}
        />

        {upiRenewModalNode}

        <Modal
          open={Boolean(deleteLabTarget)}
          onClose={() => setDeleteLabTarget(null)}
          title={`Delete ${deleteLabTarget?.name || ''}?`}
          maxWidthClass="max-w-md"
        >
          <p className="text-sm text-[#395254] dark:text-[#b6cbcd]">
            This removes the lab from the directory. Use Suspend instead to hide it temporarily while preserving everything.
          </p>
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                if (!deleteLabTarget) return;
                try {
                  await deleteLabDoc(deleteLabTarget.id);
                  if (selectedAdminLabId === deleteLabTarget.id) setSelectedAdminLabId(null);
                  setDeleteLabTarget(null);
                  onToast('Lab deleted');
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Delete failed');
                }
              }}
              className="rounded-xl bg-[#c0392b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#a53024]"
            >
              {t('deleteBtn')}
            </button>
            <button
              type="button"
              onClick={() => setDeleteLabTarget(null)}
              className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
            >
              {t('keep')}
            </button>
          </div>
        </Modal>
      </div>
    );
  }

  // =========================================================================
  // 2. LAB STAFF REPORT PORTAL
  // =========================================================================
  if (mode === 'staff') {
    if (!user) {
      return (
        <div className="mx-auto max-w-2xl space-y-5">
          <section className="card-3d mx-auto max-w-md rounded-2xl p-6 sm:p-7">
            <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('labStaffSignInTitle')}
            </h1>
            <p className="mt-1.5 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              {t('labStaffSignInDesc')}
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onSignIn()}
                className="btn-3d-teal flex-1 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                {t('signIn')}
              </button>
              <button
                type="button"
                onClick={() => setMode('directory')}
                className="btn-3d-surface rounded-xl px-4 py-2.5 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
              >
                {t('backToLabs')}
              </button>
            </div>
          </section>
          <AdminContactCard audience="lab" onToast={onToast} />
        </div>
      );
    }

    if (staffLabs.length === 0 || !activeStaffLab) {
      return (
        <div className="mx-auto max-w-2xl space-y-5">
          <section className="card-3d mx-auto max-w-md rounded-2xl p-6 sm:p-7">
            <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('noLabAccessTitle')}
            </h1>
            <p className="mt-1.5 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              {t('noLabAccessDesc')}
            </p>
            <p className="mt-2 font-mono text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              Signed in as: {authEmailToDisplay(user.email)}
            </p>
            <button
              type="button"
              onClick={() => setMode('directory')}
              className="btn-3d-surface mt-5 rounded-xl px-4 py-2 text-sm font-semibold text-[#395254] dark:text-[#b6cbcd]"
            >
              {t('backToLabs')}
            </button>
          </section>
          <AdminContactCard audience="lab" onToast={onToast} />
        </div>
      );
    }

    const canRenewLabUpi = isAdmin || effectiveLabRole === 'lab_manager';

    if (!isLabActive(activeStaffLab) && !isAdmin) {
      return (
        <div className="mx-auto max-w-2xl space-y-5">
          <section className="card-3d mx-auto max-w-lg rounded-2xl border border-[#c0392b]/40 p-6 text-center sm:p-8">
            <h1 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('labSubExpiredTitle')}
            </h1>
            <p className="mt-2 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              {activeStaffLab.name}&apos;s {t('labSubExpiredDesc')}{' '}
              {canRenewLabUpi
                ? 'Pay via UPI and enter your UTR to renew immediately without waiting.'
                : ''}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {canRenewLabUpi && (
                <button
                  type="button"
                  onClick={() => setRenewLab(activeStaffLab)}
                  className="btn-3d-teal rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  Renew via UPI
                </button>
              )}
              <button
                type="button"
                onClick={() => setMode('directory')}
                className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-semibold text-[#395254] dark:text-[#b6cbcd]"
              >
                {t('backToLabs')}
              </button>
            </div>
          </section>
          <AdminContactCard audience="lab" onToast={onToast} />
          {upiRenewModalNode}
        </div>
      );
    }

    const tiedClinicsForLab = activeStaffLab.tiedClinicIds
      .map((cid) => clinics.find((c) => c.id === cid))
      .filter((c): c is Clinic => Boolean(c));
    const subDaysLeft = labDaysLeft(activeStaffLab);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dbe6e6] pb-3 dark:border-[#24393b]">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {activeStaffLab.name}
            </h1>
            <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              {LAB_ROLE_NAME[effectiveLabRole]} · {authEmailToDisplay(user.email)}
              {activeStaffLab.sub && (
                <span>
                  {' '}
                  · {activeStaffLab.sub.plan} (valid till {fmtDate(activeStaffLab.sub.expires)})
                </span>
              )}
            </p>
            {activeStaffLab.sub && subDaysLeft >= 0 && subDaysLeft <= 7 && (
              <p className="mt-1 text-xs font-semibold text-[#b7791f] tabular-nums dark:text-[#e6b355]">
                Subscription expires in {subDaysLeft} day{subDaysLeft === 1 ? '' : 's'} —{' '}
                {canRenewLabUpi
                  ? 'click Renew via UPI above for instant renewal.'
                  : 'ask your Lab Manager or App Admin to renew.'}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {staffLabs.length > 1 && (
              <select
                value={activeStaffLab.id}
                onChange={(e) => setSelectedStaffLabId(e.target.value)}
                className="input-3d rounded-xl px-3 py-1.5 text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]"
              >
                {staffLabs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
            {canRenewLabUpi && (
              <button
                type="button"
                onClick={() => setRenewLab(activeStaffLab)}
                className="btn-3d-teal rounded-xl px-3 py-1.5 text-xs font-semibold"
              >
                {isAdmin ? t('renewSubBtn') : 'Renew via UPI'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode('directory')}
              className="btn-3d-surface rounded-xl px-3.5 py-1.5 text-xs font-semibold text-[#395254] dark:text-[#b6cbcd]"
            >
              {t('backToLabs')}
            </button>
          </div>
        </div>

        {/* Tied-up Doctors Referring Count panel visible to Lab Staff */}
        {tiedClinicsForLab.length > 0 && (
          <section className="card-3d rounded-2xl p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-[#0f7b7b] dark:text-[#5ccbc6]" />
              <h2 className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                {t('tiedDoctors')} · {t('referringCount')}
              </h2>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {tiedClinicsForLab.map((c) => {
                const referred = labReferralCounts[c.id] || 0;
                const linkedReports = labReports.filter((r) => r.clinicId === c.id).length;
                const total = referred + linkedReports;
                return (
                  <div
                    key={c.id}
                    className="tile-3d flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                        {c.doctor}
                      </div>
                      <div className="truncate text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                        {c.name}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-lg font-bold leading-tight text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                        {total}
                      </div>
                      <div className="text-[10px] text-[#566d6f] tabular-nums dark:text-[#8ea8aa]">
                        {referred} {t('referredStatLabel').toLowerCase()} · {linkedReports}{' '}
                        {t('reportsStatLabel').toLowerCase()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Incoming Lab Test Requests sent by tied-up doctors */}
        <section className="card-3d rounded-2xl p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
              <h2 className="text-base font-bold text-[#12292b] dark:text-[#e6f1f1]">
                {t('incomingOrdersTitle')} ({labOrders.length})
              </h2>
            </div>
            {labOrders.some((o) => o.status === 'ordered') && (
              <span className="rounded-md bg-[#fef3e0] px-2 py-0.5 text-xs font-bold text-[#8a5710] tabular-nums dark:bg-[#322612] dark:text-[#f2d089]">
                {labOrders.filter((o) => o.status === 'ordered').length} new
              </span>
            )}
          </div>

          {labOrders.length === 0 ? (
            <p className="py-5 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              {t('noIncomingOrders')}
            </p>
          ) : (
            <div className="space-y-3">
              {labOrders.map((o) => (
                <div
                  key={o.id}
                  className={`tile-3d rounded-xl p-4 ${
                    o.status === 'ordered'
                      ? 'border-l-4 border-l-[#e6a117]'
                      : o.status === 'received'
                        ? 'border-l-4 border-l-[#2580b3]'
                        : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                          {o.patientName}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[#395254] dark:text-[#b6cbcd]">
                          {o.patientPhone}
                        </span>
                        {(o.patientAge > 0 || o.patientGender) && (
                          <span className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                            · {[o.patientAge > 0 ? `${o.patientAge} y` : '', o.patientGender]
                              .filter(Boolean)
                              .join(' ')}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${
                            o.status === 'completed'
                              ? 'bg-[#e3f6eb] text-[#156b3a] dark:bg-[#163526] dark:text-[#5cd690]'
                              : o.status === 'received'
                                ? 'bg-[#e6f2fa] text-[#1a5f8a] dark:bg-[#152e40] dark:text-[#7ac5f0]'
                                : 'bg-[#fef3e0] text-[#8a5710] dark:bg-[#322612] dark:text-[#f2d089]'
                          }`}
                        >
                          {o.status === 'completed'
                            ? t('orderStatusCompleted')
                            : o.status === 'received'
                              ? t('orderStatusReceived')
                              : t('orderStatusOrdered')}
                        </span>
                      </div>

                      <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                        <strong className="text-[#12292b] dark:text-[#e6f1f1]">
                          {o.doctorName}
                        </strong>{' '}
                        · {o.clinicName} · {fmtDate(o.orderDate)}
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {o.tests.map((testName) => (
                          <span
                            key={testName}
                            className="rounded-md bg-[#e6f4f3] px-2.5 py-0.5 text-xs font-semibold text-[#0a5c5c] dark:bg-[#193031] dark:text-[#8ad9d5]"
                          >
                            {testName}
                          </span>
                        ))}
                      </div>

                      {o.notes && (
                        <p className="pt-0.5 text-xs text-[#395254] dark:text-[#b6cbcd]">
                          {o.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {o.status === 'ordered' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await updateLabOrderStatusCloud(o.id, 'received');
                              onToast('Marked as received');
                            } catch (err) {
                              onToast(err instanceof Error ? err.message : 'Update failed');
                            }
                          }}
                          className="btn-3d-surface rounded-xl px-3 py-1.5 text-xs font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]"
                        >
                          {t('markReceivedBtn')}
                        </button>
                      )}
                      {o.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => openReportFromOrder(o)}
                          className="btn-3d-teal inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {t('createReportFromOrder')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card-3d rounded-2xl p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={reportSearch}
              onChange={(e) => setReportSearch(e.target.value)}
              placeholder="Search patient name, mobile, or test…"
              className="input-3d w-full max-w-sm rounded-xl px-3.5 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
            />
            <button
              type="button"
              onClick={openNewReportForm}
              className="btn-3d-teal inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold"
            >
              <Plus className="h-4 w-4" />
              {t('addReport')}
            </button>
          </div>

          {filteredLabReports.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              {t('noReportsInLab')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                    <th className="py-2 pr-3 font-medium">{t('colDate')}</th>
                    <th className="py-2 pr-3 font-medium">{t('colPatient')}</th>
                    <th className="py-2 pr-3 font-medium">{t('reportTypeLabel')}</th>
                    <th className="py-2 pr-3 font-medium">{t('colStatus')}</th>
                    <th className="py-2 text-right font-medium">{t('colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLabReports.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133]"
                    >
                      <td className="py-3 pr-3 tabular-nums text-xs text-[#395254] dark:text-[#b6cbcd]">
                        {fmtDate(r.reportDate)}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                          {r.patientName}
                        </div>
                        <div className="font-mono text-xs tabular-nums text-[#566d6f] dark:text-[#8ea8aa]">
                          {r.patientPhone}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-[#12292b] dark:text-[#e6f1f1]">
                          {r.testType}
                        </div>
                        <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                          {r.category}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${
                            r.status === 'ready'
                              ? 'bg-[#e3f6eb] text-[#156b3a] dark:bg-[#163526] dark:text-[#5cd690]'
                              : 'bg-[#fef3e0] text-[#8a5710] dark:bg-[#322612] dark:text-[#f2d089]'
                          }`}
                        >
                          {r.status === 'ready' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {r.status === 'ready' ? t('statusReady') : t('statusPending')}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingReport(r)}
                            className="btn-3d-surface rounded-lg px-2.5 py-1 text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
                          >
                            {t('viewReport')}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditReportForm(r)}
                            className="btn-3d-teal inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold"
                          >
                            <Edit3 className="h-3 w-3" />
                            {t('editReport')}
                          </button>
                          {(isAdmin || effectiveLabRole === 'lab_manager') && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await deleteLabReportCloud(r.id);
                                  onToast('Report deleted');
                                } catch (err) {
                                  onToast(err instanceof Error ? err.message : 'Delete failed');
                                }
                              }}
                              className="rounded-lg border border-[#c0392b]/50 p-1.5 text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                              aria-label="Delete report"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Create / Update Lab Report Modal */}
        <Modal
          open={reportModalOpen}
          onClose={reportBusy ? () => {} : () => setReportModalOpen(false)}
          title={editingReportId ? t('editReport') : t('addReport')}
          subtitle={activeStaffLab.name}
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleSaveReport} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  {t('patientName')} *
                </label>
                <input
                  type="text"
                  value={reportForm.patientName}
                  onChange={(e) => setReportForm((p) => ({ ...p, patientName: e.target.value }))}
                  className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  {t('mobileNumber')} (10 digits) *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={reportForm.patientPhone}
                  onChange={(e) =>
                    setReportForm((p) => ({
                      ...p,
                      patientPhone: e.target.value.replace(/\D/g, '').slice(0, 10),
                    }))
                  }
                  placeholder="Patient login mobile"
                  className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  {t('reportTypeLabel')} *
                </label>
                <input
                  type="text"
                  value={reportForm.testType}
                  onChange={(e) => setReportForm((p) => ({ ...p, testType: e.target.value }))}
                  placeholder="e.g. Complete Blood Count (CBC)"
                  className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  {t('categoryLabel')}
                </label>
                <select
                  value={reportForm.category}
                  onChange={(e) => setReportForm((p) => ({ ...p, category: e.target.value }))}
                  className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                >
                  {LAB_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  {t('reportDateLabel')}
                </label>
                <input
                  type="date"
                  value={reportForm.reportDate}
                  onChange={(e) => setReportForm((p) => ({ ...p, reportDate: e.target.value }))}
                  className="input-3d w-full rounded-xl px-3 py-2 text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  {t('reportStatusLabel')}
                </label>
                <select
                  value={reportForm.status}
                  onChange={(e) =>
                    setReportForm((p) => ({ ...p, status: e.target.value as LabReportStatus }))
                  }
                  className="input-3d w-full rounded-xl px-3 py-2 text-sm font-semibold text-[#12292b] dark:text-[#e6f1f1]"
                >
                  <option value="ready">{t('statusReady')} (notify patient popup)</option>
                  <option value="pending">{t('statusPending')}</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  {t('linkedClinicLabel')}
                </label>
                <select
                  value={reportForm.clinicId}
                  onChange={(e) => setReportForm((p) => ({ ...p, clinicId: e.target.value }))}
                  className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                >
                  <option value="">{t('noneOption')}</option>
                  {tiedClinicsForLab.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.doctor}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                {t('summaryLabel')}
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={reportForm.summary}
                onChange={(e) => setReportForm((p) => ({ ...p, summary: e.target.value }))}
                placeholder="e.g. Hemoglobin slightly low, fasting blood sugar normal."
                className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
              />
            </div>

            {/* Structured test values */}
            <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-3.5 dark:border-[#24393b] dark:bg-[#0e1718]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  {t('testValuesLabel')}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setReportForm((p) => ({
                      ...p,
                      values:
                        p.values.length < 30
                          ? [...p.values, { name: '', value: '', unit: '', range: '' }]
                          : p.values,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0f7b7b]/12 px-2.5 py-1 text-xs font-semibold text-[#0a5c5c] hover:bg-[#0f7b7b]/20 dark:text-[#5ccbc6]"
                >
                  <Plus className="h-3 w-3" />
                  {t('addValueRow')}
                </button>
              </div>
              <div className="space-y-2">
                {reportForm.values.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-1.5 sm:grid-cols-[1.4fr_0.9fr_0.7fr_1fr_auto]">
                    <input
                      type="text"
                      placeholder={t('paramName')}
                      value={row.name}
                      onChange={(e) =>
                        setReportForm((p) => ({
                          ...p,
                          values: p.values.map((v, i) =>
                            i === idx ? { ...v, name: e.target.value } : v
                          ),
                        }))
                      }
                      className="input-3d rounded-lg px-2.5 py-1.5 text-xs text-[#12292b] dark:text-[#e6f1f1]"
                    />
                    <input
                      type="text"
                      placeholder={t('paramValue')}
                      value={row.value}
                      onChange={(e) =>
                        setReportForm((p) => ({
                          ...p,
                          values: p.values.map((v, i) =>
                            i === idx ? { ...v, value: e.target.value } : v
                          ),
                        }))
                      }
                      className="input-3d rounded-lg px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                    />
                    <input
                      type="text"
                      placeholder={t('paramUnit')}
                      value={row.unit}
                      onChange={(e) =>
                        setReportForm((p) => ({
                          ...p,
                          values: p.values.map((v, i) =>
                            i === idx ? { ...v, unit: e.target.value } : v
                          ),
                        }))
                      }
                      className="input-3d rounded-lg px-2.5 py-1.5 text-xs text-[#12292b] dark:text-[#e6f1f1]"
                    />
                    <input
                      type="text"
                      placeholder={t('paramRange')}
                      value={row.range}
                      onChange={(e) =>
                        setReportForm((p) => ({
                          ...p,
                          values: p.values.map((v, i) =>
                            i === idx ? { ...v, range: e.target.value } : v
                          ),
                        }))
                      }
                      className="input-3d rounded-lg px-2.5 py-1.5 text-xs text-[#12292b] dark:text-[#e6f1f1]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setReportForm((p) => ({
                          ...p,
                          values: p.values.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-2 rounded-lg border border-[#c0392b]/40 px-2 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 sm:col-span-1"
                      aria-label="Remove row"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                {t('remarksLabel')}
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={reportForm.remarks}
                onChange={(e) => setReportForm((p) => ({ ...p, remarks: e.target.value }))}
                className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
              />
            </div>

            {/* Report scan photo upload */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#c6dada] bg-[#f7fbfb] p-3.5 dark:border-[#2a4547] dark:bg-[#0e1718]">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                  {t('attachImageLabel')}
                </div>
                {reportForm.attachmentName && (
                  <div className="mt-0.5 truncate text-xs text-[#0a5c5c] dark:text-[#5ccbc6]">
                    {reportForm.attachmentName}
                  </div>
                )}
              </div>
              <input
                ref={attachInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) handleReportAttachment(f);
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={attachBusy}
                  onClick={() => attachInputRef.current?.click()}
                  className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[#0f7b7b] dark:text-[#5ccbc6]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {attachBusy ? t('loading') : t('uploadImage')}
                </button>
                {reportForm.attachmentData && (
                  <button
                    type="button"
                    onClick={() =>
                      setReportForm((p) => ({ ...p, attachmentData: '', attachmentName: '' }))
                    }
                    className="rounded-lg border border-[#c0392b]/40 px-2.5 py-1.5 text-xs font-semibold text-[#c0392b]"
                  >
                    {t('removeImage')}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={reportBusy || attachBusy}
                className="btn-3d-teal rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-60"
              >
                {reportBusy
                  ? t('loading')
                  : reportForm.status === 'ready'
                  ? t('publishReport')
                  : t('saveChanges')}
              </button>
            </div>
          </form>
        </Modal>

        <LabReportModal
          report={viewingReport}
          clinics={clinics}
          onClose={() => setViewingReport(null)}
        />
        {upiRenewModalNode}
      </div>
    );
  }

  // =========================================================================
  // 3. PUBLIC DIAGNOSTIC LABS DIRECTORY
  // =========================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#12292b] dark:text-[#e6f1f1]">
            {t('labsTitle')} ({activeLabs.length})
          </h1>
          <p className="mt-0.5 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            {t('labsSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user && patientReports.length > 0 && (
            <button
              type="button"
              onClick={onGoToMyReports}
              className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]"
            >
              <FileText className="h-3.5 w-3.5" />
              {t('myLabReportsBtn')} ({patientReports.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode('staff')}
            className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#395254] dark:text-[#b6cbcd]"
          >
            <FlaskConical className="h-3.5 w-3.5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
            {t('labStaffPortal')}
          </button>
          <button
            type="button"
            onClick={async () => {
              if (isAdmin && user) {
                setMode('admin');
                return;
              }
              const u = await onAdminSignIn();
              if (u) setMode('admin');
            }}
            className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#395254] dark:text-[#b6cbcd]"
          >
            <Shield className="h-3.5 w-3.5" />
            {t('appAdmin')}
          </button>
        </div>
      </div>

      {!isAdmin && !user ? (
        <div className="card-3d mx-auto max-w-md rounded-2xl p-7 text-center">
          <FlaskConical className="mx-auto mb-3 h-10 w-10 text-[#0f7b7b]/60 dark:text-[#5ccbc6]/60" />
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            {t('labsSignInPromptTitle')}
          </h2>
          <p className="mt-1.5 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            {t('labsSignInPromptDesc')}
          </p>
          <button
            type="button"
            onClick={() => onSignIn()}
            className="btn-3d-teal mt-5 w-full rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            {t('signIn')}
          </button>
        </div>
      ) : consultedLoading && !isAdmin ? (
        <div className="card-3d rounded-2xl p-8">
          <div className="h-5 w-48 animate-pulse rounded bg-[#e6f0f0] dark:bg-[#1f3436]" />
          <div className="mt-3 h-20 w-full animate-pulse rounded bg-[#edf4f4] dark:bg-[#192b2d]" />
        </div>
      ) : (
        <>
          {!isAdmin && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#0a5c5c] dark:text-[#5ccbc6]">
              <Stethoscope className="h-4 w-4 shrink-0" />
              <span>{t('consultedDoctorsNote')}</span>
            </div>
          )}

          {activeLabs.length > 1 && (
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchLabs')}
              className="input-3d w-full max-w-md rounded-xl px-4 py-2.5 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
            />
          )}

          {activeLabs.length === 0 ? (
            <div className="card-3d rounded-2xl p-8 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
              <FlaskConical className="mx-auto mb-3 h-10 w-10 text-[#0f7b7b]/50 dark:text-[#5ccbc6]/50" />
              <p className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                {isAdmin ? t('noLabsAvailable') : t('noConsultedLabsTitle')}
              </p>
              <p className="mt-1 text-xs">
                {isAdmin ? t('adminLabsOnlyNote') : t('noConsultedLabsDesc')}
              </p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setMode('admin')}
                  className="btn-3d-teal mt-4 rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  {t('manageLabsAdmin')}
                </button>
              )}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {activeLabs.map((lab) => {
                // Patients only see their consulted doctor(s) that tie them to this lab
                const visibleTiedIds = isAdmin
                  ? lab.tiedClinicIds
                  : lab.tiedClinicIds.filter((cid) => consultedClinicIds.has(cid));
                const tied = visibleTiedIds
                  .map((cid) => clinics.find((c) => c.id === cid))
                  .filter((c): c is Clinic => Boolean(c));

                return (
                  <article
                    key={lab.id}
                    className="card-3d card-3d-interactive flex min-w-0 flex-col justify-between rounded-2xl p-4 sm:p-5"
                  >
                    <div>
                      <div className="flex items-start gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f7b7b] to-[#0a5c5c] text-white shadow-md dark:from-[#3cb6b0] dark:to-[#1e7570] dark:text-[#071415]">
                          <FlaskConical className="h-6 w-6" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="truncate text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
                            {lab.name}
                          </h2>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs tabular-nums text-[#566d6f] dark:text-[#8ea8aa]">
                            <Clock className="h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                            <span>{formatTime12Hour(lab.timings)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 space-y-1.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                        {(lab.address || lab.city) && (
                          <div className="flex items-start gap-1.5">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                            <span>{[lab.address, lab.city].filter(Boolean).join(', ')}</span>
                          </div>
                        )}
                        {lab.phone && (
                          <div className="flex items-center gap-1.5 tabular-nums">
                            <Phone className="h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                            <span className="font-mono">{lab.phone}</span>
                          </div>
                        )}
                        {lab.services && (
                          <div className="pt-1 text-xs leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
                            <strong>{t('servicesOffered')}:</strong> {lab.services}
                          </div>
                        )}
                      </div>

                      <div className="mt-3 border-t border-[#e8f0f0] pt-3 dark:border-[#1e3133]">
                        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#0a5c5c] dark:text-[#5ccbc6]">
                          <Stethoscope className="h-3.5 w-3.5 shrink-0" />
                          <span>{t('tiedDoctors')}</span>
                        </div>
                        {tied.length === 0 ? (
                          <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                            {t('noTiedDoctors')}
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {tied.map((c) => (
                              <span
                                key={c.id}
                                className="rounded-lg border border-[#0f7b7b]/25 bg-[#e6f4f3]/80 px-2 py-0.5 text-[11px] font-semibold text-[#0a5c5c] dark:border-[#3cb6b0]/30 dark:bg-[#173638] dark:text-[#5ccbc6]"
                              >
                                {c.doctor}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {isAdmin || staffLabs.some((sl) => sl.id === lab.id) ? (
                      <div className="mt-4 flex items-center justify-end gap-2 border-t border-[#edf3f3] pt-3 dark:border-[#1e3133]">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStaffLabId(lab.id);
                            setMode('staff');
                          }}
                          className="btn-3d-teal rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                        >
                          {t('labStaffPortal')}
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <AdminContactCard audience="lab" onToast={onToast} />

      <LabReportModal
        report={viewingReport}
        clinics={clinics}
        onClose={() => setViewingReport(null)}
      />
    </div>
  );
};
