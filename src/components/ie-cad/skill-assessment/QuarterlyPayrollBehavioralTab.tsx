import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CalendarCheck2,
  CheckCircle2,
  Download,
  HeartHandshake,
  Link2,
  Save,
  Search,
  Upload,
  User
} from 'lucide-react';
import {
  EmployeeMasterRecord,
  QuarterId,
  QuarterlyAttendanceBehavioralRecord,
  SkillMatrixSettings
} from '../../../types/skillAssessment';
import {
  QUARTERS,
  clamp,
  resolveBehaviourRatingFromSettings,
  round2,
  scoreAttendancePct
} from '../../../calc/skillAssessmentEngine';

interface QuarterlyPayrollBehavioralTabProps {
  employees: EmployeeMasterRecord[];
  records: QuarterlyAttendanceBehavioralRecord[];
  settings: SkillMatrixSettings;
  currentUserName: string;
  onUpsertRecords: (items: QuarterlyAttendanceBehavioralRecord[]) => void;
}

interface InlineDraft {
  workingDays: number;
  presentDays: number;
  leaveDays: number;
  absentDays: number;
  payrollSource: string;
  behaviourRating: string;
  behaviourReviewer: string;
  remarks: string;
}

type ActiveSection = 'attendance' | 'behavioral';

const PAGE_SIZE = 40;

export const QuarterlyPayrollBehavioralTab: React.FC<QuarterlyPayrollBehavioralTabProps> = ({
  employees,
  records,
  settings,
  currentUserName,
  onUpsertRecords
}) => {
  const currentYear = new Date().getFullYear();
  const [activeSection, setActiveSection] = useState<ActiveSection>('attendance');
  const [year, setYear] = useState<number>(currentYear);
  const [quarter, setQuarter] = useState<QuarterId>('Q4');

  const sewingLines = useMemo(() => {
    const set = new Set<string>();
    employees.forEach(e => {
      if (e.department === 'Sewing' && e.subSection && e.subSection !== 'Unassigned') {
        set.add(e.subSection);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [employees]);

  const [selectedLine, setSelectedLine] = useState<string>(() => sewingLines[0] || 'Line 01');
  const activeLine =
    selectedLine === 'ALL' || sewingLines.includes(selectedLine)
      ? selectedLine
      : sewingLines[0] || 'Line 01';

  const [search, setSearch] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [page, setPage] = useState(1);
  const [drafts, setDrafts] = useState<Record<string, InlineDraft>>({});
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const behaviourRules = settings.behaviourRatingRules || [];
  const behaviourMaxMarks = Math.max(1, Number(settings.behaviourMaxMarks) || 5);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const recordMap = useMemo(() => {
    const map = new Map<string, QuarterlyAttendanceBehavioralRecord>();
    records.forEach(r => map.set(r.id, r));
    return map;
  }, [records]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter(emp => {
      if (emp.department !== 'Sewing') return false;
      if (activeLine !== 'ALL' && emp.subSection !== activeLine) return false;
      if (q) {
        return (
          emp.empId.toLowerCase().includes(q) ||
          emp.empName.toLowerCase().includes(q) ||
          emp.designation.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, activeLine, search]);

  const focusedEmployee = useMemo(() => {
    if (selectedEmpId) {
      const exact = filteredEmployees.find(e => e.empId === selectedEmpId);
      if (exact) return exact;
    }
    return filteredEmployees[0] || null;
  }, [filteredEmployees, selectedEmpId]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedEmployees = filteredEmployees.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const getRowValues = (empId: string): InlineDraft => {
    const key = `${year}_${quarter}_${empId}`;
    if (drafts[key]) return drafts[key];
    const existing = recordMap.get(key);
    if (existing) {
      const resolved = resolveBehaviourRatingFromSettings(
        existing.behaviourRating,
        existing.behavioralScorePct,
        settings
      );
      return {
        workingDays: existing.workingDays,
        presentDays: existing.presentDays,
        leaveDays: existing.leaveDays,
        absentDays: existing.absentDays,
        payrollSource: existing.payrollSource || `Turag Payroll ${quarter} ${year}`,
        behaviourRating: resolved.hasSelection ? resolved.rating : '',
        behaviourReviewer: existing.behaviourReviewer || (resolved.hasSelection ? existing.updatedBy : ''),
        remarks: existing.remarks || ''
      };
    }
    return {
      workingDays: 76,
      presentDays: 0,
      leaveDays: 0,
      absentDays: 0,
      payrollSource: `Turag Payroll ${quarter} ${year}`,
      behaviourRating: '',
      behaviourReviewer: '',
      remarks: ''
    };
  };

  const updateRowField = (empId: string, field: keyof InlineDraft, value: number | string) => {
    const key = `${year}_${quarter}_${empId}`;
    const current = getRowValues(empId);
    const updated: InlineDraft = { ...current, [field]: value };
    if (field === 'workingDays' || field === 'presentDays' || field === 'leaveDays') {
      const wd = Math.max(1, Number(updated.workingDays) || 76);
      const pd = clamp(Number(updated.presentDays) || 0, 0, wd);
      const ld = clamp(Number(updated.leaveDays) || 0, 0, Math.max(0, wd - pd));
      updated.workingDays = wd;
      updated.presentDays = pd;
      updated.leaveDays = ld;
      updated.absentDays = Math.max(0, wd - pd - ld);
    }
    if (field === 'behaviourRating' || field === 'remarks') {
      updated.behaviourReviewer = currentUserName;
    }
    setDrafts(prev => ({ ...prev, [key]: updated }));
  };

  const buildRecordFromDraft = (
    emp: EmployeeMasterRecord,
    d: InlineDraft
  ): QuarterlyAttendanceBehavioralRecord => {
    const key = `${year}_${quarter}_${emp.empId}`;
    const wd = Math.max(1, Number(d.workingDays) || 76);
    const pd = clamp(Number(d.presentDays) || 0, 0, wd);
    const ld = clamp(Number(d.leaveDays) || 0, 0, Math.max(0, wd - pd));
    const ab = Math.max(0, wd - pd - ld);
    const attPct = pd > 0 ? round2((pd / wd) * 100) : 0;

    const resolvedBeh = resolveBehaviourRatingFromSettings(d.behaviourRating, 0, settings);
    const behScorePct = resolvedBeh.hasSelection ? resolvedBeh.scorePct : 0;

    return {
      id: key,
      year,
      quarter,
      empId: emp.empId,
      line: emp.subSection,
      workingDays: wd,
      presentDays: pd,
      leaveDays: ld,
      absentDays: ab,
      attendancePct: attPct,
      payrollSource: d.payrollSource || `Turag Payroll ${quarter} ${year}`,
      behaviourRating: resolvedBeh.hasSelection ? resolvedBeh.rating : undefined,
      behaviourMarks: resolvedBeh.hasSelection ? resolvedBeh.marks : undefined,
      disciplineScore: behScorePct,
      teamworkScore: behScorePct,
      safety5sScore: behScorePct,
      attitudeScore: behScorePct,
      behavioralScorePct: behScorePct,
      behaviourReviewer: resolvedBeh.hasSelection
        ? d.behaviourReviewer || currentUserName
        : undefined,
      remarks: d.remarks.trim() || undefined,
      updatedBy: currentUserName,
      updatedAt: new Date().toISOString()
    };
  };

  const handleSaveSingleEmployee = (emp: EmployeeMasterRecord) => {
    const key = `${year}_${quarter}_${emp.empId}`;
    const val = getRowValues(emp.empId);
    const rec = buildRecordFromDraft(emp, val);
    onUpsertRecords([rec]);
    setDrafts(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    showToast(
      activeSection === 'attendance'
        ? `Saved Payroll Attendance for ${emp.empName} (${rec.attendancePct.toFixed(1)}%) — ${quarter} ${year}.`
        : `Saved Behaviour Rating "${rec.behaviourRating || 'Unrated'}" (${rec.behaviourMarks ?? 0}/${behaviourMaxMarks}) for ${emp.empName} — ${quarter} ${year}.`
    );
  };

  const dirtyCount = useMemo(() => {
    const prefix = `${year}_${quarter}_`;
    return Object.keys(drafts).filter(k => k.startsWith(prefix)).length;
  }, [drafts, year, quarter]);

  const handleSaveModified = () => {
    const prefix = `${year}_${quarter}_`;
    const toSave: QuarterlyAttendanceBehavioralRecord[] = [];
    const empById = new Map(employees.map(e => [e.empId, e]));

    Object.entries(drafts).forEach(([key, d]) => {
      if (!key.startsWith(prefix)) return;
      const empId = key.slice(prefix.length);
      const emp = empById.get(empId);
      if (!emp) return;
      toSave.push(buildRecordFromDraft(emp, d));
    });

    if (toSave.length === 0) {
      showToast('No modified rows to save.');
      return;
    }

    onUpsertRecords(toSave);
    setDrafts(prev => {
      const next = { ...prev };
      Object.keys(next).forEach(k => {
        if (k.startsWith(prefix)) delete next[k];
      });
      return next;
    });
    showToast(`Saved ${toSave.length} records for ${quarter} ${year}.`);
  };

  const handlePayrollImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      const empById = new Map(employees.map(emp => [emp.empId.toUpperCase(), emp]));
      const imported: QuarterlyAttendanceBehavioralRecord[] = [];

      rows.forEach(raw => {
        const norm: Record<string, string> = {};
        Object.entries(raw).forEach(([k, v]) => {
          norm[k.toLowerCase().trim()] = String(v ?? '').trim();
        });

        const empIdRaw = (norm['emp id'] || norm['employee id'] || norm['empid'] || '').toUpperCase();
        if (!empIdRaw) return;
        const emp = empById.get(empIdRaw);
        const empId = emp?.empId || empIdRaw;
        const key = `${year}_${quarter}_${empId}`;
        const existing = recordMap.get(key);

        const wd = Math.max(1, Number(norm['working days'] || norm['work days'] || 76) || 76);
        let pd = Number(norm['present days'] || norm['present']);
        const attPctInput = Number(norm['attendance %'] || norm['attendance']);
        if (!Number.isFinite(pd) || pd <= 0) {
          pd = Number.isFinite(attPctInput) && attPctInput > 0 ? Math.round((wd * attPctInput) / 100) : 0;
        }
        const ld = Number(norm['leave days'] || norm['leave']) || 0;
        const ab = Number(norm['absent days'] || norm['absent']) || Math.max(0, wd - pd - ld);
        const attPct =
          Number.isFinite(attPctInput) && attPctInput > 0
            ? clamp(round2(attPctInput), 0, 100)
            : clamp(round2((pd / wd) * 100), 0, 100);

        const ratingCol = norm['behaviour rating'] || norm['behavior rating'] || norm['rating'] || '';
        const resolvedBeh = resolveBehaviourRatingFromSettings(
          ratingCol || existing?.behaviourRating,
          existing?.behavioralScorePct,
          settings
        );

        imported.push({
          id: key,
          year,
          quarter,
          empId,
          line: emp?.subSection || activeLine,
          workingDays: wd,
          presentDays: clamp(pd, 0, wd),
          leaveDays: Math.max(0, ld),
          absentDays: Math.max(0, ab),
          attendancePct: attPct,
          payrollSource: `Payroll Sync (${file.name})`,
          behaviourRating: resolvedBeh.hasSelection ? resolvedBeh.rating : undefined,
          behaviourMarks: resolvedBeh.hasSelection ? resolvedBeh.marks : undefined,
          disciplineScore: resolvedBeh.scorePct,
          teamworkScore: resolvedBeh.scorePct,
          safety5sScore: resolvedBeh.scorePct,
          attitudeScore: resolvedBeh.scorePct,
          behavioralScorePct: resolvedBeh.scorePct,
          remarks: existing?.remarks,
          updatedBy: currentUserName,
          updatedAt: new Date().toISOString()
        });
      });

      if (imported.length > 0) {
        onUpsertRecords(imported);
        showToast(`Connected & synced ${imported.length} payroll attendance records into ${quarter} ${year}.`);
      } else {
        showToast('No valid rows found. Include columns: Emp ID, Working Days, Present Days (or Attendance %).');
      }
    } catch {
      showToast('Failed to read payroll file. Upload a valid CSV or Excel (.xlsx) file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportCurrentSection = () => {
    if (activeSection === 'attendance') {
      const rows = filteredEmployees.map(emp => {
        const val = getRowValues(emp.empId);
        const attPct =
          val.workingDays > 0 && val.presentDays > 0
            ? round2((val.presentDays / val.workingDays) * 100)
            : 0;
        const attScore = attPct > 0 ? scoreAttendancePct(attPct, settings) : 0;
        const weightedPts = round2((attScore * settings.weights.attendancePct) / 100);
        return {
          'Emp ID': emp.empId,
          'Emp Name': emp.empName,
          Line: emp.subSection,
          Year: year,
          Quarter: quarter,
          'Payroll Source': val.payrollSource,
          'Working Days': val.workingDays,
          'Present Days': val.presentDays,
          'Leave Days': val.leaveDays,
          'Absent Days': val.absentDays,
          'Attendance %': attPct,
          'Attendance Score': attScore,
          [`Final Reading (${settings.weights.attendancePct}%)`]: weightedPts
        };
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `Payroll_Att_${quarter}`);
      XLSX.writeFile(wb, `Turag_Payroll_Attendance_${activeLine}_${quarter}_${year}.xlsx`);
    } else {
      const rows = filteredEmployees.map(emp => {
        const val = getRowValues(emp.empId);
        const resolved = resolveBehaviourRatingFromSettings(val.behaviourRating, 0, settings);
        const weightedPts = resolved.hasSelection
          ? round2((resolved.scorePct * settings.weights.behavioralPct) / 100)
          : 0;
        return {
          'Emp ID': emp.empId,
          'Emp Name': emp.empName,
          Line: emp.subSection,
          Year: year,
          Quarter: quarter,
          'Behaviour Rating': resolved.hasSelection ? resolved.rating : '',
          [`Marks (Max ${behaviourMaxMarks})`]: resolved.hasSelection ? resolved.marks : '',
          'Guideline': resolved.guideline,
          'Behaviour %': resolved.hasSelection ? resolved.scorePct : 0,
          [`Final Reading (${settings.weights.behavioralPct}%)`]: weightedPts,
          Remarks: val.remarks,
          Reviewer: resolved.hasSelection ? val.behaviourReviewer || currentUserName : ''
        };
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `Behaviour_${quarter}`);
      XLSX.writeFile(wb, `Turag_Behaviour_Review_${activeLine}_${quarter}_${year}.xlsx`);
    }
  };

  // Focused employee live score readings
  const focusedValues = focusedEmployee ? getRowValues(focusedEmployee.empId) : null;
  const focusedReadings = useMemo(() => {
    if (!focusedValues) {
      return {
        attPct: 0,
        attScore: 0,
        attWeighted: 0,
        behRating: '',
        behMarks: 0,
        behGuideline: '',
        behScorePct: 0,
        behHasSelection: false,
        behWeighted: 0,
        combinedWeighted: 0
      };
    }
    const attPct =
      focusedValues.workingDays > 0 && focusedValues.presentDays > 0
        ? round2((focusedValues.presentDays / focusedValues.workingDays) * 100)
        : 0;
    const attScore = attPct > 0 ? scoreAttendancePct(attPct, settings) : 0;
    const attWeighted = round2((attScore * settings.weights.attendancePct) / 100);

    const resolvedBeh = resolveBehaviourRatingFromSettings(
      focusedValues.behaviourRating,
      0,
      settings
    );
    const behWeighted = resolvedBeh.hasSelection
      ? round2((resolvedBeh.scorePct * settings.weights.behavioralPct) / 100)
      : 0;

    return {
      attPct,
      attScore,
      attWeighted,
      behRating: resolvedBeh.rating,
      behMarks: resolvedBeh.marks,
      behGuideline: resolvedBeh.guideline,
      behScorePct: resolvedBeh.scorePct,
      behHasSelection: resolvedBeh.hasSelection,
      behWeighted,
      combinedWeighted: round2(attWeighted + behWeighted)
    };
  }, [focusedValues, settings]);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Separated Section Switcher + Global Context Bar */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveSection('attendance')}
              className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 ${
                activeSection === 'attendance'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              <CalendarCheck2 className="w-3.5 h-3.5" />
              Payroll Attendance ({settings.weights.attendancePct}%)
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('behavioral')}
              className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 ${
                activeSection === 'behavioral'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              <HeartHandshake className="w-3.5 h-3.5" />
              Behaviour Assessment ({settings.weights.behavioralPct}%)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeSection === 'attendance' && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handlePayrollImport}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-300 hover:bg-blue-500/20 flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Connect / Import Payroll File
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleExportCurrentSection}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export {activeSection === 'attendance' ? 'Attendance' : 'Behaviour'}
            </button>

            <button
              type="button"
              onClick={handleSaveModified}
              disabled={dirtyCount === 0}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Save Modified {dirtyCount > 0 ? `(${dirtyCount})` : ''}
            </button>
          </div>
        </div>

        {/* Filter & Employee Selection Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
          <div className="lg:col-span-1">
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Year
            </label>
            <select
              value={year}
              onChange={e => {
                setYear(Number(e.target.value));
                setPage(1);
              }}
              className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            >
              {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Quarter
            </label>
            <div className="grid grid-cols-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-0.5 text-xs">
              {QUARTERS.map(q => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQuarter(q);
                    setPage(1);
                  }}
                  className={`py-1 rounded-md font-mono font-medium transition-colors ${
                    quarter === q
                      ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-xs'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Sewing Line
            </label>
            <select
              value={activeLine}
              onChange={e => {
                setSelectedLine(e.target.value);
                setSelectedEmpId('');
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            >
              <option value="ALL">All Sewing Lines</option>
              {sewingLines.map(ln => (
                <option key={ln} value={ln}>{ln}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Filter Employee (ID / Name)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={e => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, name, designation..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
              />
            </div>
          </div>

          <div className="lg:col-span-4">
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Select Employee ({filteredEmployees.length} available)
            </label>
            <select
              value={focusedEmployee?.empId || ''}
              onChange={e => setSelectedEmpId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-blue-500/40 bg-[var(--color-bg)] text-[var(--color-text)] font-medium"
            >
              {filteredEmployees.length === 0 ? (
                <option value="">No employees match filter</option>
              ) : (
                filteredEmployees.slice(0, 250).map(emp => (
                  <option key={emp.empId} value={emp.empId}>
                    {emp.empId} — {emp.empName} ({emp.subSection} · {emp.designation})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Focused Selected Employee Interface & Live Final Score Reading */}
      {focusedEmployee && focusedValues && (
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-4">
          {/* Selected Employee Header & Final Score Reading Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[var(--color-text)]">
                    {focusedEmployee.empName}
                  </span>
                  <span className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {focusedEmployee.empId}
                  </span>
                </div>
                <div className="text-xs text-[var(--color-text-muted)]">
                  {focusedEmployee.designation} · {focusedEmployee.subSection} · Joined{' '}
                  <span className="font-mono">{focusedEmployee.joinDateIso || focusedEmployee.joinDateRaw}</span>
                </div>
              </div>
            </div>

            {/* Live Final Score Reading */}
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                  {activeSection === 'attendance' ? 'Attendance %' : `C5 Marks (Max ${behaviourMaxMarks})`}
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-[var(--color-text)]">
                  {activeSection === 'attendance'
                    ? `${focusedReadings.attPct.toFixed(1)}%`
                    : focusedReadings.behHasSelection
                      ? `${focusedReadings.behMarks} / ${behaviourMaxMarks} (${focusedReadings.behRating})`
                      : 'Not Rated'}
                </div>
              </div>

              <div className="text-right border-l border-[var(--color-border)] pl-4">
                <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                  {activeSection === 'attendance'
                    ? `Final Reading (${settings.weights.attendancePct}%)`
                    : `Final Reading (${settings.weights.behavioralPct}%)`}
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {activeSection === 'attendance'
                    ? `${focusedReadings.attWeighted.toFixed(2)} / ${settings.weights.attendancePct}`
                    : `${focusedReadings.behWeighted.toFixed(2)} / ${settings.weights.behavioralPct}`}
                </div>
              </div>

              <div className="text-right border-l border-[var(--color-border)] pl-4">
                <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                  Payroll + Behav Combined
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {focusedReadings.combinedWeighted.toFixed(2)} /{' '}
                  {settings.weights.attendancePct + settings.weights.behavioralPct}
                </div>
              </div>
            </div>
          </div>

          {activeSection === 'attendance' ? (
            /* SEPARATE INTERFACE 1: PAYROLL ATTENDANCE ENTRY & CONNECTION */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-[var(--color-text-muted)]">
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Payroll Link:</span>
                  <input
                    type="text"
                    value={focusedValues.payrollSource}
                    onChange={e =>
                      updateRowField(focusedEmployee.empId, 'payrollSource', e.target.value)
                    }
                    className="px-2 py-0.5 text-xs font-mono rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)] w-56"
                  />
                </div>
                <span className="font-mono text-[var(--color-text-muted)]">
                  Bracket Score: <strong className="text-[var(--color-text)]">{focusedReadings.attScore}%</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs items-end">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Working Days
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={95}
                    value={focusedValues.workingDays}
                    onChange={e =>
                      updateRowField(
                        focusedEmployee.empId,
                        'workingDays',
                        Number(e.target.value) || 76
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Present Days
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={focusedValues.workingDays}
                    value={focusedValues.presentDays}
                    onChange={e =>
                      updateRowField(
                        focusedEmployee.empId,
                        'presentDays',
                        Number(e.target.value) || 0
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-blue-500/50 bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Leave Days
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={focusedValues.leaveDays}
                    onChange={e =>
                      updateRowField(
                        focusedEmployee.empId,
                        'leaveDays',
                        Number(e.target.value) || 0
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Absent Days
                  </label>
                  <div className="px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)]">
                    {focusedValues.absentDays}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Attendance Score
                  </label>
                  <div className="px-2.5 py-1.5 font-mono tabular-nums font-semibold rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-emerald-600 dark:text-emerald-400">
                    {focusedReadings.attScore}% ({focusedReadings.attWeighted.toFixed(2)} pts)
                  </div>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => handleSaveSingleEmployee(focusedEmployee)}
                    className="w-full px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Attendance
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* SEPARATE INTERFACE 2: C5 BEHAVIOUR SELECTION SYSTEM (CONNECTED TO SETTINGS & RULES) */
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {behaviourRules.map(rule => {
                  const isSelected =
                    focusedValues.behaviourRating.toLowerCase() === rule.rating.toLowerCase();
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() =>
                        updateRowField(focusedEmployee.empId, 'behaviourRating', rule.rating)
                      }
                      className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-blue-600 bg-blue-500/10 ring-1 ring-blue-500/40'
                          : 'border-[var(--color-border)] bg-[var(--color-surface-2)]/40 hover:border-blue-500/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            isSelected
                              ? 'text-blue-700 dark:text-blue-300'
                              : 'text-[var(--color-text)]'
                          }`}
                        >
                          {rule.rating}
                        </span>
                        <span className="font-mono tabular-nums text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          {rule.marks} / {behaviourMaxMarks}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] italic text-[var(--color-text-muted)] leading-snug">
                        {rule.guideline}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-end gap-3 text-xs">
                <div className="w-56">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Selected Behaviour Rating (C5)
                  </label>
                  <select
                    value={focusedValues.behaviourRating}
                    onChange={e =>
                      updateRowField(focusedEmployee.empId, 'behaviourRating', e.target.value)
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-blue-500/40 bg-[var(--color-bg)] text-[var(--color-text)] font-medium"
                  >
                    <option value="">-- Select Rating --</option>
                    {behaviourRules.map(r => (
                      <option key={r.id} value={r.rating}>
                        {r.rating} — {r.marks} / {behaviourMaxMarks} marks
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Supervisor Remarks ({quarter} {year})
                  </label>
                  <input
                    type="text"
                    value={focusedValues.remarks}
                    onChange={e =>
                      updateRowField(focusedEmployee.empId, 'remarks', e.target.value)
                    }
                    placeholder={
                      focusedReadings.behGuideline ||
                      'Optional supervisor note for quarterly review...'
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>

                <div className="w-56">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Reviewer (Login Info)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={currentUserName}
                    title="Auto-filled from logged-in user"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] font-medium cursor-default"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleSaveSingleEmployee(focusedEmployee)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Behaviour Rating
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Focused Section Table (Strictly Attendance OR Strictly Behaviour Selection Sheet) */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <h3 className="text-sm font-semibold text-[var(--color-text)]">
            {activeSection === 'attendance'
              ? `Payroll Attendance Summary Sheet — ${quarter} ${year}`
              : `Quarterly Behaviour Selection Sheet (C5 Max ${behaviourMaxMarks}) — ${quarter} ${year}`}
          </h3>
          <span className="font-mono tabular-nums text-[var(--color-text-muted)]">
            {filteredEmployees.length} Sewing Operators
          </span>
        </div>

        <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
          {activeSection === 'attendance' ? (
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                <tr>
                  <th className="text-left px-2.5 py-2 font-medium">Employee</th>
                  <th className="text-left px-2 py-2 font-medium">Line</th>
                  <th className="text-left px-2 py-2 font-medium">Payroll Source</th>
                  <th className="text-right px-2 py-2 font-medium">Work Days</th>
                  <th className="text-right px-2 py-2 font-medium">Present</th>
                  <th className="text-right px-2 py-2 font-medium">Leave</th>
                  <th className="text-right px-2 py-2 font-medium">Absent</th>
                  <th className="text-right px-2 py-2 font-medium">Attend %</th>
                  <th className="text-right px-2 py-2 font-medium">Att Score</th>
                  <th className="text-right px-2.5 py-2 font-medium">
                    Final Reading ({settings.weights.attendancePct}%)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {pagedEmployees.map(emp => {
                  const key = `${year}_${quarter}_${emp.empId}`;
                  const val = getRowValues(emp.empId);
                  const isDirty = Boolean(drafts[key]);
                  const isFocused = focusedEmployee?.empId === emp.empId;
                  const attPct =
                    val.workingDays > 0 && val.presentDays > 0
                      ? round2((val.presentDays / val.workingDays) * 100)
                      : 0;
                  const attScore = attPct > 0 ? scoreAttendancePct(attPct, settings) : 0;
                  const weightedPts = round2((attScore * settings.weights.attendancePct) / 100);

                  return (
                    <tr
                      key={emp.empId}
                      onClick={() => setSelectedEmpId(emp.empId)}
                      className={`cursor-pointer ${
                        isFocused
                          ? 'bg-blue-500/10'
                          : isDirty
                            ? 'bg-amber-500/5'
                            : 'hover:bg-[var(--color-surface-2)]/40'
                      }`}
                    >
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <div className="font-medium text-blue-600 dark:text-blue-400">
                          {emp.empName}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                          {emp.empId} · {emp.designation}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap text-[var(--color-text-muted)]">
                        {emp.subSection}
                      </td>
                      <td className="px-2 py-1.5 text-[11px] font-mono text-[var(--color-text-muted)] whitespace-nowrap">
                        {val.payrollSource}
                      </td>
                      <td className="px-1.5 py-1.5 text-right" onClick={e => e.stopPropagation()}>
                        <input
                          type="number"
                          min={1}
                          max={95}
                          value={val.workingDays}
                          onChange={e =>
                            updateRowField(emp.empId, 'workingDays', Number(e.target.value) || 76)
                          }
                          className="w-14 px-1.5 py-1 text-xs text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                        />
                      </td>
                      <td className="px-1.5 py-1.5 text-right" onClick={e => e.stopPropagation()}>
                        <input
                          type="number"
                          min={0}
                          max={95}
                          value={val.presentDays}
                          onChange={e =>
                            updateRowField(emp.empId, 'presentDays', Number(e.target.value) || 0)
                          }
                          className="w-14 px-1.5 py-1 text-xs text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                        />
                      </td>
                      <td className="px-1.5 py-1.5 text-right" onClick={e => e.stopPropagation()}>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={val.leaveDays}
                          onChange={e =>
                            updateRowField(emp.empId, 'leaveDays', Number(e.target.value) || 0)
                          }
                          className="w-12 px-1.5 py-1 text-xs text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                        {val.absentDays}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums font-medium text-[var(--color-text)]">
                        {attPct > 0 ? `${attPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--color-text)]">
                        {attScore > 0 ? `${attScore}%` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                        {weightedPts > 0 ? `${weightedPts.toFixed(2)} pts` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                <tr>
                  <th className="text-left px-2.5 py-2 font-medium">Employee</th>
                  <th className="text-left px-2 py-2 font-medium">Line</th>
                  <th className="text-left px-2.5 py-2 font-medium">Behaviour Rating (Select)</th>
                  <th className="text-right px-2.5 py-2 font-medium">Marks (Max {behaviourMaxMarks})</th>
                  <th className="text-left px-2.5 py-2 font-medium">Guideline</th>
                  <th className="text-right px-2 py-2 font-medium">Score %</th>
                  <th className="text-right px-2.5 py-2 font-medium">
                    Final Reading ({settings.weights.behavioralPct}%)
                  </th>
                  <th className="text-left px-2.5 py-2 font-medium">Remarks</th>
                  <th className="text-left px-2.5 py-2 font-medium">Reviewer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {pagedEmployees.map(emp => {
                  const key = `${year}_${quarter}_${emp.empId}`;
                  const val = getRowValues(emp.empId);
                  const isDirty = Boolean(drafts[key]);
                  const isFocused = focusedEmployee?.empId === emp.empId;
                  const resolved = resolveBehaviourRatingFromSettings(
                    val.behaviourRating,
                    0,
                    settings
                  );
                  const weightedPts = resolved.hasSelection
                    ? round2((resolved.scorePct * settings.weights.behavioralPct) / 100)
                    : 0;

                  return (
                    <tr
                      key={emp.empId}
                      onClick={() => setSelectedEmpId(emp.empId)}
                      className={`cursor-pointer ${
                        isFocused
                          ? 'bg-blue-500/10'
                          : isDirty
                            ? 'bg-amber-500/5'
                            : 'hover:bg-[var(--color-surface-2)]/40'
                      }`}
                    >
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <div className="font-medium text-blue-600 dark:text-blue-400">
                          {emp.empName}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                          {emp.empId} · {emp.designation}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap text-[var(--color-text-muted)]">
                        {emp.subSection}
                      </td>
                      <td className="px-2 py-1.5" onClick={e => e.stopPropagation()}>
                        <select
                          value={val.behaviourRating}
                          onChange={e =>
                            updateRowField(emp.empId, 'behaviourRating', e.target.value)
                          }
                          className="w-44 px-2 py-1 text-xs font-medium rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                        >
                          <option value="">-- Select Rating --</option>
                          {behaviourRules.map(r => (
                            <option key={r.id} value={r.rating}>
                              {r.rating} ({r.marks})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-[var(--color-text)]">
                        {resolved.hasSelection ? `${resolved.marks} / ${behaviourMaxMarks}` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 italic text-[var(--color-text-muted)] max-w-[220px] truncate" title={resolved.guideline}>
                        {resolved.guideline || '—'}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--color-text)]">
                        {resolved.hasSelection ? `${resolved.scorePct.toFixed(0)}%` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                        {resolved.hasSelection ? `${weightedPts.toFixed(2)} pts` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-[var(--color-text-muted)] max-w-[160px] truncate">
                        {val.remarks || '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-[var(--color-text)] whitespace-nowrap">
                        {resolved.hasSelection ? val.behaviourReviewer || currentUserName : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
            <span>
              Page {safePage} of {totalPages} ({filteredEmployees.length} operators)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-[var(--color-border)] disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-[var(--color-border)] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
