// lib/model.ts - Token Launch Radar Model & Business Logic
// Node 22 stdlib only, TypeScript with erasable types

export interface Protocol {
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
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  watchlist: boolean;
  tier: string;
  multiple: number;
  f_age: number;
  f_mom: number;
  f_chain: number;
  age_years: number;
  base_usd: number;
}

export interface CalibrationItem {
  category: string;
  n: number;
  median: number;
  multiple: number;
}

export interface LiveProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
  symbol: string | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  generated_rows: number;
  watchlist_count: number;
  candidate_count: number;
  live_count: number;
  total_implied_usd: number;
  median_implied_usd: number;
  global_multiple: number;
  calibration: CalibrationItem[];
  rows: BoardRow[];
  live: LiveProtocol[];
  categories: string[];
  chains: string[];
}

// --- Helper Math & Statistics ---

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundTo(val: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

// Simple deterministic hash for variant selection
function slugHash(slug: string): number {
  let hash = 0;
  for (let i = 0; i < slug.length; i++) {
    hash = (hash << 5) - hash + slug.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

// --- 1. Snapshot Parsing & Validation ---

export function parseSnapshot(text: string): Snapshot {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch (err: any) {
    throw new Error(`Invalid JSON in snapshot: ${err?.message || err}`);
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Snapshot must be a JSON object');
  }
  if (typeof data.as_of !== 'string') {
    throw new Error('Snapshot missing string field "as_of"');
  }
  if (typeof data.source !== 'string') {
    throw new Error('Snapshot missing string field "source"');
  }
  if (typeof data.floor_usd !== 'number') {
    throw new Error('Snapshot missing number field "floor_usd"');
  }
  if (!Array.isArray(data.protocols)) {
    throw new Error('Snapshot missing array field "protocols"');
  }
  if (!Array.isArray(data.watchlist)) {
    throw new Error('Snapshot missing array field "watchlist"');
  }

  for (let i = 0; i < data.protocols.length; i++) {
    const p = data.protocols[i];
    if (!p || typeof p !== 'object' || typeof p.slug !== 'string' || typeof p.name !== 'string') {
      throw new Error(`Protocol at index ${i} is missing required slug or name`);
    }
    if (typeof p.tvl_usd !== 'number') {
      throw new Error(`Protocol "${p.slug}" missing valid tvl_usd`);
    }
    if (!Array.isArray(p.chains)) {
      throw new Error(`Protocol "${p.slug}" chains must be an array`);
    }
  }

  return data as Snapshot;
}

// --- 2. Exclusion Rules & Candidate Filtering ---

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX'
]);

const EXCLUDED_NAME_START = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;
const EXCLUDED_NAME_WORDS = /\b(wrapped|staked|staking)\b/i;
const VERSION_SIBLING_REGEX = /\s(v\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/i;

function isExcludedCandidate(p: Protocol, liveSlugsLowercase: Set<string>, watchlistSet: Set<string>): boolean {
  // Watchlist slugs are never excluded
  if (watchlistSet.has(p.slug)) return false;

  // Must be pre-token (gecko_id == null && symbol == null)
  if (p.gecko_id !== null || p.symbol !== null) return true;

  // Category exclusion
  if (p.category && EXCLUDED_CATEGORIES.has(p.category)) return true;

  // Name start exclusion
  if (EXCLUDED_NAME_START.test(p.name)) return true;

  // Wrapped/staked exclusion
  if (EXCLUDED_NAME_WORDS.test(p.name)) return true;

  // Version sibling check
  if (VERSION_SIBLING_REGEX.test(p.name)) {
    const baseName = p.name.replace(VERSION_SIBLING_REGEX, '').trim().toLowerCase();
    if (liveSlugsLowercase.has(baseName)) {
      return true;
    }
  }

  return false;
}

// --- 3. Calibration & Multiples ---

function computeMultiples(protocols: Protocol[]) {
  // Live set: gecko_id!=null && symbol!=null && mcap_usd!=null && mcap_usd>0 && tvl_usd>0
  const liveProtocols = protocols.filter(
    p => p.gecko_id !== null && p.symbol !== null && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0
  );

  const ratios: { category: string; ratio: number }[] = [];
  const globalRatios: number[] = [];

  for (const p of liveProtocols) {
    const rawRatio = (p.mcap_usd as number) / p.tvl_usd;
    const winRatio = clamp(rawRatio, 0.005, 5);
    globalRatios.push(winRatio);
    ratios.push({
      category: p.category || 'Uncategorized',
      ratio: winRatio
    });
  }

  const G = globalRatios.length > 0 ? median(globalRatios) : 0.205;

  // Group by category
  const catMap = new Map<string, number[]>();
  for (const r of ratios) {
    let list = catMap.get(r.category);
    if (!list) {
      list = [];
      catMap.set(r.category, list);
    }
    list.push(r.ratio);
  }

  const categoryMultiples = new Map<string, number>();
  const calibrationItems: CalibrationItem[] = [];

  for (const [cat, catRatios] of catMap.entries()) {
    const n = catRatios.length;
    const med = median(catRatios);
    let M = G;
    if (n >= 3) {
      M = (n * med + 10 * G) / (n + 10);
    }
    M = clamp(M, 0.02, 3);
    categoryMultiples.set(cat, M);
    calibrationItems.push({
      category: cat,
      n,
      median: roundTo(med, 4),
      multiple: roundTo(M, 4)
    });
  }

  // Sort calibration items by n desc
  calibrationItems.sort((a, b) => b.n - a.n);

  const getMultiple = (category: string | null): number => {
    if (!category) return G;
    return categoryMultiples.get(category) ?? G;
  };

  return { G, getMultiple, calibrationItems, liveProtocols };
}

// --- 4. Farm Step Generator ---

function generateFarmSteps(p: Protocol, tvlTierCode: string, change7d: number | null, rank: number): string[] {
  const hash = slugHash(p.slug);
  const chainsStr = p.chains.length === 0 ? 'its home chain' : p.chains.length === 1 ? p.chains[0] : p.chains.length === 2 ? p.chains.join(' and ') : `${p.chains[0]} (also on ${p.chains[1]} and ${p.chains.length - 2} more chains)`;
  
  // Capital figure by TVL tier
  let capital = '$200-$800';
  if (p.tvl_usd >= 500_000_000) capital = '$2,000-$10,000';
  else if (p.tvl_usd >= 100_000_000) capital = '$1,000-$5,000';
  else if (p.tvl_usd >= 25_000_000) capital = '$500-$2,000';

  // Gas cost wording by chain tier
  let gasCost = 'budget $1-$10';
  const chainsLower = p.chains.map(c => c.toLowerCase());
  if (chainsLower.some(c => c.includes('ethereum') && !c.includes('arbitrum') && !c.includes('base') && !c.includes('optimism'))) {
    gasCost = 'budget $20-$60 per transaction on Ethereum';
  } else if (chainsLower.some(c => c.includes('arbitrum') || c.includes('base') || c.includes('optimism') || c.includes('polygon') || c.includes('blast') || c.includes('linea') || c.includes('scroll'))) {
    gasCost = 'prepare $0.10-$1 per transaction on L2 networks';
  } else if (chainsLower.some(c => c.includes('solana'))) {
    gasCost = 'keep under $0.05 per transaction on Solana';
  }

  // Momentum-aware note
  let momNote = 'Maintain steady weekly interaction frequency to signal organic usage.';
  if (change7d !== null && change7d > 10) {
    momNote = `TVL is growing fast (+${roundTo(change7d, 1)}% in 7d) — start now while early-user weight is highest.`;
  } else if (change7d !== null && change7d < -10) {
    momNote = `TVL fell ${Math.abs(roundTo(change7d, 1))}% in 7d — size positions smaller and recheck weekly.`;
  }

  // Category specific action variants
  const cat = (p.category || 'Default').toLowerCase();
  
  const step1Variants = [
    `Initialize your position in ${p.name} on ${chainsStr} with an initial capital allocation of ${capital}, ensuring you ${gasCost}.`,
    `Connect your primary wallet to ${p.name} across ${chainsStr}, deploying ${capital} while you ${gasCost}.`,
    `Fund your account for ${p.name} on ${chainsStr} with ${capital} in principal assets, accounting for ${gasCost}.`
  ];

  let step2Variants: string[] = [];
  let step3Variants: string[] = [];

  if (cat.includes('dex')) {
    step2Variants = [
      `Execute regular token swaps across top liquidity pairs on ${p.name} to establish deep volume history.`,
      `Provide liquidity into the deepest pools on ${p.name} and place limit orders to capture market maker fee tiers.`,
      `Interact with multiple routing pairs on ${p.name}, alternating between stablecoin and volatile token swaps.`
    ];
    step3Variants = [
      `Maintain active LP positions across at least two distinct pools on ${p.name} with consistent rebalancing.`,
      `Claim generated fee rewards weekly on ${p.name} and immediately compound them back into active pools.`,
      `Participate in limit order book features on ${p.name} to maximize protocol interaction diversity.`
    ];
  } else if (cat.includes('lending') || cat.includes('borrow')) {
    step2Variants = [
      `Supply prime collateral assets into ${p.name} and carefully borrow complementary assets while monitoring your health factor above 1.8.`,
      `Deposit multi-chain collateral into ${p.name}, executing a conservative borrow loop with robust safety margins.`,
      `Supply stablecoin liquidity to ${p.name} and borrow against volatile assets to test multiple protocol modules.`
    ];
    step3Variants = [
      `Rebalance your health factor on ${p.name} bi-weekly and repay partial borrow balances to demonstrate pristine credit history.`,
      `Utilize the isolated market pools on ${p.name} to diversify collateral risk and increase interaction touchpoints.`,
      `Repay borrowed assets on ${p.name} incrementally while keeping collateral locked to accrue loyalty multipliers.`
    ];
  } else if (cat.includes('derivatives') || cat.includes('perp')) {
    step2Variants = [
      `Execute perpetual trades in both long and long/short directions on ${p.name}, maintaining sensible leverage under 3x.`,
      `Deposit margin collateral into ${p.name} vault and execute limit perpetual orders across major asset pairs.`,
      `Open hedged perp positions on ${p.name}, paying strict attention to funding-rate aware sizing.`
    ];
    step3Variants = [
      `Claim weekly trading rewards or staking rebates on ${p.name} and roll them back into your margin vault.`,
      `Participate in ${p.name} trading competitions or referral milestones if available to boost account tier.`,
      `Maintain open positions across multiple funding cycles on ${p.name} to demonstrate dedicated volume.`
    ];
  } else if (cat.includes('yield') || cat.includes('aggregator') || cat.includes('allocator') || cat.includes('curator')) {
    step2Variants = [
      `Deposit primary assets into auto-compounding vaults on ${p.name} and monitor yield generation across epochs.`,
      `Allocate funds into curated strategy vaults on ${p.name} that balance risk-adjusted returns effectively.`,
      `Deposit stablecoins into the highest-yielding strategy vault on ${p.name} and review performance weekly.`
    ];
    step3Variants = [
      `Rotate a portion of your yield deposits between different strategy vaults on ${p.name} to show broad usage.`,
      `Stake vault receipt tokens in secondary governance pools associated with ${p.name} if available.`,
      `Compound accrued yield earnings on ${p.name} manually every epoch to verify transaction signatures.`
    ];
  } else if (cat.includes('rwa')) {
    step2Variants = [
      `Complete required KYC verification for ${p.name} and purchase tokenized asset tranches using stablecoins.`,
      `Hold tokenized RWA positions in ${p.name} across required minimum lock periods to qualify for rewards.`,
      `Interact with the primary issuance and redemption gateway on ${p.name} using verified institutional credentials.`
    ];
    step3Variants = [
      `Re-invest quarterly coupon distributions from ${p.name} back into secondary tokenized tranches.`,
      `Participate in governance votes concerning asset onboarding proposals for ${p.name}.`,
      `Diversify holdings across multiple asset-backed pools within ${p.name}.`
    ];
  } else {
    // Default / fallback actions
    step2Variants = [
      `Perform core deposit and interaction functions on ${p.name} across supported asset denominations.`,
      `Engage actively with governance forums and vote on active proposals related to ${p.name}.`,
      `Complete available community quests and ecosystem integration tasks connected to ${p.name}.`
    ];
    step3Variants = [
      `Maintain your active staking or deposit position in ${p.name} without interruption for at least 6 weeks.`,
      `Interact with secondary partner protocols integrated into the ${p.name} ecosystem matrix.`,
      `Participate in community governance discussions and signal support for upcoming ${p.name} upgrades.`
    ];
  }

  const step4Variants = [
    `Execute 2-3 sessions a week for 8-12 weeks on ${p.name}. Keep transaction sizes organic, avoid batch-scripting, and consolidate activity into one single main wallet to prevent sybil flags. ${momNote}`,
    `Maintain a cadence of 2-3 sessions a week for 8-12 weeks. Use randomized intervals between transactions on ${p.name} and restrict all operations to a single dedicated wallet. ${momNote}`,
    `Spread your engagement with ${p.name} over 2-3 sessions a week for 8-12 weeks. Ensure natural gas pricing and varied execution times while avoiding multi-wallet clustering. ${momNote}`
  ];

  const step5Variants = [
    `Perform weekly risk reviews on ${p.name}. Acknowledge smart-contract risk and note that records no token today; if a token is issued in the future, your consistent onchain history will position you well. Exit criteria: withdraw if TVL drops >40% or audit flags arise.`,
    `Review your ${p.name} exposure weekly. Mind smart-contract risk and remember that records no token today — if a token is issued later, your sustained participation ensures eligibility. Exit criteria: unwind position if pool utilization spikes above 95%.`,
    `Monitor ${p.name} weekly for protocol health. Understand smart-contract risk and note that records no token today; if a token is issued eventually, accumulated loyalty points will apply. Exit criteria: exit immediately upon any oracle failure or governance exploit.`
  ];

  const s1 = step1Variants[hash % step1Variants.length];
  const s2 = step2Variants[(hash >> 1) % step2Variants.length];
  const s3 = step3Variants[(hash >> 2) % step3Variants.length];
  const s4 = step4Variants[(hash >> 3) % step4Variants.length];
  const s5 = step5Variants[(hash >> 4) % step5Variants.length];

  const rawSteps = [s1, s2, s3, s4, s5];
  
  // Validate and trim each step to 20..600 chars
  return rawSteps.map(step => {
    let trimmed = step.trim();
    if (trimmed.length > 600) {
      let cut = trimmed.substring(0, 597);
      const lastSpace = cut.lastIndexOf(' ');
      if (lastSpace > 200) {
        cut = cut.substring(0, lastSpace);
      }
      trimmed = cut + '…';
    }
    if (trimmed.length < 20) {
      trimmed = trimmed.padEnd(20, '.');
    }
    return trimmed;
  });
}

// --- 5. Build Radar Board ---

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const watchlistSet = new Set(snapshot.watchlist);
  
  // Build live slugs lowercased for version sibling check
  const liveSlugsLower = new Set(
    snapshot.protocols
      .filter(p => p.gecko_id !== null && p.symbol !== null && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
      .map(p => p.slug.toLowerCase())
  );

  const { G, getMultiple, calibrationItems, liveProtocols } = computeMultiples(snapshot.protocols);

  // Identify candidates
  let candidates = snapshot.protocols.filter(p => !isExcludedCandidate(p, liveSlugsLower, watchlistSet));

  // If candidate pool is somehow small, ensure watchlist items are included even if they missed filters
  for (const slug of snapshot.watchlist) {
    if (!candidates.some(c => c.slug === slug)) {
      const found = snapshot.protocols.find(p => p.slug === slug);
      if (found) {
        candidates.push(found);
      }
    }
  }

  const asOfDate = new Date(snapshot.as_of).getTime() || Date.now();

  // Compute factors and implied value for each candidate
  const scoredCandidates = candidates.map(p => {
    const isWatchlist = watchlistSet.has(p.slug);
    const M = getMultiple(p.category);
    
    // ageYears = listed_at ? max(0,(as_of - listed_at)/365.25d) : 1.0
    let ageYears = 1.0;
    if (p.listed_at) {
      const listedTime = new Date(p.listed_at).getTime();
      if (!isNaN(listedTime)) {
        ageYears = Math.max(0, (asOfDate - listedTime) / (1000 * 60 * 60 * 24 * 365.25));
      }
    }

    const f_age = roundTo(1 + Math.min(0.6, 0.22 * Math.log(1 + ageYears)), 4);
    
    const C = p.change_7d ?? 0;
    const f_mom = roundTo(1 + clamp((C / 100) * 0.25, -0.25, 0.45), 4);
    
    const chainCount = p.chains ? p.chains.length : 0;
    const f_chain = roundTo(1 + 0.04 * Math.min(5, Math.max(0, chainCount - 1)), 4);

    const base_usd = Math.round(p.tvl_usd * M);
    let implied = p.tvl_usd * M * f_age * f_mom * f_chain;
    
    // Cap at 4*tvl, floor at 1000, round to integer, ensure >=1
    implied = Math.min(implied, 4 * p.tvl_usd);
    implied = Math.max(implied, 1000);
    const implied_value_usd = Math.max(1, Math.round(implied));

    return {
      p,
      implied_value_usd,
      base_usd,
      multiple: roundTo(M, 4),
      f_age,
      f_mom,
      f_chain,
      age_years: roundTo(ageYears, 2),
      watchlist: isWatchlist
    };
  });

  // Sort candidates by implied desc, tie-break tvl desc then slug asc
  scoredCandidates.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) {
      return b.implied_value_usd - a.implied_value_usd;
    }
    if (b.p.tvl_usd !== a.p.tvl_usd) {
      return b.p.tvl_usd - a.p.tvl_usd;
    }
    return a.p.slug.localeCompare(b.p.slug);
  });

  // If board < 100 rows, pad with next pre-token protocols by tvl
  if (scoredCandidates.length < 100) {
    const existingSlugs = new Set(scoredCandidates.map(s => s.p.slug));
    const leftovers = snapshot.protocols
      .filter(p => p.gecko_id === null && p.symbol === null && !existingSlugs.has(p.slug))
      .sort((a, b) => b.tvl_usd - a.tvl_usd);

    for (const p of leftovers) {
      if (scoredCandidates.length >= 100) break;
      const M = getMultiple(p.category);
      const base_usd = Math.round(p.tvl_usd * M);
      const implied_value_usd = Math.max(1, Math.round(Math.min(p.tvl_usd * M * 1.0, 4 * p.tvl_usd)));
      scoredCandidates.push({
        p,
        implied_value_usd,
        base_usd,
        multiple: roundTo(M, 4),
        f_age: 1.0,
        f_mom: 1.0,
        f_chain: 1.0,
        age_years: 1.0,
        watchlist: watchlistSet.has(p.slug)
      });
    }
    // Re-sort after padding
    scoredCandidates.sort((a, b) => {
      if (b.implied_value_usd !== a.implied_value_usd) {
        return b.implied_value_usd - a.implied_value_usd;
      }
      if (b.p.tvl_usd !== a.p.tvl_usd) {
        return b.p.tvl_usd - a.p.tvl_usd;
      }
      return a.p.slug.localeCompare(b.p.slug);
    });
  }

  // Tiering by implied percentile: top 10% S, next 20% A, next 35% B, else C
  const totalRows = scoredCandidates.length;
  const boardRows: BoardRow[] = scoredCandidates.map((item, index) => {
    const rank = index + 1;
    const percentile = rank / totalRows; // 0.0 to 1.0
    let tier = 'C';
    if (percentile <= 0.10) tier = 'S';
    else if (percentile <= 0.30) tier = 'A';
    else if (percentile <= 0.65) tier = 'B';

    // TVL tier code for farm steps
    let tvlTier = 'low';
    if (item.p.tvl_usd >= 500_000_000) tvlTier = 'mega';
    else if (item.p.tvl_usd >= 100_000_000) tvlTier = 'high';
    else if (item.p.tvl_usd >= 25_000_000) tvlTier = 'mid';

    const farm_steps = generateFarmSteps(item.p, tvlTier, item.p.change_7d, rank);

    return {
      slug: item.p.slug,
      name: item.p.name,
      rank,
      implied_value_usd: item.implied_value_usd,
      farm_steps,
      category: item.p.category,
      chains: item.p.chains,
      tvl_usd: item.p.tvl_usd,
      change_7d: item.p.change_7d,
      listed_at: item.p.listed_at,
      watchlist: item.watchlist,
      tier,
      multiple: item.multiple,
      f_age: item.f_age,
      f_mom: item.f_mom,
      f_chain: item.f_chain,
      age_years: item.age_years,
      base_usd: item.base_usd
    };
  });

  // Live set-aside for data.js: top 40 live protocols by mcap
  const sortedLive = [...liveProtocols].sort((a, b) => (b.mcap_usd || 0) - (a.mcap_usd || 0)).slice(0, 40);
  const liveRows: LiveProtocol[] = sortedLive.map(p => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd as number,
    ratio: roundTo((p.mcap_usd as number) / p.tvl_usd, 3),
    symbol: p.symbol
  }));

  // Categories: sorted unique of rows categories
  const catSet = new Set<string>();
  for (const r of boardRows) {
    if (r.category) catSet.add(r.category);
  }
  const categories = Array.from(catSet).sort();

  // Chains: top 24 by frequency in rows
  const chainCounts = new Map<string, number>();
  for (const r of boardRows) {
    for (const c of r.chains) {
      chainCounts.set(c, (chainCounts.get(c) || 0) + 1);
    }
  }
  const chains = Array.from(chainCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(entry => entry[0]);

  const totalImplied = boardRows.reduce((acc, r) => acc + r.implied_value_usd, 0);
  const medianImplied = median(boardRows.map(r => r.implied_value_usd));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    generated_rows: boardRows.length,
    watchlist_count: snapshot.watchlist.length,
    candidate_count: candidates.length,
    live_count: liveProtocols.length,
    total_implied_usd: totalImplied,
    median_implied_usd: Math.round(medianImplied),
    global_multiple: roundTo(G, 4),
    calibration: calibrationItems,
    rows: boardRows,
    live: liveRows,
    categories,
    chains
  };

  return { board: boardRows, radar };
}

// --- 6. Board Issue Validation ---

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) {
    return "Board length must be between 100 and 4000";
  }

  const sorted = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].rank !== i + 1) {
      return "Ranks must be exactly 1 to N without gaps or duplicates";
    }
  }

  const seenSlugs = new Set<string>();
  const protocolSet = new Set(snapshot.protocols.map(p => p.slug));

  for (const row of board) {
    if (!row.slug || typeof row.slug !== "string" || /\s/.test(row.slug)) {
      return "Slug must be a non-empty string without whitespace";
    }
    if (!protocolSet.has(row.slug)) {
      return "Slug must be present in snapshot protocols";
    }
    if (seenSlugs.has(row.slug)) {
      return "Slugs must be unique across the board";
    }
    seenSlugs.add(row.slug);

    if (!row.name || typeof row.name !== "string" || row.name.trim() === "") {
      return "Name must be non-empty after trim";
    }

    if (
      !Number.isInteger(row.implied_value_usd) ||
      row.implied_value_usd <= 0 ||
      row.implied_value_usd > 100_000_000_000_000
    ) {
      return "Implied value must be an integer between 1 and 100,000,000,000,000";
    }

    if (
      !Array.isArray(row.farm_steps) ||
      row.farm_steps.length < 3 ||
      row.farm_steps.length > 12
    ) {
      return "Farm steps must be an array of 3 to 12 strings";
    }

    for (const step of row.farm_steps) {
      if (typeof step !== "string") {
        return "Each farm step must be a string";
      }
      const trimmed = step.trim();
      if (trimmed.length < 20 || trimmed.length > 600) {
        return "Each farm step must be between 20 and 600 characters after trim";
      }
    }
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i].implied_value_usd < sorted[i + 1].implied_value_usd) {
      return "Implied values must be non-increasing as rank ascends";
    }
  }

  if (sorted.length >= 2) {
    const firstVal = sorted[0].implied_value_usd;
    const allEqual = sorted.every((r) => r.implied_value_usd === firstVal);
    if (allEqual) {
      return "Implied values cannot all be equal when N >= 2";
    }
  }

  for (const watchSlug of snapshot.watchlist) {
    if (!seenSlugs.has(watchSlug)) {
      return "Every slug in snapshot watchlist must appear in board";
    }
  }

  return null;
}

export function dataScript(radar: RadarData): string {
  return 'window.RADAR = ' + JSON.stringify(radar).replace(/<\//g, '<\\/') + ';\n';
}
