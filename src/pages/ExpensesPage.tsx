import React, { useState } from 'react';
import {
  AlertTriangle,
  Home,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Budget, Expense, SavingsGoal } from '../types/finance';
import type { ExpenseAnalytics } from '../engines/expenses';
import { DEFAULT_EXPENSE_CATEGORIES } from '../engines/expenses';
import { formatINR, formatShortDate, rupeesToPaise } from '../engines/money';

type ExpSubTab = 'recurring' | 'variable' | 'budgets' | 'insights';

interface ExpensesPageProps {
  expenses: Expense[];
  analytics: ExpenseAnalytics;
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  customCategories: string[];
  onOverrideCategory: (expenseId: string, category: string, saveRuleKeyword?: string) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onUpsertBudget: (b: Omit<Budget, 'id' | 'updatedAt'>) => Promise<void>;
  onUpsertGoal: (g: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onOpenQuickAddExpense: () => void;
  onToast: (msg: string) => void;
}

export const ExpensesPage: React.FC<ExpensesPageProps> = ({
  expenses,
  analytics,
  savingsGoals,
  customCategories,
  onOverrideCategory,
  onDeleteExpense,
  onUpsertBudget,
  onUpsertGoal,
  onDeleteGoal,
  onOpenQuickAddExpense,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<ExpSubTab>('recurring');
  const [catFilter, setCatFilter] = useState('All');

  // Budget form
  const [budCat, setBudCat] = useState('Food & Dining');
  const [budLimit, setBudLimit] = useState('');

  // Goal form
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('0');
  const [goalKind, setGoalKind] = useState<'goal' | 'emergency_fund'>('goal');

  const allCategories = Array.from(new Set([...DEFAULT_EXPENSE_CATEGORIES, ...customCategories]));
  const recurring = expenses.filter((e) => e.kind === 'recurring');
  const variable = expenses
    .filter((e) => e.kind === 'variable')
    .sort((a, b) => b.date.localeCompare(a.date));

  const recCategories = ['All', ...Array.from(new Set(recurring.map((e) => e.category)))];
  const filteredRecurring = catFilter === 'All' ? recurring : recurring.filter((e) => e.category === catFilter);

  const chartData = analytics.byCategory.slice(0, 6).map((c) => ({
    category: c.category.split(' ')[0],
    LastMonth: Math.round(c.previousMonthPaise / 100),
    ThisMonth: Math.round(c.currentMonthPaise / 100),
  }));

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Expenses & Budgets</h1>
          <p className="page-subtitle">
            This month: <strong className="num">{formatINR(analytics.currentMonthTotalPaise, { decimals: false })}</strong>
            {' '}({formatINR(analytics.currentMonthRecurringPaise, { decimals: false })} recurring · {formatINR(analytics.currentMonthVariablePaise, { decimals: false })} variable)
          </p>
        </div>
        <button className="btn btn-primary" onClick={onOpenQuickAddExpense}>
          <Plus size={16} /> Log Expense
        </button>
      </div>

      <div className="segmented-tabs">
        {(
          [
            ['recurring', 'Recurring'],
            ['variable', 'Daily Spends'],
            ['budgets', 'Budgets & Goals'],
            ['insights', `Insights (${analytics.insights.length})`],
          ] as [ExpSubTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            id={`expenses-tab-${id}`}
            className={`seg-tab ${subTab === id ? 'active' : ''}`}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'recurring' && (
        <div className="stack-md">
          <div className="chip-row">
            {recCategories.map((c) => (
              <button key={c} className={`chip ${catFilter === c ? 'active' : ''}`} onClick={() => setCatFilter(c)}>
                {c}
              </button>
            ))}
          </div>

          {filteredRecurring.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 30 }}>
              <p className="muted">No recurring expenses logged yet.</p>
            </div>
          ) : (
            <div className="stack-md">
              {filteredRecurring.map((exp) => (
                <div key={exp.id} className="card stack-sm">
                  <div className="row-between">
                    <div className="row-center">
                      <div className="icon-tile icon-tile-neutral">
                        <Home size={20} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{exp.title}</div>
                        <div className="muted">{exp.category}</div>
                      </div>
                    </div>
                    <div className="row-center">
                      <span className="pill pill-neutral">{exp.method}</span>
                      <button
                        className="btn-icon"
                        title="Archive recurring expense"
                        onClick={async () => {
                          if (confirm(`Archive recurring expense "${exp.title}"?`)) {
                            await onDeleteExpense(exp.id);
                            onToast('Expense archived');
                          }
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="row-between" style={{ fontSize: 12.5 }}>
                    <div>
                      <div className="muted">Frequency</div>
                      <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>{exp.frequency || 'Monthly'}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="muted">Amount</div>
                      <div className="num" style={{ fontWeight: 700 }}>{formatINR(exp.amountPaise, { decimals: false })}</div>
                    </div>
                  </div>
                  <div className="card-subtle row-between" style={{ padding: '8px 12px' }}>
                    <span className="muted">Next Due on {formatShortDate(exp.nextDueDate || exp.date)}</span>
                    <span className="num" style={{ fontWeight: 700 }}>{formatINR(exp.amountPaise)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'variable' && (
        <div className="stack-md">
          {variable.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 30 }}>
              <Wallet size={28} className="text-muted" />
              <p className="muted" style={{ marginTop: 8 }}>No daily expenses logged yet.</p>
            </div>
          ) : (
            <div className="stack-sm">
              {variable.map((exp) => (
                <div key={exp.id} className="card stack-sm" style={{ gap: 10 }}>
                  <div className="row-between" style={{ alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span style={{ fontWeight: 600 }}>{exp.title}</span>
                        {exp.autoCategorized && <span className="pill pill-info">Auto</span>}
                      </div>
                      <div className="muted">{formatShortDate(exp.date)} • {exp.method}</div>
                    </div>
                    <span className="num" style={{ fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                      {formatINR(exp.amountPaise, { decimals: false })}
                    </span>
                  </div>

                  <div className="row-between" style={{ gap: 8 }}>
                    <select
                      className="select"
                      style={{ flex: 1, minWidth: 0, padding: '6px 10px', fontSize: 12 }}
                      value={exp.category}
                      onChange={async (e) => {
                        const newCat = e.target.value;
                        const kw = exp.title.split(' ')[0];
                        await onOverrideCategory(exp.id, newCat, kw);
                        onToast(`Updated to ${newCat} & saved personal rule for "${kw}"`);
                      }}
                    >
                      {allCategories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <button
                      className="btn-icon"
                      aria-label={`Archive ${exp.title}`}
                      style={{ flexShrink: 0, width: 34, height: 34 }}
                      onClick={async () => {
                        if (confirm(`Archive expense "${exp.title}"?`)) {
                          await onDeleteExpense(exp.id);
                          onToast('Expense archived');
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'budgets' && (
        <div className="stack-lg">
          <div className="card stack-md">
            <h2 style={{ fontSize: 16 }}>Monthly Budgets</h2>
            <div className="grid-2">
              {analytics.budgetProgress.map(({ budget, spentPaise, remainingPaise, pct, status }) => (
                <div key={budget.id} className="card-subtle stack-sm">
                  <div className="row-between">
                    <span style={{ fontWeight: 700 }}>{budget.category}</span>
                    <span className={`pill ${status === 'exceeded' ? 'pill-danger' : status === 'warning' ? 'pill-warning' : 'pill-receivable'} num`}>
                      {pct}%
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${status === 'exceeded' ? 'progress-fill-danger' : status === 'warning' ? 'progress-fill-warning' : 'progress-fill-green'}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <div className="row-between muted num">
                    <span>Spent: {formatINR(spentPaise, { decimals: false })}</span>
                    <span>
                      {remainingPaise >= 0
                        ? `Left: ${formatINR(remainingPaise, { decimals: false })}`
                        : `Over: ${formatINR(Math.abs(remainingPaise), { decimals: false })}`}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <form
              className="row-wrap"
              onSubmit={async (e) => {
                e.preventDefault();
                const limit = rupeesToPaise(budLimit);
                if (limit <= 0) return;
                await onUpsertBudget({ category: budCat, monthlyLimitPaise: limit, alertThresholdPct: 80 });
                setBudLimit('');
                onToast(`Budget saved for ${budCat}`);
              }}
            >
              <select className="select" style={{ width: 'auto', minWidth: 160 }} value={budCat} onChange={(e) => setBudCat(e.target.value)}>
                <option value="Overall">Overall</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                className="input num"
                style={{ width: 150 }}
                type="number"
                placeholder="Limit (₹)"
                value={budLimit}
                onChange={(e) => setBudLimit(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary">Set Limit</button>
            </form>
          </div>

          <div className="card stack-md">
            <div className="row-center">
              <Target size={18} className="text-receivable" />
              <h2 style={{ fontSize: 16 }}>Savings Goals & Emergency Fund</h2>
            </div>

            <div className="grid-2">
              {savingsGoals.map((g) => {
                const pct = g.targetPaise > 0 ? Math.min(100, Math.round((g.currentPaise / g.targetPaise) * 100)) : 0;
                return (
                  <div key={g.id} className="card-subtle stack-sm">
                    <div className="row-between">
                      <div>
                        <div style={{ fontWeight: 700 }}>{g.title}</div>
                        <div className="muted">{g.kind === 'emergency_fund' ? 'Emergency Fund' : 'Savings Goal'}</div>
                      </div>
                      <button className="btn-icon" onClick={() => onDeleteGoal(g.id)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill progress-fill-green" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="row-between muted num">
                      <span>{formatINR(g.currentPaise, { decimals: false })} / {formatINR(g.targetPaise, { decimals: false })}</span>
                      <strong>{pct}%</strong>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              className="grid-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!goalTitle.trim() || rupeesToPaise(goalTarget) <= 0) return;
                await onUpsertGoal({
                  title: goalTitle.trim(),
                  kind: goalKind,
                  targetPaise: rupeesToPaise(goalTarget),
                  currentPaise: rupeesToPaise(goalCurrent),
                });
                setGoalTitle('');
                setGoalTarget('');
                setGoalCurrent('0');
                onToast('Savings goal added!');
              }}
            >
              <input className="input" placeholder="Goal name" value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} />
              <select className="select" value={goalKind} onChange={(e) => setGoalKind(e.target.value as 'goal' | 'emergency_fund')}>
                <option value="goal">Savings Goal</option>
                <option value="emergency_fund">Emergency Fund</option>
              </select>
              <input className="input num" type="number" placeholder="Target (₹)" value={goalTarget} onChange={(e) => setGoalTarget(e.target.value)} />
              <button type="submit" className="btn btn-secondary">Add Goal</button>
            </form>
          </div>
        </div>
      )}

      {subTab === 'insights' && (
        <div className="stack-lg">
          <div className="card stack-md">
            <div className="row-center">
              <Sparkles size={17} className="text-accent" />
              <h2 style={{ fontSize: 16 }}>Month-over-Month Category Comparison</h2>
            </div>
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="category" stroke="var(--text-muted)" fontSize={11} />
                  <YAxis stroke="var(--text-muted)" fontSize={11} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip
                    contentStyle={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 10,
                    }}
                    formatter={(val: unknown) => `₹${Number(val).toLocaleString('en-IN')}`}
                  />
                  <Bar dataKey="LastMonth" name="Last Month" fill="#475569" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="ThisMonth" name="This Month" fill="#93c5fd" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="stack-sm">
            <div className="label">Automated Rule-Based Alerts (₹0 Local Analysis)</div>
            {analytics.insights.length === 0 ? (
              <div className="card-subtle muted">No unusual spending, duplicates, or budget breaches detected.</div>
            ) : (
              analytics.insights.map((ins) => (
                <div
                  key={ins.id}
                  className={`banner ${ins.severity === 'danger' ? 'banner-danger' : ins.severity === 'warning' ? 'banner-warning' : 'banner-info'}`}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{ins.title}</div>
                    <div className="muted">{ins.message}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
