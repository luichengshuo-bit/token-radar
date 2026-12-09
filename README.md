# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/luichengshuo-bit/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/luichengshuo-bit/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar over a frozen DefiLlama snapshot (758 protocols, 2026-11-14). It ranks 209 pre-token protocols — every one of the 40 watchlist protocols plus 169 found below the floor — by an implied token value derived from the snapshot's own figures: TVL x a category multiple calibrated from the 128 live-token protocols' median mcap/TVL (shrunk toward the global median 0.214), adjusted for tokenless age, 7-day TVL momentum, and chain breadth. Wrapped/staked/exchange products and version-siblings of live tokens are excluded; live-token protocols are set aside as benchmarks. Every row carries a five-step farm plan with capital, gas, cadence, and risk guidance. The dashboard (no network, no framework) offers search, category/chain/tier filters, a watchlist toggle, sortable columns, and a per-protocol detail drawer with the full value waterfall.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=t2wmw3mn&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
