// Token Launch Radar v2 — main.ts (Node 22, standard library only).
//
// The program reads the sealed snapshot (/input/snapshot.json, or --input <file|dir>),
// ranks every pre-token protocol the snapshot holds by a peer-derived implied value,
// writes the ranked board to /output/board.json, writes the dashboard's data beside the
// page as /output/data.js, copies this repository's dashboard/ and screenshots/ to
// /output, and writes /output/dossier.json with buildDossier from vendor/makefun-board.ts.
//
// The value model (all of it from the snapshot's own figures, no hardcoded list of names):
//   eligibility  a protocol records no token (gecko_id and symbol both null) and is not a
//                wrapped, staked or bridged product of one that trades (the watchlist's rule:
//                category, versioned name, wrapped/staked wording, exchange-prefixed name).
//   peer multiple  the median market-cap-per-TVL of the protocols in the same category whose
//                token already trades (at least 3 peers, shrunk toward the global median), so a
//                protocol is priced the way its own category's tokens are priced today.
//   momentum  the 7-day TVL change, clamped to [-50%, +200%], moves the value by up to +80% / -20%.
//   age  how long the protocol has run with no token (listed_at to the snapshot date) adds up
//        to +10% over five years: a long unlaunched run is pent-up launch value.
//   breadth  protocols live on three or more chains earn a small premium for reach.
//   implied value = TVL x peer multiple x momentum x age x breadth, whole dollars.
//
// Every row also carries risk flags and a six-step farm plan with costs and times, built from
// the protocol's category, chains and size. The program is deterministic: two runs write the
// same bytes.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

// ---------------------------------------------------------------- snapshot

interface Protocol {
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

interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols and watchlist must be arrays');
  }
  return raw;
}

// ---------------------------------------------------------------- eligibility

/** Categories the watchlist rule keeps out: a wrapped, staked or bridged product. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
/** A name ending in a version marker: a space followed by V2, v2, 2.0 or the like. */
const VERSION_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A name carrying a whole word wrapped, staked or staking, in any case. */
const WRAPPED_RE = /\b(wrapped|staked|staking)\b/i;
/** A name beginning with an exchange's name. */
const EXCHANGE_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** A protocol the radar ranks: it records no token and is not a wrapped, staked or bridged product. */
function isRankable(p: Protocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_RE.test(p.name) || WRAPPED_RE.test(p.name) || EXCHANGE_RE.test(p.name)) return false;
  return true;
}

// ---------------------------------------------------------------- peer model

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Days between two YYYY-MM-DD dates, whole days. */
function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

interface PeerModel {
  /** Median market-cap-per-TVL of the token protocols, shrunk toward the global median. */
  multipleByCategory: Map<string, number>;
  globalMultiple: number;
  /** Median age in days of the rankable protocols that report a listing date. */
  medianAgeDays: number;
}

/** The peer multiples: one per category from the protocols whose token already trades. */
function buildPeerModel(snapshot: Snapshot): PeerModel {
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const globalMultiple = median(peers.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCategory = new Map<string, number[]>();
  for (const p of peers) {
    const key = p.category ?? 'Uncategorized';
    const list = byCategory.get(key) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    byCategory.set(key, list);
  }
  const multipleByCategory = new Map<string, number>();
  for (const [category, ratios] of byCategory) {
    // A category with fewer than 3 peers is priced at the global median; otherwise its own
    // median, shrunk toward the global one with a 5-protocol prior, so a thin category cannot
    // set an extreme multiple on its own.
    multipleByCategory.set(
      category,
      ratios.length >= 3 ? (ratios.length * median(ratios) + 5 * globalMultiple) / (ratios.length + 5) : globalMultiple,
    );
  }
  const ages = snapshot.protocols
    .filter((p) => isRankable(p) && p.listed_at !== null)
    .map((p) => daysBetween(p.listed_at!, snapshot.as_of));
  return { multipleByCategory, globalMultiple, medianAgeDays: ages.length > 0 ? median(ages) : 0 };
}

/** The 7-day TVL change, clamped, as a value multiplier: +100% growth pays +40%, -50% costs -20%. */
function momentumFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  const clamped = Math.max(-50, Math.min(200, change7d));
  return 1 + (0.4 * clamped) / 100;
}

/** How long the protocol has run with no token: up to +10% over five years. */
function ageFactor(ageDays: number): number {
  return 1 + (0.1 * Math.min(ageDays, 1825)) / 1825;
}

/** Reach: three or more chains earn a small premium. */
function breadthFactor(chains: string[]): number {
  if (chains.length >= 3) return 1.03;
  if (chains.length === 2) return 1.01;
  return 1;
}

/** What the protocol's launch would be worth, in whole dollars, from its own figures. */
function impliedValue(p: Protocol, model: PeerModel, ageDays: number): { value: number; multiple: number; momentum: number; age: number; breadth: number } {
  const multiple = model.multipleByCategory.get(p.category ?? 'Uncategorized') ?? model.globalMultiple;
  const momentum = momentumFactor(p.change_7d);
  const age = ageFactor(ageDays);
  const breadth = breadthFactor(p.chains);
  const value = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * age * breadth));
  return { value, multiple, momentum, age, breadth };
}

// ---------------------------------------------------------------- risk flags

/** Plain-language flags the detail view shows, each derived from the snapshot's figures. */
function riskFlags(p: Protocol, ageDays: number): string[] {
  const flags: string[] = [];
  if (p.change_7d !== null && p.change_7d < -20) flags.push('TVL falling fast: down more than 20% in 7 days');
  if (p.change_7d !== null && p.change_7d > 200) flags.push('Extreme 7-day move: up more than 200%, treat the spike with care');
  if (p.change_7d === null) flags.push('No 7-day change reported');
  if (p.chains.length <= 1) flags.push('Single chain: all of its TVL sits on one chain');
  if (ageDays < 90) flags.push('Very new: tracked for under 90 days');
  if (p.tvl_usd < 10_000_000) flags.push('Small base: under $10M of TVL');
  return flags;
}

// ---------------------------------------------------------------- farm plans

/** Typical gas per transaction on a chain, as the farm steps state it. */
function gasNote(chain: string): string {
  switch (chain) {
    case 'Ethereum':
      return '$3–$15';
    case 'Base':
    case 'Arbitrum':
    case 'Optimism':
    case 'Blast':
    case 'Mode':
      return '$0.05–$0.50';
    case 'Solana':
      return 'about $0.01';
    case 'Binance':
      return '$0.10–$0.30';
    case 'Polygon':
      return '$0.05–$0.20';
    case 'Avalanche':
      return '$0.20–$1';
    default:
      return '$0.10–$1';
  }
}

/** The chain's native token, for the gas the setup step funds. */
function nativeToken(chain: string): string {
  switch (chain) {
    case 'Ethereum':
    case 'Base':
    case 'Arbitrum':
    case 'Optimism':
    case 'Blast':
    case 'Mode':
      return 'ETH';
    case 'Solana':
      return 'SOL';
    case 'Binance':
      return 'BNB';
    case 'Polygon':
      return 'POL';
    case 'Avalanche':
      return 'AVAX';
    case 'Monad':
      return 'MON';
    case 'Hyperliquid L1':
      return 'HYPE';
    default:
      return 'the native token';
  }
}

/** Fill {n} name, {c} chain, {a} amount and {g} gas into a step template. */
function fill(template: string, name: string, chain: string, amount: string, gas: string): string {
  return template.replaceAll('{n}', name).replaceAll('{c}', chain).replaceAll('{a}', amount).replaceAll('{g}', gas);
}

/**
 * Three category-specific actions per category: the middle of each farm plan. A category the
 * table does not name falls back to the generic set, so every protocol still gets a plan
 * written for what it does, not a slogan.
 */
const CATEGORY_ACTIONS: Record<string, [string, string, string]> = {
  Dexs: [
    'Swap {a} of USDC for another asset on {n} ({c}, about {g} in gas, 2–5 minutes) and keep the trade receipt: a first swap is the cheapest on-chain footprint a farm can leave.',
    'Provide {a} of liquidity to a {n} pool on {c} and hold the LP position for at least 4 weeks; expect about {g} per add or remove, plus impermanent loss if prices move.',
    'Place a second swap or a limit order of {a} on {n} a week later, so your activity spans more than one week instead of a single day.',
  ],
  Lending: [
    'Supply {a} of USDC to {n} on {c} (about {g} in gas, 3–5 minutes) and leave it earning for at least 4 weeks; supplied assets usually earn points while they sit.',
    'Borrow {a} against your supply on {n} at a low loan-to-value, then repay it within the same month; a borrow-and-repay cycle is a second, distinct action for most point systems.',
    'Top up your supply by {a} on {n} after two weeks so the position grows instead of sitting untouched.',
  ],
  Yield: [
    'Deposit {a} of USDC into a {n} yield vault on {c} (about {g} in gas, 3–5 minutes) and leave it compounding for at least 4 weeks.',
    'Claim or reinvest the vault\u2019s yield on {n} once a month; a claim is a separate on-chain action that most point systems count.',
    'Move {a} into a second {n} vault or strategy after two weeks to show use of more than one product.',
  ],
  'Yield Aggregator': [
    'Deposit {a} of USDC into a {n} aggregated vault on {c} (about {g} in gas, 3–5 minutes) and leave it compounding for at least 4 weeks.',
    'Claim the aggregated yield on {n} once a month and reinvest it into the same vault.',
    'Move {a} into a second {n} strategy after two weeks to show use of more than one route.',
  ],
  Derivatives: [
    'Open a {a} perpetual position on {n} ({c}, about {g} in gas) with low leverage and close it after a few days; keep the size small enough that a liquidation is unlikely.',
    'Open a second, opposite-direction position of {a} on {n} a week later to show repeated trading rather than a single trade.',
    'Provide {a} of margin or liquidity to {n}\u2019s pools for at least 2 weeks, if the protocol offers it.',
  ],
  RWA: [
    'Buy {a} of a tokenized asset on {n} ({c}, about {g} in gas, 5–10 minutes) and hold it for at least 4 weeks; real-world-asset positions are usually scored on holding time.',
    'Reinvest the asset\u2019s yield or distributions on {n} once, so the position shows a second transaction.',
    'Add {a} to the same {n} position after two weeks instead of opening a new one.',
  ],
  CDP: [
    'Lock {a} of collateral in {n} on {c} (about {g} in gas, 3–5 minutes) and mint its stablecoin against it at a conservative ratio.',
    'Repay part of the minted stablecoin on {n} after two weeks, then mint again, so the vault shows more than one action.',
    'Keep the collateral ratio well above the liquidation line on {n} for at least a month; a liquidation wipes the position and the farm with it.',
  ],
  'CDP Manager': [
    'Lock {a} of collateral in a {n} vault on {c} (about {g} in gas, 3–5 minutes) and mint its stablecoin against it at a conservative ratio.',
    'Repay part of the minted stablecoin on {n} after two weeks, then mint again, so the vault shows more than one action.',
    'Keep the collateral ratio well above the liquidation line on {n} for at least a month; a liquidation wipes the position and the farm with it.',
  ],
  'Basis Trading': [
    'Open a {a} basis position on {n} ({c}, about {g} in gas) and hold it through at least one funding cycle, about a week.',
    'Close the basis trade on {n} and open a fresh {a} one a week later to show repeated use.',
    'Provide {a} to {n}\u2019s vault or liquidity side for 2 weeks, if the protocol offers it, to add a second product line.',
  ],
  Restaking: [
    'Restake {a} of staked ETH or liquid staking tokens through {n} on {c} (about {g} in gas, 3–5 minutes) and leave the position restaked for at least 4 weeks.',
    'Delegate the restaked position to a second operator on {n} after two weeks, so the account shows more than one delegation.',
    'Claim restaking rewards on {n} once a month; a claim is a separate on-chain action.',
  ],
  'Staking Pool': [
    'Stake {a} through {n} on {c} (about {g} in gas, 3–5 minutes) and leave it staked for at least 4 weeks.',
    'Claim staking rewards on {n} once, then restake them, so the position compounds and the account shows a second action.',
    'Add {a} to the same {n} stake after two weeks instead of opening a new one.',
  ],
  'Liquidity Manager': [
    'Deposit {a} into a {n} managed liquidity position on {c} (about {g} in gas, 3–5 minutes) and leave it managed for at least 4 weeks.',
    'Rebalance or adjust the {n} position once after two weeks, when the manager suggests it.',
    'Add {a} to the same {n} position after a month to show continued use.',
  ],
  'Leveraged Farming': [
    'Open a {a} leveraged farming position on {n} ({c}, about {g} in gas) at low leverage and hold it for at least 2 weeks.',
    'Harvest the farming rewards on {n} once, then compound them back into the same position.',
    'Close the leveraged position on {n} after a month and open a fresh {a} one, so the account shows a second cycle.',
  ],
  'Uncollateralized Lending': [
    'Lend {a} of USDC through {n} on {c} (about {g} in gas, 3–5 minutes) and leave the loan open for at least 4 weeks.',
    'Check the borrower\u2019s repayment status on {n} weekly and record each payment in your own notes.',
    'Lend a second {a} tranche on {n} after two weeks to a different borrower or pool.',
  ],
  'Risk Curators': [
    'Deposit {a} of USDC into a {n} curated vault on {c} (about {g} in gas, 3–5 minutes) and leave it for at least 4 weeks.',
    'Review the vault\u2019s risk report on {n} after two weeks and move {a} to a second curated vault if the first underperforms.',
    'Claim the vault\u2019s yield on {n} once a month and reinvest it.',
  ],
  'Onchain Capital Allocator': [
    'Allocate {a} of USDC through {n} on {c} (about {g} in gas, 3–5 minutes) into one of its strategies and leave it for at least 4 weeks.',
    'Reallocate {a} on {n} to a second strategy after two weeks to show use of more than one allocation.',
    'Claim allocator rewards on {n} once a month and record the returns.',
  ],
  Chain: [
    'Bridge {a} of USDC onto {n} (about {g} in gas, 5–15 minutes) and use it on at least one native app the same day.',
    'Make a second on-chain action on {n} a week later \u2014 a swap or a deposit of {a} \u2014 so the address shows sustained use, not a single bridge.',
    'Keep a small {a} balance active on {n} for 8–12 weeks and repeat one action each week.',
  ],
  'Cross Chain Bridge': [
    'Bridge {a} of USDC across chains with {n} (about {g} in gas, 5–15 minutes) and use the bridged funds on the destination chain the same day.',
    'Bridge a second {a} tranche with {n} a week later, on a different route, to show repeated use.',
    'Keep a small balance moving through {n} weekly for 8–12 weeks; bridge volume over time is what these systems usually count.',
  ],
  CeDeFi: [
    'Deposit {a} of USDC into {n} on {c} (about {g} in gas, 3–5 minutes) and leave it in the CeDeFi product for at least 4 weeks.',
    'Claim the yield on {n} once a month and reinvest it into the same product.',
    'Add {a} to the same {n} position after two weeks to show continued use.',
  ],
  Insurance: [
    'Buy {a} of cover on {n} ({c}, about {g} in gas, 5–10 minutes) for a protocol you already use, and hold the cover for its full term.',
    'Buy a second {a} cover on {n} for a different protocol after two weeks.',
    'File no claim unless a covered event happens; renew the {n} cover once if it expires before a token is announced.',
  ],
  'Prediction Market': [
    'Place a {a} prediction on {n} ({c}, about {g} in gas, 2–5 minutes) on a market you follow, and hold it to resolution.',
    'Place a second {a} prediction on {n} on a different market a week later.',
    'Provide {a} of liquidity to a {n} market for at least 2 weeks, if the protocol offers it.',
  ],
  Payments: [
    'Pay {a} through {n} on {c} (about {g} in gas, 2–5 minutes) for a real purchase or invoice, and keep the receipt.',
    'Make a second {a} payment through {n} a week later to a different recipient.',
    'Keep a {a} balance in {n} and pay weekly for 8–12 weeks; repeated payments are the usage these systems count.',
  ],
  Farm: [
    'Deposit {a} into a {n} farm on {c} (about {g} in gas, 3–5 minutes) and leave it farming for at least 4 weeks.',
    'Harvest the farm\u2019s rewards on {n} once, then compound them back into the same farm.',
    'Add {a} to the same {n} farm after two weeks to show continued use.',
  ],
  Indexes: [
    'Buy {a} of a {n} index on {c} (about {g} in gas, 3–5 minutes) and hold it for at least 4 weeks.',
    'Rebalance or add {a} to the same {n} index after two weeks.',
    'Claim index distributions on {n} once a month and reinvest them.',
  ],
  'Stablecoin Wrapper': [
    'Wrap {a} of a stablecoin through {n} on {c} (about {g} in gas, 2–5 minutes) and hold the wrapped token for at least 4 weeks.',
    'Use the wrapped token in a {n}-supported app once, then unwrap a small part to show both directions.',
    'Wrap a second {a} tranche on {n} after two weeks.',
  ],
  'Dual-Token Stablecoin': [
    'Mint {a} of the {n} stablecoin on {c} (about {g} in gas, 3–5 minutes) against collateral and hold it for at least 4 weeks.',
    'Stake or deposit the minted stablecoin in a {n} pool for a second action.',
    'Repay part of the minted amount on {n} after two weeks, then mint again.',
  ],
  'Anchor BTC': [
    'Deposit {a} of BTC-backed assets through {n} on {c} (about {g} in gas, 5–10 minutes) and hold the position for at least 4 weeks.',
    'Use the deposited position in a {n} yield or lending action once to add a second product line.',
    'Add {a} to the same {n} position after two weeks.',
  ],
  'Decentralized BTC': [
    'Bridge or deposit {a} of BTC through {n} on {c} (about {g} in gas, 5–15 minutes) and hold it for at least 4 weeks.',
    'Use the BTC position in a {n} lending or yield action once.',
    'Add {a} to the same {n} position after two weeks.',
  ],
  'Interest Rate Derivatives': [
    'Open a {a} fixed-rate position on {n} ({c}, about {g} in gas) and hold it to its first maturity, at least 2 weeks.',
    'Open a second {a} position on {n} at a different maturity a week later.',
    'Provide {a} of liquidity to a {n} rate market for at least 2 weeks, if the protocol offers it.',
  ],
  'OTC Marketplace': [
    'Place a {a} OTC order on {n} ({c}, about {g} in gas, 5–10 minutes) and complete the settlement the same day.',
    'Place a second {a} order on {n} a week later on a different asset.',
    'Keep a {a} balance on {n} and trade weekly for 8–12 weeks.',
  ],
  'Governance Incentives': [
    'Deposit {a} into a {n} incentive vault on {c} (about {g} in gas, 3–5 minutes) and vote in the next governance round.',
    'Vote again in the following {n} round two weeks later; repeated voting is the activity these systems reward.',
    'Add {a} to the same {n} vault after a month.',
  ],
  'Crypto Card Issuer': [
    'Order the {n} card and load it with {a} (about {g} in gas where on-chain, 5–10 minutes), then spend {a} on a real purchase.',
    'Spend a second {a} through the {n} card a week later on a different merchant.',
    'Keep the card active with weekly {a} spends for 8–12 weeks.',
  ],
  'Collateral Markets': [
    'Deposit {a} of collateral into a {n} market on {c} (about {g} in gas, 3–5 minutes) and leave it for at least 4 weeks.',
    'Borrow {a} against the collateral on {n} at a low ratio, then repay it within the month.',
    'Add {a} of collateral to the same {n} market after two weeks.',
  ],
};

/** The generic actions for a category the table does not name. */
const GENERIC_ACTIONS: [string, string, string] = [
  'Connect your wallet to {n} on {c} and deposit {a} of USDC into its main product (about {g} in gas, 3–5 minutes); leave the position open for at least 4 weeks.',
  'Use a second {n} feature \u2014 a swap, a stake or a vault \u2014 with {a} two weeks later, so the account shows more than one product.',
  'Return weekly for 8–12 weeks and repeat one small {a} action on {n} each time; sustained use is what most point systems reward.',
];

/** Six concrete steps with costs and times, from the protocol's own category, chain and size. */
function farmSteps(p: Protocol): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const gas = gasNote(chain);
  const amount = p.tvl_usd >= 500_000_000 ? '$100' : '$50';
  const fund = p.tvl_usd >= 500_000_000 ? '$250' : p.tvl_usd >= 100_000_000 ? '$150' : '$100';
  const actions = CATEGORY_ACTIONS[p.category ?? ''] ?? GENERIC_ACTIONS;
  const setup =
    `Set up a fresh wallet on ${chain} and fund it with ${fund} in USDC plus a little ${nativeToken(chain)} ` +
    `for gas (about ${gas} per transaction on ${chain}); use this wallet only for farming ${p.name} and never share its seed phrase. (10–15 minutes.)`;
  const routine =
    `Return weekly for 8–12 weeks: repeat one small action on ${p.name} (about ${amount} each time, ${gas} gas) ` +
    `and leave positions open between visits, since most point systems reward sustained use over one-off deposits.`;
  const track =
    `Track your ${p.name} position and any points balance weekly in a spreadsheet, withdraw nothing until a token is announced, ` +
    `and never deposit more than you can afford to lose: ${p.name} records no token, so a launch is possible, never promised.`;
  return [setup, fill(actions[0]!, p.name, chain, amount, gas), fill(actions[1]!, p.name, chain, amount, gas), fill(actions[2]!, p.name, chain, amount, gas), routine, track];
}

// ---------------------------------------------------------------- the board

interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number;
  listed_at: string | null;
  peer_multiple: number;
  momentum: number;
  age_factor: number;
  breadth_factor: number;
  watchlist: boolean;
  risk_flags: string[];
}

interface RadarSummary {
  as_of: string;
  floor_usd: number;
  protocols: number;
  watchlist: number;
  rows: number;
  total_implied_usd: number;
  global_multiple: number;
  median_tvl_usd: number;
}

/** Score every rankable protocol, sort by implied value, rank 1..N. */
function buildRadar(snapshot: Snapshot): { board: BoardRow[]; summary: RadarSummary } {
  const model = buildPeerModel(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const scored = snapshot.protocols
    .filter(isRankable)
    .map((p) => {
      const ageDays = p.listed_at !== null ? daysBetween(p.listed_at, snapshot.as_of) : Math.round(model.medianAgeDays);
      const iv = impliedValue(p, model, ageDays);
      return { p, ageDays, iv };
    })
    .sort((a, b) => b.iv.value - a.iv.value || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  const board: BoardRow[] = scored.map(({ p, ageDays, iv }, i) => ({
    slug: p.slug,
    name: p.name,
    rank: i + 1,
    implied_value_usd: iv.value,
    farm_steps: farmSteps(p),
    category: p.category ?? 'Uncategorized',
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    age_days: ageDays,
    listed_at: p.listed_at,
    peer_multiple: Math.round(iv.multiple * 10_000) / 10_000,
    momentum: Math.round(iv.momentum * 10_000) / 10_000,
    age_factor: Math.round(iv.age * 10_000) / 10_000,
    breadth_factor: iv.breadth,
    watchlist: watchlist.has(p.slug),
    risk_flags: riskFlags(p, ageDays),
  }));
  const summary: RadarSummary = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    protocols: snapshot.protocols.length,
    watchlist: snapshot.watchlist.length,
    rows: board.length,
    total_implied_usd: board.reduce((n, r) => n + r.implied_value_usd, 0),
    global_multiple: Math.round(model.globalMultiple * 10_000) / 10_000,
    median_tvl_usd: median(board.map((r) => r.tvl_usd)),
  };
  return { board, summary };
}

/** The dashboard's data file, beside the page: the summary and every row, compact JSON. */
function dataScript(board: BoardRow[], summary: RadarSummary): string {
  return `window.RADAR=${JSON.stringify({ summary, rows: board })};\n`;
}

/** The gate's own shape, checked before anything is written: a refusal is a loud failure. */
function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100 to 4000`;
  const seen = new Set<string>();
  for (const row of board) {
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!snapshot.protocols.some((p) => p.slug === row.slug)) return `slug ${row.slug} is not in the snapshot`;
    if (row.rank < 1 || !Number.isInteger(row.rank)) return `rank ${row.rank} is not a positive whole number`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0 || row.implied_value_usd > 100_000_000_000_000) {
      return `implied value ${row.implied_value_usd} for ${row.slug} is outside the gate`;
    }
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `${row.slug} holds ${row.farm_steps.length} farm steps`;
    for (const step of row.farm_steps) {
      const trimmed = step.trim();
      if (trimmed.length < 20 || trimmed.length > 600) return `${row.slug} holds a farm step of ${trimmed.length} characters`;
    }
  }
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `ranks are not exactly 1 to ${board.length}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `implied value rises from rank ${i} to rank ${i + 1}`;
  }
  if (board.every((r) => r.implied_value_usd === board[0]!.implied_value_usd)) return 'every implied value is the same: not a ranking';
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  return null;
}

// ---------------------------------------------------------------- run

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, summary } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(board, summary));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored\n` +
    `token radar: total implied value $${summary.total_implied_usd.toLocaleString('en-US')}, global peer multiple ${summary.global_multiple}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')}, ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
