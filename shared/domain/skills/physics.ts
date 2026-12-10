/**
 * Physics: the skill keys, their labels, and how phrases map onto them.
 * shared/domain/skills/index.ts combines the three subjects.
 */
import { wordStart } from './wordPatterns';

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

/** Also the labels of the lab skills chemistry shares (experimental_methods, data_analysis). */
export const PHYSICS_SKILL_LABELS: Record<string, string> = {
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
};

export const PHYSICS_SKILL_SYNONYMS: Record<string, string> = {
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
 * Partial matches on a normalized phrase, checked in order. Photoelectric and magnetism come before
 * electricity: "photoelectric" and "electromagnetic" both contain "elec" (S2).
 */
export function physicsPartialMatch(normalized: string): string | null {
  if (/valosähk|photoelectr/i.test(normalized)) return 'modern_physics';
  if (/magneet|magnet|induktio|induction|lorentz|faraday|muuntaja|transformer/i.test(normalized)) return 'magnetism';
  if (/sähkö|kirchhoff|elec|piiri|circuit|kondensaat|resistan|diod|semiconduct|cautery|polttolaite/i.test(normalized))
    return 'electricity';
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

/**
 * Inference patterns for physics, checked in order (S1). Every alternative must start a word and
 * may continue (prefix match, see wordPatterns.ts); `$w` marks one that must also end the word.
 * Magnetism comes before electricity because induction tasks also talk about voltage and current.
 * Common words are kept out: "teho" only as a whole word or case form (not "tehokkaasti"),
 * "current" only as a word (not "currently").
 */
export const PHYSICS_INFERENCE_PATTERNS: { skill: string; pattern: RegExp }[] = [
  {
    skill: 'optics',
    pattern: wordStart(
      'optiik',
      'taittu',
      'kokonaisheijastu',
      'linssi',
      'peili',
      'hila',
      'optics',
      'refraction',
      'reflection',
      'lens(?:es)?$w',
      'mirror',
      'diffraction grating'
    ),
  },
  {
    skill: 'waves',
    pattern: wordStart(
      'aalto',
      'aallo',
      'värähte',
      'värähdy',
      'interferen',
      'diffrakti',
      'seisov\\S* aal',
      'doppler',
      'resonans',
      'waves?$w',
      'oscillat',
      'standing wave'
    ),
  },
  {
    skill: 'thermodynamics',
    pattern: wordStart(
      'termodynamiik',
      'lämpö',
      'kaasula',
      'ideaalikaasu',
      'adiabaat',
      'olomuodonmuuto',
      'höyrysty',
      'jäähty',
      'jäähdy',
      'thermodynamic',
      'heat',
      'vaporiz',
      'cooling'
    ),
  },
  {
    skill: 'modern_physics',
    pattern: wordStart(
      'valosähk',
      'foton',
      'kvantti',
      'radioaktiiv',
      'puoliintumisai',
      'ydinfysiik',
      'ydinreakti',
      'fissio',
      'fuusio',
      'hiiliajoitu',
      'modern physics',
      'photoelectric',
      'photon',
      'quantum',
      'nuclear',
      'decay',
      'half-life',
      'carbon dating'
    ),
  },
  {
    skill: 'magnetism',
    pattern: wordStart(
      'magnetis',
      'magneet',
      'sähkömagneet',
      'lorentz',
      'induktio',
      'indusoi',
      'faraday',
      'lenz',
      'muuntaja',
      'magnetic',
      'electromagnet',
      'induction',
      'induced',
      'transformer'
    ),
  },
  {
    skill: 'electricity',
    pattern: wordStart(
      'sähköopp',
      'sähkökent',
      'sähkövir',
      'sähköpiir',
      'jännit',
      'kirchhoff',
      'kondensaattor',
      'resistan',
      'polttolaite',
      'diodi',
      'electricity',
      'electric field',
      'electric current',
      'circuit',
      'resistor',
      'diode',
      'voltage',
      'currents?$w'
    ),
  },
  {
    skill: 'momentum',
    pattern: wordStart('liikemäär', 'impulssi', 'törmäy', 'törmää', 'kimmo', 'momentum', 'impulse', 'collision'),
  },
  {
    skill: 'energy',
    pattern: wordStart(
      'liike-energi',
      'potentiaalienergi',
      'mekaanin\\S* energi',
      'hyötysuh',
      'teho(?:n|a|lla|lle|ssa|sta|ksi)?$w',
      'kinetic energy',
      'potential energy',
      'efficiency',
      'power$w'
    ),
  },
  {
    skill: 'circular_motion',
    pattern: wordStart(
      'ympyräliik',
      'keskihaku',
      'ratanopeu',
      'kiertoai',
      'pyörim',
      'circular motion',
      'centripetal',
      'angular'
    ),
  },
  {
    skill: 'gravitation',
    pattern: wordStart('gravitaati', 'painovoim', 'satelliit', 'kepler', 'gravitation', 'gravity', 'satellite'),
  },
  {
    skill: 'experimental_methods',
    pattern: wordStart(
      'mittausepävarmuu',
      'virhearvi',
      'mittausvirhe',
      'kokeelli',
      'uncertaint',
      'error analysis',
      'experimental setup'
    ),
  },
  {
    skill: 'data_analysis',
    pattern: wordStart(
      'sovitu(?:s|ks)',
      'regressi',
      'graafinen integroin',
      'kuvaajan sovitu',
      'data analysis',
      'curve fitting',
      'linear regression'
    ),
  },
];

/** Infers a physics skill from lowercased task text; mechanics when nothing matches. */
export function inferPhysicsSkill(clean: string): string {
  for (const { skill, pattern } of PHYSICS_INFERENCE_PATTERNS) {
    if (pattern.test(clean)) return skill;
  }
  return 'mechanics';
}
