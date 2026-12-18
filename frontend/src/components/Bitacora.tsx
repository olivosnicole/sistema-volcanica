import { useCallback, useEffect, useState } from 'react';
import { ScrollText, RefreshCw, LogIn, ShoppingCart, Users, Package, Wallet, UserCog, Activity } from 'lucide-react';
import { api } from '../lib/api';
import { NOMBRE_ROL, type Rol } from '../lib/auth';
import { PageHeader, Card, Badge, Button, Input, Select, SearchInput, EmptyState, Skeleton, type Tono } from './ui';
import { usePaginas } from './ui/Paginacion';

interface Registro {
  id: number;
  fecha: string;
  usuarioId: number | null;
  usuarioNombre: string;
  rol: string;
  accion: string;
  metodo: string;
  ruta: string;
  ip: string | null;
}

interface UsuarioMin {
  id: number;
  nombre: string;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function iconoDe(r: Registro) {
  if (r.accion === 'Inició sesión') return LogIn;
  if (r.ruta.includes('/pedidos')) return ShoppingCart;
  if (r.ruta.includes('/clientes')) return Users;
  if (r.ruta.includes('/inventario')) return Package;
  if (r.ruta.includes('/pagos') || r.ruta.includes('/pago-publico')) return Wallet;
  if (r.ruta.includes('/usuarios') || r.ruta.includes('/auth')) return UserCog;
  return Activity;
}

const TONO_ROL: Record<string, Tono> = { CEO: 'violet', JEFE_PLANTA: 'brand', OPERARIO: 'amber', APP: 'green', PASARELA: 'green' };
const nombreRol = (r: string) => (r === 'APP' ? 'App Yape' : r === 'PASARELA' ? 'Pasarela' : NOMBRE_ROL[r as Rol] ?? r);

export default function Bitacora() {
  const hoy = new Date();
  const [desde, setDesde] = useState(iso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 6)));
  const [hasta, setHasta] = useState(iso(hoy));
  const [usuarioId, setUsuarioId] = useState('');
  const [q, setQ] = useState('');
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [usuarios, setUsuarios] = useState<UsuarioMin[]>([]);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    const params = new URLSearchParams({ desde, hasta, limite: '1000' });
    if (usuarioId) params.set('usuarioId', usuarioId);
    if (q.trim()) params.set('q', q.trim());
    try {
      setRegistros(await api<Registro[]>(`/auditoria?${params}`));
    } finally {
      setCargando(false);
    }
  }, [desde, hasta, usuarioId, q]);

  useEffect(() => {
    const t = setTimeout(cargar, 250);
    return () => clearTimeout(t);
  }, [cargar]);

  useEffect(() => {
    api<UsuarioMin[]>('/usuarios').then(setUsuarios).catch(() => {});
  }, []);

  // Agrupar por día
  const { visibles, pie } = usePaginas(registros, [desde, hasta, usuarioId, q].join('|'), 20);
  const grupos = visibles.reduce<Record<string, Registro[]>>((acc, r) => {
    const k = new Date(r.fecha).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
    (acc[k] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bitácora"
        subtitle="Registro de quién hizo qué y cuándo"
        icon={ScrollText}
        actions={<Button variant="ghost" icon={RefreshCw} onClick={cargar} aria-label="Actualizar" />}
      />

      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
          <div className="w-full lg:max-w-xs">
            <SearchInput placeholder="Buscar acción… (ej. pedido #12)" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)} className="lg:max-w-52" aria-label="Usuario">
            <option value="">Todos los usuarios</option>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
          </Select>
          <div className="flex items-center gap-1.5 lg:ml-auto">
            <Input type="date" value={desde} max={hasta} onChange={(e) => e.target.value && setDesde(e.target.value)} className="max-w-40" aria-label="Desde" />
            <span className="text-slate-400">–</span>
            <Input type="date" value={hasta} min={desde} onChange={(e) => e.target.value && setHasta(e.target.value)} className="max-w-40" aria-label="Hasta" />
          </div>
        </div>

        {cargando && registros.length === 0 ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : registros.length === 0 ? (
          <EmptyState icon={ScrollText} title="Sin registros" text="No hay acciones en este periodo con esos filtros." />
        ) : (
          <div>
            {Object.entries(grupos).map(([dia, items]) => (
              <section key={dia}>
                <h4 className="border-b border-slate-100 bg-slate-50 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {dia}
                </h4>
                <ul className="divide-y divide-slate-100">
                  {items.map((r) => {
                    const Icon = iconoDe(r);
                    return (
                      <li key={r.id} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50">
                        <span className="w-16 shrink-0 whitespace-nowrap text-xs tabular-nums text-slate-400">
                          {new Date(r.fecha).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                          <Icon size={15} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-slate-800">
                            <span className="font-semibold">{r.usuarioNombre}</span> <span className="text-slate-600">{r.accion.charAt(0).toLowerCase() + r.accion.slice(1)}</span>
                          </p>
                        </div>
                        <Badge tone={TONO_ROL[r.rol] ?? 'slate'}>{nombreRol(r.rol)}</Badge>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
        {pie}
      </Card>
    </div>
  );
}
