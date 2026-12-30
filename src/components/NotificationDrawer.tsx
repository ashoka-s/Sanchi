import React from 'react';
import { AlertTriangle, Bell, CalendarClock, CheckCircle2, X } from 'lucide-react';
import type { ScheduleItem } from '../engines/calendar';
import type { ExpenseInsight } from '../engines/expenses';
import { formatINR, formatShortDate } from '../engines/money';

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  overdueItems: ScheduleItem[];
  upcomingItems: ScheduleItem[];
  expenseInsights: ExpenseInsight[];
  onSelectLoanId?: (loanId: string) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  onClose,
  overdueItems,
  upcomingItems,
  expenseInsights,
  onSelectLoanId,
}) => {
  if (!open) return null;
  const nearUpcoming = upcomingItems.slice(0, 6);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel stack-md" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <div className="row-center">
            <Bell size={18} className="text-accent" />
            <h3>Reminders & Smart Alerts</h3>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close notifications">
            <X size={18} />
          </button>
        </div>

        {overdueItems.length === 0 && nearUpcoming.length === 0 && expenseInsights.length === 0 ? (
          <div className="card-subtle stack-sm" style={{ alignItems: 'center', textAlign: 'center', padding: 24 }}>
            <CheckCircle2 size={28} className="text-receivable" />
            <strong>All caught up!</strong>
            <span className="muted">No overdue payments or spending alerts right now.</span>
          </div>
        ) : (
          <div className="stack-md">
            {overdueItems.length > 0 && (
              <div className="stack-sm">
                <div className="label text-danger">Overdue ({overdueItems.length})</div>
                {overdueItems.map((item) => (
                  <button
                    key={item.id}
                    className="banner banner-danger"
                    style={{ width: '100%', textAlign: 'left', border: 'none' }}
                    onClick={() => {
                      if (item.loanId && onSelectLoanId) {
                        onSelectLoanId(item.loanId);
                        onClose();
                      }
                    }}
                  >
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>
                        {item.title} — {formatINR(item.amountPaise, { decimals: false })}
                      </div>
                      <div className="muted">Was due {formatShortDate(item.date)} • {item.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {expenseInsights.length > 0 && (
              <div className="stack-sm">
                <div className="label text-warning">Spending & Budget Alerts</div>
                {expenseInsights.slice(0, 5).map((ins) => (
                  <div
                    key={ins.id}
                    className={`banner ${ins.severity === 'danger' ? 'banner-danger' : ins.severity === 'warning' ? 'banner-warning' : 'banner-info'}`}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{ins.title}</div>
                      <div className="muted">{ins.message}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {nearUpcoming.length > 0 && (
              <div className="stack-sm">
                <div className="label">Upcoming Commitments</div>
                {nearUpcoming.map((item) => (
                  <div key={item.id} className="card-subtle row-between">
                    <div className="row-center">
                      <CalendarClock size={16} className={item.direction === 'in' ? 'text-receivable' : 'text-accent'} />
                      <div>
                        <div style={{ fontWeight: 600 }}>{item.title}</div>
                        <div className="muted">{formatShortDate(item.date)} • {item.subtitle}</div>
                      </div>
                    </div>
                    <span className={`num ${item.direction === 'in' ? 'text-receivable' : ''}`} style={{ fontWeight: 600 }}>
                      {item.direction === 'in' ? '+' : ''}
                      {formatINR(item.amountPaise, { decimals: false })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
