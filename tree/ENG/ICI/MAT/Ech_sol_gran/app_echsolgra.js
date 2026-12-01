// ========================================== //
// 1. INITIALISATION ET INTERFACE GLOBALE     //
// ========================================== //

document.addEventListener('DOMContentLoaded', () => {
    const logoEl = document.getElementById('main-logo');
    if (logoEl && typeof LOGO_BASE64 !== 'undefined') {
        logoEl.src = LOGO_BASE64;
    }

    if (localStorage.getItem('darkMode') === 'enabled') {
        document.body.classList.add('dark-mode');
    }

    updateDropdown();
});

function toggleDarkMode() {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    localStorage.setItem('darkMode', isDark ? 'enabled' : 'disabled');
    if (typeof showToast === "function") {
        showToast(isDark ? "Mode Nuit activé" : "Mode Jour activé", "info");
    }
}

function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast-notification toast-${type} show`;
    toast.innerText = message;
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            if (document.body.contains(toast)) toast.remove();
        }, 500);
    }, 3000);
}

// ========================================== //
// 2. GESTIONNAIRE DE SAUVEGARDE (HORS-LIGNE) //
// ========================================== //

let currentActiveReportKey = null;
let isClearingForm = false; 

function updateLastSavedStatus(timestamp = Date.now()) {
    const status = document.getElementById('last-saved-status');
    if (status) {
        const date = new Date(timestamp);
        const dateText = date.toLocaleDateString('fr-CA');
        const timeText = date.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', 'H');
        status.textContent = `Dernière sauvegarde : ${dateText} - ${timeText}`;
    }
}

function updateDropdown() {
    const dropdown = document.getElementById('saved-reports-dropdown');
    if (!dropdown) return;
    
    dropdown.innerHTML = '<option value="">-- Sélectionnez un rapport --</option>';
    let savedReports = [];
    
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        try {
            if (key && key.startsWith('echsolgra_ID_')) {
                const dataStr = localStorage.getItem(key);
                if (dataStr && dataStr.includes('{')) {
                    const data = JSON.parse(dataStr);
                    if (data && data.displayName) {
                        const displayName = data.displayName.replace('echsolgra_', '').replace(/_/g, ' ');
                        savedReports.push({ key: key, display: displayName });
                    }
                }
            }
        } catch (e) {}
    }

    savedReports.sort((a, b) => a.display.localeCompare(b.display));
    savedReports.forEach(report => {
        const option = document.createElement('option');
        option.value = report.key;
        option.textContent = report.display;
        dropdown.appendChild(option);
    });

    if (currentActiveReportKey) {
        dropdown.value = currentActiveReportKey;
    }
}

function clearForm() {
    isClearingForm = true; 
    const allInputs = document.querySelectorAll('input, select, textarea');
    allInputs.forEach(el => {
        if (el.id === 'saved-reports-dropdown') return; 
        if (el.type === 'checkbox') {
            el.checked = false;
        } else {
            el.value = '';
        }
    });
    renderEssaisAutres([]);  // plus aucune ligne « Autres » ; zone cachée
    isClearingForm = false;
}

// ========================================== //
// 1 bis. ESSAIS « AUTRES » (liste dynamique) //
// ========================================== //
// Case « Autres » cochée : une ou plusieurs lignes pleine largeur. Chaque ligne accepte du texte libre ou un
// essai proposé (liste affichée en touchant la ligne). La liste est gardée dans le champ caché
// #essais-autres-liste (JSON) : elle est donc sauvegardée, partagée et synchronisée comme les autres champs.
// Au PDF, ces essais passent devant les remarques sur remarques-1 / remarques-2 (voir exportToPDF).
const ESSAIS_PROPOSES = ['Los Angeles', 'Micro-Deval', 'Essai au bleu de méthylène', 'Matières organiques'];

// Valeurs des lignes affichées, dans l'ordre (lignes vides comprises, pour garder l'écran tel quel).
function essaisAutresValues() {
    return Array.from(document.querySelectorAll('#essais-autres-rows .essai-row-input')).map(i => i.value);
}

// Texte des essais « Autres » qui ira au PDF ("" si la case n'est pas cochée).
function essaisAutresText() {
    const box = document.getElementById('essai-autre');
    if (!box || !box.checked) return '';
    return essaisAutresValues().map(v => v.trim()).filter(Boolean).join(', ');
}

// Copie les lignes dans le champ caché sauvegardé, puis met à jour le compteur des remarques.
function syncEssaisAutres() {
    const hidden = document.getElementById('essais-autres-liste');
    if (hidden) hidden.value = JSON.stringify(essaisAutresValues());
    if (window.FormUI) FormUI.refreshCounters();
}

// Vrai si essais + remarques entrent encore dans les 2 lignes du PDF.
function essaisRemarquesFit() {
    const rem = document.getElementById('remarques');
    if (!window.FormUI || !rem) return true;
    return FormUI.textFits(FormUI.fullText(rem), [110, 110]);
}

// Ajoute une ligne d'essai (valeur de départ facultative). focus = place le curseur dedans.
function addEssaiRow(value = '', focus = false) {
    const rows = document.getElementById('essais-autres-rows');
    if (!rows) return;
    if (focus && window.FormUI && FormUI.isReadOnly()) return;  // bouton « Ajouter » dans la visionneuse du Dashboard
    const row = document.createElement('div');
    row.className = 'essai-row';
    const wrap = document.createElement('div');
    wrap.className = 'essai-row-field';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'essai-row-input';
    input.placeholder = 'Touchez pour choisir un essai ou écrivez-le';
    input.autocomplete = 'off';
    input.value = value;
    input.dataset.last = value;
    const menu = document.createElement('div');
    menu.className = 'essai-menu';
    menu.hidden = true;
    ESSAIS_PROPOSES.forEach(label => {
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = 'essai-menu-item';
        opt.textContent = label;
        // mousedown (avant le blur du champ) : le choix est pris même si le clavier se ferme
        opt.addEventListener('mousedown', e => { e.preventDefault(); setEssaiValue(input, label); menu.hidden = true; });
        menu.appendChild(opt);
    });
    // Liste visible en touchant la ligne ; en tapant, seuls les essais qui contiennent le texte restent affichés.
    const showMenu = () => {
        const q = input.value.trim().toLowerCase();
        let shown = 0;
        menu.querySelectorAll('.essai-menu-item').forEach(opt => {
            const match = !q || opt.textContent.toLowerCase().includes(q);
            opt.hidden = !match || opt.textContent.toLowerCase() === q;
            if (!opt.hidden) shown++;
        });
        menu.hidden = shown === 0;
    };
    input.addEventListener('focus', showMenu);
    input.addEventListener('click', showMenu);
    input.addEventListener('blur', () => setTimeout(() => { menu.hidden = true; }, 150));
    input.addEventListener('input', () => { setEssaiValue(input, input.value); showMenu(); });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'essai-remove-btn';
    remove.title = 'Supprimer cet essai';
    remove.setAttribute('aria-label', 'Supprimer cet essai');
    remove.textContent = '−';
    remove.addEventListener('click', () => {
        if (window.FormUI && FormUI.isReadOnly()) return;  // visionneuse du Dashboard : rien ne change
        row.remove();
        syncEssaisAutres();
    });
    wrap.append(input, menu);
    row.append(wrap, remove);
    rows.appendChild(row);
    syncEssaisAutres();
    if (focus) input.focus();
}

// Change la valeur d'une ligne, sauf si essais + remarques dépassaient alors les 2 lignes du PDF.
function setEssaiValue(input, value) {
    const before = input.dataset.last || '';
    if (window.FormUI && FormUI.isReadOnly()) { input.value = before; return; }  // visionneuse du Dashboard
    input.value = value;
    if (!essaisRemarquesFit()) {
        input.value = before;
        showToast("Limite atteinte : essais « Autres » + remarques = 2 lignes de 110 caractères dans le PDF. Raccourcissez les remarques.", "info");
    }
    input.dataset.last = input.value;
    syncEssaisAutres();
}

// Redessine toutes les lignes à partir d'une liste (chargement d'un rapport, effacement).
function renderEssaisAutres(values) {
    const rows = document.getElementById('essais-autres-rows');
    if (rows) rows.innerHTML = '';
    (values || []).forEach(v => addEssaiRow(String(v ?? '')));
    toggleEssaisAutres(false);
    syncEssaisAutres();
}

// Case « Autres » : montre ou cache la zone. Cochée sans ligne = une ligne vide est ajoutée.
function toggleEssaisAutres(addFirstRow = true) {
    const box = document.getElementById('essai-autre');
    const zone = document.getElementById('essais-autres-zone');
    if (!box || !zone) return;
    zone.style.display = box.checked ? 'block' : 'none';
    if (box.checked && addFirstRow && !essaisAutresValues().length) addEssaiRow('', true);
    if (box.checked && !essaisRemarquesFit()) {
        showToast("Essais « Autres » + remarques dépassent les 2 lignes du PDF : raccourcissez le texte.", "error");
    }
    if (window.FormUI) FormUI.refreshCounters();
}

// Le compteur des remarques compte aussi les essais « Autres » placés devant.
document.addEventListener('DOMContentLoaded', () => {
    if (window.FormUI) FormUI.setPrefix(document.getElementById('remarques'), essaisAutresText);
});

// Un toucher ailleurs que sur une ligne d'essai ferme les listes de choix restées ouvertes.
document.addEventListener('pointerdown', e => {
    if (e.target.closest && e.target.closest('.essai-row-field')) return;
    document.querySelectorAll('.essai-menu').forEach(m => { m.hidden = true; });
});

let newArmed = false;
let newTimeout = null;

function newReportPrompt() {
    const newBtn = document.querySelector('button[onclick="newReportPrompt()"]');
    if (!newArmed) {
        newArmed = true;
        if (newBtn) {
            newBtn.textContent = "⚠️ Confirmer ?";
            newBtn.style.background = "#b91c1c";
        }
        newTimeout = setTimeout(() => {
            newArmed = false;
            if (newBtn) {
                newBtn.textContent = "➕ Nouveau";
                newBtn.style.background = "#0284c7";
            }
        }, 4000);
        return; 
    }

    clearTimeout(newTimeout);
    newArmed = false;
    if (newBtn) {
        newBtn.textContent = "➕ Nouveau";
        newBtn.style.background = "#0284c7";
    }

    currentActiveReportKey = null; 
    clearForm(); 
    const dropdown = document.getElementById('saved-reports-dropdown');
    if (dropdown) dropdown.value = ""; 

    showToast("Écran réinitialisé. Vous pouvez commencer un nouveau rapport.", "success");
}

async function saveReport(isDuplicate = false) {
    let saveKey = currentActiveReportKey;

    // 1. On recalcule TOUJOURS le nom de base avec les champs actuels
    const noProjet = document.getElementById('global-no-projet').value.trim() || 'SANS-NUMERO';
    const rawDate = document.getElementById('global-date').value || new Date().toISOString().split('T')[0];
    const techName = document.getElementById('sig-prep-nom')?.value || '';
    const techInitials = techName.split(' ').filter(n => n).map(n => n[0].toUpperCase()).join('') || 'TECH';
    const sampleNo = document.getElementById('ech-no')?.value.trim() || 'Ech';
    
    let baseName = `echsolgra_${rawDate}_${noProjet}_${sampleNo}_${techInitials}`;

    // 2. Demande un nom SEULEMENT si c'est un nouveau rapport ou une copie
    if (!saveKey || isDuplicate) {
        const promptMsg = isDuplicate ? "Nom pour la COPIE du rapport :" : "Nom de sauvegarde du rapport (modifiable) :";
        let userPromptName = await FormUI.prompt(promptMsg, baseName, 'Enregistrer');
        if (userPromptName === null) return; 
        
        baseName = userPromptName.trim() || baseName;
        if (!baseName.startsWith('echsolgra_')) baseName = `echsolgra_${baseName}`;
        
        // Création de l'identifiant unique invisible
        saveKey = 'echsolgra_ID_' + generateReportId();
    }

    const staticData = {};
    document.querySelectorAll('input[id], select[id], textarea[id]').forEach(el => {
        if (el.id === 'saved-reports-dropdown') return;
        staticData[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    });

    const reportData = {
        displayName: baseName,
        static: staticData,
        timestamp: new Date().getTime()
    };

    if (!storeReport(saveKey, reportData, isDuplicate)) return;
    currentActiveReportKey = saveKey; 
    updateLastSavedStatus(reportData.timestamp);
    
    updateDropdown();
    const dropdown = document.getElementById('saved-reports-dropdown');
    if (dropdown) dropdown.value = saveKey;
    showToast(isDuplicate ? "Copie sauvegardée avec succès" : "Rapport sauvegardé", "success");
}

function loadReport() {
    const dropdown = document.getElementById('saved-reports-dropdown');
    if (!dropdown) return;
    const selectedKey = dropdown.value;

    if (!selectedKey) {
        showToast("Veuillez d'abord sélectionner un rapport sauvegardé.", "info");
        return;
    }

    const reportDataStr = readStoredReport(selectedKey);
    if (!reportDataStr) return;

    clearForm();
    let reportData;
    try {
        reportData = JSON.parse(reportDataStr);
    } catch (error) {
        console.error("Rapport d'échantillonnage invalide", error);
        showToast("Ce rapport est invalide ou provient d'une ancienne version.", "error");
        return;
    }
    if (!reportData || typeof reportData !== 'object' || !reportData.static) {
        showToast("Ce rapport est invalide ou provient d'une ancienne version.", "error");
        return;
    }
    updateLastSavedStatus(reportData.timestamp);

    if (reportData.static) {
        for (const [id, value] of Object.entries(reportData.static)) {
            const el = document.getElementById(id);
            if (el) {
                if (el.type === 'checkbox') {
                    el.checked = value;
                } else {
                    el.value = value;
                }
            }
        }
        // Anciens rapports : « Autre » du calibre était sauvegardé sous calib-autre-text (nom différent du PDF,
        // d'où le texte qui ne s'imprimait pas) ; l'ancienne petite case « Autres : » devient une ligne d'essai.
        const old = reportData.static;
        const calibTxt = document.getElementById('calib-autre-txt');
        if (calibTxt && !calibTxt.value && old['calib-autre-text']) calibTxt.value = old['calib-autre-text'];
        let essais = [];
        try { essais = JSON.parse(old['essais-autres-liste'] || '[]'); } catch (e) {}
        if (!Array.isArray(essais)) essais = [];
        if (!essais.length && old['essai-autre-text']) essais = [old['essai-autre-text']];
        renderEssaisAutres(essais);
    }

    currentActiveReportKey = selectedKey;
    dropdown.value = selectedKey;
    showToast("Rapport chargé avec succès.", "success");
}

let deleteArmed = false;
let deleteTimeout = null;

function deleteReport() {
    const dropdown = document.getElementById('saved-reports-dropdown');
    const targetKey = currentActiveReportKey || (dropdown ? dropdown.value : null);

    if (!targetKey) {
        showToast("Veuillez sélectionner un rapport à supprimer.", "info");
        return;
    }

    const deleteBtn = document.querySelector('button[onclick="deleteReport()"]');
    if (!deleteArmed) {
        deleteArmed = true;
        if (deleteBtn) {
            deleteBtn.textContent = "⚠️ Confirmer ?";
            deleteBtn.style.background = "#b91c1c";
        }
        deleteTimeout = setTimeout(() => {
            deleteArmed = false;
            if (deleteBtn) {
                deleteBtn.textContent = "🗑️ Supprimer";
                deleteBtn.style.background = "#ef4444";
            }
        }, 4000);
        return; 
    }

    clearTimeout(deleteTimeout);
    deleteArmed = false;
    if (deleteBtn) {
        deleteBtn.textContent = "🗑️ Supprimer";
        deleteBtn.style.background = "#ef4444";
    }

    localStorage.removeItem(targetKey); 
    showToast(`Le rapport a été supprimé avec succès.`, "success");
    
    currentActiveReportKey = null; 
    clearForm(); 
    updateDropdown(); 
}

// ========================================== //
// 3. MOTEUR D'EXPORTATION PDF (HORS-LIGNE)   //
// ========================================== //

async function exportToPDF() {
    try {
        const btn = document.getElementById('btn-export-pdf');
        const originalText = btn ? btn.textContent : "📄 PDF";
        if (btn) {
            btn.textContent = "⏳ Génération en cours...";
            btn.disabled = true;
        }

        const mergedPdf = await PDFLib.PDFDocument.create();
        mergedPdf.registerFontkit(fontkit);
        
        const getBuffer = (base64) => {
            const str = window.atob(base64);
            const bytes = new Uint8Array(str.length);
            for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i);
            return bytes.buffer;
        };

        const fontBytes = new Uint8Array(getBuffer(TAHOMA_FONT));
        const tahomaFont = await mergedPdf.embedFont(fontBytes);

        // Assurez-vous que TEMPLATE_ECHSOLGRA est bien défini dans tpl_echsolgra.js !
        const subDoc = await PDFLib.PDFDocument.load(getBuffer(TEMPLATE_ECHSOLGRA));
        subDoc.registerFontkit(fontkit);
        const form = subDoc.getForm();
        
        form.getFields().forEach(field => {
            const pdfName = field.getName();
            const el = document.getElementById(pdfName);
            
            if (el) {
                let val = el.type === 'checkbox' ? el.checked : el.value;
                if (val !== null && val !== undefined && val !== '') {
                    try {
                        if (el.type === 'checkbox') {
                            val ? field.check() : field.uncheck();
                        } else {
                            let finalStr = val.toString();
                            
                            // Logique de point vs virgule
                            const lowerName = pdfName.toLowerCase();
                            const isProjectNumber = lowerName.includes('projet') || lowerName.includes('no-') || lowerName.includes('numero') || lowerName.includes('lot') || lowerName.includes('ech-');
                            
                            if (!isProjectNumber) {
                                finalStr = finalStr.replace(/(\d)\.(\d)/g, '$1,$2'); 
                            }
                            field.setText(finalStr);
                        }
                    } catch (e) {
                        console.warn(`Impossible de remplir le champ ${pdfName}`, e);
                    }
                }
            }
        });

        // Essais « Autres » + remarques : coupés aux mots sur remarques-1 / remarques-2 (110 caractères par ligne).
        // Un ancien modèle à champ unique « remarques » reçoit tout le texte (repli).
        const remEl = document.getElementById('remarques');
        const remText = FormUI.fullText(remEl).replace(/(\d)\.(\d)/g, '$1,$2');
        if (!FormUI.fillPdfLines(form, 'remarques-#', remText, [110, 110])) {
            try { form.getTextField('remarques').setText(remText); } catch (e) {}
        }

        // Mise à jour de l'apparence des champs (Sans "Flatten" pour garder modifiable)
        try {
            const subFont = await subDoc.embedFont(fontBytes);
            form.updateFieldAppearances(subFont);
            if (form.acroForm) form.acroForm.dict.set(PDFLib.PDFName.of('NeedAppearances'), PDFLib.PDFBool.False);
        } catch (e) {
            console.warn("Erreur d'apparence PDF", e);
        }

        const copiedPages = await mergedPdf.copyPages(subDoc, subDoc.getPageIndices());
        copiedPages.forEach(page => mergedPdf.addPage(page));

        // Nom du fichier PDF
        const noProjetVal = document.getElementById('global-no-projet').value.trim() || 'SANS-NUMERO';
        const rawDateVal = document.getElementById('global-date').value || new Date().toISOString().split('T')[0];
        const techNameVal = document.getElementById('sig-prep-nom')?.value || '';
        const initialsVal = techNameVal.split(' ').filter(n => n).map(n => n[0].toUpperCase()).join('') || 'TECH';
        const echNoVal = document.getElementById('ech-no')?.value.trim() || 'Ech';

        const pdfBytes = await mergedPdf.save();
        const fileName = `Echantillon_${rawDateVal}_${noProjetVal}_${echNoVal}_${initialsVal}.pdf`;

        // BIFURCATION : APPLICATION ANDROID vs WEB
        if (window.Capacitor && window.Capacitor.isNativePlatform()) {
            try {
                const pdfBase64 = await mergedPdf.saveAsBase64(); // 
                const { Filesystem, FileOpener } = window.Capacitor.Plugins;
                
                if (!Filesystem || !FileOpener) {
                    throw new Error("Plugins introuvables. npx cap sync a-t-il été fait ?");
                }
                
                // 1. Sauvegarde silencieuse en cache
                const resultat = await Filesystem.writeFile({
                    path: fileName,
                    data: pdfBase64,
                    directory: 'CACHE',
                    recursive: true
                });

                // 2. Ouverture automatique (lancera Foxit directement si défini par défaut)
                await FileOpener.open({ 
                    filePath: resultat.uri, 
                    contentType: 'application/pdf' 
                });

            } catch (err) {
                console.error(err);
                showToast("Erreur lors de l'enregistrement sur la tablette.", "error");
            }
        } else {
            // COMPORTEMENT WEB ORIGINAL
            const blob = new Blob([pdfBytes], { type: 'application/pdf' });
            const isMacTouch = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
            const isApple = /iPhone|iPad|iPod/i.test(navigator.userAgent) || isMacTouch;
            
            let attemptedShare = false;
            try {
                if (isApple && navigator.share && navigator.canShare) {
                    const file = new File([blob], fileName, { type: 'application/pdf' });
                    if (navigator.canShare({ files: [file] })) {
                        attemptedShare = true;
                        await navigator.share({ files: [file] });
                    }
                }
            } catch (err) { if (err.name !== 'AbortError') attemptedShare = false; }

            if (!attemptedShare) {
                const url = window.URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = fileName;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => window.URL.revokeObjectURL(url), 100);
            }
        }
        
        if (btn) {
            btn.textContent = originalText;
            btn.disabled = false;
        }

    } catch (error) {
        console.error("Erreur lors de l'export PDF :", error);
        showToast("Erreur lors de l'export PDF. Avez-vous ajouté TEMPLATE_ECHSOLGRA dans tpl_echsolgra.js ?", "error");
        const btn = document.getElementById('btn-export-pdf');
        if (btn) {
            btn.textContent = "📄 PDF";
            btn.disabled = false;
        }
    }
}

/*
async function exportToPDF() {
    try {
        const btn = document.getElementById('btn-export-pdf');
        const originalText = btn ? btn.textContent : "📄 PDF";
        if (btn) {
            btn.textContent = "⏳ Génération en cours...";
            btn.disabled = true;
        }

        const mergedPdf = await PDFLib.PDFDocument.create();
        mergedPdf.registerFontkit(fontkit);
        
        const getBuffer = (base64) => {
            const str = window.atob(base64);
            const bytes = new Uint8Array(str.length);
            for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i);
            return bytes.buffer;
        };

        const fontBytes = new Uint8Array(getBuffer(TAHOMA_FONT));
        const tahomaFont = await mergedPdf.embedFont(fontBytes);

        // Assurez-vous que TEMPLATE_ECHSOLGRA est bien défini dans tpl_echsolgra.js !
        const subDoc = await PDFLib.PDFDocument.load(getBuffer(TEMPLATE_ECHSOLGRA));
        subDoc.registerFontkit(fontkit);
        const form = subDoc.getForm();
        
        form.getFields().forEach(field => {
            const pdfName = field.getName();
            const el = document.getElementById(pdfName);
            
            if (el) {
                let val = el.type === 'checkbox' ? el.checked : el.value;
                if (val !== null && val !== undefined && val !== '') {
                    try {
                        if (el.type === 'checkbox') {
                            val ? field.check() : field.uncheck();
                        } else {
                            let finalStr = val.toString();
                            
                            // Logique de point vs virgule
                            const lowerName = pdfName.toLowerCase();
                            const isProjectNumber = lowerName.includes('projet') || lowerName.includes('no-') || lowerName.includes('numero') || lowerName.includes('lot') || lowerName.includes('ech-');
                            
                            if (!isProjectNumber) {
                                finalStr = finalStr.replace(/(\d)\.(\d)/g, '$1,$2'); 
                            }
                            field.setText(finalStr);
                        }
                    } catch (e) {
                        console.warn(`Impossible de remplir le champ ${pdfName}`, e);
                    }
                }
            }
        });

        // Essais « Autres » + remarques : coupés aux mots sur remarques-1 / remarques-2 (110 caractères par ligne).
        // Un ancien modèle à champ unique « remarques » reçoit tout le texte (repli).
        const remEl = document.getElementById('remarques');
        const remText = FormUI.fullText(remEl).replace(/(\d)\.(\d)/g, '$1,$2');
        if (!FormUI.fillPdfLines(form, 'remarques-#', remText, [110, 110])) {
            try { form.getTextField('remarques').setText(remText); } catch (e) {}
        }

        // Mise à jour de l'apparence des champs (Sans "Flatten" pour garder modifiable)
        try {
            const subFont = await subDoc.embedFont(fontBytes);
            form.updateFieldAppearances(subFont);
            if (form.acroForm) form.acroForm.dict.set(PDFLib.PDFName.of('NeedAppearances'), PDFLib.PDFBool.False);
        } catch (e) {
            console.warn("Erreur d'apparence PDF", e);
        }

        const copiedPages = await mergedPdf.copyPages(subDoc, subDoc.getPageIndices());
        copiedPages.forEach(page => mergedPdf.addPage(page));

        // Nom du fichier PDF
        const noProjetVal = document.getElementById('global-no-projet').value.trim() || 'SANS-NUMERO';
        const rawDateVal = document.getElementById('global-date').value || new Date().toISOString().split('T')[0];
        const techNameVal = document.getElementById('sig-prep-nom')?.value || '';
        const initialsVal = techNameVal.split(' ').filter(n => n).map(n => n[0].toUpperCase()).join('') || 'TECH';
        const echNoVal = document.getElementById('ech-no')?.value.trim() || 'Ech';

        const pdfBytes = await mergedPdf.save();
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        const fileName = `Echantillon_${rawDateVal}_${noProjetVal}_${echNoVal}_${initialsVal}.pdf`;

        // ===============================================
        // LOGIQUE SÉPARÉE : APPLE VS ANDROID/PC (CORRIGÉE)
        // ===============================================
        const isMacTouch = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
        const isApple = /iPhone|iPad|iPod/i.test(navigator.userAgent) || isMacTouch;
        
        let attemptedShare = false;
        try {
            // UNIQUEMENT POUR APPLE : On ouvre le menu de partage
            if (isApple && navigator.share && navigator.canShare) {
                const file = new File([blob], fileName, { type: 'application/pdf' });
                if (navigator.canShare({ files: [file] })) {
                    attemptedShare = true;
                    await navigator.share({ files: [file] });
                }
            }
        } catch (err) {
            console.log("Partage annulé ou échoué:", err);
            if (err.name !== 'AbortError') attemptedShare = false;
        }

        // POUR ANDROID ET PC : Téléchargement local forcé
        if (!attemptedShare) {
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => window.URL.revokeObjectURL(url), 100);
        }
        
        if (btn) {
            btn.textContent = originalText;
            btn.disabled = false;
        }

    } catch (error) {
        console.error("Erreur lors de l'export PDF :", error);
        showToast("Erreur lors de l'export PDF. Avez-vous ajouté TEMPLATE_ECHSOLGRA dans tpl_echsolgra.js ?", "error");
        const btn = document.getElementById('btn-export-pdf');
        if (btn) {
            btn.textContent = "📄 PDF";
            btn.disabled = false;
        }
    }
}
*/