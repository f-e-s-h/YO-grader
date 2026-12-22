import { CSSProperties, useEffect, useRef, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { paletteFor, paletteVars, STYLE_NAMES, StyleName, ThemeMode, THEME_MODES } from '@domain/palettes';
import { useI18n } from '../i18n/I18nProvider';
import { useLook } from '../hooks/useLook';

const MODE_ICONS = { light: Sun, dark: Moon, auto: Monitor } as const;

/** A style drawn in its own colours: a title line, a 3 / 5 score in point blocks and the main button. */
function StylePreview({ style }: { style: StyleName }) {
  const { look, dark } = useLook();
  const vars = paletteVars(paletteFor(style, dark, look.background)) as CSSProperties;
  return (
    <span
      aria-hidden="true"
      style={vars}
      className="flex h-[92px] flex-col justify-between rounded-[9px] border border-line bg-ground p-3"
    >
      <span className="h-1.5 w-9 rounded-full bg-ink" />
      <span className="pb-row pb-row-sm">
        <span className="pb-group">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`pb ${i < 3 ? 'pb-full' : ''}`} />
          ))}
        </span>
      </span>
      <span className="h-4 w-12 rounded-[5px] bg-accent" />
    </span>
  );
}

/**
 * The Appearance button in the header and its popup: the style, and light, dark or as the system. Every choice
 * applies at once, on the page behind the popup. Closes with Escape, a click outside or the button.
 */
export function AppearanceMenu() {
  const { t } = useI18n();
  const l = t.look;
  const { look, dark, setLook } = useLook();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="appearance-popup"
        onClick={() => setOpen(!open)}
        className={`-mx-1.5 flex cursor-pointer items-center gap-2 px-1.5 py-1 text-[15px] ${
          open ? 'font-semibold text-ink' : 'text-muted hover:text-ink'
        }`}
      >
        <span aria-hidden="true" className="pb-row-sm">
          <span className="pb pb-half" />
        </span>
        {l.button}
      </button>

      {open && (
        <div
          id="appearance-popup"
          role="dialog"
          aria-label={l.button}
          className="popup-in absolute top-[calc(100%+14px)] right-0 z-40 flex w-[388px] origin-top-right flex-col gap-5 rounded-[14px] border border-line bg-raised p-5 shadow-[0_12px_32px_var(--color-shade)]"
        >
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2.5 p-0 text-[15px] font-semibold text-ink">{l.style}</legend>
            <div className="grid grid-cols-3 gap-3">
              {STYLE_NAMES.map((style) => (
                <label key={style} className="group flex cursor-pointer flex-col gap-1.5">
                  <input
                    type="radio"
                    name="look-style"
                    className="peer sr-only"
                    checked={look.style === style}
                    onChange={() => setLook({ style })}
                  />
                  <span className="rounded-[13px] border-2 border-transparent p-0.5 group-hover:border-line peer-checked:border-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink">
                    <StylePreview style={style} />
                  </span>
                  <span className="px-1 text-[15px] text-ink-2 peer-checked:font-semibold peer-checked:text-ink">
                    {l.styles[style]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2.5 p-0 text-[15px] font-semibold text-ink">{l.mode}</legend>
            <div className="grid grid-cols-3 gap-1 rounded-[11px] bg-tint p-1">
              {THEME_MODES.map((mode: ThemeMode) => {
                const Icon = MODE_ICONS[mode];
                return (
                  <label key={mode} className="cursor-pointer">
                    <input
                      type="radio"
                      name="look-mode"
                      className="peer sr-only"
                      checked={look.mode === mode}
                      onChange={() => setLook({ mode })}
                    />
                    <span
                      className={`flex items-center justify-center gap-2 rounded-lg py-2 text-[15px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
                        look.mode === mode ? 'bg-ink font-semibold text-ground' : 'text-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {l.modes[mode]}
                    </span>
                  </label>
                );
              })}
            </div>
            {look.mode === 'auto' && (
              <p className="mt-2.5 mb-0 text-[15px] text-muted">{dark ? l.autoDark : l.autoLight}</p>
            )}
          </fieldset>
        </div>
      )}
    </div>
  );
}
