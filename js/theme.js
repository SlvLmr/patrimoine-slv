// Horizon — apparence Clair / Auto / Sombre (« Noir velours »).
//
// Principe : le mode clair reste la seule version écrite dans le code. Quand le
// mode sombre est actif, cette couche traduit les couleurs À L'AFFICHAGE :
//   1. les règles de custom.css      → règles jumelles, préfixées, dérivées ici ;
//   2. les styles en ligne et le SVG → traduits dès qu'ils entrent dans la page ;
//   3. les graphes (canvas)          → traduits au moment du tracé.
// En mode clair rien de tout cela n'est installé : le rendu ne peut pas changer.
// Les données ne sont jamais lues ni modifiées. Le choix vaut pour l'appareil.
// Une nouvelle couleur écrite ailleurs dans l'app est prise en charge d'office.
// Pour exclure un élément (drapeau, photo…) : attribut data-nuit="non".
(() => {
  const CLE = 'patrimoine-slv-theme';
  const MODES = ['clair', 'auto', 'sombre'];
  const HORS_NUIT = '.f1-monde, .zenith, [data-nuit="non"]'; // univers à part, déjà réglés

  const P = {
    fond: '#0B0B0D', carte: '#17171A', encart: '#1F1F23', survol: '#2B2B31', bord: '#34343C',
    t1: '#F0EEEA', t2: '#A8A8B0', t3: '#8E8E97', or: '#D9BF7C', encre: '#17171A',
    marine: '#9DB9E2', bleu: '#A2B9D8', vert: '#7FC7A2', rouge: '#EF9A9C', cuivre: '#E3A581',
  };
  // Teintes de la charte et des enveloppes : équivalents choisis à la main
  // (enveloppes vérifiées distinctes sur fond sombre, vision daltonienne comprise)
  const FIXE = {
    '#1d5fae': '#5A94E4', '#c08f00': '#BF9320', '#8450bc': '#A678E0', '#0c8f7e': '#1AA38E', '#c0402f': '#DD6049',
    '#4a9ad4': '#4BA6D8', '#7ab035': '#8DB84A', '#94591c': '#B98452', '#c566a0': '#D07FB0', '#5b6470': '#7E8A9A',
    '#b9a05c': P.or, '#8a702e': P.or, '#947a36': P.or, '#7a6224': P.or, '#6b561c': P.or,
    '#1f3a5f': P.marine, '#20324a': P.marine, '#3a567a': P.bleu, '#2f6b4f': P.vert, '#2f8f5b': P.vert,
    '#8f3a44': P.rouge, '#a85a2e': P.cuivre, '#b3541e': P.cuivre, '#8f4a22': P.cuivre,
  };

  // ── couleur : hex/rgb ⇄ OKLCH ─────────────────────────────────────────────
  const hx = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const versHex = (c) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const gam = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  function versLch([r, g, b]) {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
  }
  function deLch(L, C, h) {
    for (let i = 0; i < 14; i++, C *= 0.9) {
      const a = C * Math.cos(h), b = C * Math.sin(h);
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
      const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
      const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      const R = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
      if (R.every(v => v > -0.002 && v < 1.002)) return R.map(gam);
    }
    return [150, 150, 158];
  }
  const melange = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
  const N = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, hx(v)]));

  // ── équivalents de nuit, selon le rôle de la couleur ──────────────────────
  const neutre = (c) => versLch(c)[1] < 0.032;
  function accent(c) {
    const f = FIXE[versHex(c)];
    if (f) return hx(f);
    const [L, C, h] = versLch(c);
    return deLch(Math.max(0.70, Math.min(0.82, L + 0.22)), Math.min(0.14, C * 1.05), h);
  }
  const ROLES = {
    texte(c) {
      if (!neutre(c)) return accent(c);
      const L = versLch(c)[0];
      return L < 0.36 ? N.t1 : L < 0.52 ? melange(N.t1, N.t2, 0.7) : L < 0.66 ? N.t2 : L < 0.84 ? N.t3 : N.t1;
    },
    fond(c, a) {
      const [L, C, h] = versLch(c);
      if (C < 0.02 || (C < 0.03 && L > 0.9)) {
        if (L > 0.975) return N.carte;
        if (L > 0.955) return melange(N.carte, N.encart, 0.5);
        if (L > 0.925) return N.encart;
        if (L > 0.8) return N.survol;
        if (L > 0.6) return a < 0.6 ? N.t3 : melange(N.survol, N.t3, 0.25);
        return L < 0.4 && a > 0.3 ? c : N.t2;
      }
      if (L > 0.85) return a > 0.6 ? melange(N.carte, h > 0.5 && h < 2.2 && C < 0.06 ? N.or : accent(c), 0.13) : accent(c);
      return accent(c);
    },
    bord: (c) => (neutre(c) ? N.bord : accent(c)),
    toile(c, a) {
      if (!neutre(c)) return versLch(c)[0] > 0.85 ? N.survol : accent(c);
      const L = versLch(c)[0];
      if (L > 0.995) return N.t1;                     // blanc pur : texte ou liseré
      if (L < 0.02) return a < 0.95 ? N.survol : N.t1; // noir translucide : infobulle
      if (L > 0.97) return N.carte;
      if (L > 0.9) return N.survol;
      return L < 0.36 ? N.t1 : L < 0.66 ? N.t2 : L < 0.84 ? N.t3 : N.bord;
    },
  };

  // Une couleur déjà traduite ne l'est jamais une seconde fois
  const produites = new Set();
  const cleRgb = (c) => c.map(v => Math.round(v)).join(',');
  const memo = new Map();
  const COULEUR = /#[0-9a-f]{3,8}\b|rgba?\(\s*[\d.]+%?[\s,]+[\d.]+%?[\s,]+[\d.]+%?(?:\s*[,/]\s*[\d.]+%?)?\s*\)/gi;
  function lire(s) {
    if (s[0] === '#') {
      let h = s.slice(1);
      if (h.length < 5) h = [...h].map(x => x + x).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      return [...[0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
    }
    const v = s.slice(s.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    return [v[0], v[1], v[2], v[3] === undefined ? 1 : v[3]];
  }
  function ecrire(c, a) {
    produites.add(cleRgb(c));
    const r = c.map(v => Math.max(0, Math.min(255, Math.round(v))));
    return a >= 0.999 ? versHex(r) : `rgba(${r.join(', ')}, ${+a.toFixed(3)})`;
  }
  function traduire(s, role) {
    const cle = role + s;
    if (memo.has(cle)) return memo.get(cle);
    const v = lire(s);
    let out = s;
    if (v && v[3] > 0 && !produites.has(cleRgb(v.slice(0, 3)))) {
      const c = v.slice(0, 3);
      let a = v[3];
      if (role === 'ombre') out = ecrire([0, 0, 0], Math.min(0.55, a * 3));
      else {
        const n = neutre(c);
        if (role === 'fond' && a < 0.5) a = n ? a : Math.min(0.28, a * 1.35);
        if (role === 'bord' && a < 1) a = n ? Math.min(1, a * 2.2) : Math.min(0.8, a * 1.25);
        if (role === 'toile' && a < 0.3) a = Math.min(0.42, a * (n ? 0.75 : 1.8));
        out = ecrire(ROLES[role](c, v[3]), a);
      }
    }
    memo.set(cle, out);
    return out;
  }
  const enNuit = (valeur, role) => valeur.replace(COULEUR, m => traduire(m, role));

  function roleDe(prop) {
    if (prop === 'color' || prop === '-webkit-text-fill-color' || prop === 'caret-color' || prop.startsWith('text-decoration')) return 'texte';
    if (prop.startsWith('background')) return 'fond';
    if (prop.startsWith('border') || prop.startsWith('outline')) return 'bord';
    if (prop === 'box-shadow') return 'ombre';
    if (prop === 'fill' || prop === 'stroke' || prop === 'stop-color' || prop === 'accent-color') return 'toile';
    return null;
  }
  // Un bloc de déclarations forme un tout : une pastille marine à texte clair
  // devient dorée à texte noir ; un texte posé sur un fond clair devient noir.
  const MARINE = /#1f3a5f\b|#20324a\b|rgba?\(\s*(?:31, ?58, ?95|32, ?50, ?74)\b(?!, ?0?\.[0-4])/i;
  function traduireBloc(decls) {
    const fonds = decls.filter(d => d[0] === 'background' || d[0] === 'background-color' || d[0] === 'background-image').map(d => d[1]).join(' ');
    const aTexte = decls.some(d => d[0] === 'color');
    const pastille = aTexte && MARINE.test(fonds);
    let surClair = pastille;
    if (!surClair && aTexte && fonds) {
      const m = enNuit(fonds, 'fond').match(COULEUR);
      const v = m && lire(m[0]);
      surClair = !!v && v[3] > 0.6 && lum(v) > 0.3;
    }
    return decls.map(([p, v, prio]) => {
      const role = roleDe(p);
      if (!role) return [p, v, prio];
      if (surClair && role === 'texte') return [p, v.replace(COULEUR, () => ecrire(N.encre, 1)), prio];
      if (pastille && (role === 'fond' || role === 'bord')) return [p, v.replace(COULEUR, (m) => (MARINE.test(m) ? ecrire(N.or, 1) : traduire(m, role))), prio];
      if (role === 'ombre' && /(^|\s)0(px)? 0(px)? 0(px)? [\d.]+px/.test(v)) return [p, enNuit(v, 'bord'), prio]; // anneau, pas une ombre
      return [p, enNuit(v.replace(/\bwhite\b/g, '#ffffff'), role), prio];
    });
  }

  // ── 1. règles jumelles de custom.css ──────────────────────────────────────
  const PREFIXE = '[data-theme="dark"]';
  const SAUF = ':not(:is(.f1-monde, .f1-monde *, .zenith, .zenith *))';
  const jumelle = (s) => { // l'exclusion se place avant un éventuel pseudo-élément
    const i = s.indexOf('::');
    return `${PREFIXE} ${i < 0 ? s + SAUF : (s.slice(0, i) || '*') + SAUF + s.slice(i)}`;
  };
  let feuille = null;
  function decouper(selecteur) { // virgules de premier niveau seulement
    const out = []; let prof = 0, deb = 0;
    for (let i = 0; i < selecteur.length; i++) {
      const c = selecteur[i];
      if (c === '(' || c === '[') prof++; else if (c === ')' || c === ']') prof--;
      else if (c === ',' && !prof) { out.push(selecteur.slice(deb, i)); deb = i + 1; }
    }
    return [...out, selecteur.slice(deb)].map(s => s.trim());
  }
  function deriver(regles) {
    let css = '';
    for (const r of regles) {
      if (r.type === CSSRule.MEDIA_RULE) {
        if (/print/.test(r.conditionText || r.media.mediaText)) continue;
        const d = deriver(r.cssRules);
        if (d) css += `@media ${r.conditionText || r.media.mediaText}{${d}}`;
      } else if (r.type === CSSRule.STYLE_RULE) {
        const decls = [];
        for (const p of r.style) if (roleDe(p) && /color|image|shadow|fill|stroke|^background$/.test(p)) {
          const v = r.style.getPropertyValue(p);
          if (v && !(p === 'background-image' && /url\(/.test(v))) decls.push([p, v, r.style.getPropertyPriority(p)]);
        }
        if (!decls.length || /(^|,)\s*(:root|html)\b/.test(r.selectorText)) continue;
        if (r.selectorText.includes('.f1-')) continue; // le Paddock garde ses couleurs
        css += decouper(r.selectorText).map(jumelle).join(',') + '{' + traduireBloc(decls).map(([p, v, i]) => `${p}:${v}${i ? '!important' : ''}`).join(';') + '}';
      }
    }
    return css;
  }
  function installerFeuille() {
    if (feuille) return;
    feuille = document.createElement('style');
    feuille.id = 'nuit-jumelles';
    for (const f of document.styleSheets) {
      if (!/\/custom\.css/.test(f.href || '')) continue;
      try { feuille.textContent += deriver(f.cssRules); } catch (e) { /* feuille illisible : on garde les variables */ }
    }
    document.head.append(feuille);
  }
  // Classes Tailwind à couleur directe : text-[#1D5FAE], bg-[#C08F00]/15…
  const CLASSE = /(?:^|\s)((?:(?:hover|focus|group-hover|sm|md|lg):)?(text|bg|border|accent)-\[(#[0-9a-f]{6})\](?:\/(\d+))?)(?=\s|$)/gi;
  const classesVues = new Set();
  function classesDirectes(txt) {
    for (const [, classe, genre, hex, op] of txt.matchAll(CLASSE)) {
      if (classesVues.has(classe)) continue;
      classesVues.add(classe);
      const [prop, role] = { text: ['color', 'texte'], bg: ['background-color', 'fond'], border: ['border-color', 'bord'], accent: ['accent-color', 'toile'] }[genre.toLowerCase()];
      const c = hx(hex), couleur = op ? `rgba(${c.join(', ')}, ${op / 100})` : hex;
      feuille.append(`${jumelle(`body .${CSS.escape(classe)}${/^(hover|focus):/.test(classe) ? ':' + classe.split(':')[0] : ''}`)}{${prop}:${traduire(couleur, role)}}`);
    }
  }

  // ── 2. styles en ligne et attributs SVG ───────────────────────────────────
  const origines = new WeakMap(); // élément → { attribut: [avant, après] }
  const styles = new Map();
  function traduireStyle(txt, texteBlanc) {
    const cle = texteBlanc ? txt + '\u0000blanc' : txt;
    if (styles.has(cle)) return styles.get(cle);
    const decls = [];
    let prof = 0, q = '', deb = 0;
    for (let i = 0; i <= txt.length; i++) {
      const c = txt[i];
      if (q) { if (c === q) q = ''; continue; }
      if (c === '"' || c === "'") q = c;
      else if (c === '(') prof++; else if (c === ')') prof--;
      else if ((c === ';' && prof <= 0) || i === txt.length) {
        const d = txt.slice(deb, i), k = d.indexOf(':'); deb = i + 1;
        if (k > 0) decls.push([d.slice(0, k).trim(), d.slice(k + 1).trim(), '']);
      }
    }
    // Fond en ligne + classe text-white : le texte blanc doit suivre le nouveau fond
    if (texteBlanc && decls.some(d => d[0].startsWith('background')) && !decls.some(d => d[0] === 'color')) decls.push(['color', '#ffffff', '']);
    const out = traduireBloc(decls).map(([p, v]) => `${p}:${v}`).join(';');
    if (styles.size > 6000) styles.clear();
    styles.set(cle, out);
    return out;
  }
  const ATTRS = ['style', 'fill', 'stroke', 'stop-color'];
  function traiterAttr(el, at) {
    const txt = el.getAttribute(at);
    if (!txt || !/#|rgb|white/i.test(txt)) return;
    const o = origines.get(el) || {};
    if (o[at] && o[at][1] === txt) return;
    const nv = at === 'style' ? traduireStyle(txt, el.classList.contains('text-white')) : enNuit(txt.replace(/^white$/i, '#ffffff'), 'toile');
    if (nv === txt) return;
    o[at] = [txt, nv];
    origines.set(el, o);
    el.setAttribute(at, nv);
  }
  const SELECTION = '[style],[fill],[stroke],[stop-color]';
  function traiterArbre(el) {
    if (el.nodeType !== 1 || el.closest(HORS_NUIT)) return;
    const un = (e) => { for (const at of ATTRS) if (e.hasAttribute(at)) traiterAttr(e, at); };
    un(el);
    const aPart = !!el.querySelector(HORS_NUIT);
    for (const e of el.querySelectorAll(SELECTION)) if (!aPart || !e.closest(HORS_NUIT)) un(e);
    for (const e of [el, ...el.querySelectorAll('[class*="[#"]')]) {
      const c = e.getAttribute('class');
      if (c && c.includes('[#')) classesDirectes(c);
    }
  }
  const observateur = new MutationObserver((liste) => {
    for (const m of liste) {
      if (m.type === 'childList') m.addedNodes.forEach(traiterArbre);
      else if (m.attributeName === 'class') { const c = m.target.getAttribute('class'); if (c && c.includes('[#')) classesDirectes(c); }
      else if (!m.target.closest(HORS_NUIT)) traiterAttr(m.target, m.attributeName);
    }
  });

  // ── 3. graphes : couleurs traduites au tracé ──────────────────────────────
  let actif = false, toilePrete = false;
  function toileEnNuit(cv) { // une toile hors de la page (export, photo) n'est jamais touchée
    if (!actif || !cv || !cv.isConnected) return false;
    if (cv.__nuit === undefined) cv.__nuit = !cv.closest(HORS_NUIT);
    return cv.__nuit;
  }
  function installerToile() {
    if (toilePrete) return;
    toilePrete = true;
    const X = CanvasRenderingContext2D.prototype;
    for (const k of ['fillStyle', 'strokeStyle', 'shadowColor']) {
      const d = Object.getOwnPropertyDescriptor(X, k);
      Object.defineProperty(X, k, { ...d, set(v) { d.set.call(this, typeof v === 'string' && toileEnNuit(this.canvas) ? enNuit(v, 'toile') : v); } });
    }
    for (const k of ['createLinearGradient', 'createRadialGradient']) {
      const f = X[k];
      X[k] = function (...a) { const g = f.apply(this, a); g.__nuit = toileEnNuit(this.canvas); return g; };
    }
    const ajoute = CanvasGradient.prototype.addColorStop;
    CanvasGradient.prototype.addColorStop = function (p, c) { return ajoute.call(this, p, this.__nuit ? enNuit(c, 'toile') : c); };
  }

  // ── bascule ───────────────────────────────────────────────────────────────
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const lireMode = () => { try { const m = localStorage.getItem(CLE); return MODES.includes(m) ? m : 'clair'; } catch (e) { return 'clair'; } };
  let mode = lireMode(), impression = false;

  function appliquer(annoncer) {
    const nuit = !impression && (mode === 'sombre' || (mode === 'auto' && media.matches));
    if (nuit !== actif) {
      actif = nuit;
      const html = document.documentElement;
      if (nuit) {
        html.setAttribute('data-theme', 'dark');
        installerFeuille();
        installerToile();
        if (document.body) traiterArbre(document.body);
        observateur.observe(html, { childList: true, subtree: true, attributes: true, attributeFilter: [...ATTRS, 'class'] });
      } else {
        observateur.disconnect();
        html.removeAttribute('data-theme');
        for (const e of document.querySelectorAll(SELECTION)) {
          const o = origines.get(e);
          if (o) for (const at of ATTRS) if (o[at] && e.getAttribute(at) === o[at][1]) e.setAttribute(at, o[at][0]);
        }
      }
      const barre = document.querySelector('meta[name="theme-color"]');
      if (barre) barre.content = nuit ? P.fond : '#F0EEE9';
      if (annoncer) window.dispatchEvent(new CustomEvent('horizon:theme', { detail: { nuit } }));
    }
    document.querySelectorAll('[data-theme-choix]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeChoix === mode)));
  }
  function choisir(m) {
    mode = MODES.includes(m) ? m : 'clair';
    try { localStorage.setItem(CLE, mode); } catch (e) { /* stockage indisponible : le choix vaut pour la visite */ }
    appliquer(true);
  }
  media.addEventListener('change', () => { if (mode === 'auto') appliquer(true); });
  window.addEventListener('storage', (e) => { if (e.key === CLE) { mode = lireMode(); appliquer(true); } });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-choix]');
    if (b) choisir(b.dataset.themeChoix);
    else if (e.target.closest('[data-theme-suivant]')) choisir(MODES[(MODES.indexOf(mode) + 1) % MODES.length]);
  });
  // Le papier reste clair : on repasse en clair le temps de l'impression
  const pourImprimer = (oui) => {
    if (impression === oui) return;
    impression = oui;
    const avant = actif;
    appliquer(false);
    if (avant !== actif) for (const c of Object.values(window.Chart?.instances || {})) c.update('none');
  };
  window.addEventListener('beforeprint', () => pourImprimer(true));
  window.addEventListener('afterprint', () => pourImprimer(false));
  document.addEventListener('DOMContentLoaded', () => appliquer(false));

  window.HorizonTheme = { get mode() { return mode; }, get nuit() { return actif; }, choisir, traduire: enNuit, palette: P };
  appliquer(false); // avant le premier affichage : pas d'éclair blanc
})();
