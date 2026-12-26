# Beergame 2.0 engine

Browser skirmishes, hosted rooms and campaign missions use the same [simulation](../game/engine/network.ts), [board](../game/network-map.ts) and [round and results screens](../game/network-game.ts). Built-in and saved maps are data. The [map catalog](../game/engine/maps.ts) converts the two original 2.0 paths into ordinary sites and links and includes Twin Rivers. The older cost-only simulator remains available for earlier 2.0 room API clients and reference tests. The Meteor game is archived separately.

## Choose a map

- **River Town** has four sites. Default demand starts at 4 and rises to 8 from round 4. Extending the untouched schedule in setup keeps the increase.
- **Harbor Line** has eight sites. The seasonal pattern repeats every 16 rounds. Demand runs at 3 for five rounds, 9 for four, 2 for three and 5 for four. The crossing takes two shipping rounds.
- **Twin Rivers** has two breweries, two depots and two shops. Central Depot buys from both breweries and supplies both shops. Each shop has independent demand.
- **Saved maps** can combine paths, branches and merges with up to eight sites. The [map editor](networks.md) loads any built-in map as a starting point.

In either [skirmish form](../game/network-setup.ts), choose a site, 2–100 rounds, each shop’s base demand, opening stock, holding and backorder costs and AI strategy. Closing a site on any simple path joins the remaining neighbors with the longest shipping delay along the skipped section. The remaining endpoints serve retail customers and brew beer. A single site does both. Closing a site on a branched map removes its links. Check the preview for stranded sites before launch.

## Round boundaries

1. Round 1 settles before players act. Each site starts with 15 cases by default. Receive due shipments and production, then add new requests to the queue. Fill older requests first and share scarce stock proportionally among equally old requests. Late fulfillment retains the original sale price.
2. At dispatch, the seller earns revenue and the buyer pays the same amount. Charge holding and backorder costs on remaining stock and unfilled requests every round, by default $1 and $2 per case. Pending cases include outstanding orders, shipments and unfinished production.
3. Set next round’s sale price and submit 0–9,999 cases per supplier. Zero skips that order and sends no envelope. Suppliers receive orders next round at the price quoted when ordered. Add the route’s 1–4 shipping rounds for the earliest arrival. Brewing costs $2 per case next round and completes two rounds after the decision. [Pricing and settlement](networks.md#settlement-and-prices) describes the demand formula and accounting.
4. The last settlement closes play automatically. A 16-round game has 15 decisions. Compare combined shop demand with orders at any site in the results. Move the round slider to trace a surge through shipments, pending orders and stock across all sites.

## AI and campaign

Bots use their own history, posted prices and supply options. They keep their current sale price, reject more expensive offers and split orders among suppliers tied for the best price plus lead time. A host may select a different strategy for each computer slot.

- **Market** replaces demand and excludes deliveries due after the last round. This is the skirmish default.
- **Echo** matches incoming demand, even near the end.
- **Overreact** adds the entire backlog to demand.
- **Planner** averages up to three recent requests and targets the local lead time plus half a round of reserve. It subtracts stock and pending supply and adds backlog. It caps catch-up orders at 125% of peak recent demand rounded up, plus two cases.

[Campaign missions](../game/engine/campaign.ts) have fixed setups and two goals. On-time service is the percentage of incoming cases filled in their original round, rounded down. Clearing older requests earns no new on-time credit. Zero demand has no service percentage. The budget counts the whole team’s holding and backorder charges. Profit remains visible separately.

## Replay and verification

The [solo controller](../game/engine/network-solo.ts) rebuilds a game from its starting map, seat and accepted price and order decisions. One local save covers skirmishes and campaign. [Online rooms](operations.md) have a separate server lifecycle. Keep private schedules out of room snapshots and bot inputs. Bump the save version when changing behavior that affects replay.

Run `npm test` from the root. [Shared gameplay tests](../tests/unified.test.mjs) compare solo, replay and hosted ledgers, shortened routes, director overrides and mission scoring. For a manual check, order 20 at the River Town retailer in round 1 and skip in round 2. With Echo bots and unchanged prices, 15 cases arrive in round 3 and 5 remain pending. Compare the same decision at the Harbor Line distributor.
