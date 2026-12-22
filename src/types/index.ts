export type TabId = 'home' | 'materials' | 'troubleshooting' | 'orders' | 'bugs' | 'admin'

export type UserRole = 'user' | 'admin'

export interface AuthUser {
  id: string
  username: string
  name: string
  role: UserRole
  createdAt: string
}

export type MaterialUseCase = 'prototype' | 'mechanical' | 'outdoor' | 'flexible'

export interface MaterialSpec {
  id: string
  name: string
  pricePerGramUah: number
  nozzleTemp: string
  bedTemp: string
  heatLimitC: number
  useCases: MaterialUseCase[]
  summary: string
}

export interface TroubleshootCase {
  id: string
  title: string
  symptom: string
  cause: string
  solution: string[]
}

export type LayerHeightMm = 0.12 | 0.2 | 0.28

export type OrderStatus = 'Новий' | 'Слайсинг' | 'Друк' | 'Готово'

export interface PrintOrder {
  id: string
  userId?: string
  customerName: string
  contact: string
  partName: string
  fileName: string
  storedFileName?: string
  fileSizeBytes?: number
  dimensionsMm?: string
  materialId: string
  color?: string
  infillPercent?: number
  layerHeightMm?: LayerHeightMm
  estimatedMinutes?: number
  notes?: string
  estimatedGrams: number
  quantity: number
  discountPercent?: number
  totalPriceUah: number
  status: OrderStatus
  createdAt: string
}

export type BugSeverity = 'Висока' | 'Середня' | 'Низька'
export type BugStatus = 'Новий' | 'В роботі' | 'Вирішено'

export interface BugReport {
  id: string
  title: string
  module: string
  severity: BugSeverity
  status: BugStatus
  description: string
  reporter: string
  assignedTo?: string
  createdAt: string
}

export interface StlChatContext {
  fileName: string
  widthMm: number
  depthMm: number
  heightMm: number
  volumeCm3: number
  estimatedGrams: number
  materialName: string
  layerHeightMm: LayerHeightMm
  fitsChamber: boolean
}
