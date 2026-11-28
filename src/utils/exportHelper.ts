import * as XLSX from 'xlsx';
import {
  DailyPlan,
  Factory,
  PlanCard,
  ProcessKey,
  ProductionLine,
  Unit
} from '../types';
import {
  PROCESS_LABELS,
  PROCESS_ORDER,
  calcPlanAmountTk,
  calcPlanMinutes,
  formatDisplayShort
} from './planningEngine';

/**
 * Parses an uploaded Excel (.xlsx, .xls, .csv) file into JSON objects.
 */
export async function parseExcelFile(file: File): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const json = XLSX.utils.sheet_to_json(worksheet);
        resolve(json);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = err => reject(err);
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Reads either a .csv text file or converts the first sheet of .xlsx/.xls into CSV text
 * so parseTuragPlanCsv() can parse both Turag Excel and CSV workbooks seamlessly.
 */
export async function readSpreadsheetAsCsvText(file: File): Promise<string> {
  if (file.name.toLowerCase().endsWith('.csv')) {
    return file.text();
  }
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_csv(worksheet);
}

/**
 * Downloads a sample Excel import template for Production Plans or Orders.
 */
export function downloadSampleTemplate(type: 'plans' | 'orders'): void {
  let sampleData: any[] = [];
  let fileName = '';

  if (type === 'plans') {
    fileName = 'Turag_Production_Plan_Import_Template.xlsx';
    sampleData = [
      {
        'PO Number': '7269',
        'Buyer': 'TARGET',
        'Style Code': '16',
        'Category': 'Basic T-Shirt',
        'Color': 'Navy Blue',
        'Combo': 'Main',
        'Route': 'Solid',
        'Order Qty': 12000,
        'SMV': 8.5,
        'FOB ($)': 2.45,
        'CM (Tk)': 85,
        'Start Date': '2026-11-15',
        'End Date': '2026-11-28',
        'Line No': '1',
        'Present Status': 'Cutting',
        'ETD': '2026-12-05'
      },
      {
        'PO Number': '7368',
        'Buyer': 'CLOVER (Next)',
        'Style Code': '2002',
        'Category': 'Polo Shirt',
        'Color': 'White',
        'Combo': 'Solid',
        'Route': 'Prt+Emb',
        'Order Qty': 10000,
        'SMV': 14.2,
        'FOB ($)': 3.60,
        'CM (Tk)': 125,
        'Start Date': '2026-11-20',
        'End Date': '2026-12-05',
        'Line No': '2',
        'Present Status': 'Printing',
        'ETD': '2026-12-12'
      }
    ];
  } else {
    fileName = 'Turag_Order_Database_Import_Template.xlsx';
    sampleData = [
      {
        'PO Number': '7855',
        'ERP No': '7855',
        'Buyer': 'Tchibo',
        'Merchandiser': 'Tanvir',
        'Style Code': '5002',
        'Item': 'Fleece Hoodie',
        'Route': 'Prt',
        'Order Qty': 15000,
        'SMV': 20.87,
        'FOB ($)': 5.80,
        'CM (Tk)': 185,
        'Ship Date': '2026-12-20'
      }
    ];
  }

  const worksheet = XLSX.utils.json_to_sheet(sampleData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Import Template');
  XLSX.writeFile(workbook, fileName);
}

/**
 * Exports data to Excel spreadsheet.
 */
export function exportToExcel(data: any[], fileName: string, sheetName: string = 'Data'): void {
  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
}

/**
 * Exports data to CSV file.
 */
export function exportToCSV(data: any[], fileName: string): void {
  const worksheet = XLSX.utils.json_to_sheet(data);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${fileName}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Prepares formatted dataset for Production Schedule Report Export.
 */
export function formatProductionScheduleForExport(
  plans: PlanCard[],
  lines: ProductionLine[]
): any[] {
  const lineMap = new Map<string, string>();
  lines.forEach(l => lineMap.set(l.id, l.lineNo));

  return plans.map(p => {
    const lineNo = lineMap.get(p.lineId) || p.lineId || 'Unallocated';
    const sewBal = Math.max(0, p.orderQty - p.sewnQty);
    const totalFobValue = p.orderQty * p.fob;
    const cmTk = p.cmPerPc ?? Math.round(p.cm * 120);
    const totalCmTk = calcPlanAmountTk(p.orderQty, cmTk);

    return {
      'PO / ERP #': p.erpNos?.length ? p.erpNos.join('/') : p.poNumber,
      'Buyer': p.buyer,
      'Merchandiser': p.merchandiser || '—',
      'Style': p.style,
      'Item / Category': p.item || p.category,
      'Route': p.route || 'Solid',
      'Line': lineNo,
      'Priority': p.priority ?? 1,
      'Order Qty': p.orderQty,
      'Sewn Qty': p.sewnQty,
      'Sew Balance': sewBal,
      'SMV': p.smv,
      'Day Target (pcs)': p.dayTarget || p.plannedPcsPerDay || 0,
      'Plan Min': calcPlanMinutes(p.orderQty, p.smv),
      'CM (Tk/pc)': cmTk,
      'Total CM (Tk)': totalCmTk,
      'FOB ($/pc)': p.fob,
      'Total FOB ($)': totalFobValue,
      'PSD': p.startDate,
      'PED': p.endDate,
      'Ship Date': p.shipDate || p.updatedEtd || p.etd,
      'Run Status': p.runStatus,
      'Present Status': p.presentStatus
    };
  });
}

/**
 * Exports the 8-row FRP Process Timeline for a single allocation into an .xlsx file
 * matching the "Logic for Production Plan" sheet structure.
 */
export function exportFrpTimelineToExcel(params: {
  card: PlanCard;
  lineNo: string;
  processPlans: Record<ProcessKey, DailyPlan[]>;
  dates: string[];
}): void {
  const { card, lineNo, processPlans, dates } = params;

  const headerRow = [
    'Particular',
    'ERP / PO',
    'Line',
    'Route',
    ...dates.map(d => formatDisplayShort(d)),
    'Total Pcs'
  ];

  const rows: (string | number)[][] = [
    [`Logic for Production Plan — PO/ERP ${card.erpNos?.join('/') || card.poNumber} (${card.buyer} · ${card.item || card.category})`],
    [],
    headerRow
  ];

  PROCESS_ORDER.forEach(proc => {
    const entries = processPlans[proc] || [];
    const byDate = new Map(entries.map(e => [e.date, e.planQty]));
    const rowSum = entries.reduce((s, e) => s + e.planQty, 0);
    rows.push([
      PROCESS_LABELS[proc],
      card.erpNos?.join('/') || card.poNumber,
      lineNo,
      card.route || 'Solid',
      ...dates.map(d => byDate.get(d) || ''),
      rowSum || ''
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'FRP Process Timeline');
  XLSX.writeFile(wb, `Turag_FRP_${card.poNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`);
}

/**
 * Exports the full Turag Day-wise Plan Grid (matching the attached Nov-2026 Excel layout)
 * with Line Total, Unit Total, Factory Total, and Grand Total subtotals.
 */
export function exportDayWisePlanGridToExcel(params: {
  plans: PlanCard[];
  lines: ProductionLine[];
  factories: Factory[];
  units: Unit[];
  dailyPlansByCard: Record<string, Record<ProcessKey, DailyPlan[]>>;
  workingDates: string[];
  process: ProcessKey;
  monthLabel: string;
}): void {
  const { plans, lines, factories, units, dailyPlansByCard, workingDates, process, monthLabel } = params;

  const lineMap = new Map(lines.map(l => [l.id, l]));
  const facMap = new Map(factories.map(f => [f.id, f]));
  const unitMap = new Map(units.map(u => [u.id, u]));

  const headers = [
    'Factory',
    'Unit',
    'Line No.',
    'Priority',
    'Buyer',
    'ERP No.',
    'Merchandiser',
    'Item',
    'Order Qty',
    'SMV',
    'Route',
    'Operators',
    'Helpers',
    'Hours',
    'Plan Eff %',
    'Day Target',
    'PSD',
    'PED',
    'Ship Date',
    ...workingDates.map(d => formatDisplayShort(d)),
    `${monthLabel} Total Plan (Pcs)`,
    `${monthLabel} Total Plan (Min)`,
    'Total Amount in TK'
  ];

  const aoa: (string | number)[][] = [
    [`TURAG Garments — ${PROCESS_LABELS[process]} Day-Wise Plan (${monthLabel})`],
    [],
    headers
  ];

  // Group allocated plans by Factory -> Unit -> Line
  const allocated = plans.filter(p => p.lineId && lineMap.has(p.lineId));
  const byFactory = new Map<string, PlanCard[]>();
  allocated.forEach(p => {
    const line = lineMap.get(p.lineId)!;
    const facId = line.factoryId || line.plantId;
    const arr = byFactory.get(facId) || [];
    arr.push(p);
    byFactory.set(facId, arr);
  });

  const grandDaySums: Record<string, number> = {};
  let grandPcs = 0;
  let grandMin = 0;
  let grandTk = 0;

  byFactory.forEach((facPlans, facId) => {
    const fac = facMap.get(facId);
    const facName = fac?.name || facId;
    const facDaySums: Record<string, number> = {};
    let facPcs = 0;
    let facMin = 0;
    let facTk = 0;

    // Group by unit
    const byUnit = new Map<string, PlanCard[]>();
    facPlans.forEach(p => {
      const line = lineMap.get(p.lineId)!;
      const uId = line.unitId || line.floorId;
      const arr = byUnit.get(uId) || [];
      arr.push(p);
      byUnit.set(uId, arr);
    });

    byUnit.forEach((unitPlans, unitId) => {
      const unit = unitMap.get(unitId);
      const unitName = unit?.name || unitId;
      const unitDaySums: Record<string, number> = {};
      let unitPcs = 0;
      let unitMin = 0;
      let unitTk = 0;

      // Group by line
      const byLine = new Map<string, PlanCard[]>();
      unitPlans.forEach(p => {
        const arr = byLine.get(p.lineId) || [];
        arr.push(p);
        byLine.set(p.lineId, arr);
      });

      byLine.forEach((linePlans, lineId) => {
        const line = lineMap.get(lineId)!;
        const lineDaySums: Record<string, number> = {};
        let linePcs = 0;
        let lineMin = 0;
        let lineTk = 0;

        const sorted = [...linePlans].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
        sorted.forEach(card => {
          const procDays = dailyPlansByCard[card.id]?.[process] || [];
          const dayLookup = new Map(procDays.map(d => [d.date, d.planQty]));

          let rowPcs = 0;
          const dayValues = workingDates.map(d => {
            const q = dayLookup.get(d) || 0;
            rowPcs += q;
            lineDaySums[d] = (lineDaySums[d] || 0) + q;
            unitDaySums[d] = (unitDaySums[d] || 0) + q;
            facDaySums[d] = (facDaySums[d] || 0) + q;
            grandDaySums[d] = (grandDaySums[d] || 0) + q;
            return q > 0 ? q : '';
          });

          const rowMin = calcPlanMinutes(rowPcs, card.smv || 0);
          const cmTk = card.cmPerPc ?? Math.round((card.cm || 0) * 120);
          const rowTk = calcPlanAmountTk(rowPcs, cmTk);

          linePcs += rowPcs;
          lineMin += rowMin;
          lineTk += rowTk;
          unitPcs += rowPcs;
          unitMin += rowMin;
          unitTk += rowTk;
          facPcs += rowPcs;
          facMin += rowMin;
          facTk += rowTk;
          grandPcs += rowPcs;
          grandMin += rowMin;
          grandTk += rowTk;

          aoa.push([
            facName,
            unitName,
            line.lineNo,
            card.priority ?? 1,
            card.buyer,
            card.erpNos?.join('/') || card.poNumber,
            card.merchandiser || '',
            card.item || card.category,
            card.originalQty || card.orderQty,
            card.smv,
            card.route || 'Solid',
            card.operators ?? line.operators ?? 0,
            card.helpers ?? line.helpers ?? 0,
            card.hoursPerDay ?? line.workingHours,
            card.planEff ?? card.efficiencyPercent ?? line.targetEfficiency,
            card.dayTarget ?? card.plannedPcsPerDay ?? 0,
            card.startDate,
            card.endDate,
            card.shipDate || card.updatedEtd || card.etd,
            ...dayValues,
            rowPcs,
            rowMin,
            rowTk
          ]);
        });

        // Line Total
        aoa.push([
          '',
          '',
          `${line.lineNo} Total`,
          '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
          ...workingDates.map(d => lineDaySums[d] || ''),
          linePcs,
          lineMin,
          lineTk
        ]);
      });

      // Unit Total
      aoa.push([
        '',
        `${unitName} Total`,
        '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
        ...workingDates.map(d => unitDaySums[d] || ''),
        unitPcs,
        unitMin,
        unitTk
      ]);
    });

    // Factory Total
    aoa.push([
      `${facName} Total`,
      '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
      ...workingDates.map(d => facDaySums[d] || ''),
      facPcs,
      facMin,
      facTk
    ]);
  });

  // Grand Total
  aoa.push([
    'Grand Total',
    '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
    ...workingDates.map(d => grandDaySums[d] || ''),
    grandPcs,
    grandMin,
    grandTk
  ]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Day-Wise Plan');
  XLSX.writeFile(wb, `Turag_DayWise_Plan_${process}_${monthLabel.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`);
}
