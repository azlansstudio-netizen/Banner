import React, { useMemo, useState } from 'react';
import { Clinic, StaffMember, STARTER_STOCK, STOCK_UNITS, StockItem } from '../../types';
import { mkStock } from '../../lib/storage';
import { Modal } from '../ui/Modal';

interface StockTabProps {
  clinic: Clinic;
  staff: StaffMember;
  onUpdateStock: (nextStock: StockItem[]) => void;
  onToast: (msg: string) => void;
}

export const StockTab: React.FC<StockTabProps> = ({ clinic, staff, onUpdateStock, onToast }) => {
  const full = staff.role === 'doctor';
  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState(STOCK_UNITS[0]);
  const [newQty, setNewQty] = useState('0');
  const [newLow, setNewLow] = useState('10');

  const [restockItem, setRestockItem] = useState<StockItem | null>(null);
  const [restockQty, setRestockQty] = useState('');

  const [editItem, setEditItem] = useState<StockItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editLow, setEditLow] = useState('');

  const [deleteItem, setDeleteItem] = useState<StockItem | null>(null);

  const outCount = clinic.stock.filter((i) => i.qty <= 0).length;
  const lowCount = clinic.stock.filter((i) => i.qty > 0 && i.qty <= i.low).length;

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return clinic.stock
      .filter((i) => !q || i.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [clinic.stock, search]);

  const loadStarter = () => {
    const next = [...clinic.stock];
    STARTER_STOCK.forEach((entry) => {
      if (!next.some((i) => i.name.toLowerCase() === entry[0].toLowerCase())) {
        next.push(mkStock(...entry));
      }
    });
    onUpdateStock(next);
    onToast('Common medicines loaded');
  };

  const addMedicine = (e: React.FormEvent) => {
    e.preventDefault();
    const n = newName.trim();
    if (!n) return onToast('Enter medicine name');
    if (clinic.stock.some((i) => i.name.toLowerCase() === n.toLowerCase())) {
      return onToast('Already in stock list. Use Restock.');
    }
    onUpdateStock([
      ...clinic.stock,
      mkStock(n, newUnit, Math.max(0, Number(newQty) || 0), Math.max(0, Number(newLow) || 0)),
    ]);
    setNewName('');
    setNewQty('0');
    setNewLow('10');
    onToast(`${n} added to stock`);
  };

  const openEdit = (item: StockItem) => {
    setEditItem(item);
    setEditName(item.name);
    setEditUnit(item.unit);
    setEditQty(String(item.qty));
    setEditLow(String(item.low));
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">Medicine stock</h2>
          {!clinic.stock.length && full && (
            <button
              type="button"
              onClick={loadStarter}
              className="ml-auto rounded-lg border border-[#0f7b7b] px-3 py-1.5 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#193031]"
            >
              Load common medicines
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="border-t-2 border-[#0f7b7b]/40 bg-[#f4f8f8] px-3.5 py-2.5 dark:border-[#3cb6b0]/40 dark:bg-[#192b2d]">
            <div className="font-mono text-2xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
              {clinic.stock.length}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Medicines</div>
          </div>
          <div className="border-t-2 border-[#b7791f]/50 bg-[#f4f8f8] px-3.5 py-2.5 dark:border-[#e6b355]/40 dark:bg-[#192b2d]">
            <div className="font-mono text-2xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
              {lowCount}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Low stock</div>
          </div>
          <div className="border-t-2 border-[#c0392b]/50 bg-[#f4f8f8] px-3.5 py-2.5 dark:border-[#ef7a6f]/40 dark:bg-[#192b2d]">
            <div className="font-mono text-2xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
              {outCount}
            </div>
            <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Out of stock</div>
          </div>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search stock"
          className="mt-4 w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
        />

        {filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            No medicines yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                  <th className="py-2 pr-3 font-medium">Medicine</th>
                  <th className="py-2 pr-3 font-medium">In stock</th>
                  <th className="py-2 pr-3 font-medium tabular-nums">Low alert at</th>
                  {full && <th className="py-2 text-right font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-[#edf3f3] last:border-b-0 hover:bg-[#f7fbfb] dark:border-[#1e3133] dark:hover:bg-[#17282a]"
                  >
                    <td className="py-3 pr-3 font-medium text-[#12292b] dark:text-[#e6f1f1]">
                      {item.name}
                    </td>
                    <td className="py-3 pr-3 tabular-nums">
                      <span className="font-mono font-bold text-[#12292b] dark:text-[#e6f1f1]">
                        {item.qty}
                      </span>{' '}
                      <span className="text-[#566d6f] dark:text-[#8ea8aa]">{item.unit}</span>
                      {item.qty <= 0 ? (
                        <span className="ml-2 text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">
                          Out
                        </span>
                      ) : item.qty <= item.low ? (
                        <span className="ml-2 text-xs font-semibold text-[#b7791f] dark:text-[#e6b355]">
                          Low
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs tabular-nums text-[#566d6f] dark:text-[#8ea8aa]">
                      {item.low}
                    </td>
                    {full && (
                      <td className="py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRestockItem(item);
                              setRestockQty('');
                            }}
                            className="rounded-md border border-[#0f7b7b] px-2.5 py-1 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#193031]"
                          >
                            Restock
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded-md border border-[#d6e4e4] px-2.5 py-1 text-xs font-medium text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteItem(item)}
                            className="rounded-md border border-[#c0392b]/60 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
        <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">Add medicine</h2>
        {!full && (
          <p className="mt-1 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
            You can add new medicines to the list. Restocking, editing, and removing are done by a doctor.
          </p>
        )}
        <form onSubmit={addMedicine} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Name with strength
              </label>
              <input
                type="text"
                autoComplete="off"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Losartan 50 mg"
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Unit
              </label>
              <select
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              >
                {STOCK_UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Quantity in stock
              </label>
              <input
                type="number"
                min={0}
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Low alert at
              </label>
              <input
                type="number"
                min={0}
                value={newLow}
                onChange={(e) => setNewLow(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#0f7b7b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]"
          >
            Add to stock
          </button>
        </form>
      </div>

      {/* Restock modal */}
      <Modal
        open={Boolean(restockItem)}
        onClose={() => setRestockItem(null)}
        title={`Restock ${restockItem?.name || ''}`}
        subtitle={restockItem ? `Currently ${restockItem.qty} ${restockItem.unit}` : ''}
        maxWidthClass="max-w-sm"
      >
        <div>
          <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Quantity received
          </label>
          <input
            type="number"
            min={1}
            autoFocus
            value={restockQty}
            onChange={(e) => setRestockQty(e.target.value)}
            className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
          />
        </div>
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              const q = Number(restockQty);
              if (!(q > 0) || !restockItem) return onToast('Enter a quantity');
              onUpdateStock(
                clinic.stock.map((i) => (i.id === restockItem.id ? { ...i, qty: i.qty + q } : i))
              );
              setRestockItem(null);
              onToast('Stock updated');
            }}
            className="rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213]"
          >
            Add to stock
          </button>
          <button
            type="button"
            onClick={() => setRestockItem(null)}
            className="rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#395254] dark:border-[#294043] dark:text-[#b6cbcd]"
          >
            Cancel
          </button>
        </div>
      </Modal>

      {/* Edit modal */}
      <Modal
        open={Boolean(editItem)}
        onClose={() => setEditItem(null)}
        title="Edit medicine"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              Name
            </label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Unit
              </label>
              <input
                type="text"
                value={editUnit}
                onChange={(e) => setEditUnit(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Quantity
              </label>
              <input
                type="number"
                min={0}
                value={editQty}
                onChange={(e) => setEditQty(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Low alert
              </label>
              <input
                type="number"
                min={0}
                value={editLow}
                onChange={(e) => setEditLow(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
          </div>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (!editName.trim() || !editItem) return onToast('Enter a name');
              onUpdateStock(
                clinic.stock.map((i) =>
                  i.id === editItem.id
                    ? {
                        ...i,
                        name: editName.trim(),
                        unit: editUnit.trim() || 'units',
                        qty: Math.max(0, Number(editQty) || 0),
                        low: Math.max(0, Number(editLow) || 0),
                      }
                    : i
                )
              );
              setEditItem(null);
              onToast('Medicine updated');
            }}
            className="rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213]"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setEditItem(null)}
            className="rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#395254] dark:border-[#294043] dark:text-[#b6cbcd]"
          >
            Cancel
          </button>
        </div>
      </Modal>

      {/* Delete confirm modal */}
      <Modal
        open={Boolean(deleteItem)}
        onClose={() => setDeleteItem(null)}
        title={`Remove ${deleteItem?.name || ''}?`}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-[#395254] dark:text-[#b6cbcd]">
          It will no longer appear in the prescribing list. Past consultation records are not changed.
        </p>
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (!deleteItem) return;
              onUpdateStock(clinic.stock.filter((i) => i.id !== deleteItem.id));
              setDeleteItem(null);
              onToast('Medicine removed');
            }}
            className="rounded-lg bg-[#c0392b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#a53024]"
          >
            Remove
          </button>
          <button
            type="button"
            onClick={() => setDeleteItem(null)}
            className="rounded-lg border border-[#d6e4e4] px-4 py-2 text-sm font-medium text-[#395254] dark:border-[#294043] dark:text-[#b6cbcd]"
          >
            Keep
          </button>
        </div>
      </Modal>
    </div>
  );
};
