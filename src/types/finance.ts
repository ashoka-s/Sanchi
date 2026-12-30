/**
 * All monetary amounts in Sanchi are stored as INTEGER PAISE (1 INR = 100 paise)
 * to eliminate IEEE-754 floating-point rounding bugs in financial calculations.
 */
export type Paise = number;

export type LoanKind = 'bank' | 'personal_taken' | 'personal_given';
export type LoanCategory =
  | 'Personal Loan'
  | 'Home Loan'
  | 'Auto Loan'
  | 'Education Loan'
  | 'Credit Card EMI'
  | 'Gold Loan'
  | 'Friends & Family'
  | 'Other';

export type InterestType = 'none' | 'reducing' | 'flat';
export type RepaymentFrequency = 'monthly' | 'biweekly' | 'weekly' | 'quarterly' | 'annual' | 'lump_sum' | 'custom';
export type LoanStatus = 'active' | 'closed' | 'settled';
export type PaymentMethod = 'UPI' | 'Bank Transfer' | 'Cash' | 'Auto-Debit' | 'Card' | 'Set-Off' | 'Other';
export type ExpenseKind = 'recurring' | 'variable';
export type ThemeMode = 'dark' | 'light';
export type ReminderLanguage = 'en' | 'hinglish';

export interface Contact {
  id: string;
  name: string;
  phone?: string;
  upiId?: string;
  email?: string;
  relationship?: string;
  isFavorite: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Loan {
  id: string;
  kind: LoanKind;
  title: string;
  category: LoanCategory;
  /** Lender name for bank loans (e.g., HDFC Bank) */
  lender?: string;
  /** Linked contact ID for personal_taken / personal_given OR pass-through friend */
  contactId?: string;
  /** Principal amount borrowed or lent in paise */
  principalPaise: Paise;
  /** Optional annual interest rate % (e.g., 12.5). Null if unknown or interest-free. */
  annualRatePct: number | null;
  interestType: InterestType;
  /** Total tenure in months (optional for open-ended informal loans) */
  tenureMonths: number | null;
  /** Processing fee in paise */
  processingFeePaise: Paise;
  /** Regular installment amount in paise (optional for lump sum) */
  emiAmountPaise: Paise;
  /** Total scheduled payable/receivable including interest (computed or overridden) */
  totalScheduledPaise: Paise;
  frequency: RepaymentFrequency;
  startDate: string; // YYYY-MM-DD
  nextDueDate: string; // YYYY-MM-DD
  dueDayOfMonth?: number; // 1..31
  status: LoanStatus;
  closedAt?: string | null;
  closureNote?: string;
  /**
   * Pass-through / "On-Behalf" Loan tagging:
   * Marks a bank loan taken for someone else, linking to a personal_given receivable loan.
   */
  isPassThrough?: boolean;
  linkedReceivableLoanId?: string;
  /** Prepayment / foreclosure fee note (e.g. "2% + GST for fixed personal loan") */
  prepaymentFeeNote?: string;
  /** Optional custom reminder days before due date */
  reminderDaysBefore: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  lastViewedAt?: string;
  deletedAt?: string | null;
}

export interface Repayment {
  id: string;
  /** Client-generated idempotency key to protect against duplicate entries */
  idempotencyKey: string;
  loanId: string;
  amountPaise: Paise;
  principalPartPaise?: Paise;
  interestPartPaise?: Paise;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  utrRef?: string;
  note?: string;
  /** True if this record reverses an earlier repayment (immutable audit design) */
  isReversal?: boolean;
  reversesRepaymentId?: string;
  /** Paired ID when created via bilateral Friends & Family set-off */
  setOffPairId?: string;
  createdAt: string;
  deletedAt?: string | null;
}

export interface Expense {
  id: string;
  title: string;
  description?: string;
  amountPaise: Paise;
  kind: ExpenseKind;
  category: string;
  /** True if category was auto-assigned; false once manually confirmed/corrected */
  autoCategorized?: boolean;
  frequency?: RepaymentFrequency;
  date: string; // YYYY-MM-DD (transaction date or last paid date for recurring)
  nextDueDate?: string; // For recurring expenses
  method: PaymentMethod;
  isPaid: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface IncomeSource {
  id: string;
  title: string;
  amountPaise: Paise;
  frequency: 'monthly' | 'biweekly' | 'annual' | 'one_time';
  date: string; // Pay date / start date YYYY-MM-DD
  payDayOfMonth?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Budget {
  id: string;
  category: string; // 'Overall' or specific expense category
  monthlyLimitPaise: Paise;
  alertThresholdPct: number; // default 80
  updatedAt: string;
}

export interface SavingsGoal {
  id: string;
  title: string;
  kind: 'emergency_fund' | 'goal';
  targetPaise: Paise;
  currentPaise: Paise;
  /** Optional target number of months of core obligations for emergency fund */
  targetMonths?: number;
  targetDate?: string; // YYYY-MM-DD
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryRule {
  id: string;
  keyword: string; // Lowercase match token
  category: string;
  isUserDefined: boolean;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  entityType: 'loan' | 'repayment' | 'contact' | 'expense' | 'budget' | 'goal' | 'income' | 'settings' | 'backup';
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'reverse' | 'set_off' | 'close' | 'reopen' | 'export' | 'import' | 'wipe';
  summary: string;
  previousJson?: string;
  nextJson?: string;
  timestamp: string;
}

export interface AppSettings {
  id: 'default';
  userName: string;
  userUpiId?: string;
  currency: 'INR';
  theme: ThemeMode;
  reminderLanguage: ReminderLanguage;
  includeInterestInOverview: boolean;
  excludePassThroughInEffectiveDti: boolean;
  browserNotificationsEnabled: boolean;
  defaultReminderDays: number;
  customCategories: string[];
  dashboardWidgets: {
    showDtiCard: boolean;
    showLoansOverview: boolean;
    showHealthScore: boolean;
    showUpcomingPayments: boolean;
    showQuickBudgets: boolean;
  };
  pinHash?: string | null;
  pinSalt?: string | null;
  isDemoData: boolean;
  onboardingCompleted: boolean;
  lastBackupAt?: string | null;
  updatedAt: string;
}

export interface SanchiExportPayload {
  schemaVersion: 1;
  app: 'Sanchi';
  exportedAt: string;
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

export interface EncryptedBackupEnvelope {
  app: 'Sanchi';
  encrypted: true;
  version: 1;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  exportedAt: string;
}

/** Clean adapter seam for future optional free-tier cloud sync (Option C). */
export interface SyncAdapter {
  readonly name: string;
  isAvailable(): boolean;
  pushSnapshot?(payload: SanchiExportPayload): Promise<void>;
  pullSnapshot?(): Promise<SanchiExportPayload | null>;
}

export type AppTab = 'home' | 'expenses' | 'loans' | 'schedule' | 'more';
