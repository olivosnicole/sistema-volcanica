import { useState, useEffect, useMemo, type FormEvent } from 'react';
import { Plus, Edit2, Trash2, Users, Home, Building2, PackageOpen, MapPin, Phone } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import DireccionInput, { ubicacionVacia } from './clientes/DireccionInput';
import { urlMapa } from './pedidos/tipos';
import {
  PageHeader,
  Card,
  StatCard,
  Badge,
  Button,
  IconButton,
  Modal,
  ConfirmDialog,
  Field,
  Input,
  Segmented,
  SearchInput,
  Avatar,
  EmptyState,
  Skeleton,
} from './ui';
import { usePaginas } from './ui/Paginacion';

interface Cliente {
  id: number;
  nombre: string;
  direccion: string;
  telefono: string;
  tipo: string;
  bidonesPrestados: number;
  latitud: number | null;
  longitud: number | null;
  direccionMapa: string | null;
}

type Filtro = 'Todos' | 'Hogar' | 'Empresa';
const formVacio = { nombre: '', telefono: '', tipo: 'Hogar', ...ubicacionVacia };

export default function ClienteManager() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('Todos');

  const [modalAbierto, setModalAbierto] = useState(false);
  const [form, setForm] = useState(formVacio);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aEliminar, setAEliminar] = useState<Cliente | null>(null);

  const cargar = async () => {
    try {
      const data = await api<Cliente[]>('/clientes');
      setClientes(Array.isArray(data) ? data : []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cargar clientes');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const abrirModal = (c?: Cliente) => {
    setForm(c ? { nombre: c.nombre, direccion: c.direccion, telefono: c.telefono, tipo: c.tipo, latitud: c.latitud, longitud: c.longitud, direccionMapa: c.direccionMapa } : formVacio);
    setEditandoId(c?.id ?? null);
    setModalAbierto(true);
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.nombre.trim() || !form.direccion.trim() || !form.telefono.trim()) {
      toast.error('Completa nombre, dirección y teléfono');
      return;
    }
    setGuardando(true);
    try {
      await api(editandoId ? `/clientes/${editandoId}` : '/clientes', {
        method: editandoId ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      toast.success(editandoId ? 'Cliente actualizado' : 'Cliente registrado');
      setModalAbierto(false);
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error en la operación');
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!aEliminar) return;
    try {
      await api(`/clientes/${aEliminar.id}`, { method: 'DELETE' });
      toast.success('Cliente dado de baja');
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al dar de baja', { duration: 6000 });
    } finally {
      setAEliminar(null);
    }
  };

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return clientes.filter(
      (c) =>
        (filtro === 'Todos' || c.tipo === filtro) &&
        (!q || c.nombre.toLowerCase().includes(q) || c.telefono.includes(q) || c.direccion.toLowerCase().includes(q))
    );
  }, [clientes, busqueda, filtro]);
  const { visibles, pie } = usePaginas(filtrados, `${filtro}|${busqueda}`);

  const hogares = clientes.filter((c) => c.tipo === 'Hogar').length;
  const empresas = clientes.filter((c) => c.tipo === 'Empresa').length;
  const conDeuda = clientes.filter((c) => c.bidonesPrestados > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes y Rutas"
        subtitle="Hogares y empresas a los que se reparte"
        icon={Users}
        actions={<Button icon={Plus} onClick={() => abrirModal()}>Nuevo cliente</Button>}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Clientes activos" value={clientes.length} icon={Users} tone="brand" />
        <StatCard label="Hogares" value={hogares} icon={Home} tone="green" />
        <StatCard label="Empresas" value={empresas} icon={Building2} tone="violet" />
        <StatCard
          label="Deben envases"
          value={conDeuda.length}
          hint={`${conDeuda.reduce((s, c) => s + c.bidonesPrestados, 0)} envases prestados en total`}
          icon={PackageOpen}
          tone="amber"
        />
      </div>

      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between">
          <div className="w-full md:max-w-sm">
            <SearchInput placeholder="Buscar por nombre, teléfono o dirección…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
          <Segmented<Filtro>
            value={filtro}
            onChange={setFiltro}
            options={[
              { value: 'Todos', label: `Todos (${clientes.length})` },
              { value: 'Hogar', label: `Hogar (${hogares})` },
              { value: 'Empresa', label: `Empresa (${empresas})` },
            ]}
          />
        </div>

        {cargando ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}
          </div>
        ) : filtrados.length === 0 ? (
          <EmptyState
            icon={Users}
            title={clientes.length === 0 ? 'Aún no hay clientes' : 'Sin resultados'}
            text={clientes.length === 0 ? 'Registra tu primer cliente con el botón "Nuevo cliente".' : 'Prueba con otro nombre o filtro.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Cliente</th>
                  <th className="px-3 py-3 font-medium">Dirección</th>
                  <th className="px-3 py-3 font-medium">Teléfono</th>
                  <th className="px-3 py-3 font-medium">Tipo</th>
                  <th className="px-3 py-3 text-center font-medium">Envases</th>
                  <th className="px-5 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibles.map((c) => (
                  <tr key={c.id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar nombre={c.nombre} tone={c.tipo === 'Empresa' ? 'violet' : 'green'} />
                        <div className="min-w-0">
                          <p className="truncate font-semibold capitalize text-slate-800">{c.nombre}</p>
                          <p className="text-xs text-slate-400">#{c.id}</p>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-xs px-3 py-3 text-slate-600">
                      <span className="flex items-center gap-1.5">
                        <MapPin size={14} className={`shrink-0 ${c.latitud !== null ? 'text-brand-600' : 'text-slate-300'}`} />
                        {c.latitud !== null && c.longitud !== null ? (
                          <a href={urlMapa(c.latitud, c.longitud)} target="_blank" rel="noreferrer" className="truncate hover:text-brand-700 hover:underline" title="Ubicación validada: abrir en el mapa">{c.direccion}</a>
                        ) : (
                          <span className="truncate" title="Sin validar en el mapa">{c.direccion}</span>
                        )}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-slate-600">
                      <span className="flex items-center gap-1.5">
                        <Phone size={14} className="text-slate-300" />
                        {c.telefono}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={c.tipo === 'Empresa' ? 'violet' : 'green'}>{c.tipo}</Badge>
                    </td>
                    <td className="px-3 py-3 text-center">
                      {c.bidonesPrestados > 0 ? (
                        <Badge tone="amber">Debe {c.bidonesPrestados}</Badge>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <IconButton icon={Edit2} label="Editar cliente" tone="brand" onClick={() => abrirModal(c)} />
                        <IconButton icon={Trash2} label="Dar de baja" tone="red" onClick={() => setAEliminar(c)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pie}
      </Card>

      <Modal
        open={modalAbierto}
        onClose={() => setModalAbierto(false)}
        title={editandoId ? 'Editar cliente' : 'Nuevo cliente'}
        subtitle={editandoId ? `Cliente #${editandoId}` : 'Datos para el reparto'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalAbierto(false)}>Cancelar</Button>
            <Button type="submit" form="form-cliente" disabled={guardando}>
              {guardando ? 'Guardando…' : editandoId ? 'Guardar cambios' : 'Registrar cliente'}
            </Button>
          </>
        }
      >
        <form id="form-cliente" onSubmit={guardar} className="space-y-4">
          <Field label="Tipo de cliente">
            <Segmented
              full
              value={form.tipo}
              onChange={(tipo) => setForm({ ...form, tipo })}
              options={[
                { value: 'Hogar', label: <><Home size={15} /> Hogar</> },
                { value: 'Empresa', label: <><Building2 size={15} /> Empresa</> },
              ]}
            />
          </Field>
          <Field label={form.tipo === 'Empresa' ? 'Razón social' : 'Nombre completo'}>
            <Input autoFocus value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder={form.tipo === 'Empresa' ? 'Ej. Clínica San Juan' : 'Ej. Rosa Quispe'} />
          </Field>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Dirección de entrega</span>
            <DireccionInput value={form} onChange={(u) => setForm({ ...form, ...u })} />
          </div>
          <Field label="Teléfono">
            <Input type="tel" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} placeholder="9 dígitos" />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={aEliminar !== null}
        title="Dar de baja al cliente"
        message={
          <>
            <strong className="capitalize">{aEliminar?.nombre}</strong> dejará de aparecer en la lista. Su historial de pedidos y pagos se conserva.
          </>
        }
        confirmLabel="Dar de baja"
        danger
        onConfirm={eliminar}
        onCancel={() => setAEliminar(null)}
      />
    </div>
  );
}
