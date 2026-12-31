import React, { useRef, useState } from 'react';
import { Download, Eye, EyeOff, Plus, Trash2, Upload } from 'lucide-react';
import {
  Clinic,
  ClinicDatabase,
  ClinicDoctor,
  DEFAULT_WORKING_DAYS,
  ROLE_NAME,
  StaffMember,
  StaffRole,
  WEEKDAY_LABELS,
} from '../../types';
import {
  exportDatabaseJson,
  formatTime12Hour,
  formatWorkingDays,
  normalizeWorkingDays,
  sanitizeClinicDoctors,
  uid,
} from '../../lib/storage';
import { compressDoctorPhoto } from '../../lib/imageUpload';
import { authEmailToDisplay, isFourDigitPin, resolveAccountIdentifier } from '../../lib/firebase';
import { isValidUpiId, normalizeUpiId } from '../../lib/upi';
import { DoctorAvatar } from '../ui/DoctorAvatar';
import { Modal } from '../ui/Modal';

interface StaffTabProps {
  clinic: Clinic;
  currentStaff: StaffMember;
  onAddStaff: (name: string, email: string, role: StaffRole, pin: string) => Promise<void>;
  onRemoveStaff: (staff: StaffMember) => Promise<void>;
  onToast: (msg: string) => void;
}

export const StaffTab: React.FC<StaffTabProps> = ({
  clinic,
  currentStaff,
  onAddStaff,
  onRemoveStaff,
  onToast,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [role, setRole] = useState<StaffRole>('rec1');
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<StaffMember | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onToast('Enter a name');
    const resolved = resolveAccountIdentifier(email);
    if (!resolved) {
      return onToast('Enter a valid 10-digit mobile number');
    }
    if (!isFourDigitPin(pin)) {
      return onToast('Enter a 4-digit numeric login PIN password');
    }
    setBusy(true);
    try {
      await onAddStaff(name.trim(), resolved.authEmail, role, pin.trim());
      onToast(`${name.trim()} added — can now sign in with mobile & 4-digit PIN`);
      setName('');
      setEmail('');
      setPin('');
      setShowPin(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add staff');
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    if (
      removeTarget.role === 'doctor' &&
      clinic.staff.filter((s) => s.role === 'doctor').length < 2
    ) {
      setRemoveTarget(null);
      return onToast('Keep at least one doctor');
    }
    try {
      await onRemoveStaff(removeTarget);
      onToast('Staff member removed');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove staff');
    } finally {
      setRemoveTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
        <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
          Staff ({clinic.staff.length})
        </h2>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                <th className="py-2 pr-3 font-medium">Name</th>
                <th className="py-2 pr-3 font-medium">Mobile / ID</th>
                <th className="py-2 pr-3 font-medium">Role</th>
                <th className="py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {clinic.staff.map((s) => (
                <tr
                  key={s.id}
                  className="border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133]"
                >
                  <td className="py-3 pr-3 font-medium text-[#12292b] dark:text-[#e6f1f1]">
                    {s.name}
                    {s.id === currentStaff.id && (
                      <span className="ml-2 text-xs font-normal text-[#0f7b7b] dark:text-[#5ccbc6]">
                        you
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                    {authEmailToDisplay(s.email) || '—'}
                  </td>
                  <td className="py-3 pr-3 text-[#395254] dark:text-[#b6cbcd]">
                    {ROLE_NAME[s.role]}
                  </td>
                  <td className="py-3 text-right">
                    {s.id !== currentStaff.id && (
                      <button
                        type="button"
                        onClick={() => setRemoveTarget(s)}
                        className="rounded-md border border-[#c0392b]/60 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[#566d6f] dark:text-[#8ea8aa]">
          <strong className="text-[#12292b] dark:text-[#e6f1f1]">Doctor:</strong> full access (queue, stock, consultations, history, payments, staff, settings).{' '}
          <strong className="text-[#12292b] dark:text-[#e6f1f1]">Receptionist 1–3:</strong> queue, walk-ins, add new medicines, no-shows, and treatment entry (no payments).{' '}
          <strong className="text-[#12292b] dark:text-[#e6f1f1]">Cashier:</strong> Payments tab only. Staff sign in immediately using the mobile number and 4-digit PIN assigned below.
        </p>
      </div>

      <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
        <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">Add staff member</h2>
        <form onSubmit={handleAdd} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Name
              </label>
              <input
                type="text"
                autoComplete="off"
                placeholder="Staff full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Mobile number
              </label>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="off"
                placeholder="10-digit mobile number"
                value={email}
                onChange={(e) => setEmail(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 14))}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                4-digit login PIN
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={4}
                  placeholder="e.g. 4821"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] py-2 pr-9 pl-3 font-mono text-sm tracking-widest tabular-nums text-[#12292b] placeholder:tracking-normal placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                />
                <button
                  type="button"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#566d6f] hover:text-[#12292b] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]"
                >
                  {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              >
                <option value="rec1">Receptionist 1</option>
                <option value="rec2">Receptionist 2</option>
                <option value="rec3">Receptionist 3</option>
                <option value="cashier">Cashier</option>
                <option value="doctor">Doctor</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#0f7b7b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0a5c5c] disabled:opacity-60 dark:bg-[#2fa59f] dark:text-[#081213]"
          >
            {busy ? 'Adding…' : 'Add staff'}
          </button>
        </form>
      </div>

      <Modal
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        title={`Remove ${removeTarget?.name || ''}?`}
        maxWidthClass="max-w-sm"
      >
        <p className="text-sm text-[#395254] dark:text-[#b6cbcd]">
          Their access to this clinic panel will be revoked immediately.
        </p>
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={confirmRemove}
            className="rounded-lg bg-[#c0392b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#a53024]"
          >
            Remove
          </button>
          <button
            type="button"
            onClick={() => setRemoveTarget(null)}
            className="rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#395254] dark:border-[#294043] dark:text-[#b6cbcd]"
          >
            Keep
          </button>
        </div>
      </Modal>
    </div>
  );
};

interface SettingsTabProps {
  db: ClinicDatabase;
  clinic: Clinic;
  onUpdateClinic: (patch: {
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
  }) => Promise<void>;
  onToast: (msg: string) => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  db,
  clinic,
  onUpdateClinic,
  onToast,
}) => {
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState({
    name: clinic.name,
    doctor: clinic.doctor,
    spec: clinic.spec,
    city: clinic.city,
    address: clinic.address,
    phone: clinic.phone,
    fee: String(clinic.fee),
    max: String(clinic.max),
    morning: formatTime12Hour(clinic.morning),
    afternoon: formatTime12Hour(clinic.afternoon || ''),
    evening: formatTime12Hour(clinic.evening),
    repeatDays: String(typeof clinic.repeatDays === 'number' ? clinic.repeatDays : 7),
    repeatFee: String(typeof clinic.repeatFee === 'number' ? clinic.repeatFee : 0),
    upiId: clinic.upiId || '',
    doctorImage: clinic.doctorImage || '',
  });
  const [workingDays, setWorkingDays] = useState<number[]>(
    Array.isArray(clinic.workingDays) && clinic.workingDays.length > 0
      ? normalizeWorkingDays(clinic.workingDays)
      : [...DEFAULT_WORKING_DAYS]
  );
  const [extraDoctors, setExtraDoctors] = useState<ClinicDoctor[]>(() =>
    sanitizeClinicDoctors(clinic.doctors).filter((d) => d.id !== 'primary')
  );
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const handlePhotoUpload = async (file: File) => {
    setPhotoBusy(true);
    try {
      const compressed = await compressDoctorPhoto(file);
      setForm((prev) => ({ ...prev, doctorImage: compressed.dataUrl }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to process photo');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return onToast('Clinic name is required');
    const cleanUpi = normalizeUpiId(form.upiId);
    if (cleanUpi && !isValidUpiId(cleanUpi)) {
      return onToast('Enter a valid UPI ID (e.g. drsharma@okaxis) or leave it blank.');
    }
    setSaving(true);
    try {
      await onUpdateClinic({
        name: form.name.trim(),
        doctor: form.doctor.trim(),
        spec: form.spec.trim(),
        city: form.city.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        fee: Math.max(0, Number(form.fee) || 0),
        max: Math.max(1, Number(form.max) || 1),
        morning: formatTime12Hour(form.morning.trim()),
        afternoon: formatTime12Hour(form.afternoon.trim()),
        evening: formatTime12Hour(form.evening.trim()),
        workingDays: normalizeWorkingDays(workingDays),
        upiId: cleanUpi,
        repeatDays: Math.max(0, Math.min(365, Math.round(Number(form.repeatDays) || 0))),
        repeatFee: Math.max(0, Math.min(100000, Math.round(Number(form.repeatFee) || 0))),
        doctorImage: form.doctorImage,
        doctors: sanitizeClinicDoctors(extraDoctors.filter((d) => d.id !== 'primary')),
      });
      setExtraDoctors((prev) => sanitizeClinicDoctors(prev.filter((d) => d.id !== 'primary')));
      setForm((prev) => ({ ...prev, upiId: cleanUpi }));
      onToast('Clinic settings saved to cloud');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save settings');
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof form, label: string, type = 'text') => (
    <div>
      <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
        {label}
      </label>
      <input
        type={type}
        value={form[key]}
        onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
        className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] tabular-nums dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
      />
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
        <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">Clinic settings</h2>
        <form onSubmit={handleSave} className="mt-4 space-y-5">
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-[#c6dada] bg-[#f7fbfb] p-4 dark:border-[#2a4547] dark:bg-[#0e1718]">
            <DoctorAvatar
              name={form.doctor || 'Doctor'}
              image={form.doctorImage}
              sizeClass="h-16 w-16"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                Doctor photo
              </div>
              <p className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                Shown on the clinic directory and patient booking page.
              </p>
            </div>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handlePhotoUpload(file);
              }}
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#0f7b7b] px-3 py-1.5 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] disabled:opacity-60 dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#173638]"
              >
                <Upload className="h-3.5 w-3.5" />
                {photoBusy ? 'Optimizing…' : form.doctorImage ? 'Change photo' : 'Upload photo'}
              </button>
              {form.doctorImage && (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, doctorImage: '' }))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#c0392b]/50 px-2.5 py-1.5 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                  title="Remove doctor photo"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {field('name', 'Clinic name')}
            {field('doctor', 'Doctor name')}
            {field('spec', 'Speciality')}
            {field('city', 'City')}
            {field('address', 'Address')}
            {field('phone', 'Clinic phone', 'tel')}
            {field('fee', 'Consultation fee (₹)', 'number')}
            {field('max', 'Tokens per session', 'number')}
            {field('morning', 'Morning timing')}
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Afternoon timing (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. 1:30 PM – 4:30 PM"
                value={form.afternoon}
                onChange={(e) => setForm((prev) => ({ ...prev, afternoon: e.target.value }))}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] tabular-nums placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            {field('evening', 'Evening timing')}
            <div className="sm:col-span-2 lg:col-span-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  Working days
                </label>
                <span className="text-[11px] font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]">
                  {formatWorkingDays(workingDays)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_LABELS.map(({ day, short, label }) => {
                  const active = workingDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={active}
                      aria-label={label}
                      onClick={() => {
                        setWorkingDays((prev) => {
                          const exists = prev.includes(day);
                          if (exists && prev.length === 1) return prev;
                          const next = exists
                            ? prev.filter((d) => d !== day)
                            : [...prev, day];
                          return normalizeWorkingDays(next);
                        });
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#0f7b7b] bg-[#0f7b7b] text-white dark:border-[#2fa59f] dark:bg-[#2fa59f] dark:text-[#081213]'
                          : 'border-[#d6e4e4] bg-[#f7fbfb] text-[#566d6f] hover:border-[#0f7b7b]/50 hover:text-[#0f7b7b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#8ea8aa]'
                      }`}
                    >
                      {short}
                    </button>
                  );
                })}
              </div>
            </div>
            {field('repeatDays', 'Repeat token tenure (working days, 0 = off)', 'number')}
            {field('repeatFee', 'Repeat token fee (₹, 0 = free)', 'number')}
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]">
                Doctor UPI ID for patient token payments (optional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={form.upiId}
                onChange={(e) => setForm((prev) => ({ ...prev, upiId: e.target.value }))}
                placeholder="e.g. drsharma@okaxis or 9800000001@ybl"
                className="w-full rounded-lg border border-[#b8dbd9] bg-[#f4fbfa] px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#264b4e] dark:bg-[#0d1f21] dark:text-[#e6f1f1]"
              />
              <p className="mt-1 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                Patients pay online directly to this UPI ID via QR code or UPI app when booking a token.
              </p>
            </div>
            <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-4 dark:border-[#24393b] dark:bg-[#0e1718]">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                    Additional doctors in this clinic (optional)
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                    Each doctor gets their own separate token queue number per date &amp; session. The lead doctor above is always included.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setExtraDoctors((prev) =>
                      prev.length >= 19
                        ? prev
                        : [...prev, { id: `d${uid().toLowerCase()}`, name: '', spec: '' }]
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#0f7b7b] px-3 py-1.5 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#173638]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add doctor
                </button>
              </div>
              {extraDoctors.length === 0 ? (
                <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                  Single-doctor clinic right now. Click &quot;Add doctor&quot; to enable multi-doctor booking.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {extraDoctors.map((docItem, idx) => (
                    <div
                      key={docItem.id}
                      className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_auto]"
                    >
                      <input
                        type="text"
                        placeholder={`Doctor ${idx + 2} name (e.g. Dr. Meera Rao)`}
                        value={docItem.name}
                        onChange={(e) =>
                          setExtraDoctors((prev) =>
                            prev.map((x) =>
                              x.id === docItem.id ? { ...x, name: e.target.value } : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                      />
                      <input
                        type="text"
                        placeholder="Speciality (e.g. Dentist, Pediatrician)"
                        value={docItem.spec}
                        onChange={(e) =>
                          setExtraDoctors((prev) =>
                            prev.map((x) =>
                              x.id === docItem.id ? { ...x, spec: e.target.value } : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExtraDoctors((prev) => prev.filter((x) => x.id !== docItem.id))
                        }
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#c0392b]/50 text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                        aria-label={`Remove doctor ${idx + 2}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || photoBusy}
            className="rounded-lg bg-[#0f7b7b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0a5c5c] disabled:opacity-60 dark:bg-[#2fa59f] dark:text-[#081213]"
          >
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        </form>
      </div>

      <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
        <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">Export snapshot</h2>
        <p className="mt-1 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
          Your data is stored securely in Cloud Firestore and synced in real time across devices. Download a JSON snapshot anytime for archival reporting.
        </p>
        <button
          type="button"
          onClick={() => {
            exportDatabaseJson(db);
            onToast('Snapshot downloaded');
          }}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#12292b] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#e6f1f1] dark:hover:bg-[#1c2e30]"
        >
          <Download className="h-4 w-4" />
          Download JSON snapshot
        </button>
      </div>
    </div>
  );
};
