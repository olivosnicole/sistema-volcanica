// Componentes base del sistema de diseño Volcánica.
// Usar estos en todas las pantallas para que el estilo sea consistente.
import { useEffect, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { X, Search, type LucideIcon } from 'lucide-react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Layout ----------

export function PageHeader({
  title,
  subtitle,
  icon: Icon,
  actions,
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-brand-600 shadow-[0_1px_3px_rgba(10,63,61,0.08)] ring-1 ring-slate-200/70">
            <Icon size={22} />
          </div>
        )}
        <div>
          <h2 className="text-[26px] font-semibold tracking-tight text-slate-900">{title}</h2>
          {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  icon: Icon,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  icon?: LucideIcon;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx('rounded-[20px] border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(10,63,61,0.04)]', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h3 className="flex items-center gap-2 whitespace-nowrap text-sm font-semibold text-slate-800">
            {Icon && <Icon size={16} className="text-brand-500" />}
            {title}
          </h3>
          {actions}
        </header>
      )}
      {/* p-0: el contenido va de borde a borde y respeta las esquinas de la tarjeta */}
      <div className={bodyClassName === 'p-0' ? cx('overflow-hidden rounded-b-[19px]', !(title || actions) && 'rounded-t-[19px]') : cx('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

const TONOS = {
  brand: 'bg-brand-50 text-brand-700',
  solid: 'bg-brand-500 text-white',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-red-700',
  slate: 'bg-slate-100 text-slate-600',
  violet: 'bg-violet-50 text-violet-700',
} as const;
export type Tono = keyof typeof TONOS;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'brand',
  destacado = false,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: Tono;
  /** Tarjeta principal de la fila: fondo turquesa sólido */
  destacado?: boolean;
}) {
  return (
    <div
      className={cx(
        'rounded-[20px] p-5',
        destacado ? 'bg-brand-500 text-white shadow-[0_8px_24px_-12px_rgba(14,159,154,0.7)]' : 'border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(10,63,61,0.04)]'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className={cx('text-sm font-medium', destacado ? 'text-white/85' : 'text-slate-500')}>{label}</p>
        {Icon && (
          <div className={cx('flex h-9 w-9 items-center justify-center rounded-xl', destacado ? 'bg-white/20 text-white' : TONOS[tone])}>
            <Icon size={18} />
          </div>
        )}
      </div>
      <p className={cx('mt-2 text-3xl font-semibold tabular-nums tracking-tight', destacado ? 'text-white' : 'text-slate-900')}>{value}</p>
      {hint && <div className={cx('mt-1 text-xs', destacado ? 'text-white/85' : 'text-slate-500')}>{hint}</div>}
    </div>
  );
}

export function Badge({ tone = 'slate', children }: { tone?: Tono; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', TONOS[tone])}>
      {children}
    </span>
  );
}

// ---------- Controles ----------

const VARIANTES = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-[0_1px_2px_rgba(10,63,61,0.15)]',
  secondary: 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300 hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
} as const;

export function Button({
  variant = 'primary',
  icon: Icon,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTES; icon?: LucideIcon }) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTES[variant],
        className
      )}
    >
      {Icon && <Icon size={16} />}
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

const inputBase =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputBase, props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputBase, props.className)} />;
}

// ---------- Overlays y estados ----------

const TAMANOS = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg', xl: 'max-w-2xl' } as const;

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof TAMANOS;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className={cx('flex max-h-[92vh] w-full flex-col overflow-hidden rounded-3xl bg-white shadow-2xl', TAMANOS[size])}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3">{footer}</div>}
      </div>
    </div>
  );
}

// Reemplazo de window.confirm con el estilo del sistema
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>Volver</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">{message}</p>
    </Modal>
  );
}

// Botón de solo ícono (editar, eliminar, etc.) con texto accesible
export function IconButton({
  icon: Icon,
  label,
  tone = 'slate',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; tone?: 'slate' | 'red' | 'brand' }) {
  const colores = {
    slate: 'text-slate-400 hover:bg-slate-100 hover:text-slate-700',
    red: 'text-slate-400 hover:bg-red-50 hover:text-red-600',
    brand: 'text-slate-400 hover:bg-brand-50 hover:text-brand-700',
  };
  return (
    <button {...props} aria-label={label} title={label} className={cx('rounded-xl p-2 transition-colors', colores[tone], props.className)}>
      <Icon size={16} />
    </button>
  );
}

// Grupo de botones excluyentes (ej. Hogar / Empresa, Efectivo / Yape)
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  full = false,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  full?: boolean;
}) {
  return (
    <div className={cx('inline-flex rounded-xl bg-slate-100 p-1', full && 'flex w-full')} role="group">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
            full && 'flex-1',
            value === o.value ? 'bg-white text-brand-700 shadow-[0_1px_3px_rgba(10,63,61,0.12)]' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SearchInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input {...props} className={cx(inputBase, 'pl-9', props.className)} />
    </div>
  );
}

export const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

export function Avatar({ nombre, tone = 'brand' }: { nombre: string; tone?: Tono }) {
  return (
    <div className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold', TONOS[tone])}>
      {iniciales(nombre) || '?'}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text }: { icon?: LucideIcon; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      {Icon && <Icon size={32} className="mb-3 text-slate-300" />}
      <p className="font-medium text-slate-600">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-xl bg-slate-200/70', className)} />;
}
