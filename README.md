# Beergame

Kristijan Lenković and Mislav Miočević built Beergame as a university project. Four players run a supply chain in real time. Each sees only part of the system, so a small change in customer demand can turn into a large swing in factory orders. That is the **bullwhip effect**.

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
- [Original game review](docs/legacy-review.md) covers the Meteor implementation, reference scores and issues to address before hosting the legacy app.
- [Contributor context](AGENTS.md) gives future sessions a starting point.

## Historical Meteor setup

The instructions below describe the 2016 workflow for Meteor 1.4.0.1. They have not been verified on current systems. Keep this version local with disposable accounts and data. Read the [hosting risks](docs/legacy-review.md#before-hosting) before considering deployment.

### Prerequisites

In order to run this app in development env, you must install **Meteor**:

```
$ curl https://install.meteor.com/ | sh
```

### Installing

A step by step series of examples that tell you have to get a development env running.

First, you need to download the git repository

```
$ git clone git@github.com:lines-hr/beergame.git
```

Start the local server by executing next commands:

```
$ cd beergame/src
$ npm install
$ meteor
```

### Historical build and deployment

To build a Beergame app, execute these commands under **src** directory:
```
$ npm install --production
$ meteor build ../build --architecture os.linux.x86_64
```

This will provide you with a bundled application .tar.gz in **build** directory which you can extract and run without the meteor tool. The environment you choose will need the correct version of Node.js and connectivity to a MongoDB server.

Depending on the version of Meteor you are using, you should install the proper version of node using the appropriate installation process for your platform.

 * Node 4.4.7 for Meteor 1.4.x
 * Node 0.10.43 for Meteor 1.3.x and earlier

You can then run the application by invoking node with a **ROOT_URL**, and **MONGO_URL**.
```
$ cd my_build_bundle_directory
$ (cd programs/server && npm install)
$ MONGO_URL=mongodb://localhost:27017/myapp ROOT_URL=http://my-app.com node main.js
```
 * **ROOT_URL** is the base URL for your Meteor project
 * **MONGO_URL** is a [Mongo connection string](https://docs.mongodb.com/manual/reference/connection-string/) URI supplied by the MongoDB provider.

## Authors

* **Kristijan Lenković** - [LinkedIn](https://www.linkedin.com/in/klenkovic)
* **Mislav Miočević** - [LinkedIn](https://www.linkedin.com/in/mislavmiocevic)

## License

Beergame is available under the [MIT license](http://opensource.org/licenses/MIT).
