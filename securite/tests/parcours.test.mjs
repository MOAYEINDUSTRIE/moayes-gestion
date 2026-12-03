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
async function telephone(nom, role, email, local, vp = { width: 390, height: 800 }){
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
  const pret = await attendre(pg, 'V3.mode === "fiches" && V3.pret');
  t(nom + ' : synchronisation fiche par fiche active', pret, await pg.evaluate('({mode:V3.mode, err:V3.err})'));
  return pg;
}
const A = await telephone('Téléphone A (propriétaire)', 'admin', 'moayepos@gmail.com');
t('A : reprise des 5 ventes de moayes/v2_data', await attendre(A, 'DATA.ventes.length === 5'), await A.evaluate('DATA.ventes.length'));
t('serveur : 5 ventes copiées en fiches', await (async () => { for (let i = 0; i < 40; i++){ const c = await rest('moayes/v3/c/ventes'); if (c && Object.keys(c).length === 5) return true; await A.waitForTimeout(250); } return false; })());
const B = await telephone('Téléphone B (vendeur)', 'vendeur', 'vendeur@test.ci');
t('B : reçoit les 5 ventes', await attendre(B, 'DATA.ventes.length === 5'), await B.evaluate('DATA.ventes.length'));
t('B (vendeur) : ne reçoit pas les charges', await B.evaluate('DATA.charges.length === 0'));
t('A : voit les 2 charges', await A.evaluate('DATA.charges.length === 2'));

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

// copie complète pour les sauvegardes de nuit
t('copie moayes/v2_data écrite par le propriétaire', await (async () => { for (let i = 0; i < 40; i++){ const d = await rest('moayes/v2_data/_v3'); if (d === true) return true; await A.waitForTimeout(250); } return false; })());

// troisième téléphone avec ses anciennes données (avant V3.5) : pas de doublons, rien de ressuscité
const vieux = JSON.parse(JSON.stringify(ancien)); vieux.ventes[3].qty = 1234; vieux._lastSaved = Date.now() - 7200000;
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
