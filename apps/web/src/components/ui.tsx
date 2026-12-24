'use client';
import { AlertCircle, CheckCircle2, X, type LucideIcon } from 'lucide-react';
import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type ReactElement, type ReactNode, cloneElement,
} from 'react';
import { errorKey } from '@whsto/core';
import { react } from '@whsto/mascot/states';
import { useT } from '@/lib/preferences';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'quiet' | 'danger' | 'plain';
  icon?: LucideIcon;
  busy?: boolean;
};
export function Button({ variant = 'quiet', icon: Icon, busy, children, className = '', disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`button button-${variant} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <span className="spinner" aria-hidden="true" /> : Icon ? <Icon size={18} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
export function IconButton({ label, icon: Icon, className = '', size = 20, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon; size?: number }) {
  return (
    <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} {...rest}>
      <Icon size={size} aria-hidden="true" />
    </button>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactElement<Record<string, unknown>> }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id, 'aria-describedby': note ? `${id}-note` : undefined, 'aria-invalid': error ? true : undefined })}
      {note ? <p id={`${id}-note`} className={error ? 'field-error' : 'field-hint'} role={error ? 'alert' : undefined}>{note}</p> : null}
    </div>
  );
}

export function Switch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label key={o.value}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function PageHeader({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {body ? <p className="muted">{body}</p> : null}
      </div>
      {children ? <div className="row">{children}</div> : null}
    </header>
  );
}

export function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  return <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} data-full={used >= limit || undefined}><i style={{ inlineSize: `${Math.min(100, (used / Math.max(1, limit)) * 100)}%` }} /></div>;
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  const t = useT();
  return (
    <div className="skeleton" role="status" aria-label={t('common.loading')}>
      {Array.from({ length: rows }, (_, i) => <span key={i} style={{ inlineSize: `${92 - ((i * 17) % 40)}%` }} />)}
    </div>
  );
}
export function Empty({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <svg viewBox="0 0 200 44" aria-hidden="true"><path d="M4 42 Q100 -34 196 42" /></svg>
      <h2>{title}</h2>
      {body ? <p className="muted">{body}</p> : null}
      {children}
    </div>
  );
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const t = useT();
  return (
    <div className="error-state" role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <p>{t(errorKey(error))}</p>
      {retry ? <Button onClick={retry}>{t('common.retry')}</Button> : null}
    </div>
  );
}
/** Loading, error and empty handling for every list. */
export function QueryView<T>({ query, children, rows }: {
  query: { data: T | undefined; error: unknown; refetch: () => unknown }; children: (data: T) => ReactNode; rows?: number;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.error) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <Skeleton {...(rows ? { rows } : {})} />;
}

/** Native <dialog>: focus trap, Escape and focus return come from the browser. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref} className={wide ? 'dialog dialog-wide' : 'dialog'} aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="dialog-body">
        <header><h2 id={titleId}>{title}</h2><IconButton label={t('common.close')} icon={X} onClick={onClose} /></header>
        {children}
      </div>
    </dialog>
  );
}
export function Confirm({ title, body, action, onConfirm, onClose, busy }: {
  title: string; body?: string; action?: string; onConfirm: () => void; onClose: () => void; busy?: boolean;
}) {
  const t = useT();
  return (
    <Dialog title={title} onClose={onClose}>
      {body ? <p className="muted">{body}</p> : null}
      <footer className="dialog-actions">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="danger" busy={busy ?? false} onClick={onConfirm}>{action ?? t('common.delete')}</Button>
      </footer>
    </Dialog>
  );
}

interface Toast { id: number; text: string; tone: 'ok' | 'error' }
interface Toasts { ok: (text: string) => void; error: (error: unknown) => void; notice: (text: string) => void }
const ToastContext = createContext<Toasts | null>(null);
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [list, setList] = useState<Toast[]>([]);
  const next = useRef(0);
  const add = useCallback((text: string, tone: Toast['tone']) => {
    react(tone === 'ok' ? 'thumbsUp' : 'sad');
    const id = next.current++;
    setList((l) => [...l.filter((x) => x.text !== text).slice(-2), { id, text, tone }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), tone === 'ok' ? 3200 : 6500);
  }, []);
  const value = useMemo<Toasts>(() => ({ ok: (text) => add(text, 'ok'), error: (e) => add(t(errorKey(e)), 'error'), notice: (text) => add(text, 'error') }), [add, t]);
  return (
    <ToastContext value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((x) => (
          <div key={x.id} className={`toast toast-${x.tone}`}>
            {x.tone === 'ok' ? <CheckCircle2 size={18} aria-hidden="true" /> : <AlertCircle size={18} aria-hidden="true" />}
            {x.text}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
export function useToast(): Toasts {
  const value = useContext(ToastContext);
  if (!value) throw new Error('ToastProvider is missing');
  return value;
}
export function useCopy() {
  const t = useT();
  const toast = useToast();
  return useCallback((text: string) => {
    navigator.clipboard.writeText(text).then(() => toast.ok(t('common.copied')), (e: unknown) => toast.error(e));
  }, [t, toast]);
}
