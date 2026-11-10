/**
 * Feedback language and the notes the app itself adds to a grading (as opposed to text written
 * by the model). Finnish is the default; set FEEDBACK_LANGUAGE=en for English.
 */

export type FeedbackLanguage = 'fi' | 'en';

export function feedbackLanguageCode(env: NodeJS.ProcessEnv = process.env): FeedbackLanguage {
  return (env.FEEDBACK_LANGUAGE || 'fi').trim().toLowerCase().startsWith('en') ? 'en' : 'fi';
}

/** Language name for use in prompts. */
export function feedbackLanguage(): string {
  return feedbackLanguageCode() === 'en' ? 'English' : 'Finnish';
}

const en = {
  maxAboveStructure: (id: string, given: number, allowed: number) =>
    `The model gave task ${id} a maximum of ${given} p; the examination structure allows ${allowed} p.`,
  maxBelowStructure: (id: string, given: number, expected: number) =>
    `The model gave task ${id} a maximum of ${given} p; the examination structure expects ${expected} p.`,
  itemsDoNotAddUp: (itemsMax: number, taskMax: number) =>
    `The scoring items add up to ${itemsMax} p but the task maximum is ${taskMax} p.`,
  statedScoreDiffers: (stated: number, computed: number) =>
    `The model stated ${stated} p but its scoring items add up to ${computed} p; the computed value is used.`,
  noScoringItems: () => 'The model gave no scoring items for this task, so the score could not be checked.',
  lowConfidence: () => 'The model reported low confidence in this grade.',
  allCriteriaMet: () => 'All criteria met.',
  seeScoringItems: () => 'See the scoring items.',
  notAttempted: () => 'Task not attempted.',
  runsDisagree: (scores: number[]) =>
    `Independent grading runs disagreed: ${scores.join(', ')} p. The ${scores.length === 2 ? 'lower' : 'middle'} value is shown.`,
  runsMissing: (found: number, total: number) => `Only ${found} of ${total} grading runs found an answer to this task.`,
  checkTasks: (ids: string[]) => `Check by hand: task ${ids.join(', ')}. See the notes on each task.`,
  pagesCutOff: (pages: string[]) => `Some pages could not be read completely (${pages.join('; ')}).`,
  tooManyImages: () =>
    'The submission has too many pages to send as images; it was graded from the transcription only.',
  noDeductions: () => 'None. All criteria fulfilled.',
  criterionNotMet: () => 'criterion_not_met',
  generalDeduction: () => 'general_deduction',
  confidence: (level: string) => level,
  reportTask: 'Task',
  reportScore: 'Score',
  reportConfidence: 'Confidence',
  reportRuns: 'Grading runs',
  reportItems: 'Scoring items',
  reportAdjustments: 'Adjustments',
  reportApproach: 'Correct approach',
  reportCheck: 'Check by hand',
};

const fi: typeof en = {
  maxAboveStructure: (id, given, allowed) =>
    `Malli antoi tehtävälle ${id} enimmäispistemääräksi ${given} p, mutta kokeen rakenteen mukaan se on enintään ${allowed} p.`,
  maxBelowStructure: (id, given, expected) =>
    `Malli antoi tehtävälle ${id} enimmäispistemääräksi ${given} p, vaikka kokeen rakenteen mukaan se on ${expected} p.`,
  itemsDoNotAddUp: (itemsMax, taskMax) =>
    `Pisteytyskohtien enimmäispisteiden summa on ${itemsMax} p, mutta tehtävän enimmäispistemäärä on ${taskMax} p.`,
  statedScoreDiffers: (stated, computed) =>
    `Malli ilmoitti pistemääräksi ${stated} p, mutta sen pisteytyskohdista kertyy ${computed} p. Käytössä on laskettu arvo.`,
  noScoringItems: () => 'Malli ei eritellyt pisteytyskohtia, joten pistemäärää ei voitu tarkistaa.',
  lowConfidence: () => 'Malli ilmoitti, että arvio on epävarma.',
  allCriteriaMet: () => 'Kaikki pisteytyskohdat täyttyvät.',
  seeScoringItems: () => 'Katso pisteytyskohdat.',
  notAttempted: () => 'Tehtävään ei ole vastattu.',
  runsDisagree: (scores) =>
    `Riippumattomat arviointikierrokset päätyivät eri pistemääriin: ${scores.join(', ')} p. Näytetään ${scores.length === 2 ? 'pienempi' : 'keskimmäinen'} arvo.`,
  runsMissing: (found, total) => `Vain ${found}/${total} arviointikierroksesta löysi vastauksen tähän tehtävään.`,
  checkTasks: (ids) => `Tarkista käsin tehtävät: ${ids.join(', ')}. Katso tehtäväkohtaiset huomautukset.`,
  pagesCutOff: (pages) => `Joitakin sivuja ei saatu luettua kokonaan (${pages.join('; ')}).`,
  tooManyImages: () =>
    'Vastauksessa on liian monta sivua kuvina lähetettäväksi, joten se arvioitiin pelkän tekstiksi luetun version perusteella.',
  noDeductions: () => 'Ei pistevähennyksiä. Kaikki kriteerit täyttyvät.',
  criterionNotMet: () => 'pisteytyskohta_ei_täyty',
  generalDeduction: () => 'yleinen_vähennys',
  confidence: (level) => ({ High: 'korkea', Medium: 'kohtalainen', Low: 'matala' })[level] ?? level,
  reportTask: 'Tehtävä',
  reportScore: 'Pisteet',
  reportConfidence: 'Arvion varmuus',
  reportRuns: 'Arviointikierrokset',
  reportItems: 'Pisteytyskohdat',
  reportAdjustments: 'Koko tehtävää koskevat vähennykset ja rajoitukset',
  reportApproach: 'Oikea ratkaisutapa',
  reportCheck: 'Tarkista käsin',
};

/** The app's own notes in the configured feedback language. */
export function msg(): typeof en {
  return feedbackLanguageCode() === 'en' ? en : fi;
}
