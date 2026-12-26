# Shortage rules proposal

## What the game does today

Every unfilled request becomes a backorder, including walk-in retail demand and orders between businesses. A backorder is a commitment to supply cases later. It keeps its original price and is served before newer requests. The configured charge applies to each case still owed at the end of each round. The default is $2 per case, and setup already accepts $0. At $0 the commitment stays open without an automatic fee. The classic charge gives players a reason to clear shortages and makes the cost of waiting visible. See the [current settlement rules](networks.md#settlement-and-prices).

## Proposed play styles

Choose retail and business-order rules independently in skirmish setup. Keep classic backorders available on every map. Preserve existing map and campaign behavior by default.

| Rule | Where it applies | What happens when stock is insufficient |
| --- | --- | --- |
| Classic backorders | Retail or business orders | Keep the remainder open at the agreed price. Apply the configured per-round charge, which can be zero. |
| Retail lost sales | Local shoppers | Close the remainder immediately. Record missed cases and potential sales revenue. |
| Delivery deadline | Business orders | Keep the remainder open until the agreed arrival deadline. Cancel cases that cannot arrive in time. |
| Mixed retail | Local shoppers | Some unserved shoppers leave. The rest accept pickup by an agreed round, and any unfilled reservations expire at the end of that round. |

### Mixed retail

Start with two scenario settings, the share of unserved demand willing to wait and the number of rounds those customers will wait. Make the split deterministic with a documented rounding rule. Serve outstanding pickup commitments before new walk-ins, ordered by earliest deadline with a stable tie break. Customers may collect through the end of their promised round. Record the sale when the customer receives the beer, at the price agreed when they accepted the reservation. Charge no automatic waiting fee.

If 10 cases are requested and 6 are in stock, 6 sell immediately. With half the unserved demand willing to wait, 2 walk away and 2 reserve for pickup. If only 1 reserved case is collected before the deadline, the totals are 7 sold, 2 walkaways and 1 cancellation. Report missed revenue as a separate measure of sales that could have happened. Profit already reflects the lower sales revenue.

### Delivery deadlines between businesses

Show the promised arrival round before the buyer submits. Validate that the promised lead time covers order transmission and shipping on the chosen route. An order placed in round 1 with a round 4 deadline may ship in round 2 on a two-round route. If only 6 of 10 cases can arrive on time, the remaining 4 expire. Do not send shipments that would arrive after the deadline. Close the remainder at the last settlement when an on-time dispatch is possible, updating the supplier’s backorders and the buyer’s pending supply together. On-time shipments already in transit remain pending until receipt. Keep the existing dispatch accounting for fulfilled cases. Cancellation creates neither a purchase charge nor a sale. The buyer can reorder or choose another supplier in a subsequent decision.

## Implementation and playtesting

1. Add **Retail lost sales** alongside **Classic backorders**, with business-order backorders still available at $0. Keep attempted demand visible in each site’s own ledger. Show cases requested, sold, owed and lost separately, and compare service, profit and upstream orders across otherwise identical games.
2. Add **Mixed retail** pickup reservations. Test pickup on the deadline, partial pickup, expiration, priority over new walk-ins and preservation of the agreed price.
3. Add **Delivery deadline** for business orders. Test partial shipments and the last permissible dispatch on routes of different lengths. Verify that pending supply, cancellation quantities and both sides of the trade agree.

Use the shared engine in solo and hosted games. Save rule settings in map presets and version match replays when settlement behavior changes. Update the player, bot and observer views and check that reconnects show the correct settled records without exposing future demand or other sites’ private decisions. Define how unresolved commitments are reported at the final settlement, and keep immediate retail service and fulfillment by the promised round as distinct measures.

The split’s rounding rule, default patience and whether business deadlines belong to the scenario or each route are open choices. Later experiments could add customer substitution between shops, hide attempted demand to teach how stockouts distort sales data, or model a separate contract fee after a missed promise. The first proposed deadline mode uses cancellation on its own.
