# Sanchi — Local-First Personal Finance & Udhaari PWA

**Sanchi** is a privacy-first, **₹0 recurring cost** personal finance, bank loan, udhaari (Friends & Family), EMI, expense, budget, and smart debt management web app designed to deploy directly on **Netlify Free**.

No backend server, no paid LLM APIs, no SMS OTP charges, and **no WhatsApp Business API** required.

---

## Features Built

- **Home Command Center:** Legal vs. Effective **FOIR / DTI** toggle (with pass-through loan offset explanation), Loans Overview (`Include Interest` toggle), debt-free countdown, Personal Wellness Score snapshot, upcoming loan payments, monthly budgets, favorite contacts, and recently viewed loans.
- **Loans & Udhaari:**
  - Bank Loans with APR, pass-through tagging, prepayment fee notes, immutable repayment log, audit-safe reversal entries, duplicate repayment guard, and loan closure confirmation.
  - Friends & Family unified **Contact Profiles** showing `Total Borrowed`, `Total Repaid`, `Total Lent`, `Total Received`, **`Net Bilateral Position`**, **Mutual Set-Off**, and **PDF Contact Statements**.
  - **Snowball vs. Avalanche** debt repayment simulator with extra monthly surplus slider, interactive payoff chart, payoff order, and explicit assumptions/prepayment warnings.
  - **Interactive EMI Calculator** (reducing balance, flat rate, interest-free, processing fee, effective APR, full amortization table, one-tap Save to Bank Loans).
- **Expenses, Budgets & Smart Insights:**
  - Recurring commitments & daily variable expenses.
  - Rule-based **auto-categorizer** with editable overrides that learn personal merchant rules locally.
  - Month-over-month category comparisons, duplicate transaction alerts, unusual spend flags, recurring pattern detection, budgets, and savings/emergency fund goals.
- **Schedule & Calendar:** 6-month cashflow projection, monthly calendar grid with color-coded commitment dots, Upcoming / Overdue / History timelines, and one-tap **`.ics` calendar alert downloads**.
- **Sanchi Assistant (₹0 Local):** Deterministic natural-language Q&A strictly over your real local records (zero fabrication, zero token cost) with source breakdowns.
- **Zero-Cost Reminders:** Manual **`wa.me`** WhatsApp share drafts (English & Hinglish), **`upi://pay` deep link & QR codes**, `.ics` calendar exports, in-app notification drawer, and optional local browser notifications.
- **Advanced Reports (Client-Side):** Date-range filtered **PDF, CSV, and Excel (`.xlsx`)** exports plus print styles.
- **Security & Reliability:** Integer-paise math (zero float bugs), append-only audit trail, soft deletes, **AES-GCM 256-bit PBKDF2 encrypted JSON backup/restore**, optional local PIN lock, synthetic demo mode, and one-click wipe.
- **UX & PWA:** Dark/Light theme toggle, global search (`Ctrl/Cmd + K`), Quick-Add FAB, custom categories, customizable dashboard widgets, offline Service Worker, and web manifest.

---

## Local Development & Tests

```bash
npm install
npm run dev      # Start local dev server
npx vitest run   # Run financial engine unit tests
npm run build    # Type-check & build production bundle to dist/
```

---

## Deploy to Netlify at ₹0 Cost

This repo ships with [`netlify.toml`](./netlify.toml) pre-configured (build command `npm run build`, publish folder `dist`, SPA redirect rules, strict security headers, and Service Worker caching).

1. Push this `sanchi/` directory to a GitHub repository.
2. Log into **Netlify** → **Add new site** → **Import an existing project**.
3. Select the repository — Netlify automatically detects `netlify.toml`.
4. Click **Deploy site**. No environment variables or credit card required.

*(Alternative quick deploy without GitHub: run `npm run build` and drag-and-drop the `dist/` folder into Netlify Drop.)*

---

## Disclaimers

- **Local-First Data:** All records live inside your browser's IndexedDB on your device. Use **More → Security & Backups → Encrypted Backup** periodically so you never lose records when clearing browser data or switching devices.
- **Wellness Score:** Sanchi's 0–100 Personal Wellness Score is strictly a self-tracking indicator — **not** an official CIBIL/Equifax/Experian credit score.
- **Informational Only:** Debt payoff simulations and assistant responses are mathematical projections from user-entered figures, not SEBI-registered financial advice.
