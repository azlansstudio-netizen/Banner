import React, { useState } from 'react';
import { CheckCircle2, Clock, Eye, EyeOff, KeyRound, Plus, Trash2, Upload } from 'lucide-react';
import { ClinicDoctor, StaffMember } from '../../types';
import { authEmailToDisplay } from '../../lib/firebase';
import { compressDoctorPhoto } from '../../lib/imageUpload';
import { formatTime12Hour, uid } from '../../lib/storage';
import { DoctorAvatar } from './DoctorAvatar';

export interface DoctorLoginDraft {
  mobile: string;
  pin: string;
}

interface AdditionalDoctorsEditorProps {
  doctors: ClinicDoctor[];
  onChange: (next: ClinicDoctor[]) => void;
  onToast: (msg: string) => void;
  maxExtra?: number;
  helperText?: string;
  emptyText?: string;
  existingStaff?: StaffMember[];
  loginDrafts?: Record<string, DoctorLoginDraft>;
  onLoginDraftChange?: (docId: string, patch: Partial<DoctorLoginDraft>) => void;
}

export const AdditionalDoctorsEditor: React.FC<AdditionalDoctorsEditorProps> = ({
  doctors,
  onChange,
  onToast,
  maxExtra = 10,
  helperText = 'Add extra doctors sharing this clinic. Each doctor gets their own photo, separate timings, and separate token queue.',
  emptyText = 'Single-doctor clinic right now. Click "Add doctor" to enable multi-doctor booking.',
  existingStaff = [],
  loginDrafts,
  onLoginDraftChange,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [visiblePins, setVisiblePins] = useState<Record<string, boolean>>({});

  const findExistingDoctorLogin = (name: string): StaffMember | undefined => {
    const target = name.trim().toLowerCase();
    if (!target) return undefined;
    return existingStaff.find(
      (s) => s.role === 'doctor' && s.name.trim().toLowerCase() === target
    );
  };

  const updateDoc = (id: string, patch: Partial<ClinicDoctor>) => {
    onChange(doctors.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handlePhotoSelect = async (docId: string, file: File) => {
    setBusyId(docId);
    try {
      const compressed = await compressDoctorPhoto(file, {
        maxDim: 280,
        maxBytes: 60_000,
      });
      updateDoc(docId, { doctorImage: compressed.dataUrl });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to process doctor photo');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-4 dark:border-[#24393b] dark:bg-[#0e1718]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
            Additional doctors in this clinic (optional)
          </div>
          <p className="mt-0.5 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">{helperText}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (doctors.length >= maxExtra) {
              onToast(`You can add up to ${maxExtra} additional doctors per clinic.`);
              return;
            }
            onChange([
              ...doctors,
              {
                id: `d${uid().toLowerCase()}`,
                name: '',
                spec: '',
                doctorImage: '',
                morning: '',
                afternoon: '',
                evening: '',
              },
            ]);
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[#0f7b7b] px-3 py-1.5 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#173638]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add doctor
        </button>
      </div>

      {doctors.length === 0 ? (
        <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {doctors.map((docItem, idx) => {
            const isUploading = busyId === docItem.id;
            const inputId = `extra-doc-photo-${docItem.id}`;
            return (
              <div
                key={docItem.id}
                className="space-y-3 rounded-xl border border-[#d6e4e4] bg-white p-3.5 dark:border-[#294043] dark:bg-[#142224]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <DoctorAvatar
                      name={docItem.name || `Dr ${idx + 2}`}
                      image={docItem.doctorImage}
                      sizeClass="h-12 w-12 shrink-0"
                    />
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                        Doctor {idx + 2}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          id={inputId}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) handlePhotoSelect(docItem.id, file);
                          }}
                        />
                        <label
                          htmlFor={inputId}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#0f7b7b]/70 px-2.5 py-1 text-[11px] font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0]/70 dark:text-[#5ccbc6] dark:hover:bg-[#173638] ${
                            isUploading ? 'pointer-events-none opacity-60' : ''
                          }`}
                        >
                          <Upload className="h-3 w-3" />
                          {isUploading
                            ? 'Optimizing…'
                            : docItem.doctorImage
                              ? 'Change photo'
                              : 'Upload photo'}
                        </label>
                        {docItem.doctorImage && (
                          <button
                            type="button"
                            onClick={() => updateDoc(docItem.id, { doctorImage: '' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#c0392b]/40 px-2 py-1 text-[11px] font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                            title="Remove photo"
                          >
                            Remove photo
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChange(doctors.filter((x) => x.id !== docItem.id))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#c0392b]/50 px-2.5 py-1.5 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                    aria-label={`Remove doctor ${idx + 2}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Doctor name *
                    </label>
                    <input
                      type="text"
                      placeholder={`e.g. Dr. Meera Rao`}
                      value={docItem.name}
                      onChange={(e) => updateDoc(docItem.id, { name: e.target.value })}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Speciality
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Pediatrician (MBBS, DCH)"
                      value={docItem.spec}
                      onChange={(e) => updateDoc(docItem.id, { spec: e.target.value })}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]">
                      <Clock className="h-3 w-3" />
                      Separate timings (optional · 12-hour format)
                    </span>
                    <span className="text-[10px] text-[#566d6f] dark:text-[#8ea8aa]">
                      Leave all 3 blank to use clinic timings
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      placeholder="Morning (e.g. 9:30 AM – 12:30 PM)"
                      value={docItem.morning || ''}
                      onChange={(e) => updateDoc(docItem.id, { morning: e.target.value })}
                      onBlur={(e) => {
                        const fmt = formatTime12Hour(e.target.value);
                        if (fmt !== (docItem.morning || '')) updateDoc(docItem.id, { morning: fmt });
                      }}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-2.5 py-1.5 text-xs tabular-nums text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                    <input
                      type="text"
                      placeholder="Afternoon (e.g. 2:00 PM – 4:00 PM)"
                      value={docItem.afternoon || ''}
                      onChange={(e) => updateDoc(docItem.id, { afternoon: e.target.value })}
                      onBlur={(e) => {
                        const fmt = formatTime12Hour(e.target.value);
                        if (fmt !== (docItem.afternoon || ''))
                          updateDoc(docItem.id, { afternoon: fmt });
                      }}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-2.5 py-1.5 text-xs tabular-nums text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                    <input
                      type="text"
                      placeholder="Evening (e.g. 6:00 PM – 8:30 PM)"
                      value={docItem.evening || ''}
                      onChange={(e) => updateDoc(docItem.id, { evening: e.target.value })}
                      onBlur={(e) => {
                        const fmt = formatTime12Hour(e.target.value);
                        if (fmt !== (docItem.evening || '')) updateDoc(docItem.id, { evening: fmt });
                      }}
                      className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-2.5 py-1.5 text-xs tabular-nums text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                  </div>
                </div>

                {onLoginDraftChange && (() => {
                  const draft = loginDrafts?.[docItem.id] || { mobile: '', pin: '' };
                  const showPin = Boolean(visiblePins[docItem.id]);
                  const existing = findExistingDoctorLogin(docItem.name);
                  const existingDisplay = existing ? authEmailToDisplay(existing.email) : '';
                  return (
                    <div className="rounded-lg border border-[#cfe5e4] bg-[#f3faf9] p-3 dark:border-[#244446] dark:bg-[#0d1c1e]">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]">
                          <KeyRound className="h-3 w-3" />
                          Doctor login (mobile number &amp; 4-digit PIN)
                        </span>
                        {existingDisplay ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#dff5ea] px-2 py-0.5 text-[10px] font-semibold text-[#166534] dark:bg-[#173a29] dark:text-[#7ee2a8]">
                            <CheckCircle2 className="h-3 w-3" />
                            Login active: {existingDisplay}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#566d6f] dark:text-[#8ea8aa]">
                            Optional · kept private (not shown to patients)
                          </span>
                        )}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[10px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                            {existingDisplay ? 'New / reset mobile number' : 'Mobile number (10 digits)'}
                          </label>
                          <input
                            type="tel"
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder={existingDisplay || '10-digit mobile number'}
                            value={draft.mobile}
                            onChange={(e) =>
                              onLoginDraftChange(docItem.id, {
                                mobile: e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 14),
                              })
                            }
                            className="w-full rounded-lg border border-[#d6e4e4] bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                            {existingDisplay ? 'New 4-digit PIN (blank to keep)' : '4-digit login PIN'}
                          </label>
                          <div className="relative">
                            <input
                              type={showPin ? 'text' : 'password'}
                              inputMode="numeric"
                              autoComplete="new-password"
                              maxLength={4}
                              placeholder="e.g. 4821"
                              value={draft.pin}
                              onChange={(e) =>
                                onLoginDraftChange(docItem.id, {
                                  pin: e.target.value.replace(/\D/g, '').slice(0, 4),
                                })
                              }
                              className="w-full rounded-lg border border-[#d6e4e4] bg-white py-1.5 pr-8 pl-2.5 font-mono text-xs tracking-widest tabular-nums text-[#12292b] placeholder:tracking-normal placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                            />
                            <button
                              type="button"
                              aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                              onClick={() =>
                                setVisiblePins((prev) => ({ ...prev, [docItem.id]: !prev[docItem.id] }))
                              }
                              className="absolute top-1/2 right-2 -translate-y-1/2 text-[#566d6f] hover:text-[#12292b] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]"
                            >
                              {showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
