import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { Users, LayoutDashboard, Package, Receipt, LogOut, ShoppingCart, type LucideIcon } from 'lucide-react';
import { Toaster } from 'react-hot-toast';
import logo from '../../assets/Logo_Volcanica_blue.png';

type Item = { to: string; label: string; icon: LucideIcon };

const SECCIONES: { titulo: string; items: Item[] }[] = [
  {
    titulo: 'General',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    titulo: 'Operación',
    items: [
      { to: '/pedidos', label: 'Gestión de Pedidos', icon: ShoppingCart },
      { to: '/clientes', label: 'Clientes y Rutas', icon: Users },
    ],
  },
  {
    titulo: 'Planta',
    items: [{ to: '/inventario', label: 'Control de Bidones', icon: Package }],
  },
  {
    titulo: 'Finanzas',
    items: [{ to: '/caja', label: 'Gastos y Caja', icon: Receipt }],
  },
];

const TODOS = SECCIONES.flatMap((s) => s.items);

export default function AdminLayout() {
  const { pathname } = useLocation();
  const actual = TODOS.find((i) => (i.to === '/' ? pathname === '/' : pathname.startsWith(i.to)));
  const hoy = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="flex h-screen bg-slate-50">
      {/* Menú lateral */}
      <aside className="flex w-64 shrink-0 flex-col bg-gradient-to-b from-brand-800 to-brand-900 text-white">
        <div className="flex items-center gap-3 px-5 py-5">
          <img src={logo} alt="Volcánica" className="h-11 w-11 rounded-xl bg-white object-contain p-1 shadow" />
          <div className="leading-tight">
            <p className="text-lg font-bold tracking-tight">Volcánica</p>
            <p className="text-xs text-blue-200">Sistema de gestión</p>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
          {SECCIONES.map((s) => (
            <div key={s.titulo}>
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-blue-300/70">{s.titulo}</p>
              <div className="space-y-0.5">
                {s.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                        isActive ? 'bg-white/10 text-white' : 'text-blue-100/80 hover:bg-white/5 hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-accent-400" />}
                        <Icon size={18} className={isActive ? 'text-accent-400' : 'text-blue-200/70 group-hover:text-white'} />
                        {label}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3">
          <div className="mb-2 flex items-center gap-3 rounded-lg px-3 py-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-400 text-sm font-bold text-brand-900">JP</div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold">Jefe de Planta</p>
              <p className="truncate text-xs text-blue-200">Administrador</p>
            </div>
          </div>
          <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-blue-100/80 transition-colors hover:bg-white/5 hover:text-white">
            <LogOut size={18} /> Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Contenido */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-8">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-400">Volcánica</span>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-800">{actual?.label ?? 'Panel'}</span>
          </div>
          <span className="inline-block text-sm text-slate-500 first-letter:uppercase">{hoy}</span>
        </header>

        <div className="flex-1 overflow-auto">
          <div className="mx-auto max-w-[1440px] p-6 lg:p-8">
            <Outlet />
          </div>
        </div>
      </main>

      <Toaster
        position="top-right"
        toastOptions={{ style: { borderRadius: '12px', fontSize: '14px' }, success: { iconTheme: { primary: '#059669', secondary: '#fff' } } }}
      />
    </div>
  );
}
