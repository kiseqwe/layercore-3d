import { useCallback, useEffect, useState } from 'react'
import {
  Box,
  Bug,
  Home,
  Layers,
  LogOut,
  Menu,
  Moon,
  PackagePlus,
  Shield,
  Sun,
  Terminal,
  User,
  Wrench,
  X,
} from 'lucide-react'
import { api, getAuthToken, setAuthToken } from './api/client'
import { AdminPanelView } from './components/AdminPanelView'
import { AuthView } from './components/AuthView'
import { AutomationAssistant } from './components/AutomationAssistant'
import { BugTrackerView } from './components/BugTrackerView'
import { DashboardView } from './components/DashboardView'
import { MaterialSelectorView } from './components/MaterialSelectorView'
import { OrdersView } from './components/OrdersView'
import { ProfileModal } from './components/ProfileModal'
import { ReportBugModal } from './components/ReportBugModal'
import { TroubleshootingView } from './components/TroubleshootingView'
import { MATERIALS, TROUBLESHOOT_CASES } from './data/printData'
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
} from './types'

const ALL_NAV_ITEMS: { id: TabId; label: string; icon: typeof Home; adminOnly?: boolean }[] = [
  { id: 'home', label: 'Головна', icon: Home },
  { id: 'materials', label: 'Пластик', icon: Layers },
  { id: 'troubleshooting', label: 'Проблеми', icon: Wrench },
  { id: 'orders', label: 'Замовлення', icon: PackagePlus },
  { id: 'bugs', label: 'Помилки в ПЗ', icon: Bug, adminOnly: true },
  { id: 'admin', label: 'Адмінка', icon: Shield, adminOnly: true },
]

function getInitialTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem('layercore_theme') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme)
  const [authChecked, setAuthChecked] = useState(() => !getAuthToken())
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
  const [activeTab, setActiveTab] = useState<TabId>('home')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [bugModalOpen, setBugModalOpen] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [pendingAiPrompt, setPendingAiPrompt] = useState<{ id: number; text: string } | null>(null)
  const [stlContext, setStlContext] = useState<StlChatContext | undefined>(undefined)

  const [materials, setMaterials] = useState<MaterialSpec[]>(MATERIALS)
  const [troubleshootCases, setTroubleshootCases] = useState<TroubleshootCase[]>(TROUBLESHOOT_CASES)
  const [orders, setOrders] = useState<PrintOrder[]>([])
  const [bugs, setBugs] = useState<BugReport[]>([])
  const [users, setUsers] = useState<AuthUser[]>([])
  const [selectedMaterial, setSelectedMaterial] = useState('petg')

  const isAdmin = currentUser?.role === 'admin'
  const navItems = ALL_NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('layercore_theme', theme)
    } catch {
      // ignore storage errors
    }
  }, [theme])

  useEffect(() => {
    if (!currentUser) return
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setAiOpen((v) => !v)
      } else if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setAiOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [currentUser])

  useEffect(() => {
    const token = getAuthToken()
    if (!token) return
    api
      .me()
      .then((res) => {
        setCurrentUser(res.user)
      })
      .catch(() => {
        setAuthToken(null)
        setCurrentUser(null)
      })
      .finally(() => {
        setAuthChecked(true)
      })
  }, [])

  useEffect(() => {
    if (!currentUser) return

    let active = true
    const isCurrentAdmin = currentUser.role === 'admin'

    Promise.all([
      api.getMaterials(),
      api.getTroubleshooting(),
      api.getOrders(),
      isCurrentAdmin ? api.getBugs() : Promise.resolve([] as BugReport[]),
      isCurrentAdmin ? api.getUsers() : Promise.resolve([] as AuthUser[]),
    ])
      .then(([mats, cases, ord, bg, usr]) => {
        if (!active) return
        setMaterials(mats)
        setTroubleshootCases(cases)
        setOrders(ord)
        setBugs(bg)
        setUsers(usr)
      })
      .catch(() => {
        // keep defaults on transient error
      })

    return () => {
      active = false
    }
  }, [currentUser])

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))

  const handleAuthenticated = (user: AuthUser) => {
    setCurrentUser(user)
    setActiveTab('home')
  }

  const handleLogout = async () => {
    try {
      await api.logout()
    } catch {
      // ignore network error on logout
    }
    setAuthToken(null)
    setCurrentUser(null)
    setOrders([])
    setBugs([])
    setUsers([])
    setActiveTab('home')
    setMobileMenuOpen(false)
    setBugModalOpen(false)
    setProfileModalOpen(false)
    setAiOpen(false)
    setStlContext(undefined)
  }

  const handleNavigate = (tab: TabId) => {
    if ((tab === 'bugs' || tab === 'admin') && !isAdmin) {
      setActiveTab('home')
      return
    }
    setActiveTab(tab)
  }

  const handleSelectMaterial = (materialId: string) => {
    setSelectedMaterial(materialId)
    setActiveTab('orders')
  }

  const handleAskAi = useCallback((promptText: string) => {
    setPendingAiPrompt({ id: Date.now(), text: promptText })
    setAiOpen(true)
  }, [])

  const handleConsumePrompt = useCallback(() => {
    setPendingAiPrompt(null)
  }, [])

  const handleCreateOrder = async (payload: {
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
  }) => {
    const created = await api.createOrder(payload)
    setOrders((prev) => [created, ...prev])
    return created
  }

  const handleOrderStatus = async (orderId: string, status: OrderStatus) => {
    const updated = await api.updateOrderStatus(orderId, status)
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)))
  }

  const handleDeleteOrder = async (orderId: string) => {
    await api.deleteOrder(orderId)
    setOrders((prev) => prev.filter((o) => o.id !== orderId))
  }

  const handleCreateBug = async (payload: {
    title: string
    module: string
    severity: BugSeverity
    description: string
    reporter: string
  }) => {
    const created = await api.createBug(payload)
    if (isAdmin) {
      setBugs((prev) => [created, ...prev])
    }
    return created
  }

  const handleBugStatus = async (bugId: string, status: BugStatus) => {
    const updated = await api.updateBugStatus(bugId, status)
    setBugs((prev) => prev.map((b) => (b.id === bugId ? updated : b)))
  }

  const handleClaimBug = async (bugId: string) => {
    const updated = await api.claimBug(bugId)
    setBugs((prev) => prev.map((b) => (b.id === bugId ? updated : b)))
  }

  const handleDeleteBug = async (bugId: string) => {
    await api.deleteBug(bugId)
    setBugs((prev) => prev.filter((b) => b.id !== bugId))
  }

  const handleChangeUserRole = async (userId: string, role: UserRole) => {
    const updated = await api.updateUserRole(userId, role)
    setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)))
  }

  const handleCreateMaterial = async (payload: {
    name: string
    pricePerGramUah: number
    nozzleTemp: string
    bedTemp: string
    heatLimitC: number
    useCases: MaterialUseCase[]
    summary: string
  }) => {
    const created = await api.createMaterial(payload)
    setMaterials((prev) => [...prev, created])
    return created
  }

  const handleUpdateMaterial = async (id: string, patch: Partial<Omit<MaterialSpec, 'id'>>) => {
    const updated = await api.updateMaterial(id, patch)
    setMaterials((prev) => prev.map((m) => (m.id === id ? updated : m)))
    return updated
  }

  const handleDeleteMaterial = async (id: string) => {
    await api.deleteMaterial(id)
    setMaterials((prev) => prev.filter((m) => m.id !== id))
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="font-mono text-xs uppercase tracking-wider text-[var(--lc-text-muted)]">
          Завантаження...
        </span>
      </div>
    )
  }

  if (!currentUser) {
    return (
      <AuthView
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={handleAuthenticated}
      />
    )
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="sticky top-0 z-50 border-b border-[var(--lc-border)] backdrop-blur-sm"
        style={{ backgroundColor: 'var(--lc-header)' }}
      >
        <div className="mx-auto flex h-14 max-w-6xl items-stretch justify-between gap-3 px-4 sm:px-6">
          {/* Brand mark */}
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="group flex items-center gap-2.5 text-left cursor-pointer shrink-0 pr-1"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-[2px] bg-[var(--lc-accent)] text-white transition-transform duration-150 group-hover:scale-[1.03]">
              <Box className="h-4 w-4" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-display text-[12px] font-semibold tracking-tight text-[var(--lc-text)]">
                LAYERCORE 3D
              </span>
              <span className="mt-0.5 font-mono text-[9px] tracking-widest text-[var(--lc-text-subtle)] uppercase">
                FDM PRODUCTION
              </span>
            </span>
          </button>

          {/* Horizontal structural tab bar */}
          <nav className="hidden lg:flex items-stretch gap-0.5 border-x border-[var(--lc-border)] px-1.5">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = activeTab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`relative inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 xl:px-3 text-xs font-medium transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'text-[var(--lc-text)] font-semibold'
                      : 'text-[var(--lc-text-muted)] hover:text-[var(--lc-text)] hover:bg-[var(--lc-surface-2)]/60'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-text-subtle)]'}`}
                  />
                  {item.label}
                  <span
                    className={`pointer-events-none absolute inset-x-1 bottom-0 h-[2px] transition-all duration-150 ${
                      active ? 'bg-[var(--lc-accent)] opacity-100' : 'bg-transparent opacity-0'
                    }`}
                  />
                </button>
              )
            })}
          </nav>

          {/* Utility controls + Integrated AI Console Trigger */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAiOpen((v) => !v)}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-[2px] border px-2 sm:px-2.5 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                aiOpen
                  ? 'border-[var(--lc-accent)] bg-[var(--lc-accent)] text-white'
                  : 'border-[var(--lc-border-strong)] bg-[var(--lc-btn-dark)] text-[var(--lc-btn-dark-text)] hover:border-[var(--lc-accent)] hover:bg-[var(--lc-accent)] hover:text-white'
              }`}
              title="LAYERCORE AI — Інженерна консоль (Ctrl+K або Alt+A)"
              aria-label="Відкрити LAYERCORE AI"
              aria-expanded={aiOpen}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">AI</span>
              <span
                className={`hidden sm:inline-block h-1.5 w-1.5 rounded-full ${
                  aiOpen ? 'bg-white' : 'bg-[var(--lc-accent)]'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="lc-btn-ghost flex h-8 w-8 items-center justify-center cursor-pointer"
              title={theme === 'dark' ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
              aria-label="Перемкнути тему"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="hidden md:inline-flex h-8 items-center gap-2 border border-[var(--lc-border)] bg-[var(--lc-surface)] px-2.5 rounded-[2px] transition-colors hover:border-[var(--lc-border-strong)] hover:bg-[var(--lc-surface-2)] cursor-pointer"
              title="Налаштування профілю"
            >
              <span
                className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wide ${
                  isAdmin ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-text-muted)]'
                }`}
              >
                {isAdmin ? <Shield className="h-3 w-3" /> : <User className="h-3 w-3" />}
                {isAdmin ? 'Адмін' : 'Користувач'}
              </span>
              <span className="h-3.5 w-px bg-[var(--lc-border)]" />
              <span className="text-xs font-medium text-[var(--lc-text)] max-w-[100px] truncate">
                {currentUser.name}
              </span>
            </button>

            {/* Logout stays in desktop header; on narrow mobile screens it moves inside burger menu */}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="hidden sm:inline-flex lc-btn-ghost h-8 items-center gap-1.5 px-2.5 text-xs font-medium hover:!border-[var(--lc-status-err)] hover:!text-[var(--lc-status-err)] cursor-pointer"
              title="Вийти з акаунта"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Вийти</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lc-btn-ghost flex h-8 w-8 items-center justify-center lg:hidden cursor-pointer"
              aria-label="Меню"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="border-t border-[var(--lc-border)] bg-[var(--lc-surface)] px-4 py-2 lg:hidden animate-view-enter">
            <button
              type="button"
              onClick={() => {
                setProfileModalOpen(true)
                setMobileMenuOpen(false)
              }}
              className="flex w-full items-center justify-between border-b border-[var(--lc-border)] py-2.5 text-xs cursor-pointer"
            >
              <span className="font-semibold text-[var(--lc-text)]">{currentUser.name} (Профіль)</span>
              <span
                className={`font-mono text-[10px] font-semibold uppercase ${
                  isAdmin ? 'text-[var(--lc-accent)]' : 'text-[var(--lc-text-muted)]'
                }`}
              >
                {isAdmin ? 'Адмін' : 'Користувач'}
              </span>
            </button>
            <div className="divide-y divide-[var(--lc-border)]">
              {navItems.map((item) => {
                const Icon = item.icon
                const active = activeTab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleNavigate(item.id)
                      setMobileMenuOpen(false)
                    }}
                    className={`flex w-full items-center justify-between py-2.5 text-xs font-medium cursor-pointer ${
                      active ? 'text-[var(--lc-text)] font-semibold' : 'text-[var(--lc-text-muted)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${active ? 'text-[var(--lc-accent)]' : ''}`} />
                      {item.label}
                    </span>
                    {active && <span className="h-1.5 w-1.5 bg-[var(--lc-accent)]" />}
                  </button>
                )
              })}
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-2.5 py-2.5 text-xs font-medium cursor-pointer"
                style={{ color: 'var(--lc-status-err)' }}
              >
                <LogOut className="h-4 w-4" />
                Вийти з акаунта
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Main container framed by 2 subtle structural vertical guide rules */}
      <main className="mx-auto w-full max-w-6xl flex-1 border-x border-[var(--lc-border)]/70 px-4 py-8 sm:px-6">
        <div key={activeTab} className="animate-view-enter">
          {activeTab === 'home' && (
            <DashboardView
              isAdmin={isAdmin}
              materialsCount={materials.length}
              orders={orders}
              bugs={bugs}
              onNavigate={handleNavigate}
              onOpenBugReport={() => setBugModalOpen(true)}
            />
          )}

          {activeTab === 'materials' && (
            <MaterialSelectorView
              materials={materials}
              onSelectForOrder={handleSelectMaterial}
              onAskAi={handleAskAi}
            />
          )}

          {activeTab === 'troubleshooting' && (
            <TroubleshootingView
              cases={troubleshootCases}
              onAskAi={handleAskAi}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              isAdmin={isAdmin}
              defaultCustomerName={currentUser.name}
              materials={materials}
              orders={orders}
              initialMaterialId={selectedMaterial}
              onCreateOrder={handleCreateOrder}
              onChangeStatus={handleOrderStatus}
              onDeleteOrder={handleDeleteOrder}
              onStlContextChange={setStlContext}
            />
          )}

          {activeTab === 'bugs' && isAdmin && (
            <BugTrackerView
              bugs={bugs}
              onCreateBug={handleCreateBug}
              onChangeStatus={handleBugStatus}
              onClaimBug={handleClaimBug}
              onDeleteBug={handleDeleteBug}
            />
          )}

          {activeTab === 'admin' && isAdmin && (
            <AdminPanelView
              currentUser={currentUser}
              materials={materials}
              orders={orders}
              bugs={bugs}
              users={users}
              onChangeOrderStatus={handleOrderStatus}
              onDeleteOrder={handleDeleteOrder}
              onChangeBugStatus={handleBugStatus}
              onClaimBug={handleClaimBug}
              onDeleteBug={handleDeleteBug}
              onChangeUserRole={handleChangeUserRole}
              onCreateMaterial={handleCreateMaterial}
              onUpdateMaterial={handleUpdateMaterial}
              onDeleteMaterial={handleDeleteMaterial}
            />
          )}
        </div>
      </main>

      <footer className="border-t border-[var(--lc-border)] bg-[var(--lc-surface)] py-3.5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6 font-mono text-[11px] text-[var(--lc-text-subtle)]">
          <span>LAYERCORE 3D · FDM виробництво</span>
          <span>±0.2 мм · CoreXY 350³ · STL / STEP / OBJ / 3MF</span>
        </div>
      </footer>

      <AutomationAssistant
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        pendingPrompt={pendingAiPrompt}
        onConsumePrompt={handleConsumePrompt}
        stlContext={stlContext}
        onNavigate={handleNavigate}
        onSelectMaterial={handleSelectMaterial}
        onBugCreated={(bug) => {
          if (isAdmin) {
            setBugs((prev) => [bug, ...prev])
          }
        }}
      />

      {bugModalOpen && (
        <ReportBugModal
          defaultReporter={currentUser.name}
          onSubmitBug={handleCreateBug}
          onClose={() => setBugModalOpen(false)}
        />
      )}

      {profileModalOpen && (
        <ProfileModal
          user={currentUser}
          onUpdated={(updated) => {
            setCurrentUser(updated)
            setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)))
          }}
          onClose={() => setProfileModalOpen(false)}
        />
      )}
    </div>
  )
}

export default App
