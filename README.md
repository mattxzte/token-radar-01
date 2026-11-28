# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/mattxzte/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/mattxzte/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar — a ranked board of pre-token protocols and what a token
would be worth if each protocol's record stood as it is, plus a concrete
farm plan for every protocol on the board.

The board holds 197 protocols: all 40 on the snapshot's watchlist, plus the
biggest pre-token protocols below the $50M floor. The implied value of each
protocol comes from the snapshot's own figures alone: its TVL times the
median market-cap-to-TVL multiple of token-bearing protocols in the same
category and TVL band, tilted by its seven-day TVL growth (damped) and by
how long it has run with no token (capped at four years). The dashboard
shows the arithmetic behind every rank, and every farm plan names what the
reader does, what it costs and how long it takes.

## Run it

```sh
node main.ts --input /path/to/snapshot.json --output out
```

`main.ts` reads the frozen snapshot, writes the ranked board to
`out/board.json`, the dashboard data to `out/dashboard/data.js`, copies the
dashboard and screenshots into `out/`, and writes the dossier the judge
reads to `out/dossier.json`. Node 22, standard library only, no network.
Running it twice writes byte-identical output.

---

<sub>Entered on [make.fun](https://make.fun/?ref=nv10mx49&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
