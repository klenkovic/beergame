# Working on Beergame

Kristijan Lenković and Mislav Miočević built the Meteor game as a university project to teach supply chains and the bullwhip effect. Keep that lesson visible in decisions about graphics, AI, scoring and multiplayer.

- [Beergame 2.0](docs/beergame-2.md) separates the requested features from design proposals, including the browser-first, single-player and FOSS decisions. TypeScript, PixiJS and Node.js 24 are agreed. Update the decision record there when choices are made.
- [Shortage rules proposal](docs/shortage-rules.md) records the current backorder behavior and proposed retail and business-order rules. Treat the proposed rules as future work.
- [Engine and campaign](docs/first-playable.md) describes the simulation shared by all browser games. Use `game/engine/maps.ts` for built-in presets and `game/engine/network.ts` for settlement. Online rooms live in `server/`. Keep the older cost-only simulator for earlier 2.0 API clients and reference tests.
- [Maps and supply networks](docs/networks.md) documents the editor, prices, demand, saves and room controls. Named designs live in `game/network-presets.ts`. Use `game/network-setup.ts`, `game/network-map.ts` and `game/network-game.ts` for all skirmishes. Campaign uses the same round UI with fixed goals. Rooms return sanitized maps via `networkBoard`. Verify parity with `tests/unified.test.mjs`.

Kristijan Lenković maintains this standalone Beergame 2.0 implementation under the [MIT license](LICENSE.md). The original project is [lines-hr/beergame](https://github.com/lines-hr/beergame).

## Working conventions

- Use Node 24. From the root run `npm ci`, `npm run dev`, `npm test` and `npm run build`. The latter runs type checking and produces `game/dist/`. Review locked direct and transitive dependencies for FOSS licenses and preserve notices. See [operations](docs/operations.md).
- When changing rules, specify when orders, shipments, production and charges take effect. Verify accounting, timing, replay and privacy with independent examples. Version saves when a rules change affects replay.
- Keep future demand and other seats' private information out of player and bot inputs. Only approved observers and the single director see live cross-site ledgers. Only the director can schedule future demand overrides. Test the data each role receives, including during reconnect and replay.
- Keep commands, implementation status and open decisions current as work lands. Avoid checking in build output, local data or generated IDE indexes.
