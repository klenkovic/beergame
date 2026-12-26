# Running Beergame 2.0

Install Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm test
npm run build
npm start
```

Open [the game](http://127.0.0.1:8080/). The Node process serves the built browser app, license notices and the room API. `HOST` defaults to `127.0.0.1` and `PORT` to `8080`. For a private LAN session use `HOST=0.0.0.0 npm start` and open the server's LAN address in the host browser before copying the invite. A link to localhost works only on the host machine.

For development use `npm run dev`. For a local preview after building, use `npm run preview`. Both run the same room handlers inside Vite. Each process has its own room registry. Serving only `game/dist/` supports solo play. Multiplayer needs three same-origin routes. Forward `POST /api/room` and WebSocket upgrades at `/api/live` and `/api/rooms` to the same process. Preserve the external Host and Origin headers, enable HTTP/1.1 upgrade forwarding and allow more than 30 seconds of idle time. Use HTTPS for public hosting. The browser selects `wss://` on HTTPS pages.

## Rooms

**Multiplayer → Browse** subscribes to the read-only room directory over `/api/rooms`. Public entries include the host name and invitation code. Public rooms include the map name. Private entries are disabled and show a generic “Private map” label, game length, player count, available seats and game status. Completed and expired rooms drop out of the list. Choose visibility when hosting. Rooms default to private. Share a private room code or invitation only with intended participants.

A room code lets players inspect the roster and claim an open seat before launch. The browser stores a private seat token in session storage. After reloading the same tab, select **Continue multiplayer** on the main menu to recover the seat and any locked decision, including supplier quantities and the next sale price. While the menu is open the room stays disconnected and normal offline replacement rules apply. Closing a tab can lose that token. Guests should use separate browser sessions for local testing.

The host manages **Player slots** in the lobby. An open slot accepts a person and defaults to the room AI if vacant at launch. A human-only slot blocks launch until claimed. AI slots run the chosen policy and closed slots disappear from the simulation. The host can play a site or direct the game. At least one person must run a site at launch. Moving a person exchanges their assignment with the destination, including a closed slot or AI. Replacing a guest with a non-player setting revokes their token after confirmation. Lobby edits carry a revision so a late edit cannot evict someone who just joined. The chain locks at launch.

**Host → Map** includes River Town, Harbor Line, Twin Rivers and every [saved preset](networks.md). Only the host needs the design. Set length, shop demand, opening stock, costs and default AI before creating a room. The server validates the map, strips extra fields and keeps shop schedules private. Guests receive a copy of the playable board. Their preset libraries stay unchanged. Closing sites on a single path connects the remaining neighbors directly. Branch closures remove the affected routes and may strand other sites. Restore a complete path for each active site before launch. The director can override actual demand by shop before settlement.

The browser uses HTTP to create, inspect or join a room. It opens a native WebSocket and sends the room code and seat token in the first JSON message. The server binds the connection to that seat. Access decisions, demand changes, lobby edits, start, order, replace and leave actions use this connection. All browser-created rooms use the network protocol. The server accepts one `decision` per round containing a posted price for the next round and a quantity for each supplier. The HTTP API remains compatible with existing clients. Both paths trigger immediate private updates. Allow HTTP bodies up to 64 KiB for network creation. Other commands and inbound WebSocket messages have a 4 KiB limit.

The server sends WebSocket pings every 15 seconds. Only incoming activity refreshes a seat. A lost connection triggers automatic retries with delays from half a second up to eight seconds. Reconnecting fetches the latest private state, so a lost acknowledgement cannot cause a second order. If a submission never reached the server, the order form reopens.

The server serializes decisions in a single process. Identical retries for the open or just-committed round are safe. Other players see readiness flags. Among players only the owner sees their locked quantities and next price. The full ledger opens to players at the end.

A seat becomes eligible for host-initiated replacement after 60 seconds without activity, detected on the next heartbeat or action. If the host disconnects, an active member inherits the room. Explicitly leaving during play gives the seat to the default AI. The last site player leaving ends the room. Rooms expire after two idle hours and disappear on restart. Run one replica. A shared durable store would be necessary to preserve active games across instances or restarts.

## Observers and directors

For a classroom session, choose **Multiplayer → Host → Your role → Director**. Share the regular room invite. People can choose **Observer** when joining, including after launch. A playing host can also admit a director. Viewing requests appear in the host’s room controls. Approve only people you recognize, as names are self-reported. Expand the audience list to remove viewing access. Rooms allow one approved director and multiple observers, with a limit of 100 viewing sessions including requests. Leaving releases a viewing role. A disconnected viewer can reconnect with their tab token until removed.

Observers and the director see all sites, including human orders and next prices as they lock. AI decisions appear when the round commits. Select a round for the entire chain or a site for its history. The chart compares retail demand with orders from that site. A host who plays a site retains normal player visibility. Neither viewing role counts toward map capacity or the round’s readiness check.

Only the director can change **Retail demand**. From the lobby, round 1 is editable. During play the earliest editable round is the next one. Enter a round, an optional inclusive end and 0–9,999 cases per round. **Use map default** restores the original values in the selected range. Choose an active shop. On a single chain scheduled changes follow the retail endpoint if the host closes or reopens sites in the lobby. An override fixes the actual quantity regardless of price. Resetting it restores that shop’s price-sensitive demand. The server rejects the entire edit if any selected round has settled. Scheduled changes persist when a director leaves and are visible only to the director until settlement.

## Container

The image builds the client and runs the same Node server as an unprivileged user. Docker and rootless Podman accept the following commands with their respective CLI names.

```sh
docker build --tag beergame:local .
docker run --rm --init --read-only --publish 127.0.0.1:8080:8080 beergame:local
```

The [CI workflow](../.github/workflows/game.yml) runs the 2.0 tests, builds the image with type checking, and exercises the page, JavaScript and live multiplayer against the running container. To check a local server, run `BEERGAME_TEST_URL=http://127.0.0.1:8080 node --test tests/live.test.mjs`. Images stay on the CI runner.
