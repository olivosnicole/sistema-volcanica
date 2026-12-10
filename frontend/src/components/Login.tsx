import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn, Droplets, ShieldCheck, BarChart3, Truck } from 'lucide-react';
import { useAuth, inicioPorRol } from '../lib/auth';
import logo from '../assets/Logo_Volcanica_blue.png';

export default function Login() {
  const { usuario, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ver, setVer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (usuario) return <Navigate to={inicioPorRol(usuario.rol)} replace />;

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const u = await login(email.trim(), password);
      navigate(inicioPorRol(u.rol), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Panel de marca */}
      <div className="relative hidden overflow-hidden bg-brand-50 p-12 text-brand-900 lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-100/70" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-white/70" />

        <div className="relative flex items-center gap-3">
          <img src={logo} alt="" className="h-12 w-12 rounded-2xl bg-white object-contain p-1 shadow-sm" />
          <div>
            <p className="text-xl font-semibold">Volcánica</p>
            <p className="text-sm text-brand-700">Agua de mesa</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">Gestión de planta, reparto y caja en un solo lugar.</h1>
          <ul className="mt-8 space-y-4 text-brand-900/80">
            {[
              { icon: Truck, t: 'Pedidos desde la toma hasta la entrega' },
              { icon: Droplets, t: 'Inventario de bidones con historial de movimientos' },
              { icon: BarChart3, t: 'Indicadores de ventas en tiempo real' },
              { icon: ShieldCheck, t: 'Accesos por rol y bitácora de acciones' },
            ].map(({ icon: Icon, t }) => (
              <li key={t} className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white shadow-sm">
                  <Icon size={18} className="text-brand-500" />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-brand-700/70">© {new Date().getFullYear()} Volcánica</p>
      </div>

      {/* Formulario */}
      <div className="flex items-center justify-center bg-white p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src={logo} alt="" className="h-11 w-11 rounded-xl bg-white object-contain p-1 shadow" />
            <p className="text-xl font-semibold text-brand-800">Volcánica</p>
          </div>

          <h2 className="text-[26px] font-semibold tracking-tight text-slate-900">Iniciar sesión</h2>
          <p className="mt-1 text-sm text-slate-500">Ingresa con tu correo y contraseña.</p>

          <form onSubmit={entrar} className="mt-8 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Correo</span>
              <input
                type="email"
                autoComplete="username"
                autoFocus
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
                placeholder="tu@volcanica.pe"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Contraseña</span>
              <div className="relative">
                <input
                  type={ver ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 pr-10 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
                />
                <button
                  type="button"
                  onClick={() => setVer(!ver)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                  aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {ver ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={enviando}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-60"
            >
              <LogIn size={17} />
              {enviando ? 'Ingresando…' : 'Ingresar'}
            </button>
          </form>

          <p className="mt-8 text-center text-xs text-slate-400">¿Olvidaste tu contraseña? Pide al CEO que la restablezca.</p>
        </div>
      </div>
    </div>
  );
}
