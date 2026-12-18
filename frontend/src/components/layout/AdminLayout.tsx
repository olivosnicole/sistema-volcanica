import { useState, type FormEvent } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Users,
  HandCoins,
  IdCard,
  LayoutDashboard,
  Package,
  Receipt,
  LogOut,
  ShoppingCart,
  UserCog,
  ScrollText,
  KeyRound,
  TrendingDown,
  Wallet,
  LineChart,
  FileText,
  type LucideIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import logo from '../../assets/Logo_Volcanica_blue.png';
import { useAuth, puedeVer, NOMBRE_ROL } from '../../lib/auth';
import { api } from '../../lib/api';
import { Modal, Button, Field, Input, iniciales } from '../ui';

type Item = { to: string; label: string; icon: LucideIcon };

const SECCIONES: { titulo: string; items: Item[] }[] = [
  {
    titulo: 'General',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/reportes', label: 'Reportes', icon: FileText },
    ],
  },
  {
    titulo: 'Operación',
    items: [
      { to: '/pedidos', label: 'Gestión de Pedidos', icon: ShoppingCart },
      { to: '/clientes', label: 'Clientes y Rutas', icon: Users },
      { to: '/deudas', label: 'Deudas', icon: HandCoins },
      { to: '/personal', label: 'Personal', icon: IdCard },
    ],
  },
  { titulo: 'Planta', items: [{ to: '/inventario', label: 'Control de Bidones', icon: Package }] },
  {
    titulo: 'Finanzas',
    items: [
      { to: '/caja', label: 'Caja e ingresos', icon: Receipt },
      { to: '/gastos', label: 'Gastos', icon: TrendingDown },
      { to: '/planilla', label: 'Planilla', icon: Wallet },
      { to: '/resultados', label: 'Estado de resultados', icon: LineChart },
    ],
  },
  {
    titulo: 'Administración',
    items: [
      { to: '/usuarios', label: 'Usuarios', icon: UserCog },
      { to: '/bitacora', label: 'Bitácora', icon: ScrollText },
    ],
  },
];

const TODOS = SECCIONES.flatMap((s) => s.items);

function CambiarPassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState({ actual: '', nueva: '', repetir: '' });
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (form.nueva.length < 8) return toast.error('La nueva contraseña debe tener al menos 8 caracteres');
    if (form.nueva !== form.repetir) return toast.error('Las contraseñas nuevas no coinciden');
    setGuardando(true);
    try {
      await api('/auth/password', { method: 'PUT', body: JSON.stringify({ actual: form.actual, nueva: form.nueva }) });
      toast.success('Contraseña actualizada');
      setForm({ actual: '', nueva: '', repetir: '' });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo cambiar');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Cambiar contraseña"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="form-pass" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
        </>
      }
    >
      <form id="form-pass" onSubmit={guardar} className="space-y-4">
        <Field label="Contraseña actual">
          <Input type="password" autoComplete="current-password" value={form.actual} onChange={(e) => setForm({ ...form, actual: e.target.value })} />
        </Field>
        <Field label="Nueva contraseña" hint="Mínimo 8 caracteres">
          <Input type="password" autoComplete="new-password" value={form.nueva} onChange={(e) => setForm({ ...form, nueva: e.target.value })} />
        </Field>
        <Field label="Repite la nueva contraseña">
          <Input type="password" autoComplete="new-password" value={form.repetir} onChange={(e) => setForm({ ...form, repetir: e.target.value })} />
        </Field>
      </form>
    </Modal>
  );
}

export default function AdminLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { usuario, logout } = useAuth();
  const [cambiarPass, setCambiarPass] = useState(false);

  const actual = TODOS.find((i) => (i.to === '/' ? pathname === '/' : pathname.startsWith(i.to)));
  const hoy = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
  const secciones = SECCIONES.map((s) => ({ ...s, items: s.items.filter((i) => puedeVer(usuario?.rol, i.to)) })).filter(
    (s) => s.items.length > 0
  );

  const salir = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-screen bg-slate-50">
      {/* Menú lateral */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200/70 bg-white">
        <div className="flex items-center gap-3 px-5 pb-4 pt-5">
          <img src={logo} alt="Volcánica" className="h-11 w-11 rounded-2xl object-contain p-1 ring-1 ring-slate-200/80" />
          <div className="leading-tight">
            <p className="text-lg font-semibold tracking-tight text-slate-900">Volcánica</p>
            <p className="text-xs text-slate-500">Sistema de gestión</p>
          </div>
        </div>

        <nav className="sin-scroll flex-1 space-y-5 overflow-y-auto px-3 py-2">
          {secciones.map((s) => (
            <div key={s.titulo}>
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{s.titulo}</p>
              <div className="space-y-0.5">
                {s.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon size={18} className={isActive ? 'text-brand-500' : 'text-slate-400 group-hover:text-slate-600'} />
                        {label}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="m-3 rounded-2xl bg-slate-50 p-2">
          <div className="mb-1 flex items-center gap-3 px-2 py-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-500 text-sm font-semibold text-white">
              {iniciales(usuario?.nombre ?? '')}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold text-slate-800">{usuario?.nombre}</p>
              <p className="truncate text-xs text-slate-500">{usuario ? NOMBRE_ROL[usuario.rol] : ''}</p>
            </div>
          </div>
          <button
            onClick={() => setCambiarPass(true)}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-white hover:text-slate-900"
          >
            <KeyRound size={17} className="text-slate-400" /> Cambiar contraseña
          </button>
          <button
            onClick={salir}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-white hover:text-red-600"
          >
            <LogOut size={17} className="text-slate-400" /> Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Contenido */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between px-8">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-400">Volcánica</span>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-800">{actual?.label ?? 'Panel'}</span>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm text-slate-500 ring-1 ring-slate-200/70 first-letter:uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            <span className="first-letter:uppercase">{hoy}</span>
          </span>
        </header>

        <div className="flex-1 overflow-auto">
          <div className="mx-auto max-w-[1440px] px-6 pb-8 pt-2 lg:px-8">
            <Outlet />
          </div>
        </div>
      </main>

      <CambiarPassword open={cambiarPass} onClose={() => setCambiarPass(false)} />
    </div>
  );
}
