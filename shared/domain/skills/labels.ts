/**
 * Skill labels (S10): one table per language, covering every key of the three subjects (the type makes a missing
 * key a compile error). Physics and chemistry share experimental_methods and data_analysis.
 */
import type { LabelLanguage } from '../errorClasses';
import type { CHEMISTRY_SKILLS } from './chemistry';
import type { MATH_SKILLS } from './math';
import type { PHYSICS_SKILLS } from './physics';

type SkillKey = (typeof MATH_SKILLS)[number] | (typeof PHYSICS_SKILLS)[number] | (typeof CHEMISTRY_SKILLS)[number];

const LABELS_FI: Record<SkillKey, string> = {
  algebra: 'Algebra',
  functions: 'Funktiot',
  calculus: 'Differentiaali- ja integraalilaskenta',
  geometry: 'Geometria',
  vectors: 'Vektorit',
  trigonometry: 'Trigonometria',
  probability: 'Todennäköisyyslaskenta',
  statistics: 'Tilastotiede',
  numerical_methods: 'Numeeriset menetelmät',
  proof_and_reasoning: 'Matemaattinen päättely & todistaminen',
  induction: 'Matemaattinen induktio',
  mechanics: 'Mekaniikka & kinematiikka',
  energy: 'Energia & työ',
  momentum: 'Liikemäärä & törmäykset',
  circular_motion: 'Ympyräliike & pyöriminen',
  gravitation: 'Gravitaatio',
  electricity: 'Sähköoppi & piirit',
  magnetism: 'Magnetismi & induktio',
  waves: 'Aaltoliike & värähtely',
  optics: 'Optiikka',
  thermodynamics: 'Lämpöoppi',
  modern_physics: 'Moderni fysiikka & kvantti-ilmiöt',
  experimental_methods: 'Kokeelliset menetelmät & mittausvirheet',
  data_analysis: 'Mittausdatan käsittely & sovitukset',
  atomic_structure: 'Atomin rakenne & jaksollinen järjestelmä',
  bonding_and_structure: 'Sidokset & aineen rakenne',
  organic_chemistry: 'Orgaaninen kemia',
  stoichiometry: 'Stoikiometria & ainemäärät',
  thermochemistry: 'Termokemia & reaktioenergia',
  reaction_kinetics: 'Reaktionopeus',
  chemical_equilibrium: 'Kemiallinen tasapaino',
  acids_and_bases: 'Hapot & emäkset, pH',
  electrochemistry: 'Sähkökemia & hapetus-pelkistys',
};

const LABELS_EN: Record<SkillKey, string> = {
  algebra: 'Algebra',
  functions: 'Functions',
  calculus: 'Calculus',
  geometry: 'Geometry',
  vectors: 'Vectors',
  trigonometry: 'Trigonometry',
  probability: 'Probability',
  statistics: 'Statistics',
  numerical_methods: 'Numerical Methods',
  proof_and_reasoning: 'Proof & Reasoning',
  induction: 'Induction',
  mechanics: 'Mechanics',
  energy: 'Energy & Work',
  momentum: 'Momentum & Collisions',
  circular_motion: 'Circular Motion & Rotational Dynamics',
  gravitation: 'Gravitation & Celestial Mechanics',
  electricity: 'Electricity & Circuits',
  magnetism: 'Magnetism & Electromagnetism',
  waves: 'Waves & Oscillations',
  optics: 'Optics',
  thermodynamics: 'Thermodynamics & Heat',
  modern_physics: 'Modern Physics & Quantum',
  experimental_methods: 'Experimental Methods',
  data_analysis: 'Data Analysis & Graphs',
  atomic_structure: 'Atomic Structure & Periodic Table',
  bonding_and_structure: 'Bonding & Structure',
  organic_chemistry: 'Organic Chemistry',
  stoichiometry: 'Stoichiometry & Quantities',
  thermochemistry: 'Thermochemistry',
  reaction_kinetics: 'Reaction Kinetics',
  chemical_equilibrium: 'Chemical Equilibrium',
  acids_and_bases: 'Acids & Bases',
  electrochemistry: 'Electrochemistry & Redox',
};

/** A skill's label in Finnish or English ("Optiikka" / "Optics"); an unknown key is returned as it is. */
export function skillLabel(key: string, language: LabelLanguage): string {
  const labels: Record<string, string> = language === 'en' ? LABELS_EN : LABELS_FI;
  return labels[key] ?? key;
}

/** "English (Finnish)" labels, for older callers; new code uses skillLabel. */
export const SKILL_LABELS: Record<string, string> = Object.fromEntries(
  Object.keys(LABELS_EN).map((key) => [key, `${skillLabel(key, 'en')} (${skillLabel(key, 'fi')})`])
);
