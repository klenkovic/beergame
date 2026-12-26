# Maps and supply networks

## Save and play a map

1. Open **Map editor** on the main menu. Start with Twin Rivers, choose **Load built-in map** for any of the three starting layouts or import an exported design. Choose a **Map name**, set **Rounds** from 2 to 100 and edit sites and routes.
2. Select each shop to set its starting price and **Demand per round**. Enter 1–100 whole numbers from 0 to 999, separated by commas. A single number gives steady base demand. For example, `4, 4, 8` yields 4, 4, 8, 4, 4, 8 over six rounds at the starting price. Longer sequences stop at the last round. Open **How pricing and profit work** and try another price to preview its effect without changing the map.
3. Choose **Save preset**. A new name saves a copy. Existing names ignore capitalization and surrounding spaces, and replacement requires confirmation. Select a map under **Saved maps** to load or delete it. **Play skirmish** starts a solo game directly from the current draft.
4. For solo play, choose **New game → Skirmish → Map**. For online play, choose **Multiplayer → Host → Map**. River Town, Harbor Line and Twin Rivers are always available. Your designs appear under **Saved maps**. Select a site in the diagram or use **Your role**. Multiplayer hosts may also choose **Director**.
5. Adjust the round count and each shop’s base demand for this match. Expand **Stock, costs and AI** to adjust opening stock, holding and backorder rates (0–9,999 each) and AI strategy. **Reset defaults** restores those settings, length and demand from the preset. The match takes a copy so changing or deleting a preset leaves existing games intact.

In solo setup, expand **Active sites** to close sites. Choosing a closed site as your role reopens it. In multiplayer, use **Player slots** after creating the room. On any single chain the remaining neighbors trade directly, retaining the longest shipping delay along the skipped section. The new retail endpoint inherits shop demand. A lone site brews locally and serves customers. On branching maps a closure removes all routes touching that site. Each remaining site must still have a path from a brewery to a shop. For example, closing South Depot in Twin Rivers leaves Riverside connected to Central Depot. Closing Riverside by itself strands South Depot. Reopen Riverside or close South Depot too.

## Hosted games

The host sends the map when creating the room. Guests can join through the room browser or an invite without installing the design. Public listings show the map name. Private listings use a generic label and require an invite. Vacant open seats use the chosen default strategy at launch. Hosts can also assign an individual strategy to a slot. Human-only slots require a player. At least one person must play a site. See [room controls](operations.md#rooms) for moving people, access approval and reconnecting.

Use **Submit decision** to lock all quantities and the next sale price together. A skipped order still submits a price. The server advances once all humans have submitted. Other players see readiness and current posted prices. A refresh followed by **Continue multiplayer** in the same tab recovers the locked decision. If a player leaves after submitting, their decision still applies. The room’s default AI takes over on the next decision and keeps the last posted price.

Approved observers and the single director see all ledgers, locked decisions, route activity and history. Choose a site or round to inspect trades. The director can select a shop and specify exact demand of 0–9,999 cases for one unsettled round or an inclusive range. This replaces the price-adjusted quantity for those rounds only. **Use map default** restores price-sensitive demand at the original position in the sequence. Scheduled overrides remain private to the director until settlement. For example, setting round 2 to 27 cases at Old Town gives exactly 27 requests even if the shop doubles its price. Riverside is unaffected.

## Try Twin Rivers

Select **Twin Rivers** in skirmish setup and choose **Central Depot** as **Your role**. For the steps below, use the default length and demand, with Market AI at every other site. The depot can buy from both breweries and sell to both shops. Try editing the example to compare another set of routes.

1. Order five cases from Hill Brewery at $4 each and three from Lake Brewery at $3. Keep the sale price at $7.
2. In round 2 the breweries can dispatch the entire order from opening stock. Purchases cost $29. The eight cases remain pending until delivery.
3. Skip new orders. In round 3 the five cases from Hill arrive. Lake takes one shipping round longer. Its three cases arrive in round 4.
4. Raise your sale price in round 4 and compare Riverside’s orders from round 5 onward. Use the site history in the results to see what Riverside ordered. Compare your results with a second run using the original price. The final chart shows the selected site's orders against aggregate demand across all shops.

## Design and storage

Drag sites or use arrow keys to position them. **Connect** takes a supplier first and a customer second. The route form provides the same operation. Select a route to edit its delay or remove it. Select a shop to edit its repeating base demand. **Undo** reverses recent edits, including importing a network or restoring the example.

A playable design has 1–8 sites. A sole shop has its own production. Breweries produce, depots buy and resell, and shops sell to external consumers. On larger maps each site must lie on at least one route from a brewery to a shop. Branches, converging routes, direct brewery-to-shop links and independent chains are supported. Self-links, duplicate routes and cycles are rejected. Positions affect only the diagram. Each link has its own shipping delay of 1–4 rounds.

The browser stores named presets, the latest recoverable draft, campaign unlocks and one solo match independently. **Continue** resumes the last solo game on any map and **View results** reopens its results. The unified release clears the old separate game saves, campaign progress and previous room token on load. It keeps designs, the editor draft and appearance preferences. Clearing all site data also deletes local designs. Multiplayer games live in server memory and expire on restart or after two idle hours.

Use **Export** to transfer a design as JSON and **Import** to load it into the editor on another device. Imported files are limited to 64 KiB. Choose **Save preset** there to add it to the map selectors. Files contain the design including shop schedules, with no match history. The solo save at `beergame-game-v3` holds a version 2 session with the starting design, controlled site, submitted decisions and optional mission index. Replay runs deterministic AI. Campaign restores use the fixed mission map and role. Change the version if a rule change affects replay.

## Settlement and prices

Each site starts with 15 cases by default. Round 1 settles before players make a decision. An N-round game has N settlements and N − 1 decisions per site. For example, a 7-round game ends at settlement 7, after the decision in round 6. In decision round R the player sets a sale price of $1–99 for R+1 and requests 0–9,999 whole cases separately from each supplier. Zero creates no request.

- **Orders** use the supplier's price posted in R and reach it in R+1. The quote survives backorders and partial fulfillment. New prices affect orders placed in R+1, which reach the supplier in R+2.
- **Production** ordered in R costs $2 per case in R+1 and reaches the brewery's stock in R+2.
- **Retail demand** in each round uses that shop's own repeated base sequence and current price. Multiply the base quantity by 2 minus the ratio of current to starting price. Round to the nearest whole case, with ties rounded up, and floor at zero. At a shop with a starting price of $10 and base demand of 8, a price of $15 gives demand of 4. This is a teaching assumption.
- **Allocation** processes receipts before filling the oldest requests. Requests of the same age share scarce stock in proportion to quantity. Remaining whole cases go to the largest fractional shares, breaking ties by buyer ID. Requests keep their original price and age until fulfilled.
- **Shipments** dispatched in R arrive in R plus the route delay. At dispatch, the supplier records revenue and the buyer records an equal purchase cost. Pending units include unfilled requests and goods in transit. A shop earns retail revenue when it hands beer to its customers.
- **Profit** is sales revenue less purchases or brewing, holding costs of $1 per remaining case and backlog costs of $2 per unfilled case. These default rates can be changed in setup and apply every settlement. Internal payments cancel across the network. The starting inventory is free. Remaining stock has no terminal sale value.
- **Market AI** keeps its current sale price, replaces incoming demand and skips routes that cannot deliver by the final settlement or cost more than its sale price. It minimizes posted price plus $1 per round of lead time and splits tied offers evenly. This comparison adds no freight charge. [Echo, Planner and Overreact](first-playable.md#ai-and-campaign) use the same price comparison with different quantities and allow late deliveries.

The [simulation](../game/engine/network.ts) exposes a detached site ledger, posted prices and supply options to each decision maker. A player sees their own shipments, receipts and trading partners. The [solo controller](../game/engine/network-solo.ts) releases full results only at completion. Local editor users can always inspect their own scenario design outside the match.

## Implementation and verification

[Preset storage](../game/network-presets.ts) keeps one validated design per name, separate from the editor draft. [Skirmish setup](../game/network-setup.ts) supplies both forms. The [room service](../server/rooms.ts) validates incoming designs again and sends the public rules, terrain, geometry, names, routes and starting prices in map snapshots. The player view carries their own history, live prices and lead times. Only approved viewers and players at completion receive the full network ledger. A host who created the map may already know the schedule.

Use `node --test tests/unified.test.mjs tests/presets.test.mjs tests/network*.test.mjs tests/live.test.mjs` to check preset storage, pricing and timing, replay, room permissions, director overrides and live reconnects. Run `npm test` for the whole 2.0 suite. To compare solo and multiplayer, use the same preset, play the same site, leave the other seats to Market AI and submit identical decisions without director overrides. The final ledgers should match.

### Verify a saved map in both modes

1. Save a copy of Twin Rivers as **Classroom Delta** with 7 rounds and Old Town demand of `5, 6, 9`. Reload the page and check that the map appears under **Saved maps** in both setup forms.
2. Start a solo skirmish as Old Town with 4 rounds and demand of `14, 2`. Keep the sale price at $12. Old Town should see demand of 14 in round 1 and 2 in round 2. Use **Continue** after reloading to check that play resumes at round 2.
3. Host the saved map and check that setup still shows 7 rounds and `5, 6, 9`. Join from a separate browser profile as Old Town. From Central Depot, split an order across the two breweries and set a new price. Reload the host tab before Old Town submits. **Continue multiplayer** should restore both quantities and the next price while the guest sees only readiness and the current posted price.
4. Approve a director from another session. Before round 2 settles, set Old Town demand to 27 for that round. Submit a sale price of $24 for Old Town in round 1. Its round 2 demand should be 27 despite the higher price. Riverside should follow its own schedule. Finish the game and check that both players can review the full results.
