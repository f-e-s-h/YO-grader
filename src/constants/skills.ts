export const MATH_SKILLS = [
  'algebra',
  'functions',
  'calculus',
  'geometry',
  'vectors',
  'trigonometry',
  'probability',
  'statistics',
  'numerical_methods',
  'proof_and_reasoning',
  'induction',
] as const;

export const PHYSICS_SKILLS = [
  'mechanics',
  'energy',
  'momentum',
  'circular_motion',
  'gravitation',
  'electricity',
  'magnetism',
  'waves',
  'optics',
  'thermodynamics',
  'modern_physics',
  'experimental_methods',
  'data_analysis',
] as const;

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

export const SUBJECTS = ['math', 'physics', 'chemistry'] as const;

export const SKILLS_BY_SUBJECT: Record<(typeof SUBJECTS)[number], readonly string[]> = {
  math: MATH_SKILLS,
  physics: PHYSICS_SKILLS,
  chemistry: CHEMISTRY_SKILLS,
};

export const SKILL_LABELS: Record<string, string> = {
  algebra: 'Algebra (Algebra)',
  functions: 'Functions (Funktiot)',
  calculus: 'Calculus (Differentiaali- ja integraalilaskenta)',
  geometry: 'Geometry (Geometria)',
  vectors: 'Vectors (Vektorit)',
  trigonometry: 'Trigonometry (Trigonometria)',
  probability: 'Probability (Todennäköisyyslaskenta)',
  statistics: 'Statistics (Tilastotiede)',
  numerical_methods: 'Numerical Methods (Numeeriset menetelmät)',
  proof_and_reasoning: 'Proof & Reasoning (Matemaattinen päättely & todistaminen)',
  induction: 'Induction (Matemaattinen induktio)',
  mechanics: 'Mechanics (Mekaniikka & kinematiikka)',
  energy: 'Energy & Work (Energia & työ)',
  momentum: 'Momentum & Collisions (Liikemäärä & törmäykset)',
  circular_motion: 'Circular Motion & Rotational Dynamics (Ympyräliike & pyöriminen)',
  gravitation: 'Gravitation & Celestial Mechanics (Gravitaatio)',
  electricity: 'Electricity & Circuits (Sähköoppi & piirit)',
  magnetism: 'Magnetism & Electromagnetism (Magnetismi & induktio)',
  waves: 'Waves & Oscillations (Aaltoliike & värähtely)',
  optics: 'Optics (Optiikka)',
  thermodynamics: 'Thermodynamics & Heat (Lämpöoppi)',
  modern_physics: 'Modern Physics & Quantum (Moderni fysiikka & kvantti-ilmiöt)',
  experimental_methods: 'Experimental Methods (Kokeelliset menetelmät & mittausvirheet)',
  data_analysis: 'Data Analysis & Graphs (Mittausdatan käsittely & sovitukset)',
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
