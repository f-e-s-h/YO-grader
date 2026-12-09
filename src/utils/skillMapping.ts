import { GradedRevisionTask, Subject, TaskSkill } from '../types';
import { MATH_SKILLS, PHYSICS_SKILLS, CHEMISTRY_SKILLS } from '../constants/skills';

/**
 * Normalizes a raw skill string by converting to lowercase, replacing hyphens/spaces with underscores,
 * and trimming whitespace.
 */
export function normalizeSkillKey(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .toLowerCase()
    .trim()
    .replace(/[\(\)\[\]]/g, '')
    .replace(/[\s\-]+/g, '_');
}

/**
 * Comprehensive synonym mapping from student/AI phrasing to canonical YTL curriculum skills.
 */
const MATH_SKILL_SYNONYMS: Record<string, string> = {
  // Induction (MAA11)
  induction: 'induction',
  mathematical_induction: 'induction',
  matemaattinen_induktio: 'induction',
  induktio: 'induction',
  induktiotodistus: 'induction',
  induktion_alkuaskel: 'induction',
  induktioväite: 'induction',
  induktio_oletus: 'induction',
  induktioperiaate: 'induction',
  base_case: 'induction',
  induction_step: 'induction',

  // Proof & Reasoning (MAA11)
  proof_and_reasoning: 'proof_and_reasoning',
  proofs_logic: 'proof_and_reasoning',
  proof: 'proof_and_reasoning',
  proofs: 'proof_and_reasoning',
  reasoning: 'proof_and_reasoning',
  mathematical_reasoning: 'proof_and_reasoning',
  matemaattinen_päättely: 'proof_and_reasoning',
  todistaminen: 'proof_and_reasoning',
  epäsuora_todistus: 'proof_and_reasoning',
  ristiriitatodistus: 'proof_and_reasoning',
  proof_by_contradiction: 'proof_and_reasoning',
  vastaoletus: 'proof_and_reasoning',
  logiikka: 'proof_and_reasoning',
  logic: 'proof_and_reasoning',

  // Calculus (MAA6, MAA7, MAA8)
  calculus: 'calculus',
  differential_calculus: 'calculus',
  integral_calculus: 'calculus',
  derivatives: 'calculus',
  derivative: 'calculus',
  differentiate: 'calculus',
  differentiation: 'calculus',
  derivoituvuus: 'calculus',
  derivaatta: 'calculus',
  differentiaali: 'calculus',
  integrals: 'calculus',
  integral: 'calculus',
  integrate: 'calculus',
  integration: 'calculus',
  integrointi: 'calculus',
  integraali: 'calculus',
  differential_equations: 'calculus',
  differential_equation: 'calculus',
  differentiaaliyhtälö: 'calculus',
  jatkuvuus: 'calculus',
  continuity: 'calculus',
  continuous: 'calculus',
  raja_arvo: 'calculus',
  limits: 'calculus',
  limit: 'calculus',
  ääriarvo: 'calculus',
  extrema: 'calculus',
  extreme_value: 'calculus',
  väliarvolause: 'calculus',
  mean_value_theorem: 'calculus',
  käännepiste: 'calculus',
  inflection_point: 'calculus',
  tangentti_kulmakerroin: 'calculus',

  // Vectors (MAA4)
  vectors: 'vectors',
  vector: 'vectors',
  vektorit: 'vectors',
  vektori: 'vectors',
  vektorilaskenta: 'vectors',
  vector_algebra: 'vectors',
  skalaaritulo: 'vectors',
  dot_product: 'vectors',
  pisteytulo: 'vectors',
  pistetulo: 'vectors',
  ristitulo: 'vectors',
  cross_product: 'vectors',
  normaalivektori: 'vectors',
  normal_vector: 'vectors',
  vector_geometry: 'vectors',
  plane_equation: 'vectors',
  line_equation: 'vectors',

  // Trigonometry (MAA8, MAA3)
  trigonometry: 'trigonometry',
  trigonometrinen: 'trigonometry',
  trigonometria: 'trigonometry',
  trigonometric_functions: 'trigonometry',
  trigonometric: 'trigonometry',
  sini: 'trigonometry',
  kosini: 'trigonometry',
  tangentti: 'trigonometry',
  sine: 'trigonometry',
  cosine: 'trigonometry',
  tangent: 'trigonometry',
  sin: 'trigonometry',
  cos: 'trigonometry',
  tan: 'trigonometry',

  // Probability (MAA10)
  probability: 'probability',
  todennäköisyys: 'probability',
  todennäköisyyslaskenta: 'probability',
  kombinatoriikka: 'probability',
  combinatorics: 'probability',
  binomijakauma: 'probability',
  binomial_distribution: 'probability',
  normaalijakauma: 'probability',
  normal_distribution: 'probability',
  satunnaismuuttuja: 'probability',
  random_variable: 'probability',
  kombinaatiot: 'probability',
  permutaatiot: 'probability',
  permutations: 'probability',
  combinations: 'probability',

  // Statistics (MAA10)
  statistics: 'statistics',
  tilastotiede: 'statistics',
  tilasto: 'statistics',
  keskihajonta: 'statistics',
  standard_deviation: 'statistics',
  varianssi: 'statistics',
  variance: 'statistics',
  korrelaatio: 'statistics',
  correlation: 'statistics',
  kvartiili: 'statistics',
  quartile: 'statistics',

  // Geometry (MAA3, MAA5)
  geometry: 'geometry',
  geometria: 'geometry',
  tasogeometria: 'geometry',
  avaruusgeometria: 'geometry',
  plane_geometry: 'geometry',
  spatial_geometry: 'geometry',
  kolmio: 'geometry',
  triangle: 'geometry',
  ympyrä: 'geometry',
  circle: 'geometry',
  pallo: 'geometry',
  sphere: 'geometry',
  kartio: 'geometry',
  cone: 'geometry',
  lieriö: 'geometry',
  cylinder: 'geometry',
  pyramidi: 'geometry',
  pyramid: 'geometry',
  pinta_ala: 'geometry',
  area: 'geometry',
  tilavuus: 'geometry',
  volume: 'geometry',
  sinilause: 'geometry',
  kosinilause: 'geometry',
  law_of_sines: 'geometry',
  law_of_cosines: 'geometry',

  // Numerical Methods (MAA12)
  numerical_methods: 'numerical_methods',
  numeeriset_menetelmät: 'numerical_methods',
  numeerinen: 'numerical_methods',
  numerical: 'numerical_methods',
  newtonin_menetelmä: 'numerical_methods',
  newton_raphson: 'numerical_methods',
  puolitusmenetelmä: 'numerical_methods',
  bisection: 'numerical_methods',
  iteraatio: 'numerical_methods',
  iteration: 'numerical_methods',
  trapezi: 'numerical_methods',
  approksimaatio: 'numerical_methods',
  approximation: 'numerical_methods',

  // Functions (MAA2)
  functions: 'functions',
  funktiot: 'functions',
  funktio: 'functions',
  function: 'functions',
  function_analysis: 'functions',
  määrittelyjoukko: 'functions',
  domain: 'functions',
  arvojoukko: 'functions',
  range: 'functions',
  käänteisfunktio: 'functions',
  inverse_function: 'functions',
  yhdistetty_funktio: 'functions',
  composite_function: 'functions',

  // Algebra (MAA2, MAA9)
  algebra: 'algebra',
  polynomials: 'algebra',
  polynomial: 'algebra',
  polynomi: 'algebra',
  polynomit: 'algebra',
  yhtälö: 'algebra',
  yhtälöt: 'algebra',
  yhtälöpari: 'algebra',
  system_of_equations: 'algebra',
  epäyhtälö: 'algebra',
  inequality: 'algebra',
  equations: 'algebra',
  equation: 'algebra',
  inequalities: 'algebra',
  logarithms: 'algebra',
  logarithm: 'algebra',
  logaritmi: 'algebra',
  eksponentti: 'algebra',
  exponent: 'algebra',
  potenssi: 'algebra',
  power: 'algebra',
  juuriyhtälö: 'algebra',
  radical_equation: 'algebra',
  summation_manipulation: 'algebra',
  summaus: 'algebra',
  sequences_series: 'algebra',
  lukujonot_ja_sarjat: 'algebra',
};

const PHYSICS_SKILL_SYNONYMS: Record<string, string> = {
  // Mechanics (FY1, FY2, FY4)
  mechanics: 'mechanics',
  mekaniikka: 'mechanics',
  kinematiikka: 'mechanics',
  kinematics: 'mechanics',
  dynamiikka: 'mechanics',
  dynamics: 'mechanics',
  newton: 'mechanics',
  newtonin_lait: 'mechanics',
  newtons_laws: 'mechanics',
  kitka: 'mechanics',
  friction: 'mechanics',
  vääntömomentti: 'mechanics',
  torque: 'mechanics',
  tasapainoehto: 'mechanics',
  equilibrium: 'mechanics',
  heittoliike: 'mechanics',
  projectile_motion: 'mechanics',
  kiihtyvyys: 'mechanics',
  acceleration: 'mechanics',
  nopeus: 'mechanics',
  velocity: 'mechanics',

  // Energy & Work (FY4)
  energy: 'energy',
  energy_work: 'energy',
  energia: 'energy',
  energia_ja_työ: 'energy',
  liike_energia: 'energy',
  potentiaalienergia: 'energy',
  kinetic_energy: 'energy',
  potential_energy: 'energy',
  mekaaninen_energia: 'energy',
  mechanical_energy: 'energy',
  conservation_of_energy: 'energy',
  energian_säilyminen: 'energy',
  työ: 'energy',
  work: 'energy',
  teho: 'energy',
  power: 'energy',
  hyötysuhde: 'energy',
  efficiency: 'energy',

  // Momentum & Collisions (FY4)
  momentum: 'momentum',
  momentum_collisions: 'momentum',
  liikemäärä: 'momentum',
  impulssi: 'momentum',
  impulse: 'momentum',
  törmäys: 'momentum',
  törmäykset: 'momentum',
  collision: 'momentum',
  collisions: 'momentum',
  liikemäärän_säilyminen: 'momentum',
  conservation_of_momentum: 'momentum',

  // Circular Motion (FY4)
  circular_motion: 'circular_motion',
  circular: 'circular_motion',
  ympyräliike: 'circular_motion',
  keskihakuisvoima: 'circular_motion',
  keskihaku: 'circular_motion',
  centripetal: 'circular_motion',
  centripetal_force: 'circular_motion',
  centripetal_acceleration: 'circular_motion',
  kiertoaika: 'circular_motion',
  orbital_period: 'circular_motion',
  ratanopeus: 'circular_motion',
  pyöriminen: 'circular_motion',
  rotation: 'circular_motion',
  hitausmomentti: 'circular_motion',
  moment_of_inertia: 'circular_motion',

  // Gravitation (FY4)
  gravitation: 'gravitation',
  gravitaatio: 'gravitation',
  painovoima: 'gravitation',
  gravity: 'gravitation',
  satelliitti: 'gravitation',
  satellite: 'gravitation',
  kepler: 'gravitation',
  keplerin_lait: 'gravitation',
  keplers_laws: 'gravitation',

  // Electricity (FY3, FY6)
  electricity: 'electricity',
  electricity_circuits: 'electricity',
  sähköoppi: 'electricity',
  sähkö: 'electricity',
  sähköpiiri: 'electricity',
  sähköpiirit: 'electricity',
  piirit: 'electricity',
  circuits: 'electricity',
  circuit: 'electricity',
  kirchhoff: 'electricity',
  kirchhoffin_lait: 'electricity',
  kirchhoffs_laws: 'electricity',
  ohmin_laki: 'electricity',
  ohms_law: 'electricity',
  kondensaattori: 'electricity',
  capacitor: 'electricity',
  capacitance: 'electricity',
  kapasitanssi: 'electricity',
  resistanssi: 'electricity',
  resistor: 'electricity',
  resistance: 'electricity',
  vastus: 'electricity',
  jännite: 'electricity',
  voltage: 'electricity',
  virta: 'electricity',
  current: 'electricity',
  sähkövirta: 'electricity',
  rc_piiri: 'electricity',
  rc_circuit: 'electricity',
  diodi: 'electricity',
  diode: 'electricity',
  polttolaite: 'electricity',
  cautery: 'electricity',
  puolijohde: 'electricity',
  semiconductor: 'electricity',

  // Magnetism & Electromagnetism (FY6)
  magnetism: 'magnetism',
  magnetismi: 'magnetism',
  electromagnetism: 'magnetism',
  magneettikenttä: 'magnetism',
  magnetic_field: 'magnetism',
  magneettivuo: 'magnetism',
  magnetic_flux: 'magnetism',
  induktiolaki: 'magnetism',
  induktio: 'magnetism',
  induction: 'magnetism',
  faraday: 'magnetism',
  lenz: 'magnetism',
  lorentz: 'magnetism',
  lorentz_force: 'magnetism',
  lorentz_voima: 'magnetism',
  muuntaja: 'magnetism',
  transformer: 'magnetism',
  vaihtovirta: 'magnetism',
  alternating_current: 'magnetism',

  // Waves & Oscillations (FY5)
  waves: 'waves',
  aaltoliike: 'waves',
  aalto: 'waves',
  wave: 'waves',
  värähtely: 'waves',
  oscillation: 'waves',
  oscillations: 'waves',
  interferenssi: 'waves',
  interference: 'waves',
  diffraktio: 'waves',
  diffraction: 'waves',
  seisova_aalto: 'waves',
  standing_wave: 'waves',
  doppler: 'waves',
  resonanssi: 'waves',
  resonance: 'waves',
  sound: 'waves',
  ääni: 'waves',
  äänen_nopeus: 'waves',

  // Optics (FY5)
  optics: 'optics',
  optiikka: 'optics',
  optics_waves: 'optics',
  taittuminen: 'optics',
  refraction: 'optics',
  heijastuminen: 'optics',
  reflection: 'optics',
  kokonaisheijastus: 'optics',
  total_internal_reflection: 'optics',
  snell: 'optics',
  snellin_laki: 'optics',
  linssi: 'optics',
  linssit: 'optics',
  lens: 'optics',
  lenses: 'optics',
  peili: 'optics',
  mirror: 'optics',
  hila: 'optics',
  diffraction_grating: 'optics',

  // Thermodynamics (FY2)
  thermodynamics: 'thermodynamics',
  lämpöoppi: 'thermodynamics',
  lämpötila: 'thermodynamics',
  temperature: 'thermodynamics',
  lämpö: 'thermodynamics',
  heat: 'thermodynamics',
  kaasulait: 'thermodynamics',
  gas_laws: 'thermodynamics',
  ideaalikaasu: 'thermodynamics',
  ideal_gas: 'thermodynamics',
  ominaislämpökapasiteetti: 'thermodynamics',
  specific_heat_capacity: 'thermodynamics',
  adiabaattinen: 'thermodynamics',
  adiabatic: 'thermodynamics',
  isoterminen: 'thermodynamics',
  isothermal: 'thermodynamics',
  isobaarinen: 'thermodynamics',
  isobaric: 'thermodynamics',
  olomuodonmuutos: 'thermodynamics',
  phase_transition: 'thermodynamics',
  phase_change: 'thermodynamics',
  latent_heat: 'thermodynamics',
  latenttilämpö: 'thermodynamics',
  höyrystyminen: 'thermodynamics',
  vaporization: 'thermodynamics',
  evaporation: 'thermodynamics',
  sulaminen: 'thermodynamics',
  melting: 'thermodynamics',
  jäähdyttäminen: 'thermodynamics',
  cooling: 'thermodynamics',
  lämmönsiirtyminen: 'thermodynamics',
  heat_transfer: 'thermodynamics',
  lämpölaajeneminen: 'thermodynamics',
  thermal_expansion: 'thermodynamics',

  // Modern Physics (FY7, FY8)
  modern_physics: 'modern_physics',
  moderni_fysiikka: 'modern_physics',
  kvanttifysiikka: 'modern_physics',
  quantum: 'modern_physics',
  quantum_physics: 'modern_physics',
  valosähköinen: 'modern_physics',
  photoelectric: 'modern_physics',
  photoelectric_effect: 'modern_physics',
  fotonit: 'modern_physics',
  fotoni: 'modern_physics',
  photon: 'modern_physics',
  photons: 'modern_physics',
  radioaktiivisuus: 'modern_physics',
  radioactivity: 'modern_physics',
  radioactive: 'modern_physics',
  decay: 'modern_physics',
  radioactive_decay: 'modern_physics',
  puoliintumisaika: 'modern_physics',
  half_life: 'modern_physics',
  ydinfysiikka: 'modern_physics',
  nuclear: 'modern_physics',
  nuclear_physics: 'modern_physics',
  ydinreaktio: 'modern_physics',
  nuclear_reaction: 'modern_physics',
  sidosenergia: 'modern_physics',
  binding_energy: 'modern_physics',
  fissio: 'modern_physics',
  fission: 'modern_physics',
  fuusio: 'modern_physics',
  fusion: 'modern_physics',
  hiiliajoitus: 'modern_physics',
  carbon_dating: 'modern_physics',
  relativity: 'modern_physics',
  suhteellisuusteoria: 'modern_physics',
  de_broglie: 'modern_physics',

  // Experimental Methods (FY1)
  experimental_methods: 'experimental_methods',
  measurement_errors: 'experimental_methods',
  kokeelliset_menetelmät: 'experimental_methods',
  mittausepävarmuus: 'experimental_methods',
  virhearvio: 'experimental_methods',
  mittausvirhe: 'experimental_methods',
  error_analysis: 'experimental_methods',
  uncertainty: 'experimental_methods',
  kokeellinen: 'experimental_methods',
  experimental: 'experimental_methods',

  // Data Analysis (FY1)
  data_analysis: 'data_analysis',
  mittausdatan_käsittely: 'data_analysis',
  kuvaajan_sovitus: 'data_analysis',
  regressio: 'data_analysis',
  regression: 'data_analysis',
  graafinen_integrointi: 'data_analysis',
  sovitus: 'data_analysis',
  curve_fitting: 'data_analysis',
  line_of_best_fit: 'data_analysis',
};

/**
 * Chemistry (KE) partial matchers, checked in order. Keys are normalized
 * (lowercase, spaces → underscores) or free text, so patterns avoid \b and
 * use explicit (^|[_\s]) boundaries where a short token needs one.
 */
const CHEMISTRY_SKILL_PATTERNS: { skill: string; pattern: RegExp }[] = [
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

function canonicalizeChemistrySkill(normalized: string): string | null {
  if (CHEMISTRY_SKILLS.includes(normalized as any)) return normalized;
  for (const { skill, pattern } of CHEMISTRY_SKILL_PATTERNS) {
    if (pattern.test(normalized)) return skill;
  }
  return null;
}

/**
 * Resolves any raw skill phrase, tag, or synonym into a canonical YTL skill key.
 */
export function canonicalizeSkill(rawSkill: string, subject?: Subject): string | null {
  if (!rawSkill || typeof rawSkill !== 'string') return null;

  const normalized = normalizeSkillKey(rawSkill);
  if (!normalized) return null;

  // Chemistry has its own skill set; never fall through to math/physics synonyms.
  if (subject === 'chemistry') return canonicalizeChemistrySkill(normalized);

  // Direct check if it's already one of the canonical skills
  if (MATH_SKILLS.includes(normalized as any)) return normalized;
  if (PHYSICS_SKILLS.includes(normalized as any)) return normalized;
  if (!subject && CHEMISTRY_SKILLS.includes(normalized as any)) return normalized;

  // Check subject-specific synonyms first if subject known
  if (subject === 'math') {
    if (MATH_SKILL_SYNONYMS[normalized]) return MATH_SKILL_SYNONYMS[normalized];
  } else if (subject === 'physics') {
    if (PHYSICS_SKILL_SYNONYMS[normalized]) return PHYSICS_SKILL_SYNONYMS[normalized];
  }

  // Cross-check in both synonym dictionaries
  if (MATH_SKILL_SYNONYMS[normalized]) return MATH_SKILL_SYNONYMS[normalized];
  if (PHYSICS_SKILL_SYNONYMS[normalized]) return PHYSICS_SKILL_SYNONYMS[normalized];

  // Partial substring matches (e.g. "mathematical induction" contains "induct")
  if (/indukti|induction/i.test(normalized)) return 'induction';
  if (/todist|proof|vastaolet|reasoning|logic/i.test(normalized)) return 'proof_and_reasoning';
  if (/derivaat|integraal|differen|calculus|ääriarvo|raja_arvo|derivative|integral|continuity|jatkuv/i.test(normalized))
    return 'calculus';
  if (/vektori|vector/i.test(normalized)) return 'vectors';
  if (/trigono|sini|kosini|tangent|sine|cosine/i.test(normalized)) return 'trigonometry';
  if (/todennäk|probab|kombinat|binom|combinator/i.test(normalized)) return 'probability';
  if (/tilasto|statistic|hajonta|varians|variance/i.test(normalized)) return 'statistics';
  if (/geometr|kolmio|ympyrä|pallo|kartio|triangle|circle|sphere/i.test(normalized)) return 'geometry';
  if (/numeeri|newtonin_menetelmä|puolitus|numeric|bisection/i.test(normalized)) return 'numerical_methods';
  if (/funktio|function/i.test(normalized)) return 'functions';
  if (/algeb|polynom|yhtälö|epäyhtälö|logarit|equation|inequality/i.test(normalized)) return 'algebra';

  // Physics partial matches
  if (/sähkö|kirchhoff|elec|piiri|circuit|kondensaat|resistan|diod|semiconduct|cautery|polttolaite/i.test(normalized))
    return 'electricity';
  if (/magneet|magnet|induktio|induction|lorentz|faraday|muuntaja|transformer/i.test(normalized)) return 'magnetism';
  if (
    /termodyn|lämpö|kaasulai|adiabaat|thermal|heat|temperature|cooling|jäähdyt|vaporiz|höyrysty|latent/i.test(
      normalized
    )
  )
    return 'thermodynamics';
  if (/optiik|optic|linssi|lens|heijast|reflect|taittum|refract|mirror|peili/i.test(normalized)) return 'optics';
  if (/aalto|wave|värähtel|oscillat|doppler|interfer|sound|ääni/i.test(normalized)) return 'waves';
  if (
    /kvantti|quantum|foton|photon|ydin|nuclear|modern|radioakt|decay|puoliintum|half_life|hiiliajoitus|carbon_dating/i.test(
      normalized
    )
  )
    return 'modern_physics';
  if (/liikemäärä|momentum|impulssi|impulse|törmä|collision/i.test(normalized)) return 'momentum';
  if (/energia|energy|työ|work|hyötysuh|efficienc|teho|power/i.test(normalized)) return 'energy';
  if (/ympyräliik|circular|keskihaku|centripet|pyörim|rotat/i.test(normalized)) return 'circular_motion';
  if (/gravitaat|gravitat|painovoima|gravity|satelliit|satellite|kepler/i.test(normalized)) return 'gravitation';
  if (/mittausvirhe|virhearvio|epävarmuus|mittaus|uncertainty|experimental|error_analysis/i.test(normalized))
    return 'experimental_methods';
  if (/sovitus|regressio|graafinen|regression|curve_fit|data_analysis/i.test(normalized)) return 'data_analysis';
  if (/mekaniik|mechanic|kinemat|dynamiik|newton|kiihtyv|accelerat|nopeus|velocit/i.test(normalized))
    return 'mechanics';

  return null;
}

/** How a skill tag rates one task's result: full points strong, at least half adequate. */
export function performanceFromScore(score: number, maxScore: number): TaskSkill['performance'] {
  return score >= maxScore ? 'strong' : score >= maxScore * 0.5 ? 'adequate' : 'weak';
}

/** Infers the one skill of a task that has no skill tags, from its title and feedback text. */
export function inferTaskSkill(
  task: Pick<GradedRevisionTask, 'taskTitle' | 'whatIsCorrect' | 'correctApproach' | 'pointsLostExplanation'>,
  subject: Subject,
  label?: string
): string {
  return inferSkillFromText(
    `${task.taskTitle || ''} ${label || ''} ${task.whatIsCorrect || ''} ${task.correctApproach || ''} ${task.pointsLostExplanation || ''}`,
    subject
  );
}

/**
 * Deterministic LOPS pattern matching to infer canonical skill from task text
 * when task.skills is empty or has no recognizable skills.
 */
export function inferSkillFromText(text: string, subject: Subject): string {
  const clean = (text || '').toLowerCase();

  if (subject === 'math') {
    if (
      /\b(?:induktio|induktioväite|induktiotodistus|induktio-oletus|induction|base case|inductive step)\b/i.test(clean)
    )
      return 'induction';
    if (
      /\b(?:todista|epäsuora todistus|ristiriitatodistus|vastaoletus|matemaattinen päättely|proof|prove|contradiction)\b/i.test(
        clean
      )
    )
      return 'proof_and_reasoning';
    if (
      /\b(?:derivaat|integraal|differen|ääriarvo|jatkuvuus|raja-arvo|väliarvolause|derivative|integral|differentiat|calculus)\b/i.test(
        clean
      )
    )
      return 'calculus';
    if (
      /\b(?:vektori|skalaaritulo|pisteytulo|pistetulo|ristitulo|normaalivektori|vector|dot product|cross product)\b/i.test(
        clean
      )
    )
      return 'vectors';
    if (/\b(?:trigonometr|sini|kosini|tangentti|trigonometric|sine|cosine)\b/i.test(clean)) return 'trigonometry';
    if (
      /\b(?:todennäköis|kombinatoriik|satunnaismuuttuj|binomijakauma|normaalijakauma|probability|combinatorics|binomial)\b/i.test(
        clean
      )
    )
      return 'probability';
    if (
      /\b(?:tilasto|keskihajonta|varianssi|korrelaatio|regressio|statistics|standard deviation|variance)\b/i.test(clean)
    )
      return 'statistics';
    if (
      /\b(?:kolmio|ympyrä|pallo|kartio|särmiö|lieriö|pyramidi|geometria|geometry|triangle|circle|sphere)\b/i.test(clean)
    )
      return 'geometry';
    if (
      /\b(?:numeerinen|newtonin menetelmä|puolitusmenetelmä|iteraatio|numerical|bisection|newton-raphson)\b/i.test(
        clean
      )
    )
      return 'numerical_methods';
    if (
      /\b(?:määrittelyjoukko|arvojoukko|käänteisfunktio|yhdistetty funktio|function|domain|range|composite function)\b/i.test(
        clean
      )
    )
      return 'functions';
    return 'algebra';
  } else if (subject === 'chemistry') {
    for (const { skill, pattern } of CHEMISTRY_SKILL_PATTERNS) {
      if (pattern.test(clean)) return skill;
    }
    return 'stoichiometry';
  } else {
    if (
      /\b(?:optiik|taittumis|kokonaisheijastus|linssi|peili|hila|optics|refraction|reflection|lens|mirror|diffraction grating)\b/i.test(
        clean
      )
    )
      return 'optics';
    if (
      /\b(?:aaltoliik|värähdys|aallonpituus|interferenssi|diffraktio|seisova aalto|doppler|waves?|oscillation|standing wave)\b/i.test(
        clean
      )
    )
      return 'waves';
    if (
      /\b(?:termodynamiik|lämpöoppi|lämpötila|kaasulait|ideaalikaasu|adiabaattinen|thermodynamics?|heat|latent heat|vaporization|cooling|jäähdyt|lämpö)\b/i.test(
        clean
      )
    )
      return 'thermodynamics';
    if (
      /\b(?:sähköoppi|sähkökenttä|sähkövirta|jännite|kirchhoff|kondensaattori|resistanssi|polttolaite|diodi|electricity|circuit|resistor|diode|voltage|current)\b/i.test(
        clean
      )
    )
      return 'electricity';
    if (
      /\b(?:magnetis|magneet|lorentz|induktio|indusoi|faraday|lenz|muuntaja|magnetism|magnetic|induction|transformer)\b|sähkömagneet/i.test(
        clean
      )
    )
      return 'magnetism';
    if (
      /\b(?:valosähköinen|foton|kvantti|radioaktiiv|puoliintumisaika|ydinfysiikka|fissio|fuusio|hiiliajoitus|modern physics|photon|quantum|nuclear|decay|carbon dating)\b/i.test(
        clean
      )
    )
      return 'modern_physics';
    if (/\b(?:liikemäärä|impulssi|törmäys|kimmoton|kimmoisa|momentum|impulse|collision)\b/i.test(clean))
      return 'momentum';
    if (
      /\b(?:liike-energia|potentiaalienergia|mekaaninen energia|hyötysuhde|kinetic energy|potential energy|efficiency|power|teho)\b/i.test(
        clean
      )
    )
      return 'energy';
    if (/\b(?:ympyräliik|keskihaku|ratanopeus|kiertoaika|circular motion|centripetal|angular)\b/i.test(clean))
      return 'circular_motion';
    if (/\b(?:gravitaatio|painovoima|satelliitti|kepler|gravitation|gravity|satellite)\b/i.test(clean))
      return 'gravitation';
    if (
      /\b(?:mittausepävarmuus|virhearvio|mittausvirhe|kokeellinen|uncertainty|error analysis|experimental setup)\b/i.test(
        clean
      )
    )
      return 'experimental_methods';
    if (
      /\b(?:sovitus|regressio|graafinen integrointi|kuvaajan sovitus|data analysis|curve fitting|linear regression)\b/i.test(
        clean
      )
    )
      return 'data_analysis';
    return 'mechanics';
  }
}
