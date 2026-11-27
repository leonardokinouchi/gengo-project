"use client";

export function SearchInput({ value, onChange, placeholder }) {
  return (
    <label className="search-field">
      <span className="search-field-icon" aria-hidden="true" />
      <input
        className="input-field w-full"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      {value ? (
        <button type="button" onClick={() => onChange("")} aria-label="Limpar busca">
          Limpar
        </button>
      ) : null}
    </label>
  );
}

export function PrimaryButton({ children, className = "", ...props }) {
  return (
    <button
      {...props}
      className={`btn-primary px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({ children, className = "", ...props }) {
  return (
    <button
      {...props}
      className={`btn-ghost px-3 py-2 text-sm font-medium ${className}`}
    >
      {children}
    </button>
  );
}

export function SectionCard({ title, children, right, className = "" }) {
  return (
    <section className={`section-card rounded-2xl p-4 ${className}`}>
      <div className="section-card-heading mb-3 flex items-center justify-between gap-3">
        <h2 className="section-title section-card-title font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ symbol = "·", title, description, action }) {
  return (
    <div className="empty-state">
      <span className="empty-state-symbol" aria-hidden="true">{symbol}</span>
      <div>
        <h3>{title}</h3>
        {description ? <p>{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ItemCard({ title, subtitle, meta, onEdit, onDelete }) {
  return (
    <article className="item-card item-card-interactive rounded-xl p-3">
      <div className="item-card-layout flex items-start justify-between gap-3">
        <div className="item-card-main min-w-0">
          <h3 className="font-medium text-[var(--ink-strong)]">{title}</h3>
          {subtitle ? <p className="text-sm text-[var(--ink-soft)]">{subtitle}</p> : null}
          {meta ? <p className="mt-1 text-xs text-[var(--ink-muted)]">{meta}</p> : null}
        </div>
        <div className="item-card-actions flex shrink-0 gap-2">
          <GhostButton type="button" onClick={onEdit} className="item-card-action">Editar</GhostButton>
          <GhostButton type="button" onClick={onDelete} className="item-card-action item-card-action-danger">
            Excluir
          </GhostButton>
        </div>
      </div>
    </article>
  );
}
