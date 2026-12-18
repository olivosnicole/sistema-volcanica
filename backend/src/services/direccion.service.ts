// VALIDACIÓN DE DIRECCIONES con Nominatim (OpenStreetMap). Gratis y sin clave.
// Condiciones de uso: máximo 1 consulta por segundo, sin autocompletado, e identificar la aplicación.
// Por eso se consulta solo cuando el usuario presiona "Validar", en fila y con memoria de resultados.
// A OpenStreetMap se envía únicamente el texto de la dirección, nunca el nombre ni el teléfono del cliente.
const URL_BASE = () => process.env.GEO_URL || 'https://nominatim.openstreetmap.org';
const AGENTE = () => process.env.GEO_USER_AGENT || 'reparto-agua-validador/1.0';
const CIUDAD = () => (process.env.GEO_CIUDAD ?? '').trim();

export interface Lugar {
  direccion: string;
  lat: number;
  lng: number;
  exacta: boolean; // true si el mapa reconoció el número de puerta
}
export class ServicioMapaError extends Error {}

const memoria = new Map<string, Lugar[]>();
let cola: Promise<unknown> = Promise.resolve();
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function consultar(q: string): Promise<Lugar[]> {
  const params = new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', countrycodes: 'pe', limit: '5', 'accept-language': 'es' });
  let datos: { display_name: string; lat: string; lon: string; address?: { house_number?: string } }[];
  try {
    const res = await fetch(`${URL_BASE()}/search?${params}`, { headers: { 'User-Agent': AGENTE() }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    datos = (await res.json()) as typeof datos;
  } catch (e) {
    console.error('Servicio de mapas:', e instanceof Error ? e.message : e);
    throw new ServicioMapaError('El servicio de mapas no responde. Puedes guardar la dirección sin validar.');
  }
  const lugares = datos
    .map((d) => ({ direccion: d.display_name, lat: Number(d.lat), lng: Number(d.lon), exacta: Boolean(d.address?.house_number) }))
    // Una avenida larga viene en varios tramos con el mismo nombre: basta con uno
    .filter((l, i, todos) => todos.findIndex((x) => x.direccion === l.direccion) === i);
  if (memoria.size > 500) memoria.clear();
  memoria.set(q, lugares);
  return lugares;
}

// Una consulta a la vez, separadas por al menos un segundo
function enFila(q: string): Promise<Lugar[]> {
  const guardado = memoria.get(q);
  if (guardado) return Promise.resolve(guardado);
  const turno = cola.then(() => consultar(q));
  cola = turno.catch(() => {}).then(() => espera(1100));
  return turno;
}

// Quita lo que el mapa no conoce: oficina, piso, referencias entre paréntesis
const limpiar = (t: string) =>
  t
    .replace(/\(.*?\)/g, ' ')
    .replace(/[\s,]+(of|ofic|oficina|int|interior|dpto|depto|departamento|piso|ref|referencia)\b\.?.*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s,.-]+$/, '')
    .trim();

export async function buscarDireccion(texto: string): Promise<Lugar[]> {
  const base = limpiar(texto);
  if (base.length < 4) return [];
  const ciudad = CIUDAD();
  const conCiudad = (t: string) => (ciudad && !t.toLowerCase().includes(ciudad.split(',')[0].toLowerCase()) ? `${t}, ${ciudad}` : t);
  const directos = await enFila(conCiudad(base));
  if (directos.length) return directos;
  // Muchas calles del Perú no tienen los números (ni manzana y lote) en el mapa: se intenta solo con la calle o urbanización
  const sinNumero = base.replace(/[\s,]+(mz|mza|manzana|lt|lte|lote)\b.*$/i, '').replace(/\s+(n[°ºro.]*\s*)?\d+[a-z]?(?=\s*(,|$))/i, '').trim();
  if (sinNumero === base || sinNumero.length < 4) return [];
  return (await enFila(conCiudad(sinNumero))).map((l) => ({ ...l, exacta: false }));
}
