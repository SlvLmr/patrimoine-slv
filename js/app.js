import { Store } from './store.js?v=20270101d';
import { isConfigured, loadFirebaseSDK, onAuth, getCurrentUser, logout as firebaseLogout } from './firebase-config.js';
import { destroyAllCharts } from './charts/chart-config.js';
import { renderLoginScreen, mountLoginScreen, renderUserBar } from './components/auth.js';
import * as Tuto from './tuto.js?v=20270101d';
import * as RevenusDepenses from './components/revenus-depenses.js?v=20270101d';
import * as Projection from './components/projection.js?v=20270101d';
import * as SuiviDepenses from './components/suivi-depenses.js?v=20270101d';
import * as Patrimoine from './components/patrimoine.js?v=20270101d';
import * as PerformanceLive from './components/performance-live.js?v=20270101d';
import * as Sentinelle from './components/sentinelle.js?v=20270101d';
import * as Contrats from './components/contrats.js?v=20270101d';
import * as Liberte from './components/liberte.js?v=20270101d';
import * as Conseiller from './components/conseiller.js?v=20270101d';
import * as Compte from './components/compte.js?v=20270101d';
import * as SimulateurFire from './components/simulateur-fire.js?v=20270101d';
import * as SimulateurCredit from './components/simulateur-credit.js?v=20270101d';
import * as SimulateurInterets from './components/simulateur-interets.js?v=20270101d';
import * as SimulateurAuto from './components/simulateur-auto.js?v=20270101d';
import * as SimulateurSalaire from './components/simulateur-salaire.js?v=20270101d';
import * as Hypotheses from './components/hypotheses.js?v=20270101d';
import * as SimulateurSuccession from './components/simulateur-succession.js?v=20270101d';
import * as F1 from './components/f1.js?v=20270101d';
import { saveToDrive, loadFromDrive, listDriveFiles, isGdriveConfigured, setClientId } from './gdrive.js?v=20270101d';
import { showToast, promptModal, confirmModal } from './utils.js?v=20270101d';
import * as Zenith from './zenith/zenith.js?v=z4';

// Auto-configure Google Drive Client ID
setClientId('594473713679-k6olf2a2ig455b7b6ilpjgq9anoircao.apps.googleusercontent.com');


const store = Store.init();

const routes = {
  'revenus-depenses': RevenusDepenses,
  'suivi-depenses': SuiviDepenses,
  contrats: Contrats,
  patrimoine: Patrimoine,
  'performance-live': PerformanceLive,
  projection: Projection,
  sentinelle: Sentinelle,
  compte: Compte,
  'simulateur-fire': SimulateurFire,
  'simulateur-credit': SimulateurCredit,
  'simulateur-interets': SimulateurInterets,
  'simulateur-auto': SimulateurAuto,
  'simulateur-salaire': SimulateurSalaire,
  hypotheses: Hypotheses,
  liberte: Liberte,
  conseiller: Conseiller,
  'simulateur-succession': SimulateurSuccession,
  f1: F1,
  zenith: Zenith,
};

const navItems = [
  { id: '_title_compte', sectionTitle: 'Compte' },
  { id: 'compte', label: '_profile_', icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z', isProfile: true },
  { id: 'conseiller', label: 'Conseiller Horizon', icon: 'M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z' },
  { id: '_title_quotidien', sectionTitle: 'Quotidien' },
  { id: 'suivi-depenses', label: 'Vie quotidienne', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' },
  { id: 'revenus-depenses', label: 'Flux mensuels', icon: 'M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z' },
  { id: 'contrats', label: 'Contrats & garanties', icon: 'M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z' },
  { id: '_title_investissement', sectionTitle: 'Investissement' },
  { id: 'performance-live', label: 'Performance', icon: 'M22 12h-4l-3 9L9 3l-3 9H2' },
  { id: 'patrimoine', label: 'Patrimoine', icon: 'M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z' },
  { id: 'projection', label: 'Projection', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
  { id: '_title_demain', sectionTitle: 'Demain' },
  { id: 'hypotheses', label: 'Transmission', icon: 'M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7' },
  { id: 'liberte', label: 'Liberté financière', icon: 'M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z' },
  { id: '_title_outils', sectionTitle: 'Outils', collapsible: true },
  { id: 'simulateur-interets', label: 'Intérêts composés', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6', outilsGroup: true },
  { id: 'simulateur-succession', label: 'Cap Succession', icon: 'M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z', outilsGroup: true },
  { id: 'simulateur-fire', label: 'Simulateur FIRE', icon: 'M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z', outilsGroup: true },
  { id: 'simulateur-credit', label: 'Crédit immobilier', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1m-2 0h2', outilsGroup: true },
  { id: 'simulateur-auto', label: 'Crédit voiture', icon: 'M5 17a2 2 0 104 0 2 2 0 00-4 0zm10 0a2 2 0 104 0 2 2 0 00-4 0zM3 9l2-5h14l2 5M3 9h18v6a1 1 0 01-1 1h-1a3 3 0 00-6 0H11a3 3 0 00-6 0H4a1 1 0 01-1-1V9z', outilsGroup: true },
  { id: 'simulateur-salaire', label: 'Salaire brut/net', icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z', outilsGroup: true },
];

let appStarted = false;
let _currentHash = '';
const SIMULATOR_PAGES = new Set([
  'simulateur-fire', 'simulateur-credit', 'simulateur-interets',
  'simulateur-auto', 'simulateur-salaire', 'simulateur-succession'
]);

const SIM_LABELS = {
  'simulateur-fire': 'FIRE',
  'simulateur-credit': 'Crédit immobilier',
  'simulateur-interets': 'Intérêts composés',
  'simulateur-auto': 'Crédit voiture',
  'simulateur-salaire': 'Salaire brut/net',
  'simulateur-succession': 'Cap Succession'
};

const SIM_SAVE_KEYS = {
  'simulateur-fire': 'sim-fire-saves',
  'simulateur-credit': 'sim-credit-saves',
  'simulateur-interets': 'sim-interets-saves',
  'simulateur-auto': 'sim-auto-saves',
  'simulateur-salaire': null, // no named saves
  'simulateur-succession': 'sim-succession-saves'
};

function showSimLeaveModal(fromPage, onContinue) {
  const existing = document.getElementById('sim-leave-modal');
  if (existing) existing.remove();

  const label = SIM_LABELS[fromPage] || 'Simulateur';
  const storageKey = SIM_SAVE_KEYS[fromPage];
  const canSave = !!storageKey;

  const modal = document.createElement('div');
  modal.id = 'sim-leave-modal';
  modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
  modal.style.background = 'rgba(0,0,0,0.6)';
  modal.style.backdropFilter = 'blur(4px)';
  modal.style.animation = 'fadeIn 0.15s ease-out';
  modal.innerHTML = `
    <div class="card-dark rounded-2xl p-6 max-w-sm w-full border border-dark-400/30" style="animation: slideUp 0.2s ease-out">
      <div class="flex items-center gap-3 mb-4">
        <div class="w-10 h-10 rounded-xl bg-accent-green/10 flex items-center justify-center flex-shrink-0">
          <svg class="w-5 h-5 text-accent-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"/>
          </svg>
        </div>
        <div>
          <h3 class="text-base font-semibold text-gray-100">Quitter ${label} ?</h3>
          <p class="text-xs text-gray-500 mt-0.5">Vos paramètres sont conservés automatiquement.</p>
        </div>
      </div>
      ${canSave ? `
      <p class="text-sm text-gray-400 mb-4">Souhaitez-vous sauvegarder votre simulation avant de quitter la page ?</p>
      <div class="flex gap-2 mb-4">
        <input id="sim-leave-name" type="text" class="input-field flex-1 text-sm" placeholder="Nom du scénario…" />
        <button id="sim-leave-save" class="px-3 py-1.5 text-xs font-medium rounded-lg bg-accent-green/15 text-accent-green hover:bg-accent-green/25 transition whitespace-nowrap">Sauvegarder</button>
      </div>
      ` : ''}
      <div class="flex gap-2 justify-end">
        <button id="sim-leave-cancel" class="px-4 py-2 text-sm font-medium rounded-lg bg-dark-600 text-gray-300 hover:bg-dark-500 transition">Rester</button>
        <button id="sim-leave-go" class="px-4 py-2 text-sm font-medium rounded-lg bg-accent-green/15 text-accent-green hover:bg-accent-green/25 transition">Quitter</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  // Focus name input if present
  const nameInput = document.getElementById('sim-leave-name');
  nameInput?.focus();

  // Save scenario then leave
  document.getElementById('sim-leave-save')?.addEventListener('click', () => {
    const name = nameInput?.value?.trim();
    if (!name) { nameInput?.classList.add('ring-2', 'ring-accent-red/50'); return; }
    try {
      const saves = JSON.parse(localStorage.getItem(storageKey)) || [];
      // Get current inputs from the simulator's getInputs
      const component = routes[fromPage];
      if (component?.getInputs) {
        saves.push({ name, date: new Date().toISOString(), inputs: component.getInputs() });
      } else {
        // Fallback: collect all inputs from the page
        const inputs = {};
        document.querySelectorAll('#app-content input[type="number"], #app-content input[type="range"], #app-content select').forEach(el => {
          if (el.id) inputs[el.id] = el.value;
        });
        saves.push({ name, date: new Date().toISOString(), inputs });
      }
      localStorage.setItem(storageKey, JSON.stringify(saves));
    } catch (e) { console.error('Save error:', e); }
    modal.remove();
    onContinue();
  });

  // Enter key in name input = save
  nameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('sim-leave-save')?.click();
  });

  // Just leave
  document.getElementById('sim-leave-go').addEventListener('click', () => { modal.remove(); onContinue(); });

  // Stay
  document.getElementById('sim-leave-cancel').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
}

function navigate(page) {
  // Close mobile sidebar on navigation
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  if (sidebar && !sidebar.classList.contains('-translate-x-full') && window.innerWidth < 1024) {
    sidebar.classList.add('-translate-x-full');
    overlay?.classList.add('hidden');
  }

  const current = window.location.hash.slice(1);

  // Show save prompt when leaving a simulator page
  if (SIMULATOR_PAGES.has(current) && page !== current) {
    showSimLeaveModal(current, () => {
      if (page && page === current) renderPage();
      else window.location.hash = page;
    });
    return;
  }

  if (page && page === current) {
    // Same page — re-render directly
    renderPage();
  } else {
    window.location.hash = page;
  }
}

function renderPage() {
  destroyAllCharts();

  let hash = window.location.hash.slice(1) || 'suivi-depenses';
  const _prevHash = _currentHash;
  _currentHash = hash;
  // Redirect legacy routes
  if (hash === 'actifs' || hash === 'passifs' || hash === 'heritage') { hash = 'projection'; window.location.hash = 'projection'; return; }
  if (hash === 'dashboard') { hash = 'revenus-depenses'; window.location.hash = 'revenus-depenses'; return; }
  if (hash === 'portefeuille-live' || hash === 'repartition') { hash = 'patrimoine'; window.location.hash = 'patrimoine'; return; }
  if (hash === 'enfants' || hash === 'fiscalite' || hash === 'objectifs' || hash === 'strategie') { hash = 'projection'; window.location.hash = 'projection'; return; }
  if (hash === 'projection-enfants') { hash = 'projection'; window.location.hash = 'projection'; store.set('_projTab', 'child-0'); return; }
  const component = routes[hash] || routes['suivi-depenses'];
  const contentEl = document.getElementById('app-content');

  contentEl.innerHTML = component.render(store);
  component.mount(store, navigate);
  Tuto.monter(hash, store, navigate);
  if (_prevHash !== hash) window.scrollTo(0, 0);

  // Update active nav
  document.querySelectorAll('[data-nav]').forEach(el => {
    const isActive = el.dataset.nav === hash;
    el.classList.toggle('bg-dark-600', isActive);
    el.classList.toggle('text-accent-green', isActive);
    el.classList.toggle('font-semibold', isActive);
    el.classList.toggle('text-gray-300', !isActive);
  });

  // Close mobile menu
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  if (sidebar) sidebar.classList.add('-translate-x-full', 'lg:translate-x-0');
  if (overlay) overlay.classList.add('hidden');

  // Update profile display
  updateProfileDisplay();

  // Update profile name in nav
  const profileNavLabel = document.querySelector('.nav-profile-name');
  if (profileNavLabel) profileNavLabel.textContent = getProfileDisplayName();

  // Update user bar
  updateUserBar();

  // Favicon par univers : damier néon dans le Paddock F1, « H » Horizon partout ailleurs
  const iconLink = document.querySelector('link[rel="icon"]');
  if (iconLink) {
    if (!iconLink.dataset.horizonHref) iconLink.dataset.horizonHref = iconLink.href;
    iconLink.href = hash === 'f1' ? F1.F1_FAVICON : hash === 'zenith' ? Zenith.ZENITH_FAVICON : iconLink.dataset.horizonHref;
  }
}


function getProfileDisplayName() {
  const state = store.getAll();
  const info = state.userInfo || {};
  const prenom = (info.prenom || '').trim();
  const nom = (info.nom || '').trim();
  if (prenom || nom) return [prenom, nom].filter(Boolean).join(' ');
  return 'Mon profil';
}

// Build sidebar navigation
function initNav() {
  const nav = document.getElementById('nav-links');
  let inOutilsGroup = false;
  nav.innerHTML = navItems.map(item => {
    if (item.sectionTitle) {
      if (item.collapsible) {
        inOutilsGroup = true;
        return `<div class="mt-3 mb-0.5 mx-3">
          <button id="outils-toggle" class="flex items-center gap-1.5 w-full text-left">
            <span class="section-title text-[10px] uppercase tracking-widest font-semibold text-gray-600">${item.sectionTitle}</span>
            <svg id="outils-chevron" class="w-3 h-3 text-gray-600 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </button>
        </div>
        <div id="outils-items" class="hidden">`;
      }
      inOutilsGroup = false;
      return `<div class="section-title-wrap mt-3 mb-0.5 mx-3"><span class="section-title text-[10px] uppercase tracking-widest font-semibold text-gray-600">${item.sectionTitle}</span></div>`;
    }
    if (item.separator) {
      return `<div class="my-1.5 mx-3 h-px bg-gradient-to-r from-transparent via-dark-300/50 to-transparent"></div>`;
    }
    const label = item.isProfile ? getProfileDisplayName() : item.label;
    return `
    <a href="#${item.id}" data-nav="${item.id}"
      class="flex items-center gap-3 px-4 py-1.5 rounded-xl text-sm hover:bg-dark-600 hover:text-accent-green transition-colors text-gray-300">
      <svg class="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="${item.icon}"/>
      </svg>
      <span class="nav-label${item.isProfile ? ' nav-profile-name' : ''}">${label}</span>
      ${item.live ? '<span class="live-dot"></span>' : ''}
    </a>`;
  }).join('') + (inOutilsGroup ? '</div>' : '');

  // Paddock F1 : tout en bas de la barre laterale, sous le bloc utilisateur
  document.getElementById('sidebar')?.querySelector('a[data-nav="f1"]')?.remove();
  document.getElementById('user-bar')?.insertAdjacentHTML('afterend', `
    <a href="#f1" data-nav="f1" title="Paddock F1"
      class="mb-1 flex items-center gap-2.5 px-4 py-1.5 text-[11px] transition-all text-gray-700 opacity-50 hover:opacity-100 hover:text-pink-400">
      <svg class="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 21V4m0 0c3-2 6 2 9 0s6-2 9 0v9c-3 2-6-2-9 0s-6 2-9 0"/>
      </svg>
      <span class="nav-label">Paddock F1</span>
    </a>`);

  // Intercept nav links so they go through navigate() (needed for sim leave prompt)
  document.querySelectorAll('[data-nav]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(el.dataset.nav);
    });
  });

  // Outils toggle
  document.getElementById('outils-toggle')?.addEventListener('click', () => {
    const items = document.getElementById('outils-items');
    const chevron = document.getElementById('outils-chevron');
    if (items) {
      items.classList.toggle('hidden');
      chevron?.classList.toggle('rotate-180', !items.classList.contains('hidden'));
    }
  });
}

// Profile switcher
function updateProfileDisplay() {
  const el = document.getElementById('profile-name');
  if (el) {
    const profile = store.getActiveProfile();
    el.textContent = profile?.name || 'Mon patrimoine';
  }
}

// User bar (connected user info + logout)
function updateUserBar() {
  const container = document.getElementById('user-bar');
  if (!container) return;
  const user = getCurrentUser();
  if (user) {
    container.innerHTML = renderUserBar(user);
    container.style.cursor = 'pointer';
    container.addEventListener('click', () => navigate('compte'));
    // Show last sync time
    updateSyncStatus();
  } else {
    // Show login button (works whether Firebase is configured or not — setup flow handles unconfigured state)
    container.innerHTML = `
      <button id="btn-login-sidebar" class="w-full flex items-center gap-2 px-4 py-2 text-sm text-accent-blue hover:bg-dark-600 rounded-lg transition">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"/>
        </svg>
        Se connecter
      </button>
    `;
    container.querySelector('#btn-login-sidebar')?.addEventListener('click', () => {
      showLoginScreen();
    });
  }
}

function updateSyncStatus(msg) {
  const el = document.getElementById('cloud-sync-status');
  if (!el) return;
  if (msg) {
    el.textContent = msg;
    return;
  }
  const { pending, failed } = store.getSyncStatus();
  if (failed) {
    el.innerHTML = `<svg class="w-3 h-3 text-red-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg><span class="text-red-400 cursor-pointer" id="retry-sync-btn">Pas à jour — Réessayer</span>`;
    el.querySelector('#retry-sync-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      el.innerHTML = `<span class="text-yellow-400 text-xs">Synchronisation...</span>`;
      const ok = await store.forceSyncToCloud();
      if (ok) {
        updateSyncStatus();
        renderPage();
      } else {
        updateSyncStatus();
      }
    });
    return;
  }
  if (pending > 0) {
    el.innerHTML = `<svg class="w-3 h-3 text-yellow-400 flex-shrink-0 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z"/></svg><span class="text-yellow-400">Sauvegarde...</span>`;
    return;
  }
  const lastSync = localStorage.getItem('patrimoine-slv-last-sync');
  if (lastSync) {
    const time = new Date(lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    el.innerHTML = `<svg class="w-3 h-3 text-accent-green/60 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z"/></svg><span class="text-accent-green/60">Synchronisé</span><span class="text-gray-600">— ${time}</span>`;
  }
}

function initProfileSwitcher() {
  const container = document.getElementById('profile-switcher');
  if (!container) return;

  // Click on dropdown arrow → open dropdown
  document.getElementById('profile-dropdown-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const existing = document.getElementById('profile-dropdown');
    if (existing) { existing.remove(); return; }

    const profiles = store.getProfiles();
    const active = store.getActiveProfile();

    const dropdown = document.createElement('div');
    dropdown.id = 'profile-dropdown';
    dropdown.className = 'absolute left-0 right-0 bottom-full mb-1 bg-dark-700 border border-dark-400 rounded-xl shadow-2xl z-50 overflow-hidden';
    dropdown.innerHTML = `
      <div class="max-h-48 overflow-y-auto">
        ${profiles.map(p => `
          <div class="flex items-center hover:bg-dark-600 transition group/prof">
            <button data-switch-profile="${p.id}"
              class="flex-1 text-left px-4 py-2.5 text-sm flex items-center justify-between ${p.id === active.id ? 'text-accent-green' : 'text-gray-300'}">
              <span>${p.name}</span>
              ${p.id === active.id ? '<span class="w-2 h-2 rounded-full bg-accent-green"></span>' : ''}
            </button>
            <button data-rename-profile="${p.id}" class="opacity-0 group-hover/prof:opacity-100 text-gray-500 hover:text-gray-300 px-1.5 py-2 transition" title="Renommer">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
            </button>
            ${profiles.length > 1 ? `<button data-delete-profile="${p.id}" class="opacity-0 group-hover/prof:opacity-100 text-red-400/60 hover:text-red-400 px-1.5 py-2 transition" title="Supprimer">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </button>` : ''}
          </div>
        `).join('')}
        <button id="btn-new-profile" class="w-full text-left px-4 py-2 text-sm text-accent-blue hover:bg-dark-600 transition flex items-center gap-2">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"/>
          </svg>
          Nouveau profil
        </button>
      </div>
      <div class="border-t border-dark-400 space-y-0">
        <button id="dd-export" class="w-full text-left px-4 py-2.5 text-sm text-gray-400 hover:text-gray-200 hover:bg-dark-600 transition flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
          </svg>
          Exporter vers Drive
        </button>
        <button id="dd-import-drive" class="w-full text-left px-4 py-2.5 text-sm text-gray-400 hover:text-gray-200 hover:bg-dark-600 transition flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/>
          </svg>
          Importer depuis Drive
        </button>
      </div>
      <div class="border-t border-dark-400 space-y-0">
        <button id="dd-export-file" class="w-full text-left px-4 py-2.5 text-sm text-gray-400 hover:text-gray-200 hover:bg-dark-600 transition flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
          </svg>
          Exporter (fichier)
        </button>
        <button id="dd-import" class="w-full text-left px-4 py-2.5 text-sm text-gray-400 hover:text-gray-200 hover:bg-dark-600 transition flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m4-8l-4-4m0 0L8 8m4-4v12"/>
          </svg>
          Importer (fichier)
        </button>
        <button id="dd-logout" class="w-full text-left px-4 py-2.5 text-sm text-gray-400 hover:text-gray-200 hover:bg-dark-600 transition flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/>
          </svg>
          Déconnexion
        </button>
      </div>
      <div class="border-t border-dark-400">
        <button id="dd-reset" class="w-full text-left px-4 py-2.5 text-sm text-red-400/70 hover:text-red-400 hover:bg-red-500/10 transition flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
          </svg>
          Réinitialiser
        </button>
      </div>
    `;

    container.appendChild(dropdown);

    // Switch profile
    dropdown.querySelectorAll('[data-switch-profile]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.switchProfile;
        if (store.switchProfile(id)) {
          dropdown.remove();
          renderPage();
        }
      });
    });

    // Delete profile
    dropdown.querySelectorAll('[data-delete-profile]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.deleteProfile;
        const prof = profiles.find(p => p.id === id);
        dropdown.remove();
        showConfirmModal({
          title: 'Supprimer le profil',
          message: `Le profil « ${prof?.name} » et toutes ses données seront supprimés définitivement.`,
          icon: 'danger',
          confirmLabel: 'Supprimer',
          confirmClass: 'bg-red-500 hover:bg-red-600',
          onConfirm: () => { if (store.deleteProfile(id)) renderPage(); }
        });
      });
    });

    // Rename profile
    dropdown.querySelectorAll('[data-rename-profile]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.renameProfile;
        const prof = profiles.find(p => p.id === id);
        dropdown.remove();
        promptModal('Renommer le profil', prof?.name || '', (newName) => {
          store.renameProfile(id, newName);
          updateProfileDisplay();
          renderPage();
        });
      });
    });

    // New profile
    dropdown.querySelector('#btn-new-profile')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dropdown.remove();
      promptModal('Nom du nouveau profil', '', (name) => {
        const id = store.createProfile(name);
        store.switchProfile(id);
        renderPage();
      });
    });

    // Export to Drive
    dropdown.querySelector('#dd-export')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dropdown.remove();
      exportToDrive();
    });

    // Import from Drive
    dropdown.querySelector('#dd-import-drive')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dropdown.remove();
      importFromDrive();
    });

    // Export to file (manual download)
    dropdown.querySelector('#dd-export-file')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dropdown.remove();
      exportToFile();
    });

    // Import from file (manual upload)
    dropdown.querySelector('#dd-import')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dropdown.remove();
      importFromFile();
    });

    // Reset
    dropdown.querySelector('#dd-reset')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const profile = store.getActiveProfile();
      dropdown.remove();
      showConfirmModal({
        title: 'Réinitialiser le profil',
        message: `Toutes les données du profil « ${profile.name} » seront supprimées. Cette action est irréversible.`,
        icon: 'danger',
        confirmLabel: 'Réinitialiser',
        confirmClass: 'bg-red-500 hover:bg-red-600',
        onConfirm: () => { store.reset(); renderPage(); }
      });
    });

    // Logout
    dropdown.querySelector('#dd-logout')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dropdown.remove();
      showConfirmModal({
        title: 'Se déconnecter',
        message: 'Tes données locales seront conservées.',
        icon: 'info',
        confirmLabel: 'Déconnexion',
        confirmClass: 'bg-dark-500 hover:bg-dark-400',
        onConfirm: async () => { await firebaseLogout(); window.location.reload(); }
      });
    });

    // Close on outside click
    setTimeout(() => {
      const closeHandler = (ev) => {
        if (!dropdown.contains(ev.target) && !container.contains(ev.target)) {
          dropdown.remove();
          document.removeEventListener('click', closeHandler);
        }
      };
      document.addEventListener('click', closeHandler);
    }, 10);
  });
}

// Initialize app title
function initLogo() {
  const logoContainer = document.getElementById('sidebar-logo');
  if (logoContainer) {
    logoContainer.innerHTML = `
      <div class="logo-horizon" style="cursor:pointer">
        <h1 class="logo-horizon-nom">Hor<span class="logo-i">i</span>zon</h1>
        <svg class="logo-horizon-trait" viewBox="0 0 140 12" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="lgtr1" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#B9A05C" stop-opacity="0"/><stop offset="30%" stop-color="#B9A05C"/><stop offset="70%" stop-color="#B9A05C"/><stop offset="100%" stop-color="#B9A05C" stop-opacity="0"/></linearGradient>
          </defs>
          <rect x="2" y="8.6" width="136" height="1" rx="0.5" fill="url(#lgtr1)"/>
        </svg>
      </div>
      <span style="font-family:'Fraunces',Georgia,serif;cursor:pointer" class="logo-icon hidden text-2xl font-bold">H</span>
    `;
    logoContainer.style.cursor = 'pointer';
    logoContainer.setAttribute('role', 'button');
    logoContainer.setAttribute('tabindex', '0');
    logoContainer.setAttribute('aria-haspopup', 'menu');
    logoContainer.setAttribute('aria-label', 'Horizon : changer d\'univers');
    logoContainer.addEventListener('click', () => ouvrirBasculeUnivers(logoContainer));
    logoContainer.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrirBasculeUnivers(logoContainer); } });
  }
  // Mobile
  const mobileLogo = document.getElementById('mobile-logo');
  if (mobileLogo) {
    mobileLogo.innerHTML = `
      <div class="logo-horizon logo-horizon-sm" style="cursor:pointer">
        <span class="logo-horizon-nom">Hor<span class="logo-i">i</span>zon</span>
        <svg class="logo-horizon-trait" viewBox="0 0 140 12" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="lgtr2" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#947A36" stop-opacity="0"/><stop offset="30%" stop-color="#947A36"/><stop offset="70%" stop-color="#947A36"/><stop offset="100%" stop-color="#947A36" stop-opacity="0"/></linearGradient>
          </defs>
          <rect x="2" y="8.6" width="136" height="1" rx="0.5" fill="url(#lgtr2)"/>
        </svg>
      </div>
    `;
    mobileLogo.setAttribute('role', 'button');
    mobileLogo.setAttribute('tabindex', '0');
    mobileLogo.setAttribute('aria-haspopup', 'menu');
    mobileLogo.setAttribute('aria-label', 'Horizon : changer d\'univers');
    mobileLogo.addEventListener('click', () => ouvrirBasculeUnivers(mobileLogo));
    mobileLogo.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrirBasculeUnivers(mobileLogo); } });
  }
}

// Bascule d'univers : toucher le logo propose Horizon ou Zénith
function ouvrirBasculeUnivers(ancre) {
  const existant = document.getElementById('bascule-univers');
  if (existant) { existant.remove(); return; }
  const actuel = (window.location.hash || '').replace('#', '') === 'zenith' ? 'zenith' : 'horizon';
  const r = ancre.getBoundingClientRect();
  const menu = document.createElement('div');
  menu.id = 'bascule-univers';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Changer d\'univers');
  const gauche = Math.min(Math.max(8, r.left + r.width / 2 - 130), window.innerWidth - 268);
  menu.style.cssText = `position:fixed;top:${Math.round(r.bottom + 6)}px;left:${Math.round(gauche)}px;width:260px;z-index:70;background:#fff;border:1px solid rgba(31,36,43,.12);border-radius:16px;box-shadow:0 14px 36px rgba(31,36,43,.2);padding:6px;font-family:Inter,system-ui,sans-serif;color:#1F242B`;
  const coche = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
  const item = (id, logo, sous) => `<button type="button" role="menuitemradio" aria-checked="${actuel === id}" data-univers="${id}"
    style="display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:8px 12px;border:0;border-radius:12px;background:${actuel === id ? '#F4F1E8' : 'transparent'};cursor:pointer;text-align:left;color:inherit;font:inherit">
    <span style="flex:1;display:flex;flex-direction:column;gap:1px">${logo}<span style="font-size:12.5px;color:#5B6169">${sous}</span></span>
    <span style="color:#947A36;opacity:${actuel === id ? 1 : 0}">${coche}</span></button>`;
  const nom = (txt, couleur, iCouleur) => `<span style="font-family:'Fraunces',Georgia,serif;font-weight:600;font-size:19px;letter-spacing:.025em;color:${couleur}">${txt.replace('i', `<span style="font-style:italic;color:${iCouleur};padding:0 .07em 0 .02em">i</span>`)}</span>`;
  menu.innerHTML = item('horizon', nom('Horizon', '#1F242B', '#B3541E'), 'Finances et patrimoine')
    + item('zenith', nom('Zénith', '#2F5D50', '#9A4F22'), 'Repas, poids, sport');
  document.body.appendChild(menu);
  const fermer = () => { menu.remove(); document.removeEventListener('pointerdown', dehors, true); document.removeEventListener('keydown', clavier, true); };
  const dehors = (e) => { if (!menu.contains(e.target) && !ancre.contains(e.target)) fermer(); };
  const clavier = (e) => {
    const items = [...menu.querySelectorAll('[data-univers]')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); fermer(); ancre.focus?.(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
  };
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-univers]');
    if (!b) return;
    fermer();
    // Horizon ramène toujours à l'accueil (comme l'ancien clic sur le logo)
    if (b.dataset.univers === 'zenith') { if (actuel !== 'zenith') navigate('zenith'); }
    else navigate('suivi-depenses');
  });
  setTimeout(() => { document.addEventListener('pointerdown', dehors, true); document.addEventListener('keydown', clavier, true); }, 0);
  menu.querySelector('[aria-checked="false"]')?.focus();
}

// Mobile menu toggle
function initMobileMenu() {
  const toggle = document.getElementById('menu-toggle');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');

  toggle?.addEventListener('click', () => {
    sidebar.classList.toggle('-translate-x-full');
    overlay.classList.toggle('hidden');
  });

  overlay?.addEventListener('click', () => {
    sidebar.classList.add('-translate-x-full');
    overlay.classList.add('hidden');
  });
}

// Sidebar collapse toggle
function initSidebarCollapse() {
  const btn = document.getElementById('sidebar-collapse-btn');
  const sidebar = document.getElementById('sidebar');
  const mainContent = document.getElementById('main-content');
  if (!btn || !sidebar) return;

  const applySidebarState = (collapsed) => {
    if (collapsed) {
      sidebar.classList.add('sidebar-collapsed');
      sidebar.classList.remove('w-64');
      if (mainContent) {
        mainContent.classList.remove('lg:ml-64');
        mainContent.classList.add('lg:ml-16');
      }
    } else {
      sidebar.classList.remove('sidebar-collapsed');
      sidebar.classList.add('w-64');
      if (mainContent) {
        mainContent.classList.remove('lg:ml-16');
        mainContent.classList.add('lg:ml-64');
      }
    }
  };

  // Restore collapsed state from localStorage
  const isCollapsed = localStorage.getItem('sidebar-collapsed') === 'true';
  if (isCollapsed) applySidebarState(true);

  btn.addEventListener('click', () => {
    const willCollapse = !sidebar.classList.contains('sidebar-collapsed');
    applySidebarState(willCollapse);
    localStorage.setItem('sidebar-collapsed', willCollapse);
  });
}


// --- Save/Import choice modals ---

function createChoiceModal(html) {
  const existing = document.getElementById('choice-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'choice-modal';
  modal.className = 'fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4';
  modal.innerHTML = `<div class="bg-dark-700 rounded-2xl shadow-2xl w-full max-w-md border border-dark-400/50 overflow-hidden">${html}</div>`;
  document.body.appendChild(modal);
  return modal;
}

function closeChoiceModal() {
  document.getElementById('choice-modal')?.remove();
}

function showConfirmModal({ title, message, icon, confirmLabel = 'Confirmer', confirmClass = 'bg-red-500 hover:bg-red-600', onConfirm }) {
  const modal = createChoiceModal(`
    <div class="p-6 text-center">
      <div class="mx-auto w-14 h-14 rounded-full ${icon === 'danger' ? 'bg-red-500/15' : 'bg-accent-green/15'} flex items-center justify-center mb-4">
        ${icon === 'danger' ? `<svg class="w-7 h-7 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>`
        : `<svg class="w-7 h-7 text-accent-green" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M5 13l4 4L19 7"/></svg>`}
      </div>
      <h3 class="text-lg font-semibold text-gray-100 mb-2">${title}</h3>
      <p class="text-sm text-gray-400 mb-6">${message}</p>
      <div class="flex gap-3">
        <button id="confirm-cancel" class="flex-1 px-4 py-2.5 text-sm text-gray-400 hover:text-gray-200 bg-dark-600 hover:bg-dark-500 rounded-xl transition font-medium">Annuler</button>
        <button id="confirm-ok" class="flex-1 px-4 py-2.5 text-sm text-white ${confirmClass} rounded-xl transition font-medium">${confirmLabel}</button>
      </div>
    </div>
  `);
  modal.querySelector('#confirm-cancel')?.addEventListener('click', closeChoiceModal);
  modal.querySelector('#confirm-ok')?.addEventListener('click', () => {
    closeChoiceModal();
    onConfirm();
  });
  // Close on backdrop click
  modal.addEventListener('click', (e) => { if (e.target === modal) closeChoiceModal(); });
}

function driveErrMsg(err) {
  if (err?.message) return err.message;
  if (err?.result?.error?.message) return err.result.error.message;
  if (typeof err === 'string') return err;
  return JSON.stringify(err);
}

// --- Export to Google Drive ---
async function exportToDrive() {
  const data = store.exportData();
  const profile = store.getActiveProfile();
  const filename = `patrimoine-${profile.name.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.json`;

  try {
    showToast('Export vers Google Drive en cours...', 'info', 3000);
    await saveToDrive(data, filename);
    showToast('Exporté sur Google Drive ✓', 'success', 4000);
  } catch (err) {
    console.error('Google Drive export error:', err);
    showToast('Erreur Drive : ' + driveErrMsg(err), 'error', 6000);
  }
}

// --- Import from Google Drive ---
async function importFromDrive() {
  try {
    showToast('Chargement des fichiers Drive...', 'info', 3000);
    const files = await listDriveFiles();
    if (!files || files.length === 0) {
      showToast('Aucun fichier trouvé sur Google Drive.', 'info', 4000);
      return;
    }
    // Show a picker modal with Drive files
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm';
    modal.innerHTML = `
      <div class="bg-dark-800 rounded-2xl border border-dark-400/30 shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <div class="px-5 py-4 border-b border-dark-400/20 flex items-center justify-between">
          <h3 class="text-sm font-semibold text-gray-200">Importer depuis Google Drive</h3>
          <button id="drive-pick-close" class="p-1 rounded hover:bg-dark-600 text-gray-500 hover:text-gray-300 transition">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="p-4 max-h-64 overflow-y-auto space-y-1">
          ${files.map(f => `
            <button data-drive-file-id="${f.id}" class="w-full text-left px-3 py-2.5 rounded-lg hover:bg-dark-600 transition flex items-center gap-3 group">
              <svg class="w-4 h-4 text-accent-blue flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
              </svg>
              <div class="flex-1 min-w-0">
                <div class="text-xs text-gray-300 truncate">${f.name}</div>
                <div class="text-[10px] text-gray-600">${new Date(f.modifiedTime).toLocaleDateString('fr-FR')} — ${f.size ? Math.round(Number(f.size) / 1024) + ' Ko' : ''}</div>
              </div>
            </button>
          `).join('')}
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const closeModal = () => modal.remove();
    modal.querySelector('#drive-pick-close').addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    modal.querySelectorAll('[data-drive-file-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const fileId = btn.dataset.driveFileId;
        closeModal();
        try {
          showToast('Importation depuis Drive...', 'info', 3000);
          const content = await loadFromDrive(fileId);
          if (store.importData(content)) {
            showToast('Données importées depuis Drive ✓', 'success', 4000);
            renderPage();
          } else {
            showToast('Erreur : fichier invalide.', 'error', 5000);
          }
        } catch (err) {
          console.error('Drive import error:', err);
          showToast('Erreur Drive : ' + driveErrMsg(err), 'error', 6000);
        }
      });
    });
  } catch (err) {
    console.error('Drive list error:', err);
    showToast('Erreur Drive : ' + driveErrMsg(err), 'error', 6000);
  }
}

// --- Export to local file (manual download) ---
function exportToFile() {
  const data = store.exportData();
  const profile = store.getActiveProfile();
  const filename = `patrimoine-${profile.name.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
  showToast('Fichier téléchargé ✓', 'success', 3000);
}

// --- Import from local file (manual upload) ---
function importFromFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (store.importData(ev.target.result)) {
        showToast('Fichier importé ✓', 'success', 3000);
        renderPage();
      } else {
        showToast('Erreur : fichier invalide.', 'error', 5000);
      }
    };
    reader.readAsText(file);
  };
  input.click();
}



// Show login screen (replaces the whole page)
function showLoginScreen() {
  // Hide sidebar and main content
  document.getElementById('sidebar').style.display = 'none';
  document.getElementById('sidebar-overlay').style.display = 'none';

  const mainContent = document.getElementById('main-content');
  mainContent.classList.remove('lg:ml-64');
  mainContent.querySelector('header')?.classList.add('hidden');

  const contentEl = document.getElementById('app-content');
  contentEl.className = '';
  contentEl.innerHTML = renderLoginScreen();

  mountLoginScreen(
    // onSuccess: user logged in
    async () => {
      // Prevent onAuth callback from doing a duplicate sync
      _loginSyncInProgress = true;

      // Show loading state
      const contentEl = document.getElementById('app-content');
      contentEl.innerHTML = `
        <div class="min-h-screen flex items-center justify-center">
          <div class="text-center space-y-4">
            <div class="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-accent-green/10">
              <svg class="w-8 h-8 text-accent-green animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z"/>
              </svg>
            </div>
            <p id="sync-progress-msg" class="text-gray-400 text-sm">Test de la connexion cloud...</p>
          </div>
        </div>
      `;

      contentEl.querySelector('#sync-progress-msg').textContent = 'Synchronisation de tes données...';

      // Sync from cloud
      const synced = await store.syncFromCloud();
      // Re-init the app
      store.init();
      showApp();
      updateUserBar();
      // Flush any saves made before login + start real-time sync
      store.flushPendingSync();
      store.startRealtimeSync(arriveeDistante);

      if (synced) {
        showToast('Données synchronisées !', 'success', 3000);
        updateSyncStatus();
      } else if (store.getSyncStatus().failed) {
        showToast('Cloud injoignable pour l’instant. La synchronisation reprendra toute seule.', 'warning', 6000);
      } else {
        // No cloud data found — push local data
        showToast('Aucune donnée cloud trouvée. Tes données locales seront sauvegardées.', 'info', 5000);
      }

      // Release the guard after a short delay (let onAuth fire and skip)
      setTimeout(() => { _loginSyncInProgress = false; }, 2000);
    },
    // onSkip: continue without account
    () => {
      showApp();
    }
  );
}


// Bandeau en haut de page tant que cet appareil n'a pas confirmé qu'il est à jour :
// des données anciennes ne s'affichent plus jamais sans le dire.
let _panneDepuis = 0; // une coupure brève (métro) se signale d'un simple message
function bandeauSynchro(etat) {
  const { failed, raison, aJourLe } = store.getSyncStatus();
  if (!failed) _panneDepuis = 0;
  else if (!_panneDepuis) { _panneDepuis = Date.now(); if (aJourLe) setTimeout(bandeauSynchro, 30500); }
  if (failed && aJourLe && Date.now() - _panneDepuis < 30000) return;
  const connu = localStorage.getItem('patrimoine-slv-last-sync'); // appareil déjà relié à un compte
  const horsCompte = etat === 'hors-compte' || (!getCurrentUser() && document.getElementById('bandeau-synchro')?.dataset.etat === 'hors-compte');
  const montrer = connu && document.getElementById('sidebar')?.style.display !== 'none' && (failed || !aJourLe) && (failed || horsCompte || performance.now() > 4900);
  let b = document.getElementById('bandeau-synchro');
  if (!montrer) { b?.remove(); return; }
  if (!b) {
    b = document.createElement('div');
    b.id = 'bandeau-synchro';
    b.className = 'mx-4 sm:mx-6 lg:mx-8 mt-4 rounded-xl px-4 py-3 flex items-center gap-x-4 gap-y-2 flex-wrap';
    b.style.cssText = 'background:rgba(180,120,40,.12);border:1px solid rgba(180,120,40,.35);max-width:76rem';
    b.setAttribute('role', 'status');
    document.getElementById('app-content')?.before(b);
    b.addEventListener('click', async (e) => {
      const q = e.target.closest('[data-bs]')?.dataset.bs;
      if (q === 'compte') { b.remove(); showLoginScreen(); return; }
      if (q !== 'essai') return;
      e.target.disabled = true;
      e.target.textContent = 'Connexion…';
      if (await store.forceSyncToCloud()) { store.startRealtimeSync(arriveeDistante); renderPage(); showToast('Données à jour ✓', 'success', 3000); }
      bandeauSynchro();
    });
  }
  b.dataset.etat = horsCompte ? 'hors-compte' : '';
  const d = new Date(connu), quand = `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  b.innerHTML = `<p class="text-sm text-gray-200 leading-relaxed flex-1" style="min-width:220px"><b>Cet appareil n’est pas à jour.</b> ${horsCompte ? 'Tu n’es plus connecté à ton compte.' : aJourLe ? 'La liaison avec le cloud est interrompue.' : `Dernière synchronisation : ${quand}.`} <span data-bs-raison class="text-gray-400"></span></p>
    <button type="button" class="btn-or rounded-lg px-4 py-2 text-sm font-semibold" data-bs="${horsCompte ? 'compte' : 'essai'}">${horsCompte ? 'Me reconnecter' : 'Réessayer'}</button>`;
  b.querySelector('[data-bs-raison]').textContent = raison && !horsCompte ? `Raison : ${raison}.` : '';
}

// Un onglet resté ouvert (ou restauré par le navigateur) sur une ancienne version se
// recharge tout seul dès qu'il est au repos.
let _versionVue = 0;
async function verifierVersion() {
  if (Date.now() - _versionVue < 60000) return;
  _versionVue = Date.now();
  const ici = (document.querySelector('script[src*="js/app.js"]')?.getAttribute('src')?.match(/v=([0-9a-z]+)/) || [])[1];
  try {
    const r = await fetch(`index.html?t=${Date.now()}`, { cache: 'no-store' }), la = r.ok && ((await r.text()).match(/js\/app\.js\?v=([0-9a-z]+)/) || [])[1];
    if (!ici || !la || la <= ici) return;
    let deja = '';
    try { deja = sessionStorage.getItem('horizon-maj') || ''; } catch (e) { /* privé */ }
    if (deja === la) return; // déjà tenté : on ne boucle pas
    const recharger = () => {
      const saisie = document.querySelector('#app-modal, #app-confirm-modal, #app-prompt-modal, .ba') || SIMULATOR_PAGES.has(location.hash.slice(1)) || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '') || store.getSyncStatus().pending;
      if (saisie) { setTimeout(recharger, 5000); return; }
      try { sessionStorage.setItem('horizon-maj', la); } catch (e) { return; }
      location.reload();
    };
    recharger();
  } catch (e) { /* hors ligne : au prochain retour */ }
}

// Des données d'un autre appareil viennent d'arriver
function arriveeDistante(info) {
  renderPage();
  updateSyncStatus();
  if (info?.comment === 'reuni') showToast(`Saisies ${info.appareil ? `de « ${info.appareil} »` : 'de ton autre appareil'} et d’ici réunies ✓`, 'success', 4000);
}

// Show the main app (after login or skip)
function showApp() {
  document.getElementById('sidebar').style.display = '';
  document.getElementById('sidebar-overlay').style.display = '';

  const mainContent = document.getElementById('main-content');
  mainContent.classList.add('lg:ml-64');
  mainContent.querySelector('header')?.classList.remove('hidden');

  const contentEl = document.getElementById('app-content');
  contentEl.className = 'p-4 sm:p-6 lg:p-8 max-w-7xl';

  if (!appStarted) {
    initLogo();
    initNav();
    initProfileSwitcher();
    initMobileMenu();
    initSidebarCollapse();
    appStarted = true;


  }

  renderPage();
}

// Changement d'apparence : les graphes se redessinent avec les bonnes couleurs.
// Jamais de re-rendu là où il ferait perdre une saisie en cours (simulateurs,
// fenêtre ouverte) ni dans les univers qui ont leur propre charte.
window.addEventListener('horizon:theme', () => {
  const page = window.location.hash.slice(1) || 'suivi-depenses';
  const saisie = SIMULATOR_PAGES.has(page) || document.querySelector('#app-modal, #app-confirm-modal, #app-prompt-modal');
  if (page === 'f1' || page === 'zenith') return;
  const connexion = document.getElementById('sidebar')?.style.display === 'none'; // écran de connexion : ne pas en sortir
  if (!saisie && !connexion && document.getElementById('app-content')?.children.length) {
    const y = window.scrollY;
    renderPage();
    window.scrollTo({ top: y, behavior: 'instant' });
    return;
  }
  for (const c of Object.values(window.Chart?.instances || {})) c.update('none');
});

// Cours de bourse : rafraîchis à l'ouverture et au retour sur l'app, même sans
// passer par Performance (Patrimoine, Projection et la clôture lisent ce cache).
async function coursAJour() {
  let change = false;
  try { change = await PerformanceLive.actualiserCours(store); } catch (e) { return; }
  const page = window.location.hash.slice(1);
  if (!change || !['patrimoine', 'projection'].includes(page) || document.querySelector('#app-modal, #app-confirm-modal, #app-prompt-modal')) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return; // saisie en cours
  const y = window.scrollY;
  renderPage();
  window.scrollTo({ top: y, behavior: 'instant' });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') coursAJour(); });

// Guard to prevent double sync when login triggers both onSuccess and onAuth
let _loginSyncInProgress = false;

// Init
document.addEventListener('DOMContentLoaded', () => {
  // Numero de build visible en bas de la barre laterale (lu depuis l'URL du
  // script, donc toujours exact) : permet de verifier qu'un hard refresh a
  // bien charge la derniere version avant de saisir des donnees.
  const srcApp = document.querySelector('script[src*="js/app.js"]')?.getAttribute('src') || '';
  const build = (srcApp.match(/v=([0-9a-z]+)/) || [])[1];
  if (build) {
    document.getElementById('user-bar')?.insertAdjacentHTML('afterend',
      `<div class="px-4 pb-2 text-center text-[9px] text-gray-600 tabular-nums select-all">build ${build}</div>`);
  }

  // Track sync status changes to update the UI indicator
  let enPanne = false;
  store.onSyncStatusChange(() => {
    updateSyncStatus();
    bandeauSynchro();
    // Un seul message par coupure (les nouveaux essais sont automatiques)
    const { failed, aJourLe } = store.getSyncStatus();
    if (failed && !enPanne && aJourLe) showToast('Pas de connexion au cloud. Tes saisies sont gardées ici et partiront toutes seules.', 'warning', 6000);
    enPanne = failed;
  });
  // Première ouverture depuis la nouvelle synchronisation : cet appareil avait-il
  // des opérations que le cloud n'a pas ? On ne décide pas à la place de la personne.
  store.onManquantes(({ etat, operations }) => {
    const n = operations.length, euro = (v) => (Number(v) || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
    const propre = (t) => String(t || '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
    const noms = operations.slice(0, 6).map(o => `${propre(o.description || o.categorie)} (${euro(o.montant)})`).join(', ');
    confirmModal(`${n} opération${n > 1 ? 's' : ''} seulement sur cet appareil`,
      `${n > 1 ? 'Elles ne sont' : 'Elle n’est'} pas dans tes données synchronisées : ${noms}${n > 6 ? '…' : ''}.<br><br>Remets-${n > 1 ? 'les' : 'la'} si ${n > 1 ? 'elles manquent' : 'elle manque'}. Laisse si tu ${n > 1 ? 'les' : 'l’'} avais supprimée${n > 1 ? 's' : ''} ailleurs.`,
      () => { store.remettre(etat); renderPage(); showToast('Opérations remises ✓', 'success', 4000); }, { danger: false, okLabel: n > 1 ? 'Les remettre' : 'La remettre' });
  });
  window.addEventListener('online', () => store.flushPendingSync());

  // Always show the app immediately with local data (never leave user on blank page)
  showApp();
  store.pret()?.then(change => { if (change) renderPage(); });
  setTimeout(coursAJour, 1500);
  verifierVersion();
  setInterval(verifierVersion, 30 * 60000);
  setTimeout(bandeauSynchro, 5000);

  if (isConfigured()) {
    // Load Firebase SDK in background, then handle auth
    loadFirebaseSDK().then(() => {
      onAuth(async (user) => {
        if (user) {
          // If login screen already triggered a sync, skip duplicate
          if (_loginSyncInProgress) {
            updateUserBar();
            return;
          }

          const synced = await store.syncFromCloud();
          if (synced) {
            store.init();
            renderPage();
            showToast('Données synchronisées', 'success', 3000);
          }
          // Flush any saves made before Firebase was ready + start real-time sync
          store.flushPendingSync();
          store.startRealtimeSync(arriveeDistante);
          updateSyncStatus();
        } else {
          // No user — check if this is a new/empty device
          const s = store.getAll();
          const hasLocalData = (s.actifs?.immobilier?.length > 0) ||
                   (s.actifs?.placements?.length > 0) ||
                   (s.actifs?.epargne?.length > 0) ||
                   (s.revenus?.length > 0) ||
                   (s.depenses?.length > 0) ||
                   (s.userInfo?.prenom);

          if (!hasLocalData) {
            // New device with no data — show login screen directly
            showLoginScreen();
          } else bandeauSynchro('hors-compte');
        }
        updateUserBar();
      });
    }).catch(e => {
      console.warn('Firebase SDK failed to load:', e);
      showToast('Impossible de charger Firebase. Synchronisation désactivée.', 'warning', 10000);
    });

    // Re-sync from cloud when tab becomes visible again (e.g. switching PCs)
    document.addEventListener('visibilitychange', () => {
      if (!appStarted) return;
      const user = getCurrentUser();

      if (document.visibilityState !== 'hidden') verifierVersion();
      if (document.visibilityState === 'hidden') {
        // Flush any pending debounced saves before the tab goes to background
        if (user) store.flushImmediateSync();
        return;
      }

      // Tab became visible — re-sync and restart listener
      if (!user) return;
      // Restart real-time listener (it may have been disconnected while backgrounded)
      store.startRealtimeSync(arriveeDistante);
      store.flushPendingSync(); // relit le cloud, réunit si besoin, puis redessine
    });

    // Flush pending saves when the page is about to unload
    window.addEventListener('pagehide', () => {
      store.flushImmediateSync();
    });
  }
});

window.addEventListener('hashchange', () => {
  if (appStarted) renderPage();
});
