import type { HealthResponse } from '@contract/types';
import { isNewerVersion } from '@domain/version';
import { registerFont } from './font';
import { MOTION_LEVELS } from './landing';
import { DEFAULT_SETTINGS, Settings } from './messages';
import { lastInstallKind, rememberInstallKind, startCommand } from './startHint';

type Language = Settings['language'];

/** Options page text (X3). Static labels carry a data-i18n key; the rest is used by the code below. */
const TEXT = {
  fi: {
    title: 'YO Grader – asetukset',
    serverLabel: 'YO Grader -palvelimen osoite',
    serverHint: 'Käynnistä palvelin YO Grader -kansiosta:',
    or: 'tai',
    languageLabel: 'Kieli (palaute ja paneeli)',
    motionLabel: 'Liike paneelissa',
    motionFull: 'Kaikki',
    motionSubtle: 'Hillitty',
    motionOff: 'Pois',
    motionHint:
      'Pisteet laskeutuvat paikoilleen, kun arvio valmistuu. Järjestelmän Vähennä liikettä -asetus pysäyttää ne aina.',
    save: 'Tallenna',
    test: 'Testaa yhteys',
    saved: 'Tallennettu. Avoimet paneelit päivittyvät heti; seuraava arvio tulee valitulla kielellä.',
    connected: (url: string) => `Yhteys toimii: ${url}`,
    version: (version: string) => `YO Grader -versio: ${version}`,
    keys: 'API-avaimet (.env):',
    keySet: 'avain asetettu',
    keyMissing: 'ei avainta',
    noKeys: 'API-avainta ei ole asetettu: lisää DEEPSEEK_API_KEY .env-tiedostoon ja käynnistä palvelin uudelleen.',
    oldServer: 'Palvelin ei kertonut versiotaan eikä avaimiaan (vanha YO Grader?).',
    unexpected: (status: number) => `Palvelin vastasi, mutta ei odotetusti (HTTP ${status}).`,
    noConnection: (url: string, start: string) =>
      `Ei yhteyttä osoitteeseen ${url}.\nOnko YO Grader käynnissä? Käynnistä se YO Grader -kansiosta: ${start}`,
    staleExtension: (running: string, onDisk: string) =>
      `Tämä laajennus on versio ${running}, mutta YO Grader -kansiossasi on ${onDisk}. Chrome lataa laajennuksen toisesta kansiosta: avaa chrome://extensions, poista YO Grader for Valkolakki ja valitse Lataa pakkaamaton → YO Grader -kansion extension-kansio.`,
  },
  en: {
    title: 'YO Grader – options',
    serverLabel: 'YO Grader server address',
    serverHint: 'Start the server from the YO Grader folder:',
    or: 'or',
    languageLabel: 'Language (feedback and panel)',
    motionLabel: 'Motion in the panel',
    motionFull: 'All',
    motionSubtle: 'Subtle',
    motionOff: 'Off',
    motionHint: "The points land in place when a grade is ready. The system's Reduce motion setting always stops them.",
    save: 'Save',
    test: 'Test connection',
    saved: 'Saved. Open panels update right away; the next grade comes in the chosen language.',
    connected: (url: string) => `Connection works: ${url}`,
    version: (version: string) => `YO Grader version: ${version}`,
    keys: 'API keys (.env):',
    keySet: 'key set',
    keyMissing: 'no key',
    noKeys: 'No API key is set: add DEEPSEEK_API_KEY to .env and restart the server.',
    oldServer: "The server didn't report its version or keys (an older YO Grader?).",
    unexpected: (status: number) => `The server answered, but not as expected (HTTP ${status}).`,
    noConnection: (url: string, start: string) =>
      `Can't reach ${url}.\nIs YO Grader running? Start it from the YO Grader folder: ${start}`,
    staleExtension: (running: string, onDisk: string) =>
      `This extension is version ${running}, but your YO Grader folder has ${onDisk}. Chrome loads the extension from another folder: open chrome://extensions, remove YO Grader for Valkolakki, then Load unpacked → the extension folder inside your YO Grader folder.`,
  },
} as const;

type StaticKey =
  | 'serverLabel'
  | 'serverHint'
  | 'or'
  | 'languageLabel'
  | 'motionLabel'
  | 'motionFull'
  | 'motionSubtle'
  | 'motionOff'
  | 'motionHint'
  | 'save'
  | 'test';

const serverInput = document.getElementById('serverUrl') as HTMLInputElement;
const languageSelect = document.getElementById('language') as HTMLSelectElement;
const motionSelect = document.getElementById('motion') as HTMLSelectElement;
const statusEl = document.getElementById('status') as HTMLDivElement;

const selectedLanguage = (): Language => (languageSelect.value === 'en' ? 'en' : 'fi');
const t = () => TEXT[selectedLanguage()];

/** Shows the page in the language picked in the form (also before it is saved). */
function applyLanguage() {
  const language = selectedLanguage();
  document.documentElement.lang = language;
  document.title = TEXT[language].title;
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset.i18n as StaticKey;
    if (key in TEXT[language]) el.textContent = TEXT[language][key];
  }
}

/** X4: the start step(s) under the server address: this install's own, or both while it is unknown. */
async function showStartHint() {
  const kind = await lastInstallKind();
  for (const el of document.querySelectorAll<HTMLElement>('[data-install]'))
    el.hidden = kind !== null && el.dataset.install !== kind;
}

function showStatus(message: string, kind: 'ok' | 'error' | 'warn') {
  statusEl.textContent = message;
  statusEl.className = kind;
}

/**
 * T10: what "Test connection" shows from `GET /api/health`: the server's version and which providers have a key
 * (booleans only; the server never sends key values). T25: Gemini is benched, so its line is there only when a Gemini
 * key is set. Returns the text and whether something needs fixing.
 */
function describeHealth(
  serverUrl: string,
  health: Partial<HealthResponse>,
  text: (typeof TEXT)[Language],
  runningVersion?: string
): { message: string; kind: 'ok' | 'warn' } {
  const lines = [text.connected(serverUrl)];
  const providers = health.providers;
  if (typeof health.version !== 'string' || !providers || typeof providers !== 'object') {
    lines.push(text.oldServer);
    return { message: lines.join('\n'), kind: 'ok' };
  }
  lines.push(text.version(health.version));
  const mark = (on: boolean) => (on ? `✔ ${text.keySet}` : `✘ ${text.keyMissing}`);
  lines.push(text.keys, `  DeepSeek: ${mark(providers.deepseek === true)}`);
  if (providers.gemini === true) lines.push(`  Gemini: ${mark(true)}`);
  const anyKey = providers.deepseek === true || providers.gemini === true;
  if (!anyKey) lines.push(text.noKeys);
  // T11: the portable YO Grader updated the extension's files, but Chrome runs an older copy from another folder.
  const onDisk = health.extensionVersion;
  const stale = Boolean(runningVersion && onDisk && isNewerVersion(onDisk, runningVersion));
  if (stale) lines.push(text.staleExtension(runningVersion!, onDisk!));
  return { message: lines.join('\n'), kind: anyKey && !stale ? 'ok' : 'warn' };
}

function readForm(): Settings {
  return {
    serverUrl: serverInput.value.trim().replace(/\/+$/, '') || DEFAULT_SETTINGS.serverUrl,
    language: selectedLanguage(),
    motion: MOTION_LEVELS.find((level) => level === motionSelect.value) ?? DEFAULT_SETTINGS.motion,
  };
}

async function load() {
  const settings = (await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Settings;
  serverInput.value = settings.serverUrl;
  languageSelect.value = settings.language;
  motionSelect.value = MOTION_LEVELS.includes(settings.motion) ? settings.motion : DEFAULT_SETTINGS.motion;
  applyLanguage();
  await showStartHint();
}

languageSelect.addEventListener('change', () => {
  statusEl.textContent = '';
  applyLanguage();
});

document.getElementById('save')!.addEventListener('click', async () => {
  await chrome.storage.sync.set({ ...readForm() });
  showStatus(t().saved, 'ok');
});

document.getElementById('test')!.addEventListener('click', async () => {
  const { serverUrl } = readForm();
  try {
    const response = await fetch(`${serverUrl}/api/health`);
    const json = await response.json();
    if (response.ok && json?.status === 'ok') {
      await rememberInstallKind(json);
      await showStartHint();
      const { message, kind } = describeHealth(serverUrl, json, t(), chrome.runtime.getManifest?.().version);
      showStatus(message, kind);
    } else showStatus(t().unexpected(response.status), 'error');
  } catch {
    const kind = await lastInstallKind();
    showStatus(t().noConnection(serverUrl, startCommand(kind, selectedLanguage())), 'error');
  }
});

registerFont(document);
load();
