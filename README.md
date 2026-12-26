# Beergame 2.0

Beergame 2.0 is a round-based supply-chain simulation you can play solo or online with up to eight players, depending on the map. Play a solo campaign mission or skirmish, or host a multiplayer game with AI filling open seats. Each player manages one site and makes decisions with a limited view of the network. As those decisions ripple upstream, small changes in customer demand can cause much larger swings in orders. That’s the **bullwhip effect**.

## Play Beergame 2.0

Run from this fork’s root with Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the address Vite prints. The main menu opens first. **Continue** resumes your last solo skirmish or campaign mission. **View results** reopens a finished game. **Continue multiplayer** reconnects to a room in the same tab.

- **New game → Skirmish** and **Multiplayer → Host** offer River Town, Harbor Line, Twin Rivers and your saved maps. Choose your role, 2–100 rounds and demand for each shop. Expand **Stock, costs and AI** to set opening stock, holding and backorder costs and the default bot strategy. Solo players can close positions under **Active sites**.
- **[Map editor](docs/networks.md)** lets you adapt a built-in map or build your own with up to eight sites. **Save preset** adds a named map to both skirmish forms. Use JSON export and import to move designs between browsers. Guests receive the map from the host.
- **Each round**, set your next sale price and order from your suppliers or brew locally. The same board shows stock, pending orders, shipments, revenue and profit on every map. In results, choose a site and move the round slider to see how retail demand affected orders upstream.
- **Campaign** offers three missions with service and cost goals. Campaign progress is saved in this browser.
- **Multiplayer → Browse** lists live rooms. Select a public room to join. Locked private rooms require an invite link or **Join by code**. Choose visibility under **Host**. Use **Player slots** to reserve human seats, assign AI strategies, move or swap players, or close sites. The map previews the active routes. On a single chain the remaining neighbors trade directly. On branching maps keep a path from brewery to shop for each active site. River Town supports one to four active sites and Harbor Line one to eight.
- **Director** is a non-playing host option in Multiplayer. A director can schedule exact retail demand for one round or a range, independently for each network shop. At least one person must run a site.
- **Observer** and **Director** are also available when joining a lobby or live game with host approval. Both see live site ledgers, locked orders, controller names, and a graph of site orders against retail demand. Multiple observers can watch alongside one director.
- **Appearance** opens from the sun or moon in the header. Choose Light, Dark or System. The browser remembers the setting across games.
- **Explain round** shows what arrived and shipped, how much is still due, and why you were charged. **Order hint** walks through a possible decision. Zero skips the order.

Run `npm test` for the independent 2.0 suite. Run `npm run build` and `npm start` for a production build with Node.js rooms. See [hosting and Docker](docs/operations.md) for private network play, reconnect behavior and container setup.

## Project guide

- [Custom maps and pricing](docs/networks.md) covers the editor, setup, network rules and multiplayer examples.
- [Simulation guide](docs/first-playable.md) explains the engine, bots, turn timing and tests.
- [Project status and roadmap](docs/beergame-2.md) records what is playable, what to build next and what is still missing.
- [Shortage rules proposal](docs/shortage-rules.md) covers classic backorders, lost sales, pickup reservations and delivery deadlines.
- [Contributor context](AGENTS.md) gives future sessions a starting point.

## Origins

Beergame 2.0 grew out of the [2016 Beergame university project](https://github.com/lines-hr/beergame), where the original authors are credited.

## License

Beergame 2.0 is available under the [MIT license](LICENSE.md).
