import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Lock } from 'lucide-react';

import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { LoginPage } from './components/auth/LoginPage';
import { Header } from './components/Header';
import { SidebarNav } from './components/SidebarNav';
import { PlanningBoard } from './components/planning/PlanningBoard';
import { OrderDatabase } from './components/orders/OrderDatabase';
import { ExcelImportWorkspace } from './components/import/ExcelImportWorkspace';
import { LineAllocationWorkspace } from './components/allocation/LineAllocationWorkspace';
import { MasterDataWorkspace } from './components/master/MasterDataWorkspace';
import { ReportsExportWorkspace } from './components/reports/ReportsExportWorkspace';
import { AuditTrailWorkspace } from './components/audit/AuditTrailWorkspace';
import { UserControlWorkspace } from './components/user-control/UserControlWorkspace';
import { ProductionPlanningEngineWorkspace } from './components/engine/ProductionPlanningEngineWorkspace';
import { ProductionTrackingWorkspace } from './components/planning/ProductionTrackingWorkspace';
import { IECadWorkspace } from './components/ie-cad/IECadWorkspace';
import { OperatorSkillMatrixWorkspace } from './components/ie-cad/OperatorSkillMatrixWorkspace';

const turagLogoUrl = import.meta.env.BASE_URL + 'assets/aistudio/image_bfec73ab.png';

const MainContent: React.FC<{ sidebarPinned: boolean }> = ({ sidebarPinned }) => {
  const { activeTab } = useApp();
  const { activeCategory, hasMenuAccess, effectiveAllowedMenus } = useAuth();

  if (effectiveAllowedMenus.length === 0) {
    return (
      <main
        className={`w-full flex-1 overflow-x-hidden transition-[padding] duration-200 ${
          sidebarPinned ? 'md:pl-[260px]' : ''
        }`}
      >
        <div className="min-h-[calc(100vh-53px)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 text-center space-y-2.5">
            <Lock className="w-7 h-7 text-[var(--color-text-muted)] mx-auto" />
            <h2 className="text-sm font-bold text-[var(--color-text)]">
              No Workspace Menus Assigned
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
              Your account currently has no sidebar modules enabled in User Access Control (UAC). Please contact your Administrator to grant menu access.
            </p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main
      className={`w-full flex-1 overflow-x-hidden transition-[padding] duration-200 ${
        sidebarPinned ? 'md:pl-[260px]' : ''
      }`}
    >
      {activeTab === 'planning' && hasMenuAccess('planning') && <PlanningBoard />}
      {activeTab === 'engine' && hasMenuAccess('engine') && <ProductionPlanningEngineWorkspace />}
      {activeTab === 'production_tracking' && hasMenuAccess('production_tracking') && (
        <ProductionTrackingWorkspace />
      )}
      {activeTab === 'ie_cad' && hasMenuAccess('ie_cad') && <IECadWorkspace />}
      {activeTab === 'operator_skill_matrix' && hasMenuAccess('operator_skill_matrix') && (
        <OperatorSkillMatrixWorkspace />
      )}
      {activeTab === 'orders' && hasMenuAccess('orders') && <OrderDatabase />}
      {activeTab === 'import' && hasMenuAccess('import') && <ExcelImportWorkspace />}
      {activeTab === 'allocation' && hasMenuAccess('allocation') && <LineAllocationWorkspace />}
      {activeTab === 'factory' && hasMenuAccess('factory') && (
        <MasterDataWorkspace initialTab="factory" />
      )}
      {activeTab === 'master' && hasMenuAccess('master') && <MasterDataWorkspace />}
      {activeTab === 'reports' && hasMenuAccess('reports') && <ReportsExportWorkspace />}
      {activeTab === 'audit' && hasMenuAccess('audit') && <AuditTrailWorkspace />}
      {activeTab === 'user_control' &&
        activeCategory === 'Admin' &&
        hasMenuAccess('user_control') && <UserControlWorkspace />}
    </main>
  );
};

const AppShell: React.FC = () => {
  const { isAuthenticated, activeCategory, authReady } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  const cancelHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const handleSidebarEnter = useCallback(() => {
    cancelHideTimer();
    setSidebarOpen(true);
  }, [cancelHideTimer]);

  const handleSidebarLeave = useCallback(() => {
    if (sidebarPinned) return;
    cancelHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setSidebarOpen(false);
      hideTimerRef.current = null;
    }, 180);
  }, [cancelHideTimer, sidebarPinned]);

  const handleSidebarToggleClick = useCallback(() => {
    cancelHideTimer();
    if (sidebarPinned) {
      setSidebarPinned(false);
      setSidebarOpen(false);
    } else {
      setSidebarOpen(prev => !prev);
    }
  }, [cancelHideTimer, sidebarPinned]);

  const handleTogglePin = useCallback(() => {
    cancelHideTimer();
    setSidebarPinned(prev => {
      const next = !prev;
      setSidebarOpen(next);
      return next;
    });
  }, [cancelHideTimer]);

  const handleCloseSidebar = useCallback(() => {
    cancelHideTimer();
    setSidebarPinned(false);
    setSidebarOpen(false);
  }, [cancelHideTimer]);

  useEffect(() => {
    return () => cancelHideTimer();
  }, [cancelHideTimer]);

  if (!authReady) {
    return (
      <div className="min-h-screen w-full bg-[var(--color-bg)] text-[var(--color-text)] flex flex-col items-center justify-center gap-3 px-4">
        <img
          src={turagLogoUrl}
          alt="TURAG"
          className="h-7 w-auto object-contain select-none"
        />
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-[#009080]" />
          <span>Verifying workspace session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !activeCategory) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen w-full bg-[var(--color-bg)] text-[var(--color-text)] font-sans flex flex-col antialiased selection:bg-blue-500 selection:text-white transition-colors">
      <Header
        sidebarOpen={sidebarOpen || sidebarPinned}
        onSidebarTriggerEnter={handleSidebarEnter}
        onSidebarTriggerLeave={handleSidebarLeave}
        onSidebarToggleClick={handleSidebarToggleClick}
      />
      <SidebarNav
        isOpen={sidebarOpen}
        isPinned={sidebarPinned}
        onMouseEnterMenu={handleSidebarEnter}
        onMouseLeaveMenu={handleSidebarLeave}
        onTogglePin={handleTogglePin}
        onClose={handleCloseSidebar}
      />
      <MainContent sidebarPinned={sidebarPinned} />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppProvider>
          <AppShell />
        </AppProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
