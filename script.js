// ==========================================
// CONFIGURATION ET MOTEUR DU JEU
// ==========================================

var APPS_SCRIPT_WEBAPP_URL = window.APPS_SCRIPT_WEBAPP_URL || "https://script.google.com/macros/s/AKfycbw7GPlKb5au9RwFj-vPrj8-OjId3jbYposI-zkkCkjJDcL2qRypAhhC1wkdjxJZ9vmxHA/exec";
const GITHUB_USERNAME = "tommyaudetcontact-wq";
const REPO_SPRITES = "appartements-assets";
const ASSETS_BASE_URL = `https://${GITHUB_USERNAME}.github.io/${REPO_SPRITES}/`;

let currentUser = null;
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let imagesCache = {};

function chargerImage(url) {
    if (!url) return null;
    if (imagesCache[url]) return imagesCache[url];
    let img = new Image();
    img.crossOrigin = "Anonymous";
    img.src = url;
    imagesCache[url] = img;
    return img;
}

// LOGIQUE D'AUTHENTIFICATION AU DÉMARRAGE
window.addEventListener('DOMContentLoaded', () => {
    let savedUser = localStorage.getItem('brawlUser');
    if (savedUser) {
        currentUser = savedUser;
        demarrerPartieAppartement();
    } else {
        chargerMembresPourSelect();
    }
});

function chargerMembresPourSelect() {
    fetch(`${APPS_SCRIPT_WEBAPP_URL}?action=getMembres`)
        .then(res => res.json())
        .then(membres => {
            let select = document.getElementById('usernameSelect');
            select.innerHTML = '<option value="">-- Choisis ton nom --</option>';
            if (Array.isArray(membres)) {
                membres.forEach(m => {
                    let name = m.Nom || m;
                    if (name && name !== 'Admin') {
                        select.innerHTML += `<option value="${name}">${name}</option>`;
                    }
                });
            }
        })
        .catch(err => {
            let errEl = document.getElementById('loginError');
            if (errEl) errEl.innerText = "Erreur de connexion au serveur.";
        });
}

function handleLoginAppartement() {
    let selected = document.getElementById('usernameSelect').value;
    if (!selected) {
        let errEl = document.getElementById('loginError');
        if (errEl) errEl.innerText = "Veuillez sélectionner un membre.";
        return;
    }

    currentUser = selected;
    localStorage.setItem('brawlUser', currentUser);
    localStorage.setItem('brawlRole', 'joueur');

    demarrerPartieAppartement();
}

function demarrerPartieAppartement() {
    let loginP = document.getElementById('loginPage');
    let gameW = document.getElementById('game-wrapper');
    if (loginP) loginP.classList.add('d-none');
    if (gameW) gameW.classList.remove('d-none');

    let savedSkin = localStorage.getItem('brawlSkin_' + currentUser);
    if (savedSkin) {
        skinEquipe = savedSkin;
        if (typeof player !== 'undefined') player.skin = savedSkin;
    }

    if (typeof initialiserReseauApartment === 'function') {
        initialiserReseauApartment();
    }
    requestAnimationFrame(gameLoop);
}

function retournerAuMenuPrincipal() {
    window.location.href = "https://tommyaudetcontact-wq.github.io/brawlTasks2.0/";
}

// ---------------------------------------------------------
// STRUCTURATION DYNAMIQUE DES PIÈCES ET MURS
// ---------------------------------------------------------
let PIECES = {};
let murs = [];
let cours = [];
let portes = [];
let asphaltes = []; 

const HAUTEUR_MUR = 45;

let planchersPieces = {};
let meublesPlaces = [];
let curseurMouse = { x: 400, y: 300 };

let appartementCharge = false;

function subtractInterval(a, b, c, d) {
    if (d <= a || c >= b) return [[a, b]];
    let res = [];
    if (c > a) res.push([a, Math.max(a, c)]);
    if (d < b) res.push([Math.min(b, d), b]);
    return res;
}

function reconstruireMondeDepuisPlan(plan) {
    try {
        PIECES = {};
        murs = [];
        cours = [];
        portes = [];
        asphaltes = [];

        if (!plan) {
            appartementCharge = true;
            return;
        }

        if (Array.isArray(plan.cours)) cours = plan.cours;
        if (Array.isArray(plan.asphaltes)) asphaltes = plan.asphaltes;
        if (Array.isArray(plan.portes)) portes = plan.portes;

        let mursSupprimes = Array.isArray(plan.mursSupprimes) ? plan.mursSupprimes : [];

        if (!Array.isArray(plan.pieces) || plan.pieces.length === 0) {
            appartementCharge = true;
            return;
        }

        let epaisseur = 12;

        // 1. Enregistrer toutes les pièces et réinitialiser les rallonges de coins
        plan.pieces.forEach((p, idx) => {
            let pId = p.id || ('p_' + idx);
            PIECES[pId] = {
                id: pId,
                nom: `Pièce ${idx + 1}`,
                x: p.x || 0, y: p.y || 0, w: p.w || 120, h: p.h || 120,
                colorDefault: '#b0bec5'
            };
            p._extHaut = 0;
            p._extBas = 0;
            p._extGauche = 0;
            p._extDroite = 0;
        });

        // 2. Traitement géométrique des bordures & détection des rallonges d'angle
        plan.pieces.forEach((p1, idx1) => {
            let p1Id = p1.id || ('p_' + idx1);

            let segsNord = [[p1.x, p1.x + p1.w]];
            let segsSud = [[p1.x, p1.x + p1.w]];
            let segsOuest = [[p1.y, p1.y + p1.h]];
            let segsEst = [[p1.y, p1.y + p1.h]];

            plan.pieces.forEach((p2, idx2) => {
                if (idx1 === idx2) return;

                // --- A) CONTACT HORIZONTAL (Murs Sud / Nord) ---
                if (Math.abs((p1.y + p1.h) - p2.y) < 15) {
                    let jonctionY = p1.y + p1.h;
                    let startContact = Math.max(p1.x, p2.x);
                    let endContact = Math.min(p1.x + p1.w, p2.x + p2.w);

                    if (startContact < endContact) {
                        let estRetire = mursSupprimes.some(ms => 
                            Math.abs(ms.y1 - jonctionY) < 35 && (ms.x1 <= endContact + 15 && ms.x2 >= startContact - 15)
                        );

                        if (estRetire) {
                            segsSud = segsSud.flatMap(s => subtractInterval(s[0], s[1], startContact, endContact));
                            p2._extHaut = epaisseur;
                        } else {
                            if (idx1 > idx2) {
                                segsSud = segsSud.flatMap(s => subtractInterval(s[0], s[1], startContact, endContact));
                            }
                        }
                    }
                }

                if (Math.abs(p1.y - (p2.y + p2.h)) < 15) {
                    let jonctionY = p1.y;
                    let startContact = Math.max(p1.x, p2.x);
                    let endContact = Math.min(p1.x + p1.w, p2.x + p2.w);

                    if (startContact < endContact) {
                        let estRetire = mursSupprimes.some(ms => 
                            Math.abs(ms.y1 - jonctionY) < 35 && (ms.x1 <= endContact + 15 && ms.x2 >= startContact - 15)
                        );

                        if (estRetire) {
                            segsNord = segsNord.flatMap(s => subtractInterval(s[0], s[1], startContact, endContact));
                            p2._extBas = epaisseur;
                        } else {
                            if (idx1 > idx2) {
                                segsNord = segsNord.flatMap(s => subtractInterval(s[0], s[1], startContact, endContact));
                            }
                        }
                    }
                }

                // --- B) CONTACT VERTICAL (Murs Est / Ouest) ---
                if (Math.abs((p1.x + p1.w) - p2.x) < 15) {
                    let jonctionX = p1.x + p1.w;
                    let startContact = Math.max(p1.y, p2.y);
                    let endContact = Math.min(p1.y + p1.h, p2.y + p2.h);

                    if (startContact < endContact) {
                        let estRetire = mursSupprimes.some(ms => 
                            Math.abs(ms.x1 - jonctionX) < 35 && (ms.y1 <= endContact + 15 && ms.y2 >= startContact - 15)
                        );

                        if (estRetire) {
                            segsEst = segsEst.flatMap(s => subtractInterval(s[0], s[1], startContact, endContact));
                            p2._extGauche = epaisseur;
                        } else {
                            if (idx1 > idx2) {
                                segsEst = segsEst.flatMap(s => subtractInterval(s[0], s[1], startContact, endContact));
                            }
                        }
                    }
                }

                if (Math.abs(p1.x - (p2.x + p2.w)) < 15) {
                    let jonctionX = p1.x;
                    let startContact = Math.max(p1.y, p2.y);
                    let endContact = Math.min(p1.y + p1.h, p2.y + p2.h);

                    if (startContact < endContact) {
                        let estRetire = mursSupprimes.some(ms => 
                            Math.abs(ms.x1 - jonctionX) < 35 && (ms.y1 <= endContact + 15 && ms.y2 >= startContact - 15)
                        );

                        if (estRetire) {
                            segsOuest = segsOuest.flatMap(s => subtractInterval(s[0], s[1], startContact, endContact));
                            p2._extDroite = epaisseur;
                        } else {
                            if (idx1 > idx2) {
                                segsOuest = segsOuest.flatMap(s => subtractInterval(s[0], s[1], startContact, endContact));
                            }
                        }
                    }
                }
            });

            // 3. Génération des Murs avec rallonge de coin UNIQUEMENT sur l'ouverture
            segsNord.forEach(s => { 
                if (s[1] - s[0] > 5) {
                    let xPos = (s[0] === p1.x) ? p1.x - p1._extGauche : s[0];
                    let xEnd = (s[1] === p1.x + p1.w) ? p1.x + p1.w + p1._extDroite : s[1];
                    murs.push({ id: `m_${p1Id}_n_${s[0]}`, x: xPos, y: p1.y, w: xEnd - xPos, h: epaisseur, dir: 'H', pieceOwner: p1Id }); 
                }
            });

            segsSud.forEach(s => { 
                if (s[1] - s[0] > 5) {
                    let xPos = (s[0] === p1.x) ? p1.x - p1._extGauche : s[0];
                    let xEnd = (s[1] === p1.x + p1.w) ? p1.x + p1.w + p1._extDroite : s[1];
                    murs.push({ id: `m_${p1Id}_s_${s[0]}`, x: xPos, y: p1.y + p1.h - epaisseur, w: xEnd - xPos, h: epaisseur, dir: 'H', pieceOwner: p1Id }); 
                }
            });

            segsOuest.forEach(s => { 
                if (s[1] - s[0] > 5) {
                    let yPos = (s[0] === p1.y) ? p1.y - p1._extHaut : s[0];
                    let yEnd = (s[1] === p1.y + p1.h) ? p1.y + p1.h + p1._extBas : s[1];
                    murs.push({ id: `m_${p1Id}_o_${s[0]}`, x: p1.x, y: yPos, w: epaisseur, h: yEnd - yPos, dir: 'V', pieceOwner: p1Id }); 
                }
            });

            segsEst.forEach(s => { 
                if (s[1] - s[0] > 5) {
                    let yPos = (s[0] === p1.y) ? p1.y - p1._extHaut : s[0];
                    let yEnd = (s[1] === p1.y + p1.h) ? p1.y + p1.h + p1._extBas : s[1];
                    murs.push({ id: `m_${p1Id}_e_${s[0]}`, x: p1.x + p1.w - epaisseur, y: yPos, w: epaisseur, h: yEnd - yPos, dir: 'V', pieceOwner: p1Id }); 
                }
            });
        });

        // 4. Découpage des ouvertures pour les portes
        let mursFinaux = [];
        murs.forEach(m => {
            let segmentsDuMur = [m];
            portes.forEach(pt => {
                let nouveauxSegments = [];
                let ptMargeX = pt.x - 4, ptMargeW = pt.w + 8;
                let ptMargeY = pt.y - 4, ptMargeH = pt.h + 8;

                segmentsDuMur.forEach(seg => {
                    let chevauchementX = (ptMargeX < seg.x + seg.w && ptMargeX + ptMargeW > seg.x);
                    let chevauchementY = (ptMargeY < seg.y + seg.h && ptMargeY + ptMargeH > seg.y);

                    if (chevauchementX && chevauchementY) {
                        if (seg.dir === 'H' && (!pt.cote || pt.cote === 'haut' || pt.cote === 'bas' || pt.cote === 'tous')) {
                            let cGW = ptMargeX - seg.x;
                            let cDX = ptMargeX + ptMargeW;
                            let cDW = (seg.x + seg.w) - cDX;
                            if (cGW > 5) nouveauxSegments.push({ id: seg.id + '_g', x: seg.x, y: seg.y, w: cGW, h: seg.h, dir: 'H', pieceOwner: seg.pieceOwner });
                            if (cDW > 5) nouveauxSegments.push({ id: seg.id + '_d', x: cDX, y: seg.y, w: cDW, h: seg.h, dir: 'H', pieceOwner: seg.pieceOwner });
                        } else if (seg.dir === 'V' && (!pt.cote || pt.cote === 'gauche' || pt.cote === 'droite' || pt.cote === 'tous')) {
                            let cHH = ptMargeY - seg.y;
                            let cBY = ptMargeY + ptMargeH;
                            let cBH = (seg.y + seg.h) - cBY;
                            if (cHH > 5) nouveauxSegments.push({ id: seg.id + '_h', x: seg.x, y: seg.y, w: seg.w, h: cHH, dir: 'V', pieceOwner: seg.pieceOwner });
                            if (cBH > 5) nouveauxSegments.push({ id: seg.id + '_b', x: seg.x, y: cBY, w: seg.w, h: cBH, dir: 'V', pieceOwner: seg.pieceOwner });
                        } else {
                            nouveauxSegments.push(seg);
                        }
                    } else {
                        nouveauxSegments.push(seg);
                    }
                });
                segmentsDuMur = nouveauxSegments;
            });
            mursFinaux.push(...segmentsDuMur);
        });

        murs = mursFinaux;

        if (plan.pieces[0]) {
            player.x = plan.pieces[0].x + plan.pieces[0].w / 2;
            player.y = plan.pieces[0].y + plan.pieces[0].h / 2;
        }
    } catch (err) {
        console.error("⚠️ Erreur lors de la reconstruction :", err);
    } finally {
        appartementCharge = true;
    }
}

function viderMondeAppartement() {
    PIECES = {};
    murs = [];
    cours = [];
    portes = [];

    setTimeout(() => {
        if (confirm("🏠 Cet appartement n'a encore aucune pièce ! Veux-tu ouvrir le Mode Construction pour dessiner ton appartement ?")) {
            if (typeof ouvrirModeConstruction === 'function') {
                ouvrirModeConstruction();
            } else {
                window.location.href = `construction.html?user=${encodeURIComponent(currentUser)}&apt=${encodeURIComponent(typeof currentAptId !== 'undefined' ? currentAptId : 'apt_1')}`;
            }
        }
    }, 400);
}

function estUneFenetre(item) {
    if (!item || !item.type) return false;
    let t = item.type.toLowerCase();
    return t.includes('fenet') || t.includes('fenêt');
}

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    ctx.imageSmoothingEnabled = false;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

let player = {
    x: 200, y: 200, radius: 14, speed: 3.2,
    dir: 'down', moving: false, animTimer: 0, color: '#00a6ff',
    skin: null
};

let otherPlayers = {};

// JOYSTICK TACTILE
const joystickContainer = document.getElementById('joystick-container');
const joystickKnob = document.getElementById('joystick-knob');
let joystickVector = { x: 0, y: 0 };
let joystickActive = false;

function handleTouchJoystick(e) {
    let touch = e.touches[0];
    if (!touch || !joystickContainer) return;

    let rect = joystickContainer.getBoundingClientRect();
    let centerX = rect.left + rect.width / 2;
    let centerY = rect.top + rect.height / 2;

    let dx = touch.clientX - centerX;
    let dy = touch.clientY - centerY;
    let dist = Math.hypot(dx, dy);
    let maxRadius = 38;

    if (dist > 0) {
        let clampedDist = Math.min(dist, maxRadius);
        let angle = Math.atan2(dy, dx);
        let knobX = Math.cos(angle) * clampedDist;
        let knobY = Math.sin(angle) * clampedDist;

        if (joystickKnob) joystickKnob.style.transform = `translate(${knobX}px, ${knobY}px)`;
        joystickVector.x = dx / dist;
        joystickVector.y = dy / dist;
        joystickActive = true;
    }
}

function resetJoystick() {
    // Tir en relâchant le joystick en mode Brawl / Microbes
    if (joystickActive && typeof tirBrawlJoystick === 'function') {
        if (joystickVector.x !== 0 || joystickVector.y !== 0) {
            tirBrawlJoystick(joystickVector.x, joystickVector.y);
        }
    }

    if (joystickKnob) joystickKnob.style.transform = `translate(0px, 0px)`;
    joystickVector = { x: 0, y: 0 };
    joystickActive = false;
}

if (joystickContainer) {
    joystickContainer.addEventListener('touchstart', handleTouchJoystick, { passive: false });
    joystickContainer.addEventListener('touchmove', handleTouchJoystick, { passive: false });
    joystickContainer.addEventListener('touchend', resetJoystick);
    joystickContainer.addEventListener('touchcancel', resetJoystick);
}

// DRAG ET SÉLECTION EN MODE ÉDITEUR
let isDraggingMeuble = false;

function ObtenirCoordonneesMonde(clientX, clientY, appliqueDecalage = false) {
    let decalageY = appliqueDecalage ? 80 : 0;
    return {
        x: player.x + (clientX - canvas.width / 2),
        y: player.y + ((clientY - decalageY) - canvas.height / 2)
    };
}

function demarrerDrag(clientX, clientY) {
    if (!modeEditeur || !peutEditer()) return;

    let posExacte = ObtenirCoordonneesMonde(clientX, clientY, false);
    let posAjustee = ObtenirCoordonneesMonde(clientX, clientY, true);

    if (meubleEnModePlacement) {
        curseurMouse.x = posAjustee.x;
        curseurMouse.y = posAjustee.y;
        isDraggingMeuble = true;
    } else {
        if (verifierSelectionMeubleExistant(posExacte.x, posExacte.y)) {
            isDraggingMeuble = true;
            curseurMouse.x = posAjustee.x;
            curseurMouse.y = posAjustee.y;
        } else if (texturePlancherSelectionnee) {
            let murSurvole = obtenirMurSurvole(posExacte.x, posExacte.y);
            if (murSurvole) {
                murCibleEdition = murSurvole;
                pieceCibleEdition = null;
                document.getElementById('editor-target-name').innerText = "Mur : " + murSurvole.id;
            } else {
                let piece = obtenirPieceSurvolee(posExacte.x, posExacte.y);
                if (piece) {
                    pieceCibleEdition = piece;
                    murCibleEdition = null;
                    document.getElementById('editor-target-name').innerText = "Pièce : " + piece.nom;
                } else {
                    let toucheGazon = cours.some(c => posExacte.x >= c.x && posExacte.x <= c.x + c.w && posExacte.y >= c.y && posExacte.y <= c.y + c.h);
                    if (toucheGazon) {
                        pieceCibleEdition = { id: 'terrain_gazon', nom: 'Gazon du Terrain' };
                        murCibleEdition = null;
                        document.getElementById('editor-target-name').innerText = "Terrain : Gazon";
                    }
                }
            }
        }
    }
}

function deplacerDrag(clientX, clientY) {
    if (isDraggingMeuble && meubleEnModePlacement) {
        let posAjustee = ObtenirCoordonneesMonde(clientX, clientY, true);
        curseurMouse.x = posAjustee.x;
        curseurMouse.y = posAjustee.y;
    }
}

function arreterDrag() { isDraggingMeuble = false; }

canvas.addEventListener('mousedown', (e) => demarrerDrag(e.clientX, e.clientY));
canvas.addEventListener('mousemove', (e) => deplacerDrag(e.clientX, e.clientY));
canvas.addEventListener('mouseup', arreterDrag);

canvas.addEventListener('touchstart', (e) => {
    if (e.target === canvas && e.touches.length > 0) {
        demarrerDrag(e.touches[0].clientX, e.touches[0].clientY);
    }
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
    if (isDraggingMeuble && e.touches.length > 0) {
        deplacerDrag(e.touches[0].clientX, e.touches[0].clientY);
    }
}, { passive: false });

canvas.addEventListener('touchend', arreterDrag);

// GESTION DES BESOINS
let besoins = { faim: 100, vessie: 100, energie: 100, hygiene: 100 };
let interactionActive = null; 
let actionEnCours = false;
let tempsActionDebut = 0;
let dureeActionTotale = 3000;
let tempsSansAlerte = 0;

function degraderBesoins(deltaTime) {
    besoins.faim = Math.max(0, besoins.faim - (100 / 600) * deltaTime);
    besoins.vessie = Math.max(0, besoins.vessie - (100 / 480) * deltaTime);
    besoins.energie = Math.max(0, besoins.energie - (100 / 900) * deltaTime);
    besoins.hygiene = Math.max(0, besoins.hygiene - (100 / 600) * deltaTime);

    let estDansLeRouge = (besoins.faim < 25 || besoins.vessie < 25 || besoins.energie < 25 || besoins.hygiene < 25);
    
    if (estDansLeRouge) {
        tempsSansAlerte = 0;
    } else {
        tempsSansAlerte += deltaTime;
        if (tempsSansAlerte >= 60) {
            attribuerRecompenseBonSoin();
            tempsSansAlerte = 0;
        }
    }

    mettreAJourHUD();
}

function attribuerRecompenseBonSoin() {
    if (typeof APPS_SCRIPT_WEBAPP_URL !== 'undefined' && APPS_SCRIPT_WEBAPP_URL && currentUser) {
        let gain = 0.10;
        if (typeof argentJoueur !== 'undefined') argentJoueur += gain;
        else argentJoueur = gain;

        if (typeof misaJourAffichageArgent === 'function') misaJourAffichageArgent();

        fetch(`${APPS_SCRIPT_WEBAPP_URL}?action=attribuerArgent&username=${encodeURIComponent(currentUser)}&money=0.10`)
            .then(res => res.json())
            .catch(err => console.error("⚠️ Erreur ajout argent :", err));
    }
}

function mettreAJourHUD() {
    const hudMoney = document.getElementById('hudUserMoney');
    if (hudMoney && typeof argentJoueur !== 'undefined') {
        hudMoney.innerText = argentJoueur.toFixed(2) + " $";
    }

    gererBarreBesoin('barFaim', 'valFaim', besoins.faim, 'bg-info');
    gererBarreBesoin('barEnergie', 'valEnergie', besoins.energie, 'bg-warning');
    gererBarreBesoin('barVessie', 'valVessie', besoins.vessie, 'bg-primary');
    gererBarreBesoin('barHygiene', 'valHygiene', besoins.hygiene, 'bg-success');
}

function gererBarreBesoin(barId, valId, valeur, colorClassDefaut) {
    const bar = document.getElementById(barId);
    const valTxt = document.getElementById(valId);
    if (!bar || !valTxt) return;

    valTxt.innerText = Math.round(valeur) + "%";
    bar.style.width = valeur + "%";

    if (valeur < 25) {
        bar.className = "need-bar-fill need-danger-alert";
    } else {
        bar.className = "need-bar-fill " + colorClassDefaut;
    }
}

function detecterInteractions() {
    if (modeEditeur) {
        if (actionEnCours) quitterAction();
        let promptBox = document.getElementById('interaction-prompt');
        if (promptBox) promptBox.style.display = 'none';
        return;
    }

    if (actionEnCours) {
        let promptBox = document.getElementById('interaction-prompt');
        if (promptBox) promptBox.style.display = 'flex';
        return;
    }

    let interactionTrouvee = null;

    for (let m of meublesPlaces) {
        if (estUneFenetre(m)) continue;
        let dist = Math.hypot(player.x - m.x, player.y - m.y);
        let rayonInteraction = Math.max(45, (m.w * (m.scale || 1)) / 2 + 25);

        if (dist < rayonInteraction) {
            let typeClean = (m.type || '').toLowerCase();

            if (typeClean === 'four' || typeClean === 'fours') interactionTrouvee = { type: 'manger', label: 'CUISINER 🍳' };
            else if (typeClean === 'lits') interactionTrouvee = { type: 'dormir', label: 'DORMIR 🛏️' };
            else if (typeClean === 'toilettes') interactionTrouvee = { type: 'toilette', label: 'TOILETTE 🚽' };
            else if (typeClean === 'douche' || typeClean === 'douches') interactionTrouvee = { type: 'douche', label: 'DOUCHE 🚿' };

            if (interactionTrouvee) break;
        }
    }

    const promptBox = document.getElementById('interaction-prompt');
    const btn = document.getElementById('btnInteraction');

    if (interactionTrouvee && promptBox && btn) {
        interactionActive = interactionTrouvee.type;
        btn.innerText = interactionTrouvee.label;
        btn.className = "btn brawl-btn btn-green fs-6";
        promptBox.style.display = 'flex';
    } else if (promptBox) {
        interactionActive = null;
        promptBox.style.display = 'none';
    }
}

function quitterAction() {
    actionEnCours = false;
    const progressBox = document.getElementById('actionProgressBox');
    const progressBar = document.getElementById('actionProgressBar');
    if (progressBox) progressBox.style.display = 'none';
    if (progressBar) progressBar.style.width = "0%";
    detecterInteractions();
}

function executerInteraction() {
    if (actionEnCours) {
        quitterAction();
        return;
    }

    if (!interactionActive) return;

    actionEnCours = true;
    tempsActionDebut = performance.now();
    let pBox = document.getElementById('actionProgressBox');
    if (pBox) pBox.style.display = 'block';
    
    const btn = document.getElementById('btnInteraction');
    if (btn) {
        btn.innerText = "ARRÊTER ❌";
        btn.className = "btn brawl-btn btn-pink fs-6";
    }
}

function gererProgressionAction(maintenant) {
    if (!actionEnCours) return;

    let ecoule = maintenant - tempsActionDebut;
    let ratio = Math.min(1.0, ecoule / dureeActionTotale);

    let pBar = document.getElementById('actionProgressBar');
    if (pBar) pBar.style.width = (ratio * 100) + "%";

    if (ratio >= 1.0) {
        if (interactionActive === 'manger') besoins.faim = Math.min(100, besoins.faim + 50);
        else if (interactionActive === 'dormir') besoins.energie = Math.min(100, besoins.energie + 50);
        else if (interactionActive === 'toilette') besoins.vessie = Math.min(100, besoins.vessie + 50);
        else if (interactionActive === 'douche') besoins.hygiene = Math.min(100, besoins.hygiene + 50);

        quitterAction();
    }
}

function obtenirPieceSurvolee(x, y) {
    for (let k in PIECES) {
        let p = PIECES[k];
        if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) return p;
    }
    return null;
}

function obtenirMurSurvole(x, y) {
    for (let m of murs) {
        if (x >= m.x - 5 && x <= m.x + m.w + 5 && y >= m.y - HAUTEUR_MUR - 5 && y <= m.y + m.h + 5) return m;
    }
    return null;
}

function checkCollision(nx, ny) {
    for (let m of murs) {
        if (nx + player.radius > m.x && nx - player.radius < m.x + m.w &&
            ny + player.radius > m.y && ny - player.radius < m.y + m.h) {
            return true;
        }
    }
    return false;
}

function dessinerSolPiece(piece) {
    let textData = planchersPieces[piece.id];

    if (texturePlancherSelectionnee && pieceCibleEdition && pieceCibleEdition.id === piece.id) {
        let slider = document.getElementById('tileSizeSlider');
        let val = slider ? parseFloat(slider.value) / 100.0 : 0.2;
        textData = { url: texturePlancherSelectionnee, scale: val };
    }

    if (textData) {
        let img = chargerImage(textData.url);
        if (img && img.complete && img.naturalWidth !== 0) {
            let pattern = ctx.createPattern(img, 'repeat');
            let scaleFactor = (200 / img.naturalWidth) * textData.scale;
            
            let matrix = new DOMMatrix().scale(scaleFactor, scaleFactor);
            pattern.setTransform(matrix);

            ctx.fillStyle = pattern;
            ctx.fillRect(piece.x, piece.y, piece.w, piece.h);
            return;
        }
    }

    ctx.fillStyle = piece.colorDefault;
    ctx.fillRect(piece.x, piece.y, piece.w, piece.h);
}

function dessinerMur(m) {
    ctx.save();

    let enTrainDInstallerFenetre = false;
    if (typeof meubleEnModePlacement !== 'undefined' && meubleEnModePlacement && meubleEnModePlacement.type) {
        if (estUneFenetre(meubleEnModePlacement)) enTrainDInstallerFenetre = true;
    }

    let alpha = 1.0;

    if (!enTrainDInstallerFenetre) {
        let closestX_Player = Math.max(m.x, Math.min(player.x, m.x + m.w));
        let closestY_Player = Math.max(m.y - HAUTEUR_MUR, Math.min(player.y, m.y + m.h));
        let distPlayer = Math.hypot(player.x - closestX_Player, player.y - closestY_Player);

        let distMin = distPlayer;

        if (typeof meubleEnModePlacement !== 'undefined' && meubleEnModePlacement) {
            let closestX_Cursor = Math.max(m.x, Math.min(curseurMouse.x, m.x + m.w));
            let closestY_Cursor = Math.max(m.y - HAUTEUR_MUR, Math.min(curseurMouse.y, m.y + m.h));
            let distCursor = Math.hypot(curseurMouse.x - closestX_Cursor, curseurMouse.y - closestY_Cursor);
            distMin = Math.min(distPlayer, distCursor);
        }

        let maxDist = 70;
        if (distMin < maxDist) {
            let ratio = distMin / maxDist;
            alpha = Math.max(0.25, ratio);
        }
    }

    ctx.globalAlpha = alpha;

    let facadeX = m.x;
    let facadeY = m.y - HAUTEUR_MUR;
    let facadeW = m.w;
    let facadeH = m.h + HAUTEUR_MUR;

    let parentId = m.id.split('_g')[0].split('_d')[0].split('_h')[0].split('_b')[0];
    let textData = papiersPeintsMurs[m.id] || papiersPeintsMurs[parentId] || (papiersPeintsMurs[m.pieceOwner]);

    if (typeof texturePlancherSelectionnee !== 'undefined' && texturePlancherSelectionnee && 
        typeof murCibleEdition !== 'undefined' && murCibleEdition && 
        (murCibleEdition.id === m.id || murCibleEdition.id === parentId)) {
        let slider = document.getElementById('tileSizeSlider');
        let sliderVal = slider ? parseFloat(slider.value) / 100.0 : 0.2;
        textData = { url: texturePlancherSelectionnee, scale: sliderVal };
    }

    if (textData && textData.url) {
        let img = chargerImage(textData.url);
        if (img && img.complete && img.naturalWidth !== 0) {
            let pattern = ctx.createPattern(img, 'repeat');
            let scaleFactor = (80 / img.naturalWidth) * (textData.scale || 0.2);
            let matrix = new DOMMatrix().scale(scaleFactor, scaleFactor);
            pattern.setTransform(matrix);

            ctx.fillStyle = pattern;
            ctx.fillRect(facadeX, facadeY, facadeW, facadeH);
        } else {
            ctx.fillStyle = "#5d4037";
            ctx.fillRect(facadeX, facadeY, facadeW, facadeH);
        }
    } else {
        ctx.fillStyle = "#5d4037";
        ctx.fillRect(facadeX, facadeY, facadeW, facadeH);
    }

    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.lineWidth = 2;
    ctx.strokeRect(facadeX, facadeY, facadeW, facadeH);

    ctx.fillStyle = "#3e2723";
    ctx.fillRect(m.x, m.y - HAUTEUR_MUR, m.w, Math.min(10, m.h));
    ctx.strokeRect(m.x, m.y - HAUTEUR_MUR, m.w, Math.min(10, m.h));

    let fenetresSurCeMur = meublesPlaces.filter(item => {
        if (!estUneFenetre(item)) return false;
        let hw = (item.w * (item.scale || 1)) / 2;
        let hh = (item.h * (item.scale || 1)) / 2;
        return (item.x + hw >= m.x && item.x - hw <= m.x + m.w &&
                item.y + hh >= m.y - HAUTEUR_MUR - 15 && item.y - hh <= m.y + m.h + 15);
    });

    fenetresSurCeMur.forEach(f => {
        let imgFen = chargerImage(f.url);
        let curW = Math.round(f.w * (f.scale || 1));
        let curH = Math.round(f.h * (f.scale || 1));

        ctx.save();
        ctx.translate(Math.round(f.x), Math.round(f.y));
        ctx.rotate((f.rotation || 0) * Math.PI / 180);

        if (imgFen && imgFen.complete && imgFen.naturalWidth !== 0) {
            ctx.drawImage(imgFen, -curW / 2, -curH / 2, curW, curH);
        } else {
            ctx.fillStyle = "#81d4fa";
            ctx.fillRect(-curW / 2, -curH / 2, curW, curH);
        }
        ctx.restore();
    });

    ctx.restore();
}

// Texture du terrain par défaut
const DEFAULT_TERRAIN_URL = `${ASSETS_BASE_URL}Terrain/Gazon_1.png`;

function dessinerGazonUnifie() {
    if (!Array.isArray(cours) || cours.length === 0) return;

    ctx.save();

    // 1. Définir le chemin de découpe combinant toutes les zones de cour
    ctx.beginPath();
    cours.forEach(c => {
        ctx.rect(c.x, c.y, c.w, c.h);
    });

    // 2. Récupérer la texture personnalisée du terrain si disponible
    let terrainData = typeof planchersPieces !== 'undefined' ? planchersPieces['terrain_gazon'] : null;

    if (texturePlancherSelectionnee && pieceCibleEdition && pieceCibleEdition.id === 'terrain_gazon') {
        let slider = document.getElementById('tileSizeSlider');
        let val = slider ? parseFloat(slider.value) / 100.0 : 0.25;
        terrainData = { url: texturePlancherSelectionnee, scale: val };
    }

    let urlTexture = (terrainData && terrainData.url) ? terrainData.url : DEFAULT_TERRAIN_URL;
    let scaleVal = (terrainData && terrainData.scale) ? terrainData.scale : 0.25;

    let img = chargerImage(urlTexture);

    if (img && img.complete && img.naturalWidth !== 0) {
        let pattern = ctx.createPattern(img, 'repeat');
        let scaleFactor = (200 / img.naturalWidth) * scaleVal;
        
        let matrix = new DOMMatrix().scale(scaleFactor, scaleFactor);
        pattern.setTransform(matrix);

        ctx.fillStyle = pattern;
        ctx.fill();
    } else {
        ctx.fillStyle = "#2e7d32";
        ctx.fill();
    }

    ctx.restore();
}

function dessinerAppartementEtEntites() {
    // 1. GAZON EXTERIEUR UNIFIÉ
    dessinerGazonUnifie();

    // 2. ASPHALTE EXTERIEUR
    if (typeof asphaltes !== 'undefined' && Array.isArray(asphaltes)) {
        asphaltes.forEach(a => {
            ctx.fillStyle = "#37474f";
            ctx.fillRect(a.x, a.y, a.w, a.h);
            ctx.strokeStyle = "#78909c";
            ctx.lineWidth = 2;
            ctx.strokeRect(a.x, a.y, a.w, a.h);
        });
    }

    // 3. SOLS DES PIÈCES
    if (typeof PIECES === 'object') {
        Object.keys(PIECES).forEach(k => dessinerSolPiece(PIECES[k]));
    }

    // 4. APERÇU ÉDITEUR (Planchers / Murs ciblés)
    if (typeof modeEditeur !== 'undefined' && modeEditeur && texturePlancherSelectionnee) {
        if (pieceCibleEdition) {
            ctx.save();
            if (pieceCibleEdition.id === 'terrain_gazon') {
                ctx.fillStyle = "rgba(46, 125, 50, 0.2)";
                cours.forEach(c => {
                    ctx.fillRect(c.x, c.y, c.w, c.h);
                    ctx.strokeStyle = "#10D010"; 
                    ctx.lineWidth = 4;
                    ctx.strokeRect(c.x, c.y, c.w, c.h);
                });
            } else {
                ctx.fillStyle = "rgba(0, 166, 255, 0.2)";
                ctx.fillRect(pieceCibleEdition.x, pieceCibleEdition.y, pieceCibleEdition.w, pieceCibleEdition.h);
                ctx.strokeStyle = "#10D010"; 
                ctx.lineWidth = 4;
                ctx.strokeRect(pieceCibleEdition.x, pieceCibleEdition.y, pieceCibleEdition.w, pieceCibleEdition.h);
            }
            ctx.restore();
        } else if (murCibleEdition) {
            ctx.save();
            ctx.strokeStyle = "#FFF200"; 
            ctx.lineWidth = 5;
            ctx.strokeRect(murCibleEdition.x - 2, murCibleEdition.y - HAUTEUR_MUR - 2, murCibleEdition.w + 4, murCibleEdition.h + HAUTEUR_MUR + 4);
            ctx.restore();
        }
    }

    // 5. RENDU UNIFIÉ PAR Z-INDEX (Y-SORTING STRICT)
    let listeRendu = [];

    // A) Les Murs
    murs.forEach(m => {
        listeRendu.push({
            type: 'mur',
            yBase: m.y + m.h,
            data: m
        });
    });

    // B) Les Meubles (hors fenêtres)
    meublesPlaces.filter(m => !estUneFenetre(m)).forEach(m => {
        let hautMeuble = (m.h || 60) * (m.scale || 1);
        listeRendu.push({
            type: 'meuble',
            yBase: m.y + hautMeuble / 2,
            data: m
        });
    });

    // C) Le Joueur Principal
    if (currentUser && appartementCharge) {
        listeRendu.push({
            type: 'joueur_local',
            yBase: player.y + (player.radius || 14),
            data: player
        });
    }

    // D) Les Autres Joueurs en Ligne
    Object.keys(otherPlayers).forEach(id => {
        let op = otherPlayers[id];
        listeRendu.push({
            type: 'joueur_distant',
            yBase: op.y + (op.radius || 14),
            data: op
        });
    });

    // TRI PAR PROFONDEUR Y
    listeRendu.sort((a, b) => a.yBase - b.yBase);

    // DESSIN DES ÉLÉMENTS DANS L'ORDRE
    listeRendu.forEach(item => {
        if (item.type === 'mur') {
            dessinerMur(item.data);
        } else if (item.type === 'meuble') {
            dessinerUnMeuble(item.data);
        } else if (item.type === 'joueur_local') {
            dessinerPersonnage(player, currentUser, false);
        } else if (item.type === 'joueur_distant') {
            let op = item.data;
            if (op.moving) op.animTimer = (op.animTimer || 0) + 1;
            dessinerPersonnage(op, op.username, true);
        }
    });

    // 6. MEUBLE EN COURS DE PLACEMENT
    if (typeof meubleEnModePlacement !== 'undefined' && meubleEnModePlacement) {
        let curW = Math.round((meubleEnModePlacement.w || 60) * (meubleEnModePlacement.scale || 1));
        let curH = Math.round((meubleEnModePlacement.h || 60) * (meubleEnModePlacement.scale || 1));

        ctx.save();
        ctx.translate(Math.round(curseurMouse.x), Math.round(curseurMouse.y));
        ctx.rotate((meubleEnModePlacement.rotation || 0) * Math.PI / 180);
        ctx.globalAlpha = 0.85;

        let img = chargerImage(meubleEnModePlacement.url);
        if (img && img.complete && img.naturalWidth !== 0) {
            ctx.drawImage(img, -curW / 2, -curH / 2, curW, curH);
        } else {
            ctx.fillStyle = "#10D010"; 
            ctx.fillRect(-curW / 2, -curH / 2, curW, curH);
        }

        ctx.strokeStyle = "#FFF200"; 
        ctx.lineWidth = 3;
        ctx.strokeRect(-curW / 2, -curH / 2, curW, curH);
        ctx.restore();
    }

    // 7. MISE À JOUR DE LA PHYSIQUE ET DE LA BOUCLE DE JEU MULTIJOUEUR
    if (typeof mettreAJourBoucleJeu === 'function') {
        mettreAJourBoucleJeu();
    }
}

function dessinerUnMeuble(m) {
    let img = chargerImage(m.url);
    let curW = Math.round(m.w * (m.scale || 1));
    let curH = Math.round(m.h * (m.scale || 1));

    ctx.save();
    ctx.translate(Math.round(m.x), Math.round(m.y));
    ctx.rotate((m.rotation || 0) * Math.PI / 180);

    if (img && img.complete && img.naturalWidth !== 0) {
        ctx.drawImage(img, -curW / 2, -curH / 2, curW, curH);
    } else {
        ctx.fillStyle = "#ff7043"; 
        ctx.fillRect(-curW / 2, -curH / 2, curW, curH);
    }
    ctx.restore();
}

function dessinerPersonnage(p, name, isOther = false) {
    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(p.y));

    let skinActif = p.skin || (p === player ? skinEquipe : null);

    if (skinActif) {
        let frameIndex = p.moving ? (Math.floor(p.animTimer / 10) % 3) + 1 : 1;
        
        let dirKeyword = "Face";
        if (p.dir === 'up') dirKeyword = "Back";
        else if (p.dir === 'down') dirKeyword = "Face";
        else if (p.dir === 'left') dirKeyword = "Gauche";
        else if (p.dir === 'right') dirKeyword = "Droite";

        let spriteFileName = `${skinActif}${dirKeyword}${frameIndex}.png`;
        let spriteUrl = `${ASSETS_BASE_URL}skins/${skinActif}/${spriteFileName}`;
        let imgSkin = chargerImage(spriteUrl);

        if (imgSkin && imgSkin.complete && imgSkin.naturalWidth !== 0) {
            let BASE_W = 50;
            let BASE_H = 80;

            let ratio = imgSkin.naturalWidth / imgSkin.naturalHeight;
            let drawW = BASE_W;
            let drawH = BASE_H;

            if (ratio > (BASE_W / BASE_H)) {
                drawH = BASE_W / ratio;
            } else {
                drawW = BASE_H * ratio;
            }

            drawW = Math.round(drawW);
            drawH = Math.round(drawH);

            ctx.drawImage(imgSkin, -drawW / 2, -drawH / 2, drawW, drawH);
        } else {
            dessinerPersonnageVectoriel(p);
        }
    } else {
        dessinerPersonnageVectoriel(p);
    }

    ctx.restore();

    if (isOther && p.actionEnCours && p.interactionType) {
        let icone = "💬";
        if (p.interactionType === 'manger') icone = "🍳";
        else if (p.interactionType === 'dormir') icone = "💤";
        else if (p.interactionType === 'toilette') icone = "🚽";
        else if (p.interactionType === 'douche') icone = "🚿";

        ctx.fillStyle = "#FFF200";
        ctx.font = "bold 14px Montserrat";
        ctx.textAlign = "center";
        ctx.fillText(icone, Math.round(p.x), Math.round(p.y) - 52);
    }

    ctx.fillStyle = "#000"; ctx.font = "bold 10px Montserrat"; ctx.textAlign = "center";
    ctx.fillText(name.toUpperCase(), Math.round(p.x), Math.round(p.y) - 38);
}

function dessinerPersonnageVectoriel(p) {
    let bounceY = p.moving ? Math.sin(p.animTimer * 0.2) * 3 : 0;
    ctx.beginPath(); ctx.ellipse(0, 16, 14, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fill();

    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.roundRect(-10, -10 + bounceY, 20, 22, 5); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = "#000"; ctx.stroke();

    ctx.beginPath(); ctx.arc(0, -16 + bounceY, 10, 0, Math.PI * 2);
    ctx.fillStyle = "#ffdbac"; ctx.fill(); ctx.stroke();
}

let lastTime = performance.now();
let lastSendTime = 0;

function gameLoop(time) {
    let deltaTime = (time - lastTime) / 1000;
    lastTime = time;

    player.moving = false;
    let dx = 0, dy = 0;

    if (appartementCharge && joystickActive && !actionEnCours && !meubleEnModePlacement && !isDraggingMeuble) {
        dx = joystickVector.x;
        dy = joystickVector.y;
    }

    if (appartementCharge && (dx !== 0 || dy !== 0)) {
        if (actionEnCours) quitterAction();

        player.moving = true;
        player.animTimer++;

        if (Math.abs(dx) > Math.abs(dy)) {
            player.dir = dx > 0 ? 'right' : 'left';
        } else {
            player.dir = dy > 0 ? 'down' : 'up';
        }

        let moveStep = player.speed;
        let nextX = player.x + dx * moveStep;
        let nextY = player.y + dy * moveStep;

        if (!checkCollision(nextX, player.y)) player.x = nextX;
        if (!checkCollision(player.x, nextY)) player.y = nextY;
    } else {
        player.animTimer = 0;
    }

    if (appartementCharge) {
        degraderBesoins(deltaTime);
        detecterInteractions();
        gererProgressionAction(time);
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    
    // APPLICATION DE LA TRANSLATION CAMÉRA DU MONDE
    ctx.translate(Math.round(canvas.width / 2 - player.x), Math.round(canvas.height / 2 - player.y));

    // 1. DESSIN DE L'APPARTEMENT ET DES ENTITÉS
    dessinerAppartementEtEntites();

    // 2. DESSIN DES MINI-JEUX (SOCCER, BRAWL, MICROBES) DANS LE REPERE DU MONDE
    if (typeof dessinerRenduMiniJeux === 'function') {
        dessinerRenduMiniJeux(ctx);
    }

    // 3. DESSIN DES PERSONNAGES
    Object.keys(otherPlayers).forEach(id => {
        let op = otherPlayers[id];
        if (op.moving) op.animTimer = (op.animTimer || 0) + 1;
        dessinerPersonnage(op, op.username, true);
    });

    if (currentUser && appartementCharge) {
        dessinerPersonnage(player, currentUser, false);
    }

    ctx.restore();

    if (appartementCharge && time > lastSendTime + 40) {
        let payload = {
            type: 'POS_UPDATE',
            username: currentUser,
            x: Math.round(player.x),
            y: Math.round(player.y),
            color: player.color,
            skin: skinEquipe,
            dir: player.dir,
            moving: player.moving,
            actionEnCours: actionEnCours,
            interactionType: interactionActive,
            peerId: typeof myPeer !== 'undefined' && myPeer ? myPeer.id : null
        };

        if (typeof envoyerDonneesMulti === 'function') {
            envoyerDonneesMulti(payload);
        }
        lastSendTime = time;
    }

    requestAnimationFrame(gameLoop);
}