import type { HealthResponse } from '@contract/types';
import { DEFAULT_SETTINGS, Settings } from './messages';

type Language = Settings['language'];

/** Options page text (X3). Static labels carry a data-i18n key; the rest is used by the code below. */
const TEXT = {
  fi: {
    title: 'YO Grader – asetukset',
    serverLabel: 'YO Grader -palvelimen osoite',
    serverHint: 'Käynnistä palvelin YO Grader -kansiossa:',
    languageLabel: 'Kieli (palaute ja paneeli)',
    save: 'Tallenna',
    test: 'Testaa yhteys',
    saved: 'Tallennettu. Avoimet paneelit vaihtavat kielen heti; seuraava arvio tulee valitulla kielellä.',
    connected: (url: string) => `Yhteys toimii: ${url}`,
    version: (version: string) => `YO Grader -versio: ${version}`,
    keys: 'API-avaimet (.env):',
    keySet: 'avain asetettu',
    keyMissing: 'ei avainta',
    noKeys:
      'Yhtään API-avainta ei ole asetettu: lisää DEEPSEEK_API_KEY tai GEMINI_API_KEY .env-tiedostoon ja käynnistä palvelin uudelleen.',
    oldServer: 'Palvelin ei kertonut versiotaan eikä avaimiaan (vanha YO Grader?).',
    unexpected: (status: number) => `Palvelin vastasi, mutta ei odotetusti (HTTP ${status}).`,
    noConnection: (url: string) => `Ei yhteyttä osoitteeseen ${url}.\nOnko YO Grader käynnissä (npm run dev)?`,
  },
  en: {
    title: 'YO Grader – options',
    serverLabel: 'YO Grader server address',
    serverHint: 'Start the server in the YO Grader folder:',
    languageLabel: 'Language (feedback and panel)',
    save: 'Save',
    test: 'Test connection',
    saved: 'Saved. Open panels switch language right away; the next grade comes in the chosen language.',
    connected: (url: string) => `Connection works: ${url}`,
    version: (version: string) => `YO Grader version: ${version}`,
    keys: 'API keys (.env):',
    keySet: 'key set',
    keyMissing: 'no key',
    noKeys: 'No API key is set: add DEEPSEEK_API_KEY or GEMINI_API_KEY to .env and restart the server.',
    oldServer: "The server didn't report its version or keys (an older YO Grader?).",
    unexpected: (status: number) => `The server answered, but not as expected (HTTP ${status}).`,
    noConnection: (url: string) => `Can't reach ${url}.\nIs YO Grader running (npm run dev)?`,
  },
} as const;

type StaticKey = 'serverLabel' | 'serverHint' | 'languageLabel' | 'save' | 'test';

const serverInput = document.getElementById('serverUrl') as HTMLInputElement;
const languageSelect = document.getElementById('language') as HTMLSelectElement;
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

function showStatus(message: string, kind: 'ok' | 'error' | 'warn') {
  statusEl.textContent = message;
  statusEl.className = kind;
}

/**
 * T10: what "Test connection" shows from `GET /api/health`: the server's version and which providers have a key
 * (booleans only; the server never sends key values). Returns the text and whether something needs fixing.
 */
function describeHealth(
  serverUrl: string,
  health: Partial<HealthResponse>,
  text: (typeof TEXT)[Language]
): { message: string; kind: 'ok' | 'warn' } {
  const lines = [text.connected(serverUrl)];
  const providers = health.providers;
  if (typeof health.version !== 'string' || !providers || typeof providers !== 'object') {
    lines.push(text.oldServer);
    return { message: lines.join('\n'), kind: 'ok' };
  }
  lines.push(text.version(health.version));
  const mark = (on: boolean) => (on ? `✔ ${text.keySet}` : `✘ ${text.keyMissing}`);
  lines.push(
    text.keys,
    `  DeepSeek: ${mark(providers.deepseek === true)}`,
    `  Gemini: ${mark(providers.gemini === true)}`
  );
  const anyKey = providers.deepseek === true || providers.gemini === true;
  if (!anyKey) lines.push(text.noKeys);
  return { message: lines.join('\n'), kind: anyKey ? 'ok' : 'warn' };
}

function readForm(): Settings {
  return {
    serverUrl: serverInput.value.trim().replace(/\/+$/, '') || DEFAULT_SETTINGS.serverUrl,
    language: selectedLanguage(),
  };
}

async function load() {
  const settings = (await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Settings;
  serverInput.value = settings.serverUrl;
  languageSelect.value = settings.language;
  applyLanguage();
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
      const { message, kind } = describeHealth(serverUrl, json, t());
      showStatus(message, kind);
    } else showStatus(t().unexpected(response.status), 'error');
  } catch {
    showStatus(t().noConnection(serverUrl), 'error');
  }
});

load();
