import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { PlanningBoard } from './components/planning/PlanningBoard';
import { OrderDatabase } from './components/orders/OrderDatabase';
import { ExcelImportWorkspace } from './components/import/ExcelImportWorkspace';
import { LineAllocationWorkspace } from './components/allocation/LineAllocationWorkspace';
import { FactoryFacilitiesWorkspace } from './components/factory/FactoryFacilitiesWorkspace';
import { MasterDataWorkspace } from './components/master/MasterDataWorkspace';
import { ReportsExportWorkspace } from './components/reports/ReportsExportWorkspace';
import { AuditTrailWorkspace } from './components/audit/AuditTrailWorkspace';
import { UserControlWorkspace } from './components/user-control/UserControlWorkspace';

const MainContent: React.FC = () => {
  const { activeTab } = useApp();

  return (
    <main className="w-full flex-1 overflow-x-hidden">
      {activeTab === 'planning' && <PlanningBoard />}
      {activeTab === 'orders' && <OrderDatabase />}
      {activeTab === 'import' && <ExcelImportWorkspace />}
      {activeTab === 'allocation' && <LineAllocationWorkspace />}
      {activeTab === 'factory' && <FactoryFacilitiesWorkspace />}
      {activeTab === 'master' && <MasterDataWorkspace />}
      {activeTab === 'reports' && <ReportsExportWorkspace />}
      {activeTab === 'audit' && <AuditTrailWorkspace />}
      {activeTab === 'user_control' && <UserControlWorkspace />}
    </main>
  );
};

export default function App() {
  return (
    <AppProvider>
      <div className="min-h-screen w-full bg-[var(--color-bg)] text-[var(--color-text)] font-sans flex flex-col antialiased selection:bg-blue-500 selection:text-white transition-colors">
        <Header />
        <MainContent />
      </div>
    </AppProvider>
  );
}
