import { CSSProperties, ReactNode, RefObject, useEffect, useRef } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { ACCENT_NAMES, Background, BACKGROUNDS, Colour, paletteFor, paletteVars } from '@domain/palettes';
import { useI18n } from '../i18n/I18nProvider';
import { useLook } from '../hooks/useLook';
import { useMotion } from '../hooks/useMotion';
import { MOTION_LEVELS } from '../lib/motion';
import { InlineText } from './InlineText';
import { HELP } from './ui';

export const APPEARANCE_PANEL_ID = 'appearance-panel';

const FOCUS_RING = 'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink';

/** Every hue's button colour, as the slider's track. */
function hueTrack(background: Background): string {
  const stops = Array.from({ length: 37 }, (_, i) => {
    const { accent } = paletteFor({ accent: 'own', hue: Math.min(359, i * 10) }, background);
    return `${accent} ${((i / 36) * 100).toFixed(1)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/** A background drawn in its own colours: a title line, a 3 / 4 score in point blocks and the main button. */
function BackgroundPreview({ colour, background }: { colour: Colour; background: Background }) {
  return (
    <span
      aria-hidden="true"
      style={paletteVars(paletteFor(colour, background)) as CSSProperties}
      className="flex h-[88px] flex-col justify-between rounded-[9px] border border-line bg-ground p-2.5"
    >
      <span className="h-1.5 w-8 rounded-full bg-ink" />
      <span className="pb-row pb-row-sm">
        <span className="pb-group">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`pb ${i < 3 ? 'pb-full' : ''}`} />
          ))}
        </span>
      </span>
      <span className="h-4 w-11 rounded-[5px] bg-accent" />
    </span>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-3 p-0 font-semibold text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

/** A visually hidden radio with its own drawing (`children` get the peer state) and a name under it. */
function Tile({
  group,
  checked,
  onPick,
  label,
  children,
}: {
  group: string;
  checked: boolean;
  onPick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="group flex cursor-pointer flex-col gap-1.5">
      <input type="radio" name={group} className="peer sr-only" checked={checked} onChange={onPick} />
      <span
        className={`rounded-[13px] border-2 p-0.5 ${checked ? 'border-ink' : 'border-transparent group-hover:border-line'} ${FOCUS_RING}`}
      >
        {children}
      </span>
      <span className={`px-1 text-[15px] ${checked ? 'font-semibold text-ink' : 'text-ink-2'}`}>{label}</span>
    </label>
  );
}

function ColourGroup() {
  const { t } = useI18n();
  const a = t.appearance;
  const { look, background, setColour } = useLook();
  return (
    <Group title={a.colour}>
      <div className="grid grid-cols-3 gap-2.5">
        {ACCENT_NAMES.map((accent) => {
          const p = paletteFor({ accent, hue: look.hue }, background);
          return (
            <div key={accent}>
              <Tile
                group="look-colour"
                checked={look.accent === accent}
                onPick={() => setColour({ accent })}
                label={a.colours[accent]}
              >
                <span
                  aria-hidden="true"
                  className="flex h-12 items-center justify-center rounded-[9px]"
                  style={{ background: p.accent, color: p['on-accent'] }}
                >
                  {accent === 'own' && <SlidersHorizontal className="h-5 w-5" />}
                </span>
              </Tile>
            </div>
          );
        })}
      </div>
      {look.accent === 'own' && (
        <input
          type="range"
          min={0}
          max={359}
          value={look.hue}
          aria-label={a.hue}
          onChange={(e) => setColour({ hue: Number(e.target.value) })}
          className="hue-slider mt-4"
          style={{ '--hue-track': hueTrack(background) } as CSSProperties}
        />
      )}
    </Group>
  );
}

function BackgroundGroup() {
  const { t } = useI18n();
  const a = t.appearance;
  const { look, background, setBackground, setFollowSystem } = useLook();
  return (
    <Group title={a.background}>
      <div className="grid grid-cols-3 gap-2.5">
        {BACKGROUNDS.map((b) => (
          <div key={b}>
            <Tile
              group="look-background"
              checked={background === b}
              onPick={() => setBackground(b)}
              label={a.backgrounds[b]}
            >
              <BackgroundPreview colour={look} background={b} />
            </Tile>
          </div>
        ))}
      </div>
      <label className="mt-4 flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0 accent-ink"
          checked={look.auto}
          onChange={(e) => setFollowSystem(e.target.checked)}
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-ink">{a.auto}</span>
          <span className={HELP}>{a.autoHelp[look.dark]}</span>
        </span>
      </label>
    </Group>
  );
}

/** The motion setting: three levels. The system's Reduce motion setting wins. */
function MotionGroup() {
  const { t } = useI18n();
  const m = t.appearance.motion;
  const { saved, systemReduce, setMotion } = useMotion();
  return (
    <Group title={m.title}>
      <div className="grid grid-cols-3 gap-1 rounded-[11px] bg-tint p-1">
        {MOTION_LEVELS.map((level) => (
          <label key={level} className="cursor-pointer">
            <input
              type="radio"
              name="look-motion"
              className="peer sr-only"
              checked={saved === level}
              onChange={() => setMotion(level)}
            />
            <span
              className={`flex items-center justify-center rounded-lg py-2 text-[15px] ${FOCUS_RING} ${
                saved === level ? 'bg-ink font-semibold text-ground' : 'text-muted hover:text-ink'
              }`}
            >
              {m.levels[level]}
            </span>
          </label>
        ))}
      </div>
      <p className={`${HELP} mt-2.5`}>{systemReduce ? <InlineText text={m.system} /> : m.help[saved]}</p>
    </Group>
  );
}

/**
 * The Appearance panel: colour, background and motion. Slides in from the right under the header and stays open while
 * the student moves around the app, so every choice is seen on the real page (which makes room for it, index.css
 * `.side-panel`). Not a dialog: the page stays usable. Closes with its button, the header's button or Escape.
 */
export function AppearancePanel({
  open,
  onClose,
  buttonRef,
}: {
  open: boolean;
  onClose: () => void;
  /** The header's button, which gets the focus back. */
  buttonRef: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useI18n();
  const a = t.appearance;
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // Escape elsewhere on the page (e.g. in the search field) isn't about this panel.
      const target = e.target as Node;
      const here = target === document.body || target === buttonRef.current || panel.current?.contains(target);
      if (e.key !== 'Escape' || !here) return;
      onClose();
      buttonRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, buttonRef]);

  return (
    <aside
      ref={panel}
      id={APPEARANCE_PANEL_ID}
      aria-label={a.title}
      className={`side-panel border-l border-line bg-raised px-6 pt-5 pb-10 ${open ? 'side-panel-open' : ''}`}
    >
      <div className="mb-5 flex items-center justify-between">
        <h2 className="m-0 text-xl font-semibold text-ink">{a.title}</h2>
        <button
          type="button"
          aria-label={a.close}
          onClick={() => {
            onClose();
            buttonRef.current?.focus();
          }}
          className="-mr-2 cursor-pointer rounded-lg p-2 text-muted hover:bg-tint hover:text-ink"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-col gap-8">
        <ColourGroup />
        <BackgroundGroup />
        <MotionGroup />
        <p className={`${HELP} border-t border-line pt-4`}>{a.panelNote}</p>
      </div>
    </aside>
  );
}
