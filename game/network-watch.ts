import { cash, controllerName, displayMap, hr, t } from './i18n.ts'
import './network-watch.css'
import type { Account, Network } from './engine/network-types.ts'
import type { LiveCommand, RoomState } from './protocol.ts'
import { createNetworkMap } from './network-map.ts'
import { watchPanel, watchRenderer } from './watch.ts'

const headings = () => [t('Price'), t('Next price'), t('Demand'), t('Ordered'), t('Stock'), t('Backorders'), t('Pending'), t('Received'),
  t('Shipped'), t('Revenue'), t('Supply cost'), t('Operating cost'), t('Profit'), t('Total profit')]
const ordered = (account: Account) => account.orders && Object.values(account.orders).reduce((a, b) => a + b, 0)
const retail = (row: Record<string, Account>) =>
  Object.values(row).reduce((total, a) => total + (a.buyers.customers?.demand ?? 0), 0)

function ledgerRow(room: RoomState, id: string, a: Account, title: string) {
  const tr = document.createElement('tr')
  const who = tr.insertCell()
  who.textContent = title
  const name = document.createElement('span')
  name.textContent = controllerName(room, a.round, id)
  who.append(name)
  const pending = a.round === room.settings.rounds ? '—' : t('Waiting')
  const values = [cash(a.price), a.nextPrice === undefined ? pending : cash(a.nextPrice), a.demand, ordered(a) ?? pending,
    a.stock, a.backlog, a.pending, a.received, a.shipped, cash(a.revenue), cash(a.purchases),
    cash(a.operating), cash(a.profit), cash(a.totalProfit)]
  for (const value of values) tr.insertCell().textContent = String(value)
  if (a.backlog) tr.cells[6].className = 'watch-debt'
  if (a.orders) tr.cells[4].className = 'watch-locked'
  return tr
}

function routeRow(name: string, ...cases: (number | string)[]) {
  const tr = document.createElement('tr')
  for (const value of [name, ...cases]) tr.insertCell().textContent = String(value)
  return tr
}

function dashboard(host: HTMLElement, send: (action: LiveCommand) => void, initial: RoomState) {
  const { el, round, site, update, chart } = watchPanel(host, send, initial, headings())
  el('watch-totals').innerHTML = `
    <div><dt>${t('Retail demand')}</dt><dd></dd></div>
    <div><dt>${t('Total stock')}</dt><dd></dd></div>
    <div><dt>${t('Backorders')}</dt><dd></dd></div>
    <div><dt>${t('Team profit to date')}</dt><dd></dd></div>`
  const totals = el('watch-totals').querySelectorAll('dd')
  const detail = document.createElement('div')
  detail.id = 'watch-routes'
  detail.innerHTML = `
    <div id="watch-map"></div>
    <div>
      <b id="watch-route-title"></b>
      <div class="scroller" tabindex="0">
        <table aria-label="${t('Purchases and production')}">
          <thead><tr><th>${t('Supplier')}</th><th>${t('Ordered')}</th><th>${t('Received')}</th><th>${t('Pending')}</th></tr></thead>
          <tbody id="watch-suppliers"></tbody>
        </table>
      </div>
      <div class="scroller" tabindex="0">
        <table aria-label="${t('Sales')}">
          <thead><tr><th>${t('Customer')}</th><th>${t('Demand')}</th><th>${t('Shipped')}</th><th>${t('Still owed')}</th></tr></thead>
          <tbody id="watch-buyers"></tbody>
        </table>
      </div>
      <p>${hr ? 'Odaberi lokaciju na karti za pregled trgovanja i povijesti. Strelice pokazuju trajanje dostave. Narudžbi treba još jedan krug da stigne do dobavljača.'
        : 'Choose a site on the map to inspect its trades and history. Each arrow shows shipping time. Orders take one extra round to reach the supplier.'}</p>
    </div>`
  el('watch-key').before(detail)
  el('watch-key').firstElementChild!.textContent = t('All shops’ demand')
  let room = initial
  let mapKey = ''

  function showTrades(board: Network, row: Record<string, Account>) {
    const name = (id: string) => board.sites.find(s => s.id === id)?.name ?? t('Local customers')
    const id = site.value
    const a = row[id]
    el('watch-route-title').textContent = name(id) + ' · ' + t('Round') + ' ' + a.round
    const empty = a.round === board.rounds ? '—' : t('Waiting')
    el('watch-suppliers').replaceChildren(...Object.entries(a.suppliers).map(([from, supplier]) =>
      routeRow(from === id ? t('Production') : name(from), a.orders?.[from] ?? empty, supplier.received, supplier.pending)))
    el('watch-buyers').replaceChildren(...Object.entries(a.buyers).map(([to, buyer]) =>
      routeRow(name(to), buyer.demand, buyer.shipped, buyer.backlog)))

    // Late submissions can update the order ledger, but cannot change a
    // settled shipment. Let the delivery animations finish uninterrupted.
    const key = id + ':' + a.round
    if (mapKey === key) return
    mapKey = key
    const flows: Record<string, number> = {}
    for (const [from, supplier] of Object.entries(a.suppliers)) flows[from + ':' + id] = supplier.received
    for (const [to, buyer] of Object.entries(a.buyers)) flows[id + ':' + to] = buyer.shipped
    createNetworkMap(el('watch-map'), board, {
      selected: id, flows,
      prices: Object.fromEntries(board.sites.map(s => [s.id, row[s.id].price])),
      onSelect(selected) {
        site.value = selected
        show()
      },
    })
  }

  function show() {
    const rows = room.networkLedger
    if (!rows?.length || room.settings.map !== 'network') return
    const board = displayMap(room.settings.network)
    if (!site.options.length) {
      for (const s of board.sites) site.add(new Option(s.name, s.id))
    }
    const row = rows[Number(round.value) - 1] ?? rows.at(-1)!
    const sum = (field: 'stock' | 'backlog' | 'totalProfit') => Object.values(row).reduce((n, a) => n + a[field], 0)
    const values = [retail(row), sum('stock'), sum('backlog'), cash(sum('totalProfit'))]
    totals.forEach((element, index) => { element.textContent = String(values[index]) })
    el('watch-sites').replaceChildren(...board.sites.map(s => ledgerRow(room, s.id, row[s.id], s.name)))
    showTrades(board, row)
    chart(rows.map(retail), rows.map(r => ordered(r[site.value])))
    el('watch-history').replaceChildren(...rows.slice().reverse().map(r => {
      const account = r[site.value]
      return ledgerRow(room, site.value, account, String(account.round))
    }))
  }
  round.onchange = site.onchange = show
  return (snapshot: RoomState) => {
    room = snapshot
    update(room, room.networkLedger?.length ?? 0)
    show()
  }
}

export function setupNetworkWatch(host: HTMLElement, send: (action: LiveCommand) => void) {
  return watchRenderer(host, room => dashboard(host, send, room))
}
