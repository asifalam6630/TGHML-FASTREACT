import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Cpu,
  Download,
  Gauge,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  Upload,
  User
} from 'lucide-react';
import {
  DailyOperatorProductionDhuEntry,
  EmployeeMasterRecord,
  ExpertiseLevel,
  OperationLibraryItem,
  OperatorExpertiseProfile,
  QuarterId,
  SkillMatrixSettings
} from '../../../types/skillAssessment';
import {
  calculateDailyTargetAndEfficiency,
  calculateDhuAndQualityAccuracy,
  clamp,
  getQuarterFromIsoDate,
  parseTuragDateToIso,
  round2
} from '../../../calc/skillAssessmentEngine';

interface DailyOperatorEntryTabProps {
  employees: EmployeeMasterRecord[];
  operations: OperationLibraryItem[];
  entries: DailyOperatorProductionDhuEntry[];
  operatorExpertise: Record<string, OperatorExpertiseProfile>;
  settings: SkillMatrixSettings;
  currentUserName: string;
  onAddEntries: (newEntries: DailyOperatorProductionDhuEntry[]) => void;
  onDeleteEntry: (id: string) => void;
  onSaveOperatorExpertise: (profile: OperatorExpertiseProfile) => void;
}

type ActiveSegment = 'efficiency' | 'quality' | 'expertise';

interface EffBatchDraft {
  operationId: string;
  workingMinutes: number;
  actualQty: string;
}

interface QualBatchDraft {
  operationId: string;
  checkedQty: string;
  defectCount: string;
  directDhuPct: string;
}

const STANDARD_MACHINES = [
  'SNLS',
  'DNLS',
  '3OL',
  '4OL',
  '5OL',
  'FL (Flat Bed)',
  'FL (Cylinder)',
  'FLBI',
  'KANSAI',
  'BARTACK',
  'ZZ',
  'BUTTON HOLE',
  'BUTTON ATTACH',
  'FEED OF ARM',
  'HEAT PRESS',
  'MANUAL'
];

const EXPERTISE_LEVELS: ExpertiseLevel[] = ['Trainee', 'Skilled', 'Expert', 'Trainer'];
const PAGE_SIZE = 40;

export const DailyOperatorEntryTab: React.FC<DailyOperatorEntryTabProps> = ({
  employees,
  operations,
  entries,
  operatorExpertise,
  settings,
  currentUserName,
  onAddEntries,
  onDeleteEntry,
  onSaveOperatorExpertise
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const currentYear = new Date().getFullYear();

  const [activeSegment, setActiveSegment] = useState<ActiveSegment>('efficiency');
  const [entryMode, setEntryMode] = useState<'single' | 'batch'>('single');
  const [entryDate, setEntryDate] = useState<string>(todayIso);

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

  const [empSearch, setEmpSearch] = useState<string>('');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');

  const filteredLineOperators = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees.filter(e => {
      if (e.department !== 'Sewing') return false;
      if (activeLine !== 'ALL' && e.subSection !== activeLine) return false;
      if (q) {
        return (
          e.empId.toLowerCase().includes(q) ||
          e.empName.toLowerCase().includes(q) ||
          e.designation.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, activeLine, empSearch]);

  const focusedOperator = useMemo(() => {
    if (selectedEmpId) {
      const exact = filteredLineOperators.find(o => o.empId === selectedEmpId);
      if (exact) return exact;
    }
    return filteredLineOperators[0] || null;
  }, [filteredLineOperators, selectedEmpId]);

  const opMap = useMemo(() => new Map(operations.map(o => [o.id, o])), [operations]);

  // --- Target Efficiency single-entry state ---
  const [effOpId, setEffOpId] = useState<string>(operations[0]?.id || '');
  const [workingMinutes, setWorkingMinutes] = useState<number>(
    settings.defaultWorkingMinutesPerDay || 480
  );
  const [actualQty, setActualQty] = useState<string>('');
  const [effRemarks, setEffRemarks] = useState<string>('');
  const [effBatch, setEffBatch] = useState<Record<string, EffBatchDraft>>({});

  // --- Quality Accuracy / DHU single-entry state ---
  const [qualOpId, setQualOpId] = useState<string>(operations[0]?.id || '');
  const [checkedQty, setCheckedQty] = useState<string>('150');
  const [defectCount, setDefectCount] = useState<string>('2');
  const [directDhuPct, setDirectDhuPct] = useState<string>('');
  const [qualRemarks, setQualRemarks] = useState<string>('');
  const [qualBatch, setQualBatch] = useState<Record<string, QualBatchDraft>>({});

  // --- Process & Machine Expertise editor state ---
  const [expOpId, setExpOpId] = useState<string>(operations[0]?.id || '');
  const [expSkillPct, setExpSkillPct] = useState<number>(80);
  const [expLevel, setExpLevel] = useState<ExpertiseLevel>('Skilled');
  const [customMachineInput, setCustomMachineInput] = useState<string>('');
  const [machineLevelSelect, setMachineLevelSelect] = useState<ExpertiseLevel>('Expert');

  // --- Log filters & pagination ---
  const [logYear, setLogYear] = useState<number>(currentYear);
  const [logQuarter, setLogQuarter] = useState<'ALL' | QuarterId>('ALL');
  const [logLine, setLogLine] = useState<string>('ALL');
  const [logSearch, setLogSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const { year: dateYear, quarter: dateQuarter } = useMemo(
    () => getQuarterFromIsoDate(entryDate),
    [entryDate]
  );

  // Active operation objects
  const activeEffOp = useMemo(
    () => opMap.get(effOpId) || operations[0] || null,
    [opMap, effOpId, operations]
  );
  const activeQualOp = useMemo(
    () => opMap.get(qualOpId) || operations[0] || null,
    [opMap, qualOpId, operations]
  );

  // Live previews
  const effPreview = useMemo(() => {
    const smv = activeEffOp?.smv || 0.5;
    const act = Number(actualQty) || 0;
    const { targetQty, efficiencyPct } = calculateDailyTargetAndEfficiency(
      smv,
      workingMinutes,
      act
    );
    const weightedPts = round2(
      (clamp(efficiencyPct, 0, 100) * settings.weights.targetEfficiencyPct) / 100
    );
    return { targetQty, efficiencyPct, weightedPts };
  }, [activeEffOp, workingMinutes, actualQty, settings.weights.targetEfficiencyPct]);

  const qualPreview = useMemo(() => {
    const chk = Number(checkedQty) || 0;
    const def = Number(defectCount) || 0;
    const dir = directDhuPct.trim() !== '' ? Number(directDhuPct) : null;
    const { dhuPct, qualityAccuracyPct } = calculateDhuAndQualityAccuracy(chk, def, dir, settings);
    const weightedPts = round2(
      (qualityAccuracyPct * settings.weights.qualityAccuracyPct) / 100
    );
    return { dhuPct, qualityAccuracyPct, weightedPts };
  }, [checkedQty, defectCount, directDhuPct, settings]);

  // Focused operator's expertise profile
  const focusedExpertise: OperatorExpertiseProfile = useMemo(() => {
    if (!focusedOperator) {
      return {
        empId: '',
        skilledProcesses: [],
        machineExpertise: [],
        updatedBy: currentUserName,
        updatedAt: new Date().toISOString()
      };
    }
    return (
      operatorExpertise[focusedOperator.empId] || {
        empId: focusedOperator.empId,
        skilledProcesses: [],
        machineExpertise: [],
        updatedBy: currentUserName,
        updatedAt: new Date().toISOString()
      }
    );
  }, [focusedOperator, operatorExpertise, currentUserName]);

  // --- Save Single Target Efficiency ---
  const handleSaveSingleEfficiency = (e: React.FormEvent) => {
    e.preventDefault();
    if (!focusedOperator || !activeEffOp) {
      showToast('Select both an employee and an operation.');
      return;
    }
    const act = Number(actualQty);
    if (!Number.isFinite(act) || act <= 0) {
      showToast('Enter a valid Actual Achievement Quantity.');
      return;
    }
    const { targetQty, efficiencyPct } = calculateDailyTargetAndEfficiency(
      activeEffOp.smv,
      workingMinutes,
      act
    );

    const record: DailyOperatorProductionDhuEntry = {
      id: `dpe-eff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      entryType: 'efficiency',
      date: entryDate,
      year: dateYear,
      quarter: dateQuarter,
      line: focusedOperator.subSection,
      empId: focusedOperator.empId,
      empName: focusedOperator.empName,
      operationId: activeEffOp.id,
      turagCode: activeEffOp.turagCode,
      gsdCode: activeEffOp.gsdCode,
      operationName: activeEffOp.operationName,
      processLevel: activeEffOp.processLevel,
      machineType: activeEffOp.machineType,
      smv: activeEffOp.smv,
      workingMinutes,
      targetQty,
      actualQty: act,
      efficiencyPct,
      checkedQty: 0,
      defectCount: 0,
      dhuPct: 0,
      qualityAccuracyPct: 0,
      remarks: effRemarks.trim() || undefined,
      enteredBy: currentUserName,
      updatedAt: new Date().toISOString()
    };

    onAddEntries([record]);
    setActualQty('');
    setEffRemarks('');
    showToast(
      `Saved Target Efficiency for ${focusedOperator.empName} (${efficiencyPct.toFixed(1)}%) into ${dateQuarter} ${dateYear}.`
    );
  };

  // --- Save Single Quality Accuracy / DHU ---
  const handleSaveSingleQuality = (e: React.FormEvent) => {
    e.preventDefault();
    if (!focusedOperator || !activeQualOp) {
      showToast('Select both an employee and an operation.');
      return;
    }
    const chk = Math.max(0, Number(checkedQty) || 0);
    const def = Math.max(0, Number(defectCount) || 0);
    const dir = directDhuPct.trim() !== '' ? Number(directDhuPct) : null;
    if (chk <= 0 && dir === null) {
      showToast('Enter Checked Qty + Defects or Direct DHU / DGU %.');
      return;
    }
    const { dhuPct, qualityAccuracyPct } = calculateDhuAndQualityAccuracy(chk, def, dir, settings);

    const record: DailyOperatorProductionDhuEntry = {
      id: `dpe-qual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      entryType: 'quality',
      date: entryDate,
      year: dateYear,
      quarter: dateQuarter,
      line: focusedOperator.subSection,
      empId: focusedOperator.empId,
      empName: focusedOperator.empName,
      operationId: activeQualOp.id,
      turagCode: activeQualOp.turagCode,
      gsdCode: activeQualOp.gsdCode,
      operationName: activeQualOp.operationName,
      processLevel: activeQualOp.processLevel,
      machineType: activeQualOp.machineType,
      smv: activeQualOp.smv,
      workingMinutes: 0,
      targetQty: 0,
      actualQty: 0,
      efficiencyPct: 0,
      checkedQty: chk,
      defectCount: def,
      dhuPct,
      qualityAccuracyPct,
      remarks: qualRemarks.trim() || undefined,
      enteredBy: currentUserName,
      updatedAt: new Date().toISOString()
    };

    onAddEntries([record]);
    setDirectDhuPct('');
    setQualRemarks('');
    showToast(
      `Saved Quality Accuracy for ${focusedOperator.empName} (DHU ${dhuPct.toFixed(2)}% → ${qualityAccuracyPct.toFixed(1)}%) into ${dateQuarter} ${dateYear}.`
    );
  };

  // --- Save Batch Sheet (Efficiency or Quality) ---
  const handleSaveEffBatch = () => {
    const toSave: DailyOperatorProductionDhuEntry[] = [];
    filteredLineOperators.forEach(emp => {
      const row = effBatch[emp.empId];
      if (!row) return;
      const act = Number(row.actualQty);
      if (!Number.isFinite(act) || act <= 0) return;
      const op = opMap.get(row.operationId) || operations[0];
      if (!op) return;
      const mins = Math.max(1, Number(row.workingMinutes) || 480);
      const { targetQty, efficiencyPct } = calculateDailyTargetAndEfficiency(op.smv, mins, act);
      toSave.push({
        id: `dpe-eff-${Date.now()}-${emp.empId}`,
        entryType: 'efficiency',
        date: entryDate,
        year: dateYear,
        quarter: dateQuarter,
        line: emp.subSection,
        empId: emp.empId,
        empName: emp.empName,
        operationId: op.id,
        turagCode: op.turagCode,
        gsdCode: op.gsdCode,
        operationName: op.operationName,
        processLevel: op.processLevel,
        machineType: op.machineType,
        smv: op.smv,
        workingMinutes: mins,
        targetQty,
        actualQty: act,
        efficiencyPct,
        checkedQty: 0,
        defectCount: 0,
        dhuPct: 0,
        qualityAccuracyPct: 0,
        enteredBy: currentUserName,
        updatedAt: new Date().toISOString()
      });
    });

    if (toSave.length === 0) {
      showToast('Enter Actual Qty for at least one operator before saving.');
      return;
    }
    onAddEntries(toSave);
    setEffBatch({});
    showToast(`Saved ${toSave.length} Target Efficiency entries for ${dateQuarter} ${dateYear}.`);
  };

  const handleSaveQualBatch = () => {
    const toSave: DailyOperatorProductionDhuEntry[] = [];
    filteredLineOperators.forEach(emp => {
      const row = qualBatch[emp.empId];
      if (!row) return;
      const chk = Math.max(0, Number(row.checkedQty) || 0);
      const def = Math.max(0, Number(row.defectCount) || 0);
      const dir = row.directDhuPct.trim() !== '' ? Number(row.directDhuPct) : null;
      if (chk <= 0 && dir === null) return;
      const op = opMap.get(row.operationId) || operations[0];
      if (!op) return;
      const { dhuPct, qualityAccuracyPct } = calculateDhuAndQualityAccuracy(
        chk,
        def,
        dir,
        settings
      );
      toSave.push({
        id: `dpe-qual-${Date.now()}-${emp.empId}`,
        entryType: 'quality',
        date: entryDate,
        year: dateYear,
        quarter: dateQuarter,
        line: emp.subSection,
        empId: emp.empId,
        empName: emp.empName,
        operationId: op.id,
        turagCode: op.turagCode,
        gsdCode: op.gsdCode,
        operationName: op.operationName,
        processLevel: op.processLevel,
        machineType: op.machineType,
        smv: op.smv,
        workingMinutes: 0,
        targetQty: 0,
        actualQty: 0,
        efficiencyPct: 0,
        checkedQty: chk,
        defectCount: def,
        dhuPct,
        qualityAccuracyPct,
        enteredBy: currentUserName,
        updatedAt: new Date().toISOString()
      });
    });

    if (toSave.length === 0) {
      showToast('Enter Checked Qty or Direct DHU % for at least one operator before saving.');
      return;
    }
    onAddEntries(toSave);
    setQualBatch({});
    showToast(`Saved ${toSave.length} Quality / DHU entries for ${dateQuarter} ${dateYear}.`);
  };

  // --- Process & Machine Expertise handlers ---
  const handleAddSkilledProcess = () => {
    if (!focusedOperator) return;
    const op = opMap.get(expOpId) || operations[0];
    if (!op) return;
    const nextProcs = focusedExpertise.skilledProcesses.filter(p => p.operationId !== op.id);
    nextProcs.unshift({
      operationId: op.id,
      turagCode: op.turagCode,
      gsdCode: op.gsdCode,
      operationName: op.operationName,
      machineType: op.machineType,
      processLevel: op.processLevel,
      skillPct: clamp(expSkillPct, 0, 100),
      expertiseLevel: expLevel,
      certifiedDate: todayIso
    });
    // Also auto-add the machine if not yet listed
    const mcCode = op.machineType.split(' ')[0].trim();
    const nextMachines = [...focusedExpertise.machineExpertise];
    if (mcCode && !nextMachines.some(m => m.machineCode.toLowerCase() === mcCode.toLowerCase())) {
      nextMachines.push({ machineCode: mcCode, expertiseLevel: expLevel });
    }
    onSaveOperatorExpertise({
      empId: focusedOperator.empId,
      skilledProcesses: nextProcs,
      machineExpertise: nextMachines,
      updatedBy: currentUserName,
      updatedAt: new Date().toISOString()
    });
    showToast(
      `Recorded skilled process ${op.turagCode} (${expSkillPct}%) for ${focusedOperator.empName}.`
    );
  };

  const handleRemoveSkilledProcess = (operationId: string) => {
    if (!focusedOperator) return;
    onSaveOperatorExpertise({
      ...focusedExpertise,
      empId: focusedOperator.empId,
      skilledProcesses: focusedExpertise.skilledProcesses.filter(
        p => p.operationId !== operationId
      ),
      updatedBy: currentUserName,
      updatedAt: new Date().toISOString()
    });
  };

  const handleToggleMachine = (machineCode: string) => {
    if (!focusedOperator) return;
    const exists = focusedExpertise.machineExpertise.some(
      m => m.machineCode.toLowerCase() === machineCode.toLowerCase()
    );
    const nextMachines = exists
      ? focusedExpertise.machineExpertise.filter(
          m => m.machineCode.toLowerCase() !== machineCode.toLowerCase()
        )
      : [
          ...focusedExpertise.machineExpertise,
          { machineCode, expertiseLevel: machineLevelSelect }
        ];
    onSaveOperatorExpertise({
      ...focusedExpertise,
      empId: focusedOperator.empId,
      machineExpertise: nextMachines,
      updatedBy: currentUserName,
      updatedAt: new Date().toISOString()
    });
  };

  const handleAddCustomMachine = () => {
    const clean = customMachineInput.trim().toUpperCase();
    if (!clean || !focusedOperator) return;
    if (!focusedExpertise.machineExpertise.some(m => m.machineCode.toUpperCase() === clean)) {
      onSaveOperatorExpertise({
        ...focusedExpertise,
        empId: focusedOperator.empId,
        machineExpertise: [
          ...focusedExpertise.machineExpertise,
          { machineCode: clean, expertiseLevel: machineLevelSelect }
        ],
        updatedBy: currentUserName,
        updatedAt: new Date().toISOString()
      });
    }
    setCustomMachineInput('');
  };

  // --- CSV / Excel Bulk Import for active segment ---
  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

      const empMap = new Map(employees.map(emp => [emp.empId.toUpperCase(), emp]));
      const opByCode = new Map<string, OperationLibraryItem>();
      operations.forEach(op => {
        opByCode.set(op.turagCode.toUpperCase(), op);
        opByCode.set(op.gsdCode.toUpperCase(), op);
      });

      const imported: DailyOperatorProductionDhuEntry[] = [];
      rows.forEach((raw, idx) => {
        const norm: Record<string, string> = {};
        Object.entries(raw).forEach(([k, v]) => {
          norm[k.toLowerCase().trim()] = String(v ?? '').trim();
        });
        const empId = (norm['emp id'] || norm['operator id'] || norm['empid'] || '').toUpperCase();
        if (!empId) return;
        const emp = empMap.get(empId);
        const dt = parseTuragDateToIso(norm['date'] || entryDate) || entryDate;
        const { year, quarter } = getQuarterFromIsoDate(dt);
        const code = (norm['turag code'] || norm['gsd code'] || norm['operation code'] || '').toUpperCase();
        const op = opByCode.get(code) || operations[0];
        if (!op) return;

        if (activeSegment === 'efficiency') {
          const act = Number(norm['actual qty'] || norm['actual'] || norm['achieved qty'] || norm['qty']);
          if (!Number.isFinite(act) || act <= 0) return;
          const mins =
            Number(norm['working minutes'] || norm['mins'] || settings.defaultWorkingMinutesPerDay) ||
            480;
          const smv = Number(norm['smv'] || norm['smb']) || op.smv;
          const { targetQty, efficiencyPct } = calculateDailyTargetAndEfficiency(smv, mins, act);
          imported.push({
            id: `dpe-eff-imp-${Date.now()}-${idx}`,
            entryType: 'efficiency',
            date: dt,
            year,
            quarter,
            line: norm['line'] || emp?.subSection || (activeLine === 'ALL' ? 'Line 01' : activeLine),
            empId: emp?.empId || empId,
            empName: emp?.empName || norm['emp name'] || empId,
            operationId: op.id,
            turagCode: op.turagCode,
            gsdCode: op.gsdCode,
            operationName: op.operationName,
            processLevel: op.processLevel,
            machineType: op.machineType,
            smv,
            workingMinutes: mins,
            targetQty,
            actualQty: act,
            efficiencyPct,
            checkedQty: 0,
            defectCount: 0,
            dhuPct: 0,
            qualityAccuracyPct: 0,
            enteredBy: `${currentUserName} (Import)`,
            updatedAt: new Date().toISOString()
          });
        } else if (activeSegment === 'quality') {
          const chk = Number(norm['checked qty'] || norm['checked']) || 0;
          const def = Number(norm['defects'] || norm['defect count']) || 0;
          const direct = norm['dhu'] || norm['dhu %'] || norm['dgu'] || norm['dgu %'];
          const dirNum = direct !== '' ? Number(direct) : null;
          if (chk <= 0 && dirNum === null) return;
          const { dhuPct, qualityAccuracyPct } = calculateDhuAndQualityAccuracy(
            chk,
            def,
            dirNum,
            settings
          );
          imported.push({
            id: `dpe-qual-imp-${Date.now()}-${idx}`,
            entryType: 'quality',
            date: dt,
            year,
            quarter,
            line: norm['line'] || emp?.subSection || (activeLine === 'ALL' ? 'Line 01' : activeLine),
            empId: emp?.empId || empId,
            empName: emp?.empName || norm['emp name'] || empId,
            operationId: op.id,
            turagCode: op.turagCode,
            gsdCode: op.gsdCode,
            operationName: op.operationName,
            processLevel: op.processLevel,
            machineType: op.machineType,
            smv: op.smv,
            workingMinutes: 0,
            targetQty: 0,
            actualQty: 0,
            efficiencyPct: 0,
            checkedQty: chk,
            defectCount: def,
            dhuPct,
            qualityAccuracyPct,
            enteredBy: `${currentUserName} (Import)`,
            updatedAt: new Date().toISOString()
          });
        }
      });

      if (imported.length > 0) {
        onAddEntries(imported);
        showToast(
          `Imported ${imported.length} ${activeSegment === 'efficiency' ? 'Target Efficiency' : 'Quality / DHU'} records.`
        );
      } else {
        showToast('No valid rows found for import.');
      }
    } catch {
      showToast('Failed to parse file. Upload a valid CSV or Excel (.xlsx) file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Filtered logs strictly for the active segment
  const filteredLogEntries = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return entries
      .filter(e => {
        if (activeSegment === 'efficiency' && e.entryType === 'quality') return false;
        if (activeSegment === 'quality' && e.entryType === 'efficiency') return false;
        if (e.year !== logYear) return false;
        if (logQuarter !== 'ALL' && e.quarter !== logQuarter) return false;
        if (logLine !== 'ALL' && e.line !== logLine) return false;
        if (q) {
          return (
            e.empId.toLowerCase().includes(q) ||
            e.empName.toLowerCase().includes(q) ||
            e.turagCode.toLowerCase().includes(q) ||
            e.gsdCode.toLowerCase().includes(q) ||
            e.operationName.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  }, [entries, activeSegment, logYear, logQuarter, logLine, logSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredLogEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedEntries = filteredLogEntries.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const expTotalPages = Math.max(1, Math.ceil(filteredLineOperators.length / PAGE_SIZE));
  const safeExpPage = Math.min(page, expTotalPages);
  const pagedExpOperators = filteredLineOperators.slice(
    (safeExpPage - 1) * PAGE_SIZE,
    safeExpPage * PAGE_SIZE
  );

  const handleExport = () => {
    if (activeSegment === 'efficiency') {
      const rows = filteredLogEntries.map(e => ({
        Date: e.date,
        Quarter: e.quarter,
        Line: e.line,
        'Emp ID': e.empId,
        'Emp Name': e.empName,
        'Turag Code': e.turagCode,
        'GSD Code': e.gsdCode,
        Operation: e.operationName,
        'Process Level': e.processLevel,
        SMV: e.smv,
        'Working Mins': e.workingMinutes,
        'Target Qty': e.targetQty,
        'Actual Qty': e.actualQty,
        'Efficiency %': e.efficiencyPct,
        [`Final Reading (${settings.weights.targetEfficiencyPct}%)`]: round2(
          (clamp(e.efficiencyPct, 0, 100) * settings.weights.targetEfficiencyPct) / 100
        ),
        'Entered By': e.enteredBy
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Target_Efficiency');
      XLSX.writeFile(wb, `Turag_Target_Efficiency_${logYear}_${logQuarter}.xlsx`);
    } else if (activeSegment === 'quality') {
      const rows = filteredLogEntries.map(e => ({
        Date: e.date,
        Quarter: e.quarter,
        Line: e.line,
        'Emp ID': e.empId,
        'Emp Name': e.empName,
        'Turag Code': e.turagCode,
        'GSD Code': e.gsdCode,
        Operation: e.operationName,
        'Checked Qty': e.checkedQty,
        Defects: e.defectCount,
        'DHU / DGU %': e.dhuPct,
        'Quality Accuracy %': e.qualityAccuracyPct,
        [`Final Reading (${settings.weights.qualityAccuracyPct}%)`]: round2(
          (e.qualityAccuracyPct * settings.weights.qualityAccuracyPct) / 100
        ),
        'Entered By': e.enteredBy
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Quality_DHU');
      XLSX.writeFile(wb, `Turag_Quality_Accuracy_DHU_${logYear}_${logQuarter}.xlsx`);
    } else {
      const rows = filteredLineOperators.map(emp => {
        const prof = operatorExpertise[emp.empId];
        const procs = prof?.skilledProcesses || [];
        const mcs = prof?.machineExpertise || [];
        const avgSkill =
          procs.length > 0
            ? round2(procs.reduce((s, p) => s + p.skillPct, 0) / procs.length)
            : 0;
        const critCnt = procs.filter(
          p => p.processLevel === 'Critical' || p.processLevel === 'Super-Critical'
        ).length;
        return {
          'Emp ID': emp.empId,
          'Emp Name': emp.empName,
          Line: emp.subSection,
          Designation: emp.designation,
          'Skilled Process Count': procs.length,
          'Critical Process Count': critCnt,
          'Expert Machine Count': mcs.length,
          'Expert Machines': mcs.map(m => `${m.machineCode} (${m.expertiseLevel})`).join(', '),
          'Skilled Processes': procs.map(p => `${p.turagCode}: ${p.operationName} (${p.skillPct}%)`).join('; '),
          'Avg Process Skill %': avgSkill
        };
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Process_Machine_Expertise');
      XLSX.writeFile(wb, `Turag_Process_Machine_Expertise_${activeLine}.xlsx`);
    }
  };

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    entries.forEach(e => set.add(e.year));
    return Array.from(set).sort((a, b) => b - a);
  }, [entries, currentYear]);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top Separated Tabs + Employee Filter & Selector Bar (Attendance-style) */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
          {/* 3 Separated Tabs */}
          <div className="inline-flex flex-wrap rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setActiveSegment('efficiency');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 ${
                activeSegment === 'efficiency'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
              Target Efficiency ({settings.weights.targetEfficiencyPct}%)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSegment('quality');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 ${
                activeSegment === 'quality'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Quality Accuracy / DHU ({settings.weights.qualityAccuracyPct}%)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSegment('expertise');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors flex items-center gap-1.5 ${
                activeSegment === 'expertise'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Process & Machine Expertise
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeSegment !== 'expertise' && (
              <>
                <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setEntryMode('single')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      entryMode === 'single'
                        ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-xs'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                    }`}
                  >
                    Single Entry
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('batch')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 ${
                      entryMode === 'batch'
                        ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-xs'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    Line Batch Sheet
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleFileImport}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import CSV/Excel
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleExport}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
          </div>
        </div>

        {/* Employee Filter & Selector Context Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
          {activeSegment !== 'expertise' && (
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                Entry Date ({dateQuarter} {dateYear})
              </label>
              <input
                type="date"
                value={entryDate}
                onChange={e => setEntryDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
              />
            </div>
          )}

          <div className={activeSegment === 'expertise' ? 'lg:col-span-3' : 'lg:col-span-2'}>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Sewing Line
            </label>
            <select
              value={activeLine}
              onChange={e => {
                setSelectedLine(e.target.value);
                setSelectedEmpId('');
                setEffBatch({});
                setQualBatch({});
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

          <div className={activeSegment === 'expertise' ? 'lg:col-span-4' : 'lg:col-span-3'}>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Filter Employee (ID / Name)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
              <input
                type="text"
                value={empSearch}
                onChange={e => {
                  setEmpSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, name, designation..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
              />
            </div>
          </div>

          <div className="lg:col-span-5">
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Select Employee ({filteredLineOperators.length} available)
            </label>
            <select
              value={focusedOperator?.empId || ''}
              onChange={e => setSelectedEmpId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-blue-500/40 bg-[var(--color-bg)] text-[var(--color-text)] font-medium"
            >
              {filteredLineOperators.length === 0 ? (
                <option value="">No employees match filter</option>
              ) : (
                filteredLineOperators.slice(0, 250).map(op => (
                  <option key={op.empId} value={op.empId}>
                    {op.empId} — {op.empName} ({op.subSection} · {op.designation})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </div>

      {/* SEGMENT 1: TARGET EFFICIENCY (60%) */}
      {activeSegment === 'efficiency' && (
        <>
          {entryMode === 'single' && focusedOperator ? (
            <form
              onSubmit={handleSaveSingleEfficiency}
              className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-4"
            >
              {/* Employee Header + Live Target Efficiency Reading */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[var(--color-text)]">
                        {focusedOperator.empName}
                      </span>
                      <span className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {focusedOperator.empId}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--color-text-muted)]">
                      {focusedOperator.designation} · {focusedOperator.subSection} ·{' '}
                      <span className="font-mono">
                        {focusedExpertise.skilledProcesses.length} Skilled Processes ·{' '}
                        {focusedExpertise.machineExpertise.length} Expert Machines
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      SMV Target Qty
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-[var(--color-text)]">
                      {effPreview.targetQty.toLocaleString()} pcs
                    </div>
                  </div>
                  <div className="text-right border-l border-[var(--color-border)] pl-4">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      Efficiency %
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {effPreview.efficiencyPct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="text-right border-l border-[var(--color-border)] pl-4">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      Final Reading ({settings.weights.targetEfficiencyPct}%)
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {effPreview.weightedPts.toFixed(2)} / {settings.weights.targetEfficiencyPct}
                    </div>
                  </div>
                </div>
              </div>

              {/* Efficiency Entry Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs items-end">
                <div className="lg:col-span-4">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Operation (Turag / GSD Code + SMV + Machine)
                  </label>
                  <select
                    value={activeEffOp?.id || ''}
                    onChange={e => setEffOpId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  >
                    {operations.map(op => (
                      <option key={op.id} value={op.id}>
                        [{op.turagCode} | {op.gsdCode}] {op.operationName} — SMV {op.smv} ({op.processLevel})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-1">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Mins
                  </label>
                  <input
                    type="number"
                    min={60}
                    max={720}
                    value={workingMinutes}
                    onChange={e => setWorkingMinutes(Number(e.target.value) || 480)}
                    className="w-full px-2 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Actual Achievement Qty *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    placeholder="e.g. 680"
                    value={actualQty}
                    onChange={e => setActualQty(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-blue-500/50 bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Remarks
                  </label>
                  <input
                    type="text"
                    placeholder="Optional note"
                    value={effRemarks}
                    onChange={e => setEffRemarks(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Entry By (Login Info)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={currentUserName}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] cursor-default"
                  />
                </div>

                <div className="lg:col-span-1">
                  <button
                    type="submit"
                    className="w-full px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--color-text)]">
                  Target Efficiency Line Batch Sheet — {activeLine} ({entryDate})
                </h3>
                <button
                  type="button"
                  onClick={handleSaveEffBatch}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save All Entered Efficiency Rows
                </button>
              </div>
              <div className="overflow-x-auto max-h-[360px] border border-[var(--color-border)] rounded-lg">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                    <tr>
                      <th className="text-left px-2.5 py-2 font-medium">Employee</th>
                      <th className="text-left px-2.5 py-2 font-medium">Operation (Turag / SMV)</th>
                      <th className="text-right px-2 py-2 font-medium">Mins</th>
                      <th className="text-right px-2 py-2 font-medium">Target</th>
                      <th className="text-right px-2 py-2 font-medium">Actual Qty</th>
                      <th className="text-right px-2.5 py-2 font-medium">Eff %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {filteredLineOperators.slice(0, 80).map(emp => {
                      const row: EffBatchDraft = effBatch[emp.empId] || {
                        operationId: operations[0]?.id || '',
                        workingMinutes: settings.defaultWorkingMinutesPerDay || 480,
                        actualQty: ''
                      };
                      const op = opMap.get(row.operationId) || operations[0];
                      const calc = calculateDailyTargetAndEfficiency(
                        op?.smv || 0.5,
                        row.workingMinutes,
                        Number(row.actualQty) || 0
                      );
                      const setField = (f: keyof EffBatchDraft, v: string | number) =>
                        setEffBatch(prev => ({
                          ...prev,
                          [emp.empId]: { ...row, [f]: v }
                        }));
                      return (
                        <tr key={emp.empId} className="hover:bg-[var(--color-surface-2)]/40">
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            <div className="font-medium text-[var(--color-text)]">{emp.empName}</div>
                            <div className="text-[10px] font-mono text-[var(--color-text-muted)]">{emp.empId}</div>
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={row.operationId}
                              onChange={e => setField('operationId', e.target.value)}
                              className="w-64 px-2 py-1 text-xs rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                            >
                              {operations.map(o => (
                                <option key={o.id} value={o.id}>
                                  {o.turagCode} — {o.operationName} ({o.smv})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-1.5 py-1.5 text-right">
                            <input
                              type="number"
                              value={row.workingMinutes}
                              onChange={e => setField('workingMinutes', Number(e.target.value) || 480)}
                              className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                            {calc.targetQty}
                          </td>
                          <td className="px-1.5 py-1.5 text-right">
                            <input
                              type="number"
                              placeholder="0"
                              value={row.actualQty}
                              onChange={e => setField('actualQty', e.target.value)}
                              className="w-20 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-blue-500/40 bg-[var(--color-bg)] text-[var(--color-text)]"
                            />
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                            {row.actualQty ? `${calc.efficiencyPct.toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* SEGMENT 2: QUALITY ACCURACY / DHU (20%) */}
      {activeSegment === 'quality' && (
        <>
          {entryMode === 'single' && focusedOperator ? (
            <form
              onSubmit={handleSaveSingleQuality}
              className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-4"
            >
              {/* Employee Header + Live Quality Accuracy Reading */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[var(--color-text)]">
                        {focusedOperator.empName}
                      </span>
                      <span className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {focusedOperator.empId}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--color-text-muted)]">
                      {focusedOperator.designation} · {focusedOperator.subSection} · Quality Inspection ({dateQuarter} {dateYear})
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      DHU / DGU %
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-[var(--color-text)]">
                      {qualPreview.dhuPct.toFixed(2)}%
                    </div>
                  </div>
                  <div className="text-right border-l border-[var(--color-border)] pl-4">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      Quality Accuracy
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {qualPreview.qualityAccuracyPct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="text-right border-l border-[var(--color-border)] pl-4">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      Final Reading ({settings.weights.qualityAccuracyPct}%)
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {qualPreview.weightedPts.toFixed(2)} / {settings.weights.qualityAccuracyPct}
                    </div>
                  </div>
                </div>
              </div>

              {/* Quality Entry Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs items-end">
                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Operation Inspected (Turag / GSD)
                  </label>
                  <select
                    value={activeQualOp?.id || ''}
                    onChange={e => setQualOpId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  >
                    {operations.map(op => (
                      <option key={op.id} value={op.id}>
                        [{op.turagCode}] {op.operationName} ({op.processLevel})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-1">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Checked
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={checkedQty}
                    onChange={e => setCheckedQty(e.target.value)}
                    className="w-full px-2 py-1.5 font-mono tabular-nums rounded-lg border border-blue-500/50 bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>

                <div className="lg:col-span-1">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Defects
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={defectCount}
                    onChange={e => setDefectCount(e.target.value)}
                    className="w-full px-2 py-1.5 font-mono tabular-nums rounded-lg border border-blue-500/50 bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Or Direct DHU / DGU %
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    placeholder="Optional"
                    value={directDhuPct}
                    onChange={e => setDirectDhuPct(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Defect / QC Remarks
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Skip stitch / clean"
                    value={qualRemarks}
                    onChange={e => setQualRemarks(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Inspector (Login Info)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={currentUserName}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] cursor-default"
                  />
                </div>

                <div className="lg:col-span-1">
                  <button
                    type="submit"
                    className="w-full px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--color-text)]">
                  Quality Accuracy / DHU Line Batch Sheet — {activeLine} ({entryDate})
                </h3>
                <button
                  type="button"
                  onClick={handleSaveQualBatch}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save All Entered Quality Rows
                </button>
              </div>
              <div className="overflow-x-auto max-h-[360px] border border-[var(--color-border)] rounded-lg">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                    <tr>
                      <th className="text-left px-2.5 py-2 font-medium">Employee</th>
                      <th className="text-left px-2.5 py-2 font-medium">Operation</th>
                      <th className="text-right px-2 py-2 font-medium">Checked</th>
                      <th className="text-right px-2 py-2 font-medium">Defects</th>
                      <th className="text-right px-2 py-2 font-medium">Direct DHU %</th>
                      <th className="text-right px-2 py-2 font-medium">Calc DHU %</th>
                      <th className="text-right px-2.5 py-2 font-medium">Qual Acc %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {filteredLineOperators.slice(0, 80).map(emp => {
                      const row: QualBatchDraft = qualBatch[emp.empId] || {
                        operationId: operations[0]?.id || '',
                        checkedQty: '',
                        defectCount: '0',
                        directDhuPct: ''
                      };
                      const chk = Number(row.checkedQty) || 0;
                      const def = Number(row.defectCount) || 0;
                      const dir = row.directDhuPct.trim() !== '' ? Number(row.directDhuPct) : null;
                      const calc = calculateDhuAndQualityAccuracy(chk, def, dir, settings);
                      const hasVal = chk > 0 || dir !== null;
                      const setField = (f: keyof QualBatchDraft, v: string) =>
                        setQualBatch(prev => ({
                          ...prev,
                          [emp.empId]: { ...row, [f]: v }
                        }));
                      return (
                        <tr key={emp.empId} className="hover:bg-[var(--color-surface-2)]/40">
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            <div className="font-medium text-[var(--color-text)]">{emp.empName}</div>
                            <div className="text-[10px] font-mono text-[var(--color-text-muted)]">{emp.empId}</div>
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={row.operationId}
                              onChange={e => setField('operationId', e.target.value)}
                              className="w-60 px-2 py-1 text-xs rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                            >
                              {operations.map(o => (
                                <option key={o.id} value={o.id}>
                                  {o.turagCode} — {o.operationName}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-1.5 py-1.5 text-right">
                            <input
                              type="number"
                              placeholder="150"
                              value={row.checkedQty}
                              onChange={e => setField('checkedQty', e.target.value)}
                              className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-blue-500/40 bg-[var(--color-bg)] text-[var(--color-text)]"
                            />
                          </td>
                          <td className="px-1.5 py-1.5 text-right">
                            <input
                              type="number"
                              value={row.defectCount}
                              onChange={e => setField('defectCount', e.target.value)}
                              className="w-14 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                            />
                          </td>
                          <td className="px-1.5 py-1.5 text-right">
                            <input
                              type="number"
                              step="0.1"
                              placeholder="Opt."
                              value={row.directDhuPct}
                              onChange={e => setField('directDhuPct', e.target.value)}
                              className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--color-text)]">
                            {hasVal ? `${calc.dhuPct.toFixed(2)}%` : '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                            {hasVal ? `${calc.qualityAccuracyPct.toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* SEGMENT 3: PROCESS & MACHINE EXPERTISE RECORDING */}
      {activeSegment === 'expertise' && (
        <>
          {focusedOperator && (
            <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-4">
              {/* Employee Header & Expertise Count Summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[var(--color-text)]">
                        {focusedOperator.empName}
                      </span>
                      <span className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {focusedOperator.empId}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--color-text-muted)]">
                      {focusedOperator.designation} · {focusedOperator.subSection} · Recorded By:{' '}
                      <strong className="text-[var(--color-text)]">{currentUserName}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      Skilled Processes
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {focusedExpertise.skilledProcesses.length}
                    </div>
                  </div>
                  <div className="text-right border-l border-[var(--color-border)] pl-4">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      Critical / Super-Crit
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-[var(--color-text)]">
                      {
                        focusedExpertise.skilledProcesses.filter(
                          p =>
                            p.processLevel === 'Critical' ||
                            p.processLevel === 'Super-Critical'
                        ).length
                      }
                    </div>
                  </div>
                  <div className="text-right border-l border-[var(--color-border)] pl-4">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                      Expert Machines
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {focusedExpertise.machineExpertise.length}
                    </div>
                  </div>
                </div>
              </div>

              {/* Split Panels: Left = Machine Expertise, Right = Skilled Processes */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Machine Expertise Recording */}
                <div className="lg:col-span-5 border border-[var(--color-border)] rounded-lg p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
                      Machine Expertise ({focusedExpertise.machineExpertise.length})
                    </h4>
                    <select
                      value={machineLevelSelect}
                      onChange={e => setMachineLevelSelect(e.target.value as ExpertiseLevel)}
                      className="px-2 py-0.5 text-[11px] rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    >
                      {EXPERTISE_LEVELS.map(lv => (
                        <option key={lv} value={lv}>Assign: {lv}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {STANDARD_MACHINES.map(mc => {
                      const matched = focusedExpertise.machineExpertise.find(
                        m => m.machineCode.toLowerCase() === mc.toLowerCase()
                      );
                      return (
                        <button
                          key={mc}
                          type="button"
                          onClick={() => handleToggleMachine(mc)}
                          className={`px-2 py-1.5 text-[11px] font-mono rounded-md border text-left transition-colors cursor-pointer ${
                            matched
                              ? 'border-blue-600 bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'border-[var(--color-border)] bg-[var(--color-surface-2)]/40 text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                          }`}
                        >
                          <div className="truncate">{mc}</div>
                          {matched && (
                            <div className="text-[9px] font-sans opacity-80">
                              {matched.expertiseLevel}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1 border-t border-[var(--color-border)]">
                    <input
                      type="text"
                      value={customMachineInput}
                      onChange={e => setCustomMachineInput(e.target.value)}
                      placeholder="Add custom machine code..."
                      className="flex-1 px-2.5 py-1 text-xs font-mono rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomMachine}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Skilled Processes Recording */}
                <div className="lg:col-span-7 border border-[var(--color-border)] rounded-lg p-3 space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
                    Skilled Processes Record ({focusedExpertise.skilledProcesses.length})
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-xs">
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] text-[var(--color-text-muted)] mb-1">
                        Operation (Turag / GSD Code)
                      </label>
                      <select
                        value={expOpId}
                        onChange={e => setExpOpId(e.target.value)}
                        className="w-full px-2 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                      >
                        {operations.map(op => (
                          <option key={op.id} value={op.id}>
                            [{op.turagCode}] {op.operationName} ({op.processLevel})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-[var(--color-text-muted)] mb-1">
                        Skill %
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={expSkillPct}
                        onChange={e => setExpSkillPct(clamp(Number(e.target.value) || 0, 0, 100))}
                        className="w-full px-2 py-1.5 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-[var(--color-text-muted)] mb-1">
                        Expertise
                      </label>
                      <select
                        value={expLevel}
                        onChange={e => setExpLevel(e.target.value as ExpertiseLevel)}
                        className="w-full px-2 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                      >
                        {EXPERTISE_LEVELS.map(lv => (
                          <option key={lv} value={lv}>{lv}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={handleAddSkilledProcess}
                        className="w-full px-2.5 py-1.5 text-xs font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto max-h-[210px] border border-[var(--color-border)] rounded">
                    <table className="w-full text-xs border-collapse">
                      <thead className="sticky top-0 bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                        <tr>
                          <th className="text-left px-2 py-1.5 font-medium">Turag / GSD</th>
                          <th className="text-left px-2 py-1.5 font-medium">Process Name</th>
                          <th className="text-left px-2 py-1.5 font-medium">Level</th>
                          <th className="text-right px-2 py-1.5 font-medium">Skill %</th>
                          <th className="text-left px-2 py-1.5 font-medium">Status</th>
                          <th className="text-center px-2 py-1.5 font-medium w-8">Del</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {focusedExpertise.skilledProcesses.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-3 py-4 text-center text-[var(--color-text-muted)]">
                              No skilled processes recorded yet for this operator.
                            </td>
                          </tr>
                        ) : (
                          focusedExpertise.skilledProcesses.map(proc => (
                            <tr key={proc.operationId}>
                              <td className="px-2 py-1.5 font-mono text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                                {proc.turagCode}
                              </td>
                              <td className="px-2 py-1.5 text-[var(--color-text)]">
                                {proc.operationName}
                              </td>
                              <td className="px-2 py-1.5 text-[var(--color-text-muted)] whitespace-nowrap">
                                {proc.processLevel}
                              </td>
                              <td className="px-2 py-1.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                                {proc.skillPct}%
                              </td>
                              <td className="px-2 py-1.5 font-medium text-[var(--color-text)]">
                                {proc.expertiseLevel}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSkilledProcess(proc.operationId)}
                                  className="p-0.5 text-[var(--color-text-muted)] hover:text-red-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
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
          )}

          {/* Line-Wise Process & Machine Expertise Summary Sheet */}
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h3 className="text-sm font-semibold text-[var(--color-text)]">
                Operator Process & Machine Expertise Summary Sheet
              </h3>
              <span className="font-mono tabular-nums text-[var(--color-text-muted)]">
                {filteredLineOperators.length} Sewing Operators
              </span>
            </div>

            <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                  <tr>
                    <th className="text-left px-2.5 py-2 font-medium">Employee</th>
                    <th className="text-left px-2 py-2 font-medium">Line</th>
                    <th className="text-right px-2 py-2 font-medium">Skilled Processes</th>
                    <th className="text-right px-2 py-2 font-medium">Critical Processes</th>
                    <th className="text-right px-2 py-2 font-medium">Expert Machines</th>
                    <th className="text-left px-2.5 py-2 font-medium">Machine List</th>
                    <th className="text-right px-2.5 py-2 font-medium">Avg Skill %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {pagedExpOperators.map(emp => {
                    const prof = operatorExpertise[emp.empId];
                    const procs = prof?.skilledProcesses || [];
                    const mcs = prof?.machineExpertise || [];
                    const critCnt = procs.filter(
                      p =>
                        p.processLevel === 'Critical' || p.processLevel === 'Super-Critical'
                    ).length;
                    const avgSkill =
                      procs.length > 0
                        ? round2(procs.reduce((s, p) => s + p.skillPct, 0) / procs.length)
                        : 0;
                    const isFocused = focusedOperator?.empId === emp.empId;

                    return (
                      <tr
                        key={emp.empId}
                        onClick={() => setSelectedEmpId(emp.empId)}
                        className={`cursor-pointer ${
                          isFocused ? 'bg-blue-500/10' : 'hover:bg-[var(--color-surface-2)]/40'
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
                        <td className="px-2 py-1.5 text-right font-mono tabular-nums font-semibold text-[var(--color-text)]">
                          {procs.length}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {critCnt}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                          {mcs.length}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-[var(--color-text-muted)] max-w-[260px] truncate">
                          {mcs.length > 0 ? mcs.map(m => m.machineCode).join(', ') : '—'}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                          {avgSkill > 0 ? `${avgSkill.toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {expTotalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
                <span>
                  Page {safeExpPage} of {expTotalPages} ({filteredLineOperators.length} operators)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeExpPage <= 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded border border-[var(--color-border)] disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeExpPage >= expTotalPages}
                    onClick={() => setPage(p => Math.min(expTotalPages, p + 1))}
                    className="px-2.5 py-1 rounded border border-[var(--color-border)] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* FOCUSED LOG TABLE FOR TARGET EFFICIENCY OR QUALITY ACCURACY */}
      {activeSegment !== 'expertise' && (
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[var(--color-text)]">
              {activeSegment === 'efficiency'
                ? 'Daily Target Efficiency Log'
                : 'Daily Quality Accuracy / DHU Log'}
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={logYear}
                onChange={e => {
                  setLogYear(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
              >
                {availableYears.map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <select
                value={logQuarter}
                onChange={e => {
                  setLogQuarter(e.target.value as 'ALL' | QuarterId);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
              >
                <option value="ALL">All Quarters</option>
                <option value="Q1">Q1</option>
                <option value="Q2">Q2</option>
                <option value="Q3">Q3</option>
                <option value="Q4">Q4</option>
              </select>
              <select
                value={logLine}
                onChange={e => {
                  setLogLine(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
              >
                <option value="ALL">All Lines</option>
                {sewingLines.map(ln => (
                  <option key={ln} value={ln}>{ln}</option>
                ))}
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={e => {
                    setLogSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search ID, name, code..."
                  className="pl-8 pr-2.5 py-1.5 text-xs w-44 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
            {activeSegment === 'efficiency' ? (
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                  <tr>
                    <th className="text-left px-2.5 py-2 font-medium">Date</th>
                    <th className="text-left px-2 py-2 font-medium">Qtr</th>
                    <th className="text-left px-2 py-2 font-medium">Line</th>
                    <th className="text-left px-2.5 py-2 font-medium">Operator</th>
                    <th className="text-left px-2.5 py-2 font-medium">Operation (Turag / GSD)</th>
                    <th className="text-right px-2 py-2 font-medium">SMV</th>
                    <th className="text-right px-2 py-2 font-medium">Target</th>
                    <th className="text-right px-2 py-2 font-medium">Actual</th>
                    <th className="text-right px-2 py-2 font-medium">Eff %</th>
                    <th className="text-right px-2.5 py-2 font-medium">
                      Final ({settings.weights.targetEfficiencyPct}%)
                    </th>
                    <th className="text-left px-2 py-2 font-medium">Entry By</th>
                    <th className="text-center px-2 py-2 font-medium w-10">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {pagedEntries.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-center text-[var(--color-text-muted)]">
                        No Target Efficiency entries match the current filter.
                      </td>
                    </tr>
                  ) : (
                    pagedEntries.map(row => {
                      const weighted = round2(
                        (clamp(row.efficiencyPct, 0, 100) * settings.weights.targetEfficiencyPct) /
                          100
                      );
                      return (
                        <tr key={row.id} className="hover:bg-[var(--color-surface-2)]/40">
                          <td className="px-2.5 py-2 font-mono tabular-nums whitespace-nowrap text-[var(--color-text)]">
                            {row.date}
                          </td>
                          <td className="px-2 py-2 font-mono text-[var(--color-text-muted)]">
                            {row.quarter}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap text-[var(--color-text)]">
                            {row.line}
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <div className="font-medium text-[var(--color-text)]">{row.empName}</div>
                            <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                              {row.empId}
                            </div>
                          </td>
                          <td className="px-2.5 py-2">
                            <div className="text-[var(--color-text)]">{row.operationName}</div>
                            <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                              {row.turagCode} · {row.gsdCode} · {row.processLevel}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                            {row.smv.toFixed(2)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                            {row.targetQty.toLocaleString()}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums font-medium text-[var(--color-text)]">
                            {row.actualQty.toLocaleString()}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                            {row.efficiencyPct.toFixed(1)}%
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                            {weighted.toFixed(2)}
                          </td>
                          <td className="px-2 py-2 text-[var(--color-text-muted)] whitespace-nowrap">
                            {row.enteredBy}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => onDeleteEntry(row.id)}
                              className="p-1 text-[var(--color-text-muted)] hover:text-red-500 rounded"
                              title="Delete entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                  <tr>
                    <th className="text-left px-2.5 py-2 font-medium">Date</th>
                    <th className="text-left px-2 py-2 font-medium">Qtr</th>
                    <th className="text-left px-2 py-2 font-medium">Line</th>
                    <th className="text-left px-2.5 py-2 font-medium">Operator</th>
                    <th className="text-left px-2.5 py-2 font-medium">Operation (Turag / GSD)</th>
                    <th className="text-right px-2 py-2 font-medium">Checked</th>
                    <th className="text-right px-2 py-2 font-medium">Defects</th>
                    <th className="text-right px-2 py-2 font-medium">DHU / DGU %</th>
                    <th className="text-right px-2 py-2 font-medium">Quality Acc %</th>
                    <th className="text-right px-2.5 py-2 font-medium">
                      Final ({settings.weights.qualityAccuracyPct}%)
                    </th>
                    <th className="text-left px-2 py-2 font-medium">Inspector</th>
                    <th className="text-center px-2 py-2 font-medium w-10">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {pagedEntries.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-center text-[var(--color-text-muted)]">
                        No Quality Accuracy / DHU entries match the current filter.
                      </td>
                    </tr>
                  ) : (
                    pagedEntries.map(row => {
                      const weighted = round2(
                        (row.qualityAccuracyPct * settings.weights.qualityAccuracyPct) / 100
                      );
                      return (
                        <tr key={row.id} className="hover:bg-[var(--color-surface-2)]/40">
                          <td className="px-2.5 py-2 font-mono tabular-nums whitespace-nowrap text-[var(--color-text)]">
                            {row.date}
                          </td>
                          <td className="px-2 py-2 font-mono text-[var(--color-text-muted)]">
                            {row.quarter}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap text-[var(--color-text)]">
                            {row.line}
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <div className="font-medium text-[var(--color-text)]">{row.empName}</div>
                            <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                              {row.empId}
                            </div>
                          </td>
                          <td className="px-2.5 py-2">
                            <div className="text-[var(--color-text)]">{row.operationName}</div>
                            <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                              {row.turagCode} · {row.gsdCode}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                            {row.checkedQty.toLocaleString()}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text)]">
                            {row.defectCount}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums font-medium text-[var(--color-text)]">
                            {row.dhuPct.toFixed(2)}%
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                            {row.qualityAccuracyPct.toFixed(1)}%
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                            {weighted.toFixed(2)}
                          </td>
                          <td className="px-2 py-2 text-[var(--color-text-muted)] whitespace-nowrap">
                            {row.enteredBy}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => onDeleteEntry(row.id)}
                              className="p-1 text-[var(--color-text-muted)] hover:text-red-500 rounded"
                              title="Delete entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>
                Page {safePage} of {totalPages} ({filteredLogEntries.length} rows)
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
      )}
    </div>
  );
};
