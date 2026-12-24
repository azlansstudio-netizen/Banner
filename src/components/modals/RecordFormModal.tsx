import React, { useMemo, useState } from 'react';
import { FlaskConical, Plus, Trash2 } from 'lucide-react';
import { ClinicDatabase, ConsultationRecord, StaffMember, StockItem } from '../../types';
import { getClinic, historyOfPatient, today, uid } from '../../lib/storage';
import { Modal } from '../ui/Modal';
import { HistoryList } from '../HistoryList';

export interface RecordDraftContext {
  clinic: string;
  phone: string;
  name: string;
  age: string | number;
  gender: string;
  reason: string;
  tokenId: string | null;
  date: string;
}

interface MedRowState {
  id: string;
  n: string;
  d: string;
  days: string;
  qty: string;
  manualQty: boolean;
}

interface RecordFormModalProps {
  context: RecordDraftContext | null;
  db: ClinicDatabase;
  staff: StaffMember;
  canSendLabTest?: boolean;
  onClose: () => void;
  onSave: (record: ConsultationRecord, deductMap: Record<string, number>, shortCount: number) => void;
  onSaveAndSendLab?: (
    record: ConsultationRecord,
    deductMap: Record<string, number>,
    shortCount: number,
    patient: { name: string; phone: string; age: string | number; gender: string }
  ) => void;
  onToast: (msg: string) => void;
}

const emptyRow = (): MedRowState => ({
  id: uid(),
  n: '',
  d: '',
  days: '',
  qty: '',
  manualQty: false,
});

export const RecordFormModal: React.FC<RecordFormModalProps> = ({
  context,
  db,
  staff,
  canSendLabTest = false,
  onClose,
  onSave,
  onSaveAndSendLab,
  onToast,
}) => {
  const [vitals, setVitals] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [treatment, setTreatment] = useState('');
  const [advice, setAdvice] = useState('');
  const [follow, setFollow] = useState('');
  const [stockSearch, setStockSearch] = useState('');
  const [meds, setMeds] = useState<MedRowState[]>([emptyRow()]);

  const clinic = context ? getClinic(db, context.clinic) : null;
  const previousHistory = useMemo(
    () => (context ? historyOfPatient(db, context.phone, context.clinic) : []),
    [context, db]
  );

  if (!context || !clinic) return null;

  const findStock = (name: string): StockItem | undefined =>
    clinic.stock.find((i) => i.name.toLowerCase() === name.trim().toLowerCase());

  const filteredChips = clinic.stock
    .filter((i) => !stockSearch || i.name.toLowerCase().includes(stockSearch.toLowerCase()))
    .slice(0, 16);

  const calcQty = (dose: string, days: string): string => {
    const m = dose.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/);
    const d = Number(days);
    if (m && d > 0) {
      return String(Math.ceil((Number(m[1]) + Number(m[2]) + Number(m[3])) * d));
    }
    return '';
  };

  const updateRow = (id: string, patch: Partial<MedRowState>) => {
    setMeds((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        if ((patch.d !== undefined || patch.days !== undefined) && !next.manualQty) {
          const auto = calcQty(next.d, next.days);
          if (auto) next.qty = auto;
        }
        return next;
      })
    );
  };

  const pickStockItem = (item: StockItem) => {
    setMeds((prev) => {
      const emptyIdx = prev.findIndex((r) => !r.n.trim());
      if (emptyIdx >= 0) {
        const clone = [...prev];
        clone[emptyIdx] = { ...clone[emptyIdx], n: item.name };
        return clone;
      }
      return [...prev, { ...emptyRow(), n: item.name }];
    });
  };

  const resetAndClose = () => {
    setVitals('');
    setDiagnosis('');
    setTreatment('');
    setAdvice('');
    setFollow('');
    setStockSearch('');
    setMeds([emptyRow()]);
    onClose();
  };

  const handleSave = (alsoSendLab = false) => {
    const cleanedMeds = meds
      .map((m) => ({
        n: m.n.trim(),
        d: m.d.trim(),
        days: m.days.trim(),
        qty: Math.max(0, Number(m.qty) || 0),
      }))
      .filter((m) => m.n);

    if (!diagnosis.trim() && !cleanedMeds.length && !treatment.trim()) {
      onToast('Add a diagnosis, medicine or treatment');
      return;
    }

    const deductMap: Record<string, number> = {};
    let shortCount = 0;

    cleanedMeds.forEach((m) => {
      const it = findStock(m.n);
      if (it && m.qty > 0) {
        deductMap[it.id] = (deductMap[it.id] || 0) + m.qty;
      }
    });

    Object.entries(deductMap).forEach(([id, totalQty]) => {
      const it = clinic.stock.find((s) => s.id === id);
      if (it && totalQty > it.qty) shortCount += 1;
    });

    const record: ConsultationRecord = {
      id: uid(),
      clinic: context.clinic,
      tokenId: context.tokenId,
      phone: context.phone,
      name: context.name,
      date: context.date || today(),
      created: Date.now(),
      vitals: vitals.trim(),
      diagnosis: diagnosis.trim(),
      meds: cleanedMeds,
      treatment: treatment.trim(),
      advice: advice.trim(),
      follow,
      by: staff.name,
      role: staff.role,
    };

    if (alsoSendLab && onSaveAndSendLab) {
      onSaveAndSendLab(record, deductMap, shortCount, {
        name: context.name,
        phone: context.phone,
        age: context.age,
        gender: context.gender,
      });
    } else {
      onSave(record, deductMap, shortCount);
    }
    resetAndClose();
  };

  return (
    <Modal
      open={Boolean(context)}
      onClose={resetAndClose}
      title={`${context.tokenId ? 'Treatment details' : 'Add treatment record'} · ${context.name}`}
      subtitle={[
        context.age ? `${context.age} y` : '',
        context.gender,
        context.phone,
        context.reason ? `Reason: ${context.reason}` : '',
      ]
        .filter(Boolean)
        .join(' · ')}
      maxWidthClass="max-w-2xl"
    >
      <details className="mb-4 rounded-lg border border-[#dbe6e6] bg-[#f7fbfb] px-3.5 py-2.5 dark:border-[#24393b] dark:bg-[#0f1a1b]">
        <summary className="cursor-pointer text-sm font-semibold text-[#12292b] dark:text-[#e6f1f1]">
          Previous history at this clinic ({previousHistory.length})
        </summary>
        <div className="mt-2 max-h-60 overflow-y-auto">
          <HistoryList records={previousHistory} db={db} />
        </div>
      </details>

      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              Vitals (BP, weight, temp, etc.)
            </label>
            <input
              type="text"
              value={vitals}
              onChange={(e) => setVitals(e.target.value)}
              placeholder="e.g. BP 120/80, Temp 99°F"
              className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              Diagnosis
            </label>
            <input
              type="text"
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="e.g. Viral fever"
              className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
            />
          </div>
        </div>

        <div className="border-t border-[#dbe6e6] pt-4 dark:border-[#24393b]">
          <h3 className="mb-2 text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">Medicines</h3>
          <datalist id="clinic-stock-dl">
            {clinic.stock.map((i) => (
              <option key={i.id} value={i.name} />
            ))}
          </datalist>

          <input
            type="text"
            value={stockSearch}
            onChange={(e) => setStockSearch(e.target.value)}
            placeholder="Search medicines in stock, then tap to add"
            autoComplete="off"
            className="mb-2 w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
          />

          <div className="mb-3 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {filteredChips.length > 0 ? (
              filteredChips.map((item) => {
                const isOut = item.qty <= 0;
                const isLow = item.qty > 0 && item.qty <= item.low;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => pickStockItem(item)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors tabular-nums ${
                      isOut
                        ? 'border-[#c0392b]/50 text-[#c0392b] line-through hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]'
                        : isLow
                          ? 'border-[#b7791f]/60 bg-[#b7791f]/5 text-[#905d14] hover:bg-[#b7791f]/15 dark:text-[#e6b355]'
                          : 'border-[#d6e4e4] bg-[#e6f4f3]/70 text-[#0a5c5c] hover:bg-[#d5eceb] dark:border-[#294043] dark:bg-[#193031] dark:text-[#8ad9d5]'
                    }`}
                  >
                    {item.name} · {item.qty}
                  </button>
                );
              })
            ) : (
              <span className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                {clinic.stock.length
                  ? 'No match in stock.'
                  : 'No stock list yet. A doctor can add medicines in the Stock tab.'}
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {meds.map((row) => {
              const st = row.n.trim() ? findStock(row.n) : undefined;
              const qNum = Number(row.qty) || 0;
              let hint = '';
              let hintCls = 'text-[#566d6f] dark:text-[#8ea8aa]';
              if (row.n.trim()) {
                if (!st) {
                  hint = 'Not in stock list';
                } else if (st.qty <= 0) {
                  hint = 'Out of stock';
                  hintCls = 'text-[#c0392b] dark:text-[#ef7a6f]';
                } else if (qNum > st.qty) {
                  hint = `Only ${st.qty} ${st.unit} in stock`;
                  hintCls = 'text-[#c0392b] dark:text-[#ef7a6f]';
                } else if (st.qty <= st.low) {
                  hint = `${st.qty} ${st.unit} in stock (low)`;
                  hintCls = 'text-[#b7791f] dark:text-[#e6b355]';
                } else {
                  hint = `${st.qty} ${st.unit} in stock`;
                  hintCls = 'text-[#1b8a4b] dark:text-[#52cc86]';
                }
              }

              return (
                <div key={row.id}>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1.8fr_0.75fr_0.75fr_auto]">
                    <input
                      list="clinic-stock-dl"
                      placeholder="Medicine"
                      value={row.n}
                      onChange={(e) => updateRow(row.id, { n: e.target.value })}
                      className="rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-2.5 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                    <input
                      placeholder="e.g. 1-0-1 after food"
                      value={row.d}
                      onChange={(e) => updateRow(row.id, { d: e.target.value })}
                      className="rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-2.5 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                    <input
                      placeholder="Days"
                      value={row.days}
                      onChange={(e) => updateRow(row.id, { days: e.target.value })}
                      className="rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-2.5 py-2 text-sm tabular-nums text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Qty"
                      value={row.qty}
                      onChange={(e) =>
                        updateRow(row.id, { qty: e.target.value, manualQty: true })
                      }
                      className="rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-2.5 py-2 text-sm tabular-nums text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
                    />
                    <button
                      type="button"
                      aria-label="Remove medicine row"
                      onClick={() =>
                        setMeds((prev) =>
                          prev.length === 1 ? [emptyRow()] : prev.filter((r) => r.id !== row.id)
                        )
                      }
                      className="inline-flex items-center justify-center rounded-lg border border-[#dbe6e6] p-2 text-[#566d6f] hover:border-[#c0392b] hover:text-[#c0392b] dark:border-[#294043] dark:text-[#8ea8aa]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className={`mt-0.5 min-h-[16px] text-xs tabular-nums ${hintCls}`}>{hint}</div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setMeds((prev) => [...prev, emptyRow()])}
            className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#0f7b7b] px-3 py-1.5 text-xs font-semibold text-[#0f7b7b] transition-colors hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#193031]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add medicine
          </button>
          <p className="mt-2 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
            Qty is estimated from dose × days (e.g. 1-0-1 for 5 days = 10) and deducted from clinic stock when you save.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              Treatment / procedures / tests advised
            </label>
            <textarea
              rows={2}
              value={treatment}
              onChange={(e) => setTreatment(e.target.value)}
              className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              Advice
            </label>
            <textarea
              rows={2}
              value={advice}
              onChange={(e) => setAdvice(e.target.value)}
              className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
            />
          </div>
        </div>

        <div className="max-w-xs">
          <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Follow-up date (optional)
          </label>
          <input
            type="date"
            value={follow}
            onChange={(e) => setFollow(e.target.value)}
            className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] tabular-nums dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
          />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => handleSave(false)}
          className="btn-3d-teal rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          Save record
        </button>
        {canSendLabTest && onSaveAndSendLab && (
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]"
          >
            <FlaskConical className="h-4 w-4" />
            Save &amp; send lab test
          </button>
        )}
        <button
          type="button"
          onClick={resetAndClose}
          className="btn-3d-surface rounded-xl px-4 py-2.5 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
        >
          Close
        </button>
      </div>
    </Modal>
  );
};
