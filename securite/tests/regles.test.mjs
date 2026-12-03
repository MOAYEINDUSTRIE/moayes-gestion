// Règles de la base Gestion Pro (end/regles-firebase.json) testées sur l'émulateur : aucune donnée réelle.
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { ref, set, get, update } from 'firebase/database';

const env = await initializeTestEnvironment({
  projectId: 'moayes-industrie',
  database: { host: '127.0.0.1', port: 9000, rules: readFileSync('../../end/regles-firebase.json', 'utf8') }
});
const ns = 'moayes-industrie-default-rtdb';
const db = (uid, email) => env.authenticatedContext(uid, { email, firebase: { sign_in_provider: 'password' } }).database(`http://127.0.0.1:9000?ns=${ns}`);
const anon = () => env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } }).database(`http://127.0.0.1:9000?ns=${ns}`);
await env.withSecurityRulesDisabled(async c => {
  const d = c.database(`http://127.0.0.1:9000?ns=${ns}`);
  await set(ref(d, 'moayes/v2_comptes'), {
    uDir: { nom: 'Directrice', email: 'dir@test.ci', role: 'directrice', actif: true },
    uVen: { nom: 'Vendeur', email: 'ven@test.ci', role: 'vendeur', actif: true },
    uCpt: { nom: 'Comptable', email: 'cpt@test.ci', role: 'comptable', actif: true },
    uPro: { nom: 'Producteur', email: 'pro@test.ci', role: 'producteur', actif: true },
    uOff: { nom: 'Ancien', email: 'off@test.ci', role: 'vendeur', actif: false }
  });
  await set(ref(d, 'moayes/v3/c/archives/A1'), { _id: 'A1', _u: 1, collection: 'ventes', item: { qty: 1 } });
  await set(ref(d, 'moayes/v3/audit/k1'), { date: '2026-12-01', module: 'ventes', action: 'test' });
});
const P = db('uP', 'moayepos@gmail.com'), D = db('uDir', 'dir@test.ci'), V = db('uVen', 'ven@test.ci'), C = db('uCpt', 'cpt@test.ci'), R = db('uPro', 'pro@test.ci'), O = db('uOff', 'off@test.ci'), A = anon();
const vente = id => ({ _id: id, _u: Date.now(), date: '2026-12-03', qty: 5, client: 'TEST', montant: 2500 });
const charge = id => ({ _id: id, _u: Date.now(), date: '2026-12-03', montant: 1000, cat: 'Transport' });
let ok = 0, ko = 0;
async function t(nom, p){ try { await p; ok++; console.log('✔ ' + nom); } catch(e){ ko++; console.log('✘ ' + nom + ' — ' + (e && e.message)); } }
const B = 'moayes/v3/';
await t('propriétaire : écrit une vente', assertSucceeds(set(ref(P, B + 'c/ventes/v1'), vente('v1'))));
await t('vente : identifiant différent refusé', assertFails(set(ref(P, B + 'c/ventes/v2'), vente('autre'))));
await t('vente : quantité manquante refusée', assertFails(set(ref(P, B + 'c/ventes/v3'), { _id: 'v3', _u: 1, date: '2026-12-03' })));
await t('vente : date de modification manquante refusée', assertFails(set(ref(P, B + 'c/ventes/v4'), { _id: 'v4', date: '2026-12-03', qty: 1 })));
await t('collection inconnue refusée', assertFails(set(ref(P, B + 'c/piratage/x'), { _id: 'x', _u: 1 })));
await t('dossier inconnu sous v3 refusé', assertFails(set(ref(P, B + 'autre/x'), 1)));
await t('vendeur : écrit une vente', assertSucceeds(set(ref(V, B + 'c/ventes/v5'), vente('v5'))));
await t('vendeur : lit les ventes', assertSucceeds(get(ref(V, B + 'c/ventes'))));
await t('vendeur : ne lit pas les charges', assertFails(get(ref(V, B + 'c/charges'))));
await t('vendeur : n\'écrit pas de charge', assertFails(set(ref(V, B + 'c/charges/c1'), charge('c1'))));
await t('vendeur : ne lit pas la paie (rh)', assertFails(get(ref(V, B + 'c/rh'))));
await t('vendeur : ne change pas les réglages communs', assertFails(set(ref(V, B + 'meta/g'), { t: 1, d: { soldeInit: 0 } })));
await t('vendeur : ne change pas les codes', assertFails(set(ref(V, B + 'meta/pins'), { v: { admin: 'x' } })));
await t('vendeur : lit les codes (connexion hors ligne)', assertSucceeds(get(ref(V, B + 'meta/pins'))));
await t('vendeur : ajoute aux archives', assertSucceeds(set(ref(V, B + 'c/archives/A2'), { _id: 'A2', _u: 1, collection: 'ventes', item: { qty: 2 } })));
await t('vendeur : ne réécrit pas une archive', assertFails(set(ref(V, B + 'c/archives/A1'), { _id: 'A1', _u: 2, collection: 'ventes' })));
await t('vendeur : n\'efface pas une archive', assertFails(set(ref(V, B + 'c/archives/A1'), null)));
await t('vendeur : supprime une vente (marque)', assertSucceeds(set(ref(V, B + 'del/ventes/v5'), Date.now())));
await t('vendeur : ne supprime pas une charge', assertFails(set(ref(V, B + 'del/charges/c9'), Date.now())));
await t('marque de suppression dans le futur refusée', assertFails(set(ref(P, B + 'del/ventes/zz'), Date.now() + 10 * 86400000)));
await t('vendeur : ajoute au journal', assertSucceeds(set(ref(V, B + 'audit/k2'), { date: '2026-12-03', module: 'ventes', action: 'création' })));
await t('journal : une ligne ne se réécrit pas', assertFails(set(ref(P, B + 'audit/k1'), { date: '2026-12-03', module: 'x', action: 'effacé' })));
await t('vendeur : ne lit pas le journal', assertFails(get(ref(V, B + 'audit'))));
await t('vendeur : ne lit plus la copie complète v2_data', assertFails(get(ref(V, 'moayes/v2_data'))));
await t('vendeur : n\'écrit plus la copie complète v2_data', assertFails(set(ref(V, 'moayes/v2_data'), { ventes: [] })));
await t('producteur : écrit une production', assertSucceeds(set(ref(R, B + 'c/production/p1'), { _id: 'p1', _u: 1, date: '2026-12-03', sacs: 2 })));
await t('producteur : ne lit pas les règlements', assertFails(get(ref(R, B + 'c/reglements'))));
await t('comptable : lit les charges', assertSucceeds(get(ref(C, B + 'c/charges'))));
await t('comptable : écrit une charge', assertSucceeds(set(ref(C, B + 'c/charges/c2'), charge('c2'))));
await t('comptable : n\'écrit pas de vente', assertFails(set(ref(C, B + 'c/ventes/v6'), vente('v6'))));
await t('comptable : lit le journal', assertSucceeds(get(ref(C, B + 'audit'))));
await t('comptable : lit la copie v2_data', assertSucceeds(get(ref(C, 'moayes/v2_data'))));
await t('comptable : n\'écrit pas la copie v2_data', assertFails(set(ref(C, 'moayes/v2_data'), { ventes: [] })));
await t('directrice : écrit une charge et la paie', assertSucceeds(update(ref(D, B), { 'c/charges/c3': charge('c3'), 'c/rh/r1': { _id: 'r1', _u: 1, nom: 'X' } })));
await t('directrice : change les réglages communs', assertSucceeds(set(ref(D, B + 'meta/g'), { t: 1, d: { soldeInit: 0 } })));
await t('directrice : ne change pas les codes', assertFails(set(ref(D, B + 'meta/pins'), { v: { admin: 'x' } })));
await t('directrice : écrit la copie v2_data', assertSucceeds(set(ref(D, 'moayes/v2_data'), { ventes: [1] })));
await t('réglages communs : des ventes à la place des réglages refusées', assertFails(set(ref(D, B + 'meta/g'), { t: 2, d: { ventes: [] } })));
await t('date de modification loin dans le futur refusée', assertFails(set(ref(P, B + 'c/ventes/v9'), Object.assign(vente('v9'), { _u: Date.now() + 86400000 }))));
await t('propriétaire : change les codes', assertSucceeds(set(ref(P, B + 'meta/pins'), { v: { admin: 'h' }, t: { admin: 1 } })));
await t('compte désactivé : rien', assertFails(get(ref(O, B + 'c/ventes'))));
await t('compte désactivé : n\'écrit pas', assertFails(set(ref(O, B + 'c/ventes/v7'), vente('v7'))));
await t('connexion anonyme : rien', assertFails(get(ref(A, B + 'c/ventes'))));
await t('connexion anonyme : pas de codes', assertFails(get(ref(A, B + 'meta/pins'))));
await t('envoi groupé avec une fiche interdite : tout refusé (l\'application renvoie alors fiche par fiche)', assertFails(update(ref(V, B), { 'c/ventes/v8': vente('v8'), 'c/charges/c4': charge('c4') })));
await t('anciennes données moayes/data : écriture fermée', assertFails(set(ref(P, 'moayes/data/x'), 1)));
await env.cleanup();
console.log(`\n${ok} réussis, ${ko} échoués`);
process.exit(ko ? 1 : 0);
