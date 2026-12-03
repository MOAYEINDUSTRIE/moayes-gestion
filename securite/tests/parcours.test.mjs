// Parcours réel de Gestion Pro V3.5 sur l'émulateur Firebase (aucune donnée réelle) :
// reprise de moayes/v2_data, deux téléphones qui saisissent en même temps, suppression, droits du vendeur,
// fiche incomplète bloquée avant envoi, copie de sauvegarde, troisième téléphone avec d'anciennes données.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const NS = 'moayes-industrie-default-rtdb', DB = 'http://127.0.0.1:9000', AU = 'http://127.0.0.1:9099';
const URL = 'http://127.0.0.1:8099/index.html?emu=1';
mkdirSync('captures', { recursive: true });
let ok = 0, ko = 0;
const t = (nom, v, info) => { if (v){ ok++; console.log('✔ ' + nom); } else { ko++; console.log('✘ ' + nom + (info !== undefined ? ' — ' + JSON.stringify(info).slice(0, 300) : '')); } };
const rest = async (chemin, methode = 'GET', corps) => { const r = await fetch(`${DB}/${chemin}.json?ns=${NS}`, { method: methode, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) }); return r.json(); };
const compte = async (email) => { const r = await fetch(`${AU}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'motdepasse1', returnSecureToken: true }) }); return (await r.json()).localId; };
const attendre = async (pg, expr, ms = 15000) => { const fin = Date.now() + ms; while (Date.now() < fin){ try { if (await pg.evaluate(expr)) return true; } catch(e){} await pg.waitForTimeout(250); } return false; };

const uP = await compte('moayepos@gmail.com'), uV = await compte('vendeur@test.ci');
await rest('moayes/v2_comptes/' + uV, 'PUT', { nom: 'Koffi', email: 'vendeur@test.ci', role: 'vendeur', actif: true });
const clients = [1, 2, 3].map(i => ({ id: 'CL000' + i, nom: 'CLIENT ' + i, type: 'Restaurant', credit: 0 }));
const ventes = [1, 2, 3, 4, 5].map(i => ({ date: '2026-11-2' + i, client: 'CLIENT ' + (1 + i % 3), idClient: 'CL000' + (1 + i % 3), qty: i * 2, prix: 500, montant: i * 1000, paye: 'O', produit: 'ATTIEKE' }));
const charges = [{ date: '2026-11-20', cat: 'Transport', montant: 3000 }, { date: '2026-11-21', cat: 'Gaz', montant: 5000 }];
const ancien = { clients, ventes, charges, reglements: [], production: [], achats: [], fournisseurs: [], rh: [], rhHistorique: [], stockAjust: [], archives: [], audit: [], commandes: [], controlesCaisse: [], paiementsFourn: [], annulations: [], _lastSaved: Date.now() - 3600000, _idClientSeq: 4, entreprise: { nom: 'TEST' } };
await rest('moayes/v2_data', 'PUT', ancien);

const nav = await chromium.launch({ args: ['--disable-web-security'] });
async function telephone(nom, role, email, local, vp = { width: 390, height: 800 }, attendu = 'V3.mode === "fiches" && V3.pret'){
  const ctx = await nav.newContext({ viewport: vp, bypassCSP: true });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => console.log('  [' + nom + '] erreur page : ' + e.message));
  await pg.addInitScript(([role, local]) => {
    if (sessionStorage.getItem('init')) return; sessionStorage.setItem('init', '1');
    localStorage.setItem('moayes_v2_cfg', JSON.stringify({ fbAuto: true, cfgV: 2, fbPath: 'moayes/v2_data' }));
    if (local){ localStorage.setItem('moayes_v2_data', JSON.stringify(local)); localStorage.setItem('moayes_v2_ts', String(local._lastSaved)); }
    sessionStorage.setItem('moayes_v2_user', role);
  }, [role, local || null]);
  await pg.goto(URL);
  await pg.waitForTimeout(800);
  await pg.evaluate(async (email) => {
    await fbReady().catch(() => {});
    await _auth.signInWithEmailAndPassword(email, 'motdepasse1');
    await fbChargerCompte(_auth.currentUser); _fbSessionP = Promise.resolve(_auth.currentUser);
    REMOTE_SEEN = false; LISTEN_PATH = ''; v3Off(); fbListen();
  }, email);
  const pret = await attendre(pg, attendu);
  t(nom + ' : synchronisation fiche par fiche active', pret, await pg.evaluate('({mode:V3.mode, err:V3.err})'));
  return pg;
}
// le vendeur ouvre la nouvelle version AVANT le propriétaire, avec un téléphone en retard (une vente modifiée ailleurs)
const vieuxB = JSON.parse(JSON.stringify(ancien)); vieuxB.ventes[0].qty = 555; vieuxB._lastSaved = Date.now() - 7200000;
const B = await telephone('Téléphone B (vendeur, ouvert en premier)', 'vendeur', 'vendeur@test.ci', vieuxB, undefined, 'V3.mode === "attente"');
await B.evaluate(() => { DATA.ventes.push({ date: '2026-12-02', client: 'CLIENT 3', idClient: 'CL0003', qty: 9, prix: 500, montant: 4500, paye: 'O', produit: 'ATTIEKE' }); save(); });
await B.waitForTimeout(1500);
t('vendeur ouvert en premier : il attend, rien n\'est écrit sur le serveur', (await rest('moayes/v3')) === null, await rest('moayes/v3'));
const A = await telephone('Téléphone A (propriétaire)', 'admin', 'moayepos@gmail.com');
t('reprise : la copie v2_data n\'est pas réécrite tout de suite', (await rest('moayes/v2_data/_v3')) === null);
t('A : reprise des 5 ventes de moayes/v2_data', await attendre(A, 'DATA.ventes.length === 5'), await A.evaluate('DATA.ventes.length'));
t('serveur : 5 ventes copiées en fiches', await (async () => { for (let i = 0; i < 40; i++){ const c = await rest('moayes/v3/c/ventes'); if (c && Object.keys(c).length === 5) return true; await A.waitForTimeout(250); } return false; })());
t('B : se connecte tout seul après la reprise', await attendre(B, 'V3.mode === "fiches" && V3.pret'));
t('B : sa vente faite en attente arrive chez A', await attendre(A, 'DATA.ventes.length === 6 && DATA.ventes.some(v => v.qty === 9)'), await A.evaluate('DATA.ventes.map(v=>v.qty)'));
t('B : son ancienne version (555) est mise de côté, pas renvoyée', await attendre(B, 'DATA.ventes.length === 6 && !DATA.ventes.some(v => v.qty === 555)') && !(await A.evaluate('DATA.ventes.some(v => v.qty === 555)')) && (await B.evaluate('v3Cote().fiches.length')) === 1, await B.evaluate('DATA.ventes.map(v=>v.qty)'));
await B.evaluate(() => { DATA.ventes = DATA.ventes.filter(v => v.qty !== 9); save(); });
t('retour à 5 ventes (suppression de la vente de test)', await attendre(A, 'DATA.ventes.length === 5'));
await A.evaluate(() => { DATA.charges.push({ date: '2026-12-03', cat: 'Gaz', montant: 777 }); save(); });
await A.waitForTimeout(2500);
t('B (vendeur) : ne reçoit pas les charges', !(await B.evaluate('DATA.charges.some(c => c.montant === 777)')) && Object.values(await rest('moayes/v3/c/charges') || {}).some(c => c.montant === 777));
await A.evaluate(() => { DATA.charges = DATA.charges.filter(c => c.montant !== 777); save(); });
t('A : voit les 2 charges', await attendre(A, 'DATA.charges.length === 2'));

// saisies simultanées sur deux téléphones (l'ancien système en perdait une)
await Promise.all([
  A.evaluate(() => { DATA.ventes.push({ date: '2026-12-03', client: 'CLIENT 1', idClient: 'CL0001', qty: 7, prix: 500, montant: 3500, paye: 'O', produit: 'ATTIEKE' }); DATA.ventes.find(v => v.date === '2026-11-21').qty = 99; save(); }),
  B.evaluate(() => { DATA.ventes.push({ date: '2026-12-03', client: 'CLIENT 2', idClient: 'CL0002', qty: 4, prix: 500, montant: 2000, paye: 'N', produit: 'ATTIEKE' }); DATA.ventes.find(v => v.date === '2026-11-22').qty = 77; save(); })
]);
const conv = 'DATA.ventes.length === 7 && DATA.ventes.some(v => v.qty === 99) && DATA.ventes.some(v => v.qty === 77) && DATA.ventes.some(v => v.qty === 7) && DATA.ventes.some(v => v.qty === 4)';
t('saisies simultanées : A a les deux ventes et les deux modifications', await attendre(A, conv), await A.evaluate('DATA.ventes.map(v=>v.qty)'));
t('saisies simultanées : B aussi', await attendre(B, conv), await B.evaluate('DATA.ventes.map(v=>v.qty)'));

// même vente modifiée des deux côtés : la plus récente gagne partout
await A.evaluate(() => { DATA.ventes.find(v => v.date === '2026-11-23').qty = 11; save(); });
await A.waitForTimeout(300);
await B.evaluate(() => { DATA.ventes.find(v => v.date === '2026-11-23').qty = 22; save(); });
t('même vente modifiée deux fois : A prend la plus récente', await attendre(A, 'DATA.ventes.find(v => v.date === "2026-11-23").qty === 22'));
t('même vente modifiée deux fois : B garde la plus récente', await attendre(B, 'DATA.ventes.find(v => v.date === "2026-11-23").qty === 22'));

// suppression par le vendeur (archivée) : disparaît chez A, l'archive arrive
await B.evaluate(() => { const i = DATA.ventes.findIndex(v => v.qty === 4); archive('ventes', i); save(); });
t('suppression sur B : la vente disparaît chez A', await attendre(A, 'DATA.ventes.length === 6 && !DATA.ventes.some(v => v.qty === 4)'));
t('suppression sur B : l\'archive arrive chez A', await attendre(A, 'DATA.archives.length === 1'));
t('suppression : pas de résurrection après un nouvel enregistrement de A', await (async () => { await A.evaluate('save()'); await A.waitForTimeout(2500); return A.evaluate('DATA.ventes.length === 6'); })());

// le vendeur modifie une charge sur son téléphone : elle n'est pas envoyée (droits)
await B.evaluate(() => { DATA.charges.push({ date: '2026-12-03', cat: 'Divers', montant: 1 }); save(); });
await B.waitForTimeout(2500);
t('vendeur : une charge saisie sur son téléphone ne part pas sur le serveur', Object.keys(await rest('moayes/v3/c/charges') || {}).length === 2);

// fiche incomplète : bloquée avant envoi, les autres partent
await A.evaluate(() => { DATA.ventes.push({ date: '2026-12-03', client: 'CLIENT 3', qty: NaN, montant: 0 }); DATA.ventes.push({ date: '2026-12-03', client: 'CLIENT 3', qty: 3, montant: 1500, paye: 'O' }); save(); });
t('fiche incomplète : signalée et non envoyée', await attendre(A, 'V3.rejets && V3.rejets.length === 1'), await A.evaluate('V3.rejets'));
t('fiche incomplète : les autres fiches partent quand même', await attendre(B, 'DATA.ventes.some(v => v.qty === 3)'));

// démarrage hors ligne (C1) : la vente faite sans réseau garde son identifiant et part au retour du réseau
await B.evaluate(() => { _db.goOffline(); v3Off(); V3.last = null; });
await B.evaluate(() => { DATA.ventes.push({ date: '2026-12-03', client: 'CLIENT 1', idClient: 'CL0001', qty: 13, prix: 500, montant: 6500, paye: 'O', produit: 'ATTIEKE' }); save(); });
t('hors ligne : la vente reçoit un identifiant et une date tout de suite', await B.evaluate('(() => { const v = DATA.ventes.find(v => v.qty === 13); return !!v && v._id[0] === "N" && v._u > 0; })()'));
t('hors ligne : rien n\'est envoyé « tout le cahier »', await B.evaluate('V3.mode !== "v2" && LISTEN_PATH === ""'));
await B.evaluate(() => { _db.goOnline(); fbListen(); });
t('retour du réseau : la vente hors ligne arrive chez A', await attendre(A, 'DATA.ventes.some(v => v.qty === 13)'));
t('retour du réseau : elle reste chez B', await attendre(B, 'V3.pret && DATA.ventes.some(v => v.qty === 13)'));

// même date de modification sur deux téléphones (C2) : les deux finissent avec la même version
const tu = await A.evaluate('v3Maintenant() + 1000');
await Promise.all([A.evaluate(() => _db.goOffline()), B.evaluate(() => _db.goOffline())]);
await A.evaluate(tu => { const v = DATA.ventes.find(v => v.date === '2026-11-24'); v.qty = 31; save(); v._u = tu; V3.last.ventes[v._id] = v3H(v, 'ventes'); }, tu);
await B.evaluate(tu => { const v = DATA.ventes.find(v => v.date === '2026-11-24'); v.qty = 32; save(); v._u = tu; V3.last.ventes[v._id] = v3H(v, 'ventes'); }, tu);
await Promise.all([A.evaluate(() => { _db.goOnline(); v3Pousser(true); }), B.evaluate(() => { _db.goOnline(); v3Pousser(true); })]);
await A.waitForTimeout(4000);
const qa = await A.evaluate('DATA.ventes.find(v => v.date === "2026-11-24").qty'), qb = await B.evaluate('DATA.ventes.find(v => v.date === "2026-11-24").qty');
const qs = Object.values(await rest('moayes/v3/c/ventes')).find(v => v.date === '2026-11-24').qty;
t('même date sur deux téléphones : même version partout', qa === qb && qb === qs, { qa, qb, qs });

// solde client recalculé (I1) : une vente du vendeur n'écrase pas la fiche client modifiée par le propriétaire
await A.evaluate(() => { const c = DATA.clients.find(c => c.id === 'CL0002'); c.tel = '0707070707'; save(); });
await A.waitForTimeout(1500);
await B.evaluate(() => { DATA.ventes.push({ date: '2026-12-03', client: 'CLIENT 2', idClient: 'CL0002', qty: 6, prix: 500, montant: 3000, paye: 'N', produit: 'ATTIEKE' }); save(); });
await B.waitForTimeout(2500);
t('fiche client : le téléphone modifié par A reste', (await rest('moayes/v3/c/clients') && Object.values(await rest('moayes/v3/c/clients')).find(c => c.id === 'CL0002').tel) === '0707070707' && await attendre(B, 'DATA.clients.find(c => c.id === "CL0002").tel === "0707070707"'));
t('fiche client : le solde n\'est pas envoyé au serveur', Object.values(await rest('moayes/v3/c/clients')).every(c => c.credit === undefined));
t('client créé par le vendeur : numéro avec le code du téléphone', await B.evaluate('newClient({nom:"NOUVEAU"}).id.includes("-")'));

// « Récupérer » (C4) : relecture des fiches, rien n'est supprimé ailleurs
const avant = Object.keys(await rest('moayes/v3/c/ventes')).length, delAvant = Object.keys(await rest('moayes/v3/del/ventes') || {}).length;
await A.evaluate(() => { v3Off(); V3.forceReprise = true; return v3Attacher(); });
await attendre(A, 'V3.pret'); await A.evaluate('save()'); await A.waitForTimeout(2500);
t('Récupérer : aucune vente supprimée sur le serveur', Object.keys(await rest('moayes/v3/c/ventes')).length === avant && Object.keys(await rest('moayes/v3/del/ventes') || {}).length === delAvant, { avant, delAvant });

// copie complète pour les sauvegardes de nuit
await A.evaluate(() => v3Copie(true));   /* juste après la reprise, la copie attend une heure : on la force ici */
t('copie moayes/v2_data écrite par le propriétaire', await (async () => { for (let i = 0; i < 40; i++){ const d = await rest('moayes/v2_data/_v3'); if (d === true) return true; await A.waitForTimeout(250); } return false; })());

// troisième téléphone avec ses anciennes données (avant V3.5) : pas de doublons, rien de ressuscité
const vieux = JSON.parse(JSON.stringify(ancien)); vieux.ventes[3].qty = 1234; vieux._lastSaved = Date.now() - 7200000;
await A.evaluate(() => v3Copie(true));
const C = await telephone('Téléphone C (anciennes données)', 'admin', 'moayepos@gmail.com', vieux, { width: 1280, height: 850 });
await C.waitForTimeout(2500);
const nA = await A.evaluate('DATA.ventes.filter(v => Number.isFinite(v.qty)).length'), nC = await C.evaluate('DATA.ventes.length');
t('téléphone C : même nombre de ventes que A (pas de doublons)', nA === nC, { nA, nC, c: await C.evaluate('DATA.ventes.map(v=>v.qty)') });
t('téléphone C : l\'ancienne version d\'une vente n\'est pas renvoyée', !(await C.evaluate('DATA.ventes.some(v => v.qty === 1234)')) && !(await A.evaluate('DATA.ventes.some(v => v.qty === 1234)')));
t('téléphone C : anciennes fiches mises de côté sur le téléphone', await C.evaluate('!!localStorage.getItem("moayes_v3_mis_de_cote")'));

// écrans : Paramètres (téléphone et ordinateur)
for (const [pg, n] of [[A, 'telephone'], [C, 'ordinateur']]){
  await pg.evaluate("go('params')"); await pg.waitForTimeout(500);
  const el = await pg.$('text=Sécurité'); if (el) await el.scrollIntoViewIfNeeded();
  await pg.screenshot({ path: `captures/parametres-${n}.png` });
  t('Paramètres (' + n + ') : carte Sécurité visible', !!el && (await pg.textContent('body')).includes('fiche par fiche'));
}
await nav.close();
console.log(`\n${ok} réussis, ${ko} échoués`);
process.exit(ko ? 1 : 0);
