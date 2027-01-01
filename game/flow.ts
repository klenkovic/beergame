import { t } from './i18n.ts'
// Both green segments show the same shipment, once against available
// inventory and once against requests. All three rows share a scale.
export function flowBars(stock: number, backlog: number, pending: number, shipped: number, received: number) {
  const available = stock + shipped
  const requested = backlog + shipped
  const outstanding = pending + received
  const scale = Math.max(1, available, requested, outstanding)
  function bar(label: string, count: number, remainder: number, kind: string, result: string) {
    return `<div class="flow-row">
      <span>${label} <b>${count}</b></span>
      <div class="track" aria-hidden="true">
        <i class="${kind === 'waiting' ? 'delivered' : 'sent'}" style="width:${100 * (count - remainder) / scale}%"></i>
        <i class="${kind}" style="width:${100 * remainder / scale}%"></i>
      </div>
      <span class="${kind}"><b>${remainder}</b> ${result}</span>
    </div>`
  }
  return bar(t('Available'), available, stock, 'stock', t('in stock'))
    + bar(t('Requested'), requested, backlog, 'owing', t('still owed'))
    + bar(t('On order'), outstanding, pending, 'waiting', t('pending'))
}
