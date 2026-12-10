/**
 * Chemistry: the skill keys, their labels, and how phrases map onto them.
 * shared/domain/skills/index.ts combines the three subjects.
 */

/**
 * Chemistry (Kemia, KE). Lab work and data handling reuse the shared keys
 * `experimental_methods` and `data_analysis`; stats are always keyed by (skill, subject).
 */
export const CHEMISTRY_SKILLS = [
  'atomic_structure',
  'bonding_and_structure',
  'organic_chemistry',
  'stoichiometry',
  'thermochemistry',
  'reaction_kinetics',
  'chemical_equilibrium',
  'acids_and_bases',
  'electrochemistry',
  'experimental_methods',
  'data_analysis',
] as const;

/** experimental_methods and data_analysis share their labels with physics (see physics.ts). */
export const CHEMISTRY_SKILL_LABELS: Record<string, string> = {
  atomic_structure: 'Atomic Structure & Periodic Table (Atomin rakenne & jaksollinen järjestelmä)',
  bonding_and_structure: 'Bonding & Structure (Sidokset & aineen rakenne)',
  organic_chemistry: 'Organic Chemistry (Orgaaninen kemia)',
  stoichiometry: 'Stoichiometry & Quantities (Stoikiometria & ainemäärät)',
  thermochemistry: 'Thermochemistry (Termokemia & reaktioenergia)',
  reaction_kinetics: 'Reaction Kinetics (Reaktionopeus)',
  chemical_equilibrium: 'Chemical Equilibrium (Kemiallinen tasapaino)',
  acids_and_bases: 'Acids & Bases (Hapot & emäkset, pH)',
  electrochemistry: 'Electrochemistry & Redox (Sähkökemia & hapetus-pelkistys)',
};

/**
 * Chemistry (KE) partial matchers, checked in order. Keys are normalized
 * (lowercase, spaces → underscores) or free text, so patterns avoid \b and
 * use explicit (^|[_\s]) boundaries where a short token needs one.
 */
export const CHEMISTRY_SKILL_PATTERNS: { skill: string; pattern: RegExp }[] = [
  {
    skill: 'electrochemistry',
    pattern:
      /sähkökem|redox|hapetus|pelkist|hapetusluku|galvaan|elektrolyy|electrochem|oxidation|reduction|galvanic|electrolys|kenno|cell_potential|normaalipotentiaal/i,
  },
  {
    skill: 'acids_and_bases',
    pattern:
      /happo|emäs|emäks|(?:^|[_\s])ph(?:[_\s-]|$)|puskuri|titraus|neutraloi|protoly|acid|(?:^|[_\s])bases?(?:[_\s]|$)|buffer|titrat|neutraliz|pka|pkb/i,
  },
  { skill: 'chemical_equilibrium', pattern: /tasapaino|le_chatelier|le chatelier|liukoisuustulo|equilibri|ksp/i },
  {
    skill: 'reaction_kinetics',
    pattern:
      /reaktionopeu|nopeusvakio|katalyy|aktivoitumisenergia|kinetiik|kinetic|rate_constant|catalys|activation_energy|reaction_rate/i,
  },
  {
    skill: 'thermochemistry',
    pattern:
      /termokem|reaktioentalpia|entalpia|hessin|sidosenergia|palamislämpö|thermochem|enthalp|hess|bond_energ|calorimet|kalorimet/i,
  },
  {
    skill: 'organic_chemistry',
    pattern:
      /orgaan|funktionaalinen|isomeri|alkaani|alkeeni|alkyyni|alkoholi|aldehydi|ketoni|karboksyyli|esteri|amiini|amidi|polymeer|rakennekaava|organic|functional_group|isomer|alkane|alkene|alcohol|ester|amine|polymer|structural_formula|iupac|nimeä/i,
  },
  {
    skill: 'stoichiometry',
    pattern:
      /stoikiom|ainemäärä|moolimassa|konsentraatio|pitoisuus|saanto|rajoittava|reaktioyhtälö|stoichiom|molar_mass|amount_of_substance|concentration|yield|limiting_reagent|(?:^|[_\s])moles?(?:[_\s]|$)|mooli/i,
  },
  {
    skill: 'bonding_and_structure',
    pattern:
      /sidos|poolisuus|molekyylin_muoto|vsepr|hila|vuorovaikutus|vetysidos|bond|polarity|molecular_geometry|intermolecular|hydrogen_bond|lattice/i,
  },
  {
    skill: 'atomic_structure',
    pattern:
      /atomin_rakenne|elektronirakenne|orbitaali|jaksollinen|isotoop|ionisoitumisenergia|elektronegatiiv|atomic|electron_configuration|orbital|periodic|isotope|ionization_energy|electronegativ/i,
  },
  {
    skill: 'data_analysis',
    pattern: /kuvaaja|sovitus|regressio|graafi|spektri|spektroskop|data_analysis|graph|curve_fit|spectr/i,
  },
  {
    skill: 'experimental_methods',
    pattern:
      /työturvallisuus|koejärjestely|mittausvirhe|tunnistusreaktio|erotusmenetelmä|kromatograf|experimental|lab_|laboratory|safety|chromatograph|separation/i,
  },
];

export function canonicalizeChemistrySkill(normalized: string): string | null {
  if (CHEMISTRY_SKILLS.includes(normalized as any)) return normalized;
  for (const { skill, pattern } of CHEMISTRY_SKILL_PATTERNS) {
    if (pattern.test(normalized)) return skill;
  }
  return null;
}

/** Infers a chemistry skill from lowercased task text; stoichiometry when nothing matches. */
export function inferChemistrySkill(clean: string): string {
  for (const { skill, pattern } of CHEMISTRY_SKILL_PATTERNS) {
    if (pattern.test(clean)) return skill;
  }
  return 'stoichiometry';
}
