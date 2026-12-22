import type {
  AuthUser,
  BugReport,
  BugSeverity,
  BugStatus,
  LayerHeightMm,
  MaterialSpec,
  MaterialUseCase,
  OrderStatus,
  PrintOrder,
  StlChatContext,
  TabId,
  TroubleshootCase,
  UserRole,
} from '../types'

const TOKEN_STORAGE_KEY = 'layercore_auth_token'

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const res = await fetch(url, {
    ...init,
    headers,
  })
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(data.error || `Помилка сервера (${res.status})`)
  }
  return (await res.json()) as T
}

export const api = {
  /* Auth */
  login: (username: string, password: string) =>
    requestJson<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  register: (payload: { username: string; name: string; password: string }) =>
    requestJson<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => requestJson<{ user: AuthUser }>('/api/auth/me'),
  updateProfile: (payload: { name?: string; currentPassword?: string; newPassword?: string }) =>
    requestJson<{ user: AuthUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  /* Catalog & KB */
  getMaterials: () => requestJson<MaterialSpec[]>('/api/materials'),
  createMaterial: (payload: {
    name: string
    pricePerGramUah: number
    nozzleTemp: string
    bedTemp: string
    heatLimitC: number
    useCases: MaterialUseCase[]
    summary: string
  }) =>
    requestJson<MaterialSpec>('/api/materials', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMaterial: (id: string, patch: Partial<Omit<MaterialSpec, 'id'>>) =>
    requestJson<MaterialSpec>(`/api/materials/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteMaterial: (id: string) =>
    requestJson<{ ok: boolean; id: string }>(`/api/materials/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getTroubleshooting: () => requestJson<TroubleshootCase[]>('/api/troubleshooting'),

  /* 3D File Upload & Download */
  uploadModelFile: async (file: File) => {
    const token = getAuthToken()
    const headers: Record<string, string> = {
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name),
    }
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await fetch('/api/uploads', {
      method: 'POST',
      headers,
      body: file,
    })
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(data.error || `Не вдалося завантажити файл (${res.status})`)
    }
    return (await res.json()) as {
      storedFileName: string
      originalFileName: string
      sizeBytes: number
    }
  },
  downloadOrderFile: async (orderId: string, fallbackName: string) => {
    const token = getAuthToken()
    const headers: Record<string, string> = {}
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/file`, { headers })
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(data.error || `Не вдалося скачати файл (${res.status})`)
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fallbackName || `${orderId}.stl`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },

  /* Orders */
  getOrders: () => requestJson<PrintOrder[]>('/api/orders'),
  createOrder: (payload: {
    customerName: string
    contact: string
    partName: string
    fileName?: string
    storedFileName?: string
    fileSizeBytes?: number
    dimensionsMm?: string
    materialId: string
    color?: string
    infillPercent?: number
    layerHeightMm?: LayerHeightMm
    notes?: string
    estimatedGrams: number
    quantity: number
  }) =>
    requestJson<PrintOrder>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateOrderStatus: (id: string, status: OrderStatus) =>
    requestJson<PrintOrder>(`/api/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  deleteOrder: (id: string) =>
    requestJson<{ ok: boolean; id: string }>(`/api/orders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  /* Bugs */
  getBugs: () => requestJson<BugReport[]>('/api/bugs'),
  createBug: (payload: {
    title: string
    module: string
    severity: BugSeverity
    description: string
    reporter: string
  }) =>
    requestJson<BugReport>('/api/bugs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBugStatus: (id: string, status: BugStatus) =>
    requestJson<BugReport>(`/api/bugs/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  claimBug: (id: string) =>
    requestJson<BugReport>(`/api/bugs/${encodeURIComponent(id)}/claim`, {
      method: 'PATCH',
    }),
  deleteBug: (id: string) =>
    requestJson<{ ok: boolean; id: string }>(`/api/bugs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  /* Admin */
  getUsers: () => requestJson<AuthUser[]>('/api/admin/users'),
  updateUserRole: (id: string, role: UserRole) =>
    requestJson<AuthUser>(`/api/admin/users/${encodeURIComponent(id)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  /* AI Bot */
  sendBotMessage: (
    message: string,
    awaitingBugText: boolean,
    history: { role: 'user' | 'assistant'; content: string }[] = [],
    stlContext?: StlChatContext,
  ) =>
    requestJson<{
      reply: string
      actionTab?: TabId
      actionLabel?: string
      recommendedMaterialId?: string
      recommendedMaterialName?: string
      awaitingBugText: boolean
      createdBug?: BugReport
    }>('/api/bot/message', {
      method: 'POST',
      body: JSON.stringify({ message, awaitingBugText, history, stlContext }),
    }),
}
