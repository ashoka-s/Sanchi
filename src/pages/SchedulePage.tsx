import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import type { Loan } from '../types/finance';
import type { ScheduleHorizon, ScheduleItem, ScheduleItemKind } from '../engines/calendar';
import { downloadIcsFile, generateIcsCalendarEvent } from '../engines/calendar';
import { formatINR, formatMonthYear, formatShortDate, todayISO } from '../engines/money';

type ScheduleView = 'summary' | 'calendar' | 'upcoming' | 'overdue' | 'completed';

interface SchedulePageProps {
  horizon: ScheduleHorizon;
  loans: Loan[];
  onSelectLoan: (loan: Loan) => void;
  onToast: (msg: string) => void;
}

const KIND_META: Record<ScheduleItemKind, { label: string; color: string }> = {
  emi: { label: 'Bank EMI', color: '#cf6b56' },
  rent: { label: 'Rent', color: '#e6b85c' },
  recurring: { label: 'Recurring', color: '#7ab8f5' },
  personal_payable: { label: 'F&F Payable', color: '#e26d60' },
  incoming_receivable: { label: 'Receivable', color: '#a7d97e' },
  income: { label: 'Income', color: '#6ee7b7' },
};

export const SchedulePage: React.FC<SchedulePageProps> = ({ horizon, loans, onSelectLoan, onToast }) => {
  const [view, setView] = useState<ScheduleView>('summary');
  const [calMonthIdx, setCalMonthIdx] = useState(0);
  const [selectedItem, setSelectedItem] = useState<ScheduleItem | null>(null);

  const today = todayISO();
  const activeMonth = horizon.months[calMonthIdx] ?? horizon.months[0];

  const calendarCells = useMemo(() => {
    if (!activeMonth) return [];
    const [y, m] = activeMonth.monthKey.split('-').map(Number);
    const firstDow = new Date(y, m - 1, 1).getDay();
    const totalDays = new Date(y, m, 0).getDate();
    const cells: { iso: string | null; day: number; items: ScheduleItem[] }[] = [];
    for (let i = 0; i < firstDow; i++) cells.push({ iso: null, day: 0, items: [] });
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${activeMonth.monthKey}-${String(d).padStart(2, '0')}`;
      cells.push({
        iso,
        day: d,
        items: activeMonth.items.filter((it) => it.date === iso),
      });
    }
    return cells;
  }, [activeMonth]);

  const startLabel = horizon.months[0] ? formatMonthYear(horizon.months[0].monthKey) : '';
  const endLabel = horizon.months[horizon.months.length - 1]
    ? formatMonthYear(horizon.months[horizon.months.length - 1].monthKey)
    : '';

  const renderItemRow = (item: ScheduleItem) => {
    const meta = KIND_META[item.kind];
    return (
      <button
        key={item.id}
        className="card-subtle card-interactive row-between"
        style={{ width: '100%', textAlign: 'left' }}
        onClick={() => setSelectedItem(item)}
      >
        <div className="row-center">
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: meta.color, flexShrink: 0 }} />
          <div>
            <div className="row-wrap">
              <span style={{ fontWeight: 600 }}>{item.title}</span>
              <span className="pill pill-neutral">{meta.label}</span>
            </div>
            <div className="muted">{formatShortDate(item.date)} • {item.subtitle}</div>
          </div>
        </div>
        <span
          className={`num ${item.direction === 'in' ? 'text-receivable' : ''}`}
          style={{ fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}
        >
          {item.direction === 'in' ? '+' : '-'}
          {formatINR(item.amountPaise, { decimals: false })}
        </span>
      </button>
    );
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Schedule</h1>
          <p className="page-subtitle">
            {startLabel} – {endLabel} ({horizon.months.length} months projected)
          </p>
        </div>
      </div>

      {/* Horizon Net Savings Card matching screenshot */}
      <section className="card stack-md">
        <div>
          <div className="label">Projected Net Savings ({horizon.months.length} mo)</div>
          <div className={`metric-xl num ${horizon.totalNetSavingsPaise >= 0 ? 'text-receivable' : 'text-danger'}`}>
            {formatINR(horizon.totalNetSavingsPaise)}
          </div>
        </div>
        <div className="grid-2">
          <div className="card-subtle row-between">
            <div className="row-center">
              <ArrowUpRight size={18} className="text-payable" />
              <span className="label">Loans & Expenses</span>
            </div>
            <span className="num" style={{ fontWeight: 700 }}>{formatINR(horizon.totalOutflowPaise, { decimals: false })}</span>
          </div>
          <div className="card-subtle row-between">
            <div className="row-center">
              <ArrowDownLeft size={18} className="text-receivable" />
              <span className="label">Income & Receivables</span>
            </div>
            <span className="num" style={{ fontWeight: 700 }}>{formatINR(horizon.totalInflowPaise, { decimals: false })}</span>
          </div>
        </div>
      </section>

      <div className="segmented-tabs">
        {(
          [
            ['summary', 'Monthly'],
            ['calendar', 'Calendar'],
            ['upcoming', 'Upcoming'],
            ['overdue', `Overdue (${horizon.overdueItems.length})`],
            ['completed', 'History'],
          ] as [ScheduleView, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            id={`schedule-tab-${id}`}
            className={`seg-tab ${view === id ? 'active' : ''}`}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'summary' && (
        <div className="stack-md">
          {horizon.months.map((m, idx) => (
            <button
              key={m.monthKey}
              className="card card-interactive stack-sm"
              style={{ textAlign: 'left', width: '100%' }}
              onClick={() => {
                setCalMonthIdx(idx);
                setView('calendar');
              }}
            >
              <div className="row-between">
                <div className="row-center">
                  <div className="icon-tile icon-tile-neutral" style={{ width: 38, height: 38 }}>
                    <CalendarDays size={18} />
                  </div>
                  <strong style={{ fontSize: 15 }}>{formatMonthYear(m.monthKey)}</strong>
                </div>
                <ChevronRight size={18} className="text-muted" />
              </div>
              <div className="row-wrap" style={{ gap: 16, fontSize: 13 }}>
                <span className="num text-payable">↗ {formatINR(m.outflowPaise, { decimals: false })}</span>
                <span className="num text-receivable">↙ {formatINR(m.inflowPaise, { decimals: false })}</span>
              </div>
              <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <span className="muted">Projected net</span>
                <span className={`pill ${m.netSavingsPaise >= 0 ? 'pill-receivable' : 'pill-danger'} num`}>
                  {formatINR(m.netSavingsPaise, { decimals: false })}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {view === 'calendar' && activeMonth && (
        <div className="card stack-md">
          <div className="row-between">
            <button className="btn-icon" disabled={calMonthIdx === 0} onClick={() => setCalMonthIdx((i) => Math.max(0, i - 1))}>
              <ChevronLeft size={18} />
            </button>
            <h2 style={{ fontSize: 16 }}>{formatMonthYear(activeMonth.monthKey)}</h2>
            <button
              className="btn-icon"
              disabled={calMonthIdx >= horizon.months.length - 1}
              onClick={() => setCalMonthIdx((i) => Math.min(horizon.months.length - 1, i + 1))}
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="row-wrap" style={{ fontSize: 11.5 }}>
            {Object.values(KIND_META).map((m) => (
              <span key={m.label} className="row-center" style={{ gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: m.color }} />
                <span className="muted">{m.label}</span>
              </span>
            ))}
          </div>

          <div className="calendar-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="calendar-dow">{d}</div>
            ))}
            {calendarCells.map((cell, idx) =>
              cell.iso === null ? (
                <div key={`empty_${idx}`} className="calendar-day empty" />
              ) : (
                <div
                  key={cell.iso}
                  className={`calendar-day ${cell.iso === today ? 'today' : ''}`}
                  onClick={() => {
                    if (cell.items[0]) setSelectedItem(cell.items[0]);
                  }}
                >
                  <span className="num" style={{ fontSize: 11.5, fontWeight: cell.iso === today ? 700 : 500 }}>
                    {cell.day}
                  </span>
                  <div className="calendar-dots">
                    {cell.items.slice(0, 5).map((it) => (
                      <span
                        key={it.id}
                        className="cal-dot"
                        style={{ background: KIND_META[it.kind].color }}
                        title={`${it.title}: ${formatINR(it.amountPaise, { decimals: false })}`}
                      />
                    ))}
                  </div>
                </div>
              )
            )}
          </div>

          <div className="stack-sm">
            <div className="label">Items in {formatMonthYear(activeMonth.monthKey)} ({activeMonth.items.length})</div>
            {activeMonth.items.length === 0 ? (
              <p className="muted">No scheduled items in this month.</p>
            ) : (
              activeMonth.items.map(renderItemRow)
            )}
          </div>
        </div>
      )}

      {view === 'upcoming' && (
        <div className="stack-sm">
          {horizon.upcomingItems.length === 0 ? (
            <div className="card muted">No upcoming items in the selected horizon.</div>
          ) : (
            horizon.upcomingItems.slice(0, 30).map(renderItemRow)
          )}
        </div>
      )}

      {view === 'overdue' && (
        <div className="stack-sm">
          {horizon.overdueItems.length === 0 ? (
            <div className="card muted">Zero overdue items — everything is on track!</div>
          ) : (
            horizon.overdueItems.map(renderItemRow)
          )}
        </div>
      )}

      {view === 'completed' && (
        <div className="stack-sm">
          {horizon.completedItems.length === 0 ? (
            <div className="card muted">No completed repayments recorded inside this window yet.</div>
          ) : (
            horizon.completedItems.map(renderItemRow)
          )}
        </div>
      )}

      {selectedItem && (
        <div className="modal-backdrop" onClick={() => setSelectedItem(null)}>
          <div className="modal-panel stack-md" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <div>
                <h3>{selectedItem.title}</h3>
                <p className="muted">{KIND_META[selectedItem.kind].label} • {formatShortDate(selectedItem.date)}</p>
              </div>
              <button className="btn-icon" onClick={() => setSelectedItem(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="card-subtle stack-sm">
              <div className="row-between">
                <span className="muted">Amount</span>
                <span className={`metric-md num ${selectedItem.direction === 'in' ? 'text-receivable' : ''}`}>
                  {formatINR(selectedItem.amountPaise)}
                </span>
              </div>
              <div className="row-between">
                <span className="muted">Party / Category</span>
                <span>{selectedItem.subtitle}</span>
              </div>
              <div className="row-between">
                <span className="muted">Status</span>
                <span className="pill pill-neutral" style={{ textTransform: 'capitalize' }}>
                  {selectedItem.status.replace('_', ' ')}
                </span>
              </div>
            </div>
            <div className="grid-2">
              <button
                className="btn btn-secondary"
                onClick={() => {
                  const ics = generateIcsCalendarEvent({
                    title: selectedItem.title,
                    description: selectedItem.subtitle,
                    dateISO: selectedItem.date,
                    amountLabel: formatINR(selectedItem.amountPaise, { decimals: false }),
                  });
                  downloadIcsFile(`sanchi-${selectedItem.title.toLowerCase().replace(/\s+/g, '-')}`, ics);
                  onToast('.ics calendar alert downloaded!');
                }}
              >
                <CalendarPlus size={15} /> Add to Calendar
              </button>
              {selectedItem.loanId && (
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const loan = loans.find((l) => l.id === selectedItem.loanId);
                    setSelectedItem(null);
                    if (loan) onSelectLoan(loan);
                  }}
                >
                  Open Loan
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
