import type { InterestType, Paise } from '../types/finance';

export interface EmiCalculationInput {
  principalPaise: Paise;
  annualRatePct: number;
  tenureMonths: number;
  processingFeePaise?: Paise;
  interestType?: InterestType;
}

export interface AmortizationRow {
  month: number;
  openingBalancePaise: Paise;
  emiPaise: Paise;
  principalPaise: Paise;
  interestPaise: Paise;
  closingBalancePaise: Paise;
}

export interface EmiCalculationResult {
  emiPaise: Paise;
  totalPrincipalPaise: Paise;
  totalInterestPaise: Paise;
  processingFeePaise: Paise;
  totalRepaymentPaise: Paise;
  /** Total out-of-pocket including processing fee */
  totalOutflowPaise: Paise;
  /** Approximate effective annualized percentage rate including processing fee */
  effectiveAprPct: number;
  schedule: AmortizationRow[];
}

export function calculateEMI(input: EmiCalculationInput): EmiCalculationResult {
  const principal = Math.max(0, Math.round(input.principalPaise));
  const tenure = Math.max(1, Math.round(input.tenureMonths));
  const rate = Math.max(0, input.annualRatePct || 0);
  const fee = Math.max(0, Math.round(input.processingFeePaise ?? 0));
  const type: InterestType = rate === 0 ? 'none' : (input.interestType ?? 'reducing');

  const schedule: AmortizationRow[] = [];

  if (principal === 0) {
    return {
      emiPaise: 0,
      totalPrincipalPaise: 0,
      totalInterestPaise: 0,
      processingFeePaise: fee,
      totalRepaymentPaise: 0,
      totalOutflowPaise: fee,
      effectiveAprPct: 0,
      schedule,
    };
  }

  let emiPaise = 0;
  let totalInterestPaise = 0;

  if (type === 'none') {
    emiPaise = Math.round(principal / tenure);
    let balance = principal;
    for (let m = 1; m <= tenure; m++) {
      const pPart = m === tenure ? balance : Math.min(balance, emiPaise);
      const closing = Math.max(0, balance - pPart);
      schedule.push({
        month: m,
        openingBalancePaise: balance,
        emiPaise: pPart,
        principalPaise: pPart,
        interestPaise: 0,
        closingBalancePaise: closing,
      });
      balance = closing;
    }
  } else if (type === 'flat') {
    const years = tenure / 12;
    totalInterestPaise = Math.round(principal * (rate / 100) * years);
    emiPaise = Math.round((principal + totalInterestPaise) / tenure);
    const monthlyInterest = Math.round(totalInterestPaise / tenure);
    let balance = principal;
    let remainingInterest = totalInterestPaise;

    for (let m = 1; m <= tenure; m++) {
      const iPart = m === tenure ? remainingInterest : Math.min(remainingInterest, monthlyInterest);
      const pPart = m === tenure ? balance : Math.max(0, emiPaise - iPart);
      const closing = Math.max(0, balance - pPart);
      schedule.push({
        month: m,
        openingBalancePaise: balance,
        emiPaise: pPart + iPart,
        principalPaise: pPart,
        interestPaise: iPart,
        closingBalancePaise: closing,
      });
      balance = closing;
      remainingInterest = Math.max(0, remainingInterest - iPart);
    }
  } else {
    // Standard reducing balance monthly compounding formula
    const monthlyRate = rate / 12 / 100;
    const factor = Math.pow(1 + monthlyRate, tenure);
    emiPaise = Math.round((principal * monthlyRate * factor) / (factor - 1));
    let balance = principal;

    for (let m = 1; m <= tenure; m++) {
      const iPart = Math.round(balance * monthlyRate);
      const pPart = m === tenure ? balance : Math.max(0, Math.min(balance, emiPaise - iPart));
      const actualEmi = pPart + iPart;
      const closing = Math.max(0, balance - pPart);
      schedule.push({
        month: m,
        openingBalancePaise: balance,
        emiPaise: actualEmi,
        principalPaise: pPart,
        interestPaise: iPart,
        closingBalancePaise: closing,
      });
      totalInterestPaise += iPart;
      balance = closing;
    }
  }

  const totalRepaymentPaise = principal + totalInterestPaise;
  const totalOutflowPaise = totalRepaymentPaise + fee;
  const effectiveAprPct = estimateEffectiveAprPct(principal - fee, emiPaise, tenure);

  return {
    emiPaise,
    totalPrincipalPaise: principal,
    totalInterestPaise,
    processingFeePaise: fee,
    totalRepaymentPaise,
    totalOutflowPaise,
    effectiveAprPct: Math.max(0, Number(effectiveAprPct.toFixed(2))),
    schedule,
  };
}

/**
 * Estimates effective APR via bisection solving PV(r, n, emi) = netDisbursed.
 */
function estimateEffectiveAprPct(netDisbursedPaise: number, emiPaise: number, tenureMonths: number): number {
  if (netDisbursedPaise <= 0 || emiPaise <= 0 || tenureMonths <= 0) return 0;
  if (emiPaise * tenureMonths <= netDisbursedPaise) return 0;

  let lo = 0;
  let hi = 0.2; // 20% per month upper search bound (240% APR)
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    const pv = mid === 0 ? emiPaise * tenureMonths : (emiPaise * (1 - Math.pow(1 + mid, -tenureMonths))) / mid;
    if (pv > netDisbursedPaise) lo = mid;
    else hi = mid;
  }
  return ((lo + hi) / 2) * 12 * 100;
}
