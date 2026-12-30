import type { Budget, CategoryRule, Expense, Paise } from '../types/finance';
import { addMonthsISO, monthKeyFromISO, todayISO } from './money';

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Home & Utilities',
  'Transport & Fuel',
  'Shopping',
  'Health & Medical',
  'Subscriptions & Entertainment',
  'Education',
  'Travel',
  'Personal Care',
  'Other',
];

const BUILTIN_KEYWORDS: { category: string; keywords: string[] }[] = [
  {
    category: 'Food & Dining',
    keywords: ['swiggy', 'zomato', 'bigbasket', 'blinkit', 'zepto', 'instamart', 'grocer', 'cafe', 'coffee', 'restaurant', 'dinner', 'lunch', 'bakery', 'dmart'],
  },
  {
    category: 'Home & Utilities',
    keywords: ['rent', 'electricity', 'bescom', 'water', 'broadband', 'fibernet', 'airtel', 'jio', 'wifi', 'gas', 'indane', 'maintenance', 'maid', 'society'],
  },
  {
    category: 'Transport & Fuel',
    keywords: ['petrol', 'diesel', 'fuel', 'indianoil', 'hpcl', 'bpcl', 'uber', 'ola', 'rapido', 'metro', 'fastag', 'parking', 'service', 'auto'],
  },
  {
    category: 'Shopping',
    keywords: ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'croma', 'ikea', 'clothes', 'shoes', 'electronics'],
  },
  {
    category: 'Health & Medical',
    keywords: ['pharmacy', 'apollo', 'medplus', 'hospital', 'doctor', 'clinic', 'diagnostic', 'medicine', 'health', 'gym', 'cult'],
  },
  {
    category: 'Subscriptions & Entertainment',
    keywords: ['netflix', 'prime', 'hotstar', 'spotify', 'youtube', 'bookmyshow', 'movie', 'cinema', 'icloud', 'google one'],
  },
  {
    category: 'Education',
    keywords: ['course', 'udemy', 'coursera', 'tuition', 'school', 'college', 'book', 'exam'],
  },
  {
    category: 'Travel',
    keywords: ['indigo', 'flight', 'irctc', 'train', 'hotel', 'makemytrip', 'goibibo', 'trip', 'airbnb', 'bus'],
  },
];

export function autoCategorizeExpense(
  title: string,
  description: string | undefined,
  userRules: CategoryRule[]
): { category: string; autoCategorized: boolean } {
  const haystack = `${title} ${description ?? ''}`.toLowerCase();

  // User-defined override rules take top precedence
  for (const rule of userRules) {
    if (rule.keyword && haystack.includes(rule.keyword.toLowerCase())) {
      return { category: rule.category, autoCategorized: true };
    }
  }

  for (const group of BUILTIN_KEYWORDS) {
    if (group.keywords.some((kw) => haystack.includes(kw))) {
      return { category: group.category, autoCategorized: true };
    }
  }

  return { category: 'Other', autoCategorized: false };
}

export interface CategoryTrend {
  category: string;
  currentMonthPaise: Paise;
  previousMonthPaise: Paise;
  deltaPaise: Paise;
  deltaPct: number | null;
}

export interface ExpenseInsight {
  id: string;
  severity: 'info' | 'warning' | 'danger';
  kind: 'mom_increase' | 'duplicate' | 'unusual_spend' | 'recurring_candidate' | 'budget_alert';
  title: string;
  message: string;
  category?: string;
}

export interface ExpenseAnalytics {
  currentMonthKey: string;
  previousMonthKey: string;
  currentMonthTotalPaise: Paise;
  previousMonthTotalPaise: Paise;
  currentMonthVariablePaise: Paise;
  currentMonthRecurringPaise: Paise;
  byCategory: CategoryTrend[];
  budgetProgress: {
    budget: Budget;
    spentPaise: Paise;
    remainingPaise: Paise;
    pct: number;
    status: 'ok' | 'warning' | 'exceeded';
  }[];
  insights: ExpenseInsight[];
  duplicatePairs: { firstId: string; secondId: string; title: string; amountPaise: Paise; date: string }[];
}

export function analyzeExpenses(
  expenses: Expense[],
  budgets: Budget[],
  referenceMonthKey?: string
): ExpenseAnalytics {
  const active = expenses.filter((e) => !e.deletedAt);
  const currentMonthKey = referenceMonthKey ?? monthKeyFromISO(todayISO());
  const previousMonthKey = monthKeyFromISO(addMonthsISO(`${currentMonthKey}-15`, -1));

  const currentItems = active.filter((e) => monthKeyFromISO(e.date) === currentMonthKey);
  const previousItems = active.filter((e) => monthKeyFromISO(e.date) === previousMonthKey);

  const curCat = new Map<string, Paise>();
  const prevCat = new Map<string, Paise>();

  for (const e of currentItems) curCat.set(e.category, (curCat.get(e.category) ?? 0) + e.amountPaise);
  for (const e of previousItems) prevCat.set(e.category, (prevCat.get(e.category) ?? 0) + e.amountPaise);

  const allCats = new Set([...curCat.keys(), ...prevCat.keys()]);
  const byCategory: CategoryTrend[] = Array.from(allCats)
    .map((category) => {
      const currentMonthPaise = curCat.get(category) ?? 0;
      const previousMonthPaise = prevCat.get(category) ?? 0;
      const deltaPaise = currentMonthPaise - previousMonthPaise;
      const deltaPct = previousMonthPaise > 0 ? Math.round((deltaPaise / previousMonthPaise) * 100) : null;
      return { category, currentMonthPaise, previousMonthPaise, deltaPaise, deltaPct };
    })
    .sort((a, b) => b.currentMonthPaise - a.currentMonthPaise);

  const currentMonthTotalPaise = currentItems.reduce((s, e) => s + e.amountPaise, 0);
  const previousMonthTotalPaise = previousItems.reduce((s, e) => s + e.amountPaise, 0);
  const currentMonthVariablePaise = currentItems.filter((e) => e.kind === 'variable').reduce((s, e) => s + e.amountPaise, 0);
  const currentMonthRecurringPaise = currentItems.filter((e) => e.kind === 'recurring').reduce((s, e) => s + e.amountPaise, 0);

  const insights: ExpenseInsight[] = [];

  // 1. Month-over-month spending increases (>= 15% and >= ₹500 jump)
  for (const trend of byCategory) {
    if (trend.deltaPct !== null && trend.deltaPct >= 15 && trend.deltaPaise >= 500_00) {
      insights.push({
        id: `mom_${trend.category}`,
        severity: trend.deltaPct >= 40 ? 'danger' : 'warning',
        kind: 'mom_increase',
        title: `${trend.category} up ${trend.deltaPct}%`,
        message: `Your ${trend.category.toLowerCase()} expenses increased by ${trend.deltaPct}% compared with last month.`,
        category: trend.category,
      });
    }
  }

  // 2. Duplicate transaction warnings (same amount + similar title on same date)
  const duplicatePairs: ExpenseAnalytics['duplicatePairs'] = [];
  for (let i = 0; i < currentItems.length; i++) {
    for (let j = i + 1; j < currentItems.length; j++) {
      const a = currentItems[i];
      const b = currentItems[j];
      if (
        a.amountPaise === b.amountPaise &&
        a.date === b.date &&
        a.title.trim().toLowerCase() === b.title.trim().toLowerCase()
      ) {
        duplicatePairs.push({
          firstId: a.id,
          secondId: b.id,
          title: a.title,
          amountPaise: a.amountPaise,
          date: a.date,
        });
        insights.push({
          id: `dup_${a.id}_${b.id}`,
          severity: 'warning',
          kind: 'duplicate',
          title: 'Possible duplicate expense',
          message: `"${a.title}" appears more than once on ${a.date} for the exact same amount.`,
          category: a.category,
        });
      }
    }
  }

  // 3. Unusual single variable expense spike (> 2.2x median variable expense and > ₹2,500)
  const variableAmounts = currentItems.filter((e) => e.kind === 'variable').map((e) => e.amountPaise).sort((a, b) => a - b);
  if (variableAmounts.length >= 4) {
    const median = variableAmounts[Math.floor(variableAmounts.length / 2)];
    for (const e of currentItems) {
      if (e.kind === 'variable' && e.amountPaise >= 2500_00 && e.amountPaise > median * 2.2) {
        insights.push({
          id: `unusual_${e.id}`,
          severity: 'info',
          kind: 'unusual_spend',
          title: `Unusual spend: ${e.title}`,
          message: `This transaction is noticeably higher than your typical variable spend this month.`,
          category: e.category,
        });
      }
    }
  }

  // 4. Recurring candidate detection (variable expense matching same title across 2+ months)
  const titleMonths = new Map<string, Set<string>>();
  for (const e of active) {
    if (e.kind !== 'variable') continue;
    const key = e.title.trim().toLowerCase();
    const set = titleMonths.get(key) ?? new Set<string>();
    set.add(monthKeyFromISO(e.date));
    titleMonths.set(key, set);
  }
  for (const [title, months] of titleMonths.entries()) {
    if (months.size >= 2) {
      insights.push({
        id: `rec_${title}`,
        severity: 'info',
        kind: 'recurring_candidate',
        title: `Recurring pattern: ${title}`,
        message: `You logged "${title}" in ${months.size} different months — consider tracking it as a recurring commitment.`,
      });
    }
  }

  // 5. Budget progress & alerts
  const budgetProgress = budgets.map((budget) => {
    const spentPaise =
      budget.category === 'Overall' ? currentMonthTotalPaise : (curCat.get(budget.category) ?? 0);
    const remainingPaise = budget.monthlyLimitPaise - spentPaise;
    const pct = budget.monthlyLimitPaise > 0 ? Math.round((spentPaise / budget.monthlyLimitPaise) * 100) : 0;
    let status: 'ok' | 'warning' | 'exceeded' = 'ok';
    if (pct >= 100) status = 'exceeded';
    else if (pct >= budget.alertThresholdPct) status = 'warning';

    if (status === 'exceeded') {
      insights.push({
        id: `bud_ex_${budget.id}`,
        severity: 'danger',
        kind: 'budget_alert',
        title: `${budget.category} budget exceeded (${pct}%)`,
        message: `You have crossed your monthly ${budget.category.toLowerCase()} spending limit.`,
        category: budget.category,
      });
    } else if (status === 'warning') {
      insights.push({
        id: `bud_warn_${budget.id}`,
        severity: 'warning',
        kind: 'budget_alert',
        title: `${budget.category} budget at ${pct}%`,
        message: `Approaching your monthly ${budget.category.toLowerCase()} budget threshold (${budget.alertThresholdPct}%).`,
        category: budget.category,
      });
    }

    return { budget, spentPaise, remainingPaise, pct, status };
  });

  return {
    currentMonthKey,
    previousMonthKey,
    currentMonthTotalPaise,
    previousMonthTotalPaise,
    currentMonthVariablePaise,
    currentMonthRecurringPaise,
    byCategory,
    budgetProgress,
    insights,
    duplicatePairs,
  };
}
