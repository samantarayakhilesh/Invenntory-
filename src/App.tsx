import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  LayoutDashboard,
  ReceiptText,
  TrendingUp,
  Boxes,
  Bell,
  History,
  LogOut,
  Settings,
  Menu,
  X,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import type {
  AppView,
  Bill,
  CreateBillInput,
  MovementType,
  Product,
  ProductFormInput,
  StockAlert,
  StockMovement,
  StoreConfig,
  ToastNotice,
} from './lib/types';
import {
  adjustProductStock,
  completeBill,
  createProduct,
  deleteProductWithAlert,
  ensureStoreExists,
  exportReorderCsv,
  seedSampleGroceryInventory,
  updateProductDetails,
  updateStoreSettings,
} from './lib/inventoryService';
import { playAlertChime, playScanBeep } from './lib/audio';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { OverviewView } from './components/OverviewView';
import { BillingView } from './components/BillingView';
import { IncomeView } from './components/IncomeView';
import { InventoryView } from './components/InventoryView';
import { AlertsView } from './components/AlertsView';
import { HistoryView } from './components/HistoryView';
import { ProductFormModal } from './components/ProductFormModal';
import { ProductDetailDrawer } from './components/ProductDetailDrawer';
import { ReceiptModal } from './components/ReceiptModal';
import { SettingsModal } from './components/SettingsModal';

function ShelfmarkWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [store, setStore] = useState<StoreConfig | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [alerts, setAlerts] = useState<StockAlert[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [activeView, setActiveView] = useState<AppView>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [inspectedProductId, setInspectedProductId] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<Bill | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const knownAlertStatesRef = useRef<Map<string, string>>(new Map());
  const alertsInitializedRef = useRef(false);
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    soundEnabledRef.current = store?.soundAlerts ?? true;
  }, [store?.soundAlerts]);

  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ ...notice, id }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setStore(null);
        setProducts([]);
        setAlerts([]);
        setMovements([]);
        setBills([]);
        setDataLoading(false);
        knownAlertStatesRef.current.clear();
        alertsInitializedRef.current = false;
      }
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid ?? null;

  // Bootstrap store document once per sign-in and attach live listeners
  useEffect(() => {
    if (!authReady || !uid) return;

    let cancelled = false;
    setDataLoading(true);
    knownAlertStatesRef.current.clear();
    alertsInitializedRef.current = false;

    void ensureStoreExists(uid, user?.displayName ?? null)
      .then((storeConfig) => {
        if (cancelled) return;
        setStore(storeConfig);
        const migratedKey = `shelfmark_inr_default_${uid}`;
        let alreadyMigrated = false;
        try {
          alreadyMigrated = window.localStorage.getItem(migratedKey) === '1';
        } catch {
          alreadyMigrated = false;
        }
        if (storeConfig.currency === 'USD' && !alreadyMigrated) {
          void updateStoreSettings(uid, { currency: 'INR' })
            .then(() => {
              if (!cancelled) {
                setStore((prev) => (prev ? { ...prev, currency: 'INR' } : prev));
              }
              try {
                window.localStorage.setItem(migratedKey, '1');
              } catch {
                // Ignore storage quota errors
              }
            })
            .catch(() => {
              // Keep current store currency if update fails
            });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          pushToast({
            tone: 'critical',
            title: 'Store initialization failed',
            detail: err instanceof Error ? err.message : 'Unable to load store profile.',
          });
        }
      });

    const productsPath = `stores/${uid}/products`;
    const unsubProducts = onSnapshot(
      query(
        collection(db, productsPath),
        where('ownerId', '==', uid),
        limit(250),
      ),
      (snapshot) => {
        const list: Product[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Product, 'id'>),
        }));
        setProducts(list);
        setDataLoading(false);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, productsPath);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      },
    );

    const alertsPath = `stores/${uid}/alerts`;
    const unsubAlerts = onSnapshot(
      query(
        collection(db, alertsPath),
        where('ownerId', '==', uid),
        limit(250),
      ),
      (snapshot) => {
        const list: StockAlert[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StockAlert, 'id'>),
        }));
        setAlerts(list);

        if (alertsInitializedRef.current) {
          for (const alert of list) {
            const signature = `${alert.status}:${alert.severity}`;
            const prevSig = knownAlertStatesRef.current.get(alert.id);
            if (alert.status === 'open' && prevSig !== signature) {
              const isCritical = alert.severity === 'critical';
              pushToast({
                tone: isCritical ? 'critical' : 'warning',
                title: isCritical ? 'Out of stock alert' : 'Low stock alert',
                detail: `${alert.productName} (${alert.currentQty} left · Min ${alert.threshold})`,
                productId: alert.productId,
              });
              if (soundEnabledRef.current) {
                playAlertChime(alert.severity);
              }
            }
          }
        }

        const nextMap = new Map<string, string>();
        for (const alert of list) {
          nextMap.set(alert.id, `${alert.status}:${alert.severity}`);
        }
        knownAlertStatesRef.current = nextMap;
        alertsInitializedRef.current = true;
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, alertsPath);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      },
    );

    const movementsPath = `stores/${uid}/movements`;
    const unsubMovements = onSnapshot(
      query(
        collection(db, movementsPath),
        where('ownerId', '==', uid),
        limit(250),
      ),
      (snapshot) => {
        const list: StockMovement[] = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StockMovement, 'id'>),
          }))
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setMovements(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, movementsPath);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      },
    );

    const billsPath = `stores/${uid}/bills`;
    const unsubBills = onSnapshot(
      query(
        collection(db, billsPath),
        where('ownerId', '==', uid),
        limit(500),
      ),
      (snapshot) => {
        const list: Bill[] = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Bill, 'id'>),
          }))
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setBills(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, billsPath);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      },
    );

    return () => {
      cancelled = true;
      unsubProducts();
      unsubAlerts();
      unsubMovements();
      unsubBills();
    };
  }, [authReady, uid, user?.displayName, pushToast]);

  const openAlerts = useMemo(() => alerts.filter((a) => a.status === 'open'), [alerts]);
  const alertsByProductId = useMemo(() => new Map(alerts.map((a) => [a.productId, a])), [alerts]);
  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const inspectedProduct = useMemo(
    () => (inspectedProductId ? productsById.get(inspectedProductId) ?? null : null),
    [inspectedProductId, productsById],
  );

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was canceled or blocked.';
      setAuthError(
        msg.includes('popup-closed-by-user')
          ? 'Sign-in popup was closed before completing.'
          : msg,
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setFatalError(null);
    } catch (err) {
      pushToast({
        tone: 'critical',
        title: 'Sign out failed',
        detail: err instanceof Error ? err.message : 'Unable to sign out right now.',
      });
    }
  };

  const handleSaveProduct = async (input: ProductFormInput) => {
    if (!uid || !user) return;
    const actorName = user.displayName || user.email || 'Store Manager';
    if (editingProduct) {
      await updateProductDetails(
        uid,
        editingProduct,
        input,
        alertsByProductId.get(editingProduct.id),
        uid,
        actorName,
      );
      pushToast({
        tone: 'nominal',
        title: 'Product updated',
        detail: `${input.name} saved to inventory.`,
      });
    } else {
      await createProduct(uid, uid, actorName, input);
      pushToast({
        tone: 'nominal',
        title: 'Product added',
        detail: `${input.name} registered in inventory.`,
      });
    }
  };

  const handleAdjustStock = useCallback(
    async (product: Product, delta: number, type: MovementType, note: string) => {
      if (!uid || !user) return;
      const actorName = user.displayName || user.email || 'Store Manager';
      const result = await adjustProductStock(
        uid,
        product,
        delta,
        type,
        note,
        alertsByProductId.get(product.id),
        uid,
        actorName,
      );
      if (result.alertState === 'resolved') {
        pushToast({
          tone: 'nominal',
          title: 'Alert resolved',
          detail: `${product.name} restocked to ${result.newQty} ${product.unit}.`,
        });
      }
    },
    [alertsByProductId, pushToast, uid, user],
  );

  const handleCompleteBill = async (input: CreateBillInput): Promise<Bill> => {
    if (!uid || !user) throw new Error('Please sign in first.');
    const actorName = user.displayName || user.email || 'Store Manager';
    const createdBill = await completeBill(
      uid,
      input,
      productsById,
      alertsByProductId,
      uid,
      actorName,
    );
    if (soundEnabledRef.current) {
      playScanBeep();
    }
    pushToast({
      tone: 'nominal',
      title: 'Bill completed',
      detail: `${createdBill.invoiceNumber} saved and inventory updated.`,
    });
    return createdBill;
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!uid) return;
    await deleteProductWithAlert(uid, product.id, alertsByProductId.has(product.id));
    pushToast({
      tone: 'info',
      title: 'Product removed',
      detail: `${product.name} was deleted from inventory.`,
    });
  };

  const handleSeedSample = async () => {
    if (!uid || !user) return;
    setSeeding(true);
    try {
      const actorName = user.displayName || user.email || 'Store Manager';
      const addedCount = await seedSampleGroceryInventory(uid, uid, actorName, products);
      setStore((prev) => (prev ? { ...prev, seeded: true } : prev));
      pushToast({
        tone: 'info',
        title: addedCount > 0 ? `${addedCount} grocery items added` : 'Inventory already stocked',
        detail:
          addedCount > 0
            ? 'Items loaded in grams (g) and kilograms (kg) with ₹ pricing.'
            : 'Your catalog already contains all 100 items.',
      });
    } catch (err) {
      pushToast({
        tone: 'critical',
        title: 'Could not load grocery items',
        detail: err instanceof Error ? err.message : 'Unable to load grocery catalog.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveSettings = async (
    updates: Partial<Pick<StoreConfig, 'name' | 'currency' | 'soundAlerts'>>,
  ) => {
    if (!uid) return;
    await updateStoreSettings(uid, updates);
    setStore((prev) => (prev ? { ...prev, ...updates } : prev));
    pushToast({
      tone: 'nominal',
      title: 'Settings saved',
      detail: 'Store preferences updated.',
    });
  };

  if (fatalError) {
    throw fatalError;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center">
        <p className="text-sm text-[#6B7280]">Loading Shelfmark...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate onSignIn={handleSignIn} error={authError} />;
  }

  const navItems: { id: AppView; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'billing', label: 'Billing', icon: ReceiptText, count: bills.length },
    { id: 'income', label: 'Income', icon: TrendingUp },
    { id: 'inventory', label: 'Inventory', icon: Boxes, count: products.length },
    { id: 'alerts', label: 'Alerts', icon: Bell, count: openAlerts.length },
    { id: 'history', label: 'Activity Log', icon: History },
  ];

  const viewTitles: Record<AppView, string> = {
    overview: 'Overview',
    billing: 'Billing',
    income: 'Income',
    inventory: 'Inventory',
    alerts: 'Stock Alerts',
    history: 'Activity Log',
  };

  const userInitial = (user.displayName || user.email || 'M').slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[240px] shrink-0 bg-white border-r border-[#E5E7EB] flex-col sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-[#E5E7EB]">
          <span className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap block">
            Shelfmark
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#ECFDF3] text-[#14532D]'
                    : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      item.id === 'alerts'
                        ? 'text-[#B91C1C] font-semibold'
                        : 'text-[#6B7280]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E5E7EB] space-y-1">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] rounded-md transition-colors whitespace-nowrap"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Store Settings</span>
          </button>

          <div className="px-3 pt-3 mt-1 border-t border-[#F3F4F6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Store manager'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover shrink-0 border border-[#E5E7EB]"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-[#14532D] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {userInitial}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#111827] truncate">
                  {store?.name || user.displayName || 'My Grocery'}
                </p>
                <p className="text-[11px] text-[#6B7280] truncate">{user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              className="p-1.5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-[#111827]/40">
          <aside className="w-[260px] bg-white h-full border-r border-[#E5E7EB] flex flex-col">
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <span className="text-lg font-bold tracking-tight text-[#111827]">Shelfmark</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-[#6B7280] hover:text-[#111827]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-md ${
                      active ? 'bg-[#ECFDF3] text-[#14532D]' : 'text-[#4B5563] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          item.id === 'alerts' ? 'text-[#B91C1C] font-semibold' : 'text-[#6B7280]'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[#E5E7EB] space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setSettingsOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-[#4B5563] hover:bg-[#F3F4F6] rounded-md"
              >
                <Settings className="w-4 h-4" />
                Store Settings
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-[#4B5563] hover:bg-[#F3F4F6] rounded-md"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </div>
          </aside>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-[#111827] truncate whitespace-nowrap">
              {viewTitles[activeView]}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setActiveView('billing')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <ReceiptText className="w-4 h-4" />
            <span>New Bill</span>
          </button>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeView === 'overview' && (
            <OverviewView
              products={products}
              bills={bills}
              openAlerts={openAlerts}
              currency={store?.currency ?? 'INR'}
              loading={dataLoading}
              canSeedSample={products.length < 100}
              seeding={seeding}
              onSeedSample={handleSeedSample}
              onAddProduct={() => {
                setEditingProduct(null);
                setFormOpen(true);
              }}
              onNavigate={setActiveView}
              onInspectProduct={(p) => setInspectedProductId(p.id)}
              onAdjustStock={handleAdjustStock}
            />
          )}

          {activeView === 'billing' && (
            <BillingView
              products={products}
              bills={bills}
              currency={store?.currency ?? 'INR'}
              loading={dataLoading}
              onCompleteBill={handleCompleteBill}
              onViewReceipt={(bill) => setActiveReceipt(bill)}
              onAddProduct={() => {
                setEditingProduct(null);
                setFormOpen(true);
              }}
            />
          )}

          {activeView === 'income' && (
            <IncomeView
              bills={bills}
              products={products}
              currency={store?.currency ?? 'INR'}
              storeName={store?.name ?? 'shelfmark'}
              loading={dataLoading}
              onViewReceipt={(bill) => setActiveReceipt(bill)}
            />
          )}

          {activeView === 'inventory' && (
            <InventoryView
              products={products}
              currency={store?.currency ?? 'INR'}
              loading={dataLoading}
              canSeedMore={products.length < 100}
              seeding={seeding}
              onSeedSample={handleSeedSample}
              onAddProduct={() => {
                setEditingProduct(null);
                setFormOpen(true);
              }}
              onOpenBilling={() => setActiveView('billing')}
              onInspectProduct={(p) => setInspectedProductId(p.id)}
              onAdjustStock={handleAdjustStock}
              onExportCsv={() => exportReorderCsv(products, store?.name ?? 'shelfmark')}
            />
          )}

          {activeView === 'alerts' && (
            <AlertsView
              products={products}
              alerts={alerts}
              currency={store?.currency ?? 'INR'}
              onInspectProduct={(p) => setInspectedProductId(p.id)}
              onAdjustStock={handleAdjustStock}
              onExportCsv={() => exportReorderCsv(products, store?.name ?? 'shelfmark')}
            />
          )}

          {activeView === 'history' && (
            <HistoryView movements={movements} loading={dataLoading} />
          )}
        </main>
      </div>

      {/* Live Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[min(360px,calc(100vw-2rem))]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`bg-white border rounded-lg p-3.5 shadow-sm flex items-start gap-3 ${
                toast.tone === 'critical'
                  ? 'border-[#FECACA]'
                  : toast.tone === 'warning'
                    ? 'border-[#FDE68A]'
                    : toast.tone === 'nominal'
                      ? 'border-[#BBF7D0]'
                      : 'border-[#E5E7EB]'
              }`}
            >
              {toast.tone === 'nominal' ? (
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    toast.tone === 'critical'
                      ? 'text-[#B91C1C]'
                      : toast.tone === 'warning'
                        ? 'text-[#B45309]'
                        : 'text-[#4B5563]'
                  }`}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#111827]">{toast.title}</p>
                <p className="text-xs text-[#4B5563] mt-0.5">{toast.detail}</p>
                {toast.productId && (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedProductId(toast.productId ?? null);
                      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
                    }}
                    className="mt-1.5 text-xs font-semibold text-[#14532D] hover:underline"
                  >
                    Open product
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                aria-label="Dismiss notification"
                className="p-0.5 text-[#9CA3AF] hover:text-[#111827]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Modals & Drawers */}
      <ProductFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveProduct}
        editingProduct={editingProduct}
        currency={store?.currency ?? 'INR'}
      />

      <ProductDetailDrawer
        product={inspectedProduct}
        currency={store?.currency ?? 'INR'}
        onClose={() => setInspectedProductId(null)}
        onEdit={(p) => {
          setInspectedProductId(null);
          setEditingProduct(p);
          setFormOpen(true);
        }}
        onDelete={handleDeleteProduct}
        onAdjustStock={handleAdjustStock}
      />

      <ReceiptModal
        bill={activeReceipt}
        storeName={store?.name ?? 'Shelfmark'}
        currency={store?.currency ?? 'INR'}
        onClose={() => setActiveReceipt(null)}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        store={store}
        onSave={handleSaveSettings}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ShelfmarkWorkspace />
    </ErrorBoundary>
  );
}
