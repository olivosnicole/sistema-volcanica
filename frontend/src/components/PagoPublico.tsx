// Página PÚBLICA de pago (/pagar/:token): la abre el cliente desde el link que le envían por WhatsApp.
// No usa sesión. Con Culqi la tarjeta se ingresa en el formulario seguro de Culqi (nunca pasa por nuestro servidor).
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { CreditCard, ShieldCheck, CheckCircle2, Clock, AlertCircle, Lock, Droplets, FlaskConical, Loader2 } from 'lucide-react';
import { API_URL } from '../lib/api';
import logo from '../assets/Logo_Volcanica_blue.png';

interface Info {
  estado: 'PENDIENTE' | 'PROCESANDO' | 'PAGADO' | 'VENCIDO';
  monto: number;
  abonado: number;
  pedido: { id: number; cliente: string; fecha: string; bidones: number; envasesNuevos: number; precioRecarga: number; precioEnvase: number };
  proveedor: 'CULQI' | 'DEMO';
  llavePublica: string | null;
  pagadoEn: string | null;
  operacion: string | null;
  expiraEn: string;
  tarjetasDemo?: { aprobada: string; rechazada: string };
}

// Tipos mínimos del script de Culqi Checkout v4
type CulqiGlobal = {
  publicKey: string;
  settings: (o: Record<string, unknown>) => void;
  options: (o: Record<string, unknown>) => void;
  open: () => void;
  close: () => void;
  token?: { id: string; email: string };
  error?: { user_message?: string };
};
declare global {
  interface Window {
    Culqi?: CulqiGlobal;
    culqi?: () => void;
  }
}

const soles = (n: number) => `S/ ${n.toFixed(2)}`;

function cargarCulqi(): Promise<CulqiGlobal> {
  return new Promise((resolve, reject) => {
    if (window.Culqi) return resolve(window.Culqi);
    const s = document.createElement('script');
    s.src = 'https://checkout.culqi.com/js/v4';
    s.onload = () => (window.Culqi ? resolve(window.Culqi) : reject(new Error('No cargó Culqi')));
    s.onerror = () => reject(new Error('No se pudo cargar la pasarela. Revisa tu conexión.'));
    document.head.appendChild(s);
  });
}

const formatoTarjeta = (v: string) => v.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');

// Marco de la página (fuera del componente para no perder el foco de los inputs al re-renderizar)
function Marco({ children, culqi }: { children: ReactNode; culqi?: boolean }) {
  return (
    <div className="min-h-screen bg-brand-50 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3 text-brand-900">
          <img src={logo} alt="" className="h-11 w-11 rounded-2xl bg-white object-contain p-1 shadow-sm" />
          <div className="leading-tight">
            <p className="text-lg font-semibold">Volcánica</p>
            <p className="text-xs text-brand-700">Agua de mesa</p>
          </div>
        </div>
        <div className="overflow-hidden rounded-[28px] bg-white shadow-[0_12px_40px_-16px_rgba(10,63,61,0.25)] ring-1 ring-slate-200/60">{children}</div>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-brand-700">
          <Lock size={12} /> Pago seguro{culqi ? ' procesado por Culqi' : ''}
        </p>
      </div>
    </div>
  );
}

export default function PagoPublico() {
  const { token = '' } = useParams();
  const [info, setInfo] = useState<Info | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [tarjeta, setTarjeta] = useState('');
  const [venc, setVenc] = useState('');
  const [cvv, setCvv] = useState('');
  const [pagando, setPagando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = () =>
    fetch(`${API_URL}/pago-publico/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok) throw new Error(b.error || 'Link no válido');
        setInfo(b);
      })
      .catch((e) => setErrorCarga(e.message));

  useEffect(() => {
    document.title = 'Pagar pedido · Volcánica';
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const enviarPago = async (datos: Record<string, string>) => {
    setPagando(true);
    setError(null);
    try {
      const r = await fetch(`${API_URL}/pago-publico/${encodeURIComponent(token)}/pagar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'No se pudo completar el pago');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar el pago');
    } finally {
      setPagando(false);
    }
  };

  const pagarCulqi = async () => {
    if (!info?.llavePublica) return;
    setError(null);
    try {
      const Culqi = await cargarCulqi();
      Culqi.publicKey = info.llavePublica;
      Culqi.settings({ title: 'Volcánica', currency: 'PEN', amount: Math.round(info.monto * 100) });
      Culqi.options({ lang: 'auto', installments: false, paymentMethods: { tarjeta: true, yape: false, bancaMovil: false, agente: false, billetera: false, cuotealo: false } });
      window.culqi = () => {
        if (Culqi.token) {
          Culqi.close();
          enviarPago({ email: Culqi.token.email, tokenCulqi: Culqi.token.id });
        } else if (Culqi.error) {
          setError(Culqi.error.user_message || 'No se pudo validar la tarjeta');
        }
      };
      Culqi.open();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo abrir la pasarela');
    }
  };

  const pagarDemo = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{2}\/\d{2}$/.test(venc) || cvv.length < 3) return setError('Completa la fecha de vencimiento (MM/AA) y el CVV.');
    enviarPago({ email, tarjetaDemo: tarjeta });
  };

  if (errorCarga) {
    return (
      <Marco>
        <div className="p-8 text-center">
          <AlertCircle className="mx-auto text-red-500" size={40} />
          <h1 className="mt-3 text-lg font-bold text-slate-900">Link no disponible</h1>
          <p className="mt-1 text-sm text-slate-500">{errorCarga}</p>
        </div>
      </Marco>
    );
  }
  if (!info) {
    return (
      <Marco>
        <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
          <Loader2 className="animate-spin" size={18} /> Cargando…
        </div>
      </Marco>
    );
  }

  const p = info.pedido;
  const recargas = p.bidones - p.envasesNuevos;

  const resumen = (
    <div className="border-b border-slate-100 bg-slate-50 px-6 py-5">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pedido #{p.id}</p>
      <p className="mt-0.5 font-semibold capitalize text-slate-900">{p.cliente}</p>
      <ul className="mt-3 space-y-1 text-sm text-slate-600">
        {recargas > 0 && (
          <li className="flex justify-between"><span className="flex items-center gap-1.5"><Droplets size={14} className="text-brand-600" />{recargas} recarga{recargas !== 1 && 's'} × {soles(p.precioRecarga)}</span><span>{soles(recargas * p.precioRecarga)}</span></li>
        )}
        {p.envasesNuevos > 0 && (
          <li className="flex justify-between"><span>{p.envasesNuevos} envase{p.envasesNuevos !== 1 && 's'} nuevo{p.envasesNuevos !== 1 && 's'} × {soles(p.precioEnvase)}</span><span>{soles(p.envasesNuevos * p.precioEnvase)}</span></li>
        )}
        {info.abonado > 0 && (
          <li className="flex justify-between text-emerald-700"><span>Ya pagado</span><span>− {soles(info.abonado)}</span></li>
        )}
      </ul>
      <div className="mt-3 flex items-end justify-between border-t border-slate-200 pt-3">
        <span className="text-sm font-medium text-slate-600">Total a pagar</span>
        <span className="text-3xl font-bold tabular-nums text-slate-900">{soles(info.monto)}</span>
      </div>
    </div>
  );

  if (info.estado === 'PAGADO') {
    return (
      <Marco>
        <div className="px-6 py-8 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50">
            <CheckCircle2 className="text-emerald-600" size={36} />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">¡Pago realizado!</h1>
          <p className="mt-1 text-sm text-slate-500">Gracias por tu compra. Guarda este comprobante.</p>
        </div>
        {resumen}
        <dl className="space-y-1.5 px-6 py-5 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">N° de operación</dt><dd className="font-mono text-slate-800">{info.operacion}</dd></div>
          {info.pagadoEn && <div className="flex justify-between"><dt className="text-slate-500">Fecha</dt><dd className="text-slate-800">{new Date(info.pagadoEn).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>}
        </dl>
      </Marco>
    );
  }

  if (info.estado === 'VENCIDO') {
    return (
      <Marco>
        <div className="p-8 text-center">
          <Clock className="mx-auto text-amber-500" size={40} />
          <h1 className="mt-3 text-lg font-bold text-slate-900">Este link venció</h1>
          <p className="mt-1 text-sm text-slate-500">Pide a Volcánica que te envíe un link nuevo.</p>
        </div>
      </Marco>
    );
  }

  return (
    <Marco culqi={info.proveedor === 'CULQI'}>
      {info.proveedor === 'DEMO' && (
        <div className="flex items-start gap-2 bg-amber-50 px-6 py-3 text-xs text-amber-800">
          <FlaskConical size={15} className="mt-px shrink-0" />
          <span><b>Modo demostración:</b> no se cobra dinero real. Usa la tarjeta de prueba.</span>
        </div>
      )}
      {resumen}

      <div className="px-6 py-6">
        {error && (
          <p role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}

        {info.proveedor === 'CULQI' ? (
          <button
            onClick={pagarCulqi}
            disabled={pagando || info.estado === 'PROCESANDO'}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-3.5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-60"
          >
            {pagando ? <Loader2 className="animate-spin" size={18} /> : <CreditCard size={18} />}
            {pagando ? 'Procesando pago…' : `Pagar ${soles(info.monto)} con tarjeta`}
          </button>
        ) : (
          <form onSubmit={pagarDemo} className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Correo para tu comprobante</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" placeholder="tu@correo.com" autoComplete="email" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Número de tarjeta</span>
              <input inputMode="numeric" required value={tarjeta} onChange={(e) => setTarjeta(formatoTarjeta(e.target.value))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm tracking-wider focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" placeholder="4111 1111 1111 1111" autoComplete="off" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Vence (MM/AA)</span>
                <input inputMode="numeric" required value={venc} onChange={(e) => setVenc(e.target.value.replace(/\D/g, '').slice(0, 4).replace(/(\d{2})(?=\d)/, '$1/'))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" placeholder="12/29" autoComplete="off" />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">CVV</span>
                <input inputMode="numeric" required value={cvv} onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" placeholder="123" autoComplete="off" />
              </label>
            </div>
            <button type="button" onClick={() => { setTarjeta(formatoTarjeta(info.tarjetasDemo?.aprobada ?? '')); setVenc('12/29'); setCvv('123'); }} className="text-xs font-semibold text-brand-700 hover:underline">
              Usar tarjeta de prueba
            </button>
            <button
              type="submit"
              disabled={pagando || info.estado === 'PROCESANDO'}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-3.5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-60"
            >
              {pagando ? <Loader2 className="animate-spin" size={18} /> : <CreditCard size={18} />}
              {pagando ? 'Procesando pago…' : `Pagar ${soles(info.monto)}`}
            </button>
          </form>
        )}
        <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <ShieldCheck size={13} /> Link válido hasta el {new Date(info.expiraEn).toLocaleDateString('es-PE', { day: 'numeric', month: 'long' })}
        </p>
      </div>
    </Marco>
  );
}
