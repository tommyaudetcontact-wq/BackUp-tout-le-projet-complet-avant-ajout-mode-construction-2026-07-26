// ==========================================
// MODULE MULTIJOUEUR (PeerJS, Mini-Jeux, Salles & Synchronisation)
// ==========================================

let myPeer = null;
let isHost = true;
let hostConn = null;
let connections = {};
let appartementProprietaire = "";

// ÉTAT DES MINI-JEUX ET PARTICULES VISUELLES
let jeuActif = null; // 'SOCCER', 'BRAWL', 'MICROBES'
let particulesMiniJeux = []; // Effets visuels (étincelles, pop d'impact, explosion)

let etatJeu = {
    typeJeu: null,
    scoreHost: 0,
    scoreGuest: 0,
    viesHost: 3,
    viesGuest: 3,
    cooldownImpactHost: 0,
    cooldownImpactGuest: 0,
    balle: { x: 0, y: 0, vx: 0, vy: 0, radius: 12 },
    buts: [],
    pieceChoisie: null,
    manche: 1,
    projectiles: [],
    microbes: [],
    viesJoueur: 3,
    cooldownImpact: 0
};

// ---------------------------------------------------------
// INITIALISATION RÉSEAU PEERJS
// ---------------------------------------------------------
function initialiserReseauApartment() {
    if (typeof currentUser === 'undefined' || !currentUser) {
        currentUser = localStorage.getItem('brawlUser') || "Joueur_" + Math.floor(Math.random() * 1000);
    }
    
    appartementProprietaire = currentUser;

    if (myPeer && !myPeer.destroyed) {
        myPeer.destroy();
    }

    let baseRoomId = "brawl-apt-" + currentUser.toLowerCase().trim().replace(/\s+/g, '_');
    creerInstancePeer(baseRoomId);
}

function creerInstancePeer(roomId) {
    myPeer = new Peer(roomId);

    myPeer.on('open', (id) => {
        isHost = true;
        appartementProprietaire = currentUser;
        mettreAJourBadgeNet("MON APPARTEMENT 🏠", "bg-warning text-dark");
        
        if (typeof chargerAppartementDepuisSheet === 'function') {
            chargerAppartementDepuisSheet();
        }
        annencerPresenceEnLigne();
        verifierVisibiliteMiniJeux();
    });

    myPeer.on('error', (err) => {
        console.warn("⚠️ PeerJS Note:", err.type);

        if (err.type === 'unavailable-id') {
            let fallbackId = roomId + "-" + Math.random().toString(36).substring(2, 6);
            setTimeout(() => { creerInstancePeer(fallbackId); }, 500);
        } else if (err.type === 'disconnected') {
            if (myPeer && !myPeer.destroyed) myPeer.reconnect();
        }
    });

    myPeer.on('connection', (conn) => {
        let guestId = conn.peer;
        connections[guestId] = conn;

        conn.on('open', () => {
            let planActuel = null;
            if (typeof PIECES !== 'undefined') {
                let listPieces = Object.keys(PIECES).map(k => PIECES[k]);
                planActuel = { pieces: listPieces, cours: typeof cours !== 'undefined' ? cours : [], portes: typeof portes !== 'undefined' ? portes : [] };
            }

            conn.send({
                type: 'INIT_STATE',
                planchers: typeof planchersPieces !== 'undefined' ? planchersPieces : {},
                murs: typeof papiersPeintsMurs !== 'undefined' ? papiersPeintsMurs : {},
                meubles: typeof meublesPlaces !== 'undefined' ? meublesPlaces : [],
                fenetres: typeof fenetresMurs !== 'undefined' ? fenetresMurs : [],
                structureTerrain: planActuel,
                permissionEdition: typeof permissionEditionInvite !== 'undefined' ? permissionEditionInvite : false,
                owner: currentUser
            });

            verifierVisibiliteMiniJeux();
        });

        conn.on('data', (data) => { traiterDonneesReseau(data, conn); });
        conn.on('close', () => { 
            if (typeof otherPlayers !== 'undefined') delete otherPlayers[guestId]; 
            delete connections[guestId]; 
            verifierVisibiliteMiniJeux();
        });
    });
}

function mettreAJourBadgeNet(texte, bgClass) {
    const badge = document.getElementById('netRoleBadge');
    if (badge) {
        badge.innerText = texte;
        badge.className = `badge ${bgClass} brawl-font px-2 py-1`;
    }
}

function annencerPresenceEnLigne() {
    if (typeof APPS_SCRIPT_WEBAPP_URL !== 'undefined' && APPS_SCRIPT_WEBAPP_URL) {
        fetch(`${APPS_SCRIPT_WEBAPP_URL}?action=setPresenceCombat&username=${encodeURIComponent(currentUser)}&status=OUI`, { mode: 'no-cors' })
            .catch(err => console.warn("Erreur présence :", err));
    }
}

function verifierVisibiliteMiniJeux() {
    let nbJoueursConnectes = isHost ? Object.keys(connections).length + 1 : 2;
    let container = document.getElementById('miniJeuxContainer');

    if (container) {
        if (nbJoueursConnectes >= 2) {
            container.classList.remove('d-none');
        } else {
            container.classList.add('d-none');
            if (jeuActif) jeuActif = null;
        }
    }
}

function ouvrirListeJoueursEnLigne() {
    if (typeof APPS_SCRIPT_WEBAPP_URL === 'undefined' || !APPS_SCRIPT_WEBAPP_URL) return;

    let container = document.getElementById('onlinePlayersList');
    if (!container) return;
    container.innerHTML = `<div class="text-warning py-3">⏳ Recherche des membres en ligne...</div>`;

    let modalEl = document.getElementById('onlinePlayersModal');
    if (modalEl) {
        let modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
        modal.show();
    }

    fetch(`${APPS_SCRIPT_WEBAPP_URL}?action=getMembresActifs&username=${encodeURIComponent(currentUser)}`)
        .then(res => res.json())
        .then(membres => {
            container.innerHTML = "";
            if (!Array.isArray(membres) || membres.length === 0) {
                container.innerHTML = `<div class="text-muted py-3">Aucun autre membre n'est connecté pour le moment.</div>`;
                return;
            }

            membres.forEach(m => {
                container.innerHTML += `
                    <div class="d-flex justify-content-between align-items-center bg-dark p-3 rounded mb-2 border border-secondary">
                        <span class="fw-bold fs-5 text-white">👤 ${m}</span>
                        <button class="btn brawl-btn btn-blue px-3 py-1" onclick="visiterAppartement('${m}')">
                            🚪 VISITER
                        </button>
                    </div>`;
            });
        })
        .catch(err => {
            container.innerHTML = `<div class="text-danger py-3">⚠️ Impossible de récupérer la liste.</div>`;
        });
}

function visiterAppartement(targetUsername) {
    if (!myPeer || myPeer.disconnected || myPeer.destroyed) {
        alert("⚠️ Connexion au réseau multijoueur en cours...");
        initialiserReseauApartment();
        return;
    }

    if (targetUsername.toLowerCase() === currentUser.toLowerCase()) {
        retournerMonAppartement();
        return;
    }

    let targetRoomId = "brawl-apt-" + targetUsername.toLowerCase().trim().replace(/\s+/g, '_');
    if (hostConn) hostConn.close();

    hostConn = myPeer.connect(targetRoomId);

    if (!hostConn) {
        alert("⚠️ Impossible d'établir la connexion.");
        return;
    }

    hostConn.on('open', () => {
        isHost = false;
        appartementProprietaire = targetUsername;
        mettreAJourBadgeNet(`APPART DE ${targetUsername.toUpperCase()} 🌐`, "bg-info text-white");

        hostConn.send({ 
            type: 'JOIN', 
            username: currentUser, 
            x: player.x, y: player.y, 
            color: player.color,
            skin: typeof skinEquipe !== 'undefined' ? skinEquipe : null,
            besoins: typeof besoins !== 'undefined' ? besoins : {}
        });

        let modalEl = document.getElementById('onlinePlayersModal');
        if (modalEl) {
            let modal = bootstrap.Modal.getInstance(modalEl);
            if (modal) modal.hide();
        }
        verifierVisibiliteMiniJeux();
    });

    hostConn.on('data', (data) => { traiterDonneesReseau(data, hostConn); });
    hostConn.on('close', () => {
        alert("🚪 Vous avez quitté l'appartement de " + targetUsername);
        retournerMonAppartement();
    });
}

function retournerMonAppartement() {
    if (hostConn) { hostConn.close(); hostConn = null; }
    isHost = true;
    appartementProprietaire = currentUser;
    mettreAJourBadgeNet("MON APPARTEMENT 🏠", "bg-warning text-dark");
    
    if (typeof chargerAppartementDepuisSheet === 'function') {
        chargerAppartementDepuisSheet();
    }

    let modalEl = document.getElementById('onlinePlayersModal');
    if (modalEl) {
        let modal = bootstrap.Modal.getInstance(modalEl);
        if (modal) modal.hide();
    }
    verifierVisibiliteMiniJeux();
}

function retransmettreATous(data, passPeerId = null) {
    if (!isHost) return;
    Object.keys(connections).forEach(id => {
        if (id !== passPeerId && connections[id] && connections[id].open) {
            connections[id].send(data);
        }
    });
}

function envoyerDonneesMulti(data) {
    if (isHost) {
        retransmettreATous(data);
    } else if (hostConn && hostConn.open) {
        hostConn.send(data);
    }
}

function ouvrirModeConstructionHote() {
    if (isHost) {
        envoyerDonneesMulti({ type: 'HOST_CONSTRUCTION_ALERT' });
        window.location.href = `construction.html?user=${encodeURIComponent(currentUser)}&apt=${encodeURIComponent(typeof currentAptId !== 'undefined' ? currentAptId : 'apt_1')}`;
    }
}

// ---------------------------------------------------------
// TRAITEMENT DU RÉSEAU & SYNCHRONISATION
// ---------------------------------------------------------
function traiterDonneesReseau(data, conn) {
    if (data.type === 'HOST_CONSTRUCTION_ALERT') {
        alert("⚠️ L'hôte est entré en mode construction ! Vous devez retourner dans votre appartement.");
        retournerMonAppartement();
    }
    else if (data.type === 'INIT_STATE') {
        if (data.planchers && typeof planchersPieces !== 'undefined') planchersPieces = data.planchers;
        if (data.murs && typeof papiersPeintsMurs !== 'undefined') papiersPeintsMurs = data.murs;
        if (data.meubles && typeof meublesPlaces !== 'undefined') meublesPlaces = data.meubles;
        if (data.fenetres && typeof fenetresMurs !== 'undefined') fenetresMurs = data.fenetres;
        
        if (data.structureTerrain && typeof reconstruireMondeDepuisPlan === 'function') {
            let st = typeof data.structureTerrain === 'string' ? JSON.parse(data.structureTerrain) : data.structureTerrain;
            reconstruireMondeDepuisPlan(st);
        }
        if (typeof permissionEditionInvite !== 'undefined') permissionEditionInvite = !!data.permissionEdition;
    }
    else if (data.type === 'PROPOSE_GAME') {
        let nomJeu = data.jeu === 'SOCCER' ? '⚽ SOCCER' : (data.jeu === 'BRAWL' ? '🥊 BRAWL 1v1' : '🦠 INVASION DE MICROBES');
        let accepte = confirm(`🎮 ${data.demandeur} te propose une partie de ${nomJeu} ! Acceptes-tu ?`);
        
        envoyerDonneesMulti({
            type: 'RESPONSE_GAME',
            accepte: accepte,
            jeu: data.jeu,
            pieceId: data.pieceId
        });
    }
    else if (data.type === 'RESPONSE_GAME') {
        if (isHost) {
            if (data.accepte) {
                lancerPartieLiaisonSynchronisee(data.jeu, data.pieceId);
            } else {
                envoyerDonneesMulti({ type: 'GAME_REJECTED' });
                alert("❌ La proposition de partie a été refusée.");
            }
        }
    }
    else if (data.type === 'GAME_REJECTED') {
        alert("❌ La proposition de partie a été refusée.");
    }
    else if (data.type === 'START_GAME_SYNC') {
        jeuActif = data.jeu;
        etatJeu = data.etat;
    }
    else if (data.type === 'GAME_OVER') {
        jeuActif = null;
        etatJeu = null;
        alert(data.message);
    }
    else if (data.type === 'GAME_STATE') {
        etatJeu = data.etat;
        if (data.etat) jeuActif = data.etat.typeJeu;
        else jeuActif = null;
    }
    else if (data.type === 'SPAWN_PARTICLES') {
        ajouterEffetImpactVisuel(data.x, data.y, data.couleur, data.taille);
    }
    else if (data.type === 'SHOOT_BRAWL') {
        if (isHost && etatJeu) {
            etatJeu.projectiles.push(data.projectile);
        }
    }
    else if (data.type === 'JOIN' || data.type === 'POS_UPDATE') {
        if (isHost) retransmettreATous(data, conn.peer);
        let pId = data.peerId || conn.peer;
        if (typeof otherPlayers !== 'undefined') {
            if (!otherPlayers[pId]) {
                otherPlayers[pId] = { 
                    username: data.username, x: data.x, y: data.y, 
                    color: data.color || '#ff0055', skin: data.skin || null,
                    dir: data.dir || 'down', moving: data.moving || false, animTimer: 0
                };
            } else {
                otherPlayers[pId].x = data.x; otherPlayers[pId].y = data.y;
                otherPlayers[pId].skin = data.skin || otherPlayers[pId].skin;
                otherPlayers[pId].dir = data.dir || otherPlayers[pId].dir;
                otherPlayers[pId].moving = data.moving || false;
            }
        }
        verifierVisibiliteMiniJeux();
    }
}

// ---------------------------------------------------------
// GESTION DES ANIMATIONS & PARTICULES D'IMPACT
// ---------------------------------------------------------
function ajouterEffetImpactVisuel(x, y, couleur = "#FFF200", nbParticules = 12) {
    for (let i = 0; i < nbParticules; i++) {
        let angle = Math.random() * Math.PI * 2;
        let vitesse = 2 + Math.random() * 5;
        particulesMiniJeux.push({
            x: x,
            y: y,
            vx: Math.cos(angle) * vitesse,
            vy: Math.sin(angle) * vitesse,
            radius: 3 + Math.random() * 3,
            couleur: couleur,
            life: 20
        });
    }
}

function diffuserParticules(x, y, couleur, nb = 12) {
    ajouterEffetImpactVisuel(x, y, couleur, nb);
    envoyerDonneesMulti({
        type: 'SPAWN_PARTICLES',
        x: x, y: y, couleur: couleur, taille: nb
    });
}

function mettreAJourParticules() {
    for (let i = particulesMiniJeux.length - 1; i >= 0; i--) {
        let p = particulesMiniJeux[i];
        p.x += p.vx;
        p.y += p.vy;
        p.radius *= 0.92;
        p.life--;
        if (p.life <= 0 || p.radius < 0.5) {
            particulesMiniJeux.splice(i, 1);
        }
    }
}

// ---------------------------------------------------------
// DÉMARRAGE ET PROPOSITION DES MINI-JEUX
// ---------------------------------------------------------

function demanderDemarrageJeu(typeJeu) {
    if (Object.keys(PIECES).length === 0) {
        alert("⚠️ Vous devez avoir au moins une pièce dessinée !");
        return;
    }

    if (typeJeu === 'MICROBES' && Object.keys(PIECES).length < 2) {
        alert("⚠️ Le mode Invasion de Microbes nécessite au moins 2 pièces !");
        return;
    }

    let pKeys = Object.keys(PIECES);
    let targetPieceId = pKeys[0];

    envoyerDonneesMulti({
        type: 'PROPOSE_GAME',
        demandeur: currentUser,
        jeu: typeJeu,
        pieceId: targetPieceId
    });

    alert("⏳ Proposition envoyée ! En attente de la confirmation de l'autre joueur...");
}

function lancerPartieLiaisonSynchronisee(typeJeu, pieceId) {
    let p = PIECES[pieceId];

    let butHauteur = 80;
    let butLargeur = 25;
    let centreY = p.y + (p.h / 2) - (butHauteur / 2);

    let nouvelEtat = {
        typeJeu: typeJeu,
        scoreHost: 0,
        scoreGuest: 0,
        viesHost: 3,
        viesGuest: 3,
        cooldownImpactHost: 0,
        cooldownImpactGuest: 0,
        pieceChoisie: p,
        balle: { x: p.x + p.w / 2, y: p.y + p.h / 2, vx: 0, vy: 0, radius: 12 },
        buts: [
            { x: p.x + 12, y: centreY, w: butLargeur, h: butHauteur, side: 'gauche' },
            { x: p.x + p.w - 12 - butLargeur, y: centreY, w: butLargeur, h: butHauteur, side: 'droite' }
        ],
        manche: 1,
        projectiles: [],
        microbes: [],
        viesJoueur: 3,
        cooldownImpact: 0
    };

    if (typeJeu === 'MICROBES') {
        let pKeys = Object.keys(PIECES).filter(k => k !== p.id);
        let nbMicrobes = 3;
        for (let i = 0; i < nbMicrobes; i++) {
            let randomPiece = PIECES[pKeys[Math.floor(Math.random() * pKeys.length)]];
            nouvelEtat.microbes.push({
                id: 'm_' + Date.now() + '_' + i,
                x: randomPiece.x + Math.random() * (randomPiece.w - 30),
                y: randomPiece.y + Math.random() * (randomPiece.h - 30),
                speed: 0.6 + Math.random() * 0.4,
                hp: 1,
                variant: (i % 3) + 1
            });
        }
    }

    jeuActif = typeJeu;
    etatJeu = nouvelEtat;

    envoyerDonneesMulti({
        type: 'START_GAME_SYNC',
        jeu: typeJeu,
        etat: nouvelEtat
    });
}

function tirBrawlJoystick(dirX, dirY) {
    if (!jeuActif || (jeuActif !== 'BRAWL' && jeuActif !== 'MICROBES')) return;

    let proj = {
        x: player.x,
        y: player.y,
        vx: dirX * 8,
        vy: dirY * 8,
        owner: currentUser,
        radius: 10,
        life: 120
    };

    if (isHost) {
        if (etatJeu) etatJeu.projectiles.push(proj);
    } else {
        envoyerDonneesMulti({ type: 'SHOOT_BRAWL', projectile: proj });
    }
}

function genererVagueMicrobes() {
    etatJeu.microbes = [];
    let pKeys = Object.keys(PIECES).filter(k => k !== etatJeu.pieceChoisie.id);
    let nbMicrobes = etatJeu.manche * 3;

    for (let i = 0; i < nbMicrobes; i++) {
        let randomPiece = PIECES[pKeys[Math.floor(Math.random() * pKeys.length)]];
        etatJeu.microbes.push({
            id: 'm_' + Date.now() + '_' + i,
            x: randomPiece.x + Math.random() * (randomPiece.w - 30),
            y: randomPiece.y + Math.random() * (randomPiece.h - 30),
            speed: 0.6 + Math.random() * 0.4,
            hp: 1,
            variant: (i % 3) + 1
        });
    }
}

function donnerDixSous() {
    if (typeof APPS_SCRIPT_WEBAPP_URL !== 'undefined' && currentUser) {
        fetch(`${APPS_SCRIPT_WEBAPP_URL}?action=attribuerArgent&username=${encodeURIComponent(currentUser)}&money=0.10`)
            .then(res => res.json())
            .then(() => {
                if (typeof rafraichirDonneesJoueur === 'function') rafraichirDonneesJoueur();
            });
    }
}

function mettreAJourBoucleJeu() {
    mettreAJourParticules();

    if (!jeuActif || !etatJeu) return;

    if (isHost) {
        // --- 1. SOCCER LOGIQUE & COLLISION STRICTE DES BUTS ---
        if (jeuActif === 'SOCCER') {
            let b = etatJeu.balle;
            b.x += b.vx;
            b.y += b.vy;
            b.vx *= 0.96;
            b.vy *= 0.96;

            let p = etatJeu.pieceChoisie;
            let epaisseurMur = 12;

            // Rebond sur les Murs Nord et Sud
            if (b.y - b.radius < p.y + epaisseurMur) { b.y = p.y + epaisseurMur + b.radius; b.vy *= -0.8; }
            if (b.y + b.radius > p.y + p.h - epaisseurMur) { b.y = p.y + p.h - epaisseurMur - b.radius; b.vy *= -0.8; }

            // GESTION COLLISION DES BUTS GAUCHE ET DROITE
            etatJeu.buts.forEach(but => {
                let estGauche = (but.side === 'gauche');
                let faceEntreeX = estGauche ? but.x + but.w : but.x; // Seule l'ouverture avant valide le but

                // Si la balle arrive DANS la zone du but en hauteur
                if (b.y >= but.y && b.y <= but.y + but.h) {
                    // Si elle passe par LA FACE AVANT -> MARQUE UN BUT
                    let aTraverseFaceAvant = estGauche ? (b.x - b.radius <= faceEntreeX && b.x + b.radius >= but.x)
                                                       : (b.x + b.radius >= faceEntreeX && b.x - b.radius <= but.x + but.w);

                    if (aTraverseFaceAvant) {
                        diffuserParticules(b.x, b.y, "#FFF200", 25);
                        if (estGauche) etatJeu.scoreGuest++;
                        else etatJeu.scoreHost++;

                        b.x = etatJeu.pieceChoisie.x + etatJeu.pieceChoisie.w / 2;
                        b.y = etatJeu.pieceChoisie.y + etatJeu.pieceChoisie.h / 2;
                        b.vx = 0; b.vy = 0;

                        if (etatJeu.scoreHost >= 3 || etatJeu.scoreGuest >= 3) {
                            terminerPartieSynchro(etatJeu.scoreHost >= 3 ? "L'Hôte" : "L'Invité");
                        }
                    }
                } else {
                    // Si elle tape les POTEAUX HAUT OU BAS du but -> Rebond
                    if (b.x >= but.x && b.x <= but.x + but.w) {
                        if (Math.abs(b.y - but.y) < b.radius || Math.abs(b.y - (but.y + but.h)) < b.radius) {
                            b.vy *= -0.85;
                            diffuserParticules(b.x, b.y, "#ffffff", 8);
                        }
                    }
                }
            });

            // Rebond sur Murs Est/Ouest hors des ouvertures de buts
            if (b.x - b.radius < p.x + epaisseurMur) {
                let dansOuverture = etatJeu.buts.some(but => b.y >= but.y && b.y <= but.y + but.h);
                if (!dansOuverture) { b.x = p.x + epaisseurMur + b.radius; b.vx *= -0.8; }
            }

            if (b.x + b.radius > p.x + p.w - epaisseurMur) {
                let dansOuverture = etatJeu.buts.some(but => b.y >= but.y && b.y <= but.y + but.h);
                if (!dansOuverture) { b.x = p.x + p.w - epaisseurMur - b.radius; b.vx *= -0.8; }
            }

            // KICK DE LA BALLE PAR UN JOUEUR + ANIMATION D'IMPACT
            let pList = [player, ...Object.values(otherPlayers)];
            pList.forEach(pObj => {
                let dist = Math.hypot(pObj.x - b.x, pObj.y - b.y);
                if (dist < (pObj.radius || 14) + b.radius) {
                    let angle = Math.atan2(b.y - pObj.y, b.x - pObj.x);
                    b.vx = Math.cos(angle) * 8.5;
                    b.vy = Math.sin(angle) * 8.5;

                    // PARTICULES D'IMPACT DU KICK
                    diffuserParticules((pObj.x + b.x) / 2, (pObj.y + b.y) / 2, "#10D010", 10);
                }
            });
        }

        // --- 2. BRAWL & MICROBES LOGIQUE ---
        if (jeuActif === 'BRAWL' || jeuActif === 'MICROBES') {
            if (etatJeu.cooldownImpactHost > 0) etatJeu.cooldownImpactHost--;
            if (etatJeu.cooldownImpactGuest > 0) etatJeu.cooldownImpactGuest--;

            for (let i = etatJeu.projectiles.length - 1; i >= 0; i--) {
                let proj = etatJeu.projectiles[i];
                proj.x += proj.vx;
                proj.y += proj.vy;
                proj.life--;

                if (proj.life <= 0) {
                    etatJeu.projectiles.splice(i, 1);
                    continue;
                }

                // COLLISION BRAWL + IMPACT VISUEL & PERTE DE VIE
                if (jeuActif === 'BRAWL') {
                    let pList = [{ id: 'host', obj: player }, ...Object.keys(otherPlayers).map(k => ({ id: 'guest', obj: otherPlayers[k] }))];
                    
                    pList.forEach(pObj => {
                        let esHostObj = (pObj.id === 'host');
                        let tireurEsAutre = (esHostObj && proj.owner !== currentUser) || (!esHostObj && proj.owner === currentUser);

                        if (tireurEsAutre && Math.hypot(pObj.obj.x - proj.x, pObj.obj.y - proj.y) < 22) {
                            diffuserParticules(proj.x, proj.y, "#FF007F", 16);

                            if (esHostObj && etatJeu.cooldownImpactHost <= 0) {
                                etatJeu.viesHost--;
                                etatJeu.cooldownImpactHost = 20;
                                etatJeu.projectiles.splice(i, 1);
                            } else if (!esHostObj && etatJeu.cooldownImpactGuest <= 0) {
                                etatJeu.viesGuest--;
                                etatJeu.cooldownImpactGuest = 20;
                                etatJeu.projectiles.splice(i, 1);
                            }

                            if (etatJeu.viesHost <= 0 || etatJeu.viesGuest <= 0) {
                                terminerPartieSynchro(etatJeu.viesHost > 0 ? "L'Hôte" : "L'Invité");
                            }
                        }
                    });
                }

                // COLLISION MICROBES + IMPACT D'ÉCLATEMENT
                if (jeuActif === 'MICROBES') {
                    for (let j = etatJeu.microbes.length - 1; j >= 0; j--) {
                        let mic = etatJeu.microbes[j];
                        if (Math.hypot(mic.x - proj.x, mic.y - proj.y) < 25) {
                            diffuserParticules(mic.x, mic.y, "#10D010", 18);
                            mic.hp -= 1;
                            etatJeu.projectiles.splice(i, 1);
                            if (mic.hp <= 0) etatJeu.microbes.splice(j, 1);
                            break;
                        }
                    }
                }
            }

            if (jeuActif === 'MICROBES') {
                if (etatJeu.microbes.length === 0) {
                    alert(`🎉 Manche ${etatJeu.manche} réussie ! +0.10 $ gagnés !`);
                    donnerDixSous();
                    etatJeu.manche++;
                    genererVagueMicrobes();
                }

                if (etatJeu.cooldownImpact > 0) etatJeu.cooldownImpact--;

                let tousLesJoueurs = [player, ...Object.values(otherPlayers)];

                etatJeu.microbes.forEach(mic => {
                    let cible = player;
                    let angle = Math.atan2(cible.y - mic.y, cible.x - mic.x);
                    mic.x += Math.cos(angle) * mic.speed;
                    mic.y += Math.sin(angle) * mic.speed;

                    tousLesJoueurs.forEach(pObj => {
                        if (Math.hypot(pObj.x - mic.x, pObj.y - mic.y) < 20 && etatJeu.cooldownImpact <= 0) {
                            diffuserParticules(pObj.x, pObj.y, "#FF007F", 20);
                            etatJeu.viesJoueur--;
                            etatJeu.cooldownImpact = 30;
                            
                            if (etatJeu.viesJoueur <= 0) {
                                terminerPartieDefaiteMicrobesSynchro(etatJeu.manche);
                            }
                        }
                    });
                });
            }
        }

        envoyerDonneesMulti({ type: 'GAME_STATE', etat: etatJeu });
    }
}

function terminerPartieSynchro(gagnantNom) {
    let msg = `🎉 Victoire de ${gagnantNom} ! Récompense : +0.10 $ (10 sous)`;
    donnerDixSous();

    jeuActif = null;
    etatJeu = null;

    envoyerDonneesMulti({ type: 'GAME_OVER', message: msg });
    alert(msg);
}

function terminerPartieDefaiteMicrobesSynchro(mancheAtteinte) {
    let msg = `💀 Défaite ! Vous avez été contaminé après 3 attaques de microbes ! (Manches atteintes : ${mancheAtteinte})`;

    jeuActif = null;
    etatJeu = null;

    envoyerDonneesMulti({ type: 'GAME_OVER', message: msg });
    alert(msg);
}

// ---------------------------------------------------------
// DESSINS VECTORIELS / SVG DIRECTS ET PARTICULES SUR CANVAS
// ---------------------------------------------------------

function dessinerButSoccerSVG(ctx, b) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
    ctx.fillRect(b.x, b.y, b.w, b.h);

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    for (let x = b.x; x <= b.x + b.w; x += 5) {
        ctx.beginPath(); ctx.moveTo(x, b.y); ctx.lineTo(x, b.y + b.h); ctx.stroke();
    }
    for (let y = b.y; y <= b.y + b.h; y += 7) {
        ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, y); ctx.stroke();
    }

    ctx.strokeStyle = (b.side === 'gauche') ? "#00A6FF" : "#FF007F";
    ctx.lineWidth = 4;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.restore();
}

function dessinerBallonSoccerSVG(ctx, x, y, radius) {
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#000000";
    ctx.stroke();

    ctx.fillStyle = "#000000";
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
        let a = (i * 72 - 18) * Math.PI / 180;
        let px = Math.cos(a) * (radius * 0.45);
        let py = Math.sin(a) * (radius * 0.45);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < 5; i++) {
        let a = (i * 72 - 18) * Math.PI / 180;
        let px = Math.cos(a) * (radius * 0.45);
        let py = Math.sin(a) * (radius * 0.45);
        let edgeX = Math.cos(a) * radius;
        let edgeY = Math.sin(a) * radius;

        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(edgeX, edgeY);
        ctx.stroke();
    }

    ctx.restore();
}

function dessinerBalleBrawlSVG(ctx, p) {
    ctx.save();
    ctx.translate(p.x, p.y);

    let r = p.radius || 10;
    ctx.fillStyle = "#FF007F";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#FFF200";
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.3, r * 0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
}

function dessinerMicrobeSVG(ctx, m) {
    ctx.save();
    ctx.translate(m.x, m.y);

    let couleur = (m.variant === 1) ? "#10D010" : ((m.variant === 2) ? "#FF007F" : "#00A6FF");

    ctx.fillStyle = couleur;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        let angle = (i * 45) * Math.PI / 180;
        let dist = 14 + ((i % 2 === 0) ? 4 : -2);
        let px = Math.cos(angle) * dist;
        let py = Math.sin(angle) * dist;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#000";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(-5, -3, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(5, -3, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.arc(-4, -3, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(6, -3, 1.5, 0, Math.PI * 2); ctx.fill();

    ctx.restore();
}

// RENDU DES PARTICULES ET ÉTINCELLES SUR LE CANVAS
function dessinerParticules(ctx) {
    particulesMiniJeux.forEach(p => {
        ctx.save();
        ctx.fillStyle = p.couleur;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    });
}

// ---------------------------------------------------------
// RENDU GLOBAL DES MINI-JEUX
// ---------------------------------------------------------
function dessinerRenduMiniJeux(ctx) {
    // 1. Toujours dessiner les particules d'impact
    dessinerParticules(ctx);

    if (!jeuActif || !etatJeu) return;

    if (jeuActif === 'SOCCER') {
        etatJeu.buts.forEach(b => dessinerButSoccerSVG(ctx, b));
        dessinerBallonSoccerSVG(ctx, etatJeu.balle.x, etatJeu.balle.y, etatJeu.balle.radius);

        ctx.save();
        ctx.fillStyle = "#FFF200";
        ctx.font = "bold 20px Luckiest Guy";
        ctx.textAlign = "center";
        let p = etatJeu.pieceChoisie;
        if (p) {
            ctx.fillText(`⚽ HÔTE : ${etatJeu.scoreHost}  |  INVITÉ : ${etatJeu.scoreGuest}`, p.x + p.w / 2, p.y + 30);
        }
        ctx.restore();
    }

    if (jeuActif === 'BRAWL' || jeuActif === 'MICROBES') {
        etatJeu.projectiles.forEach(p => dessinerBalleBrawlSVG(ctx, p));

        if (jeuActif === 'BRAWL') {
            ctx.save();
            ctx.fillStyle = "#FFF200";
            ctx.font = "bold 18px Luckiest Guy";
            ctx.textAlign = "center";
            ctx.fillText(`🥊 HÔTE ❤️ ${etatJeu.viesHost}/3  |  INVITÉ ❤️ ${etatJeu.viesGuest}/3`, player.x, player.y - 60);
            ctx.restore();
        }
    }

    if (jeuActif === 'MICROBES') {
        etatJeu.microbes.forEach(m => dessinerMicrobeSVG(ctx, m));

        ctx.save();
        ctx.fillStyle = "#FF007F";
        ctx.font = "bold 16px Luckiest Guy";
        ctx.fillText(`🦠 MANCHE : ${etatJeu.manche} | ❤️ VIES : ${etatJeu.viesJoueur}/3`, player.x - 60, player.y - 65);
        ctx.restore();
    }
}