import React from 'react';
import { Loader2 } from 'lucide-react';

import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { LoginPage } from './components/auth/LoginPage';
import { Header } from './components/Header';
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

const turagLogoUrl = import.meta.env.BASE_URL + 'assets/aistudio/image_bfec73ab.png';

const MainContent: React.FC = () => {
  const { activeTab } = useApp();
  const { activeCategory } = useAuth();

  return (
    <main className="w-full flex-1 overflow-x-hidden">
      {activeTab === 'planning' && <PlanningBoard />}
      {activeTab === 'engine' && <ProductionPlanningEngineWorkspace />}
      {activeTab === 'production_tracking' && <ProductionTrackingWorkspace />}
      {activeTab === 'ie_cad' && <IECadWorkspace />}
      {activeTab === 'orders' && <OrderDatabase />}
      {activeTab === 'import' && <ExcelImportWorkspace />}
      {activeTab === 'allocation' && <LineAllocationWorkspace />}
      {activeTab === 'factory' && <MasterDataWorkspace initialTab="factory" />}
      {activeTab === 'master' && <MasterDataWorkspace />}
      {activeTab === 'reports' && <ReportsExportWorkspace />}
      {activeTab === 'audit' && <AuditTrailWorkspace />}
      {activeTab === 'user_control' && activeCategory === 'Admin' && <UserControlWorkspace />}
    </main>
  );
};

const AppShell: React.FC = () => {
  const { isAuthenticated, activeCategory, authReady } = useAuth();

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
      <Header />
      <MainContent />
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
