import React, { useState } from 'react';
import { OperationBulletin } from '../../types/ieCad';
import { OBCalculationResult } from '../../calc/ob';
import { ThreadCalculationResult } from '../../calc/thread';
import { exportBulletinToExcel } from '../../utils/ieCadExcel';
import { OP_ALLOCATION_SIGNOFFS } from './ManpowerAllocationTab';
import { Printer, FileSpreadsheet, FileText, Layers, Users } from 'lucide-react';

interface PrintViewsTabProps {
  bulletin: OperationBulletin;
  chassisName: string;
  obResult: OBCalculationResult;
  threadResult: ThreadCalculationResult;
}

type PrintDocType = 'obd' | 'thread' | 'allocation';

function fmtDec(n: number, decimals: number): string {
  const f = 10 ** decimals;
  return (Math.round((n + 1e-12) * f) / f).toFixed(decimals);
}

export const PrintViewsTab: React.FC<PrintViewsTabProps> = ({
  bulletin,
  chassisName,
  obResult,
  threadResult
}) => {
  const [activeDoc, setActiveDoc] = useState<PrintDocType>('obd');

  const todayDisplay = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const handlePrint = () => {
    window.print();
  };

  const handleExportExcel = () => {
    exportBulletinToExcel({
      bulletin,
      chassisName,
      obResult,
      threadResult
    });
  };

  const { summary, machineRequirements, costing } = obResult;
  const totalMachineReqCount = machineRequirements.reduce(
    (acc, m) => acc + (m.isManual ? 0 : m.requiredCount),
    0
  );

  // Compact row padding so up to 30 operations fit cleanly on 1 A4 portrait page
  const compactOps = obResult.rows.length > 18;

  return (
    <div className="space-y-4">
      {/* Print & Export Toolbar (hidden in print media) */}
      <div className="print:hidden border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveDoc('obd')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md font-medium cursor-pointer transition-colors ${
              activeDoc === 'obd'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Operation Bulletin (OBD)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveDoc('thread')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md font-medium cursor-pointer transition-colors ${
              activeDoc === 'thread'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Thread Consumption</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveDoc('allocation')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md font-medium cursor-pointer transition-colors ${
              activeDoc === 'allocation'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Manpower Allocation</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[var(--color-text)] cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Export Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save as PDF</span>
          </button>
        </div>
      </div>

      {/* A4 Portrait Printable Document Canvas (always crisp black-on-white) */}
      <div className="ie-print-area mx-auto w-full max-w-[210mm] bg-white text-slate-900 border border-slate-300 shadow-sm print:shadow-none print:border-0 print:max-w-none print:m-0 p-5 print:p-0">
        {/* ================= 1. OPERATION BULLETIN (OBD) ================= */}
        {activeDoc === 'obd' && (
          <div className="space-y-2.5 text-[10px] leading-tight">
            {/* Company Title Block */}
            <div className="flex items-start justify-between gap-3 border-b-2 border-slate-900 pb-2">
              <div className="flex-1 text-center">
                <div className="text-[15px] font-bold tracking-tight text-slate-950 uppercase">
                  Turag Garments &amp; Hosiery Limited
                </div>
                <div className="text-[12px] font-bold text-slate-800 mt-0.5 uppercase tracking-wide">
                  Operation Bulletin
                </div>
              </div>
              {bulletin.imageDataUrl && (
                <div className="w-20 h-16 border border-slate-400 flex items-center justify-center overflow-hidden shrink-0 bg-white">
                  <img
                    src={bulletin.imageDataUrl}
                    alt={bulletin.styleNo}
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
              )}
            </div>

            {/* 3-Column Header matching OBD rows 3–9 */}
            <table className="w-full border-collapse border border-slate-800 text-[9.5px]">
              <tbody>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100 w-[15%]">Style No</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono font-bold w-[18%]">{bulletin.styleNo}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100 w-[16%]">Chassis</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold w-[17%]">{chassisName}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100 w-[19%]">Actual Balancing %</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right w-[15%]">
                    {Math.round(summary.actualBalancingPct)}%
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Unit</td>
                  <td className="border border-slate-400 px-1.5 py-0.5">{bulletin.unit}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Customer</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold">{bulletin.customer}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Pitch Time</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums text-right">
                    {fmtDec(summary.pitchTime, 3)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Layout By</td>
                  <td className="border border-slate-400 px-1.5 py-0.5">{bulletin.layoutBy}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Product Type</td>
                  <td className="border border-slate-400 px-1.5 py-0.5">{bulletin.productType}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Line Balance SMV</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums text-right">
                    {fmtDec(summary.lineBalanceSmv, 2)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Sewing SMV</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right">
                    {fmtDec(summary.sewingSmv, 2)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Printed Date</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono">{todayDisplay}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Actual Balancing PCS</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right">
                    {Math.round(summary.actualBalancingPcs)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Manpower</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right">
                    {summary.manpower}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Std Hours / Garment</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums text-right">
                    {fmtDec(summary.stdHoursPerGarment, 4)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">MC OP</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums text-right">
                    {fmtDec(summary.machineOperators, 1)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Target Efficiency</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right">
                    {Math.round(summary.targetEfficiencyPct)}%
                  </td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Planned STD Hrs/Day</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums text-right">
                    {Math.round(summary.plannedStdHoursPerDay)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Manual</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums text-right">
                    {fmtDec(summary.manualOperators, 1)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">PCS Per Hour</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right">
                    {Math.round(summary.pcsPerHour)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Available Std Hours</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums text-right">
                    {Math.round(summary.availableStdHours)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">TTL M/Power</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right">
                    {fmtDec(summary.totalManpower, 1)}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Operation Grid + Machine Requirement Summary side-by-side */}
            <div className="grid grid-cols-12 gap-2 items-start">
              <div className="col-span-9">
                <table className="w-full border-collapse border border-slate-800 text-[9px]">
                  <thead>
                    <tr className="bg-slate-200 font-bold text-slate-900">
                      <th className="border border-slate-500 px-1 py-1 text-center w-6">No</th>
                      <th className="border border-slate-500 px-1.5 py-1 text-left">Operation Description</th>
                      <th className="border border-slate-500 px-1 py-1 text-center w-7">RFA</th>
                      <th className="border border-slate-500 px-1 py-1 text-left w-14">Machine</th>
                      <th className="border border-slate-500 px-1 py-1 text-right w-10">SMV</th>
                      <th className="border border-slate-500 px-1 py-1 text-right w-10">TGT 100%</th>
                      <th className="border border-slate-500 px-1 py-1 text-right w-10">TGT Eff</th>
                      <th className="border border-slate-500 px-1 py-1 text-right w-10">Theo.</th>
                      <th className="border border-slate-500 px-1 py-1 text-right w-10">Act.</th>
                      <th className="border border-slate-500 px-1 py-1 text-right w-10">TGT Act</th>
                      <th className="border border-slate-500 px-1 py-1 text-left w-16">Remark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {obResult.rows.map(r => (
                      <tr key={r.rowId}>
                        <td className={`border border-slate-400 px-1 text-center font-mono tabular-nums ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {r.sl}
                        </td>
                        <td className={`border border-slate-400 px-1.5 ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {r.operationDescription}
                        </td>
                        <td className={`border border-slate-400 px-1 text-center font-mono ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {r.rfaFlag ? 'RFA' : ''}
                        </td>
                        <td className={`border border-slate-400 px-1 font-mono font-semibold ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {r.machineCode}
                        </td>
                        <td className={`border border-slate-400 px-1 text-right font-mono tabular-nums ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {fmtDec(r.smv, 2)}
                        </td>
                        <td className={`border border-slate-400 px-1 text-right font-mono tabular-nums ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {Math.round(r.targetAt100)}
                        </td>
                        <td className={`border border-slate-400 px-1 text-right font-mono tabular-nums ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {Math.round(r.targetAtEff)}
                        </td>
                        <td className={`border border-slate-400 px-1 text-right font-mono tabular-nums ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {r.theoreticalLoading !== null ? fmtDec(r.theoreticalLoading, 1) : ''}
                        </td>
                        <td className={`border border-slate-400 px-1 text-right font-mono tabular-nums font-semibold ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {fmtDec(r.actualLoading, 1)}
                        </td>
                        <td className={`border border-slate-400 px-1 text-right font-mono tabular-nums ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {Math.round(r.tgtForActualLoading)}
                        </td>
                        <td className={`border border-slate-400 px-1 ${compactOps ? 'py-0.5' : 'py-1'}`}>
                          {r.remark}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold font-mono tabular-nums">
                      <td colSpan={4} className="border border-slate-500 px-1.5 py-1 text-right font-sans">
                        TOTAL
                      </td>
                      <td className="border border-slate-500 px-1 py-1 text-right">
                        {fmtDec(summary.sewingSmv, 2)}
                      </td>
                      <td colSpan={2} className="border border-slate-500" />
                      <td className="border border-slate-500 px-1 py-1 text-right">
                        {fmtDec(summary.theoreticalTotal, 1)}
                      </td>
                      <td className="border border-slate-500 px-1 py-1 text-right">
                        {fmtDec(summary.totalManpower, 1)}
                      </td>
                      <td className="border border-slate-500 px-1 py-1 text-right">
                        {Math.round(summary.actualBalancingPcs)}
                      </td>
                      <td className="border border-slate-500" />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Machine Requirement Summary (N:O) */}
              <div className="col-span-3 space-y-2">
                <table className="w-full border-collapse border border-slate-800 text-[9px]">
                  <thead>
                    <tr className="bg-slate-200 font-bold">
                      <th className="border border-slate-500 px-1.5 py-1 text-left">Machine</th>
                      <th className="border border-slate-500 px-1.5 py-1 text-right">Req.</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {machineRequirements.map(m => (
                      <tr key={m.machineCode}>
                        <td className="border border-slate-400 px-1.5 py-0.5 font-semibold">
                          {m.machineCode}
                        </td>
                        <td className="border border-slate-400 px-1.5 py-0.5 text-right font-bold">
                          {m.requiredCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold">
                      <td className="border border-slate-500 px-1.5 py-1">Total M/C</td>
                      <td className="border border-slate-500 px-1.5 py-1 text-right font-mono tabular-nums">
                        {totalMachineReqCount}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                <table className="w-full border-collapse border border-slate-800 text-[9px]">
                  <tbody>
                    <tr>
                      <td className="border border-slate-400 px-1.5 py-0.5 bg-slate-100 font-semibold">Machine Op.</td>
                      <td className="border border-slate-400 px-1.5 py-0.5 text-right font-mono tabular-nums font-bold">
                        {fmtDec(summary.machineOperators, 1)}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-400 px-1.5 py-0.5 bg-slate-100 font-semibold">Manual Op.</td>
                      <td className="border border-slate-400 px-1.5 py-0.5 text-right font-mono tabular-nums font-bold">
                        {fmtDec(summary.manualOperators, 1)}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-400 px-1.5 py-0.5 bg-slate-100 font-semibold">Line No.</td>
                      <td className="border border-slate-400 px-1.5 py-0.5 text-right font-mono">
                        {bulletin.lineNumber || '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-400 px-1.5 py-0.5 bg-slate-100 font-semibold">Feeding Date</td>
                      <td className="border border-slate-400 px-1.5 py-0.5 text-right font-mono">
                        {bulletin.feedingDate || '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Costing Information Block (Row 46) */}
            <div className="pt-1">
              <div className="flex items-center justify-between text-[9.5px] font-bold bg-slate-200 border border-b-0 border-slate-800 px-2 py-0.5">
                <span>Costing Information</span>
                <span>RFT Allowance: {costing.rftAllowancePct}%</span>
              </div>
              <table className="w-full border-collapse border border-slate-800 text-[9px]">
                <thead>
                  <tr className="bg-slate-100 font-semibold">
                    <th className="border border-slate-400 px-1.5 py-0.5 text-center">SL</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">Buyer</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">Style</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-right">Qty</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-right">Costing SMV</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-right">TTL MC</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-right">Manual</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-right">TTL MP</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-right">Per Hr PCS</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-right">Eff %</th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">Remark</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  <tr>
                    <td className="border border-slate-400 px-1.5 py-1 text-center">1</td>
                    <td className="border border-slate-400 px-1.5 py-1 font-sans font-semibold">{costing.buyer}</td>
                    <td className="border border-slate-400 px-1.5 py-1 font-semibold">{costing.styleNo}</td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right">{costing.estimatedQty.toLocaleString()}</td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right font-bold">{fmtDec(costing.costingSmv, 2)}</td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right">{fmtDec(costing.totalMachines, 1)}</td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right">{fmtDec(costing.manualOperators, 1)}</td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right">{fmtDec(costing.totalManpower, 1)}</td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right font-bold">{Math.round(costing.perHourPcs)}</td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right font-bold">{costing.efficiencyPct}%</td>
                    <td className="border border-slate-400 px-1.5 py-1 font-sans">{costing.costingBasis}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Print Footer */}
            <div className="pt-2 border-t border-slate-400 flex items-center justify-between text-[8.5px] text-slate-600">
              <span>Style: <strong className="text-slate-900">{bulletin.styleNo}</strong> · Rev {bulletin.revision} ({bulletin.status})</span>
              <span>Prepared By: {bulletin.preparedBy || bulletin.layoutBy}</span>
              <span>Printed: {todayDisplay}</span>
            </div>
          </div>
        )}

        {/* ================= 2. THREAD CONSUMPTION SHEET ================= */}
        {activeDoc === 'thread' && (
          <div className="space-y-3 text-[10px] leading-tight">
            <div className="border-b-2 border-slate-900 pb-2 text-center">
              <div className="text-[16px] font-bold tracking-tight text-slate-950 uppercase">
                TURAG GARMENTS &amp; HOSIERY LIMITED
              </div>
              <div className="text-[12px] font-bold text-slate-800 mt-0.5 uppercase tracking-wide">
                Thread Consumption
              </div>
            </div>

            <table className="w-full border-collapse border border-slate-800 text-[9.5px]">
              <tbody>
                <tr>
                  <td className="border border-slate-400 px-2 py-1 font-semibold bg-slate-100 w-[16%]">Buyer</td>
                  <td className="border border-slate-400 px-2 py-1 font-semibold w-[34%]">{bulletin.customer}</td>
                  <td className="border border-slate-400 px-2 py-1 font-semibold bg-slate-100 w-[16%]">Size</td>
                  <td className="border border-slate-400 px-2 py-1 w-[34%]">{bulletin.size || '—'}</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2 py-1 font-semibold bg-slate-100">Style</td>
                  <td className="border border-slate-400 px-2 py-1 font-mono font-bold">{bulletin.styleNo}</td>
                  <td className="border border-slate-400 px-2 py-1 font-semibold bg-slate-100">Date</td>
                  <td className="border border-slate-400 px-2 py-1 font-mono">{todayDisplay}</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2 py-1 font-semibold bg-slate-100">Item</td>
                  <td className="border border-slate-400 px-2 py-1">{bulletin.productType}</td>
                  <td className="border border-slate-400 px-2 py-1 font-semibold bg-slate-100">Prepared By</td>
                  <td className="border border-slate-400 px-2 py-1">{bulletin.preparedBy || bulletin.layoutBy}</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2 py-1 font-semibold bg-slate-100">Body Colour</td>
                  <td className="border border-slate-400 px-2 py-1 font-semibold">{bulletin.bodyColour || 'Standard'}</td>
                  <td className="border border-slate-400 px-2 py-1 font-semibold bg-slate-100">Order Qty / Wastage</td>
                  <td className="border border-slate-400 px-2 py-1 font-mono tabular-nums">
                    {bulletin.estimatedQty.toLocaleString()} pcs · {threadResult.wastagePct}% wastage
                  </td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse border border-slate-800 text-[9.5px]">
              <thead>
                <tr className="bg-slate-200 font-bold">
                  <th className="border border-slate-500 px-1.5 py-1 text-center w-7">SL</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-left">Process Name</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-left w-16">Machine</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-right w-16">Length (cm)</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-right w-14">PP cm/cm</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-right w-14">NY cm/cm</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-right w-16">Total PP (cm)</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-right w-16">Total NY (cm)</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-left w-24">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {threadResult.rows.map(tr => (
                  <tr key={tr.obRowId}>
                    <td className="border border-slate-400 px-1.5 py-1 text-center font-mono tabular-nums">{tr.sl}</td>
                    <td className="border border-slate-400 px-1.5 py-1">{tr.processName}</td>
                    <td className="border border-slate-400 px-1.5 py-1 font-mono font-semibold">{tr.machineType}</td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right font-mono tabular-nums">
                      {tr.sewingLengthCm.toFixed(1)}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right font-mono tabular-nums">
                      {tr.ppPerCm.toFixed(2)}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right font-mono tabular-nums">
                      {tr.nyPerCm.toFixed(2)}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right font-mono tabular-nums font-semibold">
                      {tr.totalPpCm.toFixed(1)}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-1 text-right font-mono tabular-nums font-semibold">
                      {tr.totalNyCm.toFixed(1)}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-1">{tr.remarks}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold font-mono tabular-nums">
                  <td colSpan={6} className="border border-slate-500 px-2 py-1 text-right font-sans">
                    Grand Total (cm)
                  </td>
                  <td className="border border-slate-500 px-1.5 py-1 text-right">
                    {threadResult.grandTotalPpCm.toFixed(1)}
                  </td>
                  <td className="border border-slate-500 px-1.5 py-1 text-right">
                    {threadResult.grandTotalNyCm.toFixed(1)}
                  </td>
                  <td className="border border-slate-500" />
                </tr>
              </tfoot>
            </table>

            {/* Summary Block matching Excel "Sewing Thread Make Against Size Set Sample" */}
            <div>
              <div className="bg-slate-200 border border-b-0 border-slate-800 px-2 py-1 font-bold text-[10px] uppercase">
                Sewing Thread Make Against Size Set Sample
              </div>
              <table className="w-full border-collapse border border-slate-800 text-[9.5px]">
                <thead>
                  <tr className="bg-slate-100 font-semibold">
                    <th className="border border-slate-400 px-2 py-1 text-left">Body Colour</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">TTL PP (m / garment)</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">TTL NY (m / garment)</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Order Total PP (m)</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Order Total NY (m)</th>
                    {bulletin.showCones && (
                      <>
                        <th className="border border-slate-400 px-2 py-1 text-right">PP Cones ({bulletin.metersPerCone}m)</th>
                        <th className="border border-slate-400 px-2 py-1 text-right">NY Cones ({bulletin.metersPerCone}m)</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums font-bold">
                  <tr>
                    <td className="border border-slate-400 px-2 py-1.5 font-sans">
                      {bulletin.bodyColour || 'Standard'}
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5 text-right">
                      {threadResult.ttlPpMeters.toFixed(2)} m
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5 text-right">
                      {threadResult.ttlNyMeters.toFixed(2)} m
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5 text-right">
                      {Math.round(threadResult.orderTotalPpMeters).toLocaleString()} m
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5 text-right">
                      {Math.round(threadResult.orderTotalNyMeters).toLocaleString()} m
                    </td>
                    {bulletin.showCones && (
                      <>
                        <td className="border border-slate-400 px-2 py-1.5 text-right">
                          {threadResult.conesPp.toLocaleString()}
                        </td>
                        <td className="border border-slate-400 px-2 py-1.5 text-right">
                          {threadResult.conesNy.toLocaleString()}
                        </td>
                      </>
                    )}
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Print Footer */}
            <div className="pt-2 border-t border-slate-400 flex items-center justify-between text-[8.5px] text-slate-600">
              <span>Style: <strong className="text-slate-900">{bulletin.styleNo}</strong> · Rev {bulletin.revision} ({bulletin.status})</span>
              <span>Prepared By: {bulletin.preparedBy || bulletin.layoutBy}</span>
              <span>Printed: {todayDisplay}</span>
            </div>
          </div>
        )}

        {/* ================= 3. MANPOWER ALLOCATION (OP ALLOCATION) ================= */}
        {activeDoc === 'allocation' && (
          <div className="space-y-3 text-[10px] leading-tight">
            <div className="border-b-2 border-slate-900 pb-2 text-center">
              <div className="text-[15px] font-bold tracking-tight text-slate-950 uppercase">
                Turag Garments &amp; Hosiery Limited
              </div>
              <div className="text-[12px] font-bold text-slate-800 mt-0.5 uppercase tracking-wide">
                Manpower Allocation Sheet (OP Allocation)
              </div>
            </div>

            <table className="w-full border-collapse border border-slate-800 text-[9.5px]">
              <tbody>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Style No</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono font-bold">{bulletin.styleNo}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Customer</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold">{bulletin.customer}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Target Efficiency</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right">
                    {Math.round(summary.targetEfficiencyPct)}%
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Unit / Chassis</td>
                  <td className="border border-slate-400 px-1.5 py-0.5">{bulletin.unit} · {chassisName}</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">Line / Feeding</td>
                  <td className="border border-slate-400 px-1.5 py-0.5">
                    {bulletin.lineNumber || '—'} · {bulletin.feedingDate || '—'}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-semibold bg-slate-100">TTL Manpower</td>
                  <td className="border border-slate-400 px-1.5 py-0.5 font-mono tabular-nums font-bold text-right">
                    {fmtDec(summary.totalManpower, 1)} (MC {fmtDec(summary.machineOperators, 1)} / Man {fmtDec(summary.manualOperators, 1)})
                  </td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse border border-slate-800 text-[9px]">
              <thead>
                <tr className="bg-slate-200 font-bold">
                  <th className="border border-slate-500 px-1 py-1 text-center w-6">No</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-left">Operation Description</th>
                  <th className="border border-slate-500 px-1 py-1 text-left w-14">Machine</th>
                  <th className="border border-slate-500 px-1 py-1 text-right w-10">SMV</th>
                  <th className="border border-slate-500 px-1 py-1 text-right w-10">Load</th>
                  <th className="border border-slate-500 px-1 py-1 text-right w-10">TGT</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-left w-36">Operator Name &amp; Machine No</th>
                  <th className="border border-slate-500 px-1 py-1 text-center w-16">Quality Conf.</th>
                  <th className="border border-slate-500 px-1 py-1 text-left w-20">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {bulletin.operations.map((raw, idx) => {
                  const calc = obResult.rows[idx];
                  const opAndMc = [raw.operatorName, raw.machineNo].filter(Boolean).join(' / ');
                  return (
                    <tr key={raw.id}>
                      <td className="border border-slate-400 px-1 py-1 text-center font-mono tabular-nums">{idx + 1}</td>
                      <td className="border border-slate-400 px-1.5 py-1">{raw.operationDescription}</td>
                      <td className="border border-slate-400 px-1 py-1 font-mono font-semibold">{raw.machineCode}</td>
                      <td className="border border-slate-400 px-1 py-1 text-right font-mono tabular-nums">
                        {fmtDec(raw.smv, 2)}
                      </td>
                      <td className="border border-slate-400 px-1 py-1 text-right font-mono tabular-nums font-semibold">
                        {calc ? fmtDec(calc.actualLoading, 1) : '0.0'}
                      </td>
                      <td className="border border-slate-400 px-1 py-1 text-right font-mono tabular-nums">
                        {calc ? Math.round(calc.tgtForActualLoading) : 0}
                      </td>
                      <td className="border border-slate-400 px-1.5 py-1">{opAndMc}</td>
                      <td className="border border-slate-400 px-1 py-1 text-center font-semibold">
                        {raw.qualityConfirmed ? 'OK' : ''}
                      </td>
                      <td className="border border-slate-400 px-1 py-1">{raw.allocationRemark || raw.remark}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* 10-Role Sign-Off Row */}
            <div className="pt-6">
              <div className="grid grid-cols-10 gap-1.5 text-center text-[8px]">
                {OP_ALLOCATION_SIGNOFFS.map(role => (
                  <div key={role} className="pt-6 border-t border-slate-700 font-semibold text-slate-800">
                    {role}
                  </div>
                ))}
              </div>
            </div>

            {/* Print Footer */}
            <div className="pt-2 border-t border-slate-400 flex items-center justify-between text-[8.5px] text-slate-600">
              <span>Style: <strong className="text-slate-900">{bulletin.styleNo}</strong> · Rev {bulletin.revision} ({bulletin.status})</span>
              <span>Prepared By: {bulletin.preparedBy || bulletin.layoutBy}</span>
              <span>Printed: {todayDisplay}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
