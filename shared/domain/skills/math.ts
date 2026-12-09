/**
 * Math (pitkä and lyhyt): the skill keys, their labels, and how phrases map onto them.
 * shared/domain/skills/index.ts combines the three subjects.
 */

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

export const MATH_SKILL_LABELS: Record<string, string> = {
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
};

/**
 * Comprehensive synonym mapping from student/AI phrasing to canonical YTL curriculum skills.
 */
export const MATH_SKILL_SYNONYMS: Record<string, string> = {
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

/** Partial matches on a normalized phrase (e.g. "mathematical induction" contains "induct"), checked in order. */
export function mathPartialMatch(normalized: string): string | null {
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

  return null;
}

/** Infers a math skill from lowercased task text; algebra when nothing matches. */
export function inferMathSkill(clean: string): string {
  if (/\b(?:induktio|induktioväite|induktiotodistus|induktio-oletus|induction|base case|inductive step)\b/i.test(clean))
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
    /\b(?:numeerinen|newtonin menetelmä|puolitusmenetelmä|iteraatio|numerical|bisection|newton-raphson)\b/i.test(clean)
  )
    return 'numerical_methods';
  if (
    /\b(?:määrittelyjoukko|arvojoukko|käänteisfunktio|yhdistetty funktio|function|domain|range|composite function)\b/i.test(
      clean
    )
  )
    return 'functions';
  return 'algebra';
}
