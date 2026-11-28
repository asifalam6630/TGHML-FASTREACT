import React from 'react';
import { PlanCard } from '../../types';
import { X, FileSpreadsheet } from 'lucide-react';
import { exportToCSV } from '../../utils/exportHelper';

interface KpiDrillDownModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  metricValue: string;
  cards: PlanCard[];
}

export const KpiDrillDownModal: React.FC<KpiDrillDownModalProps> = ({
  isOpen,
  onClose,
  title,
  metricValue,
  cards
}) => {
  if (!isOpen) return null;

  const handleExport = () => {
    const formatted = cards.map(c => ({
      'PO Number': c.poNumber,
      'Buyer': c.buyer,
      'Style': c.style,
      'Category': c.category,
      'Color': c.color,
      'Order Qty': c.orderQty,
      'Sewn Qty': c.sewnQty,
      'Line': c.lineId,
      'Start Date': c.startDate,
      'End Date': c.endDate,
      'PO ETD': c.etd,
      'Status': c.presentStatus
    }));
    exportToCSV(formatted, `${title.replace(/\s+/g, '_')}_Drilldown`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span>📊 {title}</span>
              <span className="text-sm font-mono px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold">
                {metricValue}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Drill-down list containing {cards.length} matching order record(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExport}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-50 transition-colors shadow-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export CSV</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/50 dark:hover:bg-slate-700/50 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body Table */}
        <div className="p-4 overflow-y-auto flex-1">
          {cards.length === 0 ? (
            <div className="text-center py-12 text-slate-500 dark:text-slate-400 text-sm">
              No matching records found for this metric filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700">
                    <th className="p-2.5">PO #</th>
                    <th className="p-2.5">Buyer</th>
                    <th className="p-2.5">Style / Category</th>
                    <th className="p-2.5">Color</th>
                    <th className="p-2.5 text-right">Order Qty</th>
                    <th className="p-2.5 text-right">Sewn Qty</th>
                    <th className="p-2.5 text-right">Sew Bal</th>
                    <th className="p-2.5">Dates</th>
                    <th className="p-2.5">ETD</th>
                    <th className="p-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-medium text-slate-800 dark:text-slate-200">
                  {cards.map(card => {
                    const sewBal = Math.max(0, card.orderQty - card.sewnQty);
                    return (
                      <tr key={card.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="p-2.5 font-bold font-mono text-blue-600 dark:text-blue-400">
                          {card.poNumber}
                        </td>
                        <td className="p-2.5">{card.buyer}</td>
                        <td className="p-2.5">
                          <div className="font-semibold">{card.style}</div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">{card.category}</div>
                        </td>
                        <td className="p-2.5">{card.color}</td>
                        <td className="p-2.5 text-right font-mono font-bold">{card.orderQty.toLocaleString()}</td>
                        <td className="p-2.5 text-right font-mono text-emerald-600 dark:text-emerald-400">
                          {card.sewnQty.toLocaleString()}
                        </td>
                        <td className="p-2.5 text-right font-mono text-amber-600 dark:text-amber-400">
                          {sewBal.toLocaleString()}
                        </td>
                        <td className="p-2.5 text-[11px] whitespace-nowrap text-slate-500">
                          {card.startDate} → {card.endDate}
                        </td>
                        <td className="p-2.5 text-[11px] font-mono whitespace-nowrap">{card.etd}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {card.presentStatus}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700/80 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
