import { cash, controllerName, displayMap, hr, mapTitle, t, unit } from './i18n.ts'
import { activeNetwork } from './engine/network.ts'
import './watch.css'
import { mapNames, type Role } from './engine/scenario.ts'
import type { Round } from './engine/simulation.ts'
import { maxOrder } from './engine/simulation.ts'
import type { LiveCommand, RoomState } from './protocol.ts'

type Names = Record<Role, string>

const headings = () => [t('Demand'), t('Ordered'), t('Stock'), t('Backorders'), t('Pending'), t('Received'), t('Shipped'), t('On time'), t('Oldest wait'), t('Cost'), t('Total cost')]

function table(title: string, first: string, id: string, fields: string[]) {
  return `<div class="scroller" tabindex="0" role="region" aria-label="${title}">
    <table aria-label="${title}"><thead><tr>
      ${[first, ...fields].map(h => `<th scope="col">${h}</th>`).join('')}
    </tr></thead><tbody id="${id}"></tbody></table>
  </div>`
}

function ledgerRow(row: Round<Role>, role: Role, title: string, room: RoomState) {
  const seat = row.seats[role]
  const tr = document.createElement('tr')
  const who = tr.insertCell()
  who.textContent = title
  const name = document.createElement('span')
  name.textContent = controllerName(room, row.round, role)
  who.append(name)
  const order = seat.order ?? (row.round === room.settings.rounds ? '—' : t('Waiting'))
  const values = [seat.incomingOrder, order, seat.inventory, seat.backlog, seat.pending,
    seat.arrived, seat.shipped, seat.onTime, seat.backlog ? seat.oldestWait + (hr ? ' kr.' : ' rd') : '—',
    cash(seat.cost), cash(seat.totalCost)]
  for (const value of values) tr.insertCell().textContent = String(value)
  if (seat.backlog) tr.cells[4].className = 'watch-debt'
  if (seat.order !== undefined) tr.cells[2].className = 'watch-locked'
  return tr
}

// Use one scale for both series. Incomplete decisions are gaps, never zeroes.
function comparison(demand: number[], orders: (number | undefined)[]) {
  const peak = Math.max(1, ...demand, ...orders.map(n => n ?? 0))
  function trace(values: (number | undefined)[], tone: string) {
    const points = values.flatMap((v, i) => v === undefined ? [] : [
      [3 + 794 * i / Math.max(1, demand.length - 1), 93 - 86 * v / peak],
    ])
    if (!points.length) return ''
    const [x, y] = points.at(-1)!
    return `<g class="${tone}">
      <polyline vector-effect="non-scaling-stroke" fill="none" points="${points.map(p => p.join(',')).join(' ')}"/>
      <circle cx="${x}" cy="${y}" r="3"/>
    </g>`
  }
  return `<span>${peak}</span><span>0</span>
    <svg viewBox="0 0 800 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M3 7H797M3 50H797M3 93H797" stroke="var(--line)"/>
      ${trace(orders, 'watch-orders')}${trace(demand, 'watch-demand')}
    </svg>`
}

function schedule(overrides: RoomState['overrides']) {
  const ranges: { start: number; end: number; cases: number }[] = []
  for (const [key, cases] of Object.entries(overrides ?? {})) {
    const round = Number(key)
    const previous = ranges.at(-1)
    if (previous && previous.end === round - 1 && previous.cases === cases) previous.end = round
    else ranges.push({ start: round, end: round, cases })
  }
  if (!ranges.length) return t('All upcoming rounds use the map’s demand.')
  return t('Scheduled · ') + ranges.map(({ start, end, cases }) =>
    `${start === end ? t('Round') + ' ' + start : t('Rounds') + ' ' + start + '–' + end} → ${cases} ${unit(cases, 'case')}`,
  ).join(' · ')
}

function directorControls(host: HTMLElement, send: (action: LiveCommand) => void, network: boolean) {
  host.innerHTML = `
    <form id="demand-form" class="card">
      <div><h2>${t('Retail demand')}</h2><p id="demand-guide"></p></div>
      ${network ? `<label class="shop-target">${t('Shop')}<select id="demand-shop" required></select></label>` : ''}
      <label>${t('From round')}<input id="demand-round" type="number" inputmode="numeric" required></label>
      <label>${t('Through')}<input id="demand-through" type="number" inputmode="numeric" placeholder="${t('Same')}"></label>
      <label>${t('Cases per round')}<input id="demand-quantity" type="number" inputmode="numeric" required min="0" max="${maxOrder}"></label>
      <button id="set-demand" class="primary">${t('Set demand')}</button>
      <button id="reset-demand" type="button">${t('Use map default')}</button>
      <p id="demand-schedule" role="status"></p>
    </form>`
  const shop = host.querySelector<HTMLSelectElement>('#demand-shop')
  const from = host.querySelector<HTMLInputElement>('#demand-round')!
  const through = host.querySelector<HTMLInputElement>('#demand-through')!
  const quantity = host.querySelector<HTMLInputElement>('#demand-quantity')!
  const form = host.querySelector('form')!
  let editing = false
  let next = 1
  function range() {
    through.min = from.value || from.min
    host.querySelector('#demand-guide')!.textContent = from.value && from.valueAsNumber < next
      ? hr ? `Taj je krug već počeo. Odaberi ${next}. ili neki kasniji krug.`
        : 'That round has started. Choose round ' + next + ' or later.'
      : (shop ? t('Set exact demand for this shop, regardless of price. ') : t('Choose one round or a range. ')) +
        t('Leave Through blank for one round.')
  }
  form.oninput = () => {
    editing = true
    range()
  }
  function submit(value: number | null) {
    if ((shop && !shop.reportValidity()) || !from.reportValidity() || !through.reportValidity()) return
    const round = from.valueAsNumber
    send({ action: 'demand', shop: shop?.value, round, through: through.value ? through.valueAsNumber : round, quantity: value })
    editing = false
  }
  form.onsubmit = event => {
    event.preventDefault()
    submit(quantity.valueAsNumber)
  }
  host.querySelector<HTMLButtonElement>('#reset-demand')!.onclick = () => submit(null)
  return (room: RoomState) => {
    form.hidden = room.phase === 'finished'
    if (form.hidden) return
    next = (room.networkLedger?.length ?? room.ledger?.length ?? 0) + 1
    from.min = String(next)
    through.max = from.max = String(room.settings.rounds)
    if (!editing && (!from.value || from.valueAsNumber < next)) {
      const selected = shop?.value
      form.reset()
      if (shop && selected !== undefined) shop.value = selected
      from.value = from.min
    }
    range()
    const notice = host.querySelector('#demand-schedule')!
    if (shop && room.settings.map === 'network') {
      const active = room.slots.filter(s => s.mode !== 'closed').map(s => s.role)
      const shops = activeNetwork(displayMap(room.settings.network), active).sites.filter(s => s.kind === 'shop')
      form.hidden = !shops.length
      // Keep the focus and selection through live updates. A closed shop must
      // never silently redirect an in-progress edit to another retailer.
      if (shops.length !== shop.length || shops.some((s, i) => shop.options[i].value !== s.id)) {
        const previous = shop.value
        shop.replaceChildren(...shops.map(s => new Option(s.name, s.id)))
        if (previous) shop.value = previous
      }
      const displaySchedule = () => {
        notice.textContent = shop.value ? schedule(room.shopOverrides?.[shop.value]) : t('Select an active shop.')
      }
      shop.onchange = displaySchedule
      displaySchedule()
    } else notice.textContent = schedule(room.overrides)
  }
}

export function watchPanel(
  host: HTMLElement, send: (action: LiveCommand) => void, initial: RoomState, fields: string[],
) {
  const director = initial.watchRole === 'director'
  const network = initial.settings.map === 'network'
  host.innerHTML = `
    <div class="spread watch-heading">
      <h1></h1>
      <div><small>${director ? t('Director') : t('Observer')}</small><b id="watch-progress" role="status"></b></div>
    </div>
    <div id="watch-controls"></div>
    <div id="watch-data">
      <dl id="watch-totals" class="card"></dl>
      <section class="card">
        <div class="spread"><h2>${network ? t('Supply network') : t('Supply chain')}</h2><select id="watch-round" aria-label="${t('View a round')}"></select></div>
        ${table(t('All active sites'), t('Site'), 'watch-sites', fields)}
        <p>${hr ? 'Nula označava preskočen potez. „Čeka se” znači da odluka još nije potvrđena. U zadnjem krugu nema naručivanja.' : 'Zero means skipped. Waiting means the decision is still open. The final round has no order.'}
          ${network ? t('Supply costs cover purchases or production. Operating costs cover stock and backorders.') : ''}</p>
      </section>
      <section class="card">
        <div class="spread"><h2>${t('Site history')}</h2><select id="watch-site" aria-label="${t('Site history')}"></select></div>
        <div id="watch-key"><b>${t('Retail demand')}</b><b>${t('Site orders')}</b></div>
        <div id="watch-chart"></div>
        <div class="spread watch-axis"><span>${t('Round 1')}</span><span id="watch-last"></span></div>
        ${table(t('History by round'), t('Round'), 'watch-history', fields)}
      </section>
    </div>`
  const el = (id: string) => host.querySelector<HTMLElement>('#' + id)!
  host.querySelector('h1')!.textContent = initial.settings.map === 'network'
    ? mapTitle(initial.settings.network.name) : t(mapNames[initial.settings.map])
  const controls = director ? directorControls(el('watch-controls'), send, network) : undefined
  const round = host.querySelector<HTMLSelectElement>('#watch-round')!
  const site = host.querySelector<HTMLSelectElement>('#watch-site')!
  round.add(new Option(t('Latest'), 'latest'))
  function update(room: RoomState, count: number) {
    controls?.(room)
    el('watch-data').hidden = !count
    el('watch-progress').textContent = count
      ? `${room.phase === 'finished' ? t('Final') : t('Live')} · ${t('Round')} ${count} ${hr ? 'od' : 'of'} ${room.settings.rounds}`
      : t('Waiting for the first round')
    // Append only as rounds settle to preserve a reader's selected history.
    while (round.length <= count) round.add(new Option(t('Round') + ' ' + round.length, String(round.length)))
    round.options[0].text = t('Latest') + ' · ' + t('Round') + ' ' + count
  }
  function chart(demand: number[], orders: (number | undefined)[]) {
    el('watch-chart').innerHTML = comparison(demand, orders)
    el('watch-last').textContent = demand.length > 1 ? t('Round') + ' ' + demand.length : ''
  }
  return { el, round, site, update, chart }
}

function dashboard(host: HTMLElement, labels: Names, send: (action: LiveCommand) => void, initial: RoomState) {
  const { el, round, site, update, chart } = watchPanel(host, send, initial, headings())
  let room = initial
  let roles: Role[] = []
  function showRound() {
    const rows = room.ledger!
    const row = rows[Number(round.value) - 1] ?? rows.at(-1)!
    el('watch-sites').replaceChildren(...roles.map(role => ledgerRow(row, role, labels[role], room)))
  }
  function showHistory() {
    const rows = room.ledger!
    const role = site.value as Role
    chart(rows.map(r => r.demand), rows.map(r => r.seats[role].order))
    el('watch-history').replaceChildren(...rows.slice().reverse().map(row => ledgerRow(row, role, String(row.round), room)))
  }
  round.onchange = showRound
  site.onchange = showHistory
  return (snapshot: RoomState) => {
    room = snapshot
    update(room, room.ledger?.length ?? 0)
    const latest = room.ledger?.at(-1)
    if (!latest) return
    if (!roles.length) {
      roles = room.slots.filter(s => s.mode !== 'closed').map(s => s.role as Role)
      for (const role of roles) site.add(new Option(labels[role], role))
    }
    const sum = (field: 'inventory' | 'backlog' | 'totalCost') => roles.reduce((n, role) => n + latest.seats[role][field], 0)
    el('watch-totals').innerHTML = `
      <div><dt>${t('Retail demand')}</dt><dd>${latest.demand}</dd></div>
      <div><dt>${t('Total stock')}</dt><dd>${sum('inventory')}</dd></div>
      <div><dt>${t('Backorders')}</dt><dd>${sum('backlog')}</dd></div>
      <div><dt>${t('Team cost')}</dt><dd>${cash(sum('totalCost'))}</dd></div>`
    showRound()
    showHistory()
  }
}

export function setupWatch(host: HTMLElement, labels: Names, send: (command: LiveCommand) => void) {
  return watchRenderer(host, room => dashboard(host, labels, send, room))
}

type Render = (room: RoomState) => void

export function watchRenderer(host: HTMLElement, create: (initial: RoomState) => Render): Render {
  let key = ''
  let render: Render | undefined
  return (room: RoomState) => {
    const next = room.code + '/' + room.watchRole + '/' + hr
    if (!render || key !== next || !host.childElementCount) {
      render = create(room)
      key = next
    }
    render(room)
  }
}
