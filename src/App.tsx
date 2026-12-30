import { useEffect, useMemo, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AssistantPanel } from './components/AssistantPanel';
import { CommandSearchModal } from './components/CommandSearchModal';
import { ContactDetailModal } from './components/ContactDetailModal';
import { LoanDetailDrawer } from './components/LoanDetailDrawer';
import { NotificationDrawer } from './components/NotificationDrawer';
import { PinLockGate } from './components/PinLockGate';
import { QuickAddModal } from './components/QuickAddModal';
import { ReminderShareModal } from './components/ReminderShareModal';
import { ExpensesPage } from './pages/ExpensesPage';
import { HomePage } from './pages/HomePage';
import { LoansPage } from './pages/LoansPage';
import { MorePage } from './pages/MorePage';
import { SchedulePage } from './pages/SchedulePage';
import { buildScheduleHorizon } from './engines/calendar';
import { computeDebtOverview } from './engines/debt';
import { analyzeExpenses } from './engines/expenses';
import { computeFinancialHealthScore } from './engines/healthScore';
import { useSanchiData } from './hooks/useSanchiData';
import type { AppTab, Contact, Loan } from './types/finance';

export function App() {
  const data = useSanchiData();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [moreInitialSection, setMoreInitialSection] = useState<'menu' | 'health'>('menu');
  const [unlocked, setUnlocked] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [quickAddMode, setQuickAddMode] = useState<'expense' | 'loan' | 'repayment' | 'contact' | null>(null);

  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [reminderCtx, setReminderCtx] = useState<{ contact: Contact; loan: Loan; amountPaise: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Global keyboard shortcut Cmd/Ctrl + K for search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setAssistantOpen(false);
        setQuickAddMode(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const debtOverview = useMemo(
    () => computeDebtOverview(data.loans, data.repayments, data.expenses, data.incomeSources),
    [data.loans, data.repayments, data.expenses, data.incomeSources]
  );

  const expenseAnalytics = useMemo(
    () => analyzeExpenses(data.expenses, data.budgets),
    [data.expenses, data.budgets]
  );

  const healthReport = useMemo(
    () => computeFinancialHealthScore(debtOverview, expenseAnalytics, data.loans, data.savingsGoals),
    [debtOverview, expenseAnalytics, data.loans, data.savingsGoals]
  );

  const scheduleHorizon = useMemo(
    () =>
      buildScheduleHorizon(
        data.loans,
        data.repayments,
        data.expenses,
        data.incomeSources,
        data.contacts,
        6,
        0
      ),
    [data.loans, data.repayments, data.expenses, data.incomeSources, data.contacts]
  );

  if (!data.ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
        Loading Sanchi local vault…
      </div>
    );
  }

  if (data.settings.pinHash && data.settings.pinSalt && !unlocked) {
    return (
      <PinLockGate
        pinHash={data.settings.pinHash}
        pinSalt={data.settings.pinSalt}
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  const selectedLoan = selectedLoanId ? data.loans.find((l) => l.id === selectedLoanId) ?? null : null;
  const selectedContact = selectedContactId ? data.contacts.find((c) => c.id === selectedContactId) ?? null : null;

  const alertCount = scheduleHorizon.overdueItems.length + expenseAnalytics.insights.length;

  const handleSelectLoan = (loan: Loan) => {
    setSelectedLoanId(loan.id);
    data.markLoanViewed(loan.id).catch(() => undefined);
  };

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onTabChange={(t) => {
          setMoreInitialSection('menu');
          setActiveTab(t);
        }}
        alertCount={alertCount}
        isDemoData={data.settings.isDemoData}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenNotifications={() => setNotifOpen(true)}
        onOpenAssistant={() => setAssistantOpen(true)}
        onOpenQuickAdd={() => setQuickAddMode(activeTab === 'loans' ? 'loan' : 'expense')}
      >
        {activeTab === 'home' && (
          <HomePage
            settings={data.settings}
            debtOverview={debtOverview}
            healthReport={healthReport}
            expenseAnalytics={expenseAnalytics}
            upcomingItems={scheduleHorizon.upcomingItems}
            contacts={data.contacts}
            loans={data.loans}
            onToggleIncludeInterest={() =>
              data.updateSettings({ includeInterestInOverview: !data.settings.includeInterestInOverview })
            }
            onToggleExcludePassThrough={() =>
              data.updateSettings({ excludePassThroughInEffectiveDti: !data.settings.excludePassThroughInEffectiveDti })
            }
            onNavigateTab={(t) => setActiveTab(t)}
            onSelectLoan={handleSelectLoan}
            onSelectContact={(c) => setSelectedContactId(c.id)}
            onOpenAssistant={() => setAssistantOpen(true)}
            onOpenHealthDetail={() => {
              setMoreInitialSection('health');
              setActiveTab('more');
            }}
            onOpenQuickAdd={() => setQuickAddMode('loan')}
            onOpenBackup={() => {
              setMoreInitialSection('menu');
              setActiveTab('more');
            }}
            onLoadSampleData={async () => {
              await data.loadDemoData();
              showToast('Sample data loaded!');
            }}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesPage
            expenses={data.expenses}
            analytics={expenseAnalytics}
            budgets={data.budgets}
            savingsGoals={data.savingsGoals}
            customCategories={data.settings.customCategories}
            onOverrideCategory={data.overrideExpenseCategory}
            onDeleteExpense={data.deleteExpense}
            onUpsertBudget={data.upsertBudget}
            onUpsertGoal={data.upsertSavingsGoal}
            onDeleteGoal={data.deleteSavingsGoal}
            onOpenQuickAddExpense={() => setQuickAddMode('expense')}
            onToast={showToast}
          />
        )}

        {activeTab === 'loans' && (
          <LoansPage
            loans={data.loans}
            contacts={data.contacts}
            repayments={data.repayments}
            onSelectLoan={handleSelectLoan}
            onSelectContact={(c) => setSelectedContactId(c.id)}
            onOpenReminder={(contact, loan, amountPaise) => setReminderCtx({ contact, loan, amountPaise })}
            onSaveCalculatedLoan={data.upsertLoan}
            onOpenQuickAddLoan={() => setQuickAddMode('loan')}
            onToast={showToast}
          />
        )}

        {activeTab === 'schedule' && (
          <SchedulePage
            horizon={scheduleHorizon}
            loans={data.loans}
            onSelectLoan={handleSelectLoan}
            onToast={showToast}
          />
        )}

        {activeTab === 'more' && (
          <MorePage
            key={moreInitialSection}
            initialSection={moreInitialSection}
            settings={data.settings}
            healthReport={healthReport}
            incomeSources={data.incomeSources}
            contacts={data.contacts}
            loans={data.loans}
            repayments={data.repayments}
            expenses={data.expenses}
            auditLog={data.auditLog}
            onUpdateSettings={data.updateSettings}
            onUpsertIncome={data.upsertIncomeSource}
            onExportFullPayload={data.exportFullPayload}
            onRestorePayload={data.restorePayload}
            onMarkBackupDone={data.markBackupDone}
            onLoadDemoData={data.loadDemoData}
            onStartFresh={data.startFresh}
            onOpenAssistant={() => setAssistantOpen(true)}
            onToast={showToast}
          />
        )}
      </AppShell>

      <CommandSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        loans={data.loans}
        contacts={data.contacts}
        expenses={data.expenses}
        onSelectLoan={handleSelectLoan}
        onSelectContact={(c) => setSelectedContactId(c.id)}
        onNavigateTab={(t) => setActiveTab(t)}
      />

      <NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        overdueItems={scheduleHorizon.overdueItems}
        upcomingItems={scheduleHorizon.upcomingItems}
        expenseInsights={expenseAnalytics.insights}
        onSelectLoanId={(loanId) => {
          const loan = data.loans.find((l) => l.id === loanId);
          if (loan) handleSelectLoan(loan);
        }}
      />

      <AssistantPanel
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        context={{
          loans: data.loans,
          repayments: data.repayments,
          expenses: data.expenses,
          incomeSources: data.incomeSources,
          contacts: data.contacts,
        }}
      />

      <QuickAddModal
        open={quickAddMode !== null}
        initialMode={quickAddMode ?? 'expense'}
        onClose={() => setQuickAddMode(null)}
        contacts={data.contacts}
        loans={data.loans}
        categoryRules={data.categoryRules}
        customCategories={data.settings.customCategories}
        onAddContact={data.upsertContact}
        onAddLoan={data.upsertLoan}
        onAddRepayment={data.addRepayment}
        onAddExpense={data.upsertExpense}
        onToast={showToast}
      />

      <LoanDetailDrawer
        loan={selectedLoan}
        contacts={data.contacts}
        repayments={data.repayments}
        onClose={() => setSelectedLoanId(null)}
        onAddRepayment={data.addRepayment}
        onReverseRepayment={data.reverseRepayment}
        onCloseLoan={data.closeLoan}
        onReopenLoan={data.reopenLoan}
        onDeleteLoan={data.deleteLoan}
        onOpenReminder={(contact, loan, amountPaise) => setReminderCtx({ contact, loan, amountPaise })}
        onToast={showToast}
      />

      <ContactDetailModal
        contact={selectedContact}
        loans={data.loans}
        repayments={data.repayments}
        onClose={() => setSelectedContactId(null)}
        onToggleFavorite={(c) => data.upsertContact({ ...c, isFavorite: !c.isFavorite }).then(() => undefined)}
        onRecordSetOff={data.recordMutualSetOff}
        onSelectLoan={handleSelectLoan}
        onOpenReminder={(contact, loan, amountPaise) => setReminderCtx({ contact, loan, amountPaise })}
        onToast={showToast}
      />

      {reminderCtx && (
        <ReminderShareModal
          open={true}
          onClose={() => setReminderCtx(null)}
          contact={reminderCtx.contact}
          loan={reminderCtx.loan}
          amountPaise={reminderCtx.amountPaise}
          defaultLanguage={data.settings.reminderLanguage}
          myUpiId={data.settings.userUpiId}
          myName={data.settings.userName}
          onToast={showToast}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}

export default App;
