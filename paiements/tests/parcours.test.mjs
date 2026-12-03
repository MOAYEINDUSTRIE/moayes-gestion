// Parcours complet sur les émulateurs (aucune donnée réelle) :
// le client déclare un paiement Wave depuis son espace → Gestion Pro le voit → validation → règlement, solde, statut chez le client.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = 'http://127.0.0.1:8099';
let ok = 0, ko = 0; const verifier = (nom, c) => { if (c){ ok++; console.log('OK   ', nom); } else { ko++; console.log('ÉCHEC', nom); } };
const pause = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(new URL('./captures/', import.meta.url), { recursive: true });
const browser = await chromium.launch();
const erreurs = []; let ETAPE = '', PAGES = [];
async function page(vp){
  const ctx = await browser.newContext({ viewport: vp, bypassCSP: true }); // la politique de sécurité de la page bloque (à juste titre) les émulateurs locaux
  const p = await ctx.newPage();
  for (const f of ['click', 'fill', 'goto', 'waitForSelector']) { const o = p[f].bind(p); p[f] = (...a) => { ETAPE = f + ' ' + String(a[0]).slice(0, 80); return o(...a); }; }
  PAGES.push(p);
  p.on('pageerror', e => erreurs.push(e.message));
  // jamais de connexion à la vraie base de Gestion Pro pendant les tests
  await p.route(/firebaseio\.com|moayes-industrie/, r => r.abort());
  await p.route(/wa\.me/, r => { console.log('   (WhatsApp ouvert :', decodeURIComponent(r.request().url()).slice(0, 120) + ')'); return r.fulfill({ body: 'ok' }); });
  return p;
}
try {
  /* 1. Gestion Pro : client de test + lien de son espace */
  const g = await page({ width: 1280, height: 850 });
  await g.goto(BASE + '/index.html?emu=1'); await pause(800);
  await g.evaluate(() => { localStorage.clear(); }); await g.reload(); await pause(800);
  await g.fill('#pin', '1234'); await g.click('text=Entrer'); await pause(800);
  await g.evaluate(() => { CFG.fbAuto = false; DATA.clients.push({ id: 'c1', nom: 'Awa Restau', tel: '0701020304' }); DATA.ventes.push({ date: today(), client: 'Awa Restau', idClient: 'c1', qty: 20, prix: 500, montant: 10000, encaisse: 0, paye: 'N' }); save(); });
  const lien = await g.evaluate(() => portailLien('c1').replace(/^https?:\/\/[^/]+(\/[^#]*)?\/client\//, 'http://127.0.0.1:8099/client/'));
  verifier('lien de l\'espace client avec l\'identifiant du client', /#/.test(lien));

  /* 2. Le client déclare 4 000 F (téléphone) */
  const c = await page({ width: 360, height: 760 });
  await c.goto(lien.replace('/client/#', '/client/?emu=1#')); await pause(1500);
  await c.fill('#mt', '4000'); await c.fill('#rf', 'T_TEST1');
  await c.click('#paye'); await c.waitForSelector('.ok-msg', { timeout: 20000 });
  verifier('déclaration envoyée par le client', (await c.textContent('.ok-msg')).includes('4'));
  await c.waitForSelector('.st.attente', { timeout: 15000 });
  verifier('le client voit « en attente »', true);

  /* 3. Gestion Pro : compte de l'équipe créé, e-mail confirmé (émulateur), paiement visible */
  await g.evaluate(() => { closeModal(); go('params'); }); await pause(1500);
  await g.fill('#payMail', 'golzipremier@gmail.com'); await g.fill('#payPwd', 'motdepasse-test');
  console.log('   fenêtre ouverte :', await g.evaluate(() => { const m = document.querySelector('.md'); return m ? m.textContent.slice(0, 120) : 'aucune'; }));
  await g.evaluate(() => payConnexion(true)); await pause(3000);
  const r = await fetch('http://127.0.0.1:9099/emulator/v1/projects/moayes-paiements/oobCodes').then(r => r.json());
  const code = (r.oobCodes || []).filter(x => x.requestType === 'VERIFY_EMAIL').pop();
  await fetch(code.oobLink);
  await g.evaluate(() => payVerifie()); await pause(3000);
  verifier('compte de validation confirmé', (await g.textContent('main')).includes('paiement(s) en attente'));
  await g.evaluate(() => go('home')); await pause(800);
  verifier('alerte « paiement Wave » sur l\'accueil', (await g.textContent('main')).includes('Wave déclaré'));

  /* 4. Validation */
  await g.evaluate(() => payListe()); await pause(500);
  await g.click('.md button:has-text("✓ Valider")'); await pause(400);
  await g.click('.md .act button.p'); await pause(3000);
  const reg = await g.evaluate(() => DATA.reglements.map(r => [r.montant, r.idClient, !!r.waveDecl]));
  verifier('règlement de 4 000 F enregistré pour Awa', reg.length === 1 && reg[0][0] === 4000 && reg[0][1] === 'c1' && reg[0][2]);
  verifier('solde d\'Awa : 6 000 F', await g.evaluate(() => creditOf('c1')) === 6000);
  verifier('reçu WhatsApp proposé', (await g.textContent('.md')).includes('Reçus WhatsApp'));
  verifier('plus rien en attente', await g.evaluate(() => PAYW.length) === 0);

  /* 5. Le client voit la confirmation en direct */
  await c.waitForSelector('.st.valide', { timeout: 15000 });
  verifier('le client voit « Confirmé »', true);
  await c.screenshot({ path: new URL('./captures/client.png', import.meta.url).pathname, fullPage: true });

  /* 6. Refus avec motif */
  await c.reload(); await pause(1500);
  await c.fill('#mt', '1000'); await c.click('#paye'); await c.waitForSelector('.ok-msg', { timeout: 20000 }); await pause(2000);
  await g.evaluate(() => { closeModal(); payListe(); }); await pause(500);
  await g.click('.md button:has-text("Refuser")'); await pause(300); await g.click('.md .act button.p'); await pause(2500);
  await c.waitForSelector('.st.refuse', { timeout: 15000 });
  verifier('le client voit le refus et son motif', (await c.textContent('#decList')).includes('introuvable'));
  verifier('aucun règlement ajouté pour le refus', await g.evaluate(() => DATA.reglements.length) === 1);
  await g.screenshot({ path: new URL('./captures/gestion.png', import.meta.url).pathname, fullPage: true });
} catch (e) {
  ko++; console.log('ÉCHEC parcours interrompu à l\'étape « ' + ETAPE + ' » :', e.message.split('\n')[0]);
  for (let i = 0; i < PAGES.length; i++){ try { await PAGES[i].screenshot({ path: new URL('./captures/echec-' + i + '.png', import.meta.url).pathname, fullPage: true }); console.log('   page ' + i + ' :', (await PAGES[i].textContent('body')).replace(/\s+/g, ' ').slice(0, 300)); } catch(x){} }
}
verifier('aucune erreur JavaScript', erreurs.length === 0); if (erreurs.length) console.log(erreurs);
console.log(`\nParcours : ${ok} réussis, ${ko} en échec`);
await browser.close(); process.exit(ko ? 1 : 0);
