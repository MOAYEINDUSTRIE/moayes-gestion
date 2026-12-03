// Tests des règles Firestore du projet moayes-paiements, sur l'émulateur (aucune donnée réelle).
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, serverTimestamp } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-moayes-paiements',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
});
let ok = 0, ko = 0;
async function cas(nom, f) { try { await f(); ok++; console.log('OK   ', nom); } catch (e) { ko++; console.log('ÉCHEC', nom, '—', e.message); } }

const pwd = { firebase: { sign_in_provider: 'password' } };
const anon = { firebase: { sign_in_provider: 'anonymous' } };
const proprio = env.authenticatedContext('p1', { email: 'golzipremier@gmail.com', email_verified: true, ...pwd }).firestore();
const proprioMaj = env.authenticatedContext('p2', { email: 'GolziPremier@gmail.com', email_verified: true, ...pwd }).firestore();
const directrice = env.authenticatedContext('d1', { email: 'moayepos@gmail.com', email_verified: true, ...pwd }).firestore();
const nonConfirme = env.authenticatedContext('p3', { email: 'golzipremier@gmail.com', email_verified: false, ...pwd }).firestore();
const intrus = env.authenticatedContext('i1', { email: 'intrus@gmail.com', email_verified: true, ...pwd }).firestore();
const awa = env.authenticatedContext('a1', anon).firestore();
const koffi = env.authenticatedContext('k1', anon).firestore();
const personne = env.unauthenticatedContext().firestore();

const decl = uid => ({ nom: 'Awa Restau', idc: 'c1', montant: 5000, ref: 'T_123', tel: '0701020304', cree: serverTimestamp(), statut: 'attente', uid });

await cas('un client anonyme déclare un paiement', () => assertSucceeds(setDoc(doc(awa, 'declarations/d1'), decl('a1'))));
await cas('une personne non connectée ne déclare pas', () => assertFails(setDoc(doc(personne, 'declarations/d2'), decl('a1'))));
await cas('impossible de déclarer au nom d\'un autre appareil', () => assertFails(setDoc(doc(koffi, 'declarations/d3'), decl('a1'))));
await cas('impossible de déclarer directement « validé »', () => assertFails(setDoc(doc(awa, 'declarations/d4'), { ...decl('a1'), statut: 'valide' })));
await cas('montant négatif refusé', () => assertFails(setDoc(doc(awa, 'declarations/d5'), { ...decl('a1'), montant: -100 })));
await cas('montant à virgule refusé', () => assertFails(setDoc(doc(awa, 'declarations/d6'), { ...decl('a1'), montant: 10.5 })));
await cas('montant démesuré refusé', () => assertFails(setDoc(doc(awa, 'declarations/d7'), { ...decl('a1'), montant: 99999999 })));
await cas('champ inconnu refusé', () => assertFails(setDoc(doc(awa, 'declarations/d8'), { ...decl('a1'), pirate: 1 })));
await cas('champ manquant refusé', () => { const d = decl('a1'); delete d.ref; return assertFails(setDoc(doc(awa, 'declarations/d9'), d)); });
await cas('date imposée par le client refusée', () => assertFails(setDoc(doc(awa, 'declarations/d10'), { ...decl('a1'), cree: new Date(2020, 0, 1) })));
await cas('nom trop long refusé', () => assertFails(setDoc(doc(awa, 'declarations/d11'), { ...decl('a1'), nom: 'x'.repeat(200) })));
await cas('le client relit sa déclaration', () => assertSucceeds(getDoc(doc(awa, 'declarations/d1'))));
await cas('le client liste ses propres déclarations', () => assertSucceeds(getDocs(query(collection(awa, 'declarations'), where('uid', '==', 'a1')))));
await cas('un autre client ne lit pas la déclaration d\'Awa', () => assertFails(getDoc(doc(koffi, 'declarations/d1'))));
await cas('un client ne peut pas tout lister', () => assertFails(getDocs(collection(koffi, 'declarations'))));
await cas('un intrus (e-mail inconnu) ne lit pas', () => assertFails(getDoc(doc(intrus, 'declarations/d1'))));
await cas('e-mail non confirmé : pas d\'accès équipe', () => assertFails(getDocs(collection(nonConfirme, 'declarations'))));
await cas('le propriétaire liste tout', () => assertSucceeds(getDocs(query(collection(proprio, 'declarations'), where('statut', '==', 'attente')))));
await cas('e-mail en majuscules reconnu', () => assertSucceeds(getDocs(collection(proprioMaj, 'declarations'))));
await cas('la directrice (moayepos) lit', () => assertSucceeds(getDoc(doc(directrice, 'declarations/d1'))));
await cas('le client ne peut pas valider lui-même', () => assertFails(updateDoc(doc(awa, 'declarations/d1'), { statut: 'valide', traitePar: 'moi', traiteLe: serverTimestamp() })));
await cas('l\'équipe ne peut pas changer le montant', () => assertFails(updateDoc(doc(proprio, 'declarations/d1'), { montant: 50, statut: 'valide', traitePar: 'GOLI', traiteLe: serverTimestamp() })));
await cas('l\'équipe ne peut pas mettre un statut inventé', () => assertFails(updateDoc(doc(proprio, 'declarations/d1'), { statut: 'paye', traitePar: 'GOLI', traiteLe: serverTimestamp() })));
await cas('l\'équipe valide', () => assertSucceeds(updateDoc(doc(proprio, 'declarations/d1'), { statut: 'valide', traitePar: 'GOLI — Propriétaire', traiteLe: serverTimestamp() })));
await cas('une déclaration déjà validée ne se retraite pas', () => assertFails(updateDoc(doc(directrice, 'declarations/d1'), { statut: 'refuse', traitePar: 'X', traiteLe: serverTimestamp() })));
await cas('le client voit qu\'elle est validée', async () => { const s = await assertSucceeds(getDoc(doc(awa, 'declarations/d1'))); if (s.data().statut !== 'valide') throw new Error('statut ' + s.data().statut); });
await cas('l\'équipe refuse avec un motif', async () => { await assertSucceeds(setDoc(doc(koffi, 'declarations/k1'), decl('k1'))); await assertSucceeds(updateDoc(doc(directrice, 'declarations/k1'), { statut: 'refuse', traitePar: 'Directrice', traiteLe: serverTimestamp(), motif: 'Paiement introuvable dans Wave' })); });
await cas('personne ne supprime une déclaration (équipe)', () => assertFails(deleteDoc(doc(proprio, 'declarations/d1'))));
await cas('personne ne supprime une déclaration (client)', () => assertFails(deleteDoc(doc(awa, 'declarations/d1'))));
await cas('aucune autre collection accessible', () => assertFails(setDoc(doc(proprio, 'autre/x'), { a: 1 })));

console.log(`\nRègles : ${ok} réussis, ${ko} en échec`);
await env.cleanup();
process.exit(ko ? 1 : 0);
