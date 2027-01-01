# Beergame 2.0

Beergame 2.0 runs in the browser with TypeScript, PixiJS and a Node.js server for online rooms. This fork is the development repository and may be renamed later. The university game inspired the teaching objective. The new rules, implementation and tests stand on their own.

## What we want players to learn

A shop sells four more cases a week. Several weeks later the brewery requests ten times what the shop sells. Where did the extra orders come from? Give players a chance to cause that surge, see it travel, then rerun the same week with a different decision. A quiet chain is also a valid result.

**Project goals** — preserve the educational supply-chain game and real-time multiplayer, support one to eight players, add AI for solo play, offer multiple maps, skirmishes and a single-player campaign, and replace the table-only presentation with graphics. Keep the ability to tune demand, costs and information.

Each player runs one site. A playing host has ordinary player visibility. A director can host without playing. The host can move or swap players, reserve seats for humans, choose an AI policy per site and close positions. Open seats default to AI at launch. Capacity is independent of chain length. River Town supports one to four active sites and Harbor Line one to eight. Campaign layouts remain fixed for consistent scoring.

Observers and one director can follow all active sites, including locked decisions and round history. They occupy no sites and submit no orders. The host approves viewing requests. Only the director can override retail demand for unsettled rounds. A player or bot receives only its own ledger until results open. See [room controls](operations.md#observers-and-directors).

**Map and gameplay decision.** River Town, Harbor Line, Twin Rivers and user designs are all presets for one simulation. The [map editor](networks.md) loads any of them. Solo and hosted skirmishes share setup, including 2–100 rounds, independent shop schedules, opening stock, costs and AI strategy. Every map uses the same decision form, shipment display, price rules and results. The number of suppliers and customers determines how many rows appear. Campaign missions reuse the same round screen with fixed layouts and additional service and cost goals.

The browser keeps one resumable solo game across all maps and missions. This change discards previous match saves, mission progress and room tokens. Saved designs and drafts remain available. Hosted rooms receive validated copies of the map and return public settings without the demand schedules.

## Language decision

Players can switch between English and Croatian using the flags beside the theme control. The first visit uses the first supported browser language, with English as the fallback. An explicit choice is stored in this browser under `beergame-language`. If storage is blocked, the choice lasts for the current page.

Language belongs to each player. Changing it keeps the current round, unsent quantities, editor history and room connection. Saves and room messages keep their existing map names, role IDs, strategies and dollar amounts. The client translates built-in labels for display. Approved viewers receive the first round a computer took over each site so they can distinguish strategy labels from player names in the history.

## Platform decision

We agreed to start with a **browser game designed for laptops and tablets**, with a compact phone layout tested from the first prototype. A teacher can share a link with a class, and a friend can take an open seat without installing anything. The main challenge is helping people read the flow of goods and make a decision together. A 2D board and normal text controls serve both tasks.

| First release | Best fit | What to prove before choosing it |
| --- | --- | --- |
| Browser | Fast classroom setup, invite links, mixed devices, quick playtests | Can people join, order and read the map on ordinary student devices? Can a suspended tab resume without losing a turn? |
| iOS and Android | Short solo missions, touch-first play, players returning between sessions | Can a player see the relevant shipment, backlog and order control on a phone without panning back and forth? Will they return for another mission? |
| Desktop via Steam | A campaign-led strategy game with longer sessions, detailed maps and offline saves | Do players voluntarily replay missions and want a standalone game? Is there enough depth for a desktop release? |

### Browser graphics

| Option | What it provides | Fit for the first playable |
| --- | --- | --- |
| Phaser | Scenes, cameras, input, tweens, tilemaps and sprite animation | Best fit if the map needs substantial camera work, layered scenes or many animated routes. Implement the board with the MIT-licensed core. [Phaser source and license](https://github.com/phaserjs/phaser) |
| PixiJS | Scene graph, sprites, asset loading, pointer events and WebGL/WebGPU renderers | Best fit for one illustrated board alongside HTML controls and charts. Own scene transitions and coordinate animations in the presentation layer. [PixiJS source and license](https://github.com/pixijs/pixijs) |
| Canvas 2D and HTML | Standard browser APIs with no extra rendering dependency | Enough for an early board with clickable sites and simple paths. Revisit when camera, animation and input code starts to grow. |
| Godot | MIT-licensed engine with its own editor and web export workflow | Worth revisiting if the game shifts toward editor-authored worlds or native desktop. It is a larger workflow change for a game built around a browser interface. [Godot license and FAQ](https://docs.godotengine.org/en/stable/about/faq.html) |

Keep the headless simulation independent of the renderer. The shared board places interactive SVG sites, order envelopes and shipments over locally drawn landscapes. PixiJS remains available for the earlier 2.0 room client. Test highlighting one site, moving one shipment on its route and keeping the order controls readable at phone width. Phaser is a good choice if the prototype needs its built-in camera and animation systems. Store scenario data and save files in versioned JSON and keep art in standard formats.

### Simulation and server

The browser runs solo sessions locally. The Node.js room service uses the same [simulation](first-playable.md) to settle multiplayer rounds and return private snapshots. The browser uses HTTP for room entry and native WebSockets for gameplay. The Node.js server uses the MIT-licensed `ws` package to push private snapshots when a room changes. One process owns the session registry. See [operations](operations.md) for deployment limits.

### FOSS and portability

Use only FOSS software dependencies, including build tools and transitive packages. Review their licenses when adding dependencies, commit lockfile updates and preserve required notices. Build with local tooling and keep deployment portable through static files and standard protocols. Keep paid editors, hosted APIs and proprietary SDKs out of the required workflow. An AI tool used to author the code is outside the game's dependency chain.


A web build leaves routes to [Capacitor on iOS and Android](https://capacitorjs.com/docs) or [Electron on desktop](https://www.electronjs.org/docs/latest/). Both paths need packaging, platform-specific input and lifecycle work, profiling and device tests. A desktop wrapper alone does not complete [Steam's store and build review](https://partner.steamgames.com/doc/store/review_process). Prototype one target at a time. If the campaign becomes the primary product and classrooms are secondary, revisit desktop first.

## What a turn should feel like

Picture a miniature riverside brewery town seen from a fixed three-quarter angle. Copper tanks, a rail depot, a warehouse and a corner shop have distinct silhouettes. A paper order travels toward the brewery. A truck carrying cases travels toward the shop. The player can click a shipment to learn when it will arrive, subject to the scenario's visibility rules.

- **Read.** Stack crates on the player's loading dock, pin unfilled requests to a ticket rail, and show dispatched goods separately from unconfirmed supply when permitted. Always pair symbols with exact numbers and units. Remote sites have neutral activity when private. Even a pile of crates can give away another player's stock.
- **Decide.** Pin the player's order control beside the board. Show arrivals, new requests, what shipped, what is still owed and the cost of holding or missing a case. Accept zero. Confirm the submitted quantity and show who is ready without exposing orders.
- **Resolve.** Animate the actual batch departing or arriving once the turn resolves. Allow skip and reduced motion. On a phone, keep the selected site and order control visible with a compact route overview. Support keyboard use, high contrast and an equivalent text ledger.
- **Explain.** After the game, reveal demand and each site's orders on a shared time axis. Scrub back from a spike to the decisions, outstanding orders and delayed deliveries. Separate cost from units. Offer a rematch with exactly the same demand and one change, such as sharing shipment information.

## Implemented today

- **Skirmish** supports solo play and public or invite-only multiplayer with bots. Every map reports profit and operating costs and offers Market, Echo, Overreact and Planner AI.
- **Campaign** follows a retailer, wholesaler and distributor through three missions. Each has a team cost ceiling and local on-time service target. The thresholds are initial playtest values.
- **Engine** tracks individual unfilled requests, dispatches and production. All games finish at the final settlement. The historical 40-round implementation asked for an additional order after the last charge. The new implementation omits that decision.
- **Architecture** uses TypeScript for the simulation, Canvas and SVG for the shared map and Node.js for online rooms. The game has no required hosted services. The original Meteor app is available in the [original repository](https://github.com/lines-hr/beergame).

## Proposed next work

1. **Shortage rules.** Keep classic backorders and add retail lost sales first. Follow with mixed retail demand, where some customers wait for pickup, and promised delivery deadlines for business orders. Compare the same map and demand with each rule. [Shortage rules proposal](shortage-rules.md)
2. **Player and classroom playtests.** See whether new players can explain stock, pending supply and cases owed after one round. Use the existing results chart and round slider to check whether they can trace a demand spike upstream. Use those sessions to tune AI and campaign goals.
3. **Board improvements.** Prototype the crate counts, order tickets and shipment details described above. Check that the added detail is readable on phones and that the board preserves each player’s information limits.

## Still missing

- **Persistent rooms.** A reload can reconnect to a live room from the same tab. Server restarts erase rooms, and the room registry runs in one process. A durable shared store is a separate hosting decision. [Operations](operations.md)
- **Shared map library.** Maps live in the browser or transfer as JSON. Classroom sharing beyond file exchange is still an open product decision. [Map editor](networks.md)
- **Native distribution.** Browser play is available today. iOS, Android and Steam packaging and device testing remain future work.

## Open design questions

- How well do new players distinguish stock, pending deliveries and requests they owe after their first skirmish?
- Which missions need a different service target or budget after human playtesting?
- Should players be able to prioritize specific customers over the default proportional allocation?
- Do teachers need a shared map library beyond local presets and JSON exchange?
- Which distribution channel fits the audience after browser playtests?
