// Registra el pago de un pedido con deuda: completo o por partes.
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { soles } from '../../lib/formato';
import { Button, Modal } from '../ui';
import SelectorCobro, { cobroInicial, resolverCobro } from './SelectorCobro';

export interface DeudaPedido {
  id: number;
  cliente: string;
  total: number;
  saldo: number;
}

export default function CobrarDeuda({ deuda, onClose, onCobrado }: { deuda: DeudaPedido | null; onClose: () => void; onCobrado: () => void }) {
  const [cobro, setCobro] = useState(cobroInicial());
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    setCobro(cobroInicial());
  }, [deuda?.id]);

  const saldo = deuda?.saldo ?? 0;
  const r = resolverCobro(cobro, saldo);

  const guardar = async () => {
    if (!deuda) return;
    setGuardando(true);
    try {
      const { resto: _resto, ...cuerpo } = r.cuerpo;
      const p = await api<{ saldo: number }>(`/pedidos/${deuda.id}/cobrar`, { method: 'PUT', body: JSON.stringify(cuerpo) });
      toast.success(p.saldo > 0 ? `Abono registrado. Aún debe ${soles(p.saldo)}` : `${deuda.cliente} quedó al día con este pedido`);
      onClose();
      onCobrado();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo registrar el cobro', { duration: 6000 });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open={deuda !== null}
      onClose={onClose}
      size="lg"
      title="Cobrar deuda"
      subtitle={deuda ? `Pedido #${deuda.id} · ${deuda.cliente}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando || r.pagado <= 0 || r.manualDeMas}>{guardando ? 'Registrando…' : `Registrar ${soles(r.pagado)}`}</Button>
        </>
      }
    >
      {deuda && (
        <>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
            <span className="text-sm text-slate-600">
              Debe{deuda.saldo < deuda.total && <span className="text-xs text-slate-500"> (de {soles(deuda.total)})</span>}
            </span>
            <span className="text-xl font-bold tabular-nums text-slate-900">{soles(deuda.saldo)}</span>
          </div>
          <SelectorCobro total={deuda.saldo} value={cobro} onChange={setCobro} uso="deuda" />
        </>
      )}
    </Modal>
  );
}
