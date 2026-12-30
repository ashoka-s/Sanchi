import React, { useRef, useState } from 'react';
import {
  Bell,
  Database,
  Download,
  FileDown,
  FileSpreadsheet,
  HeartPulse,
  History,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  AuditEntry,
  Contact,
  EncryptedBackupEnvelope,
  Expense,
  IncomeSource,
  Loan,
  Repayment,
  SanchiExportPayload,
} from '../types/finance';
import type { FinancialHealthReport } from '../engines/healthScore';
import { decryptBackup, encryptBackup, hashPin } from '../engines/crypto';
import { convertLegacyUdhaariBackup, isLegacyUdhaariArray } from '../engines/legacyImport';
import {
  buildExpenseExportRows,
  buildLoansCsvExportRows,
  buildRepaymentExportRows,
  exportCsv,
  exportExcel,
  exportFinancialSummaryPdf,
  exportLoansPdf,
} from '../engines/reports';
import { requestBrowserNotificationPermission } from '../engines/reminders';
import { addMonthsISO, formatShortDate, paiseToRupees, rupeesToPaise, todayISO } from '../engines/money';
import { ConfirmModal } from '../components/ConfirmModal';

type MoreSection = 'menu' | 'health' | 'reports' | 'security' | 'audit' | 'prefs';

interface MorePageProps {
  initialSection?: MoreSection;
  settings: AppSettings;
  healthReport: FinancialHealthReport;
  incomeSources: IncomeSource[];
  contacts: Contact[];
  loans: Loan[];
  repayments: Repayment[];
  expenses: Expense[];
  auditLog: AuditEntry[];
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onUpsertIncome: (src: Omit<IncomeSource, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  onExportFullPayload: () => Promise<SanchiExportPayload>;
  onRestorePayload: (payload: SanchiExportPayload) => Promise<void>;
  onMarkBackupDone: () => Promise<void>;
  onLoadDemoData: () => Promise<void>;
  onStartFresh: () => Promise<void>;
  onOpenAssistant: () => void;
  onToast: (msg: string) => void;
}

export const MorePage: React.FC<MorePageProps> = ({
  initialSection = 'menu',
  settings,
  healthReport,
  incomeSources,
  contacts,
  loans,
  repayments,
  expenses,
  auditLog,
  onUpdateSettings,
  onUpsertIncome,
  onExportFullPayload,
  onRestorePayload,
  onMarkBackupDone,
  onLoadDemoData,
  onStartFresh,
  onOpenAssistant,
  onToast,
}) => {
  const [section, setSection] = useState<MoreSection>(initialSection);

  // Reports date range
  const [rangeStart, setRangeStart] = useState(addMonthsISO(todayISO(), -2));
  const [rangeEnd, setRangeEnd] = useState(todayISO());

  // Security / Backup / PIN state
  const [backupPass, setBackupPass] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [pendingEncrypted, setPendingEncrypted] = useState<EncryptedBackupEnvelope | null>(null);
  const [newPin, setNewPin] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const simpleFileRef = useRef<HTMLInputElement>(null);

  // Confirm modal state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    action: () => Promise<void>;
  } | null>(null);

  // Prefs state
  const primaryIncome = incomeSources.find((i) => i.isActive);
  const [userName, setUserName] = useState(settings.userName);
  const [userUpi, setUserUpi] = useState(settings.userUpiId ?? '');
  const [incomeInput, setIncomeInput] = useState(primaryIncome ? String(paiseToRupees(primaryIncome.amountPaise)) : '0');
  const [newCategory, setNewCategory] = useState('');

  const downloadJsonFile = (obj: unknown, filename: string) => {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleEncryptedExport = async () => {
    try {
      const payload = await onExportFullPayload();
      const env = await encryptBackup(payload, backupPass);
      downloadJsonFile(env, `sanchi-encrypted-backup-${todayISO()}.json`);
      await onMarkBackupDone();
      setBackupPass('');
      onToast('AES-GCM encrypted backup downloaded!');
    } catch (err) {
      onToast((err as Error).message);
    }
  };

  const handlePlainExport = async () => {
    const payload = await onExportFullPayload();
    downloadJsonFile(payload, `sanchi-backup-${todayISO()}.json`);
    await onMarkBackupDone();
    onToast('Backup exported');
  };

  const handleLoansCsvExport = () => {
    const { headers, rows } = buildLoansCsvExportRows(loans, repayments, contacts);
    exportCsv(`sanchi-statement-${todayISO()}.csv`, headers, rows);
    onToast('CSV statement downloaded');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;

      // 1. Encrypted Sanchi JSON
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'encrypted' in parsed &&
        (parsed as EncryptedBackupEnvelope).encrypted
      ) {
        const envelope = parsed as EncryptedBackupEnvelope;
        if (!restorePass) {
          setPendingEncrypted(envelope);
          return;
        }
        const dec = await decryptBackup(envelope, restorePass);
        await onRestorePayload(dec);
        setRestorePass('');
        onToast(`Imported encrypted backup (${dec.loans.length} loans)`);
        return;
      }

      // 2. Legacy single-file Udhaari HTML array backup
      if (isLegacyUdhaariArray(parsed)) {
        const converted = convertLegacyUdhaariBackup(parsed, settings);
        await onRestorePayload(converted);
        onToast(`Imported ${converted.loans.length} loan entry(s)`);
        return;
      }

      // 3. Standard Sanchi v1 JSON backup
      const payload = parsed as SanchiExportPayload;
      await onRestorePayload(payload);
      onToast(`Restored backup (${payload.loans?.length ?? 0} loans)`);
    } catch (err) {
      onToast((err as Error).message || 'Invalid backup file');
    } finally {
      e.target.value = '';
    }
  };

  const handleUnlockPendingEncrypted = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted || !restorePass) return;
    try {
      const dec = await decryptBackup(pendingEncrypted, restorePass);
      await onRestorePayload(dec);
      setPendingEncrypted(null);
      setRestorePass('');
      onToast(`Restored encrypted backup (${dec.loans.length} loans)`);
    } catch (err) {
      onToast((err as Error).message || 'Incorrect passphrase');
    }
  };

  const initials = (settings.userName || 'S').slice(0, 1).toUpperCase();

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">More</h1>
          <p className="page-subtitle">Health score, downloadable reports, encrypted backups & preferences</p>
        </div>
        {section !== 'menu' && (
          <button className="btn btn-secondary" onClick={() => setSection('menu')}>
            ← Back to Menu
          </button>
        )}
      </div>

      {section === 'menu' && (
        <div className="stack-md">
          <div className="card row-between">
            <div className="row-center">
              <div className="avatar-circle avatar-circle-accent" style={{ width: 48, height: 48, fontSize: 18 }}>
                {initials}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{settings.userName}</div>
                <div className="muted">
                  Local-First Workspace • ₹0 Netlify Edition
                  {settings.isDemoData ? ' • Demo Mode' : ''}
                </div>
              </div>
            </div>
            <button
              className="btn btn-secondary"
              onClick={() => onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
            >
              {settings.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              {settings.theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>

          <div className="grid-2">
            <button className="card card-interactive row-between" style={{ textAlign: 'left' }} onClick={() => setSection('health')}>
              <div className="row-center">
                <div className="icon-tile icon-tile-receivable"><HeartPulse size={20} /></div>
                <div>
                  <div style={{ fontWeight: 700 }}>Financial Health Score</div>
                  <div className="muted">{healthReport.totalScore}/100 • {healthReport.band}</div>
                </div>
              </div>
              <span className="pill pill-receivable">Open</span>
            </button>

            <button className="card card-interactive row-between" style={{ textAlign: 'left' }} onClick={onOpenAssistant}>
              <div className="row-center">
                <div className="icon-tile icon-tile-accent"><Sparkles size={20} /></div>
                <div>
                  <div style={{ fontWeight: 700 }}>Sanchi Assistant</div>
                  <div className="muted">Zero-cost grounded Q&A</div>
                </div>
              </div>
              <span className="pill pill-info">Ask</span>
            </button>

            <button className="card card-interactive row-between" style={{ textAlign: 'left' }} onClick={() => setSection('reports')}>
              <div className="row-center">
                <div className="icon-tile icon-tile-neutral"><FileSpreadsheet size={20} /></div>
                <div>
                  <div style={{ fontWeight: 700 }}>Advanced Reports</div>
                  <div className="muted">PDF, CSV & Excel exports</div>
                </div>
              </div>
              <span className="pill pill-neutral">Export</span>
            </button>

            <button className="card card-interactive row-between" style={{ textAlign: 'left' }} onClick={() => setSection('security')}>
              <div className="row-center">
                <div className="icon-tile icon-tile-neutral"><ShieldCheck size={20} /></div>
                <div>
                  <div style={{ fontWeight: 700 }}>Security & Backups</div>
                  <div className="muted">AES-GCM backup, PIN lock & wipe</div>
                </div>
              </div>
              <span className="pill pill-neutral">Manage</span>
            </button>

            <button className="card card-interactive row-between" style={{ textAlign: 'left' }} onClick={() => setSection('audit')}>
              <div className="row-center">
                <div className="icon-tile icon-tile-neutral"><History size={20} /></div>
                <div>
                  <div style={{ fontWeight: 700 }}>Audit Trail</div>
                  <div className="muted">{auditLog.length} logged ledger event(s)</div>
                </div>
              </div>
              <span className="pill pill-neutral">View</span>
            </button>

            <button className="card card-interactive row-between" style={{ textAlign: 'left' }} onClick={() => setSection('prefs')}>
              <div className="row-center">
                <div className="icon-tile icon-tile-neutral"><Database size={20} /></div>
                <div>
                  <div style={{ fontWeight: 700 }}>Preferences & Income</div>
                  <div className="muted">Income, UPI ID, EN/Hinglish, widgets</div>
                </div>
              </div>
              <span className="pill pill-neutral">Edit</span>
            </button>
          </div>

          {/* Simple Backup & Export (1-tap JSON / CSV matching user's preferred layout) */}
          <div style={{ marginTop: 4 }}>
            <div className="settings-group-label">Backup & Export</div>
            <div className="settings-group">
              <button
                id="simple-export-json-btn"
                type="button"
                className="settings-row"
                onClick={handlePlainExport}
              >
                <div>
                  <div className="settings-row-title">Export Backup (JSON)</div>
                  <div className="settings-row-sub">Save a full restore file to your device</div>
                </div>
                <span className="settings-row-action">Export</span>
              </button>

              <label className="settings-row" htmlFor="simple-import-json-input">
                <div>
                  <div className="settings-row-title">Import Backup (JSON)</div>
                  <div className="settings-row-sub">Restore from a Sanchi or Udhaari JSON backup</div>
                </div>
                <span className="settings-row-action">Import</span>
                <input
                  ref={simpleFileRef}
                  id="simple-import-json-input"
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={handleImportFile}
                />
              </label>

              <button
                id="simple-export-csv-btn"
                type="button"
                className="settings-row"
                onClick={handleLoansCsvExport}
              >
                <div>
                  <div className="settings-row-title">Export Statement (CSV)</div>
                  <div className="settings-row-sub">Spreadsheet-ready summary of all loans</div>
                </div>
                <span className="settings-row-action">Download</span>
              </button>
            </div>
          </div>

          {/* Simple Data Management */}
          <div>
            <div className="settings-group-label">Data Management</div>
            <div className="settings-group">
              <button
                id="simple-load-sample-btn"
                type="button"
                className="settings-row"
                onClick={() =>
                  setConfirmState({
                    title: 'Load Sample Data?',
                    message: 'This will replace your current database with synthetic sample entries for testing.',
                    confirmLabel: 'Load Sample Data',
                    destructive: false,
                    action: async () => {
                      await onLoadDemoData();
                      onToast('Sample data loaded');
                    },
                  })
                }
              >
                <span className="settings-row-title" style={{ color: 'var(--accent)' }}>
                  Reset / Load Sample Data
                </span>
              </button>

              <button
                id="simple-clear-all-btn"
                type="button"
                className="settings-row"
                onClick={() =>
                  setConfirmState({
                    title: 'Clean Database?',
                    message:
                      'This will permanently delete all loans, contacts, expenses, budgets, goals, and history from this device.',
                    confirmLabel: 'Clear All Data',
                    destructive: true,
                    action: async () => {
                      await onStartFresh();
                      onToast('Database cleaned — all data cleared');
                    },
                  })
                }
              >
                <div>
                  <div className="settings-row-title" style={{ color: 'var(--danger)' }}>
                    Clear All Data
                  </div>
                  <div className="settings-row-sub">Start with a completely clean empty database</div>
                </div>
                <span className="settings-row-action danger">Clean</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {section === 'health' && (
        <div className="card stack-lg">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ fontSize: 18 }}>Personal Financial Wellness Score</h2>
              <p className="muted">{healthReport.disclaimer}</p>
            </div>
            <span className="pill pill-receivable" style={{ fontSize: 14, padding: '6px 14px' }}>
              {healthReport.totalScore} / 100 • {healthReport.band}
            </span>
          </div>

          <div className="stack-md">
            {healthReport.factors.map((f) => (
              <div key={f.id} className="card-subtle stack-sm">
                <div className="row-between">
                  <span style={{ fontWeight: 600 }}>{f.label}</span>
                  <span className="num" style={{ fontWeight: 700 }}>
                    {f.score} / {f.weight} pts <span className="muted">({f.valueLabel})</span>
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${f.pct >= 75 ? 'progress-fill-green' : f.pct >= 45 ? 'progress-fill-warning' : 'progress-fill-danger'}`}
                    style={{ width: `${f.pct}%` }}
                  />
                </div>
                <p className="muted">{f.tip}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'reports' && (
        <div className="card stack-lg">
          <div>
            <h2 style={{ fontSize: 18 }}>Downloadable Financial Reports</h2>
            <p className="muted">Generated 100% inside your browser — zero server uploads, ₹0 cost.</p>
          </div>

          <div className="grid-2">
            <div className="field">
              <label>Date Range Start</label>
              <input className="input" type="date" value={rangeStart} onChange={(e) => setRangeStart(e.target.value)} />
            </div>
            <div className="field">
              <label>Date Range End</label>
              <input className="input" type="date" value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} />
            </div>
          </div>

          <div className="grid-2">
            <button
              className="btn btn-primary"
              onClick={() => {
                exportFinancialSummaryPdf(loans, repayments, expenses, incomeSources, rangeStart, rangeEnd);
                onToast('Financial summary PDF downloaded!');
              }}
            >
              <FileDown size={16} /> Summary Report (PDF)
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                exportLoansPdf(loans, repayments, []);
                onToast('Outstanding debt PDF downloaded!');
              }}
            >
              <FileDown size={16} /> Outstanding Debt (PDF)
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                const { headers, rows } = buildExpenseExportRows(expenses, rangeStart, rangeEnd);
                exportCsv(`sanchi-expenses-${rangeStart}-to-${rangeEnd}.csv`, headers, rows);
                onToast('Expense CSV downloaded!');
              }}
            >
              <Download size={16} /> Expenses (CSV)
            </button>
            <button
              className="btn btn-secondary"
              onClick={async () => {
                const { headers, rows } = buildExpenseExportRows(expenses, rangeStart, rangeEnd);
                await exportExcel(`sanchi-expenses-${rangeStart}-to-${rangeEnd}.xlsx`, headers, rows);
                onToast('Expense Excel (.xlsx) downloaded!');
              }}
            >
              <FileSpreadsheet size={16} /> Expenses (Excel)
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                const { headers, rows } = buildRepaymentExportRows(repayments, loans, rangeStart, rangeEnd);
                exportCsv(`sanchi-repayments-${rangeStart}-to-${rangeEnd}.csv`, headers, rows);
                onToast('Repayment history CSV downloaded!');
              }}
            >
              <Download size={16} /> Payment History (CSV)
            </button>
            <button
              className="btn btn-secondary"
              onClick={async () => {
                const { headers, rows } = buildRepaymentExportRows(repayments, loans, rangeStart, rangeEnd);
                await exportExcel(`sanchi-repayments-${rangeStart}-to-${rangeEnd}.xlsx`, headers, rows);
                onToast('Repayment history Excel (.xlsx) downloaded!');
              }}
            >
              <FileSpreadsheet size={16} /> Payment History (Excel)
            </button>
          </div>
          <button className="btn btn-ghost" onClick={() => window.print()}>
            Print Current View
          </button>
        </div>
      )}

      {section === 'security' && (
        <div className="stack-lg">
          <div className="card stack-md">
            <h2 style={{ fontSize: 16 }}>Encrypted Backup & Restore (AES-GCM 256-bit)</h2>
            <p className="muted">
              Last backup: {settings.lastBackupAt ? formatShortDate(settings.lastBackupAt.slice(0, 10)) : 'Never backed up yet'}
            </p>
            <div className="grid-2">
              <div className="field">
                <label>Passphrase (min 6 chars)</label>
                <input
                  className="input"
                  type="password"
                  placeholder="Create backup passphrase"
                  value={backupPass}
                  onChange={(e) => setBackupPass(e.target.value)}
                />
              </div>
              <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
                <button className="btn btn-primary" disabled={backupPass.length < 6} onClick={handleEncryptedExport}>
                  <Lock size={15} /> Encrypted Backup
                </button>
                <button className="btn btn-secondary" onClick={handlePlainExport}>
                  <Download size={15} /> Plain JSON
                </button>
              </div>
            </div>

            <div className="card-subtle stack-sm">
              <div className="label">Restore from Backup File</div>
              <div className="row-wrap">
                <input
                  className="input"
                  style={{ maxWidth: 260 }}
                  type="password"
                  placeholder="Passphrase (if encrypted)"
                  value={restorePass}
                  onChange={(e) => setRestorePass(e.target.value)}
                />
                <input ref={fileRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleImportFile} />
                <button className="btn btn-secondary" onClick={() => fileRef.current?.click()}>
                  <Upload size={15} /> Choose JSON File
                </button>
              </div>
            </div>
          </div>

          <div className="card stack-md">
            <h2 style={{ fontSize: 16 }}>Optional Local PIN Lock</h2>
            <p className="muted">
              Status: {settings.pinHash ? 'PIN lock enabled on this device' : 'Unlocked (no PIN set)'}
            </p>
            <div className="row-wrap">
              <input
                className="input num"
                style={{ maxWidth: 180 }}
                type="password"
                inputMode="numeric"
                placeholder="4–8 digit PIN"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
              />
              <button
                className="btn btn-secondary"
                disabled={newPin.length < 4}
                onClick={async () => {
                  const { hash, salt } = await hashPin(newPin);
                  await onUpdateSettings({ pinHash: hash, pinSalt: salt });
                  setNewPin('');
                  onToast('Local PIN lock enabled!');
                }}
              >
                Set / Update PIN
              </button>
              {settings.pinHash && (
                <button
                  className="btn btn-ghost"
                  onClick={async () => {
                    await onUpdateSettings({ pinHash: null, pinSalt: null });
                    onToast('PIN lock removed');
                  }}
                >
                  Remove PIN
                </button>
              )}
            </div>
          </div>

          <div className="card stack-md">
            <h2 style={{ fontSize: 16 }}>Workspace Data Control</h2>
            <div className="row-wrap">
              <button
                className="btn btn-secondary"
                onClick={() =>
                  setConfirmState({
                    title: 'Load Sample Data?',
                    message: 'Replace current records with synthetic Sanchi sample data?',
                    confirmLabel: 'Load Sample Data',
                    destructive: false,
                    action: async () => {
                      await onLoadDemoData();
                      onToast('Sample data loaded');
                    },
                  })
                }
              >
                <RefreshCw size={15} /> Reload Demo Data
              </button>
              <button
                className="btn btn-danger"
                onClick={() =>
                  setConfirmState({
                    title: 'Clean Database?',
                    message:
                      'Permanently delete all loans, contacts, expenses, budgets, goals, and history? Export a backup first if needed.',
                    confirmLabel: 'Clear All Data',
                    destructive: true,
                    action: async () => {
                      await onStartFresh();
                      onToast('Database cleaned — all data cleared');
                    },
                  })
                }
              >
                <Trash2 size={15} /> Clean Database (Clear All)
              </button>
            </div>
          </div>
        </div>
      )}

      {section === 'audit' && (
        <div className="card stack-md">
          <div>
            <h2 style={{ fontSize: 16 }}>Audit Trail ({auditLog.length})</h2>
            <p className="muted">Tracks creations, updates, closures, reversals, set-offs, backups, and wipes.</p>
          </div>
          <div className="stack-sm">
            {auditLog.slice(0, 80).map((entry) => (
              <div key={entry.id} className="card-subtle row-between" style={{ fontSize: 12.5 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{entry.summary}</div>
                  <div className="muted">
                    {entry.entityType} • {entry.action} • {entry.timestamp.replace('T', ' ').slice(0, 19)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'prefs' && (
        <div className="card stack-lg">
          <h2 style={{ fontSize: 16 }}>Profile, Income & Preferences</h2>
          <div className="grid-2">
            <div className="field">
              <label>Display Name</label>
              <input className="input" value={userName} onChange={(e) => setUserName(e.target.value)} />
            </div>
            <div className="field">
              <label>Monthly Take-Home Income (₹)</label>
              <input className="input num" type="number" value={incomeInput} onChange={(e) => setIncomeInput(e.target.value)} />
            </div>
            <div className="field">
              <label>Your UPI ID (for receivable QR & wa.me links)</label>
              <input className="input" placeholder="you@okaxis" value={userUpi} onChange={(e) => setUserUpi(e.target.value)} />
            </div>
            <div className="field">
              <label>Reminder Language (wa.me drafts)</label>
              <select
                className="select"
                value={settings.reminderLanguage}
                onChange={(e) => onUpdateSettings({ reminderLanguage: e.target.value as 'en' | 'hinglish' })}
              >
                <option value="en">English</option>
                <option value="hinglish">Hinglish</option>
              </select>
            </div>
          </div>

          <button
            className="btn btn-primary"
            style={{ alignSelf: 'flex-start' }}
            onClick={async () => {
              await onUpdateSettings({ userName: userName.trim() || 'User', userUpiId: userUpi.trim() });
              await onUpsertIncome({
                id: primaryIncome?.id,
                title: primaryIncome?.title || 'Monthly Salary (Take-Home)',
                amountPaise: rupeesToPaise(incomeInput),
                frequency: 'monthly',
                date: todayISO(),
                payDayOfMonth: 1,
                isActive: true,
              });
              onToast('Preferences & income saved!');
            }}
          >
            Save Preferences
          </button>

          <div className="card-subtle stack-sm">
            <div className="row-between">
              <div className="row-center">
                <Bell size={16} className="text-accent" />
                <span style={{ fontWeight: 600 }}>Browser Reminder Notifications</span>
              </div>
              <button
                className="btn btn-secondary"
                onClick={async () => {
                  const res = await requestBrowserNotificationPermission();
                  await onUpdateSettings({ browserNotificationsEnabled: res === 'granted' });
                  onToast(res === 'granted' ? 'Browser notifications enabled!' : `Notification permission: ${res}`);
                }}
              >
                {settings.browserNotificationsEnabled ? 'Enabled' : 'Enable'}
              </button>
            </div>
          </div>

          <div className="card-subtle stack-sm">
            <div style={{ fontWeight: 600 }}>Dashboard Widgets</div>
            {(
              [
                ['showDtiCard', 'FOIR / DTI Card'],
                ['showHealthScore', 'Personal Wellness Score'],
                ['showLoansOverview', 'Loans Overview'],
                ['showUpcomingPayments', 'Upcoming Loan Payments'],
                ['showQuickBudgets', 'Monthly Budgets'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="row-between" style={{ fontSize: 13 }}>
                <span>{label}</span>
                <button
                  className={`toggle ${settings.dashboardWidgets[key] ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateSettings({
                      dashboardWidgets: {
                        ...settings.dashboardWidgets,
                        [key]: !settings.dashboardWidgets[key],
                      },
                    })
                  }
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            ))}
          </div>

          <div className="card-subtle stack-sm">
            <div style={{ fontWeight: 600 }}>Custom Expense Categories</div>
            <div className="row-wrap">
              <input
                className="input"
                style={{ maxWidth: 220 }}
                placeholder="e.g. Pets or Parents Support"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
              />
              <button
                className="btn btn-secondary"
                onClick={async () => {
                  const cat = newCategory.trim();
                  if (!cat) return;
                  await onUpdateSettings({
                    customCategories: Array.from(new Set([...settings.customCategories, cat])),
                  });
                  setNewCategory('');
                  onToast(`Added category "${cat}"`);
                }}
              >
                Add Category
              </button>
            </div>
            {settings.customCategories.length > 0 && (
              <div className="row-wrap">
                {settings.customCategories.map((c) => (
                  <span key={c} className="pill pill-neutral">{c}</span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmState !== null}
        title={confirmState?.title ?? ''}
        message={confirmState?.message ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        destructive={confirmState?.destructive}
        onConfirm={async () => {
          if (confirmState) await confirmState.action();
        }}
        onCancel={() => setConfirmState(null)}
      />

      {pendingEncrypted && (
        <div className="modal-backdrop" onClick={() => setPendingEncrypted(null)} role="dialog" aria-modal="true">
          <form
            className="modal-panel stack-md"
            style={{ maxWidth: 400 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleUnlockPendingEncrypted}
          >
            <h3>Decrypt Backup</h3>
            <p className="muted">This JSON backup is encrypted. Enter its passphrase to restore.</p>
            <input
              className="input"
              type="password"
              autoFocus
              placeholder="Backup passphrase"
              value={restorePass}
              onChange={(e) => setRestorePass(e.target.value)}
            />
            <div className="grid-2">
              <button type="button" className="btn btn-secondary" onClick={() => setPendingEncrypted(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={!restorePass}>
                Decrypt & Restore
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
