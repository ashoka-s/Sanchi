import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  AuditEntry,
  Budget,
  CategoryRule,
  Contact,
  Expense,
  IncomeSource,
  Loan,
  Repayment,
  SanchiExportPayload,
  SavingsGoal,
  SyncAdapter,
} from '../types/finance';

export class SanchiDatabase extends Dexie {
  contacts!: Table<Contact, string>;
  loans!: Table<Loan, string>;
  repayments!: Table<Repayment, string>;
  expenses!: Table<Expense, string>;
  incomeSources!: Table<IncomeSource, string>;
  budgets!: Table<Budget, string>;
  savingsGoals!: Table<SavingsGoal, string>;
  categoryRules!: Table<CategoryRule, string>;
  auditLog!: Table<AuditEntry, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('SanchiFinanceDB');
    this.version(1).stores({
      contacts: 'id, name, isFavorite, deletedAt',
      loans: 'id, kind, status, contactId, nextDueDate, category, deletedAt',
      repayments: 'id, loanId, date, idempotencyKey, setOffPairId, deletedAt',
      expenses: 'id, kind, category, date, nextDueDate, deletedAt',
      incomeSources: 'id, isActive, frequency',
      budgets: 'id, category',
      savingsGoals: 'id, kind',
      categoryRules: 'id, keyword, category',
      auditLog: 'id, entityType, entityId, action, timestamp',
      settings: 'id',
    });
  }
}

export const db = new SanchiDatabase();

/** Local-first default adapter; swap with Supabase/Firebase adapter later for Option C sync. */
export const localOnlySyncAdapter: SyncAdapter = {
  name: 'Local-Only (IndexedDB)',
  isAvailable: () => false,
};

export function createDefaultSettings(): AppSettings {
  return {
    id: 'default',
    userName: 'Aarav',
    userUpiId: '',
    currency: 'INR',
    theme: 'dark',
    reminderLanguage: 'en',
    includeInterestInOverview: true,
    excludePassThroughInEffectiveDti: true,
    browserNotificationsEnabled: false,
    defaultReminderDays: 2,
    customCategories: [],
    dashboardWidgets: {
      showDtiCard: true,
      showLoansOverview: true,
      showHealthScore: true,
      showUpcomingPayments: true,
      showQuickBudgets: true,
    },
    pinHash: null,
    pinSalt: null,
    isDemoData: true,
    onboardingCompleted: false,
    lastBackupAt: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function exportFullPayload(): Promise<SanchiExportPayload> {
  const [
    contacts,
    loans,
    repayments,
    expenses,
    incomeSources,
    budgets,
    savingsGoals,
    categoryRules,
    auditLog,
    settingsRow,
  ] = await Promise.all([
    db.contacts.toArray(),
    db.loans.toArray(),
    db.repayments.toArray(),
    db.expenses.toArray(),
    db.incomeSources.toArray(),
    db.budgets.toArray(),
    db.savingsGoals.toArray(),
    db.categoryRules.toArray(),
    db.auditLog.toArray(),
    db.settings.get('default'),
  ]);

  return {
    schemaVersion: 1,
    app: 'Sanchi',
    exportedAt: new Date().toISOString(),
    contacts,
    loans,
    repayments,
    expenses,
    incomeSources,
    budgets,
    savingsGoals,
    categoryRules,
    auditLog,
    settings: settingsRow ?? createDefaultSettings(),
  };
}

export async function importFullPayload(payload: SanchiExportPayload): Promise<void> {
  if (!payload || payload.app !== 'Sanchi' || payload.schemaVersion !== 1) {
    throw new Error('Invalid Sanchi backup file format.');
  }

  await db.transaction(
    'rw',
    [
      db.contacts,
      db.loans,
      db.repayments,
      db.expenses,
      db.incomeSources,
      db.budgets,
      db.savingsGoals,
      db.categoryRules,
      db.auditLog,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.contacts.clear(),
        db.loans.clear(),
        db.repayments.clear(),
        db.expenses.clear(),
        db.incomeSources.clear(),
        db.budgets.clear(),
        db.savingsGoals.clear(),
        db.categoryRules.clear(),
        db.auditLog.clear(),
        db.settings.clear(),
      ]);

      await Promise.all([
        db.contacts.bulkAdd(payload.contacts ?? []),
        db.loans.bulkAdd(payload.loans ?? []),
        db.repayments.bulkAdd(payload.repayments ?? []),
        db.expenses.bulkAdd(payload.expenses ?? []),
        db.incomeSources.bulkAdd(payload.incomeSources ?? []),
        db.budgets.bulkAdd(payload.budgets ?? []),
        db.savingsGoals.bulkAdd(payload.savingsGoals ?? []),
        db.categoryRules.bulkAdd(payload.categoryRules ?? []),
        db.auditLog.bulkAdd(payload.auditLog ?? []),
        db.settings.put({
          ...(payload.settings ?? createDefaultSettings()),
          id: 'default',
          updatedAt: new Date().toISOString(),
        }),
      ]);
    }
  );
}

export async function wipeAllData(keepFreshSettings = true): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.contacts,
      db.loans,
      db.repayments,
      db.expenses,
      db.incomeSources,
      db.budgets,
      db.savingsGoals,
      db.categoryRules,
      db.auditLog,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.contacts.clear(),
        db.loans.clear(),
        db.repayments.clear(),
        db.expenses.clear(),
        db.incomeSources.clear(),
        db.budgets.clear(),
        db.savingsGoals.clear(),
        db.categoryRules.clear(),
        db.auditLog.clear(),
        db.settings.clear(),
      ]);

      if (keepFreshSettings) {
        const fresh = createDefaultSettings();
        fresh.isDemoData = false;
        fresh.onboardingCompleted = true;
        await db.settings.put(fresh);
        await db.auditLog.add({
          id: `aud_${Date.now()}`,
          entityType: 'backup',
          entityId: 'workspace',
          action: 'wipe',
          summary: 'Started fresh workspace (all previous records cleared).',
          timestamp: new Date().toISOString(),
        });
      }
    }
  );
}
