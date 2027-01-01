import type { Account, Decision, Network } from './engine/network-types.ts'
import type { networkView, ShopOverrides } from './engine/network.ts'
import type { Role, Policy, SeatView } from './engine/solo.ts'
import type { Round } from './engine/simulation.ts'
import type { MapId } from './engine/scenario.ts'

export type Visibility = 'private' | 'public'

export interface RoomListing {
  map: MapId | 'network'
  networkName?: string
  rounds: number
  playing: boolean
  players: number
  open: number
  // Only public entries include an invitation and a host name.
  invite?: { code: string; host: string }
}

export type RoomSettings = { visibility: Visibility } & (
  | { map: MapId; rounds: 16 | 40; policy: Policy; network?: never }
  | { map: 'network'; rounds: number; policy: 'Market' | Policy; network: Network }
)

export type SlotMode = 'open' | 'human' | 'closed' | 'Market' | Policy

export interface Slot {
  role: string
  mode: SlotMode
}

export type WatchRole = 'observer' | 'director'
export interface WatcherInfo {
  id: string
  name: string
  role: WatchRole
  connected: boolean
  host: boolean
}

export type LiveCommand =
  | { action: 'access'; id: string; allow: boolean }
  | { action: 'demand'; shop?: string; round: number; through: number; quantity: number | null }
  | { action: 'slot'; role: string; mode: SlotMode; revision: number }
  | { action: 'move'; role: string; to: string; revision: number }
  | { action: 'start'; revision?: number }
  | { action: 'leave' }
  | { action: 'replace'; role: string }
  | { action: 'decision'; round: number; decision: Decision }
  | { action: 'order'; round: number; quantity: number }

export type RoomRequest =
  | { action: 'create'; name: string; role: string; settings: RoomSettings }
  | { action: 'join'; name: string; code: string; role: string }
  | { action: 'inspect'; code: string }
  | ({ code: string; token: string } & (LiveCommand | { action: 'state' }))

export interface Member {
  role: string
  name: string
  host: boolean
  connected: boolean
  submitted: boolean
}

export interface RoomState {
  code: string
  settings: RoomSettings
  phase: 'lobby' | 'playing' | 'finished'
  members: Member[]
  slots: Slot[]
  revision: number
  watchers: WatcherInfo[]
  requests?: WatcherInfo[]
  watchRole?: WatchRole
  watchId?: string
  pending?: boolean
  ledger?: Round<Role>[]
  controllers?: Partial<Record<string, string>>[]
  botFrom?: Partial<Record<string, number>>
  overrides?: Record<number, number>
  you?: string
  token?: string
  networkView?: ReturnType<typeof networkView>
  networkLedger?: Record<string, Account>[]
  shopOverrides?: ShopOverrides
  view?: SeatView
  results?: Round<Role>[]
}

export type RoomEvent =
  | { type: 'update' | 'reply'; room: RoomState }
  | { type: 'left' }
  | { type: 'error'; status: number; message: string }
