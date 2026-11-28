// Farm plans for the token launch radar.
//
// One template per protocol category. Every step names what the reader does,
// what it costs and how long it takes — no slogans. Placeholders:
// {name} is the protocol, {chain} its main chain, {tvl} its total value
// locked as a short string such as $1.58B.
//
// This file runs two ways on purpose: the browser loads it as a plain
// script, and the entrypoint imports it for its side effect, so the plan
// the dashboard shows and the plan the board carries always come from the
// same words.

const TEMPLATES = {
  Dexs: [
    'Trade a small test swap on {name} first: exchange about $25 of a major asset on {chain}, pay roughly $0.50-$3 in gas, and check the receipt before you trade larger size.',
    'Add liquidity to the pool you trade most: deposit $100-$500 split across the pair into {name}, which holds {tvl} in total value, expect $1-$5 in gas per deposit, and leave the position in place for at least 4 weeks.',
    'Route one swap a week through {name} instead of your usual venue for 6-8 weeks, so your address builds a steady record of volume on the protocol.',
    'Leave the liquidity position untouched for a full 30 days, then claim the trading fees in a single transaction costing about $1-$5 in gas.',
    'If {name} opens a points or rewards program, join in its first week: early participants usually earn at the highest rate, and keep your position open while it runs.',
  ],
  Lending: [
    'Supply a small test deposit on {name} first: lend about $50 of a major stablecoin on {chain}, pay roughly $1-$4 in gas, and confirm the deposit receipt before adding more.',
    'Lend $100-$500 of a stablecoin into {name}, which holds {tvl} in total value, and leave it supplied for 4-8 weeks: you earn the supply rate the whole time and your address shows up as a lender.',
    'Borrow a small amount against your deposit once, about 20-30% of its value, and repay it within 2 weeks: the borrow-and-repay cycle costs $2-$6 in gas and marks you as an active borrower.',
    'Top up your supply in two or three tranches over a month rather than all at once, so your activity spans several weeks instead of a single day.',
    'If {name} announces a points program, keep your supply in place for the whole season and check your points balance weekly; exit only after the season closes.',
  ],
  Derivatives: [
    'Open a tiny test position on {name}: trade about $25 of notional with low leverage on {chain}, pay roughly $1-$4 in gas and funding, and close it the same day.',
    'Trade a small position once or twice a week for 6 weeks, keeping each trade under $200 of notional on {name}, which holds {tvl} in total value: steady weekly volume matters more than one large trade.',
    'Set a stop loss on every trade and keep total losses per week under $20: the goal is activity on the venue, not a big win on one position.',
    'Provide liquidity to the venue vault or liquidity pool if it offers one, with $100-$300 for at least 30 days, so you earn fees as well as trading volume.',
    'Watch for a trading campaign or points season and concentrate your weekly trades inside it; keep a simple log of each trade date and size.',
  ],
  Yield: [
    'Deposit a test amount of about $50 into the main vault of {name} on {chain}, pay roughly $1-$4 in gas, and confirm the vault receipt before depositing more.',
    'Keep $100-$500 in the vault of {name}, which holds {tvl} in total value, for 6-8 weeks without withdrawing: the vault compounds while your deposit ages, and a long stay counts more than a quick in-and-out.',
    'Claim or compound the vault rewards once a month in a single transaction costing about $1-$5, rather than claiming every few days and paying gas each time.',
    'Split a second deposit into a different vault of {name} after 2 weeks, so you hold positions in two of its products instead of one.',
    'Check the vault weekly performance note and, if the strategy changes, move only after reading it: a vault that changes strategy mid-season still counts your original deposit.',
  ],
  'Yield Aggregator': [
    'Deposit about $50 into the top vault of {name} on {chain} as a test, pay roughly $1-$4 in gas, and confirm the shares land in your wallet before adding more.',
    'Spread $200-$500 across two or three vaults of {name}, which holds {tvl} in total value, and leave them for 6-8 weeks, so your activity covers more than one of its strategies.',
    'Rebalance once a month: move funds only when a vault allocation changes, one transaction of about $1-$5 in gas, and keep a note of the date.',
    'Claim harvested rewards monthly in one transaction instead of weekly, saving gas while still showing regular interaction with the aggregator.',
    'If {name} runs a deposit campaign, enter during the first week and keep the deposit in place until the campaign ends, usually 4-6 weeks.',
  ],
  RWA: [
    'Read the offering documents of {name} first: note the minimum investment, the lock-up period and the redemption window before you send any funds.',
    'Invest the smallest allowed ticket, usually $100-$1,000, into {name} on {chain}, which holds {tvl} in total value, and budget $2-$8 in gas plus any onboarding fee the offering states.',
    'Hold the position for the full lock-up, typically 30-90 days, and do not try to exit early: early redemptions often carry a penalty.',
    'Complete any identity or accreditation step the offering requires in the first week, since it can take 3-7 business days to clear.',
    'Track the monthly distribution or yield payment and keep the receipt: a full season of distributions is the record a future token launch would look at.',
  ],
  'Risk Curators': [
    'Deposit about $50-$200 into a vault curated by {name} on {chain}, pay roughly $1-$5 in gas, and confirm the vault shares arrive before adding more.',
    'Read the curator risk note for the vault of {name}, which holds {tvl} in total value: note the collateral rules and the caps, so you know what the vault can and cannot hold.',
    'Keep the deposit in place for 6-8 weeks and check the monthly curator update: a curator that adjusts allocations shows it is actively managing risk.',
    'Add a second, smaller deposit to a different vault from the same curator after 2 weeks, spreading your exposure across two of its strategies.',
    'If the curator opens a new vault, join in its first week with a modest amount: early vaults often fill fast, and the deposit history starts from day one.',
  ],
  'Onchain Capital Allocator': [
    'Deposit a test amount of about $50-$100 into the allocation vault of {name} on {chain}, pay roughly $1-$5 in gas, and confirm the position receipt.',
    'Read the allocator mandate of {name}, which holds {tvl} in total value: note which strategies it can allocate to and the rebalancing cadence, usually weekly or monthly.',
    'Hold $200-$500 in the vault for 6-8 weeks so your deposit spans at least one full rebalancing cycle.',
    'Follow the published performance update each month and keep your deposit through one market dip: allocators are judged on how they handle drawdowns.',
    'If {name} launches a new allocation strategy, move a small part of your deposit into it in the first week to show activity across its strategies.',
  ],
  'Basis Trading': [
    'Start with a small test deposit of about $50-$100 in the basis vault of {name} on {chain}, pay roughly $1-$4 in gas, and confirm the receipt.',
    'Hold the deposit in {name}, which holds {tvl} in total value, for a full funding cycle, usually 4-8 weeks, so you earn through both positive and negative funding periods.',
    'Read the vault basis report each week: note the funding rate it captures and whether the spread is widening or narrowing.',
    'Add to the position only after a full month, in one transaction of about $1-$5 in gas, rather than topping up every few days.',
    'If the vault pauses deposits during volatile markets, wait for reopening and re-enter in the first week: paused-then-reopened vaults often reward returning depositors.',
  ],
  CDP: [
    'Open a small test vault on {name}: lock about $100 of collateral on {chain}, mint a small amount of its stable asset, and pay roughly $2-$6 in gas.',
    'Keep the collateral ratio well above the liquidation line on {name}, which holds {tvl} in total value: hold at least 200% of the minted amount, and check it weekly.',
    'Repay part of the minted amount after 2 weeks and mint again the following week, so your vault shows repeated use rather than a single open-and-hold.',
    'Top up collateral in one transaction a month, about $1-$5 in gas, instead of many small top-ups that each cost gas.',
    'Close the vault cleanly when you exit: repay the full minted amount first, then withdraw collateral, budgeting $2-$8 in gas for the two steps.',
  ],
  Restaking: [
    'Restake a small test amount of about $50 of a liquid staking token through {name} on {chain}, pay roughly $1-$5 in gas, and confirm the restaked receipt.',
    'Hold the restaked position in {name}, which holds {tvl} in total value, for 6-8 weeks without withdrawing: restaking rewards accrue over time and early exits often forfeit them.',
    'Delegate to a second operator after 2 weeks with a small portion, so your stake is spread across two operators instead of one.',
    'Claim restaking rewards once a month in a single transaction costing about $1-$5, rather than claiming weekly and paying gas each time.',
    'Read the slashing and operator terms of {name} before you deposit, and keep a note of your operator choices and the dates you made them.',
  ],
  Chain: [
    'Bridge a small test amount of about $25-$50 to the network of {name}, pay roughly $1-$5 in bridge fees and gas, and confirm the funds arrive before moving more.',
    'Use the native applications of {name} weekly for 6-8 weeks: one swap, one deposit or one transfer a week keeps your address active on the network, which holds {tvl} in total value.',
    'Hold a small balance of the network gas asset, about $20-$50, so you can always transact without bridging again at a bad time.',
    'Try two or three different applications on the chain rather than one, so your activity spans its ecosystem instead of a single app.',
    'If the chain announces a testnet or mainnet campaign, join in the first week and complete its tasks over 2-4 weeks, keeping proof of each step.',
  ],
  'Prediction Market': [
    'Place a small test bet of about $5-$10 on a market on {name}, pay roughly $0.50-$2 in gas, and confirm the position shows in your account.',
    'Trade two or three markets a week for 6 weeks on {name}, which holds {tvl} in total value, keeping each stake under $25: regular participation matters more than one large bet.',
    'Provide liquidity to a market pool with $50-$100 for at least 30 days if the venue offers it, earning fees from other traders.',
    'Settle and withdraw winnings promptly when a market resolves, then redeploy the funds into a new market within a week.',
    'Follow the venue leaderboard or points season and concentrate your trades inside it; keep a simple log of markets, stakes and outcomes.',
  ],
  'Staking Pool': [
    'Stake a test amount of about $50 through the pool of {name} on {chain}, pay roughly $1-$4 in gas, and confirm the staking receipt.',
    'Keep the stake in {name}, which holds {tvl} in total value, for 6-8 weeks: staking rewards accrue daily, and a long stake shows commitment to the pool.',
    'Compound rewards once a month in a single transaction costing about $1-$4, rather than claiming every few days.',
    'Delegate to a second validator or pool after 2 weeks with a small portion, spreading your stake across two choices.',
    'If the pool opens a new staking option, join in its first week with a modest amount and keep it staked for the full season.',
  ],
  'Liquidity Manager': [
    'Deposit about $50-$100 into a managed position on {name} on {chain}, pay roughly $1-$4 in gas, and confirm the position receipt.',
    'Let the manager of {name}, which holds {tvl} in total value, rebalance for a full 30 days before judging it: frequent rebalancing is its job, and a month shows its range discipline.',
    'Add a second deposit to a different price range after 2 weeks, so you hold two managed positions instead of one.',
    'Withdraw and redeposit only when the strategy note says the range has moved, one transaction of about $1-$5 in gas.',
    'Track the fees your positions earn each week and keep the position open through one full fee cycle of 4-6 weeks.',
  ],
};

// The fallback for every category without its own template: the same shape,
// generic actions, still concrete about amounts, gas and time.
const GENERIC = [
  'Start with a small test transaction of about $25-$50 on {name} on {chain}, pay roughly $1-$5 in gas, and confirm it completes before committing more.',
  'Use {name}, which holds {tvl} in total value, once a week for 6-8 weeks with modest amounts, so your address builds a steady record of interaction.',
  'Keep a position of $100-$500 open for at least 30 days instead of moving funds in and out daily.',
  'Read the documentation and announcements of {name} each week, and join any points or rewards program in its first week.',
  'When you exit, do it in two steps over two days rather than all at once, budgeting $2-$8 in gas for the pair of transactions.',
];

function fill(text, p) {
  return text
    .replaceAll('{name}', p.name)
    .replaceAll('{chain}', p.chain)
    .replaceAll('{tvl}', p.tvlText);
}

// The farm plan for one protocol: five concrete steps from its category
// template, or the generic plan when its category has none.
function farmStepsFor(p) {
  const list = TEMPLATES[p.category] || GENERIC;
  return list.map((step) => fill(step, p));
}

globalThis.TokenRadarFarm = { farmStepsFor };
