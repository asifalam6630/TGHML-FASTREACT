import React, { useMemo } from 'react';
import { runSection10AcceptanceTest } from '../../calc/acceptanceTest';
import { CheckCircle2, XCircle, BookOpen, ShieldCheck } from 'lucide-react';

export const IEHelpVerificationView: React.FC = () => {
  const report = useMemo(() => runSection10AcceptanceTest(), []);

  return (
    <div className="space-y-6">
      {/* Verification Summary Banner */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-bold text-[var(--color-text)]">
              Section 10 Excel Parity Verification (LAYOUT_FORMET_V4.xlsm)
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Live check running the pure calculation modules (<code>calc/ob.ts</code> &amp; <code>calc/thread.ts</code>) against the exact HANES Touser Chassis-B1 ground-truth values from the attached workbook.
            </p>
          </div>
        </div>
        <div className="text-right">
          <div
            className={`text-lg font-bold font-mono tabular-nums ${
              report.passed
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {report.passedChecks} / {report.totalChecks} {report.passed ? 'MATCH ✓' : 'MISMATCH'}
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)]">
            OBD + Machine Req + Costing + Thread
          </div>
        </div>
      </div>

      {/* OBD Acceptance Comparison Table */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-bold text-[var(--color-text)]">
            Operation Bulletin (OBD) Parity Table — HANES Touser · Chassis-B1 (26 MP) · 8 Operations
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2 px-3 w-32">Section</th>
                <th className="py-2 px-3">Metric / Formula</th>
                <th className="py-2 px-3 text-right w-40">Excel Value</th>
                <th className="py-2 px-3 text-right w-40">System Value</th>
                <th className="py-2 px-3 text-center w-24">Match</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {report.obdRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-[var(--color-surface-2)]/50">
                  <td className="py-1.5 px-3 text-[var(--color-text-muted)] font-medium">{row.section}</td>
                  <td className="py-1.5 px-3 text-[var(--color-text)]">{row.metric}</td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums">{row.excelValue}</td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold">
                    {row.systemValue}
                  </td>
                  <td className="py-1.5 px-3 text-center">
                    {row.match ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>✓</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>✗</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Thread Consumption Verification Table */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-bold text-[var(--color-text)]">
            Thread Consumption Parity Table — Exact Lookup &amp; Auto-Parsed Seam Lengths
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2 px-3 w-32">Section</th>
                <th className="py-2 px-3">Metric / Formula</th>
                <th className="py-2 px-3 text-right w-40">Excel Value</th>
                <th className="py-2 px-3 text-right w-40">System Value</th>
                <th className="py-2 px-3 text-center w-24">Match</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {report.threadRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-[var(--color-surface-2)]/50">
                  <td className="py-1.5 px-3 text-[var(--color-text-muted)] font-medium">{row.section}</td>
                  <td className="py-1.5 px-3 text-[var(--color-text)]">{row.metric}</td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums">{row.excelValue}</td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold">
                    {row.systemValue}
                  </td>
                  <td className="py-1.5 px-3 text-center">
                    {row.match ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>✓</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>✗</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Guide & Excel Issue Fixes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-sm text-[var(--color-text)]">
            <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Factory-Floor Workflow Guide</span>
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-[var(--color-text-muted)] leading-relaxed">
            <li>
              <strong className="text-[var(--color-text)]">Dashboard:</strong> Select an existing style, click <em>New Bulletin</em>, or <em>Copy</em> a previous style to start with its operations.
            </li>
            <li>
              <strong className="text-[var(--color-text)]">Style Info:</strong> Set buyer, unit, chassis, body colour, estimated quantity, costing basis, and upload the garment sketch/photo.
            </li>
            <li>
              <strong className="text-[var(--color-text)]">Operation Bulletin:</strong> Search operations from the GSD library (SMV &amp; Machine auto-fill), drag to reorder, toggle RFA, and balance Actual Loading while watching the bottleneck highlight &amp; Line Balance Chart.
            </li>
            <li>
              <strong className="text-[var(--color-text)]">Thread Consumption:</strong> All OB operations auto-link with auto-parsed seam lengths and exact machine PP/NY rates. Adjust lengths, wastage %, or cones if needed.
            </li>
            <li>
              <strong className="text-[var(--color-text)]">Manpower Allocation &amp; Print:</strong> Assign operators &amp; machine numbers, approve/lock the revision, and print A4 portrait sheets or export back to <code>.xlsx</code>.
            </li>
          </ol>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-2.5 text-xs">
          <h3 className="font-bold text-sm text-[var(--color-text)]">
            8 Workbook Issues Resolved Automatically
          </h3>
          <ul className="space-y-1.5 text-[var(--color-text-muted)] leading-relaxed">
            <li>1. Exact match machine thread-rate lookup replaces approximate <code>VLOOKUP(..., TRUE)</code>.</li>
            <li>2. Dedicated <strong>Machine Aliases</strong> mapping links GSD codes (<code>3FLBI</code>, <code>4OL</code>) to thread codes with unmapped warnings.</li>
            <li>3. Duplicate machine keys (e.g., <code>SNCH</code>) are enforced unique and resolved via an interactive picker on Excel import.</li>
            <li>4. Unlimited OB rows dynamically link into Thread Consumption (not capped at 20 or row 18 only).</li>
            <li>5. Manual operator counts use the <code>Machine.isManual</code> flag consistently in Header, Footer, and Costing.</li>
            <li>6. Target Efficiency is unified across Operation Bulletin and Manpower Allocation.</li>
            <li>7. Buyers &amp; Factory Units (<code>AFWL</code>, <code>ASKML</code>, <code>ATPML</code>, <code>ALL</code>, <code>Turag</code>) are editable in Master Data Lookups.</li>
            <li>8. Broken defined names (<code>sasas</code>, <code>SH</code>, <code>ss</code>) are safely ignored during workbook import.</li>
          </ul>
        </div>
      </div>
    </div>
  );
};
