import { useState } from 'react';
import { ChevronDown, Command } from 'lucide-react';
// SINGLE SOURCE: every trigger, argument hint and estimate in this menu is read from
// `SYNTAX_SHEET` in `src/lib/transforms.ts`. Do not hard-code a bang here — the registry is the
// parser's own catalogue, so a transform appears in this menu the moment it is registered and the
// menu cannot drift from what `lexBangs`/`compileQuery` accept.
import { SYNTAX_SHEET, layerGroups } from '../lib/transforms';

interface BangMenuProps {
  /** put a chosen trigger in the composer, caret after it, so its argument is the next thing typed */
  onInsert: (snippet: string) => void;
  disabled?: boolean;
}

export function BangMenu({ onInsert, disabled }: BangMenuProps) {
  const [open, setOpen] = useState(false);
  const groups = layerGroups();

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={disabled}
        aria-expanded={open}
        title="Composer transforms — every registered bang, grouped by layer"
        className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border-subtle px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:bg-bg-hover disabled:opacity-40"
      >
        <Command size={11} />
        Transforms
        <ChevronDown size={10} className={`text-text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 bottom-full z-50 mb-1.5 max-h-[70vh] w-96 overflow-y-auto rounded-xl border border-border bg-bg-surface p-2 shadow-2xl animate-slide-up">
            <div className="px-1 text-[9px] font-semibold uppercase tracking-wider text-text-muted">
              Composer transforms · one row per registered bang
            </div>

            {groups.map(({ layer, label }) => {
              const rows = SYNTAX_SHEET.filter((row) => row.layer === layer);
              if (rows.length === 0) return null;
              return (
                <div key={layer} className="mt-2">
                  <div className="px-1 text-[9px] font-semibold uppercase tracking-wider text-text-muted">{label}</div>
                  {rows.map((row) => (
                    <button
                      key={row.trigger}
                      type="button"
                      onClick={() => {
                        onInsert(`${row.trigger} `);
                        setOpen(false);
                      }}
                      title={row.description}
                      className="flex w-full flex-col gap-0.5 rounded px-1 py-1 text-left transition-colors hover:bg-bg-hover"
                    >
                      <span className="flex items-baseline gap-1.5">
                        <span className="flex-shrink-0 font-mono text-[10px] text-accent">{row.trigger}</span>
                        <span className="truncate text-[10px] text-text-secondary">{row.argHint}</span>
                      </span>
                      <span className="truncate text-[10px] text-text-muted">{row.estimate}</span>
                    </button>
                  ))}
                </div>
              );
            })}

            <div className="mt-2 border-t border-border-subtle px-1 pt-1.5 text-[10px] leading-relaxed text-text-muted">
              A bang-only input is declined, never searched as text. Quote an argument to close it early
              and let the rest of the line be the question.
            </div>
          </div>
        </>
      )}
    </div>
  );
}
