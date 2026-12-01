// Parcours complet d'ASSOMOAYE en ligne, sur les émulateurs Firebase (aucune donnée réelle).
// Bureau : création de compte, association, membre, cotisation ; membre : lien personnel ;
// second membre du bureau : accès après ajout et confirmation de l'e-mail ; synchronisation en direct.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8099';
const APP = BASE + '/asso/index.html?emu=1';
const CAP = new URL('./captures/', import.meta.url).pathname; mkdirSync(CAP, { recursive: true });
let ok = 0, ko = 0;
function verifier(nom, cond, detail = '') { if (cond) { ok++; console.log('OK   ', nom); } else { ko++; console.log('ÉCHEC', nom, detail); } }
const pause = ms => new Promise(r => setTimeout(r, ms));
let ETAPE = '', PAGES = [];

async function confirmerMail(email) {
  const r = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-assomoaye/oobCodes').then(r => r.json());
  const c = (r.oobCodes || []).filter(x => x.email === email && x.requestType === 'VERIFY_EMAIL').pop();
  if (!c) throw new Error('aucun e-mail de confirmation pour ' + email);
  await fetch(c.oobLink.replace('http://localhost', 'http://127.0.0.1'));
}
async function nouvellePage(browser, vp) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage(); page.erreurs = []; PAGES.push(page);
  for (const f of ['click', 'fill', 'goto', 'waitForSelector']) { const o = page[f].bind(page); page[f] = (...a) => { ETAPE = f + ' ' + String(a[0]).slice(0, 80); return o(...a); }; }
  page.on('pageerror', e => page.erreurs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) page.erreurs.push('console: ' + m.text()); });
  return page;
}
async function creerCompte(page, email) {
  await page.goto(APP); await page.waitForSelector('#frmLogin', { timeout: 20000 });
  await page.fill('#lgMail', email); await page.fill('#lgPass', 'secret123');
  await page.click('text=Créer un compte');
  await page.waitForSelector('text=Mes associations', { timeout: 20000 });
}

const browser = await chromium.launch();
try {
  // 1. Le trésorier crée son compte et son association
  const b1 = await nouvellePage(browser, { width: 1280, height: 900 });
  await creerCompte(b1, 'tresorier@test.ci');
  verifier('compte du bureau créé, accueil affiché', await b1.isVisible('text=Mes associations'));
  await b1.click('text=Créer la première');
  await b1.fill('#f_nom', 'Famille Test'); await b1.fill('#f_sigle', 'FT'); await b1.fill('#f_cot', '2000');
  await b1.click('button[type=submit]'); await pause(300);
  await b1.click('text=+ Ajouter un membre'); await b1.fill('#f_nom', 'Awa Test'); await b1.fill('#f_tel', '0701020304'); await b1.click('button[type=submit]'); await pause(300);
  await b1.click('nav.tabs >> text=Cotisations'); await b1.click('[data-cotis-for] >> nth=0'); await b1.click('button[type=submit]'); await pause(300);
  await b1.click('.md >> text=Fermer');
  await pause(3500);
  verifier('enregistré en ligne (plus de « enregistrement… »)', !(await b1.textContent('.appbar')).includes('enregistrement…'));
  await b1.click('nav.tabs >> text=Membres'); await pause(300);
  await b1.click('[data-fiche] >> nth=0'); await pause(200);
  const href = await b1.getAttribute('.md a:has-text("Lien")', 'href');
  await b1.click('.md >> text=Fermer');
  const lien = decodeURIComponent((href || '').split('text=')[1] || '').match(/#carte-[A-Za-z0-9-]+/);
  verifier('lien personnel du membre créé', !!lien, href);
  await b1.screenshot({ path: CAP + '1-bureau-membres.png', fullPage: true });

  // 2. Le membre ouvre son lien sur son téléphone, sans compte
  const m = await nouvellePage(browser, { width: 390, height: 844 });
  await m.goto(APP + (lien ? lien[0] : ''));
  await m.waitForSelector('text=Espace membre', { timeout: 20000 });
  const tm = await m.textContent('main');
  verifier('espace membre : nom affiché', tm.includes('Awa Test'), tm.slice(0, 200));
  verifier('espace membre : à jour (cotisation payée)', tm.includes('À jour'), tm.slice(0, 200));
  await m.click('text=Ma carte'); await pause(400);
  verifier('espace membre : carte affichée', await m.isVisible('.md img'));
  await m.screenshot({ path: CAP + '2-membre-carte-telephone.png' });
  await m.click('.md >> text=Fermer'); await m.click('text=Mon carnet'); await pause(300);
  verifier('espace membre : carnet affiché', (await m.textContent('.md')).includes('Carnet de cotisation'));
  await m.screenshot({ path: CAP + '3-membre-carnet-telephone.png' });
  const faux = await nouvellePage(browser, { width: 390, height: 844 });
  await faux.goto(APP + '#carte-' + 'zzzzzzzzzz' + '-FT-0001-aaaaaaaaaa'); await pause(4000);
  verifier('lien inventé refusé', (await faux.textContent('body')).includes('Lien non valable'));

  // 3. Un intrus avec un compte ne voit rien
  const intrus = await nouvellePage(browser, { width: 1280, height: 900 });
  await creerCompte(intrus, 'intrus@test.ci'); await pause(2500);
  verifier("l'intrus ne voit pas l'association", !(await intrus.textContent('main')).includes('Famille Test'));

  // 4. La secrétaire : ajoutée au bureau, confirme son e-mail, accède à l'association
  const b2 = await nouvellePage(browser, { width: 390, height: 844 });
  await creerCompte(b2, 'secretaire@test.ci'); await pause(1500);
  verifier('secrétaire sans accès avant ajout', !(await b2.textContent('main')).includes('Famille Test'));
  await b1.click('nav.tabs >> text=Réglages'); await b1.click('text=+ Ajouter une adresse');
  await b1.fill('#f_mail', 'secretaire@test.ci'); await b1.click('button[type=submit]'); await pause(3000);
  await confirmerMail('secretaire@test.ci');
  await b2.click("text=J'ai confirmé"); await pause(4000);
  verifier('secrétaire voit l\'association après ajout et confirmation', (await b2.textContent('main')).includes('Famille Test'));
  await b2.click('text=Famille Test'); await pause(500);
  await b2.click('nav.tabs >> text=Membres'); await b2.click('text=+ Ajouter un membre');
  await b2.fill('#f_nom', 'Koffi Test'); await b2.click('button[type=submit]'); await pause(4000);
  await b1.click('nav.tabs >> text=Membres'); await pause(1500);
  verifier('le trésorier voit en direct le membre ajouté par la secrétaire', (await b1.textContent('main')).includes('Koffi Test'));
  await b2.screenshot({ path: CAP + '4-secretaire-telephone.png', fullPage: true });

  // 5. La secrétaire ne peut pas changer la liste du bureau
  await b2.click('header [data-tab=reglages]'); await pause(300);
  verifier('la secrétaire ne voit pas « Ajouter une adresse »', !(await b2.isVisible('text=+ Ajouter une adresse')));

  for (const [n, p] of [['trésorier', b1], ['membre', m], ['intrus', intrus], ['secrétaire', b2]]) verifier('aucune erreur JavaScript : ' + n, p.erreurs.length === 0, p.erreurs.join(' | '));
} catch (e) {
  ko++; console.log('ÉCHEC parcours interrompu à l\'étape « ' + ETAPE + ' » :', e.message.split('\n')[0]);
  for (const [i, p] of PAGES.entries()) { try { await p.screenshot({ path: CAP + 'erreur-page' + i + '.png', fullPage: true }); console.log('  page ' + i + ' :', (await p.textContent('body')).replace(/\s+/g, ' ').slice(0, 300), '| erreurs :', p.erreurs.join(' | ')); } catch (x) {} }
}
await browser.close();
console.log(`\nParcours : ${ok} réussis, ${ko} en échec`);
process.exit(ko ? 1 : 0);
