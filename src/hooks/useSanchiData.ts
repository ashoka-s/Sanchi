import { useCallback, useEffect, useState } from 'react';
import {
  createDefaultSettings,
  db,
  exportFullPayload,
  importFullPayload,
  wipeAllData,
} from '../db/sanchiDb';
import { buildDemoPayload } from '../db/seedDemo';
import { addMonthsISO, makeId, todayISO } from '../engines/money';
import type {
  AppSettings,
  AuditEntry,
  Budget,
  CategoryRule,
  Contact,
  Expense,
  IncomeSource,
  Loan,
  PaymentMethod,
  Repayment,
  SanchiExportPayload,
  SavingsGoal,
} from '../types/finance';

export interface SanchiState {
  ready: boolean;
  contacts: Contact[];
  loans: Loan[];
  repayments: Repayment[];
  expenses: Expense[];
  incomeSources: IncomeSource[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  categoryRules: CategoryRule[];
  auditLog: AuditEntry[];
  settings: AppSettings;
}

export function useSanchiData() {
  const [state, setState] = useState<SanchiState>({
    ready: false,
    contacts: [],
    loans: [],
    repayments: [],
    expenses: [],
    incomeSources: [],
    budgets: [],
    savingsGoals: [],
    categoryRules: [],
    auditLog: [],
    settings: createDefaultSettings(),
  });

  const reload = useCallback(async () => {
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
      db.auditLog.orderBy('timestamp').reverse().limit(250).toArray(),
      db.settings.get('default'),
    ]);

    const settings = settingsRow ?? createDefaultSettings();
    document.documentElement.setAttribute('data-theme', settings.theme);

    setState({
      ready: true,
      contacts: contacts.filter((c) => !c.deletedAt),
      loans: loans.filter((l) => !l.deletedAt),
      repayments: repayments.filter((r) => !r.deletedAt),
      expenses: expenses.filter((e) => !e.deletedAt),
      incomeSources,
      budgets,
      savingsGoals,
      categoryRules,
      auditLog,
      settings,
    });
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const existing = await db.settings.get('default');
      if (!existing) {
        const demo = buildDemoPayload();
        await importFullPayload(demo);
      }
      if (active) await reload();
    })();
    return () => {
      active = false;
    };
  }, [reload]);

  const appendAudit = useCallback(async (entry: Omit<AuditEntry, 'id' | 'timestamp'>) => {
    await db.auditLog.add({
      ...entry,
      id: makeId('aud'),
      timestamp: new Date().toISOString(),
    });
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const current = (await db.settings.get('default')) ?? createDefaultSettings();
      const next: AppSettings = { ...current, ...patch, id: 'default', updatedAt: new Date().toISOString() };
      await db.settings.put(next);
      document.documentElement.setAttribute('data-theme', next.theme);
      await appendAudit({
        entityType: 'settings',
        entityId: 'default',
        action: 'update',
        summary: `Updated settings (${Object.keys(patch).join(', ')})`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  // Contacts
  const upsertContact = useCallback(
    async (contact: Omit<Contact, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      const now = new Date().toISOString();
      const isEdit = Boolean(contact.id);
      const id = contact.id ?? makeId('cnt');
      const existing = isEdit ? await db.contacts.get(id) : undefined;
      const row: Contact = {
        ...contact,
        id,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };
      await db.contacts.put(row);
      await appendAudit({
        entityType: 'contact',
        entityId: id,
        action: isEdit ? 'update' : 'create',
        summary: `${isEdit ? 'Updated' : 'Added'} contact "${row.name}"`,
      });
      await reload();
      return row;
    },
    [appendAudit, reload]
  );

  const deleteContact = useCallback(
    async (id: string) => {
      const existing = await db.contacts.get(id);
      if (!existing) return;
      await db.contacts.update(id, { deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      await appendAudit({
        entityType: 'contact',
        entityId: id,
        action: 'delete',
        summary: `Archived contact "${existing.name}"`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  // Loans
  const upsertLoan = useCallback(
    async (loan: Omit<Loan, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      const now = new Date().toISOString();
      const isEdit = Boolean(loan.id);
      const id = loan.id ?? makeId('loan');
      const existing = isEdit ? await db.loans.get(id) : undefined;
      const row: Loan = {
        ...loan,
        id,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };
      await db.loans.put(row);
      await appendAudit({
        entityType: 'loan',
        entityId: id,
        action: isEdit ? 'update' : 'create',
        summary: `${isEdit ? 'Updated' : 'Added'} loan "${row.title}"`,
        previousJson: existing ? JSON.stringify({ principalPaise: existing.principalPaise, status: existing.status, annualRatePct: existing.annualRatePct }) : undefined,
        nextJson: JSON.stringify({ principalPaise: row.principalPaise, status: row.status, annualRatePct: row.annualRatePct }),
      });
      await reload();
      return row;
    },
    [appendAudit, reload]
  );

  const markLoanViewed = useCallback(
    async (id: string) => {
      await db.loans.update(id, { lastViewedAt: new Date().toISOString() });
      await reload();
    },
    [reload]
  );

  const closeLoan = useCallback(
    async (id: string, note: string, status: 'closed' | 'settled' = 'closed') => {
      const existing = await db.loans.get(id);
      if (!existing) return;
      await db.loans.update(id, {
        status,
        closedAt: new Date().toISOString(),
        closureNote: note,
        updatedAt: new Date().toISOString(),
      });
      await appendAudit({
        entityType: 'loan',
        entityId: id,
        action: 'close',
        summary: `Marked loan "${existing.title}" as ${status}${note ? ` — ${note}` : ''}`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  const reopenLoan = useCallback(
    async (id: string) => {
      const existing = await db.loans.get(id);
      if (!existing) return;
      await db.loans.update(id, {
        status: 'active',
        closedAt: null,
        updatedAt: new Date().toISOString(),
      });
      await appendAudit({
        entityType: 'loan',
        entityId: id,
        action: 'reopen',
        summary: `Reopened loan "${existing.title}"`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  const deleteLoan = useCallback(
    async (id: string) => {
      const existing = await db.loans.get(id);
      if (!existing) return;
      await db.loans.update(id, { deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      await appendAudit({
        entityType: 'loan',
        entityId: id,
        action: 'delete',
        summary: `Archived loan "${existing.title}" (audit history preserved)`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  // Immutable-style Repayments with duplicate guard
  const addRepayment = useCallback(
    async (input: {
      loanId: string;
      amountPaise: number;
      date: string;
      method: PaymentMethod;
      utrRef?: string;
      note?: string;
      idempotencyKey?: string;
      advanceDueDate?: boolean;
      allowDuplicate?: boolean;
    }): Promise<{ ok: true; repayment: Repayment } | { ok: false; reason: 'duplicate_match' | 'invalid' }> => {
      if (input.amountPaise <= 0) return { ok: false, reason: 'invalid' };
      const key = input.idempotencyKey ?? makeId('idem');
      const existingByKey = await db.repayments.where('idempotencyKey').equals(key).first();
      if (existingByKey) return { ok: true, repayment: existingByKey };

      if (!input.allowDuplicate) {
        const recent = await db.repayments.where('loanId').equals(input.loanId).toArray();
        const dup = recent.find(
          (r) => !r.deletedAt && !r.isReversal && r.date === input.date && r.amountPaise === input.amountPaise
        );
        if (dup) return { ok: false, reason: 'duplicate_match' };
      }

      const repayment: Repayment = {
        id: makeId('rep'),
        idempotencyKey: key,
        loanId: input.loanId,
        amountPaise: Math.round(input.amountPaise),
        date: input.date,
        method: input.method,
        utrRef: input.utrRef,
        note: input.note,
        createdAt: new Date().toISOString(),
        deletedAt: null,
      };

      const loan = await db.loans.get(input.loanId);
      await db.transaction('rw', [db.repayments, db.loans, db.auditLog], async () => {
        await db.repayments.add(repayment);
        if (loan && input.advanceDueDate && loan.frequency !== 'lump_sum') {
          const step = loan.frequency === 'quarterly' ? 3 : 1;
          await db.loans.update(loan.id, {
            nextDueDate: addMonthsISO(loan.nextDueDate || todayISO(), step),
            updatedAt: new Date().toISOString(),
          });
        }
        await db.auditLog.add({
          id: makeId('aud'),
          entityType: 'repayment',
          entityId: repayment.id,
          action: 'create',
          summary: `Recorded repayment of ₹${(repayment.amountPaise / 100).toLocaleString('en-IN')} on "${loan?.title ?? input.loanId}"`,
          timestamp: new Date().toISOString(),
        });
      });

      await reload();
      return { ok: true, repayment };
    },
    [reload]
  );

  /** Reverses a repayment using an explicit negative adjustment entry instead of silently deleting history. */
  const reverseRepayment = useCallback(
    async (repaymentId: string, reason: string) => {
      const target = await db.repayments.get(repaymentId);
      if (!target || target.isReversal) return;
      const rev: Repayment = {
        id: makeId('rev'),
        idempotencyKey: `rev_${repaymentId}`,
        loanId: target.loanId,
        amountPaise: -Math.abs(target.amountPaise),
        date: todayISO(),
        method: target.method,
        note: `Reversal: ${reason || 'Corrected entry'}`,
        isReversal: true,
        reversesRepaymentId: target.id,
        createdAt: new Date().toISOString(),
        deletedAt: null,
      };
      await db.repayments.add(rev);
      await appendAudit({
        entityType: 'repayment',
        entityId: rev.id,
        action: 'reverse',
        summary: `Reversed repayment ${repaymentId} (₹${(target.amountPaise / 100).toLocaleString('en-IN')}): ${reason}`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  /** Mutual bilateral set-off between a Taken and Given loan for the same contact. */
  const recordMutualSetOff = useCallback(
    async (takenLoanId: string, givenLoanId: string, amountPaise: number, note: string) => {
      if (amountPaise <= 0) return;
      const pairId = makeId('setoff');
      const now = new Date().toISOString();
      const date = todayISO();
      const takenRep: Repayment = {
        id: makeId('rep'),
        idempotencyKey: `${pairId}_taken`,
        loanId: takenLoanId,
        amountPaise: Math.round(amountPaise),
        date,
        method: 'Set-Off',
        note: note || 'Mutual bilateral set-off',
        setOffPairId: pairId,
        createdAt: now,
        deletedAt: null,
      };
      const givenRep: Repayment = {
        id: makeId('rep'),
        idempotencyKey: `${pairId}_given`,
        loanId: givenLoanId,
        amountPaise: Math.round(amountPaise),
        date,
        method: 'Set-Off',
        note: note || 'Mutual bilateral set-off',
        setOffPairId: pairId,
        createdAt: now,
        deletedAt: null,
      };
      await db.transaction('rw', [db.repayments, db.auditLog], async () => {
        await db.repayments.bulkAdd([takenRep, givenRep]);
        await db.auditLog.add({
          id: makeId('aud'),
          entityType: 'repayment',
          entityId: pairId,
          action: 'set_off',
          summary: `Recorded mutual set-off of ₹${(amountPaise / 100).toLocaleString('en-IN')} (${takenLoanId} ↔ ${givenLoanId})`,
          timestamp: now,
        });
      });
      await reload();
    },
    [reload]
  );

  // Expenses
  const upsertExpense = useCallback(
    async (expense: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      const now = new Date().toISOString();
      const isEdit = Boolean(expense.id);
      const id = expense.id ?? makeId('exp');
      const existing = isEdit ? await db.expenses.get(id) : undefined;
      const row: Expense = {
        ...expense,
        id,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };
      await db.expenses.put(row);
      await appendAudit({
        entityType: 'expense',
        entityId: id,
        action: isEdit ? 'update' : 'create',
        summary: `${isEdit ? 'Updated' : 'Logged'} ${row.kind} expense "${row.title}" (${row.category})`,
      });
      await reload();
      return row;
    },
    [appendAudit, reload]
  );

  const overrideExpenseCategory = useCallback(
    async (expenseId: string, newCategory: string, saveRuleKeyword?: string) => {
      const existing = await db.expenses.get(expenseId);
      if (!existing) return;
      await db.expenses.update(expenseId, {
        category: newCategory,
        autoCategorized: false,
        updatedAt: new Date().toISOString(),
      });
      if (saveRuleKeyword && saveRuleKeyword.trim().length >= 2) {
        await db.categoryRules.add({
          id: makeId('rule'),
          keyword: saveRuleKeyword.trim().toLowerCase(),
          category: newCategory,
          isUserDefined: true,
          createdAt: new Date().toISOString(),
        });
      }
      await appendAudit({
        entityType: 'expense',
        entityId: expenseId,
        action: 'update',
        summary: `Changed category for "${existing.title}" from ${existing.category} to ${newCategory}`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      const existing = await db.expenses.get(id);
      if (!existing) return;
      await db.expenses.update(id, { deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      await appendAudit({
        entityType: 'expense',
        entityId: id,
        action: 'delete',
        summary: `Archived expense "${existing.title}"`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  // Budgets, Goals, Income
  const upsertBudget = useCallback(
    async (budget: Omit<Budget, 'id' | 'updatedAt'> & { id?: string }) => {
      const existing = await db.budgets.where('category').equals(budget.category).first();
      const row: Budget = {
        ...budget,
        id: budget.id ?? existing?.id ?? makeId('bud'),
        updatedAt: new Date().toISOString(),
      };
      await db.budgets.put(row);
      await appendAudit({
        entityType: 'budget',
        entityId: row.id,
        action: existing ? 'update' : 'create',
        summary: `Set ${row.category} monthly budget`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  const upsertSavingsGoal = useCallback(
    async (goal: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      const now = new Date().toISOString();
      const existing = goal.id ? await db.savingsGoals.get(goal.id) : undefined;
      const row: SavingsGoal = {
        ...goal,
        id: goal.id ?? makeId('goal'),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await db.savingsGoals.put(row);
      await appendAudit({
        entityType: 'goal',
        entityId: row.id,
        action: existing ? 'update' : 'create',
        summary: `${existing ? 'Updated' : 'Created'} savings goal "${row.title}"`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  const deleteSavingsGoal = useCallback(
    async (id: string) => {
      await db.savingsGoals.delete(id);
      await reload();
    },
    [reload]
  );

  const upsertIncomeSource = useCallback(
    async (src: Omit<IncomeSource, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      const now = new Date().toISOString();
      const existing = src.id ? await db.incomeSources.get(src.id) : undefined;
      const row: IncomeSource = {
        ...src,
        id: src.id ?? makeId('inc'),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await db.incomeSources.put(row);
      await appendAudit({
        entityType: 'income',
        entityId: row.id,
        action: existing ? 'update' : 'create',
        summary: `${existing ? 'Updated' : 'Added'} income "${row.title}"`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  const restorePayload = useCallback(
    async (payload: SanchiExportPayload) => {
      await importFullPayload(payload);
      await appendAudit({
        entityType: 'backup',
        entityId: 'restore',
        action: 'import',
        summary: `Restored Sanchi backup from ${payload.exportedAt.slice(0, 10)}`,
      });
      await reload();
    },
    [appendAudit, reload]
  );

  const loadDemoData = useCallback(async () => {
    await importFullPayload(buildDemoPayload());
    await reload();
  }, [reload]);

  const startFresh = useCallback(async () => {
    await wipeAllData(true);
    await reload();
  }, [reload]);

  const markBackupDone = useCallback(async () => {
    await db.settings.update('default', { lastBackupAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    await appendAudit({
      entityType: 'backup',
      entityId: 'export',
      action: 'export',
      summary: 'Exported full backup snapshot.',
    });
    await reload();
  }, [appendAudit, reload]);

  return {
    ...state,
    reload,
    updateSettings,
    upsertContact,
    deleteContact,
    upsertLoan,
    markLoanViewed,
    closeLoan,
    reopenLoan,
    deleteLoan,
    addRepayment,
    reverseRepayment,
    recordMutualSetOff,
    upsertExpense,
    overrideExpenseCategory,
    deleteExpense,
    upsertBudget,
    upsertSavingsGoal,
    deleteSavingsGoal,
    upsertIncomeSource,
    exportFullPayload,
    restorePayload,
    loadDemoData,
    startFresh,
    markBackupDone,
  };
}
