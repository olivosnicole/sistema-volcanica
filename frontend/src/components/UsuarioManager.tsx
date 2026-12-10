import { useEffect, useState, type FormEvent } from 'react';
import { UserCog, Plus, Edit2, ShieldCheck, HardHat, Briefcase, Power } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { useAuth, NOMBRE_ROL, type Rol } from '../lib/auth';
import { PageHeader, Card, Badge, Button, IconButton, Modal, ConfirmDialog, Field, Input, Avatar, EmptyState, Skeleton, type Tono } from './ui';

interface UsuarioFila {
  id: number;
  nombre: string;
  email: string;
  rol: Rol;
  activo: boolean;
  creadoEn: string;
  ultimoAcceso: string | null;
}

const ROLES: { rol: Rol; icon: typeof ShieldCheck; tone: Tono; desc: string }[] = [
  { rol: 'CEO', icon: ShieldCheck, tone: 'violet', desc: 'Ve todo, administra usuarios y revisa la bitácora' },
  { rol: 'JEFE_PLANTA', icon: Briefcase, tone: 'brand', desc: 'Pedidos, clientes, caja, inventario y dashboard' },
  { rol: 'OPERARIO', icon: HardHat, tone: 'amber', desc: 'Solo Control de Bidones: registra lavados y mermas' },
];
const FONDO_ROL: Partial<Record<Tono, string>> = { violet: 'bg-violet-100 text-violet-700', brand: 'bg-brand-50 text-brand-700', amber: 'bg-amber-100 text-amber-700' };
const tonoRol = (r: Rol) => ROLES.find((x) => x.rol === r)?.tone ?? 'slate';

function haceCuanto(iso: string | null) {
  if (!iso) return 'Nunca';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'Ahora';
  if (min < 60) return `Hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Hace ${h} h`;
  return new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' });
}

const formVacio = { nombre: '', email: '', password: '', rol: 'OPERARIO' as Rol };

export default function UsuarioManager() {
  const { usuario: yo } = useAuth();
  const [usuarios, setUsuarios] = useState<UsuarioFila[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState<UsuarioFila | null>(null);
  const [form, setForm] = useState(formVacio);
  const [guardando, setGuardando] = useState(false);
  const [aCambiarEstado, setACambiarEstado] = useState<UsuarioFila | null>(null);

  const cargar = async () => {
    try {
      setUsuarios(await api<UsuarioFila[]>('/usuarios'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cargar usuarios');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const abrir = (u?: UsuarioFila) => {
    setEditando(u ?? null);
    setForm(u ? { nombre: u.nombre, email: u.email, password: '', rol: u.rol } : formVacio);
    setModal(true);
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    try {
      if (editando) {
        await api(`/usuarios/${editando.id}`, {
          method: 'PUT',
          body: JSON.stringify({ nombre: form.nombre, rol: form.rol, ...(form.password ? { password: form.password } : {}) }),
        });
        toast.success(form.password ? 'Usuario actualizado y contraseña restablecida' : 'Usuario actualizado');
      } else {
        await api('/usuarios', { method: 'POST', body: JSON.stringify(form) });
        toast.success('Usuario creado');
      }
      setModal(false);
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const cambiarEstado = async () => {
    if (!aCambiarEstado) return;
    try {
      await api(`/usuarios/${aCambiarEstado.id}`, { method: 'PUT', body: JSON.stringify({ activo: !aCambiarEstado.activo }) });
      toast.success(aCambiarEstado.activo ? 'Usuario desactivado' : 'Usuario reactivado');
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo cambiar el estado');
    } finally {
      setACambiarEstado(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuarios"
        subtitle="Quién puede entrar al sistema y qué puede hacer"
        icon={UserCog}
        actions={<Button icon={Plus} onClick={() => abrir()}>Nuevo usuario</Button>}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {ROLES.map(({ rol, icon: Icon, tone, desc }) => (
          <div key={rol} className="flex gap-3 rounded-[20px] border border-slate-200/70 bg-white p-4 shadow-sm">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${FONDO_ROL[tone]}`}><Icon size={18} /></span>
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-semibold text-slate-800">
                {NOMBRE_ROL[rol]}
                <span className="text-xs font-normal text-slate-400">· {usuarios.filter((u) => u.rol === rol && u.activo).length} activos</span>
              </p>
              <p className="mt-0.5 text-xs text-slate-500">{desc}</p>
            </div>
          </div>
        ))}
      </div>

      <Card bodyClassName="p-0">
        {cargando ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : usuarios.length === 0 ? (
          <EmptyState icon={UserCog} title="Sin usuarios" />
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Usuario</th>
                <th className="px-3 py-3 font-medium">Rol</th>
                <th className="px-3 py-3 font-medium">Estado</th>
                <th className="px-3 py-3 font-medium">Último acceso</th>
                <th className="px-5 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usuarios.map((u) => (
                <tr key={u.id} className={`hover:bg-slate-50 ${u.activo ? '' : 'opacity-60'}`}>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar nombre={u.nombre} tone={tonoRol(u.rol)} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800">
                          {u.nombre} {u.id === yo?.id && <span className="text-xs font-normal text-slate-400">(tú)</span>}
                        </p>
                        <p className="truncate text-xs text-slate-500">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3"><Badge tone={tonoRol(u.rol)}>{NOMBRE_ROL[u.rol]}</Badge></td>
                  <td className="px-3 py-3">{u.activo ? <Badge tone="green">Activo</Badge> : <Badge tone="slate">Inactivo</Badge>}</td>
                  <td className="px-3 py-3 text-slate-600">{haceCuanto(u.ultimoAcceso)}</td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-1">
                      <IconButton icon={Edit2} label="Editar usuario" tone="brand" onClick={() => abrir(u)} />
                      {u.id !== yo?.id && (
                        <IconButton icon={Power} label={u.activo ? 'Desactivar' : 'Reactivar'} tone={u.activo ? 'red' : 'brand'} onClick={() => setACambiarEstado(u)} />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editando ? 'Editar usuario' : 'Nuevo usuario'}
        subtitle={editando?.email}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>Cancelar</Button>
            <Button type="submit" form="form-usuario" disabled={guardando}>{guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear usuario'}</Button>
          </>
        }
      >
        <form id="form-usuario" onSubmit={guardar} className="space-y-4">
          <Field label="Nombre completo">
            <Input autoFocus value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
          </Field>
          {!editando && (
            <Field label="Correo (para iniciar sesión)">
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="nombre@volcanica.pe" />
            </Field>
          )}
          <Field label={editando ? 'Nueva contraseña' : 'Contraseña inicial'} hint={editando ? 'Déjalo vacío para no cambiarla. Mínimo 8 caracteres.' : 'Mínimo 8 caracteres. El usuario podrá cambiarla al entrar.'}>
            <Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label="Rol">
            <div className="space-y-2">
              {ROLES.map(({ rol, icon: Icon, desc }) => (
                <label
                  key={rol}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                    form.rol === rol ? 'border-brand-600 bg-brand-50/60 ring-1 ring-brand-600' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input type="radio" name="rol" className="mt-1 accent-brand-700" checked={form.rol === rol} onChange={() => setForm({ ...form, rol })} />
                  <div>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon size={14} /> {NOMBRE_ROL[rol]}</p>
                    <p className="text-xs text-slate-500">{desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={aCambiarEstado !== null}
        title={aCambiarEstado?.activo ? 'Desactivar usuario' : 'Reactivar usuario'}
        message={
          aCambiarEstado?.activo
            ? `${aCambiarEstado?.nombre} ya no podrá iniciar sesión. Su historial en la bitácora se conserva.`
            : `${aCambiarEstado?.nombre} podrá volver a iniciar sesión.`
        }
        confirmLabel={aCambiarEstado?.activo ? 'Desactivar' : 'Reactivar'}
        danger={aCambiarEstado?.activo}
        onConfirm={cambiarEstado}
        onCancel={() => setACambiarEstado(null)}
      />
    </div>
  );
}
