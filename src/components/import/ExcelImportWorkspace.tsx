import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  parseExcelFile,
  downloadSampleTemplate,
  readSpreadsheetAsCsvText
} from '../../utils/exportHelper';
import {
  ParsedTuragCsvResult,
  formatLacCrore,
  parseTuragPlanCsv
} from '../../utils/planningEngine';
import {
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Download,
  History,
  FileText,
  Sparkles,
  ArrowRight,
  Eye
} from 'lucide-react';
import { assetUrl } from '../../utils/apiUrl';

const ATTACHED_NOV_2026_CSV_PATH = assetUrl(
  'assets/aistudio/Sewing_line_Production_Plan_Month_Of_Nov-2026__Turag__cd5cb797.csv'
);

export const ExcelImportWorkspace: React.FC = () => {
  const {
    addPlan,
    addImportLog,
    importLogs,
    lines,
    userRole,
    accessRole,
    importTuragCsvRows,
    setActiveTab
  } = useApp();

  const isAdmin = accessRole === 'Admin';

  const [targetModule, setTargetModule] = useState<'Planning Board' | 'Order Database'>('Planning Board');
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadStatus, setUploadStatus] = useState<{ message: string; isError?: boolean } | null>(null);

  // Turag Monthly Sewing Plan Parsed Preview State
  const [turagPreview, setTuragPreview] = useState<{
    fileName: string;
    parsed: ParsedTuragCsvResult;
  } | null>(null);
  const [replaceExisting, setReplaceExisting] = useState<boolean>(true);
  const [showAllPreviewRows, setShowAllPreviewRows] = useState<boolean>(false);
  const [isLoadingSample, setIsLoadingSample] = useState<boolean>(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setUploadStatus(null);
      setTuragPreview(null);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
      setUploadStatus(null);
      setTuragPreview(null);
    }
  };

  const handleLoadAttachedNov2026 = async () => {
    setIsLoadingSample(true);
    setUploadStatus(null);
    try {
      const res = await fetch(ATTACHED_NOV_2026_CSV_PATH);
      if (!res.ok) {
        throw new Error(`Could not fetch attached CSV (HTTP ${res.status})`);
      }
      const csvText = await res.text();
      const parsed = parseTuragPlanCsv(csvText, 2026);
      setTuragPreview({
        fileName: 'Sewing line Production Plan Month Of Nov-2026 (Turag).csv',
        parsed
      });
      setReplaceExisting(true);
      setShowAllPreviewRows(false);
    } catch (err: any) {
      setUploadStatus({
        message: `Failed to load attached Nov-2026 CSV: ${err.message || 'Unknown error'}`,
        isError: true
      });
    } finally {
      setIsLoadingSample(false);
    }
  };

  const processUploadedFile = async () => {
    if (!file) return;
    setIsUploading(true);
    setUploadStatus(null);

    try {
      // First check if file matches Turag Monthly Sewing Plan workbook format
      const csvText = await readSpreadsheetAsCsvText(file);
      const looksLikeTuragPlan =
        csvText.includes('Factory') &&
        (csvText.includes('Line No.') || csvText.includes('Day Target') || csvText.includes('Total Plan (Pcs)'));

      if (looksLikeTuragPlan) {
        const parsed = parseTuragPlanCsv(csvText, 2026);
        if (parsed.rows.length > 0) {
          setTuragPreview({ fileName: file.name, parsed });
          setShowAllPreviewRows(false);
          setIsUploading(false);
          return;
        }
      }

      // Fallback: generic flat Excel / CSV rows
      const rows = await parseExcelFile(file);
      if (!rows || rows.length === 0) {
        setUploadStatus({ message: 'The uploaded file is empty or could not be parsed.', isError: true });
        setIsUploading(false);
        return;
      }

      let validCount = 0;
      const duplicateCount = 0;

      rows.forEach((row: any) => {
        const poNumber = String(row['PO Number'] || row['PO'] || row['ERP No'] || `PO-${Math.floor(10000 + Math.random() * 90000)}`);
        const buyer = String(row['Buyer'] || 'TARGET');
        const style = String(row['Style Code'] || row['Style'] || 'STD-2026');
        const category = String(row['Category'] || row['Item'] || 'Basic T-Shirt');
        const color = String(row['Color'] || row['Colour'] || 'Assorted');
        const combo = String(row['Combo'] || 'Main');
        const routeRaw = String(row['Route'] || 'Solid');
        const route =
          routeRaw === 'Prt' || routeRaw === 'Emb' || routeRaw === 'Prt+Emb' ? routeRaw : 'Solid';
        const orderQty = Number(row['Order Qty'] || row['Quantity'] || 10000);
        const smv = Number(row['SMV'] || 8.5);
        const fob = Number(row['FOB ($)'] || row['FOB'] || 5.0);
        const cmTk = Number(row['CM (Tk)'] || 0);
        const cm = cmTk > 0 ? Number((cmTk / 120).toFixed(2)) : Number(row['CM ($)'] || row['CM'] || 1.25);
        const startDate = String(row['Start Date'] || '2026-11-15');
        const endDate = String(row['End Date'] || '2026-11-28');
        const etd = String(row['ETD'] || row['PO ETD'] || row['Ship Date'] || '2026-12-05');
        const lineNoInput = String(row['Line No'] || row['Line'] || '');

        const matchedLine = lineNoInput
          ? lines.find(l => l.lineNo.toLowerCase() === lineNoInput.toLowerCase()) || lines[0]
          : targetModule === 'Order Database'
          ? undefined
          : lines[0];

        addPlan({
          poNumber,
          erpNos: /^\d{4}$/.test(poNumber) ? [poNumber] : [],
          buyer,
          merchandiser: row['Merchandiser'] ? String(row['Merchandiser']) : undefined,
          style,
          item: category,
          category,
          color,
          combo,
          route,
          orderQty,
          originalQty: orderQty,
          sewnQty: 0,
          shippedQty: 0,
          smv,
          fob,
          cm,
          cmPerPc: cmTk > 0 ? cmTk : Math.round(cm * 120),
          startDate,
          endDate,
          lineId: matchedLine ? matchedLine.id : '',
          presentStatus: 'Cutting',
          runStatus: 'Not started',
          etd,
          updatedEtd: etd,
          shipDate: etd
        });

        validCount++;
      });

      addImportLog({
        fileName: file.name,
        targetModule,
        totalRows: rows.length,
        validRows: validCount,
        duplicateCount,
        timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
        userRole,
        status: 'Success'
      });

      setUploadStatus({
        message: `Successfully imported ${validCount} row(s) into ${targetModule}!`
      });
      setFile(null);
    } catch (err: any) {
      setUploadStatus({
        message: `Error parsing spreadsheet: ${err.message || 'Invalid file format'}`,
        isError: true
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleConfirmTuragImport = () => {
    if (!turagPreview || !isAdmin) return;
    importTuragCsvRows(turagPreview.parsed.rows, turagPreview.fileName, replaceExisting);
    setUploadStatus({
      message: `Imported ${turagPreview.parsed.rows.length} Turag line allocations (${turagPreview.parsed.grandTotal.pcs.toLocaleString()} pcs) and auto-generated FRP process timelines!`
    });
    setTuragPreview(null);
    setFile(null);
  };

  const turagFactoryTotals = turagPreview?.parsed.factoryTotals['Turag'];
  const previewRowsToRender = turagPreview
    ? showAllPreviewRows
      ? turagPreview.parsed.rows
      : turagPreview.parsed.rows.slice(0, 25)
    : [];

  return (
    <div className="w-full flex flex-col gap-4 p-4 bg-[var(--color-bg)] text-[var(--color-text)] min-h-[calc(100vh-96px)]">
      {/* Header + Quick Load Nov-2026 Turag CSV Banner */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-text)] flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
            <span>Excel / CSV File Upload &amp; Turag Monthly Plan Importer</span>
          </h2>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Import real Turag Sewing Line Production Plan workbooks (.csv / .xlsx) with automatic Factory → Unit → Line creation &amp; FRP timeline generation
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadAttachedNov2026}
          disabled={isLoadingSample}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-sm transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          <span>{isLoadingSample ? 'Parsing Nov-2026 CSV…' : 'Load Attached Nov-2026 Turag Plan'}</span>
        </button>
      </div>

      {/* Turag Monthly Workbook Parsed Preview & Reconciliation Panel */}
      {turagPreview && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-emerald-500/50 p-5 shadow-md space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold uppercase">
                  Turag Plan Workbook Detected
                </span>
                <span className="font-mono text-xs font-bold text-[var(--color-text)]">
                  {turagPreview.fileName}
                </span>
              </div>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                Parsed <strong>{turagPreview.parsed.rows.length}</strong> allocation rows across{' '}
                <strong>{Object.keys(turagPreview.parsed.factoryTotals).length}</strong> factories and{' '}
                <strong>{turagPreview.parsed.workingDates.length}</strong> working days.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--color-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={e => setReplaceExisting(e.target.checked)}
                  className="rounded border-[var(--color-border)]"
                />
                <span>Replace existing plans</span>
              </label>

              <button
                type="button"
                onClick={() => setTuragPreview(null)}
                className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!isAdmin}
                onClick={handleConfirmTuragImport}
                title={isAdmin ? 'Import rows and run FRP auto-plan' : 'Admin role required'}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Import &amp; Auto-Plan ({turagPreview.parsed.rows.length} Rows)</span>
              </button>
            </div>
          </div>

          {/* Reconciliation Totals Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] font-bold uppercase text-[var(--color-text-muted)]">Turag Total Pcs</div>
              <div className="text-lg font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                {(turagFactoryTotals?.pcs || 0).toLocaleString()}
              </div>
              <div className="text-[10px] text-[var(--color-text-muted)] font-mono">
                {formatLacCrore(turagFactoryTotals?.pcs || 0)} pcs
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] font-bold uppercase text-[var(--color-text-muted)]">Turag Total Min</div>
              <div className="text-lg font-extrabold font-mono text-sky-600 dark:text-sky-400 mt-0.5">
                {(turagFactoryTotals?.min || 0).toLocaleString()}
              </div>
              <div className="text-[10px] text-[var(--color-text-muted)] font-mono">
                {formatLacCrore(turagFactoryTotals?.min || 0)} min
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] font-bold uppercase text-[var(--color-text-muted)]">Turag Total Amount (Tk)</div>
              <div className="text-lg font-extrabold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                {(turagFactoryTotals?.tk || 0).toLocaleString()}
              </div>
              <div className="text-[10px] text-[var(--color-text-muted)] font-mono">
                {formatLacCrore(turagFactoryTotals?.tk || 0)} Tk
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] font-bold uppercase text-[var(--color-text-muted)]">Grand Total (All Factories)</div>
              <div className="text-lg font-extrabold font-mono text-[var(--color-text)] mt-0.5">
                {turagPreview.parsed.grandTotal.pcs.toLocaleString()} pcs
              </div>
              <div className="text-[10px] text-[var(--color-text-muted)] font-mono">
                {Object.entries(turagPreview.parsed.factoryTotals)
                  .map(([k, v]) => `${k}: ${(v.pcs / 1000).toFixed(0)}k`)
                  .join(' · ')}
              </div>
            </div>
          </div>

          {/* Validation Warnings */}
          {turagPreview.parsed.errors.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/35 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {turagPreview.parsed.errors.length} data validation warning(s) flagged (missing routes defaulted to Solid, malformed ERPs preserved):
                </span>
              </div>
              <div className="max-h-24 overflow-y-auto space-y-0.5 text-[11px] font-mono text-[var(--color-text-muted)] pl-5">
                {turagPreview.parsed.errors.slice(0, 12).map((e, idx) => (
                  <div key={idx}>
                    Row {e.rowIndex}: {e.message}
                  </div>
                ))}
                {turagPreview.parsed.errors.length > 12 && (
                  <div className="text-amber-500 font-semibold">
                    …and {turagPreview.parsed.errors.length - 12} more warning(s) (view full details in Reports → Exceptions)
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Parsed Rows Preview Table */}
          <div className="overflow-x-auto max-h-72 border border-[var(--color-border)] rounded-lg">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="sticky top-0 bg-[var(--color-surface-2)] text-[var(--color-text-muted)] font-bold border-b border-[var(--color-border)]">
                <tr>
                  <th className="p-2">Factory</th>
                  <th className="p-2">Unit</th>
                  <th className="p-2">Line</th>
                  <th className="p-2">P#</th>
                  <th className="p-2">Buyer</th>
                  <th className="p-2">ERP</th>
                  <th className="p-2">Item</th>
                  <th className="p-2">Route</th>
                  <th className="p-2 text-right">SMV</th>
                  <th className="p-2 text-right">Day Target</th>
                  <th className="p-2">PSD → PED</th>
                  <th className="p-2 text-right">Month Pcs</th>
                  <th className="p-2 text-right">Amount (Tk)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {previewRowsToRender.map(r => (
                  <tr key={`${r.rowIndex}-${r.lineNo}-${r.priority}`} className="hover:bg-[var(--color-surface-2)]/50">
                    <td className="p-2 font-semibold">{r.factory}</td>
                    <td className="p-2 text-[var(--color-text-muted)]">{r.unit}</td>
                    <td className="p-2 font-mono font-bold text-sky-500">{r.lineNo}</td>
                    <td className="p-2 font-mono">{r.priority}</td>
                    <td className="p-2">{r.buyer}</td>
                    <td className="p-2 font-mono">{r.erpNos.join('/') || r.erpRaw}</td>
                    <td className="p-2 max-w-[160px] truncate">{r.item}</td>
                    <td className="p-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          r.route === 'Solid'
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        }`}
                      >
                        {r.route}
                      </span>
                    </td>
                    <td className="p-2 text-right font-mono">{r.smv}</td>
                    <td className="p-2 text-right font-mono font-bold">{r.dayTarget.toLocaleString()}</td>
                    <td className="p-2 font-mono whitespace-nowrap text-[10px]">
                      {r.sewingStartDate} → {r.sewingEndDate}
                    </td>
                    <td className="p-2 text-right font-mono font-bold">{r.monthTotalPcs.toLocaleString()}</td>
                    <td className="p-2 text-right font-mono">{r.monthTotalTk.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {turagPreview.parsed.rows.length > 25 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllPreviewRows(prev => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-semibold text-sky-500 hover:underline cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>
                  {showAllPreviewRows
                    ? 'Show first 25 rows'
                    : `Show all ${turagPreview.parsed.rows.length} rows`}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {uploadStatus && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
            uploadStatus.isError
              ? 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {uploadStatus.isError ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{uploadStatus.message}</span>
          </div>
          {!uploadStatus.isError && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('planning')}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
              >
                <span>Open Planning Board</span>
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-text)] font-bold cursor-pointer"
              >
                <span>View Day-Wise Grid</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left Uploader Card */}
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 shadow-2xs flex flex-col gap-4 lg:col-span-1">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text)]">
            1. Select Import Destination
          </h3>

          <div className="flex gap-2 p-1 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg text-xs font-semibold">
            <button
              onClick={() => setTargetModule('Planning Board')}
              className={`flex-1 py-1.5 rounded-md transition-colors cursor-pointer ${
                targetModule === 'Planning Board'
                  ? 'bg-[var(--color-surface)] text-sky-500 shadow-xs border border-[var(--color-border)]'
                  : 'text-[var(--color-text-muted)]'
              }`}
            >
              Planning Board
            </button>
            <button
              onClick={() => setTargetModule('Order Database')}
              className={`flex-1 py-1.5 rounded-md transition-colors cursor-pointer ${
                targetModule === 'Order Database'
                  ? 'bg-[var(--color-surface)] text-sky-500 shadow-xs border border-[var(--color-border)]'
                  : 'text-[var(--color-text-muted)]'
              }`}
            >
              Order Database
            </button>
          </div>

          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text)] pt-1">
            2. Download Sample Import Template
          </h3>

          <div className="flex flex-col gap-2">
            <button
              onClick={() => downloadSampleTemplate('plans')}
              className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-xs font-medium transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-500" />
                <span>Production Schedule Template (.xlsx)</span>
              </div>
              <Download className="w-4 h-4 text-[var(--color-text-muted)]" />
            </button>

            <button
              onClick={() => downloadSampleTemplate('orders')}
              className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-xs font-medium transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-500" />
                <span>Order Database Template (.xlsx)</span>
              </div>
              <Download className="w-4 h-4 text-[var(--color-text-muted)]" />
            </button>
          </div>

          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text)] pt-1">
            3. Upload Excel / CSV Spreadsheet
          </h3>

          <div
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className="border-2 border-dashed border-[var(--color-border)] hover:border-sky-500 rounded-xl p-6 flex flex-col items-center justify-center text-center transition-colors bg-[var(--color-surface-2)]/50"
          >
            <UploadCloud className="w-8 h-8 text-sky-500 mb-2" />
            <p className="text-xs font-semibold text-[var(--color-text)]">
              Drag &amp; Drop Turag .csv or .xlsx workbook here
            </p>
            <p className="text-[11px] text-[var(--color-text-muted)] mt-1">
              Auto-detects Turag Monthly Sewing Plans or standard PO tables
            </p>
            <input
              type="file"
              accept=".xlsx, .xls, .csv"
              onChange={handleFileChange}
              className="hidden"
              id="file-input"
            />
            <label
              htmlFor="file-input"
              className="mt-3 px-3 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-300 bg-sky-500/10 rounded-lg cursor-pointer border border-sky-500/35 hover:bg-sky-500/20"
            >
              Choose File
            </label>
          </div>

          {file && (
            <div className="p-3 bg-sky-500/10 rounded-lg border border-sky-500/35 flex items-center justify-between gap-2 text-xs">
              <span className="font-mono font-semibold text-[var(--color-text)] truncate">
                {file.name} ({(file.size / 1024).toFixed(1)} KB)
              </span>
              <button
                onClick={processUploadedFile}
                disabled={isUploading || !isAdmin}
                className="px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-md shadow-xs transition-colors shrink-0 cursor-pointer"
              >
                {isUploading ? 'Parsing...' : 'Parse & Preview'}
              </button>
            </div>
          )}
        </div>

        {/* Right Upload History Log */}
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 shadow-2xs flex flex-col gap-4 lg:col-span-2">
          <div className="flex items-center justify-between border-b pb-3 border-[var(--color-border)]">
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-[var(--color-text)]">
              <History className="w-4 h-4 text-[var(--color-text-muted)]" />
              <span>Import History Log &amp; Validation Audit</span>
            </h3>
            <span className="text-xs font-mono font-bold text-[var(--color-text-muted)]">
              {importLogs.length} Total Logs
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] font-bold border-b border-[var(--color-border)]">
                  <th className="p-2.5">Filename</th>
                  <th className="p-2.5">Target Module</th>
                  <th className="p-2.5 text-right">Total Rows</th>
                  <th className="p-2.5 text-right">Valid Rows</th>
                  <th className="p-2.5 text-right">Duplicates</th>
                  <th className="p-2.5">Timestamp</th>
                  <th className="p-2.5">Role</th>
                  <th className="p-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] font-medium">
                {importLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-[var(--color-text-muted)]">
                      No spreadsheets imported yet.
                    </td>
                  </tr>
                ) : (
                  importLogs.map(log => (
                    <tr key={log.id} className="hover:bg-[var(--color-surface-2)]/50">
                      <td className="p-2.5 font-mono font-bold text-sky-600 dark:text-sky-400">
                        {log.fileName}
                      </td>
                      <td className="p-2.5">{log.targetModule}</td>
                      <td className="p-2.5 text-right font-mono">{log.totalRows}</td>
                      <td className="p-2.5 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                        {log.validRows}
                      </td>
                      <td className="p-2.5 text-right font-mono text-amber-500">{log.duplicateCount}</td>
                      <td className="p-2.5 text-[11px] font-mono whitespace-nowrap text-[var(--color-text-muted)]">
                        {log.timestamp}
                      </td>
                      <td className="p-2.5 text-[11px]">{log.userRole}</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
