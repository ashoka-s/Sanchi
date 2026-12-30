import { describe, expect, it } from 'vitest';
import { rupeesToPaise, formatINR } from '../money';
import { calculateEMI } from '../emi';
import { compareDebtStrategies, computeDebtOverview } from '../debt';
import { analyzeExpenses, autoCategorizeExpense } from '../expenses';
import { computeFinancialHealthScore } from '../healthScore';
import { askSanchiAssistant } from '../assistant';
import { buildDemoPayload } from '../../db/seedDemo';
import { convertLegacyUdhaariBackup, isLegacyUdhaariArray } from '../legacyImport';
import { buildLoansCsvExportRows } from '../reports';

describe('Sanchi financial engines', () => {
  it('converts rupees to integer paise cleanly without float drift', () => {
    expect(rupeesToPaise('₹13,25,016.00')).toBe(132501600);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(formatINR(132501600)).toBe('₹13,25,016.00');
  });

  it('calculates reducing-balance EMI accurately and amortizes to zero', () => {
    const res = calculateEMI({
      principalPaise: 500000_00,
      annualRatePct: 12,
      tenureMonths: 36,
      processingFeePaise: 5000_00,
      interestType: 'reducing',
    });
    // Standard EMI for ₹5,00,000 @ 12% for 36m is ~₹16,607
    expect(res.emiPaise).toBeGreaterThan(16600_00);
    expect(res.emiPaise).toBeLessThan(16615_00);
    expect(res.schedule.length).toBe(36);
    expect(res.schedule[35].closingBalancePaise).toBe(0);
    expect(res.effectiveAprPct).toBeGreaterThan(12);
  });

  it('supports zero-interest and flat-rate structures cleanly', () => {
    const zero = calculateEMI({
      principalPaise: 120000_00,
      annualRatePct: 0,
      tenureMonths: 12,
      interestType: 'none',
    });
    expect(zero.totalInterestPaise).toBe(0);
    expect(zero.schedule[11].closingBalancePaise).toBe(0);

    const flat = calculateEMI({
      principalPaise: 100000_00,
      annualRatePct: 10,
      tenureMonths: 12,
      interestType: 'flat',
    });
    expect(flat.totalInterestPaise).toBe(10000_00);
    expect(flat.schedule[11].closingBalancePaise).toBe(0);
  });

  it('separates legal vs effective DTI when pass-through loans exist', () => {
    const demo = buildDemoPayload();
    const overview = computeDebtOverview(demo.loans, demo.repayments, demo.expenses, demo.incomeSources);
    expect(overview.legalDtiPct).toBeGreaterThan(overview.effectiveDtiPct);
    expect(overview.legalFoirPct).toBeGreaterThan(overview.legalDtiPct);
    expect(overview.highestAprLoan?.loan.id).toBe('loan_navi');
  });

  it('compares Avalanche vs Snowball so Avalanche never pays more interest', () => {
    const demo = buildDemoPayload();
    const overview = computeDebtOverview(demo.loans, demo.repayments, demo.expenses, demo.incomeSources);
    const cmp = compareDebtStrategies(overview.payableLoans, 5000_00, true);
    expect(cmp.hasSufficientRateData).toBe(true);
    expect(cmp.avalanche.totalInterestPaise).toBeLessThanOrEqual(cmp.snowball.totalInterestPaise);
    expect(cmp.avalanche.payoffOrder.length).toBeGreaterThan(0);
  });

  it('auto-categorizes Indian merchants and respects user overrides', () => {
    expect(autoCategorizeExpense('Swiggy dinner', undefined, []).category).toBe('Food & Dining');
    expect(
      autoCategorizeExpense('Swiggy corporate meal', undefined, [
        { id: 'r1', keyword: 'swiggy corporate', category: 'Education', isUserDefined: true, createdAt: '' },
      ]).category
    ).toBe('Education');
  });

  it('detects MoM increases and budget warnings on demo expenses', () => {
    const demo = buildDemoPayload();
    const analytics = analyzeExpenses(demo.expenses, demo.budgets);
    expect(analytics.byCategory.length).toBeGreaterThan(0);
    expect(analytics.insights.some((i) => i.kind === 'mom_increase')).toBe(true);
    expect(analytics.budgetProgress.some((b) => b.budget.category === 'Food & Dining')).toBe(true);
  });

  it('computes health score between 0 and 100 with explicit non-CIBIL disclaimer', () => {
    const demo = buildDemoPayload();
    const debt = computeDebtOverview(demo.loans, demo.repayments, demo.expenses, demo.incomeSources);
    const exp = analyzeExpenses(demo.expenses, demo.budgets);
    const report = computeFinancialHealthScore(debt, exp, demo.loans, demo.savingsGoals);
    expect(report.totalScore).toBeGreaterThanOrEqual(0);
    expect(report.totalScore).toBeLessThanOrEqual(100);
    expect(report.disclaimer.toLowerCase()).toContain('not an official credit score');
  });

  it('answers all core Sanchi Assistant queries accurately from real data', () => {
    const demo = buildDemoPayload();
    const ctx = {
      loans: demo.loans,
      repayments: demo.repayments,
      expenses: demo.expenses,
      incomeSources: demo.incomeSources,
      contacts: demo.contacts,
    };
    const rDebt = askSanchiAssistant('How much debt do I currently have?', ctx);
    expect(rDebt.intent).toBe('total_debt');
    expect(rDebt.sources.length).toBe(4);

    const rWho = askSanchiAssistant('Who owes me money?', ctx);
    expect(rWho.intent).toBe('who_owes_me');
    expect(rWho.sources.length).toBe(2);

    const rFree = askSanchiAssistant('When can I become debt-free?', ctx);
    expect(rFree.intent).toBe('debt_free_date');
  });

  it('converts legacy Udhaari HTML array JSON backups accurately', () => {
    const legacy = [
      {
        id: 'legacy_1',
        direction: 'lent' as const,
        person: 'Ravi Kumar',
        note: 'Equipment loan',
        structure: 'emi' as const,
        principal: 100000,
        interestType: 'reducing' as const,
        rate: 12,
        tenure: 12,
        startDate: '2026-01-01',
        paidInstallments: [1, 2],
        payments: [],
      },
      {
        id: 'legacy_2',
        direction: 'borrowed' as const,
        person: 'Meera Joshi',
        note: 'Trip split',
        structure: 'iou' as const,
        principal: 15000,
        dueDate: '2026-12-31',
        payments: [{ id: 'p1', amount: 5000, date: '2026-02-01', note: 'UPI part' }],
      },
    ];
    expect(isLegacyUdhaariArray(legacy)).toBe(true);
    expect(isLegacyUdhaariArray({ app: 'Sanchi', schemaVersion: 1 })).toBe(false);

    const payload = convertLegacyUdhaariBackup(legacy);
    expect(payload.contacts.length).toBe(2);
    expect(payload.loans.length).toBe(2);
    expect(payload.repayments.length).toBe(3);
    expect(payload.loans[0].kind).toBe('personal_given');
    expect(payload.loans[1].kind).toBe('personal_taken');
    expect(payload.loans[1].principalPaise).toBe(15000_00);
  });

  it('builds simple spreadsheet-ready loan CSV rows', () => {
    const demo = buildDemoPayload();
    const { headers, rows } = buildLoansCsvExportRows(demo.loans, demo.repayments, demo.contacts);
    expect(headers).toContain('Person / Lender');
    expect(headers).toContain('Remaining (INR)');
    expect(rows.length).toBe(demo.loans.length);
  });
});
