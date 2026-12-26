# Beergame 1.0 review

Reviewed the application at `13d5f6f` (2 September 2016). The most valuable parts to carry forward are the delay between decisions and consequences, the ability to change one setup variable and replay, and the difference between a player's view and a facilitator's view. The four named positions are embedded throughout the app. Increasing one player limit would leave the rest of the game working in fours.

## What runs where

Paths below are relative to [src](../src/). The [root README](../README.md) preserves the old build instructions. The tracked `.idea/` files are editor configuration and generated library references. `build/` contains a placeholder.

| Area | Entry points | Responsibility |
| --- | --- | --- |
| Runtime | [.meteor/release](../src/.meteor/release), [.meteor/packages](../src/.meteor/packages), [.meteor/versions](../src/.meteor/versions), [package.json](../src/package.json) | Meteor 1.4.0.1, browser and server, DDP subscriptions and methods, MongoDB, Blaze, FlowRouter, Bootstrap 3, AutoForm, Collection2 and Chart.js. No custom socket loop. |
| Shell and identity | [lib/routers.js](../src/lib/routers.js), [client/init.js](../src/client/init.js), [server/init.js](../src/server/init.js), [layouts](../src/client/views/layouts/), [styles](../src/client/syles/) | Public home, login, signed-in navigation, username and email signup, email hash for Gravatar. The directory really is named `syles`. |
| Storage | [lib/collections](../src/lib/collections/) | `GameSetup` is a reusable preset. `Game` stores a copy, demand schedule, host, seats, observers, status, round number and chat. `GameRound` stores one snapshot per round with four named role subdocuments. |
| Interaction | [GameMethods.js](../src/lib/methods/GameMethods.js), [GameRoundMethods.js](../src/lib/methods/GameRoundMethods.js), [publishers](../src/server/publishers/) | Shared Meteor methods handle commands and client predictions. Publications select records for reactive client views. |
| Simulation | [server/BeerGame.js](../src/server/BeerGame.js) | Initializes, stores decisions, advances when all four have acted and calculates inventory, backlog and costs. |
| Interface | [client/views/webpages](../src/client/views/webpages/) | Blaze HTML and helper/event pairs for index, lobby, setup forms, room, game, observers, chat and results. |

## From a preset to results

1. **Create or join.** The lobby lists waiting rooms and redirects users with an active game to their room. New and edit forms manage presets. `Game.loadSetup` copies the chosen setup into a new `inLobby` game, putting demand in `__initDemand` separately. The number of demand entries sets the length. Later edits to the preset don't change that game.
2. **Assign seats.** The creator facilitates. Other people join as observers and the host assigns Retailer, Wholesaler, Distributor and Factory. The normal UI expects a separate host plus four ready players. The host can inspect future demand. The room redirects to play on `inProgress` or to the lobby on cancellation.
3. **Decide.** The player table shows the current settlement and accepts an order. Observers can switch among the four tables. Chat is optional. Meteor propagates updates immediately, but simulation time advances in whole rounds. The displayed clock is local time, with no turn deadline.
4. **Finish.** After all four final orders, status changes to `finished`. [score.js](../src/client/views/webpages/score/score.js) ranks individuals by lowest cumulative cost and plots demand, cumulative costs, and a comparison of total cost, peak order and ending backlog. The live chart tab is a placeholder. There is no order history overlaid on demand, team objective, bot controller, campaign or map renderer.

## Exact timing to preserve for comparison

Orders go from customers through Retailer → Wholesaler → Distributor → Factory. Goods travel in reverse. Each round is settled **before** the player orders. [BeerGame.js](../src/server/BeerGame.js) lines 17–117 initialize, 119–200 accept orders, 208–331 advance and 333–420 calculate.

```text
available     = previous inventory + deliveries arriving now
owed          = previous backorder + incoming order
shipped       = min(available, owed)
inventory     = available - shipped
backorder     = owed - shipped
round cost    = inventory × holding rate + backorder × backlog rate
total cost    = previous total cost + round cost
```

- Round 1 applies the configured opening balances and delivery to every seat. Only the retailer receives customer demand. Other seats use the initial incoming order. In later rounds, the retailer reads the scheduled customer demand and other seats receive the previous round’s orders from downstream.
- An order placed in round t reaches the supplier in t+1. What the supplier ships in t+1 arrives in t+2. Stockouts defer the unfilled part. Factory production ordered in t arrives at the factory in t+2. Round 2 factory receipts are zero.
- **Pending** includes unshipped obligations. After initialization it is the supplier's current backorder plus current dispatch, or the factory's previous production order. The initial value is opening incoming order plus opening backlog for non-factory seats and zero for the factory. The running totals in the code do not determine the displayed number.
- With shipment visibility, the next receipt is shown. With demand visibility, the retailer previews the next customer value, and an upstream player can see a downstream order as soon as it is submitted. The sequence of clicks can therefore affect information available to decision makers.
- Zero counts as an order. The final round still requires submissions. They affect peak-order statistics but have no further inventory or cost consequence.

**Worked example.** With the [sample](../src/dbData/GameSetupDefault.js), a retailer order of 20 in round 1 reaches the wholesaler in round 2. The wholesaler has 15, ships 15 and owes 5. The retailer sees 20 pending even though only 15 will arrive in round 3. This is a reason to distinguish crates on the road from orders still waiting to ship.

## Reproducible teaching example

The sample starts each seat with 15 units, no opening orders, receipts or backlog, holding cost 1 and backlog cost 2 per unit per round. Demand is 4 for rounds 1–3 and 8 for rounds 4–40. Both previews and chat are off. The file declares a constant. No startup code inserts it into MongoDB.

The [tests](../tests/legacy/legacy-game.test.mjs) apply each rule to every seat for all 40 rounds, using the [original engine with in-memory storage](../tests/legacy/legacy-game.mjs). These are scripted experiments, not historical player records. Values within a cell follow retailer, wholesaler, distributor, factory order.

| Each seat orders | Peak orders | Cumulative costs | Chain cost | Ending backorders |
| --- | --- | --- | ---: | --- |
| New incoming order | 8, 8, 8, 8 | 292, 241, 190, 139 | 862 | 4, 3, 2, 1 |
| New incoming order plus entire outstanding backlog | 12, 26, 50, 80 | 592, 1,486, 2,833, 3,345 | 8,256 | 0, 0, 0, 0 |

In the second run, seats keep ordering against shortages while earlier orders are still on the way. Factory production requests peak at 80 in round 11 while customer demand stays at 8. The cheaper run ends with unmet demand. A useful debrief asks **which shortages were already covered by outstanding orders, and what did it cost to clear the rest?** The experiment does not establish an optimal strategy.

## Before hosting

These are source review findings. No deployed service or real user data was tested. Keep 1.0 local with disposable data until the following are addressed.

| Priority | Evidence and consequence | Remediation and regression check |
| --- | --- | --- |
| Critical | [UserPublisher.js](../src/server/publishers/UserPublisher.js) lines 1–53 publishes all profiles. `RoomUser` and `LobbyUser` return user documents without field limits or caller checks. Even though the current templates use `User`, those other publications are registered. Account documents can contain private service data. | Remove unused publications. Limit recipients to authorized participants and return only public identity fields. Verify outsiders get nothing and no view contains private account fields. See [Meteor accounts](https://guide.meteor.com/accounts.html). |
| High | [GameRoundPublisher.js](../src/server/publishers/GameRoundPublisher.js) lines 60–76 adds permissive `GameSetup.allow` rules alongside [ownership checks](../src/server/publishers/GameSetupPublisher.js). A permissive rule can authorize writes independently. | Remove duplicate rules and enforce owner and global-preset permissions in explicit methods. Test that one user cannot modify another's setup. See [Meteor collection permissions](https://docs.meteor.com/api/collections.html). |
| High | `GameRoundScore` returns every role without a finish or membership check. [GamePublisher.js](../src/server/publishers/GamePublisher.js) filters demand from `GameRoom` but leaves chat and room details available without checking membership. [GameMethods.js](../src/lib/methods/GameMethods.js) lines 2–66 also lack setup access, chat policy or join-phase checks. | Enforce membership, visibility, phase and input limits at each read and write. Verify active games stay private across all subscriptions, including after seat changes. See [Meteor's security guide](https://guide.meteor.com/security.html). |
| High | [room.js](../src/client/views/webpages/room/room.js) lines 260–272 counts ready players. Server start (GameMethods lines 122–139) checks host and phase only. Assignment accepts a position string. A missing or duplicate role or an abandoned seat can strand everyone. | Validate a full unique roster and readiness server-side. Initialize before exposing a running game. Specify reconnect, pause, substitution and cancellation. |
| High | [Order method](../src/lib/methods/GameRoundMethods.js) accepts parsed prefixes. `setOrder` has no expected turn, phase or previously-submitted guard. Reading completion, inserting the next round and incrementing the counter are separate writes. | Require bounded integers and a round identifier. Serialize transitions per match, persist once, and test repeated, stale, concurrent and post-finish commands. A second order overwrote the first in the local harness. Concurrent writes remain an untested risk. |
| High | [GameSetup.js](../src/lib/collections/GameSetup.js) lines 93–104 permits gaps and duplicates. Demand lookup assumes every number exists. A one-round game with demand preview on reads a missing second entry, reproduced locally. | Validate a nonempty contiguous schedule of nonnegative quantities and define an explicit end-of-schedule preview. Reject invalid setups before changing room status. |

## Maintenance and verification limits

- The role list repeats in the schema, order switch, round construction, publications, assignment menus, observer carousel, player helper, score calculations and four hardcoded ranking rows. The two optional shipping-delay settings are unused. Intermediate pending calculations at lines 247 and 262 use the wholesaler's dispatch, but lines 285–288 overwrite those values before storage. Test observable outcomes before porting any formula.
- Check empty states and startup order when restoring the UI. Chat iterates optional `messages` directly, the header references undeclared `currentRoute`, and the score callback reads game data before explicitly waiting for both subscriptions. Chart imports request `chart` while the npm manifest declares `chart.js`. Resolution on the historical toolchain is unverified.
- The original checkout had no automated test suite, npm lockfile, CI workflow or built bundle. `npm start` in `src/` stopped at `meteor: command not found` here. No historical runtime was installed. Login, Mongo persistence, schema hooks, live subscriptions, concurrent clients and rendering remain unverified.
- The Node tests run trusted repository code in a fresh context. They supply a prepared match and invoke `startGame` and `setOrder` directly. They bypass the DDP methods, accounts, collection permissions and networking. For a future integration check, use one host and four separate disposable player sessions, refresh one mid-round, submit zero, complete a short game and compare stored costs to a scripted replay.
