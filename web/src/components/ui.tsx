// Small shared building blocks. Every screen should compose these instead of re-styling.
import type { WearStatus } from '@domain/wear.ts';
import { useEffect, useId, useRef } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';

/** Status → colour. Never colour alone: pair it with a text label (badge or subtitle). */
export const statusColor: Record<WearStatus, string> = {
  ok: 'var(--accent-ink)',
  watch: 'var(--text)',
  due_soon: 'var(--warn)',
  overdue: 'var(--danger)',
};

/** Same, for small coloured phrases in lists: "watch" reads softer than primary text. */
export const statusTextColor: Record<WearStatus, string> = { ...statusColor, watch: 'var(--text-2)' };

export const statusTint: Record<WearStatus, string> = {
  ok: 'var(--surface-2)',
  watch: 'var(--surface-2)',
  due_soon: 'var(--warn-tint)',
  overdue: 'var(--danger-tint)',
};

export const statusWord: Record<WearStatus, string> = { ok: 'OK', watch: 'Watch', due_soon: 'Due soon', overdue: 'Overdue' };

export function WearBar({ progress, status }: { progress: number; status: WearStatus }) {
  const pct = Math.min(progress, 1) * 100;
  return (
    <div className="bar" role="presentation">
      <span style={{ width: `${pct}%`, background: statusColor[status] }} />
    </div>
  );
}

export function HealthRing({ value, size = 60 }: { value: number; size?: number }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }} role="img" aria-label={`Health ${value}%`}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth="5" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent-ink)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="num" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 15 }}>
        {value}%
      </span>
    </div>
  );
}

/** Big ring on the component screen: the limiting clock's progress. */
export function Gauge({ progress, status, children, label }: { progress: number; status: WearStatus; children: ReactNode; label: string }) {
  const r = 86;
  const c = 2 * Math.PI * r;
  const filled = Math.min(progress, 1) * c;
  return (
    <div role="img" aria-label={label} style={{ position: 'relative', width: 184, height: 184, alignSelf: 'center', flexShrink: 0 }}>
      <svg width="184" height="184" viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="14" />
        <circle cx="100" cy="100" r={r} fill="none" stroke={statusColor[status]} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${filled} ${c}`} transform="rotate(-90 100 100)" />
      </svg>
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        {children}
      </div>
    </div>
  );
}

export function IconTile({ icon, status = 'ok', size = 40 }: { icon: IconName; status?: WearStatus; size?: number }) {
  const tinted = status === 'due_soon' || status === 'overdue';
  return (
    <span
      className="icon-tile"
      style={{ width: size, height: size, borderRadius: size < 40 ? 10 : undefined, background: statusTint[status], color: tinted ? statusColor[status] : 'var(--text)' }}
    >
      <Icon name={icon} size={size < 40 ? 18 : 20} />
    </span>
  );
}

export function BackButton({ to, label }: { to: string; label: string }) {
  return (
    <NavLink to={to} className="icon-btn" aria-label={label}>
      <Icon name="back" strokeWidth={2} />
    </NavLink>
  );
}

/** Pushed-screen header: back · centred title (+ subtitle) · optional action. */
export function TopBar({ back, backLabel, title, subtitle, right }: { back: string; backLabel: string; title?: string; subtitle?: string; right?: ReactNode }) {
  return (
    <header className="top-bar">
      <BackButton to={back} label={backLabel} />
      {title ? (
        <div style={{ textAlign: 'center', minWidth: 0 }}>
          <h1 className="title-sm">{title}</h1>
          {subtitle && <div className="muted ellipsis" style={{ fontSize: 12 }}>{subtitle}</div>}
        </div>
      ) : (
        <span />
      )}
      {right ?? <span style={{ width: 44 }} />}
    </header>
  );
}

/** Form-screen header: Cancel · title · spacer. Cancel goes back if there is history, else to `fallback`. */
export function CancelBar({ title, subtitle, fallback }: { title: string; subtitle?: string; fallback: string }) {
  const navigate = useNavigate();
  return (
    <header className="cancel-bar">
      <button type="button" className="text-btn" onClick={() => (history.length > 1 ? navigate(-1) : navigate(fallback))}>
        Cancel
      </button>
      <div style={{ textAlign: 'center', minWidth: 0 }}>
        <h1 className="title-sm">{title}</h1>
        {subtitle && <div className="muted ellipsis" style={{ fontSize: 12 }}>{subtitle}</div>}
      </div>
      <span style={{ width: 64 }} />
    </header>
  );
}

/** Segmented control. `role="tablist"` for tabs, `radiogroup` for a choice. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  kind = 'radio',
  variant,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  kind?: 'radio' | 'tab';
  variant?: 'inset' | 'accent';
}) {
  return (
    <div role={kind === 'tab' ? 'tablist' : 'radiogroup'} aria-label={label} className={`segmented${variant ? ` segmented--${variant}` : ''}`}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role={kind}
          {...(kind === 'tab' ? { 'aria-selected': value === o.id } : { 'aria-checked': value === o.id })}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

/** Row with a title, subtitle and a switch — settings lists, Log service options. */
export function ToggleRow({ title, subtitle, checked, onChange, disabled }: { title: string; subtitle?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="row" style={{ minHeight: 60 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
        {subtitle && <div className="muted" style={{ fontSize: 12 }}>{subtitle}</div>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  );
}

/** Labelled input. Label text sits above, like the mockups. */
export function Field({ label, adornment, ...input }: { label: string; adornment?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span style={{ position: 'relative', display: 'block' }}>
        <input id={id} className="input" {...input} />
        {adornment}
      </span>
    </div>
  );
}

/** Round toggle pill (filters, bike type, templates). */
export function Pill({ pressed, onClick, children, variant = 'accent' }: { pressed: boolean; onClick: () => void; children: ReactNode; variant?: 'accent' | 'solid' }) {
  return (
    <button type="button" aria-pressed={pressed} className={`pill pill--${variant}`} onClick={onClick}>
      {children}
    </button>
  );
}

/** Fixed bottom action area (secondary + primary). */
export function BottomBar({ children }: { children: ReactNode }) {
  return <div className="bottom-bar">{children}</div>;
}

/** Modal bottom sheet for short choices (snooze, bike picker). Escape or backdrop closes. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, a, input, select')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [onClose]);
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className="dialog" onClick={(e) => e.stopPropagation()}>
        <span aria-hidden="true" className="grabber" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 id={titleId} className="h2">{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" strokeWidth={2} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Loading / error states shared by every screen. */
export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <main className="screen" aria-busy="true" aria-label={label}>
      <div className="skeleton" style={{ height: 44, width: 44, borderRadius: 22 }} />
      <div className="skeleton" style={{ height: 34, width: '60%' }} />
      <div className="skeleton" style={{ height: 120 }} />
      <div className="skeleton" style={{ height: 200 }} />
    </main>
  );
}

export function ErrorState({ message, retry, back = '/' }: { message: string; retry?: () => void; back?: string }) {
  return (
    <main className="screen" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
      <h1 className="h2">Something went wrong</h1>
      <p className="muted" style={{ margin: 0 }} role="alert">{message}</p>
      <div style={{ display: 'flex', gap: 10 }}>
        {retry && <button type="button" className="btn-secondary" onClick={retry}>Try again</button>}
        <NavLink to={back} className="btn-secondary">Back</NavLink>
      </div>
    </main>
  );
}

export function SectionLabel({ children, color }: { children: ReactNode; color?: string }) {
  return <h2 className="section-label" style={color ? { color } : undefined}>{children}</h2>;
}

export function TabBar() {
  const tabs: { to: string; label: string; icon: IconName }[] = [
    { to: '/', label: 'Garage', icon: 'garage' },
    { to: '/service', label: 'Service', icon: 'wrench' },
    { to: '/rides', label: 'Rides', icon: 'rides' },
    { to: '/insights', label: 'Insights', icon: 'insights' },
  ];
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
          <Icon name={t.icon} size={24} />
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** Line drawing used on bike cards and Bike detail until the user adds a photo. */
export function BikeArt({ width = 232, photoUrl }: { width?: number; photoUrl?: string | null }) {
  if (photoUrl) {
    return <img src={photoUrl} alt="" width={width} height={width / 2} style={{ alignSelf: 'center', objectFit: 'cover', borderRadius: 16 }} />;
  }
  return (
    <svg width={width} height={width / 2} viewBox="0 0 340 170" fill="none" aria-hidden="true" style={{ alignSelf: 'center', maxWidth: '100%' }}>
      <circle cx="80" cy="112" r="52" stroke="var(--track-2)" strokeWidth="5" />
      <circle cx="262" cy="112" r="52" stroke="var(--track-2)" strokeWidth="5" />
      <circle cx="80" cy="112" r="4" fill="var(--muted)" />
      <circle cx="262" cy="112" r="4" fill="var(--muted)" />
      <path d="M80 112 L162 116 L146 48 Z M146 48 L234 42 L162 116 M234 42 L262 112" stroke="var(--accent-ink)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M146 48 L141 34 M128 32h28 M234 42l6-14 16-2 M256 26c9 1 9 15 0 16" stroke="var(--text)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="162" cy="116" r="11" stroke="var(--text)" strokeWidth="3" />
    </svg>
  );
}

/** Stand-in for screens not built yet — points the builder at the mockup to follow. */
export function TodoScreen({ title, mockup, note }: { title: string; mockup: string; note?: string }) {
  return (
    <>
      <main className="screen">
        <BackButton to="/" label="Back to garage" />
        <h1 className="h1">{title}</h1>
        <p className="muted">{note ?? <>Not built yet. Follow <code>mockups/{mockup}</code> and docs/01-product-spec.md.</>}</p>
      </main>
      <TabBar />
    </>
  );
}
