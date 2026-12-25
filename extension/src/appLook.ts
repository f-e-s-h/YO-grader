/**
 * Content script for the YO Grader app's own page (localhost). The app leaves the colour and motion picked in its
 * Appearance panel on `<html data-yo-look>`; this saves them to the extension's settings, so the grading panel on
 * Valkolakki and the Options page follow without a setting of their own.
 *
 * It runs on every local page (the manifest can't name the port), so it does nothing without that attribute, and
 * `parseSharedLook` only lets known values through.
 */
import { parseSharedLook, SHARED_LOOK_ATTRIBUTE } from '@domain/palettes';
import { DEFAULT_SETTINGS, Settings } from './messages';

/** Dragging the hue slider changes the attribute many times a second; chrome.storage.sync allows few writes. */
const SAVE_DELAY_MS = 500;

let timer: ReturnType<typeof setTimeout> | undefined;

async function save() {
  const shared = parseSharedLook(document.documentElement.getAttribute(SHARED_LOOK_ATTRIBUTE));
  if (!shared) return;
  const { motion, ...look } = shared;
  try {
    const saved = (await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Settings;
    const same = (Object.keys(look) as (keyof typeof look)[]).every((key) => saved.look?.[key] === look[key]);
    if (same && saved.motion === motion) return;
    await chrome.storage.sync.set({ look, motion });
  } catch {
    // The extension was reloaded under this page (an update): the next load of the page saves it.
  }
}

function scheduleSave() {
  clearTimeout(timer);
  timer = setTimeout(save, SAVE_DELAY_MS);
}

new MutationObserver(scheduleSave).observe(document.documentElement, {
  attributes: true,
  attributeFilter: [SHARED_LOOK_ATTRIBUTE],
});
scheduleSave();
