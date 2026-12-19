import { normalize, simplify } from '@core/modules/jobs/text';

/**
 * Canonical skill → regex alternatives (matched on normalized text, whole words only).
 * Order matters only for display. Keep entries lowercase; `\.` for literal dots.
 */
const ALIASES: Record<string, string[]> = {
  // languages
  javascript: ['javascript', 'java script', 'ecmascript', 'es6', '(?<![./-])js(?![./-])'],
  typescript: ['typescript', '(?<![./-])ts(?![./-])'],
  python: ['python', 'python3'],
  java: ['java(?! ?script)', 'j2ee', 'jvm'],
  kotlin: ['kotlin'],
  swift: ['swift(?!ui)', 'swiftui'],
  'objective-c': ['objective-?c', 'obj-?c'],
  go: ['golang', 'go(?= (developer|engineer|programming|language|lang))', 'go,? (and|or) (rust|python|java)'],
  rust: ['rust(?! ?belt)'],
  c: ['c(?= (programming|language))', 'ansi c', 'embedded c'],
  'c++': ['c\\+\\+', 'cpp'],
  'c#': ['c#', 'c sharp', 'csharp'],
  php: ['php'],
  ruby: ['ruby(?! on rails)'],
  scala: ['scala'],
  dart: ['dart'],
  elixir: ['elixir'],
  r: ['r(?= (programming|language|studio))', 'rstudio'],
  solidity: ['solidity'],
  sql: ['sql(?! ?server)', 'pl/?sql', 't-?sql'],
  bash: ['bash', 'shell scripting', 'shell script'],
  // web front end
  react: ['react(?! ?native)', 'react\\.?js', 'reactjs'],
  'next.js': ['next\\.?js', 'nextjs'],
  angular: ['angular(js)?', 'angular\\.js'],
  vue: ['vue(\\.?js)?', 'vuejs', 'nuxt(\\.?js)?'],
  svelte: ['svelte(kit)?'],
  redux: ['redux(-toolkit)?', 'rtk query'],
  'react query': ['react[- ]query', 'tanstack( query)?'],
  zustand: ['zustand'],
  html: ['html5?'],
  css: ['css3?', 'scss', 'sass', 'less'],
  tailwind: ['tailwind( ?css)?'],
  bootstrap: ['bootstrap'],
  'material ui': ['material[- ]ui', 'mui'],
  jquery: ['jquery'],
  webpack: ['webpack'],
  vite: ['vite(?!s)'],
  'web performance': ['core web vitals', 'web performance'],
  // mobile
  'react native': ['react[- ]?native', 'rn(?= (developer|engineer|app))'],
  expo: ['expo(?! (center|event))'],
  android: ['android'],
  ios: ['ios(?! ?(xr|xe))'],
  flutter: ['flutter'],
  // back end
  'node.js': ['node\\.?js', 'nodejs', 'node(?= (developer|engineer|backend))'],
  express: ['express(\\.?js)?(?= |,|$)'],
  nestjs: ['nest\\.?js', 'nestjs'],
  django: ['django'],
  flask: ['flask'],
  fastapi: ['fast ?api'],
  spring: ['spring( ?boot)?', 'springboot'],
  hibernate: ['hibernate'],
  '.net': ['\\.net( core)?', 'dotnet', 'asp\\.net'],
  laravel: ['laravel'],
  'ruby on rails': ['ruby on rails', 'rails', 'ror'],
  graphql: ['graph ?ql', 'apollo'],
  'rest api': ['rest(ful)?( apis?)?', 'rest apis?'],
  grpc: ['grpc'],
  microservices: ['micro-?services?'],
  websockets: ['web ?sockets?', 'socket\\.io'],
  // data stores
  postgresql: ['postgres(ql)?', 'psql'],
  mysql: ['mysql', 'mariadb'],
  'sql server': ['sql ?server', 'mssql'],
  oracle: ['oracle( db| database)?'],
  mongodb: ['mongo(db)?', 'mongoose'],
  redis: ['redis'],
  elasticsearch: ['elastic ?search', 'opensearch', 'elk'],
  dynamodb: ['dynamo ?db'],
  cassandra: ['cassandra'],
  firebase: ['firebase', 'firestore'],
  supabase: ['supabase'],
  prisma: ['prisma'],
  // messaging
  kafka: ['kafka'],
  rabbitmq: ['rabbit ?mq'],
  // cloud / devops
  aws: ['aws', 'amazon web services', 'ec2', 's3(?= )', 'lambda(?= )'],
  gcp: ['gcp', 'google cloud( platform)?'],
  azure: ['azure'],
  docker: ['docker', 'containeri[sz]ation'],
  kubernetes: ['kubernetes', 'k8s', 'eks', 'gke', 'aks'],
  terraform: ['terraform'],
  ansible: ['ansible'],
  'ci/cd': ['ci ?/ ?cd', 'continuous (integration|delivery|deployment)'],
  jenkins: ['jenkins'],
  'github actions': ['github actions'],
  linux: ['linux', 'unix'],
  nginx: ['nginx'],
  git: ['git(?!hub actions)(?!lab ci)', 'github', 'gitlab', 'bitbucket'],
  // data / ml
  'machine learning': ['machine learning', '(?<![a-z])ml(?![a-z])'],
  'deep learning': ['deep learning'],
  nlp: ['nlp', 'natural language processing'],
  llm: ['llms?', 'large language models?', 'gen ?ai', 'generative ai', 'rag'],
  pytorch: ['py ?torch'],
  tensorflow: ['tensor ?flow', 'keras'],
  'scikit-learn': ['scikit[- ]learn', 'sklearn'],
  pandas: ['pandas'],
  numpy: ['numpy'],
  spark: ['spark', 'pyspark'],
  airflow: ['airflow'],
  'power bi': ['power ?bi'],
  tableau: ['tableau'],
  excel: ['excel', 'spreadsheets?'],
  'data analysis': ['data analy(sis|tics)'],
  // testing
  jest: ['jest'],
  cypress: ['cypress'],
  playwright: ['playwright'],
  selenium: ['selenium'],
  'unit testing': ['unit test(s|ing)?', 'tdd', 'test[- ]driven'],
  // design / product
  figma: ['figma'],
  'ui/ux': ['ui ?/ ?ux', 'ux design', 'ui design', 'user experience', 'user interface design'],
  // practices
  'system design': ['system design', 'distributed systems'],
  'data structures': ['data structures', 'dsa', 'algorithms'],
  agile: ['agile', 'scrum', 'kanban'],
  oauth: ['oauth2?', 'openid connect', 'jwt'],
  security: ['owasp', 'application security', 'appsec'],
  // business tools
  salesforce: ['salesforce', 'apex'],
  sap: ['sap(?= (abap|hana|fico|mm|sd|s/?4))', 'abap'],
  unity: ['unity(3d)?(?= (developer|engineer|game|3d))', 'unity3d'],
  blockchain: ['blockchain', 'web3', 'smart contracts?'],
};

type Matcher = { skill: string; re: RegExp };

const MATCHERS: Matcher[] = Object.entries(ALIASES).map(([skill, alts]) => ({
  skill,
  re: new RegExp(`(?<![a-z0-9+#])(?:${alts.join('|')})(?![a-z0-9+#])`, 'i'),
}));

const BY_NAME = new Map(MATCHERS.map(m => [m.skill, m]));

/** Whole-string matchers for what a user types in their profile: the canonical name itself counts ("go", "c", "unity"). */
const EXACT: Matcher[] = Object.entries(ALIASES).map(([skill, alts]) => ({
  skill,
  re: new RegExp(`^(?:${[skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ...alts].join('|')})$`, 'i'),
}));

/** Short forms people type that are too ambiguous to search for in postings. */
const TYPED: Record<string, string> = { node: 'node.js', rn: 'react native', postgre: 'postgresql' };

/** Maps a user-typed skill ("ReactJS", "Node", "Postgres") to its canonical name, or a simplified form if unknown. */
export function canonicalSkill(raw: string): string {
  const s = normalize(raw).replace(/[\s,;:!]+$/, '');
  if (TYPED[s]) return TYPED[s];
  return EXACT.find(m => m.re.test(s))?.skill ?? simplify(raw);
}

/** Skills mentioned in a text, as canonical names (each counted once). */
export function extractSkills(text: string): Set<string> {
  const s = normalize(text);
  const found = new Set<string>();
  for (const m of MATCHERS) if (m.re.test(s)) found.add(m.skill);
  return found;
}

/** Does the text mention this skill? Known skills use their aliases; unknown ones match as a whole phrase. */
export function mentionsSkill(text: string, skill: string): boolean {
  const known = BY_NAME.get(skill);
  if (known) return known.re.test(normalize(text));
  const phrase = simplify(skill);
  if (!phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`).test(simplify(text));
}

/** Skills too generic to make a job relevant on their own. */
export const SUPPORTING_SKILLS = new Set([
  'html',
  'css',
  'git',
  'rest api',
  'agile',
  'excel',
  'linux',
  'sql',
  'data structures',
  'unit testing',
  'bootstrap',
  'jquery',
]);
