import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  CheckCircle2,
  Download,
  Edit3,
  Plus,
  Search,
  Upload,
  User,
  UserCheck,
  X
} from 'lucide-react';
import {
  DailyOperatorProductionDhuEntry,
  EmployeeMasterRecord,
  OperationLibraryItem,
  OperatorAssessmentDecision,
  OperatorExpertiseProfile,
  OperatorGradeCode,
  QuarterlyAttendanceBehavioralRecord,
  SkillMatrixSettings
} from '../../../types/skillAssessment';
import {
  QUARTERS,
  calculateServiceLengthAndScore,
  computeOperatorYearlyAssessment,
  parseTuragDateToIso,
  parseTuragEmployeeCsv
} from '../../../calc/skillAssessmentEngine';

interface EmployeeMasterTabProps {
  employees: EmployeeMasterRecord[];
  csvLoaded: boolean;
  settings: SkillMatrixSettings;
  operations?: OperationLibraryItem[];
  dailyEntries?: DailyOperatorProductionDhuEntry[];
  quarterlyRecords?: QuarterlyAttendanceBehavioralRecord[];
  decisions?: OperatorAssessmentDecision[];
  operatorExpertise?: Record<string, OperatorExpertiseProfile>;
  onAddOrUpdateEmployees: (records: EmployeeMasterRecord[]) => void;
  onUpdateGradeOverride: (empId: string, grade: OperatorGradeCode) => void;
  onSyncLineToL1L5Matrix?: (lineEmployees: EmployeeMasterRecord[]) => void;
}

const PAGE_SIZE = 50;
const GRADES: OperatorGradeCode[] = ['A+', 'A', 'B', 'C', 'D'];

export const EmployeeMasterTab: React.FC<EmployeeMasterTabProps> = ({
  employees,
  csvLoaded,
  settings,
  operations = [],
  dailyEntries = [],
  quarterlyRecords = [],
  decisions = [],
  operatorExpertise = {},
  onAddOrUpdateEmployees,
  onUpdateGradeOverride,
  onSyncLineToL1L5Matrix
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const currentYear = new Date().getFullYear();
  const [deptFilter, setDeptFilter] = useState<string>('Sewing');
  const [lineFilter, setLineFilter] = useState<string>('ALL');
  const [desigFilter, setDesigFilter] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [assessmentRefDate, setAssessmentRefDate] = useState<string>(todayIso);
  const [page, setPage] = useState<number>(1);
  const [modalEmp, setModalEmp] = useState<EmployeeMasterRecord | null>(null);
  const [isEditingExisting, setIsEditingExisting] = useState<boolean>(false);
  const [detailEmpId, setDetailEmpId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const departments = useMemo(() => {
    const map = new Map<string, number>();
    employees.forEach(e => map.set(e.department, (map.get(e.department) || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [employees]);

  const availableLines = useMemo(() => {
    const set = new Set<string>();
    employees.forEach(e => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return;
      if (e.subSection) set.add(e.subSection);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [employees, deptFilter]);

  const availableDesignations = useMemo(() => {
    const set = new Set<string>();
    employees.forEach(e => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return;
      if (e.designation) set.add(e.designation);
    });
    return Array.from(set).sort();
  }, [employees, deptFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter(e => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
      if (lineFilter !== 'ALL' && e.subSection !== lineFilter) return false;
      if (desigFilter !== 'ALL' && e.designation !== desigFilter) return false;
      if (q) {
        return (
          e.empId.toLowerCase().includes(q) ||
          e.empName.toLowerCase().includes(q) ||
          e.designation.toLowerCase().includes(q) ||
          e.subSection.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, deptFilter, lineFilter, desigFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const sewingCount = useMemo(
    () => employees.filter(e => e.department === 'Sewing').length,
    [employees]
  );

  const detailEmployee = useMemo(
    () => (detailEmpId ? employees.find(e => e.empId === detailEmpId) || null : null),
    [detailEmpId, employees]
  );

  const detailAssessment = useMemo(() => {
    if (!detailEmployee) return null;
    const opMap = new Map(operations.map(o => [o.id, o]));
    const qabMap = new Map(quarterlyRecords.map(r => [r.id, r]));
    const decMap = new Map(decisions.map(d => [d.id, d]));
    return computeOperatorYearlyAssessment(
      detailEmployee,
      currentYear,
      dailyEntries,
      qabMap,
      opMap,
      decMap,
      settings
    );
  }, [detailEmployee, operations, quarterlyRecords, decisions, dailyEntries, currentYear, settings]);

  const detailDailyLogs = useMemo(() => {
    if (!detailEmployee) return [];
    return dailyEntries
      .filter(e => e.empId === detailEmployee.empId)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 12);
  }, [detailEmployee, dailyEntries]);

  const handleOpenNew = () => {
    setIsEditingExisting(false);
    setModalEmp({
      sn: employees.length + 1,
      empId: '',
      empName: '',
      designation: 'Sewing M/C. Operator',
      company: 'TGHML',
      department: 'Sewing',
      section: 'Sewing',
      subSection: 'Line 01',
      joinDateRaw: todayIso,
      joinDateIso: todayIso,
      category: 'Worker',
      gender: 'Female',
      currentGrade: 'B',
      source: 'manual',
      active: true
    });
  };

  const handleOpenEdit = (emp: EmployeeMasterRecord) => {
    setDetailEmpId(null);
    setIsEditingExisting(true);
    setModalEmp({ ...emp });
  };

  const handleSaveEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalEmp) return;
    if (!modalEmp.empId.trim() || !modalEmp.empName.trim()) {
      showToast('Emp ID and Emp Name are required.');
      return;
    }
    const iso = parseTuragDateToIso(modalEmp.joinDateIso || modalEmp.joinDateRaw);
    onAddOrUpdateEmployees([
      {
        ...modalEmp,
        empId: modalEmp.empId.trim().toUpperCase(),
        empName: modalEmp.empName.trim(),
        joinDateIso: iso,
        joinDateRaw: modalEmp.joinDateRaw || iso
      }
    ]);
    setModalEmp(null);
    showToast(`Saved employee ${modalEmp.empId.toUpperCase()} — ${modalEmp.empName}.`);
  };

  const handleMigrateImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let parsed: EmployeeMasterRecord[] = [];
      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text();
        parsed = parseTuragEmployeeCsv(text, 'imported');
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const csvText = XLSX.utils.sheet_to_csv(sheet);
        parsed = parseTuragEmployeeCsv(csvText, 'imported');
      }
      if (parsed.length > 0) {
        onAddOrUpdateEmployees(parsed);
        showToast(`Migrated ${parsed.length} employee records with Join Dates & Line mappings.`);
      } else {
        showToast('No employee records found. Ensure columns: Emp ID, Emp Name, Designation, Department, Sub Section, Join Date.');
      }
    } catch {
      showToast('Failed to import HR file. Upload a valid CSV or Excel file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExport = () => {
    const rows = filtered.map(e => {
      const srv = calculateServiceLengthAndScore(e.joinDateIso, assessmentRefDate, settings);
      return {
        'S/N': e.sn,
        'Emp ID': e.empId,
        'Emp Name': e.empName,
        Designation: e.designation,
        Company: e.company,
        Department: e.department,
        Section: e.section,
        'Sub Section (Line)': e.subSection,
        'Join Date': e.joinDateIso || e.joinDateRaw,
        'Service Length': srv.label,
        'Service Score %': srv.scorePct,
        'Current Grade': e.currentGrade,
        Category: e.category,
        Gender: e.gender
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Employee_Master');
    XLSX.writeFile(wb, `Turag_Employee_Master_${deptFilter}.xlsx`);
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">Total Turag Employees</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {employees.length.toLocaleString()}
          </div>
        </div>
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">Sewing Department</div>
          <div className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
            {sewingCount.toLocaleString()}
          </div>
        </div>
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">Filtered Result</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {filtered.length.toLocaleString()}
          </div>
        </div>
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">Service Cutoff Date</div>
          <input
            type="date"
            value={assessmentRefDate}
            onChange={e => setAssessmentRefDate(e.target.value)}
            className="mt-1 w-full px-2 py-0.5 text-xs font-mono rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
          />
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--color-text)]">
              Operator / Employee Master Library
            </h2>
            <span className="text-xs font-mono text-[var(--color-text-muted)]">
              {csvLoaded ? 'Turag V7 HR Master Synced' : 'Loading CSV...'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSyncLineToL1L5Matrix && lineFilter !== 'ALL' && filtered.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSyncLineToL1L5Matrix(filtered.slice(0, 60));
                  showToast(`Synced ${Math.min(filtered.length, 60)} operators from ${lineFilter} into the L1-L5 Skill Matrix.`);
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-300 flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" />
                Sync {lineFilter} to L1–L5 Matrix
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleMigrateImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Migrate / Import CSV
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
            <button
              type="button"
              onClick={handleOpenNew}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Employee
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={deptFilter}
            onChange={e => {
              setDeptFilter(e.target.value);
              setLineFilter('ALL');
              setDesigFilter('ALL');
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
          >
            <option value="ALL">All Departments ({employees.length})</option>
            {departments.map(([d, cnt]) => (
              <option key={d} value={d}>
                {d} ({cnt})
              </option>
            ))}
          </select>

          <select
            value={lineFilter}
            onChange={e => {
              setLineFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
          >
            <option value="ALL">All Sub Sections / Lines</option>
            {availableLines.map(ln => (
              <option key={ln} value={ln}>{ln}</option>
            ))}
          </select>

          <select
            value={desigFilter}
            onChange={e => {
              setDesigFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
          >
            <option value="ALL">All Designations</option>
            {availableDesignations.map(ds => (
              <option key={ds} value={ds}>{ds}</option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Emp ID, name, line..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
              <tr>
                <th className="text-left px-2.5 py-2 font-medium">Emp ID</th>
                <th className="text-left px-2.5 py-2 font-medium">Employee Name</th>
                <th className="text-left px-2.5 py-2 font-medium">Designation</th>
                <th className="text-left px-2.5 py-2 font-medium">Dept / Line</th>
                <th className="text-left px-2.5 py-2 font-medium">Join Date</th>
                <th className="text-right px-2.5 py-2 font-medium">Service Length</th>
                <th className="text-right px-2.5 py-2 font-medium">Service Score</th>
                <th className="text-left px-2.5 py-2 font-medium">Gender</th>
                <th className="text-left px-2.5 py-2 font-medium">Current Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {paged.map(emp => {
                const srv = calculateServiceLengthAndScore(
                  emp.joinDateIso,
                  assessmentRefDate,
                  settings
                );
                return (
                  <tr key={emp.empId} className="hover:bg-[var(--color-surface-2)]/40">
                    <td
                      onClick={() => setDetailEmpId(emp.empId)}
                      className="px-2.5 py-2 font-mono font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap cursor-pointer hover:underline"
                      title="Click to view employee details"
                    >
                      {emp.empId}
                    </td>
                    <td
                      onClick={() => setDetailEmpId(emp.empId)}
                      className="px-2.5 py-2 font-medium text-[var(--color-text)] whitespace-nowrap cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                      title="Click to view employee details"
                    >
                      {emp.empName}
                    </td>
                    <td className="px-2.5 py-2 text-[var(--color-text-muted)] whitespace-nowrap">
                      {emp.designation}
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <span className="text-[var(--color-text)]">{emp.subSection}</span>
                      <span className="text-[10px] text-[var(--color-text-muted)] ml-1.5">
                        ({emp.department})
                      </span>
                    </td>
                    <td className="px-2.5 py-2 font-mono tabular-nums whitespace-nowrap text-[var(--color-text-muted)]">
                      {emp.joinDateIso || emp.joinDateRaw || '—'}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums font-medium text-[var(--color-text)] whitespace-nowrap">
                      {srv.label}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {srv.scorePct}%
                    </td>
                    <td className="px-2.5 py-2 text-[var(--color-text-muted)]">
                      {emp.gender || '—'}
                    </td>
                    <td className="px-2.5 py-1.5">
                      <select
                        value={emp.currentGrade}
                        onChange={e =>
                          onUpdateGradeOverride(emp.empId, e.target.value as OperatorGradeCode)
                        }
                        className="px-2 py-0.5 text-xs font-mono font-semibold rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                      >
                        {GRADES.map(g => (
                          <option key={g} value={g}>
                            Grade {g}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
            <span>
              Page {safePage} of {totalPages} ({filtered.length.toLocaleString()} employees)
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

      {/* Employee Details Modal */}
      {detailEmployee && (() => {
        const srv = calculateServiceLengthAndScore(
          detailEmployee.joinDateIso,
          assessmentRefDate,
          settings
        );
        const allProcs = detailAssessment
          ? Array.from(
              new Map(
                QUARTERS.flatMap(q => detailAssessment.quarters[q].processBreakdown).map(p => [
                  p.turagCode,
                  p
                ])
              ).values()
            )
          : [];
        const expertise = operatorExpertise[detailEmployee.empId];

        return (
          <div
            className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
            onClick={() => setDetailEmpId(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border)] pb-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                    <User className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[var(--color-text)]">
                        {detailEmployee.empName}
                      </h3>
                      <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {detailEmployee.empId}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--color-text-muted)] mt-0.5">
                      {detailEmployee.designation} · {detailEmployee.department} · {detailEmployee.subSection}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(detailEmployee)}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailEmpId(null)}
                    className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text)] rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Employee Master Information Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">Company / S/N</div>
                  <div className="font-semibold font-mono text-[var(--color-text)] mt-0.5">
                    {detailEmployee.company} · #{detailEmployee.sn}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">Section / Line</div>
                  <div className="font-semibold text-[var(--color-text)] mt-0.5">
                    {detailEmployee.section || detailEmployee.department} · {detailEmployee.subSection}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">Join Date</div>
                  <div className="font-semibold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
                    {detailEmployee.joinDateIso || detailEmployee.joinDateRaw || '—'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">Service Length (Auto)</div>
                  <div className="font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {srv.label} ({srv.scorePct}%)
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">Category</div>
                  <div className="font-medium text-[var(--color-text)] mt-0.5">
                    {detailEmployee.category || 'Worker'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">Gender</div>
                  <div className="font-medium text-[var(--color-text)] mt-0.5">
                    {detailEmployee.gender || '—'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">Current Grade</div>
                  <div className="font-bold font-mono text-[var(--color-text)] mt-0.5">
                    Grade {detailEmployee.currentGrade}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">Eligible Grade ({currentYear})</div>
                  <div className="font-bold font-mono text-blue-600 dark:text-blue-400 mt-0.5">
                    {detailAssessment && detailAssessment.activeQuarterCount > 0
                      ? `Grade ${detailAssessment.eligibleGrade} (${detailAssessment.finalYearlyScore.toFixed(1)})`
                      : 'Not Yet Assessed'}
                  </div>
                </div>
              </div>

              {/* 4-Quarter Assessment Summary */}
              {detailAssessment && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--color-text)] flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      {currentYear} Quarterly & Yearly Assessment Summary
                    </span>
                    <span className="font-mono text-[var(--color-text-muted)]">
                      Decision: <strong className="text-[var(--color-text)]">{detailAssessment.decision?.status || 'Pending'}</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                    {QUARTERS.map(q => {
                      const qr = detailAssessment.quarters[q];
                      return (
                        <div
                          key={q}
                          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/40 p-2"
                        >
                          <div className="text-[10px] font-mono text-[var(--color-text-muted)]">{q} {currentYear}</div>
                          <div className="text-base font-bold font-mono tabular-nums text-[var(--color-text)]">
                            {qr.totalQuarterScore.toFixed(1)}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                            Eff {qr.efficiencyPct.toFixed(0)}% · DHU {qr.dhuPct.toFixed(1)}%
                          </div>
                          <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                            Att {qr.hasPayrollRecord ? `${qr.attendancePct.toFixed(0)}%` : '—'} · Beh {qr.hasBehavioralRecord ? `${qr.behavioralScorePct.toFixed(0)}%` : '—'}
                          </div>
                        </div>
                      );
                    })}
                    <div className="rounded-lg border border-blue-500/40 bg-blue-500/10 p-2">
                      <div className="text-[10px] font-mono text-blue-700 dark:text-blue-300">Yearly Final</div>
                      <div className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300">
                        {detailAssessment.finalYearlyScore.toFixed(1)}
                      </div>
                      <div className="text-[10px] font-mono text-blue-700/80 dark:text-blue-300/80">
                        Proc Skill {detailAssessment.processSkillPct.toFixed(1)}%
                      </div>
                      <div className="text-[10px] font-mono text-blue-700/80 dark:text-blue-300/80">
                        4Q Sum {detailAssessment.fourQuarterSum.toFixed(1)}
                      </div>
                    </div>
                  </div>

                  {detailAssessment.activeQuarterCount > 0 && (
                    <div className="text-xs px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/40 text-[var(--color-text)]">
                      <span className="text-[var(--color-text-muted)]">Recommendation: </span>
                      <span className="font-medium">{detailAssessment.recommendation}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Recorded Machine & Process Expertise */}
              {expertise && (expertise.machineExpertise.length > 0 || expertise.skilledProcesses.length > 0) && (
                <div className="border border-[var(--color-border)] rounded-lg overflow-hidden">
                  <div className="bg-[var(--color-surface-2)] px-3 py-1.5 flex items-center justify-between text-xs font-semibold text-[var(--color-text)] border-b border-[var(--color-border)]">
                    <span>Recorded Process & Machine Expertise</span>
                    <span className="font-mono text-[11px] font-normal text-[var(--color-text-muted)]">
                      {expertise.skilledProcesses.length} Processes · {expertise.machineExpertise.length} Machines
                    </span>
                  </div>
                  <div className="p-3 space-y-2.5 text-xs">
                    {expertise.machineExpertise.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                          Expert Machines ({expertise.machineExpertise.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {expertise.machineExpertise.map(m => (
                            <span
                              key={m.machineCode}
                              className="px-2 py-0.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)]/60 font-mono text-[11px] text-[var(--color-text)]"
                            >
                              {m.machineCode} · <span className="text-blue-600 dark:text-blue-400">{m.expertiseLevel}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {expertise.skilledProcesses.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                          Skilled Processes ({expertise.skilledProcesses.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {expertise.skilledProcesses.map(sp => (
                            <div
                              key={sp.operationId}
                              className="px-2.5 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-bg)] flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-[var(--color-text)] truncate">
                                  {sp.operationName}
                                </div>
                                <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                                  {sp.turagCode} · {sp.machineType} · {sp.processLevel}
                                </div>
                              </div>
                              <div className="text-right shrink-0 font-mono tabular-nums">
                                <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  {sp.skillPct}%
                                </div>
                                <div className="text-[10px] text-[var(--color-text-muted)]">{sp.expertiseLevel}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Process-wise Skill Breakdown */}
              {allProcs.length > 0 && (
                <div className="border border-[var(--color-border)] rounded-lg overflow-hidden">
                  <div className="bg-[var(--color-surface-2)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] border-b border-[var(--color-border)]">
                    Recorded Operations & Process Skill % ({allProcs.length})
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-[var(--color-surface-2)]/50 text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                      <tr>
                        <th className="text-left px-2.5 py-1.5 font-medium">Turag / GSD Code</th>
                        <th className="text-left px-2.5 py-1.5 font-medium">Operation</th>
                        <th className="text-left px-2.5 py-1.5 font-medium">Level</th>
                        <th className="text-right px-2.5 py-1.5 font-medium">Avg Eff</th>
                        <th className="text-right px-2.5 py-1.5 font-medium">Avg DHU</th>
                        <th className="text-right px-2.5 py-1.5 font-medium">Skill %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {allProcs.map(p => (
                        <tr key={p.turagCode}>
                          <td className="px-2.5 py-1.5 font-mono text-[var(--color-text-muted)] whitespace-nowrap">
                            {p.turagCode} · {p.gsdCode}
                          </td>
                          <td className="px-2.5 py-1.5 text-[var(--color-text)]">{p.operationName}</td>
                          <td className="px-2.5 py-1.5 text-[var(--color-text-muted)] whitespace-nowrap">
                            {p.processLevel}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[var(--color-text)]">
                            {p.avgEfficiencyPct.toFixed(1)}%
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[var(--color-text)]">
                            {p.avgDhuPct.toFixed(2)}%
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                            {p.processSkillPct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Recent Daily Production & DHU Logs */}
              <div className="border border-[var(--color-border)] rounded-lg overflow-hidden">
                <div className="bg-[var(--color-surface-2)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] border-b border-[var(--color-border)]">
                  Recent Daily Production & DHU Records ({detailDailyLogs.length})
                </div>
                {detailDailyLogs.length === 0 ? (
                  <div className="px-3 py-4 text-xs text-center text-[var(--color-text-muted)]">
                    No daily production or DHU records logged for this employee yet.
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="bg-[var(--color-surface-2)]/50 text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                      <tr>
                        <th className="text-left px-2.5 py-1.5 font-medium">Date</th>
                        <th className="text-left px-2.5 py-1.5 font-medium">Qtr</th>
                        <th className="text-left px-2.5 py-1.5 font-medium">Operation</th>
                        <th className="text-right px-2.5 py-1.5 font-medium">Target</th>
                        <th className="text-right px-2.5 py-1.5 font-medium">Actual</th>
                        <th className="text-right px-2.5 py-1.5 font-medium">Eff %</th>
                        <th className="text-right px-2.5 py-1.5 font-medium">DHU %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {detailDailyLogs.map(log => {
                        const isQualityOnly = log.entryType === 'quality';
                        const isEfficiencyOnly = log.entryType === 'efficiency';
                        return (
                          <tr key={log.id}>
                            <td className="px-2.5 py-1.5 font-mono tabular-nums text-[var(--color-text)] whitespace-nowrap">
                              {log.date}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono text-[var(--color-text-muted)]">
                              {log.quarter}
                            </td>
                            <td className="px-2.5 py-1.5 text-[var(--color-text)]">
                              {log.operationName}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                              {isQualityOnly ? '—' : log.targetQty}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-medium text-[var(--color-text)]">
                              {isQualityOnly ? '—' : log.actualQty}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                              {isQualityOnly ? '—' : `${log.efficiencyPct.toFixed(1)}%`}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[var(--color-text)]">
                              {isEfficiencyOnly ? '—' : `${log.dhuPct.toFixed(2)}%`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add / Edit Employee Modal */}
      {modalEmp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEmployee}
            className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl w-full max-w-lg p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--color-text)]">
                {isEditingExisting ? `Edit Employee — ${modalEmp.empId}` : 'Add Operator / Employee'}
              </h3>
              <button
                type="button"
                onClick={() => setModalEmp(null)}
                className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Emp ID *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. TGSO010999"
                  value={modalEmp.empId}
                  onChange={e => setModalEmp({ ...modalEmp, empId: e.target.value })}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Employee Name *
                </label>
                <input
                  type="text"
                  required
                  value={modalEmp.empName}
                  onChange={e => setModalEmp({ ...modalEmp, empName: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Designation
                </label>
                <input
                  type="text"
                  value={modalEmp.designation}
                  onChange={e => setModalEmp({ ...modalEmp, designation: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Department
                </label>
                <input
                  type="text"
                  value={modalEmp.department}
                  onChange={e => setModalEmp({ ...modalEmp, department: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Sub Section / Sewing Line
                </label>
                <input
                  type="text"
                  value={modalEmp.subSection}
                  onChange={e => setModalEmp({ ...modalEmp, subSection: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Joining Date *
                </label>
                <input
                  type="date"
                  required
                  value={modalEmp.joinDateIso}
                  onChange={e =>
                    setModalEmp({
                      ...modalEmp,
                      joinDateIso: e.target.value,
                      joinDateRaw: e.target.value
                    })
                  }
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Gender
                </label>
                <select
                  value={modalEmp.gender}
                  onChange={e => setModalEmp({ ...modalEmp, gender: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                >
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Current Grade
                </label>
                <select
                  value={modalEmp.currentGrade}
                  onChange={e =>
                    setModalEmp({
                      ...modalEmp,
                      currentGrade: e.target.value as OperatorGradeCode
                    })
                  }
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                >
                  {GRADES.map(g => (
                    <option key={g} value={g}>Grade {g}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--color-border)]">
              <button
                type="button"
                onClick={() => setModalEmp(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] text-[var(--color-text)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Save Employee
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
