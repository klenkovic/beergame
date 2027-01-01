import { cash, hr, message, t } from './i18n.ts'
import { networkSetup } from './network-setup.ts'
import type { Network } from './engine/network-types.ts'
import { mapNames, type Role } from './engine/scenario.ts'
import { missions } from './engine/campaign.ts'

export function goals(index: number) {
  const { service, budget } = missions[index]
  if (hr) return `Isporuči na vrijeme barem ${service} % tražene količine. Poslovni troškovi ekipe ne smiju prijeći ${cash(budget)}.`
  return `Fill at least ${service}% of your demand on time. Keep team operating cost at or below $${budget}.`
}

export function setupForm(
  labels: Record<Role, string>, unlocked: number,
  begin: (mission: number) => void,
  playNetwork: (network: Network, role: string) => void,
) {
  const panel = document.getElementById('content')!
  panel.innerHTML = `
    <div class="game-tabs">
      <button id="solo-tab" aria-pressed="true">${t('Skirmish')}</button>
      <button id="campaign-tab" aria-pressed="false">${t('Campaign')}</button>
    </div>
    <div id="missions" hidden></div>
    <form id="setup">
      <label>${t('Map')}<select id="map"></select></label>
      <label>${t('Your role')}<select id="seat"></select></label>
      <fieldset class="preset-options"></fieldset>
      <p>${t('Starting a new game replaces your current solo match.')}</p>
      <button class="primary">${t('Start game')}</button>
    </form>`
  const select = (id: string) => panel.querySelector<HTMLSelectElement>('#' + id)!
  const map = select('map')
  const role = select('seat')
  const form = panel.querySelector('form')!
  const campaign = panel.querySelector<HTMLElement>('#missions')!
  const soloTab = panel.querySelector<HTMLButtonElement>('#solo-tab')!
  const campaignTab = panel.querySelector<HTMLButtonElement>('#campaign-tab')!
  function switchTab(active: boolean) {
    campaign.hidden = !active
    form.hidden = active
    soloTab.setAttribute('aria-pressed', String(!active))
    campaignTab.setAttribute('aria-pressed', String(active))
  }
  soloTab.onclick = () => switchTab(false)
  campaignTab.onclick = () => switchTab(true)
  campaign.innerHTML = missions.map((m, i) => `
    <article><small>${t(mapNames[m.options.map])} · ${labels[m.options.role]}</small>
    <h3>${message(m.title)}</h3><p>${message(m.brief)}</p><p><strong>${goals(i)}</strong></p>
    <button class="primary" ${i > unlocked ? 'disabled' : ''}>
      ${i > unlocked ? t('Finish the previous mission') : i < unlocked ? t('Replay mission') : t('Start mission')}
    </button></article>`).join('') + `<p>${t('Starting a mission replaces your saved match.')}</p>`
  campaign.querySelectorAll('button').forEach((button, i) => {
    button.onclick = () => begin(i)
  })
  const picker = networkSetup(map, role, panel.querySelector('fieldset')!, true)
  map.onchange = picker.load
  picker.load()
  form.onsubmit = event => {
    event.preventDefault()
    playNetwork(picker.read(), picker.seat())
  }
}
