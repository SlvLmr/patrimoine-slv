// Horizon — une couleur par enveloppe, la même sur toutes les pages.
// Les teintes viennent de ASSET_COLORS (chart-config.js, source unique) ; ce
// module reconnaît l'enveloppe quel que soit le libellé (« PEA ETF »,
// « ETF (PEA) », « Ass. vie », « Assurance Vie », « Bitcoin »…).
import { ASSET_COLORS } from './chart-config.js';

const AUTRES = {
  'Épargne': '#4A9AD4', 'Héritage': '#6B7280', 'Immobilier': '#94591C',
  'Enfants': '#C566A0', 'Comptes': '#5B6470',
};

export function cleEnveloppe(nom) {
  const n = String(nom || '').toLowerCase();
  if (/h[ée]ritage/.test(n)) return 'Héritage';
  if (/immo/.test(n)) return 'Immobilier';
  if (/enfant/.test(n)) return 'Enfants';
  if (/compte/.test(n)) return 'Comptes';
  if (/livret|[ée]pargne/.test(n)) return 'Épargne';
  if (/crypto|bitcoin|btc/.test(n)) return 'Crypto';
  if (/pee|perco/.test(n)) return 'PEE';
  if (/assurance|ass\. ?vie|^av$/.test(n)) return 'Assurance Vie';
  if (/pea/.test(n)) return /action/.test(n) ? 'PEA Actions' : /autre/.test(n) ? 'PEA Autre' : 'PEA ETF';
  if (/cto/.test(n)) return /bb/.test(n) ? 'CTO BB' : 'CTO TR';
  return ASSET_COLORS[nom] ? nom : 'Autre';
}

export function couleurEnveloppe(nom) {
  const cle = cleEnveloppe(nom);
  return AUTRES[cle] || ASSET_COLORS[cle]?.color || '#7C828C';
}
