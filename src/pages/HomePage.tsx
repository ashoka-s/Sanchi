import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  HeartPulse,
  Info,
  Sparkles,
  Star,
} from 'lucide-react';
import type { AppSettings, AppTab, Contact, Loan } from '../types/finance';
import type { DebtOverview } from '../engines/debt';
import type { ScheduleItem } from '../engines/calendar';
import type { FinancialHealthReport } from '../engines/healthScore';
import type { ExpenseAnalytics } from '../engines/expenses';
import { formatINR, formatShortDate } from '../engines/money';

interface HomePageProps {
  settings: AppSettings;
  debtOverview: DebtOverview;
  healthReport: FinancialHealthReport;
  expenseAnalytics: ExpenseAnalytics;
  upcomingItems: ScheduleItem[];
  contacts: Contact[];
  loans: Loan[];
  onToggleIncludeInterest: () => void;
  onToggleExcludePassThrough: () => void;
  onNavigateTab: (tab: AppTab) => void;
  onSelectLoan: (loan: Loan) => void;
  onSelectContact: (contact: Contact) => void;
  onOpenAssistant: () => void;
  onOpenHealthDetail: () => void;
  onOpenQuickAdd: () => void;
  onOpenBackup: () => void;
  onLoadSampleData: () => Promise<void>;
}

export const HomePage: React.FC<HomePageProps> = ({
  settings,
  debtOverview,
  healthReport,
  expenseAnalytics,
  upcomingItems,
  contacts,
  loans,
  onToggleIncludeInterest,
  onToggleExcludePassThrough,
  onNavigateTab,
  onSelectLoan,
  onSelectContact,
  onOpenAssistant,
  onOpenHealthDetail,
  onOpenQuickAdd,
  onOpenBackup,
  onLoadSampleData,
}) => {
  const [showDtiInfo, setShowDtiInfo] = useState(false);

  const isEmptyDatabase =
    loans.length === 0 &&
    contacts.length === 0 &&
    expenseAnalytics.currentMonthTotalPaise === 0 &&
    debtOverview.monthlyIncomePaise === 0;

  const includeInterest = settings.includeInterestInOverview;
  const excludePT = settings.excludePassThroughInEffectiveDti;

  const displayPayable = includeInterest
    ? debtOverview.totalPayableWithInterestPaise
    : debtOverview.totalPayablePrincipalEstPaise;
  const displayReceivable = includeInterest
    ? debtOverview.totalReceivableWithInterestPaise
    : debtOverview.totalReceivablePrincipalEstPaise;

  const displayFoir = excludePT ? debtOverview.effectiveFoirPct : debtOverview.legalFoirPct;
  const displayDti = excludePT ? debtOverview.effectiveDtiPct : debtOverview.legalDtiPct;

  const dtiPillClass =
    debtOverview.dtiBand === 'Critical'
      ? 'pill-payable'
      : debtOverview.dtiBand === 'Elevated'
        ? 'pill-warning'
        : debtOverview.dtiBand === 'Moderate'
          ? 'pill-info'
          : 'pill-receivable';

  const debtFreeYears = Math.floor(debtOverview.estimatedDebtFreeMonths / 12);
  const debtFreeRemMonths = debtOverview.estimatedDebtFreeMonths % 12;

  const favoriteContacts = contacts.filter((c) => c.isFavorite);
  const recentlyViewedLoans = loans
    .filter((l) => l.lastViewedAt)
    .sort((a, b) => (b.lastViewedAt ?? '').localeCompare(a.lastViewedAt ?? ''))
    .slice(0, 3);

  const upcomingLoanPayments = upcomingItems
    .filter((i) => i.kind === 'emi' || i.kind === 'personal_payable' || i.kind === 'incoming_receivable')
    .slice(0, 4);

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Welcome back, {settings.userName}</h1>
          <p className="page-subtitle">Your local-first loan, udhaari & cashflow command center</p>
        </div>
        <button className="btn btn-secondary" onClick={onOpenAssistant} id="home-ask-assistant-btn">
          <Sparkles size={15} className="text-accent" />
          Ask Sanchi Assistant
        </button>
      </div>

      {isEmptyDatabase && (
        <section className="card stack-md" id="empty-db-welcome">
          <div>
            <h2 style={{ fontSize: 18 }}>Your database is clean & ready</h2>
            <p className="page-subtitle">
              Start fresh by adding your first loan or expense, import an existing JSON backup, or load optional sample data to explore.
            </p>
          </div>
          <div className="row-wrap">
            <button className="btn btn-primary" onClick={onOpenQuickAdd}>
              Add First Entry
            </button>
            <button className="btn btn-secondary" onClick={onOpenBackup}>
              Import Backup (JSON)
            </button>
            <button className="btn btn-ghost" onClick={onLoadSampleData}>
              Load Sample Data
            </button>
          </div>
        </section>
      )}

      {/* Top Row: DTI / FOIR Card + Health Score Snapshot */}
      <div className="grid-2">
        {settings.dashboardWidgets.showDtiCard && (
          <section className="card stack-md">
            <div className="row-between">
              <div className="row-center">
                <span className="label" style={{ fontSize: 13.5 }}>
                  {excludePT ? 'Effective FOIR' : 'Legal FOIR'} (EMIs + Fixed)
                </span>
                <button
                  className="btn-icon"
                  style={{ width: 24, height: 24 }}
                  aria-label="Explain DTI vs FOIR"
                  onClick={() => setShowDtiInfo((v) => !v)}
                >
                  <Info size={14} />
                </button>
              </div>
              <span className={`pill ${dtiPillClass}`}>{debtOverview.dtiBand}</span>
            </div>

            <div className="row-between" style={{ alignItems: 'flex-end' }}>
              <div>
                <div className="metric-xl num">{displayFoir.toFixed(2)}%</div>
                <div className="muted num" style={{ marginTop: 4 }}>
                  Pure Debt DTI (excl. rent): <strong>{displayDti.toFixed(1)}%</strong>
                </div>
              </div>
              <div className="row-center" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                <span>Excl. pass-through</span>
                <button
                  className={`toggle ${excludePT ? 'on' : ''}`}
                  aria-label="Toggle pass-through exclusion"
                  onClick={onToggleExcludePassThrough}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>

            {showDtiInfo && (
              <div className="card-subtle stack-sm" style={{ fontSize: 12 }}>
                <div>
                  <strong>FOIR vs. DTI:</strong> Indian lenders look at <em>FOIR</em> (EMIs + Rent / Income).
                  Pure <em>DTI</em> counts debt EMIs only.
                </div>
                <div className="muted num">
                  Income: {formatINR(debtOverview.monthlyIncomePaise, { decimals: false })} • Legal EMIs:{' '}
                  {formatINR(debtOverview.monthlyDebtEmiPaise, { decimals: false })} • Effective EMIs:{' '}
                  {formatINR(debtOverview.monthlyEffectiveDebtEmiPaise, { decimals: false })} • Recurring:{' '}
                  {formatINR(debtOverview.monthlyRecurringExpensesPaise, { decimals: false })}
                </div>
              </div>
            )}
          </section>
        )}

        {settings.dashboardWidgets.showHealthScore && (
          <section className="card card-interactive stack-md" style={{ cursor: 'pointer' }} onClick={onOpenHealthDetail}>
            <div className="row-between">
              <div className="row-center">
                <HeartPulse size={16} className="text-receivable" />
                <span className="label" style={{ fontSize: 13.5 }}>Personal Wellness Score</span>
              </div>
              <span className="pill pill-receivable">{healthReport.band}</span>
            </div>
            <div className="row-between" style={{ alignItems: 'flex-end' }}>
              <div>
                <div className="metric-xl num">
                  {healthReport.totalScore}
                  <span style={{ fontSize: 16, color: 'var(--text-muted)', fontWeight: 500 }}> / 100</span>
                </div>
                <p className="muted" style={{ marginTop: 4 }}>
                  Self-tracking indicator — not an official CIBIL credit score
                </p>
              </div>
              <ChevronRight size={18} className="text-muted" />
            </div>
            <div className="progress-track">
              <div
                className={`progress-fill ${healthReport.totalScore >= 65 ? 'progress-fill-green' : healthReport.totalScore >= 40 ? 'progress-fill-warning' : 'progress-fill-danger'}`}
                style={{ width: `${healthReport.totalScore}%` }}
              />
            </div>
          </section>
        )}
      </div>

      {/* Loans Overview — modeled closely on your clean mobile dashboard card */}
      {settings.dashboardWidgets.showLoansOverview && (
        <section className="card stack-lg">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: 17 }}>Loans Overview</h2>
            <div className="row-center" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <span>Include Interest</span>
              <button
                id="home-include-interest-toggle"
                className={`toggle ${includeInterest ? 'on' : ''}`}
                aria-label="Include interest in loans overview"
                onClick={onToggleIncludeInterest}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
          </div>

          <div className="grid-2">
            <button
              className="card-subtle card-interactive row-between"
              style={{ textAlign: 'left', width: '100%' }}
              onClick={() => onNavigateTab('loans')}
            >
              <div className="row-center">
                <div className="icon-tile icon-tile-payable">
                  <ArrowUpRight size={22} />
                </div>
                <div>
                  <div className="label">You'll Pay</div>
                  <div className="metric-lg num">{formatINR(displayPayable)}</div>
                </div>
              </div>
              <span className="pill pill-neutral">{debtOverview.payableLoans.length} loans</span>
            </button>

            <button
              className="card-subtle card-interactive row-between"
              style={{ textAlign: 'left', width: '100%' }}
              onClick={() => onNavigateTab('loans')}
            >
              <div className="row-center">
                <div className="icon-tile icon-tile-receivable">
                  <ArrowDownLeft size={22} />
                </div>
                <div>
                  <div className="label">You'll Receive</div>
                  <div className="metric-lg num">{formatINR(displayReceivable)}</div>
                </div>
              </div>
              <span className="pill pill-neutral">{debtOverview.receivableLoans.length} loans</span>
            </button>
          </div>

          <div className="stack-sm">
            <div className="row-between">
              <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                {debtOverview.estimatedDebtFreeMonths > 0
                  ? `You'll be debt-free in ${debtFreeYears > 0 ? `${debtFreeYears}y ` : ''}${debtFreeRemMonths}m`
                  : 'You are currently debt-free'}
              </div>
              <span className="pill pill-neutral num">{debtOverview.overallProgressPct}% completed</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${debtOverview.overallProgressPct}%` }} />
            </div>
            {debtOverview.highestAprLoan && (
              <div className="muted">
                Highest-interest loan: <strong>{debtOverview.highestAprLoan.loan.title}</strong> (
                {debtOverview.highestAprLoan.loan.lender}) at{' '}
                <strong>{debtOverview.highestAprLoan.loan.annualRatePct}% APR</strong>.
              </div>
            )}
          </div>
        </section>
      )}

      {/* Upcoming Loan Payments + Budget Snapshot */}
      <div className="grid-2">
        {settings.dashboardWidgets.showUpcomingPayments && (
          <section className="card stack-md">
            <div className="row-between">
              <h2 style={{ fontSize: 16 }}>Upcoming Loan Payments</h2>
              <button className="btn btn-ghost" onClick={() => onNavigateTab('schedule')}>
                View Schedule <ChevronRight size={14} />
              </button>
            </div>
            {upcomingLoanPayments.length === 0 ? (
              <p className="muted">No upcoming loan payments scheduled.</p>
            ) : (
              <div className="stack-sm">
                {upcomingLoanPayments.map((item) => (
                  <button
                    key={item.id}
                    className="card-subtle card-interactive row-between"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => {
                      const loan = loans.find((l) => l.id === item.loanId);
                      if (loan) onSelectLoan(loan);
                    }}
                  >
                    <div className="row-center">
                      <div className={`icon-tile ${item.direction === 'in' ? 'icon-tile-receivable' : 'icon-tile-payable'}`} style={{ width: 38, height: 38 }}>
                        {item.direction === 'in' ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600 }}>{item.title}</div>
                        <div className="muted">{formatShortDate(item.date)} • {item.subtitle}</div>
                      </div>
                    </div>
                    <span
                      className={`num ${item.direction === 'in' ? 'text-receivable' : ''}`}
                      style={{ fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}
                    >
                      {item.direction === 'in' ? '+' : ''}
                      {formatINR(item.amountPaise, { decimals: false })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {settings.dashboardWidgets.showQuickBudgets && (
          <section className="card stack-md">
            <div className="row-between">
              <h2 style={{ fontSize: 16 }}>Monthly Budgets</h2>
              <button className="btn btn-ghost" onClick={() => onNavigateTab('expenses')}>
                Manage <ChevronRight size={14} />
              </button>
            </div>
            {expenseAnalytics.budgetProgress.length === 0 ? (
              <p className="muted">No budgets configured yet.</p>
            ) : (
              <div className="stack-md">
                {expenseAnalytics.budgetProgress.slice(0, 4).map(({ budget, spentPaise, remainingPaise, pct, status }) => (
                  <div key={budget.id} className="stack-sm">
                    <div className="row-between" style={{ fontSize: 12.5 }}>
                      <span style={{ fontWeight: 600 }}>{budget.category}</span>
                      <span className="num muted">
                        {formatINR(spentPaise, { decimals: false })} / {formatINR(budget.monthlyLimitPaise, { decimals: false })}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${status === 'exceeded' ? 'progress-fill-danger' : status === 'warning' ? 'progress-fill-warning' : 'progress-fill-green'}`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                    <div className="muted num">
                      {remainingPaise >= 0
                        ? `Remaining: ${formatINR(remainingPaise, { decimals: false })}`
                        : `Over budget by ${formatINR(Math.abs(remainingPaise), { decimals: false })}`}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Favorite Contacts & Recently Viewed */}
      {(favoriteContacts.length > 0 || recentlyViewedLoans.length > 0) && (
        <section className="card stack-md">
          <h2 style={{ fontSize: 15 }}>Quick Access</h2>
          <div className="row-wrap">
            {favoriteContacts.map((c) => (
              <button key={c.id} className="chip" onClick={() => onSelectContact(c)}>
                <Star size={13} fill="#e6b85c" color="#e6b85c" /> {c.name}
              </button>
            ))}
            {recentlyViewedLoans.map((l) => (
              <button key={l.id} className="chip" onClick={() => onSelectLoan(l)}>
                Recent: {l.title}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
