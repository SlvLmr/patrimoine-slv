import { occupation } from '../memoire.js?v=20270101e';
import { getCurrentUser } from '../firebase-config.js';
import { formatCurrency, confirmModal, showToast, nomAppareil, promptModal } from '../utils.js?v=20270101e';
import { pointCouleurHtml, brancherCouleurs, majPoints } from '../pour-qui.js?v=20270101e';

function getUserInfo(store) {
  return store.get('userInfo') || { prenom: '', nom: '', telephone: '', dateNaissance: '', photo: '' };
}

function getParametres(store) {
  return store.get('parametres') || {};
}

function getEnfants(store) {
  const cfg = store.get('donationConfig') || { enfants: [] };
  return cfg.enfants || [];
}

function saveEnfants(store, enfants) {
  const cfg = store.get('donationConfig') || { enfants: [], donations: [] };
  cfg.enfants = enfants;
  store.set('donationConfig', cfg);
}

function computeAge(dateNaissance) {
  if (!dateNaissance) return null;
  return Math.floor((Date.now() - new Date(dateNaissance).getTime()) / (365.25 * 24 * 3600 * 1000));
}

function renderChildCard(child, index, store) {
  const age = computeAge(child.dateNaissance);
  const initials = (child.prenom?.[0] || '?').toUpperCase();
  const livrets = child.livrets || [];
  const totalLivrets = livrets.reduce((s, l) => s + (Number(l.montant) || 0), 0);

  return `
    <div class="row-item p-4 group" data-child-idx="${index}">
      <div class="flex items-center gap-4">
        <div class="relative">
          <label for="child-photo-${index}" class="cursor-pointer block">
            ${child.photo
              ? `<img src="${child.photo}" alt="${child.prenom}" class="w-14 h-14 rounded-full object-cover border-2 border-dark-400 group-hover:border-accent-green transition"/>`
              : `<div class="w-14 h-14 rounded-full bg-dark-600 border-2 border-dark-400 group-hover:border-accent-green transition flex items-center justify-center">
                  <span class="text-lg font-bold text-gray-400">${initials}</span>
                </div>`
            }
            <div class="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
              <svg class="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/>
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/>
              </svg>
            </div>
          </label>
          <input type="file" id="child-photo-${index}" accept="image/*" class="hidden child-photo-input" data-idx="${index}"/>
        </div>
        <div class="flex-1 min-w-0">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="flex items-center min-w-0">
              <input type="text" value="${child.prenom || ''}" placeholder="Prénom" style="field-sizing:content"
                class="child-prenom input-inline placeholder-gray-600 min-w-0 max-w-full" data-idx="${index}"/>
              ${pointCouleurHtml(store, index)}
            </div>
            <div class="flex items-center gap-2">
              <input type="date" value="${child.dateNaissance || ''}"
                class="child-dob input-inline flex-1" data-idx="${index}"/>
              ${age !== null ? `<span class="text-xs text-gray-500 whitespace-nowrap">${age} ans</span>` : ''}
            </div>
          </div>
        </div>
        <button class="child-delete btn-delete ml-1" data-idx="${index}" title="Supprimer">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/>
          </svg>
        </button>
      </div>

      <!-- Livrets d'épargne de l'enfant -->
      <div class="mt-3 pt-3 border-t border-dark-400/15">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs text-gray-400 uppercase font-medium tracking-wider flex items-center gap-2">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/></svg>
            Livrets d'épargne
            ${totalLivrets > 0 ? `<span class="text-accent-amber font-bold">${formatCurrency(totalLivrets)}</span>` : ''}
          </span>
          <button class="btn-add-livret btn-add w-auto px-3 py-1" data-child-idx="${index}">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v12m6-6H6"/></svg>
            Ajouter
          </button>
        </div>
        ${livrets.length === 0
          ? `<p class="text-[11px] text-gray-600 italic py-1">Aucun livret</p>`
          : `<div class="space-y-2">
              ${livrets.map((l, li) => `
                <div class="row-item flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5">
                  <input type="text" value="${String(l.nom || '').replace(/"/g, '&quot;')}" placeholder="Nom du livret" title="${String(l.nom || '').replace(/"/g, '&quot;')}"
                    class="livret-nom input-inline basis-full sm:basis-0 sm:flex-1 min-w-0 uppercase font-semibold text-xs"
                    data-child-idx="${index}" data-livret-idx="${li}"/>
                  <div class="relative flex-1 sm:flex-none sm:w-28 min-w-0">
                    <input type="number" step="100" min="0" value="${Number(l.montant) || 0}"
                      class="livret-montant input-field w-full pr-5"
                      data-child-idx="${index}" data-livret-idx="${li}"/>
                    <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">\u20ac</span>
                  </div>
                  <div class="relative w-16 flex-shrink-0">
                    <input type="number" step="any" min="0" max="100" value="${Number(l.taux) || 0}"
                      class="livret-taux input-field w-full pr-5"
                      data-child-idx="${index}" data-livret-idx="${li}"/>
                    <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">%</span>
                  </div>
                  <button class="livret-delete btn-delete ml-1" data-child-idx="${index}" data-livret-idx="${li}" title="Supprimer">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                  </button>
                </div>
              `).join('')}
            </div>`
        }
      </div>
    </div>
  `;
}

export function render(store) {
  const info = getUserInfo(store);
  const params = getParametres(store);
  const enfants = getEnfants(store);
  const epargne = store.get('actifs.epargne') || [];
  const immobilier = store.get('actifs.immobilier') || [];
  const user = getCurrentUser();
  const email = user?.email || '';
  const age = computeAge(info.dateNaissance);
  const initials = (info.prenom?.[0] || email?.[0] || '?').toUpperCase();

  const situationOptions = [
    { value: 'celibataire', label: 'Célibataire' },
    { value: 'marie', label: 'Marié(e)' },
    { value: 'pacse', label: 'Pacsé(e)' },
    { value: 'divorce', label: 'Divorcé(e)' },
    { value: 'veuf', label: 'Veuf/Veuve' }
  ];

  return `
    <div class="max-w-2xl mx-auto space-y-6">
      <!-- Header -->
      <div class="flex items-center gap-4 mb-2">
        <div class="relative group">
          <label for="photo-upload" class="cursor-pointer block">
            ${info.photo
              ? `<img src="${info.photo}" alt="Photo" class="w-20 h-20 rounded-full object-cover border-2 border-dark-400 group-hover:border-accent-green transition"/>`
              : `<div class="w-20 h-20 rounded-full bg-dark-600 border-2 border-dark-400 group-hover:border-accent-green transition flex items-center justify-center">
                  <span class="text-2xl font-bold text-gray-400">${initials}</span>
                </div>`
            }
            <div class="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
              <svg class="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/>
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/>
              </svg>
            </div>
          </label>
          <input type="file" id="photo-upload" accept="image/*" class="hidden"/>
        </div>
        <div>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-100">${info.prenom || info.nom ? `${info.prenom} ${info.nom}`.trim() : 'Mon compte'}</h1>
          <p class="text-sm text-gray-500">${email}</p>
          ${age !== null ? `<p class="text-xs text-gray-600 mt-0.5">${age} ans</p>` : ''}
        </div>
      </div>

      <!-- Mon profil -->
      <div class="card-dark rounded-xl overflow-hidden">
        <div class="px-4 sm:px-6 py-4 border-b border-dark-400/20">
          <h2 class="text-sm font-semibold text-gray-300 uppercase tracking-wider">Mon profil</h2>
        </div>

        <!-- Identité -->
        <div class="p-4 sm:p-6 space-y-4 border-b border-dark-400/15">
          <h3 class="text-[11px] font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
            Identité
          </h3>
          <div class="space-y-2">
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Prénom</span>
              <div class="flex items-center flex-1 min-w-0">
                <input id="info-prenom" type="text" value="${info.prenom || ''}" placeholder="Ton prénom" style="field-sizing:content"
                  class="input-inline min-w-0 max-w-full placeholder-gray-600"/>
                ${pointCouleurHtml(store, 'moi')}
              </div>
            </div>
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Nom</span>
              <input id="info-nom" type="text" value="${info.nom || ''}" placeholder="Ton nom"
                class="input-inline flex-1 min-w-0 placeholder-gray-600"/>
            </div>
          </div>
          <div class="space-y-2">
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Date de naissance</span>
              <input id="info-dob" type="date" value="${info.dateNaissance || ''}"
                class="input-field flex-1 min-w-0"/>
            </div>
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Téléphone</span>
              <input id="info-tel" type="tel" value="${info.telephone || ''}" placeholder="06 12 34 56 78"
                class="input-field flex-1 min-w-0 text-left placeholder-gray-600"/>
            </div>
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Email</span>
              <span class="text-sm text-gray-500 flex-1">${email || 'Non connecté'}</span>
            </div>
          </div>
        </div>

        <!-- Situation fiscale -->
        <div class="p-4 sm:p-6 space-y-4 border-b border-dark-400/15">
          <h3 class="text-[11px] font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z"/></svg>
            Situation fiscale
          </h3>
          <div class="space-y-2">
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Situation</span>
              <select id="info-situation" class="input-field flex-1 min-w-0 text-left">
                ${situationOptions.map(o => `<option value="${o.value}" ${params.situationFamiliale === o.value ? 'selected' : ''}>${o.label}</option>`).join('')}
              </select>
            </div>
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Parts fiscales</span>
              <input id="info-parts" type="number" step="0.5" min="1" value="${params.nbParts || 1}"
                class="input-field w-20"/>
            </div>
          </div>
        </div>

        <!-- Retraite -->
        <div class="p-4 sm:p-6 space-y-4 border-b border-dark-400/15">
          <h3 class="text-[11px] font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            Retraite
          </h3>
          <div class="space-y-2">
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Age souhaité</span>
              <input id="info-retraite-souhaitee" type="number" min="50" max="75" value="${params.ageRetraiteSouhaitee || 60}"
                class="input-field w-20"/>
              <div class="relative w-28 ml-auto">
                <input id="info-pension-souhaitee" type="number" min="0" value="${params.pensionSouhaitee || 0}"
                  class="input-field w-full pr-8"/>
                <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">€/m</span>
              </div>
            </div>
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Age taux légal</span>
              <input id="info-retraite-legal" type="number" min="50" max="75" value="${params.ageRetraiteTauxLegal || 64}"
                class="input-field w-20"/>
              <div class="relative w-28 ml-auto">
                <input id="info-pension-legal" type="number" min="0" value="${params.pensionTauxLegal || 0}"
                  class="input-field w-full pr-8"/>
                <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">€/m</span>
              </div>
            </div>
            <div class="row-item flex items-center gap-3">
              <span class="text-xs text-gray-500 w-28 flex-shrink-0">Age taux plein</span>
              <input id="info-retraite-plein" type="number" min="50" max="75" value="${params.ageRetraiteTauxPlein || 65}"
                class="input-field w-20"/>
              <div class="relative w-28 ml-auto">
                <input id="info-pension-plein" type="number" min="0" value="${params.pensionTauxPlein || 0}"
                  class="input-field w-full pr-8"/>
                <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">€/m</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Valeurs patrimoniales -->
        <div class="p-4 sm:p-6 space-y-5 border-b border-dark-400/15">
          <div>
            <h3 class="text-[11px] font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>
              Mes valeurs patrimoniales
            </h3>
            <p class="text-xs text-gray-600 mt-1">Soldes et estimations — reflétés dans Portefeuille et Projection</p>
          </div>
          <!-- Immobilier -->
          <div>
            <h4 class="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
              <svg class="w-4 h-4 text-accent-green" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg>
              Immobilier
              ${immobilier.length > 0 ? `<span class="text-accent-green font-bold">${formatCurrency(immobilier.reduce((s, i) => s + (Number(i.valeurActuelle) || 0), 0))}</span>` : ''}
            </h4>
            <div class="space-y-2">
              ${immobilier.map(i => `
              <div class="row-item flex items-center gap-3">
                <input type="text" value="${i.nom}"
                  data-immo-nom-id="${i.id}"
                  class="immo-nom input-inline flex-1 min-w-0 truncate"/>
                <div class="relative w-28">
                  <input type="number" step="1000" min="0" value="${Number(i.valeurActuelle) || 0}"
                    data-immo-id="${i.id}" data-field="valeurActuelle"
                    class="asset-val input-field w-full pr-5"/>
                  <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">\u20ac</span>
                </div>
                <div class="relative w-16 flex-shrink-0">
                  <input type="number" step="any" min="-10" max="100" value="${((Number(i.tauxRevalorisation) || 0.02) * 100).toFixed(1)}"
                    data-immo-taux-id="${i.id}"
                    class="immo-taux input-field w-full pr-5"/>
                  <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">%</span>
                </div>
                <button data-del-immo-inline="${i.id}" class="btn-delete ml-1" title="Supprimer">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
              </div>`).join('')}
              <button id="btn-add-immo-inline" class="btn-add">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v12m6-6H6"/></svg>
                Ajouter un bien immobilier
              </button>
            </div>
          </div>

          <!-- Livrets d'épargne -->
          <div>
            <h4 class="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
              <svg class="w-4 h-4 text-accent-amber" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"/></svg>
              Livrets d'épargne
              ${epargne.length > 0 ? `<span class="text-accent-amber font-bold">${formatCurrency(epargne.reduce((s, e) => s + (Number(e.solde) || 0), 0))}</span>` : ''}
            </h4>
            <div class="space-y-2">
              ${epargne.map(e => `
              <div class="row-item flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5">
                <input type="text" value="${String(e.nom || '').replace(/"/g, '&quot;')}"
                  data-epar-nom-id="${e.id}"
                  class="epar-nom input-inline basis-full sm:basis-0 sm:flex-1 min-w-0 truncate"/>
                <div class="relative flex-1 sm:flex-none sm:w-28 min-w-0">
                  <input type="number" step="0.01" min="0" value="${Number(e.solde) || 0}"
                    data-epargne-id="${e.id}" data-field="solde"
                    class="asset-val input-field w-full pr-5"/>
                  <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">\u20ac</span>
                </div>
                <div class="relative w-16 flex-shrink-0">
                  <input type="number" step="any" min="0" max="100" value="${((Number(e.tauxInteret) || 0) * 100).toFixed(1)}"
                    data-epar-taux-id="${e.id}"
                    class="epar-taux input-field w-full pr-5"/>
                  <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">%</span>
                </div>
                <button data-del-epar-inline="${e.id}" class="btn-delete ml-1" title="Supprimer">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
              </div>`).join('')}
              <button id="btn-add-epar-inline" class="btn-add">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v12m6-6H6"/></svg>
                Ajouter un livret
              </button>
            </div>
          </div>
        </div>

        <!-- Paramètres avancés -->
        <details>
          <summary class="px-4 sm:px-6 py-4 cursor-pointer select-none flex items-center justify-between">
            <h3 class="text-[11px] font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              Paramètres avancés
            </h3>
            <svg class="w-4 h-4 text-gray-500 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </summary>
          <div class="px-4 sm:px-6 pb-6 space-y-6 border-t border-dark-400/15 pt-4">
            <div>
              <h4 class="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3">Aide & tutos</h4>
              <label class="flex items-center gap-2.5 text-sm text-gray-300 cursor-pointer">
                <input type="checkbox" id="pref-tutos" ${params.tutosDesactives ? '' : 'checked'} class="w-4 h-4 rounded border-dark-400 bg-dark-900">
                Mode tuto activé <span class="text-[11px] text-gray-500">(bouton 💡 et visites guidées sur chaque page)</span>
              </label>
            </div>
            <div>
              <h4 class="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3">Rendements & Fiscalité</h4>
              <div class="flex flex-wrap items-end gap-3">
                ${[
                  ['param-inflation', 'Inflation', ((params.inflationRate || 0.02) * 100).toFixed(1), '%'],
                  ['param-pfu', 'Flat Tax', ((params.tauxPFU || 0.314) * 100).toFixed(1), '%'],
                  ['param-ps', 'PS (CSG)', ((params.tauxPS || 0.186) * 100).toFixed(1), '%'],
                  ['param-av-ir', 'AV IR 8a', ((params.tauxAVIR || 0.075) * 100).toFixed(1), '%'],
                ].map(([id, label, val, suffix]) => `
                <div class="flex items-center gap-1">
                  <span class="text-[11px] text-gray-500 whitespace-nowrap">${label}</span>
                  <div class="relative">
                    <input id="${id}" type="number" step="any" min="0" max="50" value="${val}"
                      class="input-field w-16 text-center pr-5"/>
                    <span class="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-gray-500">${suffix}</span>
                  </div>
                </div>`).join('')}
              </div>
            </div>
          </div>
        </details>
      </div>

      <!-- Famille / Enfants -->
      <div class="card-dark rounded-xl overflow-hidden">
        <div class="px-4 sm:px-6 py-4 border-b border-dark-400/20 flex items-center justify-between">
          <h2 class="text-sm font-semibold text-gray-300 uppercase tracking-wider">Famille</h2>
          <button id="btn-add-child" class="btn-add w-auto px-3 py-1">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v12m6-6H6"/>
            </svg>
            Ajouter un enfant
          </button>
        </div>
        <div class="p-4 sm:p-6">
          ${enfants.length === 0
            ? `<p class="text-sm text-gray-600 text-center py-4">Aucun enfant ajouté</p>`
            : `<div id="children-list" class="space-y-3">${enfants.map((c, i) => renderChildCard(c, i, store)).join('')}</div>`
          }
        </div>
      </div>

      <!-- Bouton de sauvegarde explicite : tout s'enregistre deja tout seul a
           chaque frappe, mais un geste de validation rassure — il force aussi
           l'envoi cloud immediat et confirme clairement. -->
      <div class="flex flex-col items-center justify-center gap-1.5">
        <button id="btn-sauvegarder" class="btn-or px-6 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"/></svg>
          Sauvegarder
        </button>
        <div id="save-indicator" class="text-center text-xs text-gray-600 opacity-0 transition-opacity duration-300">Sauvegardé</div>
      </div>

      <!-- Synchronisation : qui a enregistré quoi, et quand -->
      ${(() => {
        const fmt = (iso) => iso ? `${new Date(iso).toLocaleDateString('fr-FR')} à ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : '—';
        const majLocale = localStorage.getItem('patrimoine-slv-data-maj');
        let distant = null;
        try { distant = JSON.parse(localStorage.getItem('patrimoine-slv-dernier-distant')); } catch (e) { /* vide */ }
        return `
      <div class="card-dark rounded-2xl overflow-hidden">
        <div class="flex items-center gap-2 px-4 sm:px-6 py-3 border-b border-dark-400/20">
          <span class="text-base">🔄</span>
          <h2 class="text-base font-semibold text-gray-200">Synchronisation</h2>
          <span class="text-[11px] text-gray-400">cet appareil : <b class="text-gray-200">${nomAppareil()}</b></span>
          <button id="btn-renommer-appareil" class="text-[11px] text-gray-500 hover:text-gray-300 transition" title="Renommer cet appareil">✎</button>
        </div>
        <div class="p-4 sm:p-6 space-y-1.5 text-xs text-gray-400">
          <p>💾 Dernier enregistrement <b class="text-gray-200">sur cet appareil</b> : <span class="text-gray-200">${fmt(majLocale)}</span></p>
          <p>📥 Dernier instantané <b class="text-gray-200">reçu des autres appareils</b> : ${distant ? `<span class="text-gray-200">${fmt(distant.quand)}</span> depuis <b class="text-gray-200">${distant.appareil || 'appareil non nommé'}</b> <span class="${distant.statut === 'appliqué' ? 'text-accent-green' : ''}" style="${distant.statut !== 'appliqué' ? 'color:#947A36' : ''}">(${distant.statut})</span>` : '<span class="text-gray-600">rien reçu pour l\'instant sur cet appareil</span>'}</p>
          ${(() => {
            const m = occupation();
            if (!m) return '';
            const mo = (n) => (n / 1.04e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 }), autres = m.total - m.horizon;
            return `<p>🗄 Mémoire de ce navigateur : <b class="text-gray-200">${mo(m.total)} Mo sur 5</b>${autres > 1e5 ? `, dont ${mo(autres)} Mo pour d'autres pages du même site` : ''}.${store.memoirePleine() ? ' Elle est pleine : tes données sont gardées dans une mémoire de secours, sur cet appareil.' : ''}</p>`;
          })()}
          <p class="text-[10px] text-gray-600 pt-1">Le nom d'appareil accompagne désormais chaque enregistrement — les autres appareils afficheront « depuis ${nomAppareil()} » (après leur mise à jour sur cette version).</p>
        </div>
      </div>`;
      })()}

      <!-- Sauvegardes versionnées locales (IndexedDB, 30 versions) -->
      <div class="card-dark rounded-2xl overflow-hidden">
        <div class="flex items-center gap-2 px-4 sm:px-6 py-3 border-b border-dark-400/20">
          <span class="text-base">🕰</span>
          <h2 class="text-base font-semibold text-gray-200">Versions locales</h2>
          <span class="text-[10px] text-gray-500">30 photographies automatiques de tes données, gardées sur cet appareil — restauration en deux clics</span>
        </div>
        <div id="versions-liste" class="p-4 sm:p-6 text-sm text-gray-500">Chargement…</div>
      </div>
    </div>
  `;
}

export function mount(store, navigate) {
  let saveTimeout = null;

  // Renommage de cet appareil (affiché chez les autres comme origine des enregistrements)
  document.getElementById('btn-renommer-appareil')?.addEventListener('click', () => {
    promptModal('Nom de cet appareil', nomAppareil(), (val) => {
      const nom = String(val || '').trim();
      if (!nom) return;
      try { localStorage.setItem('patrimoine-slv-appareil', nom); } catch (e) { /* plein */ }
      navigate('compte');
    }, { label: 'Ce nom accompagnera chaque enregistrement fait depuis cet appareil (ex. « PC bureau », « Téléphone Sylvain »).' });
  });

  // ── Versions locales : liste + restauration en deux clics ──
  const MOTIFS = { saisie: 'au fil des saisies', 'avant instantané distant': 'avant une synchro entrante', 'avant restauration': 'avant une restauration' };
  (async () => {
    const zone = document.getElementById('versions-liste');
    if (!zone) return;
    const versions = await store.listerVersionsLocales();
    if (!versions.length) {
      zone.innerHTML = '<p class="text-xs text-gray-600">Aucune version pour l\'instant — elles se créent toutes seules au fil de tes saisies (au plus une toutes les 10 minutes) et avant chaque synchronisation entrante.</p>';
      return;
    }
    zone.innerHTML = `<div class="divide-y divide-dark-400/15">${versions.map(v => `
      <div class="flex items-center gap-3 py-2">
        <div class="min-w-0 flex-1">
          <div class="text-xs text-gray-200 font-medium">${new Date(v.ts).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' })} à ${new Date(v.ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} <span class="text-[10px] text-gray-500 font-normal">· ${MOTIFS[v.motif] || v.motif}</span></div>
          <div class="text-[10px] text-gray-500 truncate">${v.resume || ''}</div>
        </div>
        <button class="btn-restaurer-version text-[11px] font-semibold px-2.5 py-1 rounded-lg transition hover:opacity-80" style="color:#947A36;background:rgba(185,160,92,.14)" data-version-id="${v.id}">Restaurer</button>
      </div>`).join('')}</div>
      <p class="text-[10px] text-gray-600 mt-3">Restaurer remplace les données du profil par cette photographie (l'état actuel est lui-même photographié juste avant, donc le geste est réversible) puis synchronise les autres appareils.</p>`;
    // Ce qu'une version contient et qui n'est plus là aujourd'hui : c'est elle qu'on cherche
    (async () => {
      let deja = '';
      for (const v of versions) {
        const m = store.manquantesDans(await store.lireVersionLocale(v.id)), cle = m.map(o => o.id).join();
        const ligne = zone.querySelector(`[data-version-id="${v.id}"]`)?.parentElement?.firstElementChild;
        if (!ligne || !m.length || cle === deja) continue;
        deja = cle;
        const p = document.createElement('div');
        p.className = 'text-[11px] mt-0.5';
        p.style.color = '#7C6527';
        p.textContent = `${m.length} opération${m.length > 1 ? 's' : ''} absente${m.length > 1 ? 's' : ''} aujourd'hui : ${m.slice(0, 3).map(o => `${o.description || o.categorie} ${(Number(o.montant) || 0).toLocaleString('fr-FR')} €`).join(', ')}${m.length > 3 ? '…' : ''}`;
        ligne.append(p);
      }
    })();
    zone.querySelectorAll('.btn-restaurer-version').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = versions.find(x => String(x.id) === btn.dataset.versionId);
        const quand = v ? `${new Date(v.ts).toLocaleDateString('fr-FR')} à ${new Date(v.ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : '';
        confirmModal('Restaurer cette version ?', `Tes données reviendront à leur état du ${quand}. L'état actuel est photographié juste avant, donc tu pourras revenir en arrière.`, async () => {
          const ok = await store.restaurerVersion(Number(btn.dataset.versionId));
          if (ok) { showToast('✓ Version restaurée — les autres appareils vont suivre.', 'success', 4000); navigate('compte'); }
          else showToast('Restauration impossible (version introuvable).', 'error', 5000);
        }, { danger: false, okLabel: 'Restaurer' });
      });
    });
  })();

  // Sauvegarde explicite : re-enregistre l'etat tel quel (local) et force
  // l'envoi cloud immediat, puis confirme — purement rassurant, l'autosave
  // fait deja le travail a chaque frappe.
  document.getElementById('btn-sauvegarder')?.addEventListener('click', () => {
    store.set('userInfo', getUserInfo(store));
    try { store.flushPendingSync(); } catch (e) { /* hors connexion : le local suffit */ }
    const heure = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    showToast(`✓ Tout est enregistré (${heure}) — valeurs sauvegardées et synchronisation lancée.`, 'success', 4000);
  });

  function showSaved() {
    const el = document.getElementById('save-indicator');
    if (el) {
      el.style.opacity = '1';
      clearTimeout(saveTimeout);
      saveTimeout = setTimeout(() => { el.style.opacity = '0'; }, 1500);
    }
  }

  function refresh() {
    const contentEl = document.getElementById('app-content');
    if (contentEl) {
      contentEl.innerHTML = render(store);
      mount(store, navigate);
    }
  }

  function saveUserInfo(field, value) {
    const info = getUserInfo(store);
    info[field] = value;
    store.set('userInfo', info);
    showSaved();
  }

  function saveParam(field, value) {
    const params = getParametres(store);
    params[field] = value;
    store.set('parametres', params);
    showSaved();
  }

  // Point de couleur à côté de chaque prénom (Vie quotidienne, « Pour qui ? »)
  brancherCouleurs(store, showSaved);

  // Personal info
  document.getElementById('info-prenom')?.addEventListener('input', (e) => { saveUserInfo('prenom', e.target.value); majPoints(store); });
  document.getElementById('info-nom')?.addEventListener('input', (e) => saveUserInfo('nom', e.target.value));
  document.getElementById('info-dob')?.addEventListener('change', (e) => {
    saveUserInfo('dateNaissance', e.target.value);
    if (e.target.value) {
      const birthYear = new Date(e.target.value).getFullYear();
      const currentYear = new Date().getFullYear();
      saveParam('ageFinAnnee', currentYear - birthYear);
    }
  });
  document.getElementById('info-tel')?.addEventListener('input', (e) => saveUserInfo('telephone', e.target.value));

  // Situation
  document.getElementById('info-situation')?.addEventListener('change', (e) => saveParam('situationFamiliale', e.target.value));
  document.getElementById('pref-tutos')?.addEventListener('change', (e) => {
    saveParam('tutosDesactives', !e.target.checked);
    if (!e.target.checked) { document.getElementById('tuto-btn')?.remove(); }
    else { showToast('Mode tuto réactivé — le 💡 revient sur chaque page.', 'success', 3500); }
  });
  document.getElementById('info-parts')?.addEventListener('input', (e) => saveParam('nbParts', parseFloat(e.target.value) || 1));

  // Retirement
  document.getElementById('info-retraite-souhaitee')?.addEventListener('input', (e) => saveParam('ageRetraiteSouhaitee', parseInt(e.target.value) || 60));
  document.getElementById('info-retraite-legal')?.addEventListener('input', (e) => saveParam('ageRetraiteTauxLegal', parseInt(e.target.value) || 64));
  document.getElementById('info-retraite-plein')?.addEventListener('input', (e) => saveParam('ageRetraiteTauxPlein', parseInt(e.target.value) || 65));
  document.getElementById('info-pension-souhaitee')?.addEventListener('input', (e) => saveParam('pensionSouhaitee', parseInt(e.target.value) || 0));
  document.getElementById('info-pension-legal')?.addEventListener('input', (e) => saveParam('pensionTauxLegal', parseInt(e.target.value) || 0));
  document.getElementById('info-pension-plein')?.addEventListener('input', (e) => saveParam('pensionTauxPlein', parseInt(e.target.value) || 0));

  // Asset values (épargne soldes + immobilier estimations)
  document.querySelectorAll('[data-epargne-id]').forEach(input => {
    input.addEventListener('change', (e) => {
      const id = e.target.dataset.epargneId;
      const val = parseFloat(e.target.value) || 0;
      store.updateItem('actifs.epargne', id, { solde: val });
      showSaved();
    });
  });

  document.querySelectorAll('[data-immo-id]').forEach(input => {
    input.addEventListener('change', (e) => {
      const id = e.target.dataset.immoId;
      const val = parseFloat(e.target.value) || 0;
      store.updateItem('actifs.immobilier', id, { valeurActuelle: val });
      showSaved();
    });
  });

  // Inline name editing for immobilier
  document.querySelectorAll('[data-immo-nom-id]').forEach(input => {
    input.addEventListener('change', (e) => {
      const id = e.target.dataset.immoNomId;
      const val = e.target.value.trim();
      if (val) {
        store.updateItem('actifs.immobilier', id, { nom: val });
        showSaved();
      }
    });
  });

  // Inline taux editing for immobilier
  document.querySelectorAll('[data-immo-taux-id]').forEach(input => {
    input.addEventListener('change', (e) => {
      const id = e.target.dataset.immoTauxId;
      const val = (parseFloat(e.target.value) || 0) / 100;
      store.updateItem('actifs.immobilier', id, { tauxRevalorisation: val });
      showSaved();
    });
  });

  // Inline taux editing for épargne
  document.querySelectorAll('[data-epar-taux-id]').forEach(input => {
    input.addEventListener('change', (e) => {
      const id = e.target.dataset.eparTauxId;
      const val = (parseFloat(e.target.value) || 0) / 100;
      store.updateItem('actifs.epargne', id, { tauxInteret: val });
      showSaved();
    });
  });

  // Inline name editing for épargne
  document.querySelectorAll('[data-epar-nom-id]').forEach(input => {
    input.addEventListener('change', (e) => {
      const id = e.target.dataset.eparNomId;
      const val = e.target.value.trim();
      if (val) {
        store.updateItem('actifs.epargne', id, { nom: val });
        showSaved();
      }
    });
  });

  // Inline delete immobilier
  document.querySelectorAll('[data-del-immo-inline]').forEach(btn => {
    btn.addEventListener('click', () => {
      confirmModal('Supprimer ce bien immobilier ?', '', () => {
        store.removeItem('actifs.immobilier', btn.dataset.delImmoInline);
        refresh();
      });
    });
  });

  // Inline delete épargne
  document.querySelectorAll('[data-del-epar-inline]').forEach(btn => {
    btn.addEventListener('click', () => {
      confirmModal('Supprimer ce compte d\'épargne ?', '', () => {
        store.removeItem('actifs.epargne', btn.dataset.delEparInline);
        refresh();
      });
    });
  });

  // Add immobilier inline
  document.getElementById('btn-add-immo-inline')?.addEventListener('click', () => {
    store.addItem('actifs.immobilier', { nom: 'Nouveau bien', valeurAchat: 0, valeurActuelle: 0 });
    refresh();
  });

  // Add épargne inline
  document.getElementById('btn-add-epar-inline')?.addEventListener('click', () => {
    store.addItem('actifs.epargne', { nom: 'Nouveau livret', solde: 0, tauxInteret: 0.03, plafond: 22950 });
    refresh();
  });

  // Financial parameters (percentages → stored as decimals)
  document.getElementById('param-inflation')?.addEventListener('input', (e) => saveParam('inflationRate', (parseFloat(e.target.value) || 0) / 100));
  // Tax rates
  document.getElementById('param-pfu')?.addEventListener('input', (e) => saveParam('tauxPFU', (parseFloat(e.target.value) || 0) / 100));
  document.getElementById('param-ps')?.addEventListener('input', (e) => saveParam('tauxPS', (parseFloat(e.target.value) || 0) / 100));
  document.getElementById('param-av-ir')?.addEventListener('input', (e) => saveParam('tauxAVIR', (parseFloat(e.target.value) || 0) / 100));


  // Photo upload (main user)
  document.getElementById('photo-upload')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeAndSavePhoto(file, (dataUrl) => {
      saveUserInfo('photo', dataUrl);
      refresh();
    });
  });

  // --- Children ---
  // Add child
  document.getElementById('btn-add-child')?.addEventListener('click', () => {
    const enfants = getEnfants(store);
    enfants.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      prenom: '',
      dateNaissance: '',
      photo: ''
    });
    saveEnfants(store, enfants);
    refresh();
  });

  // Child prenom
  document.querySelectorAll('.child-prenom').forEach(input => {
    input.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.idx);
      const enfants = getEnfants(store);
      if (enfants[idx]) {
        enfants[idx].prenom = e.target.value;
        saveEnfants(store, enfants);
        majPoints(store);
        showSaved();
      }
    });
  });

  // Child date of birth
  document.querySelectorAll('.child-dob').forEach(input => {
    input.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.idx);
      const enfants = getEnfants(store);
      if (enfants[idx]) {
        enfants[idx].dateNaissance = e.target.value;
        saveEnfants(store, enfants);
        refresh();
      }
    });
  });

  // Child delete
  document.querySelectorAll('.child-delete').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx);
      const enfants = getEnfants(store);
      const child = enfants[idx];
      if (child) confirmModal(`Supprimer ${child.prenom || 'cet enfant'} ?`, 'Ses livrets et placements saisis dans cette page seront supprimés aussi.', () => {
        enfants.splice(idx, 1);
        saveEnfants(store, enfants);
        refresh();
      });
    });
  });

  // --- Livrets d'épargne enfants ---
  // Add livret
  document.querySelectorAll('.btn-add-livret').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.childIdx);
      const enfants = getEnfants(store);
      if (!enfants[idx]) return;
      if (!enfants[idx].livrets) enfants[idx].livrets = [];
      enfants[idx].livrets.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        nom: '',
        montant: 0,
        taux: 3.0
      });
      saveEnfants(store, enfants);
      refresh();
    });
  });

  // Edit livret nom
  document.querySelectorAll('.livret-nom').forEach(input => {
    input.addEventListener('change', (e) => {
      const childIdx = parseInt(e.target.dataset.childIdx);
      const livretIdx = parseInt(e.target.dataset.livretIdx);
      const enfants = getEnfants(store);
      if (enfants[childIdx]?.livrets?.[livretIdx]) {
        enfants[childIdx].livrets[livretIdx].nom = e.target.value.trim();
        saveEnfants(store, enfants);
        showSaved();
      }
    });
  });

  // Edit livret montant
  document.querySelectorAll('.livret-montant').forEach(input => {
    input.addEventListener('change', (e) => {
      const childIdx = parseInt(e.target.dataset.childIdx);
      const livretIdx = parseInt(e.target.dataset.livretIdx);
      const enfants = getEnfants(store);
      if (enfants[childIdx]?.livrets?.[livretIdx]) {
        enfants[childIdx].livrets[livretIdx].montant = parseFloat(e.target.value) || 0;
        saveEnfants(store, enfants);
        showSaved();
      }
    });
  });

  // Edit livret taux
  document.querySelectorAll('.livret-taux').forEach(input => {
    input.addEventListener('change', (e) => {
      const childIdx = parseInt(e.target.dataset.childIdx);
      const livretIdx = parseInt(e.target.dataset.livretIdx);
      const enfants = getEnfants(store);
      if (enfants[childIdx]?.livrets?.[livretIdx]) {
        enfants[childIdx].livrets[livretIdx].taux = parseFloat(e.target.value) || 0;
        saveEnfants(store, enfants);
        showSaved();
      }
    });
  });

  // Delete livret
  document.querySelectorAll('.livret-delete').forEach(btn => {
    btn.addEventListener('click', () => {
      const childIdx = parseInt(btn.dataset.childIdx);
      const livretIdx = parseInt(btn.dataset.livretIdx);
      const enfants = getEnfants(store);
      if (enfants[childIdx]?.livrets) {
        enfants[childIdx].livrets.splice(livretIdx, 1);
        saveEnfants(store, enfants);
        refresh();
      }
    });
  });

  // Child photo upload
  document.querySelectorAll('.child-photo-input').forEach(input => {
    input.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      const idx = parseInt(e.target.dataset.idx);
      if (!file) return;
      resizeAndSavePhoto(file, (dataUrl) => {
        const enfants = getEnfants(store);
        if (enfants[idx]) {
          enfants[idx].photo = dataUrl;
          saveEnfants(store, enfants);
          refresh();
        }
      });
    });
  });
}

function resizeAndSavePhoto(file, callback) {
  if (file.size > 2000000) {
    showToast('Image trop lourde (max 2 Mo)', 'warning', 5000);
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const size = 200;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const scale = Math.max(size / img.width, size / img.height);
      const x = (size - img.width * scale) / 2;
      const y = (size - img.height * scale) / 2;
      ctx.drawImage(img, x, y, img.width * scale, img.height * scale);
      callback(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}
