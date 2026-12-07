// ── POS Domain Types ──────────────────────────────────────────────

export type AccountType = 'mesa' | 'mostrador' | 'retiro' | 'delivery'
export type AccountStatus = 'abierta' | 'con_pedidos' | 'cuenta_pedida' | 'pagada_parcial' | 'cerrada' | 'anulada'
export type PaymentMethod = 'efectivo' | 'debito' | 'credito' | 'transferencia' | 'app_pago' | 'webpay'
export type StaffRole = 'admin' | 'garzon' | 'cocinero' | 'cajero'

// ── Events ───────────────────────────────────────────────────────

export type PosEventType =
  | 'account_opened'
  | 'round_sent'
  | 'item_voided'
  | 'payment_recorded'
  | 'account_closed'
  | 'account_voided'
  | 'cash_session_opened'
  | 'cash_session_closed'
  | 'cash_session_deleted'
  | 'shift_opened'
  | 'shift_closed'
  | 'bill_requested'
  | 'tables_configured'
  | 'sectors_configured'
  | 'staff_saved'
  | 'staff_deleted'

export interface PosEvent {
  event_id: string        // UUID v4 generado en cliente
  device_id: string
  user_id: string         // pos_staff id o 'system'
  restaurant_id: string
  created_at_local: string // ISO string
  type: PosEventType
  payload: Record<string, unknown>
  // Sync fields
  synced: 0 | 1           // 0 = pendiente, 1 = sincronizado
  server_seq?: number     // Secuencia del servidor (asignada al sincronizar)
}

// ── Event Payloads ───────────────────────────────────────────────

export interface AccountOpenedPayload {
  account_id: string
  account_type: AccountType
  table_id?: string
  table_number?: number
  table_label?: string       // etiqueta legible de la mesa (A1, Barra, etc.)
  covers?: number            // número de comensales
  opened_by_name?: string    // nombre del garzón que abre
  customer_name?: string     // retiro + delivery
  pickup_time?: string       // retiro
  customer_phone?: string    // delivery
  delivery_address?: string  // delivery
}

export interface RoundSentPayload {
  round_id: string
  account_id: string
  items: RoundItem[]
}

export interface RoundItem {
  item_id: string
  dish_id: string
  dish_name: string
  quantity: number
  unit_price: number
  modifiers: ItemModifier[]
  note?: string
}

export interface ItemModifier {
  modifier_id: string
  group_name: string
  option_name: string
  price_adjustment: number
}

export interface ItemVoidedPayload {
  account_id: string
  item_id: string
  reason: string
}

export interface PaymentRecordedPayload {
  payment_id: string
  account_id: string
  amount: number
  tip: number
  method: PaymentMethod
  item_ids?: string[]     // división por ítems
  split_index?: number    // división en partes
}

export interface AccountClosedPayload {
  account_id: string
}

export interface AccountVoidedPayload {
  account_id: string
  reason: string
}

export interface BillRequestedPayload {
  account_id: string
}

export interface CashSessionOpenedPayload {
  session_id: string
  initial_amount: number
}

export interface CashSessionClosedPayload {
  session_id: string
  // Incluye métodos fijos y claves de plataforma de delivery (p.ej. "Uber Eats").
  counted_amounts: Record<string, number>
  expected_amounts: Record<string, number>
  difference: number
  note?: string
  // Snapshot del turno (para el historial y la reimpresión). Opcionales: los
  // cierres viejos no los traen y el historial los recalcula desde los montos.
  total_sales?: number
  total_tips?: number
  closed_accounts?: number
}

// Tombstone: borra una sesión de caja del historial (en todos los equipos vía
// sync). Event-sourcing no tiene borrado nativo; este evento lo provee.
// ── Turno (capa externa que agrupa cajas) ────────────────────────
export interface ShiftOpenedPayload {
  shift_id: string
  opened_by_name?: string
}
export interface ShiftClosedPayload {
  shift_id: string
  caja_count?: number   // cuántas cajas se cerraron en el turno
  total_sales?: number  // venta total del turno (suma de cajas)
  note?: string
}

export interface CashSessionDeletedPayload {
  session_id: string
  reason?: string
}

export interface TablesConfiguredPayload {
  tables: PosTable[]
}

export interface SectorsConfiguredPayload {
  sectors: PosSector[]
}

export interface StaffSavedPayload {
  staff: { id: string; name: string; pin_hash: string; role: StaffRole; active: boolean }
}

export interface StaffDeletedPayload {
  staff_id: string
}

// ── Projected State (materialized from events) ──────────────────

export interface Account {
  id: string
  restaurant_id?: string
  type: AccountType
  status: AccountStatus
  table_id?: string
  table_number?: number
  table_label?: string
  covers?: number
  opened_by_name?: string
  customer_name?: string
  pickup_time?: string
  customer_phone?: string
  delivery_address?: string
  opened_at: string
  opened_by: string
  closed_at?: string
  total: number
  paid: number
  items: AccountItem[]
  rounds: Round[]
  payments: Payment[]
}

export interface AccountItem {
  id: string
  dish_id: string
  dish_name: string
  quantity: number
  unit_price: number
  modifiers: ItemModifier[]
  note?: string
  round_id: string
  voided: boolean
  voided_reason?: string
  paid: boolean
}

export interface Round {
  id: string
  account_id: string
  sent_at: string
  sent_by: string
  items: AccountItem[]
}

export interface Payment {
  id: string
  account_id: string
  amount: number
  tip: number
  method: PaymentMethod
  item_ids?: string[]
  split_index?: number
  recorded_at: string
  recorded_by: string
}

// Turno: capa externa que envuelve una o más cajas (CashSession). El día:
// abrir turno → (abrir caja → cerrar caja)* → cerrar turno. Cerrar turno fuerza
// y verifica la subida de todos los eventos a la nube.
export interface Shift {
  id: string
  restaurant_id?: string
  opened_at: string
  opened_by: string
  closed_at?: string
  closed_by?: string
  caja_count?: number
  total_sales?: number
  note?: string
  is_open: boolean
}

export interface CashSession {
  id: string
  restaurant_id?: string
  opened_at: string
  opened_by: string
  initial_amount: number
  closed_at?: string
  closed_by?: string
  counted_amounts?: Record<string, number>
  expected_amounts?: Record<string, number>
  difference?: number
  note?: string
  total_sales?: number
  total_tips?: number
  closed_accounts?: number
  is_open: boolean
}

// ── Table (mapa de mesas) ────────────────────────────────────────

export interface PosTable {
  id: string
  restaurant_id: string
  number: number
  label?: string
  sector_id?: string
  x: number
  y: number
  active: boolean
  // Forma para el plano del salón. Sin valor = cuadrada.
  shape?: 'square' | 'round'
}

// ── Sector (agrupación de mesas: Salón, Terraza, etc.) ───────────

export interface PosSector {
  id: string
  restaurant_id: string
  name: string
  position: number
}

// ── Staff ────────────────────────────────────────────────────────

export interface PosStaff {
  id: string
  restaurant_id: string
  name: string
  pin_hash: string
  role: StaffRole
  active: boolean
}

// ── Device ───────────────────────────────────────────────────────

export interface PosDevice {
  id: string
  restaurant_id: string
  name: string
  is_shared: boolean
  registered_at: string
}

// ── Cached product (from Carta QR) ──────────────────────────────

export interface CachedProduct {
  id: string
  restaurant_id: string
  category_id: string
  category_name: string
  category_position: number
  name: string
  description?: string
  price: number
  discount_price?: number
  photos: string[]
  is_active: boolean
  position: number
  modifier_templates: CachedModifierTemplate[]
}

export interface CachedModifierTemplate {
  id: string
  name: string
  groups: CachedModifierGroup[]
}

export interface CachedModifierGroup {
  id: string
  name: string
  required: boolean
  min_select: number
  max_select: number
  /** Se puede elegir la misma opción varias veces (− / +). */
  allow_repeat?: boolean
  options: CachedModifierOption[]
}

export interface CachedModifierOption {
  id: string
  name: string
  price_adjustment: number
  is_default: boolean
}
