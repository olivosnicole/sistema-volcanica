// Clientes que deben bidones (envases) o dinero.
import { useCallback, useEffect, useState } from 'react';
import { HandCoins, MessageCircle, PackageOpen, Users, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { soles } from '../lib/formato';
import { Avatar, Badge, Button, Card, EmptyState, PageHeader, SearchInput, Segmented, Skeleton, StatCard } from './ui';
import { usePaginas } from './ui/Paginacion';
import CobrarDeuda, { type DeudaPedido } from './pedidos/CobrarDeuda';
import { fechaCorta, urlWhatsApp } from './pedidos/tipos';

interface Deudor {
  id: number;
  nombre: string;
  direccion: string;
  telefono: string;
  tipo: string;
  activo: boolean;
  bidones: number;
  dinero: number;
  pedidos: { id: number; fecha: string | null; total: number; saldo: number }[];
  ultimaEntrega: string | null;
}
interface Respuesta {
  clientes: Deudor[];
  totales: { bidones: number; dinero: number };
}
type Filtro = 'TODOS' | 'BIDONES' | 'DINERO';

const recordatorio = (c: Deudor) => {
  const partes = [c.dinero > 0 && `un saldo de S/ ${c.dinero.toFixed(2)}`, c.bidones > 0 && `${c.bidones} ${c.bidones === 1 ? 'bidón vacío' : 'bidones vacíos'} por devolver`].filter(Boolean);
  return `Hola ${c.nombre.split(' ')[0]}, te saludamos de agua Volcánica. Te recordamos que tienes ${partes.join(' y ')}. ¡Gracias!`;
};

export default function DeudasManager() {
  const [datos, setDatos] = useState<Respuesta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const [q, setQ] = useState('');
  const [aCobrar, setACobrar] = useState<DeudaPedido | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await api<Respuesta>('/deudas'));
      setError(null);
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Error al cargar las deudas';
      setError(m);
      toast.error(m);
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const clientes = datos?.clientes ?? [];
  const t = q.trim().toLowerCase();
  const lista = clientes
    .filter((c) => (filtro === 'BIDONES' ? c.bidones > 0 : filtro === 'DINERO' ? c.dinero > 0 : true))
    .filter((c) => !t || c.nombre.toLowerCase().includes(t) || c.telefono.includes(t))
    .sort((a, b) => (filtro === 'BIDONES' ? b.bidones - a.bidones : 0));
  const { visibles, pie } = usePaginas(lista, `${filtro}|${t}`);
  const conBidones = clientes.filter((c) => c.bidones > 0).length;
  const conDinero = clientes.filter((c) => c.dinero > 0).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Deudas" subtitle="Clientes que deben bidones o dinero" icon={HandCoins} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Clientes con deuda" value={datos ? clientes.length : '…'} icon={Users} tone="brand" />
        <StatCard label="Bidones por devolver" value={datos?.totales.bidones ?? '…'} icon={PackageOpen} tone="amber" hint={`${conBidones} cliente${conBidones === 1 ? '' : 's'}`} />
        <StatCard label="Dinero por cobrar" value={datos ? soles(datos.totales.dinero) : '…'} icon={Wallet} tone="red" hint={`${conDinero} cliente${conDinero === 1 ? '' : 's'}`} />
      </div>

      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between">
          <div className="w-full md:max-w-sm"><SearchInput placeholder="Buscar cliente o teléfono…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Segmented<Filtro>
            value={filtro}
            onChange={setFiltro}
            options={[
              { value: 'TODOS', label: `Todos (${clientes.length})` },
              { value: 'BIDONES', label: `Bidones (${conBidones})` },
              { value: 'DINERO', label: `Dinero (${conDinero})` },
            ]}
          />
        </div>
        {!datos && !error ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : error ? (
          <EmptyState icon={HandCoins} title="No se pudo cargar" text={error} />
        ) : lista.length === 0 ? (
          <EmptyState icon={HandCoins} title={clientes.length ? 'Sin resultados' : 'Nadie debe nada'} text={clientes.length ? 'Prueba con otro nombre o filtro.' : 'Aquí aparecerán los clientes que deban envases o dinero.'} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibles.map((c) => (
              <li key={c.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Avatar nombre={c.nombre} tone={c.tipo === 'Empresa' ? 'violet' : 'green'} />
                  <div className="min-w-48 flex-1">
                    <p className="font-semibold capitalize text-slate-800">{c.nombre}{!c.activo && <span className="font-normal normal-case text-slate-500"> · Dado de baja</span>}</p>
                    <p className="text-xs text-slate-500">{c.telefono} · {c.direccion}{c.ultimaEntrega && ` · Última entrega: ${fechaCorta(c.ultimaEntrega)}`}</p>
                  </div>
                  {c.bidones > 0 && <Badge tone="amber">{c.bidones} {c.bidones === 1 ? 'bidón' : 'bidones'}</Badge>}
                  {c.dinero > 0 && <Badge tone="red">{soles(c.dinero)}</Badge>}
                  <a
                    href={urlWhatsApp(c.telefono, recordatorio(c))}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  >
                    <MessageCircle size={15} /> Recordar
                  </a>
                </div>
                {c.pedidos.length > 0 && filtro !== 'BIDONES' && (
                  <ul className="mt-3 space-y-1.5 sm:ml-[52px]">
                    {c.pedidos.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2 text-sm">
                        <span className="text-slate-600">
                          Pedido #{p.id}{p.fecha && ` · ${fechaCorta(p.fecha)}`} · debe <b className="tabular-nums text-slate-900">{soles(p.saldo)}</b>
                          {p.saldo < p.total && ` de ${soles(p.total)}`}
                        </span>
                        <Button className="px-3 py-1.5 text-xs" onClick={() => setACobrar({ ...p, cliente: c.nombre })}>Cobrar</Button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
        {pie}
      </Card>
      <p className="text-xs text-slate-500">Los bidones se descuentan solos cuando el cliente devuelve vacíos en su siguiente entrega.</p>

      <CobrarDeuda deuda={aCobrar} onClose={() => setACobrar(null)} onCobrado={cargar} />
    </div>
  );
}
