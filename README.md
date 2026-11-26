# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/hujikolastaga/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/hujikolastaga/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Verdict Radar is a deterministic, offline pre-token protocol radar for DefiLlama snapshots. It reconciles every protocol in the snapshot into mutually exclusive accounting buckets, fits a ridge log-valuation model (`ln(TVL)` and `ln(1 + age)`) with strict leave-one-out and temporal walk-forward validation, calibrates conformal `P25–P75` / `P10–P90` uncertainty bands, models peer-record token odds with regularized logistic regression, and prices every protocol's six-step farm plan in net expected dollars and `$/hour`.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=9hnc3gd3&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
