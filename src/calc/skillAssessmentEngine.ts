/**
 * Deterministic Calculation & Parsing Engine for Turag Operator Skill Matrix V7.
 * Handles:
 * - Turag HR Employee CSV parsing (DD-MMM-YYYY & YYYY-MM-DD dates)
 * - Auto Service Length calculation (Join Date vs Assessment Date)
 * - Daily Production Target (SMV/SMB), Efficiency %, DHU/DGU % & Quality Accuracy %
 * - Process-level weighted skill % calculation
 * - Quarterly Review rollup (Q1, Q2, Q3, Q4) & 4-Quarter Yearly Rating summation
 * - Eligible Grade & Promotion/Training Recommendation engine
 */

import {
  DailyOperatorProductionDhuEntry,
  EmployeeMasterRecord,
  GradeMarkingRule,
  OperationLibraryItem,
  OperatorAssessmentDecision,
  OperatorGradeCode,
  OperatorQuarterlyAssessment,
  OperatorYearlyAssessment,
  ProcessLevel,
  ProcessSkillBreakdown,
  QuarterId,
  QuarterlyAttendanceBehavioralRecord,
  SkillMatrixSettings
} from '../types/skillAssessment';

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11
};

export const QUARTERS: QuarterId[] = ['Q1', 'Q2', 'Q3', 'Q4'];

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

/**
 * Parses Turag CSV date strings like "08-Nov-2025", "12-May-2012", "2024-03-15", or "15/03/2024"
 * into normalized ISO YYYY-MM-DD format.
 */
export function parseTuragDateToIso(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';

  // Already YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = String(Number(isoMatch[2])).padStart(2, '0');
    const d = String(Number(isoMatch[3])).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g. 08-Nov-2025)
  const dmyText = s.match(/^(\d{1,2})[-\/\s]([A-Za-z]{3,4})[-\/\s](\d{2,4})$/);
  if (dmyText) {
    const day = Number(dmyText[1]);
    const mon = MONTH_MAP[dmyText[2].toLowerCase()];
    let year = Number(dmyText[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (mon !== undefined && day >= 1 && day <= 31) {
      return `${year}-${String(mon + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyNum = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
  if (dmyNum) {
    const p1 = Number(dmyNum[1]);
    const p2 = Number(dmyNum[2]);
    const y = Number(dmyNum[3]);
    const day = p1 > 12 ? p1 : p1;
    const month = p1 > 12 ? p2 : p2;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

export function getQuarterFromIsoDate(isoDate: string): { year: number; quarter: QuarterId } {
  const clean = parseTuragDateToIso(isoDate) || new Date().toISOString().slice(0, 10);
  const parts = clean.split('-');
  const year = Number(parts[0]) || new Date().getFullYear();
  const month = Number(parts[1]) || 1;
  let quarter: QuarterId = 'Q1';
  if (month >= 10) quarter = 'Q4';
  else if (month >= 7) quarter = 'Q3';
  else if (month >= 4) quarter = 'Q2';
  return { year, quarter };
}

export function getQuarterAssessmentDateIso(
  year: number,
  quarter: QuarterId,
  settings: SkillMatrixSettings
): string {
  const mmdd = settings.quarterCutoffMonthDay[quarter] || (
    quarter === 'Q1' ? '03-31' : quarter === 'Q2' ? '06-30' : quarter === 'Q3' ? '09-30' : '12-31'
  );
  return `${year}-${mmdd}`;
}

/**
 * Infers baseline Current Grade from Turag HR Designation when not explicitly overridden.
 */
export function inferGradeFromDesignation(designation: string): OperatorGradeCode {
  const d = String(designation || '').toLowerCase();
  if (d.includes('trainer') || d.includes('expert') || d.includes('master')) return 'A+';
  if (d.includes('sr.') || d.includes('senior')) return 'A';
  if (d.includes('jr.') || d.includes('junior')) return 'C';
  if (d.includes('asst') || d.includes('helper') || d.includes('trainee') || d.includes('loader')) {
    return 'D';
  }
  if (d.includes('operator')) return 'B';
  return 'C';
}

/**
 * Lightweight RFC-4180 compliant CSV line parser.
 */
export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses the attached Turag HR Employee CSV (2,758 records) into EmployeeMasterRecord[].
 */
export function parseTuragEmployeeCsv(
  csvText: string,
  source: 'csv' | 'imported' = 'csv',
  gradeOverrides?: Record<string, OperatorGradeCode>
): EmployeeMasterRecord[] {
  const lines = csvText.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const header = parseCsvLine(lines[0]).map(h => h.toLowerCase().replace(/\s+/g, ' ').trim());
  const colIdx = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = header.findIndex(h => h === c || h.includes(c));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const idxSn = colIdx(['s/n', 'sn', 'sl']);
  const idxEmpId = colIdx(['emp id', 'operator id', 'employee id', 'id']);
  const idxName = colIdx(['emp name', 'employee name', 'operator name', 'name']);
  const idxDesig = colIdx(['designation', 'role', 'title']);
  const idxCompany = colIdx(['company', 'unit']);
  const idxDept = colIdx(['department', 'dept']);
  const idxSection = colIdx(['section']);
  const idxSubSection = colIdx(['sub section', 'sewing line', 'line']);
  const idxJoinDate = colIdx(['join date', 'joining date', 'doj']);
  const idxCategory = colIdx(['category', 'type']);
  const idxGender = colIdx(['gender', 'sex']);
  const idxFactoryLine = colIdx(['factory sewing line']);
  const idxGrade = colIdx(['current grade', 'grade']);

  const records: EmployeeMasterRecord[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const empId = (idxEmpId >= 0 ? cols[idxEmpId] : '').trim();
    const empName = (idxName >= 0 ? cols[idxName] : '').trim();
    if (!empId || !empName || seen.has(empId)) continue;
    seen.add(empId);

    const designation = (idxDesig >= 0 ? cols[idxDesig] : 'Sewing M/C. Operator').trim();
    const joinDateRaw = (idxJoinDate >= 0 ? cols[idxJoinDate] : '').trim();
    const joinDateIso = parseTuragDateToIso(joinDateRaw);
    const rawGrade = idxGrade >= 0 ? (cols[idxGrade] || '').trim().toUpperCase() : '';
    const validGrade: OperatorGradeCode =
      rawGrade === 'A+' || rawGrade === 'A' || rawGrade === 'B' || rawGrade === 'C' || rawGrade === 'D'
        ? (rawGrade as OperatorGradeCode)
        : gradeOverrides?.[empId] || inferGradeFromDesignation(designation);

    records.push({
      sn: idxSn >= 0 ? Number(cols[idxSn]) || i : i,
      empId,
      empName,
      designation,
      company: (idxCompany >= 0 ? cols[idxCompany] : 'TGHML').trim() || 'TGHML',
      department: (idxDept >= 0 ? cols[idxDept] : 'Sewing').trim() || 'Sewing',
      section: (idxSection >= 0 ? cols[idxSection] : '').trim(),
      subSection: (idxSubSection >= 0 ? cols[idxSubSection] : '').trim() || 'Unassigned',
      joinDateRaw,
      joinDateIso,
      category: (idxCategory >= 0 ? cols[idxCategory] : 'Worker').trim() || 'Worker',
      gender: (idxGender >= 0 ? cols[idxGender] : '').trim(),
      factorySewingLine: idxFactoryLine >= 0 ? (cols[idxFactoryLine] || '').trim() : '',
      currentGrade: validGrade,
      source,
      active: true
    });
  }

  return records;
}

/**
 * Calculates Service Length in months & years label from Join Date to Assessment Date,
 * and maps it to a 0..100 Service Score based on Settings brackets.
 */
export function calculateServiceLengthAndScore(
  joinDateIso: string,
  assessmentDateIso: string,
  settings: SkillMatrixSettings
): { months: number; label: string; scorePct: number } {
  if (!joinDateIso) {
    return { months: 0, label: 'N/A', scorePct: 0 };
  }
  const start = new Date(`${joinDateIso}T00:00:00Z`);
  const end = new Date(`${assessmentDateIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { months: 0, label: 'N/A', scorePct: 0 };
  }

  let months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth());
  if (end.getUTCDate() < start.getUTCDate()) {
    months -= 1;
  }
  months = Math.max(0, months);

  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  const label =
    years > 0 ? `${years}y ${remMonths}m` : `${remMonths}m`;

  const matchedBracket = settings.serviceBrackets.find(
    b => months >= b.minMonths && (b.maxMonths === null || months <= b.maxMonths)
  );
  const scorePct = matchedBracket ? matchedBracket.scorePct : 50;

  return { months, label, scorePct: clamp(scorePct, 0, 100) };
}

/**
 * Calculates Target Qty from SMV (SMB) and Working Minutes, plus Daily Efficiency %.
 */
export function calculateDailyTargetAndEfficiency(
  smv: number,
  workingMinutes: number,
  actualQty: number
): { targetQty: number; efficiencyPct: number } {
  const safeSmv = Math.max(0.05, Number(smv) || 0.05);
  const safeMins = Math.max(1, Number(workingMinutes) || 480);
  const safeActual = Math.max(0, Number(actualQty) || 0);
  const targetQty = Math.max(1, Math.round(safeMins / safeSmv));
  const efficiencyPct = round2(((safeActual * safeSmv) / safeMins) * 100);
  return { targetQty, efficiencyPct };
}

/**
 * Calculates DHU/DGU % and maps it to Quality Accuracy % (0..100) using Settings rules.
 */
export function calculateDhuAndQualityAccuracy(
  checkedQty: number,
  defectCount: number,
  directDhuPct: number | null,
  settings: SkillMatrixSettings
): { dhuPct: number; qualityAccuracyPct: number } {
  let dhuPct = 0;
  if (directDhuPct !== null && Number.isFinite(directDhuPct) && checkedQty <= 0) {
    dhuPct = Math.max(0, round2(directDhuPct));
  } else if (checkedQty > 0) {
    dhuPct = Math.max(0, round2((Math.max(0, defectCount) / checkedQty) * 100));
  } else if (directDhuPct !== null && Number.isFinite(directDhuPct)) {
    dhuPct = Math.max(0, round2(directDhuPct));
  }

  let qualityAccuracyPct = 100;
  if (settings.dhuScoringMode === 'formula') {
    qualityAccuracyPct = clamp(round2(100 - dhuPct * (settings.dhuPenaltyMultiplier || 8)), 0, 100);
  } else {
    const sorted = [...settings.dhuBrackets].sort((a, b) => {
      if (a.maxDhuPct === null) return 1;
      if (b.maxDhuPct === null) return -1;
      return a.maxDhuPct - b.maxDhuPct;
    });
    const matched = sorted.find(b => b.maxDhuPct === null || dhuPct <= b.maxDhuPct);
    qualityAccuracyPct = matched ? clamp(matched.qualityAccuracyPct, 0, 100) : 50;
  }

  return { dhuPct, qualityAccuracyPct };
}

export function scoreAttendancePct(attendancePct: number, settings: SkillMatrixSettings): number {
  const safe = clamp(attendancePct, 0, 100);
  const sorted = [...settings.attendanceBrackets].sort(
    (a, b) => b.minAttendancePct - a.minAttendancePct
  );
  const matched = sorted.find(b => safe >= b.minAttendancePct);
  return matched ? clamp(matched.scorePct, 0, 100) : round2(safe);
}

/**
 * Resolves a Behaviour Rating (e.g. 'Excellent', 'Very Good', 'Good', 'Average', 'Poor')
 * or legacy numeric behavioralScorePct against Settings' C5 Behaviour Rules.
 */
export function resolveBehaviourRatingFromSettings(
  rating: string | undefined,
  fallbackScorePct: number | undefined,
  settings: SkillMatrixSettings
): {
  rating: string;
  marks: number;
  maxMarks: number;
  scorePct: number;
  guideline: string;
  hasSelection: boolean;
} {
  const maxMarks = Math.max(1, Number(settings.behaviourMaxMarks) || 5);
  const rules = settings.behaviourRatingRules || [];

  if (rating && rating.trim()) {
    const clean = rating.trim().toLowerCase();
    const matched = rules.find(r => r.rating.toLowerCase() === clean);
    if (matched) {
      const scorePct = clamp(round2((matched.marks / maxMarks) * 100), 0, 100);
      return {
        rating: matched.rating,
        marks: matched.marks,
        maxMarks,
        scorePct,
        guideline: matched.guideline,
        hasSelection: true
      };
    }
  }

  // Legacy numeric fallback: map closest rule if a positive scorePct exists
  if (typeof fallbackScorePct === 'number' && fallbackScorePct > 0 && rules.length > 0) {
    const targetMarks = (clamp(fallbackScorePct, 0, 100) / 100) * maxMarks;
    let best = rules[0];
    let minDiff = Math.abs(best.marks - targetMarks);
    for (const r of rules) {
      const diff = Math.abs(r.marks - targetMarks);
      if (diff < minDiff) {
        best = r;
        minDiff = diff;
      }
    }
    const scorePct = clamp(round2((best.marks / maxMarks) * 100), 0, 100);
    return {
      rating: best.rating,
      marks: best.marks,
      maxMarks,
      scorePct,
      guideline: best.guideline,
      hasSelection: true
    };
  }

  return {
    rating: '',
    marks: 0,
    maxMarks,
    scorePct: 0,
    guideline: '',
    hasSelection: false
  };
}

export function getProcessLevelRule(
  level: ProcessLevel,
  settings: SkillMatrixSettings
) {
  return (
    settings.processLevelRules.find(r => r.level === level) ||
    settings.processLevelRules[0] || {
      level,
      shortCode: 'BSC',
      weightFactor: 1,
      minSkillPct: 70,
      targetEfficiencyPct: 75,
      maxAllowedDhuPct: 5,
      gradePoints: 70
    }
  );
}

/**
 * Resolves Eligible Grade & Recommendation from Settings' Grade-wise Marking Criteria.
 */
export function resolveEligibleGrade(
  totalScore: number,
  efficiencyPct: number,
  dhuPct: number,
  distinctProcessCount: number,
  criticalProcessCount: number,
  settings: SkillMatrixSettings
): GradeMarkingRule {
  const sorted = [...settings.gradeMarkingRules].sort((a, b) => b.minScore - a.minScore);

  // Strict check: meets score, efficiency, DHU, and process criteria
  for (const rule of sorted) {
    const meetsScore = totalScore >= rule.minScore;
    const meetsEff = efficiencyPct >= rule.minEfficiencyPct;
    const meetsDhu = dhuPct <= rule.maxDhuPct;
    const meetsProc = distinctProcessCount >= rule.minProcessCount;
    const meetsCrit = criticalProcessCount >= rule.minCriticalProcessCount;
    if (meetsScore && meetsEff && meetsDhu && meetsProc && meetsCrit) {
      return rule;
    }
  }

  // Fallback by score band if process counts haven't been logged yet
  const byScore = sorted.find(r => totalScore >= r.minScore);
  return byScore || sorted[sorted.length - 1];
}

/**
 * Computes a complete Quarterly Assessment for a single operator.
 */
export function computeOperatorQuarterlyAssessment(
  employee: EmployeeMasterRecord,
  year: number,
  quarter: QuarterId,
  dailyEntries: DailyOperatorProductionDhuEntry[],
  qabRecord: QuarterlyAttendanceBehavioralRecord | undefined,
  operationMap: Map<string, OperationLibraryItem>,
  settings: SkillMatrixSettings,
  customAssessmentDateIso?: string
): OperatorQuarterlyAssessment {
  const assessmentDateIso =
    customAssessmentDateIso || getQuarterAssessmentDateIso(year, quarter, settings);

  const service = calculateServiceLengthAndScore(employee.joinDateIso, assessmentDateIso, settings);

  // Aggregate daily entries for this operator in this year+quarter
  const opEntries = dailyEntries.filter(
    e => e.empId === employee.empId && e.year === year && e.quarter === quarter
  );

  let totalTargetQty = 0;
  let totalActualQty = 0;
  let totalWorkingMinutes = 0;
  let totalEarnedMinutes = 0;
  let totalCheckedQty = 0;
  let totalDefects = 0;
  let directDhuSum = 0;
  let directDhuCount = 0;
  let hasEffEntries = false;
  let hasQualityEntries = false;

  const processAgg = new Map<
    string,
    {
      operationId: string;
      turagCode: string;
      gsdCode: string;
      operationName: string;
      processLevel: ProcessLevel;
      smv: number;
      entriesCount: number;
      totalTargetQty: number;
      totalActualQty: number;
      totalWorkingMinutes: number;
      totalEarnedMinutes: number;
      totalCheckedQty: number;
      totalDefects: number;
      dhuSum: number;
      dhuEntriesCount: number;
    }
  >();

  for (const e of opEntries) {
    const isEff = e.entryType !== 'quality';
    const isQual = e.entryType !== 'efficiency';

    if (isEff && e.workingMinutes > 0 && e.actualQty > 0) {
      hasEffEntries = true;
      totalTargetQty += e.targetQty;
      totalActualQty += e.actualQty;
      totalWorkingMinutes += e.workingMinutes;
      totalEarnedMinutes += e.actualQty * e.smv;
    }

    if (isQual) {
      hasQualityEntries = true;
      if (e.checkedQty > 0) {
        totalCheckedQty += e.checkedQty;
        totalDefects += e.defectCount;
      } else {
        directDhuSum += e.dhuPct;
        directDhuCount += 1;
      }
    }

    const opKey = e.operationId || e.turagCode || e.operationName;
    const libOp = operationMap.get(e.operationId);
    const procLevel: ProcessLevel = libOp?.processLevel || e.processLevel || 'Basic';
    const existing = processAgg.get(opKey);
    if (existing) {
      existing.entriesCount += 1;
      if (isEff && e.workingMinutes > 0 && e.actualQty > 0) {
        existing.totalTargetQty += e.targetQty;
        existing.totalActualQty += e.actualQty;
        existing.totalWorkingMinutes += e.workingMinutes;
        existing.totalEarnedMinutes += e.actualQty * e.smv;
      }
      if (isQual) {
        existing.totalCheckedQty += e.checkedQty;
        existing.totalDefects += e.defectCount;
        existing.dhuSum += e.dhuPct;
        existing.dhuEntriesCount += 1;
      }
    } else {
      processAgg.set(opKey, {
        operationId: e.operationId,
        turagCode: e.turagCode,
        gsdCode: e.gsdCode,
        operationName: e.operationName,
        processLevel: procLevel,
        smv: e.smv,
        entriesCount: 1,
        totalTargetQty: isEff ? e.targetQty : 0,
        totalActualQty: isEff ? e.actualQty : 0,
        totalWorkingMinutes: isEff ? e.workingMinutes : 0,
        totalEarnedMinutes: isEff ? e.actualQty * e.smv : 0,
        totalCheckedQty: isQual ? e.checkedQty : 0,
        totalDefects: isQual ? e.defectCount : 0,
        dhuSum: isQual ? e.dhuPct : 0,
        dhuEntriesCount: isQual ? 1 : 0
      });
    }
  }

  const hasDailyEntries = hasEffEntries || hasQualityEntries;
  const efficiencyPct =
    totalWorkingMinutes > 0
      ? round2((totalEarnedMinutes / totalWorkingMinutes) * 100)
      : 0;

  let dhuPct = 0;
  if (totalCheckedQty > 0) {
    dhuPct = round2((totalDefects / totalCheckedQty) * 100);
  } else if (directDhuCount > 0) {
    dhuPct = round2(directDhuSum / directDhuCount);
  }

  const qualityAccuracyPct = hasQualityEntries
    ? calculateDhuAndQualityAccuracy(totalCheckedQty, totalDefects, dhuPct, settings).qualityAccuracyPct
    : 0;

  // Process-level weighted skill % breakdown
  const processBreakdown: ProcessSkillBreakdown[] = [];
  let weightedSkillNum = 0;
  let weightedSkillDen = 0;
  let criticalProcessCount = 0;

  for (const item of processAgg.values()) {
    const levelRule = getProcessLevelRule(item.processLevel, settings);
    const avgEff =
      item.totalWorkingMinutes > 0
        ? round2((item.totalEarnedMinutes / item.totalWorkingMinutes) * 100)
        : 0;
    const avgDhu =
      item.totalCheckedQty > 0
        ? round2((item.totalDefects / item.totalCheckedQty) * 100)
        : item.dhuEntriesCount > 0
          ? round2(item.dhuSum / item.dhuEntriesCount)
          : 0;

    const qualAcc =
      item.dhuEntriesCount > 0
        ? calculateDhuAndQualityAccuracy(
            item.totalCheckedQty,
            item.totalDefects,
            avgDhu,
            settings
          ).qualityAccuracyPct
        : 100;

    // Process skill % blends efficiency relative to benchmark + quality accuracy
    const effRatioPct = clamp((avgEff / Math.max(1, levelRule.targetEfficiencyPct)) * 100, 0, 115);
    const processSkillPct =
      item.totalWorkingMinutes > 0
        ? clamp(round2(effRatioPct * 0.75 + qualAcc * 0.25), 0, 100)
        : qualAcc;

    if (item.processLevel === 'Critical' || item.processLevel === 'Super-Critical') {
      criticalProcessCount += 1;
    }

    weightedSkillNum += processSkillPct * levelRule.weightFactor;
    weightedSkillDen += levelRule.weightFactor;

    processBreakdown.push({
      operationId: item.operationId,
      turagCode: item.turagCode,
      gsdCode: item.gsdCode,
      operationName: item.operationName,
      processLevel: item.processLevel,
      smv: item.smv,
      entriesCount: item.entriesCount,
      totalTargetQty: item.totalTargetQty,
      totalActualQty: item.totalActualQty,
      avgEfficiencyPct: avgEff,
      avgDhuPct: avgDhu,
      processSkillPct,
      weightFactor: levelRule.weightFactor
    });
  }

  const processSkillPct = weightedSkillDen > 0 ? round2(weightedSkillNum / weightedSkillDen) : 0;

  const hasPayrollRecord = Boolean(qabRecord && qabRecord.workingDays > 0 && qabRecord.presentDays > 0);
  const attendancePct = hasPayrollRecord ? clamp(qabRecord!.attendancePct, 0, 100) : 0;
  const attendanceScorePct = hasPayrollRecord ? scoreAttendancePct(attendancePct, settings) : 0;

  const resolvedBeh = resolveBehaviourRatingFromSettings(
    qabRecord?.behaviourRating,
    qabRecord?.behavioralScorePct,
    settings
  );
  const hasBehavioralRecord = Boolean(qabRecord && resolvedBeh.hasSelection);
  const behavioralScorePct = hasBehavioralRecord ? resolvedBeh.scorePct : 0;

  // Apply Settings Weighted Factors (Target Eff 60%, Quality 20%, Service 5%, Attendance 10%, Behavioral 5%)
  const w = settings.weights;
  const effNormalized = clamp(efficiencyPct, 0, 100);
  const weightedEfficiencyPts = round2((effNormalized * w.targetEfficiencyPct) / 100);
  const weightedQualityPts = round2((qualityAccuracyPct * w.qualityAccuracyPct) / 100);
  const weightedServicePts = round2((service.scorePct * w.serviceLengthPct) / 100);
  const weightedAttendancePts = round2((attendanceScorePct * w.attendancePct) / 100);
  const weightedBehavioralPts = round2((behavioralScorePct * w.behavioralPct) / 100);

  const totalQuarterScore = clamp(
    round2(
      weightedEfficiencyPts +
        weightedQualityPts +
        weightedServicePts +
        weightedAttendancePts +
        weightedBehavioralPts
    ),
    0,
    100
  );

  const gradeRule = resolveEligibleGrade(
    totalQuarterScore,
    efficiencyPct,
    hasDailyEntries ? dhuPct : 99,
    processBreakdown.length,
    criticalProcessCount,
    settings
  );

  return {
    empId: employee.empId,
    year,
    quarter,
    assessmentDateIso,
    hasDailyEntries,
    entryCount: opEntries.length,
    totalTargetQty,
    totalActualQty,
    totalWorkingMinutes,
    totalEarnedMinutes: round2(totalEarnedMinutes),
    efficiencyPct,
    dhuPct,
    qualityAccuracyPct,
    serviceMonths: service.months,
    serviceYearsLabel: service.label,
    serviceScorePct: service.scorePct,
    attendancePct,
    attendanceScorePct,
    behavioralScorePct,
    processSkillPct,
    distinctProcessCount: processBreakdown.length,
    criticalProcessCount,
    processBreakdown,
    weightedEfficiencyPts,
    weightedQualityPts,
    weightedServicePts,
    weightedAttendancePts,
    weightedBehavioralPts,
    totalQuarterScore,
    eligibleGrade: gradeRule.grade,
    eligibleDesignation: gradeRule.eligibleDesignation,
    recommendation: gradeRule.recommendation,
    hasPayrollRecord,
    hasBehavioralRecord
  };
}

/**
 * Computes the 4-Quarter Yearly Summation & Final Rating for an operator.
 */
export function computeOperatorYearlyAssessment(
  employee: EmployeeMasterRecord,
  year: number,
  dailyEntries: DailyOperatorProductionDhuEntry[],
  qabMap: Map<string, QuarterlyAttendanceBehavioralRecord>,
  operationMap: Map<string, OperationLibraryItem>,
  decisionMap: Map<string, OperatorAssessmentDecision>,
  settings: SkillMatrixSettings
): OperatorYearlyAssessment {
  const quarters = {} as Record<QuarterId, OperatorQuarterlyAssessment>;

  for (const q of QUARTERS) {
    const qab = qabMap.get(`${year}_${q}_${employee.empId}`);
    quarters[q] = computeOperatorQuarterlyAssessment(
      employee,
      year,
      q,
      dailyEntries,
      qab,
      operationMap,
      settings
    );
  }

  const activeQuarters = QUARTERS.filter(
    q =>
      quarters[q].hasDailyEntries ||
      quarters[q].hasPayrollRecord ||
      quarters[q].hasBehavioralRecord
  );

  const q1Score = quarters.Q1.totalQuarterScore;
  const q2Score = quarters.Q2.totalQuarterScore;
  const q3Score = quarters.Q3.totalQuarterScore;
  const q4Score = quarters.Q4.totalQuarterScore;
  const fourQuarterSum = round2(q1Score + q2Score + q3Score + q4Score);

  const finalYearlyScore =
    settings.yearlyAggregationMode === 'sum_divided_by_4'
      ? round2(fourQuarterSum / 4)
      : activeQuarters.length > 0
        ? round2(
            activeQuarters.reduce((acc, q) => acc + quarters[q].totalQuarterScore, 0) /
              activeQuarters.length
          )
        : quarters.Q4.totalQuarterScore;

  const dailyActiveQs = QUARTERS.filter(q => quarters[q].hasDailyEntries);
  const avgEfficiencyPct =
    dailyActiveQs.length > 0
      ? round2(
          dailyActiveQs.reduce((acc, q) => acc + quarters[q].efficiencyPct, 0) /
            dailyActiveQs.length
        )
      : 0;
  const avgDhuPct =
    dailyActiveQs.length > 0
      ? round2(
          dailyActiveQs.reduce((acc, q) => acc + quarters[q].dhuPct, 0) / dailyActiveQs.length
        )
      : 0;
  const avgQualityAccuracyPct =
    dailyActiveQs.length > 0
      ? round2(
          dailyActiveQs.reduce((acc, q) => acc + quarters[q].qualityAccuracyPct, 0) /
            dailyActiveQs.length
        )
      : 0;

  const attActiveQs = QUARTERS.filter(q => quarters[q].hasPayrollRecord);
  const avgAttendancePct =
    attActiveQs.length > 0
      ? round2(
          attActiveQs.reduce((acc, q) => acc + quarters[q].attendancePct, 0) / attActiveQs.length
        )
      : 0;

  const behActiveQs = QUARTERS.filter(q => quarters[q].hasBehavioralRecord);
  const avgBehavioralPct =
    behActiveQs.length > 0
      ? round2(
          behActiveQs.reduce((acc, q) => acc + quarters[q].behavioralScorePct, 0) /
            behActiveQs.length
        )
      : 0;

  // Distinct processes across the full year
  const yearlyProcMap = new Map<string, ProcessSkillBreakdown>();
  for (const q of QUARTERS) {
    for (const p of quarters[q].processBreakdown) {
      const prev = yearlyProcMap.get(p.operationId || p.turagCode);
      if (!prev || p.processSkillPct > prev.processSkillPct) {
        yearlyProcMap.set(p.operationId || p.turagCode, p);
      }
    }
  }
  const distinctProcessCount = yearlyProcMap.size;
  const criticalProcessCount = Array.from(yearlyProcMap.values()).filter(
    p => p.processLevel === 'Critical' || p.processLevel === 'Super-Critical'
  ).length;
  const processSkillPct =
    dailyActiveQs.length > 0
      ? round2(
          dailyActiveQs.reduce((acc, q) => acc + quarters[q].processSkillPct, 0) /
            dailyActiveQs.length
        )
      : 0;

  const yearEndService = calculateServiceLengthAndScore(
    employee.joinDateIso,
    getQuarterAssessmentDateIso(year, 'Q4', settings),
    settings
  );

  const gradeRule = resolveEligibleGrade(
    finalYearlyScore,
    avgEfficiencyPct,
    dailyActiveQs.length > 0 ? avgDhuPct : 99,
    distinctProcessCount,
    criticalProcessCount,
    settings
  );

  const decision = decisionMap.get(`${year}_YEAR_${employee.empId}`);

  return {
    employee,
    year,
    quarters,
    activeQuarterCount: activeQuarters.length,
    q1Score,
    q2Score,
    q3Score,
    q4Score,
    fourQuarterSum,
    finalYearlyScore,
    avgEfficiencyPct,
    avgDhuPct,
    avgQualityAccuracyPct,
    avgAttendancePct,
    avgBehavioralPct,
    serviceMonths: yearEndService.months,
    serviceYearsLabel: yearEndService.label,
    serviceScorePct: yearEndService.scorePct,
    processSkillPct,
    distinctProcessCount,
    criticalProcessCount,
    eligibleGrade: gradeRule.grade,
    eligibleDesignation: gradeRule.eligibleDesignation,
    recommendation: gradeRule.recommendation,
    decision
  };
}
