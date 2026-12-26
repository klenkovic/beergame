export type Kind = 'brewery' | 'depot' | 'shop'
export interface Site {
  id: string
  name: string
  kind: Kind
  x: number // center in percent, 0 to 100
  y: number
  price: number // starting sale price, whole dollars 1–99
  demand: number[] // repeating base demand at starting price, shops only
}
export interface Link {
  from: string // supplier
  to: string // customer
  delay: number // shipping rounds, 1–4
}
export type Strategy = 'Market' | 'Echo' | 'Overreact' | 'Planner'
export interface Rules {
  inventory: number
  holding: number
  penalty: number
  policy: Strategy
}
export interface Network {
  rules?: Rules
  terrain?: 'river' | 'harbor'
  name: string
  sites: Site[]
  links: Link[]
  rounds: number
}
export interface Decision {
  price: number // posted for next round
  orders: Record<string, number> // supplier id -> cases, or own id for production
}
export interface Account {
  round: number
  price: number
  demand: number
  onTime: number
  shipped: number
  stock: number
  backlog: number
  pending: number
  received: number
  revenue: number
  purchases: number
  operating: number
  profit: number
  totalProfit: number
  nextPrice?: number
  orders?: Record<string, number>
  buyers: Record<string, { demand: number; shipped: number; backlog: number }>
  suppliers: Record<string, { received: number; pending: number }>
}
