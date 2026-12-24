import React, { useEffect, useMemo, useState } from 'react';
import { Check, FlaskConical, Plus, Search, Send, User } from 'lucide-react';
import {
  Clinic,
  ClinicDatabase,
  ClinicLabTest,
  Lab,
  LAB_CATEGORIES,
  PatientSummary,
} from '../../types';
import { patientsForClinic } from '../../lib/storage';
import { addClinicLabTestCloud, createLabOrderCloud } from '../../lib/firestoreApi';
import { useLanguage } from '../../lib/i18n';
import { Modal } from '../ui/Modal';

export interface SendLabTestContext {
  labId?: string;
  patient?: {
    name: string;
    phone: string;
    age?: string | number;
    gender?: string;
    ownerUid?: string;
  };
}

interface SendLabTestModalProps {
  open: boolean;
  context: SendLabTestContext | null;
  clinic: Clinic;
  db: ClinicDatabase;
  tiedLabs: Lab[];
  labTests: ClinicLabTest[];
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const SendLabTestModal: React.FC<SendLabTestModalProps> = ({
  open,
  context,
  clinic,
  db,
  tiedLabs,
  labTests,
  onClose,
  onToast,
}) => {
  const { t } = useLanguage();
  const patients: PatientSummary[] = useMemo(
    () => patientsForClinic(db, clinic.id),
    [db, clinic.id]
  );

  const [selectedLabId, setSelectedLabId] = useState('');
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPhone, setSelectedPhone] = useState('');
  const [selectedTests, setSelectedTests] = useState<string[]>([]);
  const [customTest, setCustomTest] = useState('');
  const [saveCustomToClinic, setSaveCustomToClinic] = useState(true);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const defaultLab =
      context?.labId && tiedLabs.some((l) => l.id === context.labId)
        ? context.labId
        : tiedLabs[0]?.id || '';
    setSelectedLabId(defaultLab);
    setPatientSearch('');
    setSelectedPhone(context?.patient?.phone || patients[0]?.phone || '');
    setSelectedTests([]);
    setCustomTest('');
    setSaveCustomToClinic(true);
    setNotes('');
  }, [open, context, tiedLabs, patients]);

  const filteredPatients = useMemo(() => {
    const q = patientSearch.toLowerCase().trim();
    if (!q) return patients;
    return patients.filter(
      (p) => p.name.toLowerCase().includes(q) || p.phone.includes(q)
    );
  }, [patients, patientSearch]);

  const activePatient = useMemo(() => {
    if (context?.patient && context.patient.phone === selectedPhone) {
      const matched = patients.find((p) => p.phone === selectedPhone);
      return {
        name: context.patient.name,
        phone: context.patient.phone,
        age: Number(context.patient.age ?? matched?.age ?? 0) || 0,
        gender: String(context.patient.gender ?? matched?.gender ?? ''),
        ownerUid: context.patient.ownerUid || '',
      };
    }
    const p = patients.find((item) => item.phone === selectedPhone);
    if (!p) return null;
    const matchedToken = db.tokens.find(
      (tok) => tok.clinic === clinic.id && tok.phone === p.phone && tok.ownerUid
    );
    return {
      name: p.name,
      phone: p.phone,
      age: Number(p.age) || 0,
      gender: String(p.gender || ''),
      ownerUid: matchedToken?.ownerUid || '',
    };
  }, [context, selectedPhone, patients, db.tokens, clinic.id]);

  const toggleTest = (name: string) => {
    setSelectedTests((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleAddCustomTest = async () => {
    const trimmed = customTest.trim();
    if (!trimmed) return;
    if (!selectedTests.includes(trimmed)) {
      setSelectedTests((prev) => [...prev, trimmed]);
    }
    const existsInClinic = labTests.some(
      (item) => item.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (saveCustomToClinic && !existsInClinic) {
      try {
        await addClinicLabTestCloud(clinic.id, {
          name: trimmed,
          category: LAB_CATEGORIES[0],
          notes: '',
        });
        onToast(`Added “${trimmed}” to clinic lab tests`);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Could not save test preset');
      }
    }
    setCustomTest('');
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const lab = tiedLabs.find((l) => l.id === selectedLabId);
    if (!lab) {
      onToast('No tied-up lab selected');
      return;
    }
    if (!activePatient || !/^\d{10}$/.test(activePatient.phone)) {
      onToast('Select a valid patient profile');
      return;
    }
    const finalTests = customTest.trim()
      ? Array.from(new Set([...selectedTests, customTest.trim()]))
      : selectedTests;

    if (finalTests.length === 0) {
      onToast('Select at least one lab test');
      return;
    }

    setBusy(true);
    try {
      const trimmedCustom = customTest.trim();
      if (
        trimmedCustom &&
        saveCustomToClinic &&
        !labTests.some((item) => item.name.toLowerCase() === trimmedCustom.toLowerCase())
      ) {
        await addClinicLabTestCloud(clinic.id, {
          name: trimmedCustom,
          category: LAB_CATEGORIES[0],
          notes: '',
        });
      }

      await createLabOrderCloud({
        clinicId: clinic.id,
        clinicName: clinic.name,
        doctorName: clinic.doctor,
        labId: lab.id,
        labName: lab.name,
        patientUid: activePatient.ownerUid,
        patientName: activePatient.name,
        patientPhone: activePatient.phone,
        patientAge: activePatient.age,
        patientGender: activePatient.gender,
        tests: finalTests,
        notes,
      });

      onToast(`Lab test request sent to ${lab.name} for ${activePatient.name}`);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send lab test request');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={t('sendLabTestTitle')}
      subtitle={t('sendLabTestDesc')}
      maxWidthClass="max-w-2xl"
    >
      {tiedLabs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#c6dada] bg-[#f7fbfb] p-6 text-center text-sm text-[#566d6f] dark:border-[#2a4547] dark:bg-[#0e1718] dark:text-[#8ea8aa]">
          <FlaskConical className="mx-auto mb-2 h-8 w-8 text-[#0f7b7b]/50 dark:text-[#5ccbc6]/50" />
          <p>{t('noTiedLabsForDoctor')}</p>
        </div>
      ) : (
        <form onSubmit={handleSend} className="space-y-4">
          {/* Patient Profile Selector */}
          <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-3.5 dark:border-[#24393b] dark:bg-[#0e1718]">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
              <User className="h-3.5 w-3.5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
              {t('selectPatientProfile')} *
            </label>
            {patients.length > 5 && (
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8aa0a2]" />
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Search patient name or mobile…"
                  className="input-3d w-full rounded-xl py-1.5 pl-8 pr-3 text-xs text-[#12292b] dark:text-[#e6f1f1]"
                />
              </div>
            )}
            <select
              value={selectedPhone}
              onChange={(e) => setSelectedPhone(e.target.value)}
              className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
            >
              {context?.patient &&
                !patients.some((p) => p.phone === context.patient?.phone) && (
                  <option value={context.patient.phone}>
                    {context.patient.name} · {context.patient.phone}
                    {context.patient.age ? ` · ${context.patient.age} y` : ''}
                  </option>
                )}
              {filteredPatients.map((p) => (
                <option key={p.phone} value={p.phone}>
                  {p.name} · {p.phone}
                  {p.age ? ` · ${p.age} y` : ''}
                  {p.gender ? ` ${p.gender}` : ''}
                </option>
              ))}
            </select>
            {activePatient && (
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                <span className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                  {activePatient.name}
                </span>
                <span className="font-mono tabular-nums">{activePatient.phone}</span>
                {activePatient.age > 0 && <span>{activePatient.age} y</span>}
                {activePatient.gender && <span>{activePatient.gender}</span>}
              </div>
            )}
          </div>

          {/* Tied-up Lab Selector */}
          <div>
            <label className="mb-1.5 block text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('selectTiedLab')} *
            </label>
            <select
              value={selectedLabId}
              onChange={(e) => setSelectedLabId(e.target.value)}
              className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
            >
              {tiedLabs.map((lab) => (
                <option key={lab.id} value={lab.id}>
                  {lab.name}
                  {lab.address || lab.city
                    ? ` — ${[lab.address, lab.city].filter(Boolean).join(', ')}`
                    : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Pre-recorded clinic tests */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                {t('preRecordedTestsTitle')} *
              </label>
              <span className="text-xs font-semibold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                {selectedTests.length} selected
              </span>
            </div>

            {labTests.length === 0 ? (
              <p className="mb-2 rounded-xl border border-dashed border-[#c6dada] bg-[#f7fbfb] px-3 py-2.5 text-xs text-[#566d6f] dark:border-[#2a4547] dark:bg-[#0e1718] dark:text-[#8ea8aa]">
                {t('noTestPresetsYet')}
              </p>
            ) : (
              <div className="mb-2.5 flex max-h-44 flex-wrap gap-2 overflow-y-auto rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-3 dark:border-[#24393b] dark:bg-[#0e1718]">
                {labTests.map((item) => {
                  const active = selectedTests.includes(item.name);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleTest(item.name)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? 'btn-3d-teal'
                          : 'btn-3d-surface text-[#244244] dark:text-[#cde0e1]'
                      }`}
                      title={item.notes || item.category}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      <span>{item.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Custom / quick add test */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={customTest}
                onChange={(e) => setCustomTest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTest();
                  }
                }}
                placeholder={t('customTestPlaceholder')}
                className="input-3d min-w-[200px] flex-1 rounded-xl px-3 py-2 text-xs text-[#12292b] dark:text-[#e6f1f1]"
              />
              <button
                type="button"
                onClick={handleAddCustomTest}
                className="btn-3d-surface inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-[#0f7b7b] dark:text-[#5ccbc6]"
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addTestPreset')}
              </button>
            </div>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              <input
                type="checkbox"
                checked={saveCustomToClinic}
                onChange={(e) => setSaveCustomToClinic(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#0f7b7b]"
              />
              {t('saveToClinicList')}
            </label>

            {selectedTests.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {selectedTests.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleTest(name)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#e6f4f3] px-2.5 py-1 text-xs font-semibold text-[#0a5c5c] hover:bg-[#d5eceb] dark:bg-[#193031] dark:text-[#8ad9d5]"
                    title="Click to remove"
                  >
                    {name} ×
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="mb-1 block text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('doctorNotesLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Fasting sample preferred, urgent report needed"
              className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="btn-3d-teal inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {busy ? t('sendingBtn') : t('sendToLabBtn')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="btn-3d-surface rounded-xl px-4 py-2.5 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};
