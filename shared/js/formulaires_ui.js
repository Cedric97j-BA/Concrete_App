// ========================================================================== //
// FORMULAIRES UI : FENÊTRES INTÉGRÉES, STATUT DU RAPPORT, CHAMPS MULTI-LIGNES //
// Fichier commun à toutes les apps du Hub (shared/js/). À charger APRÈS       //
// gestion_rapports.js. Ce fichier n'est pas géré par SFGEN : SFGEN ne         //
// l'écrase pas lors de « Mettre à jour les liens du Hub ».                     //
// ========================================================================== //
// 1. FormUI.prompt / FormUI.confirm : fenêtres dans la page au lieu de prompt() / confirm() du navigateur
//    (qui affichent « La page http://… indique » sur Android, iOS et ordinateur). window.alert() devient un toast.
// 2. Statut du rapport « En cours (Brouillon) » / « Terminé » : bouton dans la barre des rapports, gardé dans le
//    rapport sauvegardé (champ reportStatus, voir docs/REPORTS_FORMAT.md du projet Team Leader Dashboard).
//    N'empêche jamais l'export PDF.
// 3. Champs multi-lignes du PDF : un seul champ dans l'app, coupé aux mots sur plusieurs lignes du PDF
//    (nom-1, nom-2, …) avec une limite de caractères par ligne ; compteur en direct sous le champ et blocage
//    avant que le texte ne dépasse la dernière ligne.
//      <textarea id="x" data-pdf-multiline="x-#" data-line-limits="44,60,60,60"></textarea>
(function () {
    'use strict';

    // ---------------------------------------------------------------------- //
    // 0. Toast (réutilise celui de l'app s'il existe)                         //
    // ---------------------------------------------------------------------- //
    // Affiche un message non bloquant en bas de l'écran.
    function toast(message, type = 'info') {
        if (typeof window.showToast === 'function') return window.showToast(message, type);
        const el = document.createElement('div');
        el.className = `toast-notification toast-${type} show`;
        el.innerText = message;
        document.body.appendChild(el);
        setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 500); }, 3000);
    }

    // alert() natif remplacé partout : un message d'erreur reste un toast rouge, le reste un toast bleu.
    window.alert = function (message) {
        const text = String(message ?? '');
        toast(text, /erreur|impossible|plein/i.test(text) ? 'error' : 'info');
    };

    // ---------------------------------------------------------------------- //
    // 1. Fenêtres intégrées (remplacent prompt() et confirm())                //
    // ---------------------------------------------------------------------- //
    // Ouvre une petite fenêtre dans la page. Résout avec la valeur saisie (prompt), true/false (confirm)
    // ou null si le technicien annule. Entrée = valider, Échap = annuler.
    function openDialog({ message, input = false, defaultValue = '', okLabel = 'OK', cancelLabel = 'Annuler', danger = false }) {
        return new Promise(resolve => {
            const back = document.createElement('div');
            back.className = 'fui-backdrop';
            const box = document.createElement('div');
            box.className = 'fui-dialog';
            box.setAttribute('role', 'dialog');
            box.setAttribute('aria-modal', 'true');
            const text = document.createElement('p');
            text.className = 'fui-message';
            text.textContent = message;
            box.appendChild(text);
            let field = null;
            if (input) {
                field = document.createElement('input');
                field.type = 'text';
                field.className = 'fui-input';
                field.value = defaultValue ?? '';
                box.appendChild(field);
            }
            const row = document.createElement('div');
            row.className = 'fui-actions';
            const cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.className = 'fui-btn fui-btn-cancel';
            cancel.textContent = cancelLabel;
            const ok = document.createElement('button');
            ok.type = 'button';
            ok.className = 'fui-btn fui-btn-ok' + (danger ? ' fui-btn-danger' : '');
            ok.textContent = okLabel;
            row.append(cancel, ok);
            box.appendChild(row);
            back.appendChild(box);
            document.body.appendChild(back);

            const done = value => {
                document.removeEventListener('keydown', onKey, true);
                back.remove();
                resolve(value);
            };
            const accept = () => done(input ? field.value : true);
            const refuse = () => done(input ? null : false);
            function onKey(e) {
                if (e.key === 'Escape') { e.preventDefault(); refuse(); }
                else if (e.key === 'Enter' && (input || document.activeElement !== cancel)) { e.preventDefault(); accept(); }
            }
            ok.addEventListener('click', accept);
            cancel.addEventListener('click', refuse);
            back.addEventListener('click', e => { if (e.target === back) refuse(); });
            document.addEventListener('keydown', onKey, true);
            setTimeout(() => {
                if (field) { field.focus(); field.select(); } else ok.focus();
            }, 30);
        });
    }

    // Remplace prompt(message, valeur) : résout avec le texte, ou null si annulé.
    const promptDialog = (message, defaultValue = '', okLabel = 'Enregistrer') => openDialog({ message, input: true, defaultValue, okLabel });
    // Remplace confirm(message) : résout avec true ou false.
    const confirmDialog = (message, opts = {}) => openDialog({ message, okLabel: opts.okLabel || 'Confirmer', cancelLabel: opts.cancelLabel || 'Annuler', danger: !!opts.danger });

    // ---------------------------------------------------------------------- //
    // 2. Statut du rapport : En cours (Brouillon) / Terminé                    //
    // ---------------------------------------------------------------------- //
    const STATUS_DRAFT = 'en_cours';
    const STATUS_DONE = 'termine';
    let reportStatus = STATUS_DRAFT;
    let duplicating = false;

    // Vrai quand le rapport est ouvert en lecture seule (visionneuse du Dashboard : elle cache le bouton
    // « Sauvegarder ») : le statut et les listes ne doivent alors plus changer.
    function isReadOnly() {
        const save = document.querySelector('#save-manager button[onclick^="saveReport"]');
        return !!(save && save.style.display === 'none');
    }

    // Met les deux boutons du sélecteur à jour (couleur, aria-pressed).
    function paintStatus() {
        document.querySelectorAll('[data-report-status]').forEach(btn => {
            const on = btn.dataset.reportStatus === reportStatus;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', on);
        });
        document.body.dataset.reportStatus = reportStatus;
    }

    // Ajoute le sélecteur dans la barre des rapports (#save-manager), une seule fois.
    function addStatusToggle() {
        const bar = document.getElementById('save-manager');
        if (!bar || bar.querySelector('.report-status-toggle')) return;
        const wrap = document.createElement('div');
        wrap.className = 'report-status-toggle';
        wrap.setAttribute('role', 'group');
        wrap.setAttribute('aria-label', 'Statut du rapport');
        wrap.innerHTML = '<span class="report-status-label">Statut :</span>'
            + '<button type="button" data-report-status="en_cours">✏️ En cours (Brouillon)</button>'
            + '<button type="button" data-report-status="termine">✅ Terminé</button>';
        wrap.addEventListener('click', e => {
            const btn = e.target.closest('[data-report-status]');
            if (btn && !isReadOnly()) setStatus(btn.dataset.reportStatus, true);
        });
        bar.appendChild(wrap);
        paintStatus();
    }

    // Change le statut. Si le rapport est déjà sauvegardé, il est sauvegardé tout de suite (pas de question de nom).
    function setStatus(status, fromUser = false) {
        reportStatus = status === STATUS_DONE ? STATUS_DONE : STATUS_DRAFT;
        paintStatus();
        if (!fromUser) return;
        let key = null;
        try { key = currentActiveReportKey; } catch (e) {}
        if (key && typeof window.saveReport === 'function') {
            Promise.resolve(window.saveReport()).catch(() => {});
        } else {
            toast(reportStatus === STATUS_DONE ? 'Statut « Terminé » : il sera gardé à la prochaine sauvegarde.' : 'Statut « En cours » : il sera gardé à la prochaine sauvegarde.', 'info');
        }
    }

    // Lit le statut du rapport ouvert (anciens rapports sans statut = En cours).
    function restoreStatus() {
        let key = null, raw = null;
        try { key = currentActiveReportKey; } catch (e) {}
        if (key) {
            try { raw = (window.readStoredReport || (k => localStorage.getItem(k)))(key); } catch (e) {}
        }
        let status = STATUS_DRAFT;
        try { status = (raw && JSON.parse(raw).reportStatus) || STATUS_DRAFT; } catch (e) {}
        setStatus(status);
    }

    // Branche une fonction de l'app : appelle « before » puis l'original, puis « after » (même si l'original est async).
    function wrapGlobal(name, before, after) {
        const original = window[name];
        if (typeof original !== 'function') return;
        window[name] = function (...args) {
            if (before) before(...args);
            const result = original.apply(this, args);
            if (after) {
                if (result && typeof result.then === 'function') return result.then(r => { after(...args); return r; }, e => { after(...args); throw e; });
                after(...args);
            }
            return result;
        };
    }

    // Chaque sauvegarde (storeReport de gestion_rapports.js) garde le statut dans le rapport. Une copie
    // (« Dupliquer ») repart en « En cours ».
    wrapGlobal('storeReport', (key, reportData) => {
        if (duplicating) { reportStatus = STATUS_DRAFT; paintStatus(); }
        if (reportData && typeof reportData === 'object') {
            reportData.reportStatus = reportStatus;
            reportData.reportStatusAt = Date.now();
        }
    });
    wrapGlobal('saveReport', isDuplicate => { duplicating = isDuplicate === true; }, () => { duplicating = false; });
    wrapGlobal('loadReport', null, () => { restoreStatus(); refreshCounters(); });
    wrapGlobal('clearForm', null, () => { setStatus(STATUS_DRAFT); refreshCounters(); });

    // « Partager » : attend la sauvegarde (le nom peut être demandé) avant de lire le rapport.
    if (typeof window.shareReportJson === 'function') {
        const shareOriginal = window.shareReportJson;
        window.shareReportJson = async function (...args) {
            await window.saveReport();
            let key = null;
            try { key = currentActiveReportKey; } catch (e) {}
            if (!key) return;  // nom refusé : rien à partager
            return shareOriginal.apply(this, args);
        };
    }

    // ---------------------------------------------------------------------- //
    // 3. Champs multi-lignes (limite de caractères par ligne)                  //
    // ---------------------------------------------------------------------- //
    const GROUP_SEP = ' — ';  // séparateur quand un champ ajoute un texte devant (ex. essais « Autres » + remarques)

    // Coupe le texte aux mots (et aux retours à la ligne) en lignes de limits[i] caractères au plus.
    // Un mot plus long qu'une ligne est coupé. Ce qui ne rentre pas reste sur la dernière ligne (voir fits()).
    function wrapLines(text, limits) {
        const count = limits.length;
        const fits = (i, s) => s.length <= limits[Math.min(i, count - 1)];
        const lines = [];
        let cur = '';
        const paragraphs = String(text || '').replace(/\r\n?/g, '\n').split('\n');
        paragraphs.forEach((para, pi) => {
            para.split(/\s+/).filter(Boolean).forEach(word => {
                const candidate = cur ? `${cur} ${word}` : word;
                if (fits(lines.length, candidate) || lines.length >= count - 1) {
                    cur = candidate;
                    return;
                }
                if (cur) { lines.push(cur); cur = ''; }
                while (lines.length < count - 1 && !fits(lines.length, word)) {
                    const k = limits[lines.length];
                    lines.push(word.slice(0, k));
                    word = word.slice(k);
                }
                cur = word;
            });
            if (pi < paragraphs.length - 1 && lines.length < count - 1 && cur) { lines.push(cur); cur = ''; }
        });
        lines.push(cur);
        return lines;
    }

    // true si tout le texte entre dans les lignes (la dernière ligne ne dépasse pas sa limite).
    function textFits(text, limits) {
        const lines = wrapLines(text, limits);
        return lines.length <= limits.length && lines[lines.length - 1].length <= limits[limits.length - 1];
    }

    // Caractères encore disponibles (approximatif : la coupure aux mots peut laisser un peu de place en fin de ligne).
    function remainingChars(text, limits) {
        const lines = wrapLines(text, limits);
        const n = lines.length;
        const last = lines[n - 1];
        if (!String(text || '').trim()) return limits.reduce((a, b) => a + b, 0);
        let left = Math.max(0, limits[n - 1] - last.length - 1);
        for (let i = n; i < limits.length; i++) left += limits[i];
        return left;
    }

    const limitsOf = el => (el.dataset.lineLimits || '').split(',').map(n => parseInt(n, 10)).filter(n => n > 0);
    // Texte complet qui ira au PDF : la valeur du champ, ou ce que l'app compose autour (FormUI.setCompose /
    // FormUI.setPrefix), pour que le compteur compte exactement ce qui sera imprimé.
    function fullText(el, value = el.value) {
        const own = String(value || '').trim();
        return typeof el._fuiCompose === 'function' ? String(el._fuiCompose(own) || '') : own;
    }

    // Met à jour le compteur sous le champ : caractères restants seulement (v0.5.1.2, demande du propriétaire :
    // plus de « ligne 1/2 du PDF »), en rouge si le texte ne rentre plus dans les lignes du PDF.
    function paintCounter(el) {
        const limits = limitsOf(el);
        if (!limits.length) return;
        let counter = el._fuiCounter;
        if (!counter) {
            counter = document.createElement('div');
            counter.className = 'fui-counter';
            counter.setAttribute('aria-live', 'polite');
            el.insertAdjacentElement('afterend', counter);
            el._fuiCounter = counter;
        }
        const text = fullText(el);
        const ok = textFits(text, limits);
        counter.classList.toggle('fui-counter-over', !ok);
        const left = remainingChars(text, limits);
        counter.textContent = ok
            ? `${left} caractère${left > 1 ? 's' : ''} restant${left > 1 ? 's' : ''}`
            : 'Trop long : raccourcissez le texte pour qu’il entre dans le PDF.';
    }

    // Empêche de dépasser la dernière ligne : une frappe de trop est annulée, un collage est raccourci.
    function guardInput(el, e) {
        const limits = limitsOf(el);
        if (!limits.length) return;
        if (textFits(fullText(el), limits)) {
            el._fuiLast = el.value;
        } else {
            const typed = e && e.inputType && /^insert(Text|LineBreak|CompositionText)$/.test(e.inputType);
            if (typed && el._fuiLast !== undefined && textFits(fullText(el, el._fuiLast), limits)) {
                el.value = el._fuiLast;
            } else {
                let lo = 0, hi = el.value.length;  // collage : le plus long début de texte qui entre
                while (lo < hi) {
                    const mid = Math.ceil((lo + hi) / 2);
                    if (textFits(fullText(el, el.value.slice(0, mid)), limits)) lo = mid; else hi = mid - 1;
                }
                el.value = el.value.slice(0, lo);
                el._fuiLast = el.value;
            }
            toast(`Limite atteinte : ${limits.length} ligne(s) dans le PDF.`, 'info');
        }
        paintCounter(el);
    }

    // Branche un champ multi-ligne (une seule fois) : compteur + garde.
    function attach(el) {
        if (el._fuiAttached) return;
        el._fuiAttached = true;
        el._fuiLast = el.value;
        el.addEventListener('input', e => guardInput(el, e));
        paintCounter(el);
    }

    // Recalcule tous les compteurs (après chargement d'un rapport, effacement, ajout d'une ligne d'essai…).
    function refreshCounters() {
        document.querySelectorAll('[data-line-limits]').forEach(el => { attach(el); el._fuiLast = el.value; paintCounter(el); });
    }

    // Écrit le texte coupé dans les champs du PDF « pattern » (# = 1, 2, 3…). Retourne false si le modèle PDF n'a
    // pas ces champs (ex. un ancien modèle MTQ à champ unique) : l'app garde alors son ancienne façon de faire.
    function fillPdfLines(form, pattern, text, limits) {
        const fields = [];
        for (let i = 1; i <= limits.length; i++) {
            try { fields.push(form.getTextField(pattern.replace('#', i))); } catch (e) { break; }
        }
        if (fields.length < limits.length) return false;
        const lines = wrapLines(text, limits);
        fields.forEach((field, i) => {
            try {
                field.setMaxLength(undefined);  // la limite est déjà respectée ; évite une erreur pdf-lib sur un mot coupé
            } catch (e) {}
            // Chaque champ est UNE ligne : un champ marqué « multiligne » dans le modèle place le texte sous la boîte
            // (pdf-lib le part du haut avec un interligne) ; en simple ligne, le texte est centré dans la boîte.
            try { field.disableMultiline(); } catch (e) {}
            try { field.setText(lines[i] || ''); } catch (e) { console.warn('Ligne PDF non remplie', pattern, i + 1, e); }
        });
        return true;
    }

    // Raccourci : remplit le PDF à partir d'un champ de l'app qui porte data-pdf-multiline + data-line-limits.
    function fillPdfFromField(form, el) {
        if (!el) return false;
        return fillPdfLines(form, el.dataset.pdfMultiline, fullText(el), limitsOf(el));
    }

    // L'app fournit la fonction qui construit le texte imprimé à partir de la valeur du champ (ex. remarques des
    // sections ajoutées après le texte du technicien). Ce texte compte dans la même limite.
    function setCompose(el, fn) {
        if (el) { el._fuiCompose = fn; attach(el); paintCounter(el); }
    }

    // Cas courant : un texte placé devant le champ (ex. essais « Autres »), séparé par « — ».
    function setPrefix(el, fn) {
        setCompose(el, own => {
            const prefix = String(fn() || '').trim();
            return prefix && own ? `${prefix}${GROUP_SEP}${own}` : (prefix || own);
        });
    }

    // ---------------------------------------------------------------------- //
    // 4. Fichiers PDF chargés à la demande (v0.5.1.2, ouverture rapide)       //
    // ---------------------------------------------------------------------- //
    // fontkit, la police Tahoma et les modèles tpl_*.js (jusqu'à 2 Mo) ne bloquent plus l'ouverture du formulaire :
    // leurs balises sont <script type="text/plain" data-pdf-lazy src="…"> (ni téléchargées ni lancées). pdf-lib reste
    // chargé au départ : les modules croquis / photos y accrochent leurs pages à l'ouverture de la page.
    // Le premier appui sur PDF les charge dans l'ordre de la page (bouton « ⏳ Préparation du PDF… »), puis l'export
    // se fait comme avant. Ils restent dans sw.js / hors_ligne.json et la copie de l'app : le PDF marche hors ligne.
    const LAZY_PDF = 'script[type="text/plain"][data-pdf-lazy]';
    let pdfAssets = null;

    // Charge (une seule fois) les scripts PDF de la page, dans leur ordre.
    function loadPdfAssets() {
        if (!pdfAssets) {
            pdfAssets = (async () => {
                for (const tag of Array.from(document.querySelectorAll(LAZY_PDF))) {
                    if (tag.dataset.loaded) continue;
                    await new Promise((resolve, reject) => {
                        const s = document.createElement('script');
                        s.src = tag.getAttribute('src');
                        s.onload = resolve;
                        s.onerror = () => reject(new Error(`Fichier PDF introuvable : ${tag.getAttribute('src')}`));
                        document.head.appendChild(s);
                    });
                    tag.dataset.loaded = '1';
                }
            })();
            pdfAssets.catch(() => { pdfAssets = null; }); // une erreur (ex. hors ligne sans copie) : on réessaiera
        }
        return pdfAssets;
    }

    // Boutons PDF de la page (pour l'état « Préparation du PDF… »).
    const pdfButtons = () => Array.from(document.querySelectorAll('button[onclick*="exportToPDF"], #btn-export-pdf'));

    // Branche exportToPDF (et exportMTQ) APRÈS tous les scripts de la page : ce garde-fou passe en premier, charge les
    // fichiers PDF au besoin, puis appelle l'export de l'app (et ceux que les modules croquis / photos ont ajoutés).
    function wrapPdfExports() {
        for (const name of ['exportToPDF', 'exportMTQ']) {
            const original = window[name];
            if (typeof original !== 'function' || original._fuiLazy) continue;
            const wrapped = async function (...args) {
                if (document.querySelector(LAZY_PDF + ':not([data-loaded])')) {
                    const buttons = pdfButtons();
                    const before = buttons.map(b => [b, b.textContent, b.disabled]);
                    buttons.forEach(b => { b.textContent = '⏳ Préparation du PDF…'; b.disabled = true; });
                    try {
                        await loadPdfAssets();
                    } catch (e) {
                        toast(e.message, 'error');
                        return undefined;
                    } finally {
                        before.forEach(([b, text, disabled]) => { b.textContent = text; b.disabled = disabled; });
                    }
                }
                return original.apply(this, args);
            };
            wrapped._fuiLazy = true;
            window[name] = wrapped;
        }
    }

    // ---------------------------------------------------------------------- //
    // Démarrage                                                              //
    // ---------------------------------------------------------------------- //
    function init() {
        addStatusToggle();
        refreshCounters();
        wrapPdfExports();
    }

    window.FormUI = {
        prompt: promptDialog, confirm: confirmDialog, toast,
        STATUS_DRAFT, STATUS_DONE, getStatus: () => reportStatus, setStatus, isReadOnly,
        wrapLines, textFits, remainingChars, fillPdfLines, fillPdfFromField, setPrefix, setCompose, fullText,
        refreshCounters, paintCounter, loadPdfAssets
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
