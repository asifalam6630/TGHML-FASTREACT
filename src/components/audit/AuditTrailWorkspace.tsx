import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { History, Search, Trash2, ShieldCheck, UserCheck } from 'lucide-react';

export const AuditTrailWorkspace: React.FC = () => {
  const { auditLogs, clearAuditLogs } = useApp();

  const [search, setSearch] = useState<string>('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [actionFilter, setActionFilter] = useState<string>('all');

  const filteredLogs = auditLogs.filter(log => {
    if (moduleFilter !== 'all' && log.moduleName !== moduleFilter) return false;
    if (actionFilter !== 'all' && log.actionType !== actionFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        log.details.toLowerCase().includes(q) ||
        log.userName.toLowerCase().includes(q) ||
        log.userRole.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="w-full flex flex-col gap-4 p-4 bg-slate-100 dark:bg-slate-900 min-h-[calc(100vh-120px)]">
      {/* Header */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <History className="w-5 h-5 text-amber-500" />
            <span>Real-Time System Audit Trail & Security Log</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable log tracking user role changes, schedule reallocations, split orders, and master updates
          </p>
        </div>

        <button
          onClick={() => {
            if (confirm('Clear audit history log?')) {
              clearAuditLogs();
            }
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-100 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear Logs</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-3 shadow-2xs flex flex-wrap items-center gap-3 text-xs">
        <div className="flex-1 min-w-[200px]">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Search audit details, user name, role..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        <div>
          <select
            value={moduleFilter}
            onChange={e => setModuleFilter(e.target.value)}
            className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-medium"
          >
            <option value="all">All Modules</option>
            <option value="Planning Board">Planning Board</option>
            <option value="Order Database">Order Database</option>
            <option value="Excel Import">Excel Import</option>
            <option value="Factory Facilities">Factory Facilities</option>
            <option value="Master Data">Master Data</option>
            <option value="Working Calendar">Working Calendar</option>
          </select>
        </div>

        <div>
          <select
            value={actionFilter}
            onChange={e => setActionFilter(e.target.value)}
            className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-medium"
          >
            <option value="all">All Actions</option>
            <option value="Create">Create</option>
            <option value="Update">Update</option>
            <option value="Delete">Delete</option>
            <option value="Split">Split</option>
            <option value="Auto-Resolve">Auto-Resolve</option>
            <option value="Import">Import</option>
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs overflow-hidden flex-1">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                <th className="p-3">Timestamp</th>
                <th className="p-3">User & Role</th>
                <th className="p-3">Module</th>
                <th className="p-3">Action</th>
                <th className="p-3">Detailed Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-medium text-slate-800 dark:text-slate-200">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-12 text-slate-500">
                    No audit logs match the current search filters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="p-3 font-mono text-[11px] whitespace-nowrap text-slate-500 dark:text-slate-400">
                      {log.timestamp}
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{log.userName}</div>
                      <div className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold">{log.userRole}</div>
                    </td>
                    <td className="p-3 font-semibold text-slate-700 dark:text-slate-300">{log.moduleName}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                        log.actionType === 'Create' ? 'bg-emerald-100 text-emerald-800' :
                        log.actionType === 'Auto-Resolve' ? 'bg-amber-100 text-amber-900' :
                        log.actionType === 'Split' ? 'bg-indigo-100 text-indigo-900' :
                        log.actionType === 'Delete' ? 'bg-rose-100 text-rose-800' :
                        'bg-blue-100 text-blue-800'
                      }`}>
                        {log.actionType}
                      </span>
                    </td>
                    <td className="p-3 leading-relaxed text-slate-700 dark:text-slate-300">
                      {log.details}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
