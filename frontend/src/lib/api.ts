// URL del backend. Se puede cambiar con VITE_API_URL en frontend/.env
// Compilado, el panel lo entrega el mismo servidor que la API: basta con /api
export const API_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:3000/api' : '/api');

const CLAVE_TOKEN = 'volcanica.token';

export const sesion = {
  token: () => localStorage.getItem(CLAVE_TOKEN),
  guardar: (t: string) => localStorage.setItem(CLAVE_TOKEN, t),
  borrar: () => localStorage.removeItem(CLAVE_TOKEN),
};

// Evento que escucha AuthProvider para cerrar sesión cuando el token vence
export const EVENTO_SESION_EXPIRADA = 'volcanica:sesion-expirada';

// fetch + JSON con el token de sesión. Lanza Error con el mensaje del backend ({ error: "..." }).
export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const token = sesion.token();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('/auth/login')) {
    window.dispatchEvent(new CustomEvent(EVENTO_SESION_EXPIRADA, { detail: body?.error }));
  }
  if (!res.ok) throw new Error(body?.error || `Error ${res.status}`);
  return body as T;
}
