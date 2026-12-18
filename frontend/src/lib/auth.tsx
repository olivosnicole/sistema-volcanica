import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { api, sesion, EVENTO_SESION_EXPIRADA } from './api';

export type Rol = 'CEO' | 'JEFE_PLANTA' | 'OPERARIO';

export interface Usuario {
  id: number;
  nombre: string;
  email: string;
  rol: Rol;
}

export const NOMBRE_ROL: Record<Rol, string> = {
  CEO: 'CEO',
  JEFE_PLANTA: 'Jefe de Planta',
  OPERARIO: 'Operario',
};

// Qué rutas del panel puede ver cada rol (debe coincidir con los permisos del backend)
export const PERMISOS: Record<string, Rol[]> = {
  '/': ['CEO', 'JEFE_PLANTA'],
  '/pedidos': ['CEO', 'JEFE_PLANTA'],
  '/clientes': ['CEO', 'JEFE_PLANTA'],
  '/deudas': ['CEO', 'JEFE_PLANTA'],
  '/personal': ['CEO', 'JEFE_PLANTA'],
  '/inventario': ['CEO', 'JEFE_PLANTA', 'OPERARIO'],
  '/caja': ['CEO', 'JEFE_PLANTA'],
  '/gastos': ['CEO', 'JEFE_PLANTA'],
  '/planilla': ['CEO'],
  '/resultados': ['CEO'],
  '/reportes': ['CEO', 'JEFE_PLANTA'],
  '/usuarios': ['CEO'],
  '/bitacora': ['CEO'],
};

export const puedeVer = (rol: Rol | undefined, ruta: string) => !!rol && (PERMISOS[ruta] ?? []).includes(rol);
export const inicioPorRol = (rol: Rol) => (rol === 'OPERARIO' ? '/inventario' : '/');

interface AuthCtx {
  usuario: Usuario | null;
  cargando: boolean;
  login: (email: string, password: string) => Promise<Usuario>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);

  const logout = useCallback(() => {
    sesion.borrar();
    setUsuario(null);
  }, []);

  // Al abrir la app, valida el token guardado
  useEffect(() => {
    if (!sesion.token()) {
      setCargando(false);
      return;
    }
    api<Usuario>('/auth/me')
      .then(setUsuario)
      .catch(() => sesion.borrar())
      .finally(() => setCargando(false));
  }, []);

  // Si cualquier llamada devuelve 401, se cierra la sesión
  useEffect(() => {
    const onExpira = (e: Event) => {
      if (!sesion.token()) return;
      logout();
      toast.error((e as CustomEvent).detail || 'Tu sesión expiró');
    };
    window.addEventListener(EVENTO_SESION_EXPIRADA, onExpira);
    return () => window.removeEventListener(EVENTO_SESION_EXPIRADA, onExpira);
  }, [logout]);

  const login = async (email: string, password: string) => {
    const r = await api<{ token: string; usuario: Usuario }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    sesion.guardar(r.token);
    setUsuario(r.usuario);
    return r.usuario;
  };

  return <Ctx.Provider value={{ usuario, cargando, login, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return c;
}
