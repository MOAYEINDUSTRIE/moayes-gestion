// Tests des règles de sécurité Firestore d'ASSOMOAYE, sur l'émulateur (aucune donnée réelle).
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-assomoaye',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
});
let ok = 0, ko = 0;
async function cas(nom, f) { try { await f(); ok++; console.log('OK   ', nom); } catch (e) { ko++; console.log('ÉCHEC', nom, '—', e.message); } }

const pwd = { firebase: { sign_in_provider: 'password' } };
const proprio = env.authenticatedContext('u1', { email: 'tresorier@test.ci', email_verified: true, ...pwd }).firestore();
const bureau = env.authenticatedContext('u2', { email: 'secretaire@test.ci', email_verified: true, ...pwd }).firestore();
const bureauNonConfirme = env.authenticatedContext('u3', { email: 'secretaire@test.ci', email_verified: false, ...pwd }).firestore();
const intrus = env.authenticatedContext('u4', { email: 'intrus@test.ci', email_verified: true, ...pwd }).firestore();
const anonyme = env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const personne = env.unauthenticatedContext().firestore();

const asso = { nom: 'Famille Test', owner: 'u1', bureauEmails: ['tresorier@test.ci', 'secretaire@test.ci'], data: '{"membres":[]}', v: 1 };

await cas('le créateur peut lire un document inexistant (création)', () => assertSucceeds(getDoc(doc(proprio, 'assos/a1'))));
await cas('le créateur crée son association', () => assertSucceeds(setDoc(doc(proprio, 'assos/a1'), asso)));
await cas('impossible de créer pour quelqu\'un d\'autre', () => assertFails(setDoc(doc(intrus, 'assos/a2'), { ...asso, owner: 'u1' })));
await cas('un compte anonyme ne peut pas créer', () => assertFails(setDoc(doc(anonyme, 'assos/a3'), { ...asso, owner: 'anon1', bureauEmails: [''] })));
await cas('champ inconnu refusé', () => assertFails(setDoc(doc(proprio, 'assos/a4'), { ...asso, pirate: true })));
await cas('le créateur lit', () => assertSucceeds(getDoc(doc(proprio, 'assos/a1'))));
await cas('un membre du bureau confirmé lit', () => assertSucceeds(getDoc(doc(bureau, 'assos/a1'))));
await cas('un membre du bureau NON confirmé ne lit pas', () => assertFails(getDoc(doc(bureauNonConfirme, 'assos/a1'))));
await cas('un intrus ne lit pas', () => assertFails(getDoc(doc(intrus, 'assos/a1'))));
await cas('un anonyme ne lit pas l\'association', () => assertFails(getDoc(doc(anonyme, 'assos/a1'))));
await cas('une personne non connectée ne lit pas', () => assertFails(getDoc(doc(personne, 'assos/a1'))));
await cas('liste « mes associations » du créateur', () => assertSucceeds(getDocs(query(collection(proprio, 'assos'), where('owner', '==', 'u1')))));
await cas('liste du bureau par e-mail', () => assertSucceeds(getDocs(query(collection(bureau, 'assos'), where('bureauEmails', 'array-contains', 'secretaire@test.ci')))));
await cas('l\'intrus ne peut pas tout lister', () => assertFails(getDocs(collection(intrus, 'assos'))));
await cas('le bureau modifie les données', () => assertSucceeds(updateDoc(doc(bureau, 'assos/a1'), { data: '{"membres":[1]}', v: 2 })));
await cas('le bureau ne peut pas changer la liste du bureau', () => assertFails(updateDoc(doc(bureau, 'assos/a1'), { bureauEmails: ['secretaire@test.ci'], v: 3 })));
await cas('le bureau ne peut pas changer le propriétaire', () => assertFails(updateDoc(doc(bureau, 'assos/a1'), { owner: 'u2', v: 3 })));
await cas('le créateur change la liste du bureau', () => assertSucceeds(updateDoc(doc(proprio, 'assos/a1'), { bureauEmails: ['tresorier@test.ci', 'secretaire@test.ci', 'nouveau@test.ci'], v: 3 })));
await cas('l\'intrus ne modifie pas', () => assertFails(updateDoc(doc(intrus, 'assos/a1'), { data: '{}', v: 9 })));
await cas('le bureau écrit une carte de membre', () => assertSucceeds(setDoc(doc(bureau, 'assos/a1/cartes/EX-0001-abcdefghij'), { p: '{"m":{"nom":"Awa"}}' })));
await cas('l\'intrus n\'écrit pas de carte', () => assertFails(setDoc(doc(intrus, 'assos/a1/cartes/EX-0002-abcdefghij'), { p: '{}' })));
await cas('un anonyme lit SA carte avec la clé', () => assertSucceeds(getDoc(doc(anonyme, 'assos/a1/cartes/EX-0001-abcdefghij'))));
await cas('un anonyme ne peut pas lister les cartes', () => assertFails(getDocs(collection(anonyme, 'assos/a1/cartes'))));
await cas('un anonyme ne peut pas écrire de carte', () => assertFails(setDoc(doc(anonyme, 'assos/a1/cartes/EX-0001-abcdefghij'), { p: '{"m":{"nom":"Faux"}}' })));
await cas('une personne non connectée ne lit pas la carte', () => assertFails(getDoc(doc(personne, 'assos/a1/cartes/EX-0001-abcdefghij'))));
await cas('le bureau ne supprime pas l\'association', () => assertFails(deleteDoc(doc(bureau, 'assos/a1'))));
await cas('le créateur supprime l\'association', () => assertSucceeds(deleteDoc(doc(proprio, 'assos/a1'))));
await cas('autres collections fermées', () => assertFails(setDoc(doc(proprio, 'divers/x'), { a: 1 })));

await env.cleanup();
console.log(`\nRègles : ${ok} réussis, ${ko} en échec`);
process.exit(ko ? 1 : 0);
