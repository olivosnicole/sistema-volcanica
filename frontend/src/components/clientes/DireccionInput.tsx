// Campo de dirección con validación en el mapa (OpenStreetMap).
// Validar ayuda al reparto, pero no es obligatorio: muchas calles no tienen su número en el mapa.
import { useState } from 'react';
import { CheckCircle2, ExternalLink, MapPin, SearchCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { Button, Input } from '../ui';
import { urlMapa } from '../pedidos/tipos';

export interface Ubicacion {
  direccion: string;
  latitud: number | null;
  longitud: number | null;
  direccionMapa: string | null;
}
export const ubicacionVacia: Ubicacion = { direccion: '', latitud: null, longitud: null, direccionMapa: null };

interface Lugar {
  direccion: string;
  lat: number;
  lng: number;
  exacta: boolean;
}

const mapaIncrustado = (lat: number, lng: number) =>
  `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.004},${lat - 0.0025},${lng + 0.004},${lat + 0.0025}&layer=mapnik&marker=${lat},${lng}`;

export default function DireccionInput({ value, onChange, placeholder = 'Calle, número, referencia' }: { value: Ubicacion; onChange: (u: Ubicacion) => void; placeholder?: string }) {
  const [buscando, setBuscando] = useState(false);
  const [lugares, setLugares] = useState<Lugar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const validada = value.latitud !== null && value.longitud !== null;

  const validar = async () => {
    setBuscando(true);
    setError(null);
    setLugares(null);
    try {
      const r = await api<{ resultados: Lugar[] }>('/direcciones/validar', { method: 'POST', body: JSON.stringify({ direccion: value.direccion.trim() }) });
      setLugares(r.resultados);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo validar');
    } finally {
      setBuscando(false);
    }
  };

  const elegir = (l: Lugar) => {
    onChange({ ...value, latitud: l.lat, longitud: l.lng, direccionMapa: l.direccion });
    setLugares(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          aria-label="Dirección de entrega"
          value={value.direccion}
          placeholder={placeholder}
          // Si se cambia el texto, la ubicación confirmada ya no vale
          onChange={(e) => {
            setLugares(null);
            setError(null);
            onChange({ direccion: e.target.value, latitud: null, longitud: null, direccionMapa: null });
          }}
        />
        <Button type="button" variant="secondary" icon={SearchCheck} className="shrink-0" onClick={validar} disabled={buscando || value.direccion.trim().length < 4}>
          {buscando ? 'Buscando…' : 'Validar'}
        </Button>
      </div>

      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}

      {lugares && lugares.length === 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
          El mapa no encontró esta dirección. Revisa cómo está escrita o guárdala así con una buena referencia.
        </p>
      )}

      {lugares && lugares.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <p className="bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">¿Cuál es la ubicación correcta?</p>
          <ul className="max-h-44 divide-y divide-slate-100 overflow-y-auto">
            {lugares.map((l) => (
              <li key={`${l.lat},${l.lng}`}>
                <button type="button" onClick={() => elegir(l)} className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-brand-50">
                  <MapPin size={14} className="mt-0.5 shrink-0 text-brand-600" />
                  <span>{l.direccion}{!l.exacta && <span className="block text-xs text-slate-500">Encontró la calle, no el número exacto</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {validada && (
        <div className="overflow-hidden rounded-xl border border-emerald-200">
          <div className="flex items-start justify-between gap-2 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <span className="flex items-start gap-1.5"><CheckCircle2 size={14} className="mt-px shrink-0" /> {value.direccionMapa ?? 'Ubicación confirmada'}</span>
            <a href={urlMapa(value.latitud!, value.longitud!)} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline">
              Abrir <ExternalLink size={12} />
            </a>
          </div>
          <iframe title="Ubicación en el mapa" src={mapaIncrustado(value.latitud!, value.longitud!)} className="h-40 w-full border-0" loading="lazy" />
        </div>
      )}
    </div>
  );
}
