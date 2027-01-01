const { chromium } = require('playwright'); const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let fails=0; const ok=(c,m)=>{ if(!c){fails++;console.log('ÉCHEC:',m);} else console.log('ok  :',m); };
(async()=>{ const b=await chromium.launch(); const p=await (await b.newContext({viewport:{width:430,height:900}})).newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8766/gestion_scolaire_saas.html#/connexion'); await sleep(600);
 await p.click('[data-act=demo-login][data-i="2"]'); await p.waitForSelector('.hbar'); await sleep(1500); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
 const cnt=async()=>p.evaluate(async()=>{ const o={}; for(const c of ['classes','matieres','enseignants','eleves','notes','presences','finances','depenses']){ const d=(await API.dataGet('FONDAMENTAL',c)).payload.filter(x=>!x._del); o[c]=d.length; o[c+'_demo']=d.filter(x=>x._demo).length; } return o; });
 // école vidée
 await p.evaluate(async()=>{ for(const c of ['eleves','classes','matieres','notes','presences','finances','enseignants','depenses','inscriptions']){ const d=await API.dataGet('FONDAMENTAL',c); if(d.payload.length) await API.dataSave('FONDAMENTAL',c,[],d.version); } });
 // guide d'un module vide
 await p.evaluate(()=>{location.hash='#/app/a/SCOLARITE/eleves';}); await sleep(900);
 ok(await p.evaluate(()=>!!document.getElementById('gvide')&&/Aucun élève/.test(document.getElementById('gvide').textContent)),'module vide : guide + boutons affichés');
 await p.screenshot({path:'guide.png'});
 ok(await p.evaluate(()=>{document.querySelector('#gvide [data-act=cy-add]').click(); return !!document.querySelector('.mback form');}),'le bouton du guide ouvre le formulaire d\'ajout'); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
 // accueil : carte d'exemple
 await p.evaluate(()=>{location.hash='#/app';}); await sleep(900);
 ok(await p.evaluate(()=>!!document.querySelector('[data-act=ex-ch]')),'école vide : carte « Charger des données d\'exemple » proposée'); await p.screenshot({path:'carte.png'});
 await p.evaluate(()=>{document.querySelectorAll('.mback').forEach(x=>x.remove()); document.querySelector('[data-act=ex-ch]').click();}); await sleep(300); await p.evaluate(()=>{ const b=[...document.querySelectorAll('.mback .btn,.mback button')].find(x=>/Confirmer|Oui|Charger|OK|Continuer/i.test(x.textContent)); b&&b.click(); }); await sleep(1500);
 let c=await cnt(); console.log('   après chargement :',JSON.stringify(c));
 ok(c.eleves===24&&c.eleves_demo===24&&c.classes===3&&c.notes===240&&c.matieres===5&&c.enseignants===3,'jeu d\'exemple complet : 24 élèves, 3 classes, 5 matières, 3 enseignants, 240 notes');
 ok(c.finances===0&&c.depenses===0,'aucune donnée financière créée');
 await p.evaluate(async()=>{ await route(); }); await sleep(900);
 ok(await p.evaluate(()=>!!document.querySelector('[data-act=ex-sup]')&&!document.querySelector('[data-act=ex-ch]')),'rappel « données d\'exemple actives » + bouton Supprimer'); await p.screenshot({path:'actives.png'});
 // la moyenne / bulletins fonctionnent sur ces données
 const m=await p.evaluate(async()=>{ const d=(await API.dataGet('FONDAMENTAL','eleves')).payload[0]; const n=(await API.dataGet('FONDAMENTAL','notes')).payload, ma=(await API.dataGet('FONDAMENTAL','matieres')).payload; return moyennesEleve(d.nom,n,ma,'A').moyenne; });
 ok(typeof m==='number'&&m>0&&m<=20,'les moyennes se calculent sur les données d\'exemple ('+m.toFixed(2)+')');
 // un élève RÉEL ajouté, puis suppression des exemples : seul l'exemple part
 await p.evaluate(async()=>{ const d=await API.dataGet('FONDAMENTAL','eleves'); await API.dataSave('FONDAMENTAL','eleves',[...d.payload,{id:'reel1',nom:'VRAI Élève',sexe:'F',classe:'6ème A',matricule:'R-1'}],d.version); const cl=await API.dataGet('FONDAMENTAL','classes'); await API.dataSave('FONDAMENTAL','classes',[...cl.payload,{id:'reelc',nom:'Classe Réelle',niveau:'X'}],cl.version); });
 await p.evaluate(()=>{ ACT['ex-sup'](); }); await sleep(300); await p.evaluate(()=>{ const b=[...document.querySelectorAll('.mback .btn,.mback button')].find(x=>/Confirmer|Oui|Supprimer|OK|Continuer/i.test(x.textContent)); b&&b.click(); }); await sleep(1500);
 c=await cnt(); console.log('   après suppression :',JSON.stringify(c));
 ok(c.eleves===1&&c.eleves_demo===0&&c.classes===1&&c.notes===0&&c.matieres===0&&c.enseignants===0&&c.presences===0,'suppression : tout l\'exemple disparaît, les données réelles (1 élève, 1 classe) restent');
 // refus si l'école n'est pas vide
 const refus=await p.evaluate(async()=>{ try{ await exempleCharger('FONDAMENTAL'); return 'chargé'; }catch(e){ return e.message; } });
 ok(/encore vide/.test(refus),'chargement refusé dans une école qui a déjà des données : '+refus);
 ok(errs.length===0,'aucune erreur JS '+errs.join('|')); console.log(fails?'ÉCHECS '+fails:'EXEMPLE OK'); await b.close(); })();
