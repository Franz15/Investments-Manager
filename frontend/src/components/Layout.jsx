import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Wallet,
  TrendingUp,
  AlertCircle,
  Menu,
  X,
  User,
  LogOut,
  Briefcase,
  PiggyBank,
  Building2,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  Bot,
} from 'lucide-react';
import { useState, useEffect, Suspense } from 'react';
import LoadingSpinner from './LoadingSpinner';
import { useUser } from '../contexts/UserContext';
import { useUserColor } from '../hooks/useUserColor';
import { useTranslation } from '../contexts/TranslationContext';
import { useBusiness } from '../contexts/BusinessContext';
import ThemeToggle from './ThemeToggle';
import Logo from './Logo';
import { hasModule } from '../utils/modules';
import packageJson from '../../package.json';

/* ── Sidebar design tokens — resolved via CSS vars at runtime ────
   Active states use the user's profile color (--user-color-*).
   Light/dark surfaces use --sidebar-* vars defined in index.css.
   ────────────────────────────────────────────────────────────── */
const S = {
  bg: 'var(--sidebar-bg)',
  border: 'var(--sidebar-border)',
  /* Active: color del perfil en el icono y un tinte de fondo */
  activeText: 'var(--tc-text-1)',
  activeIcon: 'var(--user-color-600)',
  activeBg: 'rgba(var(--user-color-600-rgb, 181, 135, 23), 0.16)',
  /* Rest */
  inactiveText: 'var(--sidebar-inactive)',
  hoverBg: 'var(--sidebar-hover-bg)',
  hoverText: 'var(--sidebar-hover-text)',
  sectionText: 'var(--sidebar-section-text)',
  divider: 'var(--sidebar-divider)',
};

const Layout = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { currentUser, logout } = useUser();
  const { businesses, selectedBusiness, selectBusiness } = useBusiness();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    JSON.parse(localStorage.getItem('sidebarCollapsed') ?? 'false')
  );
  const [businessesExpanded, setBusinessesExpanded] = useState(() =>
    JSON.parse(localStorage.getItem('businessesExpanded') ?? 'false')
  );

  useUserColor(); // applies --user-color-* CSS vars

  useEffect(() => {
    localStorage.setItem('sidebarCollapsed', JSON.stringify(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    localStorage.setItem('businessesExpanded', JSON.stringify(businessesExpanded));
  }, [businessesExpanded]);

  useEffect(() => {
    document.body.style.overflow = sidebarOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [sidebarOpen]);

  // Escape cierra el modal de encima: su botón de cierre o, si no tiene, el propio fondo
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const overlay = [...document.querySelectorAll('.modal-overlay')].pop();
      if (overlay) (overlay.querySelector('[data-modal-close]') ?? overlay).click();
      else setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    const onLoadError = () => setLoadError(true);
    window.addEventListener('api:load-error', onLoadError);
    return () => window.removeEventListener('api:load-error', onLoadError);
  }, []);

  useEffect(() => setLoadError(false), [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isAdmin = currentUser?.role === 'admin' || currentUser?.id === 'javier';
  const hasPortfolioBuilderAccess =
    isAdmin || (currentUser?.permissions?.portfolioBuilder && currentUser?.id !== 'test-dca');
  const hasFinanceModule = hasModule(currentUser, 'finances');
  const hasFinancesAccess =
    hasFinanceModule && (isAdmin || (currentUser?.permissions?.canAccessFinances ?? true));
  const hasBusinessesAccess =
    hasFinanceModule && (isAdmin || (currentUser?.permissions?.canAccessBusinesses ?? true));
  const congaItem = { name: t('sidebar.conga'), href: '/conga', icon: Bot };
  const hasCongaModule = hasModule(currentUser, 'conga');

  /* ── Navigation groups ──────────────────────────────────────── */
  const investmentsSection = [
    { name: t('sidebar.dashboard'), href: '/', icon: LayoutDashboard },
    { name: t('sidebar.accounts'), href: '/accounts', icon: Wallet },
    { name: t('sidebar.investments'), href: '/investments', icon: TrendingUp },
    { name: t('sidebar.debts'), href: '/debts', icon: AlertCircle },
    ...(hasPortfolioBuilderAccess
      ? [{ name: t('sidebar.portfolioBuilder'), href: '/portfolio-builder', icon: Building2 }]
      : []),
  ];

  /* Bottom nav (mobile) — rutas principales de cada módulo */
  const bottomNavItems = [
    ...(hasFinanceModule
      ? [
          { name: t('sidebar.dashboard'), href: '/', icon: LayoutDashboard },
          { name: t('sidebar.accounts'), href: '/accounts', icon: Wallet },
          { name: t('sidebar.investments'), href: '/investments', icon: TrendingUp },
          ...(hasFinancesAccess
            ? [{ name: t('sidebar.finances'), href: '/finances', icon: PiggyBank }]
            : []),
          { name: t('sidebar.debts'), href: '/debts', icon: AlertCircle },
        ]
      : [{ name: t('sidebar.profile'), href: '/profile', icon: User }]),
    ...(hasCongaModule ? [congaItem] : []),
  ];

  /* ── Helpers ────────────────────────────────────────────────── */
  const isActive = (href) =>
    href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);

  const pageName =
    [
      ...investmentsSection,
      { name: t('sidebar.finances'), href: '/finances' },
      { name: t('sidebar.businesses'), href: '/businesses' },
      congaItem,
      { name: t('sidebar.adminAccess'), href: '/admin/access' },
      { name: t('sidebar.profile'), href: '/profile' },
    ].find((item) => isActive(item.href))?.name ?? '';

  useEffect(() => {
    document.title = pageName ? `${pageName} · ${t('sidebar.appName')}` : t('sidebar.appName');
  }, [pageName]);

  /* ── Sidebar nav link ───────────────────────────────────────── */
  const NavLink = ({ item, collapsed, onClick }) => {
    const Icon = item.icon;
    const active = isActive(item.href);

    return (
      <Link
        to={item.href}
        onClick={onClick}
        title={collapsed ? item.name : undefined}
        aria-current={active ? 'page' : undefined}
        className="sidebar-link"
        style={{
          color: active ? S.activeText : S.inactiveText,
          background: active ? S.activeBg : 'transparent',
          justifyContent: collapsed ? 'center' : undefined,
          paddingLeft: collapsed ? '0' : undefined,
          paddingRight: collapsed ? '0' : undefined,
        }}
        onMouseEnter={(e) => {
          if (!active) {
            e.currentTarget.style.background = S.hoverBg;
            e.currentTarget.style.color = S.hoverText;
          }
        }}
        onMouseLeave={(e) => {
          if (!active) {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = S.inactiveText;
          }
        }}
      >
        <Icon
          strokeWidth={active ? 2.25 : 1.75}
          style={{ color: active ? S.activeIcon : 'inherit' }}
          className={`flex-shrink-0 transition-all duration-150 ${
            collapsed ? 'h-5 w-5' : 'mr-2.5 h-4 w-4'
          }`}
        />
        <span
          className="flex-1 overflow-hidden whitespace-nowrap transition-all duration-200"
          style={{
            maxWidth: collapsed ? 0 : '160px',
            opacity: collapsed ? 0 : 1,
            transform: collapsed ? 'translateX(4px)' : 'translateX(0)',
          }}
        >
          {item.name}
        </span>
      </Link>
    );
  };

  /* ── Sidebar internals ──────────────────────────────────────── */
  const SidebarBody = ({ collapsed, onClose }) => (
    <>
      <nav className="flex-1 overflow-y-auto" style={{ padding: collapsed ? '12px 8px' : '12px' }}>
        {/* ---- Módulo Finanzas ---- */}
        {hasFinanceModule && (
          <>
            {!collapsed && (
              <p className="section-title px-2 mb-1.5">{t('sidebar.financesSection')}</p>
            )}
            <div className="space-y-0.5">
              {investmentsSection.map((item) => (
                <NavLink key={item.href} item={item} collapsed={collapsed} onClick={onClose} />
              ))}

              {/* Finanzas link */}
              {hasFinancesAccess && (
                <NavLink
                  item={{ name: t('sidebar.finances'), href: '/finances', icon: PiggyBank }}
                  collapsed={collapsed}
                  onClick={onClose}
                />
              )}

              {/* Negocios dropdown */}
              {hasBusinessesAccess && (
                <>
                  {!collapsed ? (
                    <>
                      <div
                        className="sidebar-link w-full"
                        style={{
                          color: isActive('/businesses') ? S.activeText : S.inactiveText,
                          background: isActive('/businesses') ? S.activeBg : 'transparent',
                          padding: 0,
                        }}
                        onMouseEnter={(e) => {
                          if (!isActive('/businesses')) {
                            e.currentTarget.style.background = S.hoverBg;
                            e.currentTarget.style.color = S.hoverText;
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isActive('/businesses')) {
                            e.currentTarget.style.background = 'transparent';
                            e.currentTarget.style.color = S.inactiveText;
                          }
                        }}
                      >
                        {/* Zona izquierda: navega al dashboard de negocios */}
                        <button
                          onClick={() => {
                            selectBusiness(null);
                            navigate('/businesses');
                            setBusinessesExpanded(true);
                            onClose?.();
                          }}
                          className="flex flex-1 items-center min-w-0 h-full px-3 py-2 text-left"
                          style={{ color: 'inherit', background: 'none', border: 'none' }}
                        >
                          <Briefcase
                            className="mr-2.5 h-4 w-4 flex-shrink-0"
                            strokeWidth={1.75}
                            style={{ color: isActive('/businesses') ? S.activeIcon : 'inherit' }}
                          />
                          <span className="flex-1 text-[0.8125rem] truncate">
                            {t('sidebar.businesses')}
                          </span>
                        </button>
                        {/* Zona derecha: solo toggle del desplegable */}
                        <button
                          onClick={() => setBusinessesExpanded((v) => !v)}
                          aria-label={t('sidebar.businesses')}
                          aria-expanded={businessesExpanded}
                          className="flex items-center justify-center px-2 py-2 rounded"
                          style={{
                            color: 'inherit',
                            background: 'none',
                            border: 'none',
                            opacity: 0.5,
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                          onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.5')}
                        >
                          {businessesExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 flex-shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" />
                          )}
                        </button>
                      </div>

                      {businessesExpanded && (
                        <div
                          className="ml-3 mt-0.5 pl-3 space-y-0.5"
                          style={{ borderLeft: `1px solid ${S.divider}` }}
                        >
                          {businesses
                            .filter((b) => b.isActive)
                            .map((b) => (
                              <BusinessBtn
                                key={b._id}
                                label={b.name}
                                icon={
                                  <span
                                    className="w-2 h-2 rounded-full flex-shrink-0"
                                    style={{ background: b.color }}
                                  />
                                }
                                active={selectedBusiness === b._id && isActive('/businesses')}
                                color={b.color}
                                onClick={() => {
                                  selectBusiness(b._id);
                                  navigate('/businesses');
                                  onClose?.();
                                }}
                              />
                            ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <NavLink
                      item={{ name: t('sidebar.businesses'), href: '/businesses', icon: Briefcase }}
                      collapsed
                      onClick={onClose}
                    />
                  )}
                </>
              )}
            </div>
          </>
        )}

        {/* ---- Módulo Casa ---- */}
        {hasCongaModule && (
          <>
            {hasFinanceModule && (
              <div className="my-3 mx-1" style={{ borderTop: `1px solid ${S.divider}` }} />
            )}
            {!collapsed && <p className="section-title px-2 mb-1.5">{t('sidebar.homeSection')}</p>}
            <NavLink item={congaItem} collapsed={collapsed} onClick={onClose} />
          </>
        )}

        {/* Gestión de accesos — solo admin */}
        {isAdmin && (
          <>
            <div className="my-3 mx-1" style={{ borderTop: `1px solid ${S.divider}` }} />
            <div className="space-y-0.5">
              <NavLink
                item={{
                  name: t('sidebar.adminAccess') || 'Gestión de accesos',
                  href: '/admin/access',
                  icon: ShieldCheck,
                }}
                collapsed={collapsed}
                onClick={onClose}
              />
            </div>
          </>
        )}

        {/* Usuario — siempre el último */}
        <div className="my-3 mx-1" style={{ borderTop: `1px solid ${S.divider}` }} />
        <div className="space-y-0.5">
          <NavLink
            item={{ name: currentUser?.name || t('sidebar.profile'), href: '/profile', icon: User }}
            collapsed={collapsed}
            onClick={onClose}
          />
        </div>
      </nav>

      {/* Logout */}
      {currentUser && (
        <div className="p-3" style={{ borderTop: `1px solid ${S.divider}` }}>
          <button
            onClick={handleLogout}
            className="w-full flex items-center rounded-lg transition-all duration-150"
            style={{
              padding: collapsed ? '8px' : '8px 12px',
              color: S.inactiveText,
              justifyContent: collapsed ? 'center' : undefined,
            }}
            title={collapsed ? t('sidebar.logout') : undefined}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(239,68,68,0.08)';
              e.currentTarget.style.color = '#EF4444';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.color = S.inactiveText;
            }}
          >
            <LogOut
              className={`flex-shrink-0 ${collapsed ? 'h-4.5 w-4.5' : 'h-4 w-4'}`}
              strokeWidth={1.75}
            />
            {!collapsed && (
              <span className="ml-2.5 text-sm font-medium">{t('sidebar.logout')}</span>
            )}
          </button>
        </div>
      )}
    </>
  );

  /* ── Business dropdown button ───────────────────────────────── */
  const BusinessBtn = ({ label, icon, active, color, onClick }) => (
    <button
      onClick={onClick}
      className="w-full text-left px-3 py-1.5 rounded-lg text-[0.8125rem] transition-all duration-150 flex items-center gap-2"
      style={{
        color: active ? color || S.activeText : S.inactiveText,
        background: active
          ? color
            ? `${color}20`
            : 'rgba(var(--user-color-600-rgb, 201,150,26), 0.09)'
          : 'transparent',
        fontWeight: active ? 500 : 400,
      }}
      onMouseEnter={(e) => {
        if (!active) {
          e.currentTarget.style.background = S.hoverBg;
          e.currentTarget.style.color = S.hoverText;
        }
      }}
      onMouseLeave={(e) => {
        if (!active) {
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.color = S.inactiveText;
        }
      }}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );

  /* ════════════════════════════════════════════════════════════════
     RENDER
     ════════════════════════════════════════════════════════════════ */
  return (
    <div className="min-h-screen" style={{ background: 'var(--tc-bg)' }}>
      {/* ── Mobile sidebar overlay ──────────────────────────────── */}
      <div
        className={`fixed inset-0 z-50 lg:hidden transition-opacity duration-300 ${
          sidebarOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className="absolute inset-0"
          style={{ background: 'rgba(0,0,0,0.5)' }}
          onClick={() => setSidebarOpen(false)}
        />
        <div
          className={`absolute inset-y-0 left-0 flex w-64 flex-col transition-transform duration-300 ease-[cubic-bezier(0.25,0.46,0.45,0.94)] ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
          style={{ background: S.bg, borderRight: `1px solid ${S.border}` }}
        >
          {/* Mobile sidebar header */}
          <div
            className="flex h-14 items-center justify-between px-4 flex-shrink-0"
            style={{
              borderBottom: `1px solid ${S.border}`,
              paddingTop: 'env(safe-area-inset-top)',
              height: 'calc(3.5rem + env(safe-area-inset-top))',
            }}
          >
            <div className="flex items-center gap-2.5">
              <Logo size={22} className="text-[color:var(--user-color-600)]" />
              <span
                className="font-semibold tracking-tight text-[0.875rem]"
                style={{ color: 'var(--tc-text-1)' }}
              >
                {t('sidebar.appName')}
              </span>
            </div>
            <button
              aria-label={t('common.close')}
              onClick={() => setSidebarOpen(false)}
              className="p-1.5 rounded-lg transition-colors"
              style={{ color: S.inactiveText }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = S.hoverBg;
                e.currentTarget.style.color = S.hoverText;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
                e.currentTarget.style.color = S.inactiveText;
              }}
            >
              <X size={16} strokeWidth={2} />
            </button>
          </div>
          <SidebarBody collapsed={false} onClose={() => setSidebarOpen(false)} />
        </div>
      </div>

      {/* ── Desktop sidebar — theme-aware ───────────────────────── */}
      <div
        className={`hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:flex-col transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] ${
          sidebarCollapsed ? 'lg:w-[64px]' : 'lg:w-56'
        }`}
        style={{ background: S.bg, borderRight: `1px solid ${S.border}`, zIndex: 30 }}
      >
        {/* Desktop sidebar header */}
        <div
          className={`flex h-14 items-center flex-shrink-0 transition-all duration-200 ${
            sidebarCollapsed ? 'justify-center px-2' : 'px-4 gap-3'
          }`}
          style={{ borderBottom: `1px solid ${S.border}` }}
        >
          {/* Logo button — uses profile accent color */}
          <button
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="flex-shrink-0 flex items-center justify-center rounded-lg transition-colors"
            style={{ color: 'var(--user-color-600)', width: 32, height: 32 }}
            aria-label={sidebarCollapsed ? 'Expandir menú' : 'Colapsar menú'}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(var(--user-color-600-rgb, 201,150,26), 0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
            }}
          >
            <Logo size={20} />
          </button>

          {/* App name */}
          <span
            className="font-semibold tracking-tight transition-all duration-200 overflow-hidden whitespace-nowrap"
            style={{
              fontSize: '0.875rem',
              color: 'var(--tc-text-1)',
              maxWidth: sidebarCollapsed ? 0 : '160px',
              opacity: sidebarCollapsed ? 0 : 1,
            }}
          >
            {t('sidebar.appName')}
          </span>

          <div
            className="ml-auto transition-all duration-200 overflow-hidden"
            style={{ maxWidth: sidebarCollapsed ? 0 : '40px', opacity: sidebarCollapsed ? 0 : 1 }}
          >
            <ThemeToggle />
          </div>
        </div>

        <SidebarBody collapsed={sidebarCollapsed} onClose={undefined} />

        {/* Version badge — profile accent color */}
        {!sidebarCollapsed && (
          <div
            className="px-4 py-2.5 flex-shrink-0"
            style={{ borderTop: `1px solid ${S.divider}` }}
          >
            <p className="text-xs" style={{ color: 'var(--tc-text-3)' }}>
              v{packageJson.version} · {t('sidebar.developmentVersion') || 'dev'}
            </p>
          </div>
        )}
      </div>

      {/* ── Main content ─────────────────────────────────────────── */}
      <div
        className={`transition-[padding-left] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] ${
          sidebarCollapsed ? 'lg:pl-[64px]' : 'lg:pl-56'
        }`}
      >
        {/* Mobile top header — sin barra blanca ni título (ya está en la página) */}
        <div
          className="sticky top-0 z-30 flex h-14 items-center justify-between px-4 lg:hidden"
          style={{
            background: 'var(--tc-bg)',
            paddingTop: 'env(safe-area-inset-top)',
            height: 'calc(3.5rem + env(safe-area-inset-top))',
          }}
        >
          <button
            aria-label={t('sidebar.openMenu')}
            onClick={() => setSidebarOpen(true)}
            className="-ml-1 p-2 rounded-lg transition-colors"
            style={{ color: 'var(--tc-text-2)' }}
          >
            <Menu size={20} strokeWidth={2} />
          </button>
          <ThemeToggle />
        </div>

        {/* Page content */}
        <main className="p-4 pb-28 lg:p-6 lg:pb-8">
          {loadError && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              {t('common.loadError')}
              <button
                onClick={() => window.location.reload()}
                className="font-semibold underline underline-offset-2"
              >
                {t('common.retry')}
              </button>
            </div>
          )}
          <Suspense fallback={<LoadingSpinner />}>{children}</Suspense>
        </main>
      </div>

      {/* ── Mobile bottom navigation ─────────────────────────────── */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 lg:hidden flex items-center px-2"
        style={{
          background: 'var(--tc-surface)',
          borderTop: '1px solid var(--tc-border)',
          paddingBottom: 'max(env(safe-area-inset-bottom), 8px)',
          paddingTop: '4px',
        }}
      >
        {bottomNavItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              to={item.href}
              className="bottom-nav-item"
              aria-current={active ? 'page' : undefined}
              style={{ color: active ? 'var(--user-color-600)' : 'var(--tc-text-2)' }}
            >
              <Icon size={20} strokeWidth={active ? 2.25 : 1.75} />
              <span className="text-[10px] font-medium">{item.name}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};

export default Layout;
