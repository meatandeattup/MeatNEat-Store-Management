import React from 'react';
import type { IndentLine, SheetFile } from '../types/arivu';

interface ConfirmSheetWriteModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  isWriting: boolean;
  targetSheet: SheetFile | null;
  availableSheets?: SheetFile[];
  onSelectSheet?: (sheet: SheetFile) => void;
  targetTab: string;
  orderDate: string;
  deliveryDate: string;
  itemLines: IndentLine[];
  totalEstimatedCost: number;
}

export const ConfirmSheetWriteModal: React.FC<ConfirmSheetWriteModalProps> = ({
  isOpen,
  onCancel,
  onConfirm,
  isWriting,
  targetSheet,
  availableSheets = [],
  onSelectSheet,
  targetTab,
  orderDate,
  deliveryDate,
  itemLines,
  totalEstimatedCost,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Confirm Google Sheets Update
          </h3>
          <p className="text-sm text-slate-600 mt-1">
            You are about to append {itemLines.length} Saturday indent item rows into your Google
            Sheet. Review the target details before proceeding.
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-sm">
          <div className="flex justify-between items-center gap-4">
            <span className="text-slate-500 shrink-0">Spreadsheet</span>
            {availableSheets.length > 0 && onSelectSheet ? (
              <select
                aria-label="Choose target Google Spreadsheet"
                value={targetSheet?.id || ''}
                onChange={(e) => {
                  const found = availableSheets.find((s) => s.id === e.target.value);
                  if (found) onSelectSheet(found);
                }}
                className="text-xs border border-slate-300 rounded px-2 py-1 bg-white text-slate-900 max-w-[260px]"
              >
                <option value="">Choose a spreadsheet...</option>
                {availableSheets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-medium text-slate-900 truncate">
                {targetSheet?.name || 'Select a sheet in the Connections panel first'}
              </span>
            )}
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Target Tab</span>
            <span className="font-mono text-xs text-slate-900">{targetTab || 'First tab'}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Saturday Order → Sunday Delivery</span>
            <span className="font-mono text-xs tabular-nums text-slate-900">
              {orderDate} → {deliveryDate}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Estimated Indent Value</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              ₹{totalEstimatedCost.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 font-medium">Item</th>
                <th className="py-2 px-3 font-medium text-right">Order Qty</th>
                <th className="py-2 px-3 font-medium text-right">Est. Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itemLines.slice(0, 12).map((line, idx) => (
                <tr key={idx}>
                  <td className="py-1.5 px-3 text-slate-800">{line.itemName}</td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {line.recommendedOrderQty}
                  </td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    ₹{line.lineCost.toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isWriting}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isWriting || !targetSheet}
            className="px-4 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {isWriting ? 'Writing to Sheet...' : 'Confirm & Write to Sheet'}
          </button>
        </div>
      </div>
    </div>
  );
};
