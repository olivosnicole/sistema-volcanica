import type { Tono } from '../ui';

export interface Cliente {
  id: number;
  nombre: string;
  direccion: string;
  telefono: string;
  tipo: string;
  bidonesPrestados: number;
  latitud?: number | null;
  longitud?: number | null;
}

export interface PagoYape {
  id: number;
  monto: string | number;
  remitente: string | null;
  numeroOperacion: string | null;
  fechaHora: string;
}

export interface PagoPedido extends PagoYape {
  metodoPago: string;
  origen: string;
}

export interface Pedido {
  id: number;
  cliente: Cliente;
  cantidadSolicitada: number;
  cantidadEntregada: number | null;
  vaciosDevueltos: number | null;
  envasesNuevosVendidos: number;
  precioUnitarioRecarga: string | number;
  precioUnitarioEnvase: string | number;
  montoTotal: string | number | null;
  estado: 'PENDIENTE' | 'EN_RUTA' | 'COMPLETADO' | 'CANCELADO';
  metodoPago: string | null;
  fechaCreacion: string;
  fechaCompletado: string | null;
  repartidorId: number | null;
  repartidor?: { id: number; nombre: string } | null;
  pagos: PagoPedido[];
  saldo: number; // lo que el cliente aún debe
  correcciones: number; // cuántas veces se corrigió
  solicitudPago?: { token: string; estado: string; expiraEn: string; monto: string | number } | null;
}

export interface EmpleadoMin {
  id: number;
  nombre: string;
  cargo: string;
}

export const TONO_METODO: Record<string, Tono> = { Efectivo: 'green', Yape: 'violet', Transferencia: 'brand', Tarjeta: 'brand', Mixto: 'slate' };

export const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
export const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
export function hace(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
}

export const telefonoWhatsApp = (tel: string) => {
  const d = tel.replace(/\D/g, '');
  return d.length === 9 ? `51${d}` : d; // celulares peruanos de 9 dígitos
};
export const urlWhatsApp = (tel: string, texto: string) => `https://wa.me/${telefonoWhatsApp(tel)}?text=${encodeURIComponent(texto)}`;

export const urlMapa = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
