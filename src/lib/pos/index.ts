// POS QuieroComer — barrel export

export { posDb } from './db'
export type { SyncQueueEntry } from './db'

export * from './types'

export {
  setDeviceId,
  setUserId,
  setRestaurantId,
  getRestaurantId,
  getDeviceId,
  createEvent,
  openAccount,
  sendRound,
  voidItem,
  recordPayment,
  closeAccount,
  purgeMirrorAccounts,
  toPaymentMethod,
  deliveryPlatformLabel,
  voidAccount,
  openCashSession,
  closeCashSession,
  deleteCashSession,
  openShift,
  closeShift,
  requestBill,
  projectEvent,
  rebuildFromEvents,
} from './events'

export { startSync, stopSync, forceSyncNow, flushAndVerify } from './sync'
export { refreshCatalog, getCachedCategories, getCachedProducts } from './catalog'

export { notifyDbChange } from './notify'
export {
  useOnlineStatus,
  usePosSync,
  usePendingSyncCount,
  useOpenAccounts,
  useAccount,
  useOpenCashSession,
  useOpenShift,
  useClosedCashSessions,
  useSessionSummary,
  useRecentEvents,
  useCatalog,
  useCategoryProducts,
  useTables,
  useSectors,
  useStaff,
  usePosConfigLoaded,
} from './hooks'
export { saveTables, saveSectors, updateTableSector, updateTableLabel, addTables, addCustomTable, removeTable, nextTableNumber, addSector, removeSector, moveSector } from './tables'
export { saveGarzon, saveStaffMember, deleteGarzon, seedDefaultGarzones } from './staff'
export { backfillPosConfig, loadPosConfig } from './configApi'
export { updateAccountCovers, updateAccountGarzon } from './account-meta'
