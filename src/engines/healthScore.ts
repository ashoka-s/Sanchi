import type { Loan, SavingsGoal } from '../types/finance';
import type { DebtOverview } from './debt';
import type { ExpenseAnalytics } from './expenses';
import { clamp, todayISO } from './money';

export interface HealthFactor {
  id: string;
  label: string;
  weight: number; // sums to 100
  score: number; // 0..weight
  pct: number; // 0..100
  valueLabel: string;
  tip: string;
}

export interface FinancialHealthReport {
  totalScore: number; // 0..100
  band: 'Strong' | 'Steady' | 'Needs Focus' | 'Fragile';
  disclaimer: string;
  factors: HealthFactor[];
}

export function computeFinancialHealthScore(
  debtOverview: DebtOverview,
  expenseAnalytics: ExpenseAnalytics,
  loans: Loan[],
  savingsGoals: SavingsGoal[]
): FinancialHealthReport {
  const income = debtOverview.monthlyIncomePaise;
  const effFoir = debtOverview.effectiveFoirPct;

  // 1. Debt & Fixed Obligations vs Income (Weight: 30)
  let dtiPct = 0;
  if (income > 0) {
    if (effFoir <= 25) dtiPct = 100;
    else if (effFoir <= 35) dtiPct = 85;
    else if (effFoir <= 50) dtiPct = 62;
    else if (effFoir <= 65) dtiPct = 38;
    else dtiPct = 18;
  } else {
    dtiPct = 40;
  }
  const dtiScore = Math.round((dtiPct / 100) * 30);

  // 2. Payment Punctuality (Weight: 20) — check active overdue loans
  const today = todayISO();
  const activePayable = loans.filter(
    (l) => !l.deletedAt && l.status === 'active' && (l.kind === 'bank' || l.kind === 'personal_taken')
  );
  const overdueCount = activePayable.filter((l) => l.nextDueDate && l.nextDueDate < today).length;
  const punctualityPct =
    activePayable.length === 0 ? 100 : clamp(100 - overdueCount * 30, 10, 100);
  const punctualityScore = Math.round((punctualityPct / 100) * 20);

  // 3. Variable Expense-to-Income Ratio (Weight: 15)
  const expRatio = income > 0 ? (expenseAnalytics.currentMonthTotalPaise / income) * 100 : 0;
  let expPct = 40;
  if (income > 0) {
    if (expRatio <= 30) expPct = 100;
    else if (expRatio <= 45) expPct = 80;
    else if (expRatio <= 60) expPct = 55;
    else expPct = 25;
  }
  const expScore = Math.round((expPct / 100) * 15);

  // 4. Savings Capacity / Consistency (Weight: 15)
  const monthlySurplus = income - debtOverview.monthlyEffectiveDebtEmiPaise - expenseAnalytics.currentMonthTotalPaise;
  const savingsRate = income > 0 ? (monthlySurplus / income) * 100 : 0;
  let savingsPct = 30;
  if (income > 0) {
    if (savingsRate >= 25) savingsPct = 100;
    else if (savingsRate >= 15) savingsPct = 80;
    else if (savingsRate >= 5) savingsPct = 55;
    else if (savingsRate >= 0) savingsPct = 30;
    else savingsPct = 10;
  }
  const savingsScore = Math.round((savingsPct / 100) * 15);

  // 5. Emergency Fund Progress (Weight: 15)
  const emergency = savingsGoals.find((g) => g.kind === 'emergency_fund');
  const coreMonthly = Math.max(1, debtOverview.monthlyEffectiveDebtEmiPaise + debtOverview.monthlyRecurringExpensesPaise);
  const monthsCovered = emergency ? emergency.currentPaise / coreMonthly : 0;
  const emPct = clamp(Math.round((monthsCovered / 6) * 100), 0, 100);
  const emScore = Math.round((emPct / 100) * 15);

  // 6. Debt Progress / Load Balance (Weight: 5)
  const progPct = debtOverview.payableLoans.length === 0 ? 100 : debtOverview.overallProgressPct;
  const progScore = Math.round((progPct / 100) * 5);

  const factors: HealthFactor[] = [
    {
      id: 'dti',
      label: 'Fixed Obligations vs Income (FOIR)',
      weight: 30,
      score: dtiScore,
      pct: dtiPct,
      valueLabel: income > 0 ? `${effFoir.toFixed(1)}%` : 'Income not set',
      tip:
        income === 0
          ? 'Add your monthly income in More → Preferences to calculate FOIR accurately.'
          : effFoir > 50
            ? 'Reduce high-APR obligations or route windfalls to lower fixed EMIs below 50%.'
            : 'Healthy obligation ratio! Keep EMIs + rent comfortably below 40%–45%.',
    },
    {
      id: 'punctuality',
      label: 'Payment Punctuality',
      weight: 20,
      score: punctualityScore,
      pct: punctualityPct,
      valueLabel: overdueCount === 0 ? 'All on time' : `${overdueCount} overdue`,
      tip:
        overdueCount === 0
          ? 'No overdue EMIs or personal repayments right now.'
          : `Clear or update ${overdueCount} overdue item(s) to protect repayment punctuality.`,
    },
    {
      id: 'expense_ratio',
      label: 'Expense-to-Income Ratio',
      weight: 15,
      score: expScore,
      pct: expPct,
      valueLabel: income > 0 ? `${expRatio.toFixed(1)}%` : '—',
      tip:
        expRatio > 45
          ? 'Trim variable categories flagged in Expenses → Insights to free up cashflow.'
          : 'Total tracked expenses stay well-balanced against monthly income.',
    },
    {
      id: 'savings_rate',
      label: 'Monthly Savings Capacity',
      weight: 15,
      score: savingsScore,
      pct: savingsPct,
      valueLabel: income > 0 ? `${savingsRate.toFixed(1)}%` : '—',
      tip:
        savingsRate < 15
          ? 'Aim to keep at least 15%–20% of income available for savings or extra debt payoff.'
          : 'Strong surplus available for goals or accelerated debt reduction.',
    },
    {
      id: 'emergency_fund',
      label: 'Emergency Fund Coverage',
      weight: 15,
      score: emScore,
      pct: emPct,
      valueLabel: `${monthsCovered.toFixed(1)} mo`,
      tip:
        monthsCovered < 3
          ? 'Build at least 3–6 months of core EMIs + rent in liquid emergency savings.'
          : monthsCovered < 6
            ? 'Good buffer started! Continue working toward a full 6-month cushion.'
            : 'Solid 6-month emergency cushion reached.',
    },
    {
      id: 'repayment_progress',
      label: 'Loan Repayment Progress',
      weight: 5,
      score: progScore,
      pct: progPct,
      valueLabel: `${progPct}% cleared`,
      tip: 'Tracks cumulative progress across all active loans you owe.',
    },
  ];

  const totalScore = clamp(
    factors.reduce((s, f) => s + f.score, 0),
    0,
    100
  );

  let band: FinancialHealthReport['band'] = 'Fragile';
  if (totalScore >= 80) band = 'Strong';
  else if (totalScore >= 60) band = 'Steady';
  else if (totalScore >= 40) band = 'Needs Focus';

  return {
    totalScore,
    band,
    disclaimer:
      'Sanchi Personal Wellness Indicator is for self-tracking only. It is NOT an official credit score (CIBIL/Equifax/Experian) or bank creditworthiness assessment.',
    factors,
  };
}
