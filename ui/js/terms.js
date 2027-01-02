// Yolculuğun terim listesi: türlerin simgeleri ve yeni terimlerin haberi.
import { icon } from './dom.js';
import { t } from './i18n.js';
import { call } from './api.js';
import { toast } from './ui.js';

/** Terim türleri; renkleri simgelerinden gelir ve PDF'in sözlüğündekilerle aynı ailedendir. */
export const TERM_KINDS = { term: 'terms', word: 'globe', formula: 'formula', name: 'person' };
export const kindIcon = (kind, size) => icon(TERM_KINDS[kind], size);

/** Basamağın ilk bölümü bitince listeye eklenenleri söyler. `before`: basamağın önceki hali. */
export async function announceTerms(journey, stage, before) {
  if (journey.solo || journey.open || before.video_done || before.notes_done) return;
  try {
    const { entries } = await call('journey_terms', { id: journey.id });
    const n = entries.filter((entry) => entry.stage === stage).length;
    if (n) toast(t('terms.added', { n }), 'good');
  } catch (error) { console.error(error); }
}
