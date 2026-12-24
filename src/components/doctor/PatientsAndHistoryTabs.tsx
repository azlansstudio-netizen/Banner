import React, { useMemo, useState } from 'react';
import { FlaskConical, Plus } from 'lucide-react';
import { Clinic, ClinicDatabase, PatientSummary, SESS_NAME } from '../../types';
import { historyOfPatient, patientsForClinic, today } from '../../lib/storage';
import { HistoryList, HistoryRecordCard } from '../HistoryList';
import { Modal } from '../ui/Modal';
import { RecordDraftContext } from '../modals/RecordFormModal';

interface PatientsTabProps {
  db: ClinicDatabase;
  clinic: Clinic;
  onAddRecord: (draft: RecordDraftContext) => void;
  onSendLabTest?: (patient: PatientSummary) => void;
}

export const PatientsTab: React.FC<PatientsTabProps> = ({
  db,
  clinic,
  onAddRecord,
  onSendLabTest,
}) => {
  const [search, setSearch] = useState('');
  const [activePatient, setActivePatient] = useState<PatientSummary | null>(null);

  const list = useMemo(() => {
    const q = search.toLowerCase();
    return patientsForClinic(db, clinic.id).filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.phone.includes(q)
    );
  }, [db, clinic.id, search]);

  return (
    <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
      <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">Patients</h2>
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name or mobile"
        className="mt-3 w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
      />

      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
          No patients found.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                <th className="py-2 pr-3 font-medium">Name</th>
                <th className="py-2 pr-3 font-medium">Mobile</th>
                <th className="py-2 pr-3 font-medium">Age / Sex</th>
                <th className="py-2 pr-3 font-medium tabular-nums">Visits</th>
                <th className="py-2 text-right font-medium" />
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr
                  key={p.phone}
                  className="border-b border-[#edf3f3] last:border-b-0 hover:bg-[#f7fbfb] dark:border-[#1e3133] dark:hover:bg-[#17282a]"
                >
                  <td className="py-3 pr-3 font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                    {p.name}
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs tabular-nums text-[#395254] dark:text-[#b6cbcd]">
                    {p.phone}
                  </td>
                  <td className="py-3 pr-3 text-[#395254] tabular-nums dark:text-[#b6cbcd]">
                    {[p.age, p.gender].filter(Boolean).join(' ') || '—'}
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs tabular-nums text-[#12292b] dark:text-[#e6f1f1]">
                    {p.visits}
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {onSendLabTest && (
                        <button
                          type="button"
                          onClick={() => onSendLabTest(p)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#0f7b7b] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]"
                        >
                          <FlaskConical className="h-3 w-3" />
                          Lab test
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActivePatient(p)}
                        className="rounded-md border border-[#0f7b7b] px-3 py-1 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#193031]"
                      >
                        History
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(activePatient)}
        onClose={() => setActivePatient(null)}
        title={activePatient?.name}
        subtitle={
          activePatient
            ? [activePatient.phone, activePatient.age, activePatient.gender]
                .filter(Boolean)
                .join(' · ')
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {activePatient && (
          <>
            <HistoryList records={historyOfPatient(db, activePatient.phone, clinic.id)} db={db} />
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const p = activePatient;
                  setActivePatient(null);
                  onAddRecord({
                    clinic: clinic.id,
                    phone: p.phone,
                    name: p.name,
                    age: p.age,
                    gender: p.gender,
                    reason: '',
                    tokenId: null,
                    date: today(),
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]"
              >
                <Plus className="h-4 w-4" />
                Add medicine / treatment
              </button>
              {onSendLabTest && (
                <button
                  type="button"
                  onClick={() => {
                    const p = activePatient;
                    setActivePatient(null);
                    onSendLabTest(p);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#0f7b7b] px-4 py-2 text-sm font-semibold text-[#0a5c5c] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#193031]"
                >
                  <FlaskConical className="h-4 w-4" />
                  Send lab test
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivePatient(null)}
                className="rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
              >
                Close
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
};

interface HistoryTabProps {
  db: ClinicDatabase;
  clinic: Clinic;
  onAddRecord: (draft: RecordDraftContext) => void;
  onToast: (msg: string) => void;
}

export const HistoryTab: React.FC<HistoryTabProps> = ({ db, clinic, onAddRecord, onToast }) => {
  const [search, setSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const patients = useMemo(() => patientsForClinic(db, clinic.id), [db, clinic.id]);

  const records = useMemo(() => {
    const q = search.toLowerCase();
    return db.records
      .filter((r) => r.clinic === clinic.id)
      .filter(
        (r) =>
          !q ||
          `${r.name} ${r.phone} ${r.diagnosis} ${(r.meds || []).map((m) => m.n).join(' ')}`
            .toLowerCase()
            .includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
  }, [db.records, clinic.id, search]);

  const openPicker = () => {
    if (!patients.length) return onToast('No patients yet. Create a token first.');
    setSelectedIdx(0);
    setPickerOpen(true);
  };

  return (
    <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
          Token &amp; treatment history
        </h2>
        <button
          type="button"
          onClick={openPicker}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]"
        >
          <Plus className="h-4 w-4" />
          Add medicine / treatment
        </button>
      </div>

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search patient, mobile, diagnosis or medicine"
        className="mt-3 w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
      />

      {records.length === 0 ? (
        <p className="py-6 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
          No treatment records yet.
        </p>
      ) : (
        <div className="mt-4 divide-y divide-[#dbe6e6] dark:divide-[#24393b]">
          {records.map((r) => {
            const t = r.tokenId ? db.tokens.find((y) => y.id === r.tokenId) : undefined;
            return (
              <div key={r.id} className="pt-3 first:pt-0">
                <div className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  {r.name}{' '}
                  <span className="font-normal text-[#566d6f] tabular-nums dark:text-[#8ea8aa]">
                    · <span className="font-mono text-xs">{r.phone}</span>
                    {t ? ` · Token #${t.no} (${SESS_NAME[t.session]})` : ' · No token'}
                  </span>
                </div>
                <HistoryRecordCard record={r} db={db} />
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Add treatment record"
        maxWidthClass="max-w-md"
      >
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Select patient
          </label>
          <select
            value={selectedIdx}
            onChange={(e) => setSelectedIdx(Number(e.target.value))}
            className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2.5 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
          >
            {patients.map((p, idx) => (
              <option key={p.phone} value={idx}>
                {p.name} · {p.phone}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              const p = patients[selectedIdx];
              if (!p) return;
              setPickerOpen(false);
              onAddRecord({
                clinic: clinic.id,
                phone: p.phone,
                name: p.name,
                age: p.age,
                gender: p.gender,
                reason: '',
                tokenId: null,
                date: today(),
              });
            }}
            className="rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]"
          >
            Continue
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            className="rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
          >
            Cancel
          </button>
        </div>
      </Modal>
    </div>
  );
};
