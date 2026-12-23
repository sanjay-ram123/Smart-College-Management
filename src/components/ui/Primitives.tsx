import React, { useEffect } from 'react';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function MetricStrip({
  items,
}: {
  items: Array<{
    label: string;
    value: string | number;
    detail?: string;
    tone?: 'default' | 'positive' | 'warning' | 'danger';
  }>;
}) {
  const toneClass: Record<string, string> = {
    default: 'text-slate-900',
    positive: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
      {items.map((item) => (
        <div key={item.label} className="p-5 flex flex-col justify-between gap-1.5">
          <span className="text-xs font-medium text-slate-500">{item.label}</span>
          <span
            className={`font-display text-2xl font-semibold tabular-nums tracking-tight ${
              toneClass[item.tone ?? 'default']
            }`}
          >
            {item.value}
          </span>
          {item.detail && (
            <span className="text-xs text-slate-500">{item.detail}</span>
          )}
        </div>
      ))}
    </div>
  );
}

export function StatusText({
  label,
  tone,
}: {
  label: string;
  tone: 'positive' | 'warning' | 'danger' | 'info' | 'muted';
}) {
  const colorMap: Record<typeof tone, string> = {
    positive: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    info: 'text-blue-700',
    muted: 'text-slate-600',
  };

  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${colorMap[tone]}`}>
      {label}
    </span>
  );
}

export function AttendanceBar({
  percentage,
  showThreshold = true,
}: {
  percentage: number;
  showThreshold?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const barColor =
    clamped >= 80
      ? 'bg-blue-700'
      : clamped >= 75
        ? 'bg-amber-600'
        : 'bg-red-600';

  return (
    <div className="relative w-full h-2 bg-slate-200/80 rounded-full overflow-hidden">
      <div
        className={`h-full rounded-full transition-transform duration-300 origin-left ${barColor}`}
        style={{ width: `${clamped}%` }}
      />
      {showThreshold && (
        <div
          className="absolute top-0 bottom-0 w-px bg-slate-900/40"
          style={{ left: '75%' }}
          title="75% minimum requirement"
        />
      )}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 py-4" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-10 bg-slate-100 rounded-md animate-pulse"
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center bg-white border border-slate-200 rounded-lg">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function FeedbackBanner({
  type,
  message,
  onDismiss,
}: {
  type: 'success' | 'error';
  message: string;
  onDismiss?: () => void;
}) {
  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 px-4 py-3 text-sm rounded-lg border ${
        type === 'error'
          ? 'bg-red-50 border-red-200 text-red-800'
          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {type === 'error' ? (
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
        ) : (
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
        )}
        <span className="leading-snug">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="p-0.5 rounded hover:bg-black/5 shrink-0"
          aria-label="Dismiss message"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function ModalDialog({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`w-full ${maxWidth} bg-white border border-slate-200 rounded-xl shadow-xl my-auto`}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
