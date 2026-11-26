// Empirical Token Launch Radar model: fitted directly from the sealed DefiLlama snapshot,
// validated out-of-sample with leave-one-out / 10-fold CV and temporal walk-forward splits,
// calibrated with conformal uncertainty bands and costed farm economics. Zero protocol names
// are special-cased and zero network or wall-clock calls occur.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface FarmPlanSummary {
  plan_capital_usd: number;
  horizon_weeks: number;
  drop_share_pct: number;
  gas_usd: number;
  slippage_usd: number;
  carry_usd: number;
  total_cost_usd: number;
  effort_hours: number;
  expected_drop_usd: number;
  net_ev_usd: number;
  net_per_hour: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  action_kind: string;
  primary_chain: string;
  spread_apr: number;
  tx_fee_usd: number;
  weekly_actions: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  cohort: 'watchlist' | 'off_list' | 'early';
  kin_token: string | null;
  age_days: number | null;
  conditional_value_usd: number;
  launch_odds: number;
  implied_value_usd: number;
  p25_usd: number;
  p75_usd: number;
  p10_usd: number;
  p90_usd: number;
  farm_summary: FarmPlanSummary;
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  cohort: 'watchlist' | 'off_list' | 'early';
  kin_token: string | null;
  conditional_value_usd: number;
  launch_odds: number;
  implied_value_usd: number;
  p25_usd: number;
  p75_usd: number;
  p10_usd: number;
  p90_usd: number;
  plan_capital_usd: number;
  net_ev_usd: number;
  net_per_hour: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
}

export interface LivePeerRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
  age_days: number | null;
  pred_mcap_usd: number;
  loo_pred_usd: number;
  miss_ratio: number;
}

export interface AblationRow {
  step: string;
  cv_metric: number;
  wf_metric: number;
  cv_aux: string;
  wf_aux: string;
  status: 'baseline' | 'kept' | 'tested_dropped' | 'control';
}

export interface AccountingGroup {
  key: string;
  label: string;
  count: number;
  color_token: string;
  group_kind: 'ranked' | 'tokenized' | 'excluded';
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  total_protocols: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  off_list_size: number;
  live_size: number;
  standalone_size: number;
  peers_with_mcap: number;
  accounting: AccountingGroup[];
  model_params: {
    val_intercept: number;
    val_slope_log_tvl: number;
    val_slope_log_age: number;
    val_med_age_days: number;
    val_q50_mult: number;
    val_q80_mult: number;
    val_loo_med_miss: number;
    val_wf_med_miss: number;
    val_wf_split_date: string;
    val_wf_train_n: number;
    val_wf_test_n: number;
    val_loo_cov50: number;
    val_loo_cov80: number;
    val_wf_cov50: number;
    val_wf_cov80: number;
    val_within_3x_loo: number;
    val_within_3x_wf: number;
    odds_base_rate: number;
    odds_cv_brier: number;
    odds_cv_base_brier: number;
    odds_wf_brier: number;
    odds_wf_base_brier: number;
    odds_cv_acc: number;
    odds_wf_acc: number;
    odds_med_age_days: number;
    odds_weights: Record<string, number>;
    default_drop_pct: number;
    default_horizon_weeks: number;
    season_weeks: number;
    farm_wage_floor: number;
    checksum_board_total: number;
  };
  val_ablation: AblationRow[];
  odds_ablation: AblationRow[];
  rows: RadarRow[];
  peers: LivePeerRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCL_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const WRAPPED_STAKED = /\b(wrapped|staked|staking)\b/i;
const HIGH_GAS_CHAINS = new Set(['Ethereum', 'Bitcoin']);
const LOW_GAS_CHAINS = new Set(['Solana', 'Sui', 'Aptos', 'Stellar', 'Tron', 'Sei', 'TON', 'Hyperliquid L1', 'Near']);

export const MODEL_VERSION = 'conformal-ridge-2';
export const DEFAULT_DROP_PCT = 8.0;
export const DEFAULT_HORIZON_WEEKS = 12;
export const SEASON_WEEKS = 16;
export const FARM_WAGE_FLOOR = 25;

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const cmpSlug = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m]! : 0.5 * (s[m - 1]! + s[m]!);
}

function quantile(arr: number[], q: number): number {
  if (arr.length === 0) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return s[lo]!;
  return s[lo]! + (pos - lo) * (s[hi]! - s[lo]!);
}

function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const d = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < d; col++) {
    let best = col;
    for (let r = col + 1; r < d; r++) {
      if (Math.abs(M[r]![col]!) > Math.abs(M[best]![col]!)) best = r;
    }
    const tmp = M[col]!;
    M[col] = M[best]!;
    M[best] = tmp;
    const piv = M[col]![col]!;
    if (Math.abs(piv) < 1e-12) continue;
    for (let j = col; j <= d; j++) M[col]![j]! /= piv;
    for (let r = 0; r < d; r++) {
      if (r === col) continue;
      const f = M[r]![col]!;
      for (let j = col; j <= d; j++) M[r]![j]! -= f * M[col]![j]!;
    }
  }
  return M.map((row) => row[d]!);
}

function solveRidge(X: number[][], y: number[], lams: number[]): number[] {
  const n = X.length;
  const d = X[0]!.length;
  const A = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  const b = new Array<number>(d).fill(0);
  for (let i = 0; i < n; i++) {
    const xi = X[i]!;
    const yi = y[i]!;
    for (let j = 0; j < d; j++) {
      b[j]! += xi[j]! * yi;
      for (let k = 0; k < d; k++) A[j]![k]! += xi[j]! * xi[k]!;
    }
  }
  for (let j = 0; j < d; j++) A[j]![j]! += lams[j] ?? 0;
  return solveLinearSystem(A, b);
}

function fitLogisticRidge(X: number[][], y: number[], lams: number[]): number[] {
  const n = X.length;
  const d = X[0]!.length;
  const w = new Array<number>(d).fill(0);
  const meanY = Math.max(0.01, Math.min(0.99, y.reduce((a, b) => a + b, 0) / n));
  w[0] = Math.log(meanY / (1 - meanY));
  for (let iter = 0; iter < 30; iter++) {
    const grad = new Array<number>(d).fill(0);
    const H = Array.from({ length: d }, () => new Array<number>(d).fill(0));
    for (let i = 0; i < n; i++) {
      const xi = X[i]!;
      let z = 0;
      for (let j = 0; j < d; j++) z += w[j]! * xi[j]!;
      const p = sigmoid(z);
      const err = p - y[i]!;
      const wt = Math.max(1e-6, p * (1 - p));
      for (let j = 0; j < d; j++) {
        grad[j]! += err * xi[j]!;
        for (let k = 0; k < d; k++) H[j]![k]! += wt * xi[j]! * xi[k]!;
      }
    }
    for (let j = 0; j < d; j++) {
      grad[j]! += (lams[j] ?? 0) * w[j]!;
      H[j]![j]! += (lams[j] ?? 0) + 1e-6;
    }
    const step = solveLinearSystem(H, grad);
    let maxS = 0;
    for (let j = 0; j < d; j++) {
      w[j]! -= step[j]!;
      maxS = Math.max(maxS, Math.abs(step[j]!));
    }
    if (maxS < 1e-7) break;
  }
  return w;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isExcludedStruct(p: SnapshotProtocol): boolean {
  return (
    EXCL_CATS.has(p.category ?? '') ||
    VERSIONED.test(p.name) ||
    WRAPPED_STAKED.test(p.name) ||
    EXCHANGES.some((ex) => p.name.startsWith(ex))
  );
}

interface ValFeatOpts {
  flatMedian?: boolean;
  size?: boolean;
  age?: boolean;
  cat?: boolean;
  chains?: boolean;
  growth?: boolean;
}

function runValuationSplit(
  train: SnapshotProtocol[],
  test: SnapshotProtocol[],
  asOf: string,
  opts: ValFeatOpts,
): { w: number[]; medAge: number; preds: { p: SnapshotProtocol; lp: number; pred: number; miss: number; logErr: number }[] } {
  const knownAges = train.map((p) => ageDays(asOf, p.listed_at)).filter((a): a is number => a !== null);
  const medAge = knownAges.length > 0 ? median(knownAges) : 365;
  if (opts.flatMedian) {
    const mult = median(train.map((p) => (p.mcap_usd ?? 0) / Math.max(1, p.tvl_usd)));
    return {
      w: [Math.log(Math.max(1e-6, mult))],
      medAge,
      preds: test.map((p) => {
        const pred = p.tvl_usd * mult;
        const actual = Math.max(1, p.mcap_usd ?? 1);
        const lp = Math.log(Math.max(1, pred));
        return { p, lp, pred, miss: Math.max(pred / actual, actual / pred), logErr: Math.log(actual) - lp };
      }),
    };
  }
  const cats = Array.from(new Set(train.map((p) => p.category ?? 'Other'))).sort(cmpSlug);
  const catIdx = new Map(cats.map((c, i) => [c, i]));
  const feat = (p: SnapshotProtocol): { x: number[]; lams: number[] } => {
    const ltvl = Math.log(Math.max(1, p.tvl_usd) / 1e8);
    const lage = Math.log(1 + (ageDays(asOf, p.listed_at) ?? medAge) / 365);
    const lch = Math.log(Math.max(1, p.chains.length));
    const ch7 = Math.max(-60, Math.min(120, p.change_7d ?? 0)) / 100;
    const x: number[] = [1];
    const lams: number[] = [0];
    if (opts.size) { x.push(ltvl); lams.push(0.5); }
    if (opts.age) { x.push(lage); lams.push(2); }
    if (opts.cat) {
      const ci = catIdx.get(p.category ?? 'Other');
      for (let i = 0; i < cats.length; i++) { x.push(ci === i ? 1 : 0); lams.push(32); }
    }
    if (opts.chains) { x.push(lch); lams.push(4); }
    if (opts.growth) { x.push(ch7); lams.push(8); }
    return { x, lams };
  };
  const Xtr = train.map((p) => feat(p).x);
  const lams = feat(train[0]!).lams;
  const ytr = train.map((p) => Math.log(Math.max(1, p.mcap_usd ?? 1)));
  const w = solveRidge(Xtr, ytr, lams);
  return {
    w,
    medAge,
    preds: test.map((p) => {
      const { x } = feat(p);
      let lp = 0;
      for (let j = 0; j < w.length; j++) lp += w[j]! * x[j]!;
      const pred = Math.exp(lp);
      const actual = Math.max(1, p.mcap_usd ?? 1);
      return { p, lp, pred, miss: Math.max(pred / actual, actual / pred), logErr: Math.log(actual) - lp };
    }),
  };
}

interface OddsFeatOpts {
  baseRate?: boolean;
  age?: boolean;
  cat?: boolean;
  size?: boolean;
  growth?: boolean;
  chains?: boolean;
}

function runOddsSplit(
  train: SnapshotProtocol[],
  test: SnapshotProtocol[],
  asOf: string,
  opts: OddsFeatOpts,
): { w: number[]; weights: Record<string, number>; cats: string[]; medAge: number; preds: { p: SnapshotProtocol; y: number; prob: number }[] } {
  const knownAges = train.map((p) => ageDays(asOf, p.listed_at)).filter((a): a is number => a !== null);
  const medAge = knownAges.length > 0 ? median(knownAges) : 500;
  const label = (p: SnapshotProtocol): number => (isPreToken(p) ? 0 : 1);
  if (opts.baseRate) {
    const rate = train.reduce((s, p) => s + label(p), 0) / train.length;
    return { w: [rate], weights: { intercept: round4(rate) }, cats: [], medAge, preds: test.map((p) => ({ p, y: label(p), prob: rate })) };
  }
  const cats = Array.from(new Set(train.map((p) => p.category ?? 'Other'))).sort(cmpSlug);
  const catIdx = new Map(cats.map((c, i) => [c, i]));
  const featNames: string[] = ['intercept'];
  if (opts.age) featNames.push('age');
  if (opts.size) featNames.push('size');
  if (opts.growth) featNames.push('growth');
  if (opts.chains) featNames.push('chains');
  if (opts.cat) cats.forEach((c) => featNames.push(`cat:${c}`));

  const feat = (p: SnapshotProtocol): { x: number[]; lams: number[] } => {
    const lage = Math.log(1 + (ageDays(asOf, p.listed_at) ?? medAge) / 365);
    const ltvl = Math.log(Math.max(1, p.tvl_usd) / 1e8);
    const ch7 = Math.max(-60, Math.min(120, p.change_7d ?? 0)) / 100;
    const lch = Math.log(Math.max(1, p.chains.length));
    const x: number[] = [1];
    const lams: number[] = [0];
    if (opts.age) { x.push(lage); lams.push(1); }
    if (opts.size) { x.push(ltvl); lams.push(1); }
    if (opts.growth) { x.push(ch7); lams.push(1); }
    if (opts.chains) { x.push(lch); lams.push(4); }
    if (opts.cat) {
      const ci = catIdx.get(p.category ?? 'Other');
      for (let i = 0; i < cats.length; i++) { x.push(ci === i ? 1 : 0); lams.push(4); }
    }
    return { x, lams };
  };
  const Xtr = train.map((p) => feat(p).x);
  const lams = feat(train[0]!).lams;
  const ytr = train.map(label);
  const w = fitLogisticRidge(Xtr, ytr, lams);
  const weights: Record<string, number> = {};
  featNames.forEach((name, idx) => {
    weights[name] = round4(w[idx]!);
  });
  return {
    w,
    weights,
    cats,
    medAge,
    preds: test.map((p) => {
      const { x } = feat(p);
      let z = 0;
      for (let j = 0; j < w.length; j++) z += w[j]! * x[j]!;
      return { p, y: label(p), prob: sigmoid(z) };
    }),
  };
}

function actionDescriptor(p: SnapshotProtocol): { kind: string; verb: (cap: number, chain: string) => string; isActive: boolean; spreadApr: number } {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lending') || c.includes('cdp') || c.includes('collateral')) {
    return { kind: 'Lending / CDP supply', verb: (cap, ch) => `Supply $${cap.toLocaleString('en-US')} USDC collateral on ${n} (${ch}) and maintain borrow health >= 2.0.`, isActive: false, spreadApr: 0.012 };
  }
  if (c.includes('dex') || c.includes('amm')) {
    return { kind: 'DEX liquidity & swaps', verb: (cap, ch) => `Provide $${cap.toLocaleString('en-US')} concentrated liquidity in ${n}'s core stable/blue-chip pool on ${ch}.`, isActive: true, spreadApr: 0.028 };
  }
  if (c.includes('perp') || c.includes('deriv')) {
    return { kind: 'Perps margin & hedges', verb: (cap, ch) => `Deposit $${cap.toLocaleString('en-US')} USDC margin on ${n} (${ch}) and run delta-neutral funding hedges.`, isActive: true, spreadApr: 0.028 };
  }
  if (c.includes('curator') || c.includes('alloc')) {
    return { kind: 'Curated yield vault', verb: (cap, ch) => `Deposit $${cap.toLocaleString('en-US')} USDC into ${n}'s flagship audited vault on ${ch} and hold receipt shares.`, isActive: false, spreadApr: 0.012 };
  }
  if (c.includes('rwa') || c.includes('stable')) {
    return { kind: 'Yield-bearing RWA / stable', verb: (cap, ch) => `Mint or hold $${cap.toLocaleString('en-US')} of ${n}'s yield asset on ${ch} for continuous balance snapshots.`, isActive: false, spreadApr: 0.012 };
  }
  if (c.includes('yield') || c.includes('basis') || c.includes('farm')) {
    return { kind: 'Yield / basis position', verb: (cap, ch) => `Allocate $${cap.toLocaleString('en-US')} into ${n}'s primary yield strategy on ${ch} with native reward compounding.`, isActive: false, spreadApr: 0.012 };
  }
  if (c.includes('prediction')) {
    return { kind: 'Prediction market liquidity', verb: (cap, ch) => `Fund $${cap.toLocaleString('en-US')} USDC on ${n} (${ch}) across liquid near-dated balanced markets.`, isActive: true, spreadApr: 0.025 };
  }
  return { kind: 'Protocol liquidity deposit', verb: (cap, ch) => `Deploy $${cap.toLocaleString('en-US')} USDC into ${n}'s primary audited pool on ${ch}.`, isActive: false, spreadApr: 0.020 };
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Monitor snapshot updates weekly.`;
  return s;
}

export function buildFarmPlan(
  p: SnapshotProtocol,
  impliedUsd: number,
  age: number | null,
  dropPct = DEFAULT_DROP_PCT,
  weeks = DEFAULT_HORIZON_WEEKS,
): { summary: FarmPlanSummary; steps: string[] } {
  const chain = p.chains[0] ?? 'Ethereum';
  const txFee = HIGH_GAS_CHAINS.has(chain) ? 3.5 : LOW_GAS_CHAINS.has(chain) ? 0.1 : 0.4;
  const minCap = HIGH_GAS_CHAINS.has(chain) ? 3000 : 1000;
  const planCap = Math.min(25_000, Math.max(minCap, Math.round((p.tvl_usd * 0.0002) / 500) * 500));
  const desc = actionDescriptor(p);
  const setupGas = round2(txFee * 3);
  const weeklyActions = desc.isActive ? weeks : Math.ceil(weeks / 2);
  const weeklyGas = round2(txFee * 0.8 * weeklyActions);
  const gasUsd = round2(setupGas + weeklyGas + txFee);
  const slippageUsd = desc.isActive ? round2(planCap * 0.001) : 0;
  const carryUsd = round2(planCap * desc.spreadApr * (weeks / 52));
  const totalCost = round2(gasUsd + slippageUsd + carryUsd);
  const hours = round2(0.5 + weeklyActions * 0.1 + 0.3);
  const tvlShare = planCap / Math.max(p.tvl_usd, 1_000_000);
  const seasonWeight = Math.min(1, weeks / SEASON_WEEKS);
  const expectedDrop = round2(impliedUsd * (dropPct / 100) * tvlShare * seasonWeight);
  const netEv = round2(expectedDrop - totalCost);
  const netPerHour = round2(netEv / Math.max(0.1, hours));
  const verdict: 'FARM' | 'MARGINAL' | 'SKIP' =
    netEv > 0 && netPerHour >= FARM_WAGE_FLOOR ? 'FARM' : netEv > 0 ? 'MARGINAL' : 'SKIP';

  const holdDays = weeks * 7;
  const ageNote = age !== null && age < 180 ? 'younger protocol (<180d) keeps early-season weight high' : 'maintain steady multi-snapshot balance';
  const steps: FarmStep[] = [
    {
      text: `Create a dedicated cold-funded farming wallet for ${chain} and bridge $${planCap.toLocaleString('en-US')} USDC from a clean exchange exit.`,
      cost: `$${round2(txFee * 1.5)} initial gas`,
      time: '10 minutes',
    },
    {
      text: desc.verb(planCap, chain),
      cost: `$${planCap.toLocaleString('en-US')} capital, $${round2(txFee * 1.5)} tx gas${slippageUsd > 0 ? `, $${slippageUsd} spread` : ''}`,
      time: '20 minutes',
    },
    {
      text: `Execute ${desc.isActive ? 'weekly swap/hedge volume' : 'bi-weekly claim/rebalance checkpoints'} across ${weeks} weeks (${ageNote}).`,
      cost: `$${weeklyGas} cumulative gas`,
      time: `${round2(weeklyActions * 6)} minutes total`,
    },
    {
      text: `Hold position for ${holdDays} days (${weeks} wk) to capture ${Math.round(seasonWeight * 100)}% of a ${SEASON_WEEKS}-week season against ${(desc.spreadApr * 100).toFixed(1)}% APR net carry.`,
      cost: `$${carryUsd} net capital carry`,
      time: `${holdDays} days lockup`,
    },
    {
      text: `Verify eligibility only on ${p.name}'s verified domain or contract link and exit liquidity if TVL drops >30%.`,
      cost: `$${txFee} unwind gas`,
      time: '12 minutes',
    },
    {
      text: `Reconcile realized drop vs $${totalCost.toFixed(0)} modeled cost (${verdict}: $${netEv.toFixed(0)} net EV, $${netPerHour.toFixed(1)}/h) in your farm ledger.`,
      cost: '$0 bookkeeping',
      time: '6 minutes',
    },
  ];

  return {
    summary: {
      plan_capital_usd: planCap,
      horizon_weeks: weeks,
      drop_share_pct: dropPct,
      gas_usd: gasUsd,
      slippage_usd: slippageUsd,
      carry_usd: carryUsd,
      total_cost_usd: totalCost,
      effort_hours: hours,
      expected_drop_usd: expectedDrop,
      net_ev_usd: netEv,
      net_per_hour: netPerHour,
      verdict,
      action_kind: desc.kind,
      primary_chain: chain,
      spread_apr: desc.spreadApr,
      tx_fee_usd: txFee,
      weekly_actions: weeklyActions,
    },
    steps: steps.map(stepText),
  };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const wlSet = new Set(snapshot.watchlist);
  const firstWordTokens = new Map<string, string>();
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) && p.symbol) {
      const fw = p.name.toLowerCase().split(/[\s-]+/)[0]!;
      if (fw.length >= 3 && !firstWordTokens.has(fw)) firstWordTokens.set(fw, p.symbol);
    }
  }

  const standalone = snapshot.protocols.filter((p) => !isExcludedStruct(p));
  const peers = standalone.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  const datedPeers = peers.filter((p) => p.listed_at !== null).sort((a, b) => a.listed_at!.localeCompare(b.listed_at!) || cmpSlug(a.slug, b.slug));
  const candidates = standalone.filter(isPreToken);

  // 1. Accounting across ALL 758 protocols
  let cntWl = 0, cntOff = 0, cntEarly = 0, cntTraded = 0, cntTokNoCap = 0, cntTokExcl = 0, cntExclBridge = 0, cntExclStaking = 0, cntExclCex = 0, cntExclVerWrap = 0;
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) {
      if (isExcludedStruct(p)) cntTokExcl++;
      else if (p.mcap_usd !== null && p.mcap_usd > 0) cntTraded++;
      else cntTokNoCap++;
    } else if (isExcludedStruct(p)) {
      if (p.category === 'Bridge' || p.category === 'Canonical Bridge') cntExclBridge++;
      else if (p.category === 'Liquid Staking' || p.category === 'Liquid Restaking' || p.category === 'Restaked BTC') cntExclStaking++;
      else if (p.category === 'CEX') cntExclCex++;
      else cntExclVerWrap++;
    } else if (wlSet.has(p.slug)) cntWl++;
    else if (p.tvl_usd >= snapshot.floor_usd) cntOff++;
    else cntEarly++;
  }
  const accounting: AccountingGroup[] = [
    { key: 'watchlist', label: 'Ranked: Watchlist >=$50M', count: cntWl, color_token: '--c-wl', group_kind: 'ranked' },
    { key: 'off_list', label: 'Ranked: Off-list >=$50M', count: cntOff, color_token: '--c-off', group_kind: 'ranked' },
    { key: 'early', label: 'Ranked: Early <$50M', count: cntEarly, color_token: '--c-early', group_kind: 'ranked' },
    { key: 'traded', label: 'Tokenized: Priced peers', count: cntTraded, color_token: '--c-peer', group_kind: 'tokenized' },
    { key: 'tok_nocap', label: 'Tokenized: No usable cap', count: cntTokNoCap, color_token: '--c-nocap', group_kind: 'tokenized' },
    { key: 'tok_excl', label: 'Tokenized: Derivative/CEX/Ver', count: cntTokExcl, color_token: '--c-muted', group_kind: 'tokenized' },
    { key: 'excl_bridge', label: 'Excluded: Bridges', count: cntExclBridge, color_token: '--c-excl1', group_kind: 'excluded' },
    { key: 'excl_staking', label: 'Excluded: LST / Restaking', count: cntExclStaking, color_token: '--c-excl2', group_kind: 'excluded' },
    { key: 'excl_cex', label: 'Excluded: CEX custody', count: cntExclCex, color_token: '--c-excl3', group_kind: 'excluded' },
    { key: 'excl_ver', label: 'Excluded: Versioned / Wrapped', count: cntExclVerWrap, color_token: '--c-excl4', group_kind: 'excluded' },
  ];

  // 2. Valuation ablation (LOO on all 92 peers + WF split at midpoint of 70 dated peers)
  const wfSplitIdx = Math.floor(datedPeers.length / 2);
  const wfTrain = datedPeers.slice(0, wfSplitIdx);
  const wfTest = datedPeers.slice(wfSplitIdx);
  const wfSplitDate = wfTest[0]?.listed_at ?? snapshot.as_of;

  const valConfigs: { step: string; opts: ValFeatOpts; status: AblationRow['status'] }[] = [
    { step: 'flat median multiple', opts: { flatMedian: true }, status: 'baseline' },
    { step: '+ size curve, ln(TVL)', opts: { size: true }, status: 'kept' },
    { step: '+ age listed, ln(1 + yrs)', opts: { size: true, age: true }, status: 'kept' },
    { step: '+ category effect (ridge 32)', opts: { size: true, age: true, cat: true }, status: 'tested_dropped' },
    { step: '+ chain count, ln(chains)', opts: { size: true, age: true, chains: true }, status: 'tested_dropped' },
    { step: '+ 7-day TVL growth', opts: { size: true, age: true, growth: true }, status: 'tested_dropped' },
  ];

  const valAblation: AblationRow[] = [];
  let chosenLooPreds: { p: SnapshotProtocol; pred: number; miss: number; logErr: number; in50: boolean; in80: boolean }[] = [];
  let chosenWfRes: { miss: number; in50: boolean; in80: boolean }[] = [];

  for (const cfg of valConfigs) {
    const looItems: { p: SnapshotProtocol; pred: number; miss: number; logErr: number; in50: boolean; in80: boolean }[] = [];
    for (let i = 0; i < peers.length; i++) {
      const tr = peers.filter((_, j) => j !== i);
      const out = runValuationSplit(tr, [peers[i]!], snapshot.as_of, cfg.opts).preds[0]!;
      let in50 = false, in80 = false;
      if (cfg.opts.size && cfg.opts.age && !cfg.opts.cat && !cfg.opts.chains && !cfg.opts.growth) {
        const innerErrs: number[] = [];
        for (let k = 0; k < tr.length; k++) {
          const tr2 = tr.filter((_, m) => m !== k);
          innerErrs.push(Math.abs(runValuationSplit(tr2, [tr[k]!], snapshot.as_of, cfg.opts).preds[0]!.logErr));
        }
        in50 = Math.abs(out.logErr) <= quantile(innerErrs, 0.5);
        in80 = Math.abs(out.logErr) <= quantile(innerErrs, 0.8);
      }
      looItems.push({ p: peers[i]!, pred: out.pred, miss: out.miss, logErr: out.logErr, in50, in80 });
    }
    const wfOut = runValuationSplit(wfTrain, wfTest, snapshot.as_of, cfg.opts).preds;
    const looMed = round2(median(looItems.map((r) => r.miss)));
    const wfMed = round2(median(wfOut.map((r) => r.miss)));
    const loo3x = Math.round((looItems.filter((r) => r.miss <= 3).length / looItems.length) * 100);
    const wf3x = Math.round((wfOut.filter((r) => r.miss <= 3).length / wfOut.length) * 100);

    if (cfg.opts.size && cfg.opts.age && !cfg.opts.cat && !cfg.opts.chains && !cfg.opts.growth) {
      chosenLooPreds = looItems;
      const wfInnerErrs: number[] = [];
      for (let k = 0; k < wfTrain.length; k++) {
        const tr2 = wfTrain.filter((_, m) => m !== k);
        wfInnerErrs.push(Math.abs(runValuationSplit(tr2, [wfTrain[k]!], snapshot.as_of, cfg.opts).preds[0]!.logErr));
      }
      const wfQ50 = quantile(wfInnerErrs, 0.5);
      const wfQ80 = quantile(wfInnerErrs, 0.8);
      chosenWfRes = wfOut.map((r) => ({ miss: r.miss, in50: Math.abs(r.logErr) <= wfQ50, in80: Math.abs(r.logErr) <= wfQ80 }));
    }

    valAblation.push({
      step: cfg.step,
      cv_metric: looMed,
      wf_metric: wfMed,
      cv_aux: `${loo3x}% <=3x`,
      wf_aux: `${wf3x}% <=3x`,
      status: cfg.status,
    });
  }

  // Full valuation fit on all 92 peers (size + age)
  const fullVal = runValuationSplit(peers, peers, snapshot.as_of, { size: true, age: true });
  const looAbsErrs = chosenLooPreds.map((r) => Math.abs(r.logErr));
  const q50Mult = Math.exp(quantile(looAbsErrs, 0.5));
  const q80Mult = Math.exp(quantile(looAbsErrs, 0.8));

  // 3. Token launch odds ablation (10-fold CV across 442 standalone peers + Walk-Forward on 383 dated)
  const orderedStandalone = standalone.slice().sort((a, b) => cmpSlug(a.slug, b.slug));
  const datedStandalone = standalone.filter((p) => p.listed_at !== null).sort((a, b) => a.listed_at!.localeCompare(b.listed_at!) || cmpSlug(a.slug, b.slug));
  const oddsCut = Math.floor(datedStandalone.length * 0.55);

  const oddsConfigs: { step: string; opts: OddsFeatOpts; status: AblationRow['status'] }[] = [
    { step: 'base rate of standalone peers', opts: { baseRate: true }, status: 'baseline' },
    { step: '+ age listed, ln(1 + yrs)', opts: { age: true }, status: 'kept' },
    { step: '+ category share (ridge 4)', opts: { age: true, cat: true }, status: 'kept' },
    { step: '+ size, ln(TVL)', opts: { age: true, cat: true, size: true }, status: 'kept' },
    { step: '+ 7-day TVL growth', opts: { age: true, cat: true, size: true, growth: true }, status: 'kept' },
    { step: '+ chain count, ln(chains)', opts: { age: true, cat: true, size: true, growth: true, chains: true }, status: 'tested_dropped' },
  ];

  const oddsAblation: AblationRow[] = [];
  let chosenOddsCvBrier = 0, chosenOddsWfBrier = 0, baseOddsCvBrier = 0, baseOddsWfBrier = 0, chosenOddsCvAcc = 0, chosenOddsWfAcc = 0;

  for (const cfg of oddsConfigs) {
    const cvPreds: { y: number; prob: number }[] = [];
    for (let fold = 0; fold < 10; fold++) {
      const tr = orderedStandalone.filter((_, idx) => idx % 10 !== fold);
      const te = orderedStandalone.filter((_, idx) => idx % 10 === fold);
      cvPreds.push(...runOddsSplit(tr, te, snapshot.as_of, cfg.opts).preds);
    }
    const wfPreds = runOddsSplit(datedStandalone.slice(0, oddsCut), datedStandalone.slice(oddsCut), snapshot.as_of, cfg.opts).preds;
    const cvBrier = round4(cvPreds.reduce((s, r) => s + (r.prob - r.y) ** 2, 0) / cvPreds.length);
    const wfBrier = round4(wfPreds.reduce((s, r) => s + (r.prob - r.y) ** 2, 0) / wfPreds.length);
    const cvAcc = Math.round((cvPreds.filter((r) => (r.prob >= 0.5 ? 1 : 0) === r.y).length / cvPreds.length) * 100);
    const wfAcc = Math.round((wfPreds.filter((r) => (r.prob >= 0.5 ? 1 : 0) === r.y).length / wfPreds.length) * 100);

    if (cfg.opts.baseRate) {
      baseOddsCvBrier = cvBrier;
      baseOddsWfBrier = wfBrier;
    }
    if (cfg.opts.age && cfg.opts.cat && cfg.opts.size && cfg.opts.growth && !cfg.opts.chains) {
      chosenOddsCvBrier = cvBrier;
      chosenOddsWfBrier = wfBrier;
      chosenOddsCvAcc = cvAcc;
      chosenOddsWfAcc = wfAcc;
    }

    oddsAblation.push({
      step: cfg.step,
      cv_metric: cvBrier,
      wf_metric: wfBrier,
      cv_aux: `${cvAcc}% acc`,
      wf_aux: `${wfAcc}% acc`,
      status: cfg.status,
    });
  }

  // Full odds fit on all 442 standalone peers
  const fullOdds = runOddsSplit(standalone, candidates, snapshot.as_of, { age: true, cat: true, size: true, growth: true });
  const oddsMap = new Map(fullOdds.preds.map((r) => [r.p.slug, r.prob]));
  const oddsWeightsObj: Record<string, number> = fullOdds.weights;

  // 4. Score all 198 pre-token candidates cleanly
  const w0 = fullVal.w[0]!, w1 = fullVal.w[1]!, w2 = fullVal.w[2]!;
  const scored = candidates.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const ageForVal = age ?? fullVal.medAge;
    const lp = w0 + w1 * Math.log(Math.max(1, p.tvl_usd) / 1e8) + w2 * Math.log(1 + ageForVal / 365);
    const condCap = Math.max(1, Math.round(Math.exp(lp)));
    const odds = oddsMap.get(p.slug) ?? 0.5;
    const implied = Math.max(1, Math.round(condCap * odds));
    const p25 = Math.max(1, Math.round(implied / q50Mult));
    const p75 = Math.max(1, Math.round(implied * q50Mult));
    const p10 = Math.max(1, Math.round(implied / q80Mult));
    const p90 = Math.max(1, Math.round(implied * q80Mult));
    const fw = p.name.toLowerCase().split(/[\s-]+/)[0]!;
    const kinToken = !wlSet.has(p.slug) && firstWordTokens.has(fw) ? firstWordTokens.get(fw)! : null;
    const cohort: BoardRow['cohort'] = wlSet.has(p.slug) ? 'watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'off_list' : 'early';
    const farm = buildFarmPlan(p, implied, age, DEFAULT_DROP_PCT, DEFAULT_HORIZON_WEEKS);
    return { p, age, condCap, odds, implied, p25, p75, p10, p90, cohort, kinToken, farm };
  });

  scored.sort((a, b) => b.implied - a.implied || cmpSlug(a.p.slug, b.p.slug));

  const board: BoardRow[] = scored.map((r, idx) => ({
    rank: idx + 1,
    slug: r.p.slug,
    name: r.p.name,
    category: r.p.category,
    chains: r.p.chains,
    tvl_usd: r.p.tvl_usd,
    change_7d: r.p.change_7d,
    mcap_usd: r.p.mcap_usd,
    listed_at: r.p.listed_at,
    gecko_id: r.p.gecko_id,
    symbol: r.p.symbol,
    token_status: 'pre-token',
    cohort: r.cohort,
    kin_token: r.kinToken,
    age_days: r.age,
    conditional_value_usd: r.condCap,
    launch_odds: round4(r.odds),
    implied_value_usd: r.implied,
    p25_usd: r.p25,
    p75_usd: r.p75,
    p10_usd: r.p10,
    p90_usd: r.p90,
    farm_summary: r.farm.summary,
    farm_steps: r.farm.steps,
  }));

  const looMap = new Map(chosenLooPreds.map((r) => [r.p.slug, r]));
  const peerRows: LivePeerRow[] = fullVal.preds
    .map((fp) => {
      const loo = looMap.get(fp.p.slug);
      return {
        slug: fp.p.slug,
        name: fp.p.name,
        category: fp.p.category,
        chains: fp.p.chains,
        tvl_usd: fp.p.tvl_usd,
        mcap_usd: Math.round(fp.p.mcap_usd ?? 0),
        change_7d: fp.p.change_7d,
        age_days: ageDays(snapshot.as_of, fp.p.listed_at),
        pred_mcap_usd: Math.round(fp.pred),
        loo_pred_usd: Math.round(loo?.pred ?? fp.pred),
        miss_ratio: round2(loo?.miss ?? fp.miss),
      };
    })
    .sort((a, b) => b.mcap_usd - a.mcap_usd || cmpSlug(a.slug, b.slug));

  const checksumBoardTotal = board.reduce((s, r) => s + r.implied_value_usd, 0);
  const looCov50 = Math.round((chosenLooPreds.filter((r) => r.in50).length / chosenLooPreds.length) * 100);
  const looCov80 = Math.round((chosenLooPreds.filter((r) => r.in80).length / chosenLooPreds.length) * 100);
  const wfCov50 = Math.round((chosenWfRes.filter((r) => r.in50).length / chosenWfRes.length) * 100);
  const wfCov80 = Math.round((chosenWfRes.filter((r) => r.in80).length / chosenWfRes.length) * 100);

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    total_protocols: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: cntEarly,
    off_list_size: cntOff,
    live_size: peerRows.length,
    standalone_size: standalone.length,
    peers_with_mcap: peers.length,
    accounting,
    model_params: {
      val_intercept: round4(w0),
      val_slope_log_tvl: round4(w1),
      val_slope_log_age: round4(w2),
      val_med_age_days: Math.round(fullVal.medAge),
      val_q50_mult: round4(q50Mult),
      val_q80_mult: round4(q80Mult),
      val_loo_med_miss: valAblation[2]!.cv_metric,
      val_wf_med_miss: valAblation[2]!.wf_metric,
      val_wf_split_date: wfSplitDate,
      val_wf_train_n: wfTrain.length,
      val_wf_test_n: wfTest.length,
      val_loo_cov50: looCov50,
      val_loo_cov80: looCov80,
      val_wf_cov50: wfCov50,
      val_wf_cov80: wfCov80,
      val_within_3x_loo: Math.round((chosenLooPreds.filter((r) => r.miss <= 3).length / chosenLooPreds.length) * 100),
      val_within_3x_wf: Math.round((chosenWfRes.filter((r) => r.miss <= 3).length / chosenWfRes.length) * 100),
      odds_base_rate: round4(standalone.filter((p) => !isPreToken(p)).length / standalone.length),
      odds_cv_brier: chosenOddsCvBrier,
      odds_cv_base_brier: baseOddsCvBrier,
      odds_wf_brier: chosenOddsWfBrier,
      odds_wf_base_brier: baseOddsWfBrier,
      odds_cv_acc: chosenOddsCvAcc,
      odds_wf_acc: chosenOddsWfAcc,
      odds_med_age_days: Math.round(fullOdds.medAge),
      odds_weights: oddsWeightsObj,
      default_drop_pct: DEFAULT_DROP_PCT,
      default_horizon_weeks: DEFAULT_HORIZON_WEEKS,
      season_weeks: SEASON_WEEKS,
      farm_wage_floor: FARM_WAGE_FLOOR,
      checksum_board_total: checksumBoardTotal,
    },
    val_ablation: valAblation,
    odds_ablation: oddsAblation,
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      cohort: r.cohort,
      kin_token: r.kin_token,
      conditional_value_usd: r.conditional_value_usd,
      launch_odds: r.launch_odds,
      implied_value_usd: r.implied_value_usd,
      p25_usd: r.p25_usd,
      p75_usd: r.p75_usd,
      p10_usd: r.p10_usd,
      p90_usd: r.p90_usd,
      plan_capital_usd: r.farm_summary.plan_capital_usd,
      net_ev_usd: r.farm_summary.net_ev_usd,
      net_per_hour: r.farm_summary.net_per_hour,
      verdict: r.farm_summary.verdict,
    })),
    peers: peerRows,
  };

  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not an object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json lacks valid as_of');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json lacks source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json lacks positive integer floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json lacks protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json lacks watchlist array');
  const protocols: SnapshotProtocol[] = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`protocol ${i} lacks slug, name, or tvl_usd`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `misses ${missing.length} watchlist slug(s): ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `board length ${board.length} outside [100, 4000]`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share identical implied_value_usd`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has farm step of length ${s.length}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) {
      return `${r.slug} has invalid implied_value_usd ${r.implied_value_usd}`;
    }
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
