import { DEFAULT_SETTINGS, Settings } from './messages';

const serverInput = document.getElementById('serverUrl') as HTMLInputElement;
const languageSelect = document.getElementById('language') as HTMLSelectElement;
const statusEl = document.getElementById('status') as HTMLDivElement;

function showStatus(message: string, kind: 'ok' | 'error') {
  statusEl.textContent = message;
  statusEl.className = kind;
}

function readForm(): Settings {
  return {
    serverUrl: serverInput.value.trim().replace(/\/+$/, '') || DEFAULT_SETTINGS.serverUrl,
    language: languageSelect.value === 'en' ? 'en' : 'fi',
  };
}

async function load() {
  const settings = (await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Settings;
  serverInput.value = settings.serverUrl;
  languageSelect.value = settings.language;
}

document.getElementById('save')!.addEventListener('click', async () => {
  await chrome.storage.sync.set({ ...readForm() });
  showStatus('Tallennettu. Lataa Valkolakin sivu uudelleen, jotta kieli vaihtuu.', 'ok');
});

document.getElementById('test')!.addEventListener('click', async () => {
  const { serverUrl } = readForm();
  try {
    const response = await fetch(`${serverUrl}/api/health`);
    const json = await response.json();
    if (response.ok && json.status === 'ok') showStatus(`Yhteys toimii: ${serverUrl}`, 'ok');
    else showStatus(`Palvelin vastasi, mutta ei odotetusti (HTTP ${response.status}).`, 'error');
  } catch {
    showStatus(`Ei yhteyttä osoitteeseen ${serverUrl}.\nOnko YO Grader käynnissä (npm run dev)?`, 'error');
  }
});

load();
