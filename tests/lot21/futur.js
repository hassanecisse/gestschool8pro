const { chromium } = require('playwright'); const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let fails=0; const ok=(c,m)=>{ if(!c){fails++;console.log('ÉCHEC:',m);} else console.log('ok  :',m); };
(async()=>{ const b=await chromium.launch(); const p=await (await b.newContext({viewport:{width:1100,height:900}})).newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8766/gestion_scolaire_saas.html#/connexion'); await sleep(600);
 await p.click('[data-act=demo-login][data-i="2"]'); await p.waitForSelector('.hbar'); await sleep(1500); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
 // --- tests unitaires de la fusion
 const U=await p.evaluate(()=>{ const a=(id,v)=>({id,v}); const base=[a(1,'a'),a(2,'b'),a(3,'c')]; const o={};
  o.ajoutsSimultanes=fusionner(base,[...base,a(4,'moi')],[...base,a(5,'lui')]).map(x=>x.id).join();
  o.modifsDistinctes=fusionner(base,[a(1,'A'),a(2,'b'),a(3,'c')],[a(1,'a'),a(2,'B'),a(3,'c')]).map(x=>x.v).join();
  o.memeElement=fusionner(base,[a(1,'A'),a(2,'b'),a(3,'c')],[a(1,'Z'),a(2,'b'),a(3,'c')]);
  o.suppressionEtAjout=fusionner(base,[a(1,'a'),a(3,'c')],[...base,a(9,'lui')]).map(x=>x.id).join();
  o.modifSurSupprime=fusionner(base,[a(1,'A'),a(2,'b'),a(3,'c')],[a(2,'b'),a(3,'c')]);
  o.numeroPris=fusionner([],[{id:'m',numero:'R-1'}],[{id:'l',numero:'R-1'}]);
  o.matriculePris=fusionner([],[{id:'m',matricule:'X1'}],[{id:'l',matricule:'x1'}]);
  o.memeAjout=fusionner(base,[...base,a(7,'x')],[...base,a(7,'x')]).length;
  o.ordreCleCanon=fusionner([{id:1,a:1,b:2}],[{id:1,b:3,a:1}],[{id:1,b:2,a:1}]);
  return o; });
 console.log(JSON.stringify(U));
 ok(U.ajoutsSimultanes==='1,2,3,5,4','deux ajouts simultanés : les deux conservés');
 ok(U.modifsDistinctes==='A,B,c','deux modifications d\'éléments différents : les deux conservées');
 ok(U.memeElement===null,'même élément modifié par les deux : vrai conflit détecté (refus)');
 ok(U.suppressionEtAjout==='1,3,9','suppression de mon côté + ajout de l\'autre : les deux conservés');
 ok(U.modifSurSupprime===null,'modification d\'un élément supprimé entre-temps : conflit détecté');
 ok(U.numeroPris===null&&U.matriculePris===null,'numéro de reçu / matricule déjà pris par l\'autre : conflit détecté (pas de doublon)');
 ok(U.memeAjout===4,'même ajout des deux côtés : pas de doublon');
 ok(U.ordreCleCanon!==null&&U.ordreCleCanon[0].b===3,'ordre des clés sans importance');
 // --- scénario réel : page Élèves ouverte, un collègue enregistre pendant ce temps
 await p.evaluate(async()=>{ for(const c of ['eleves','notes','presences','finances']){ const d=await API.dataGet('FONDAMENTAL',c); if(d.payload.length) await API.dataSave('FONDAMENTAL',c,[],d.version);} const cl=await API.dataGet('FONDAMENTAL','classes'); if(!cl.payload.length) await API.dataSave('FONDAMENTAL','classes',[{id:'c1',nom:'6ème A',niveau:'6'}],cl.version); });
 await p.evaluate(()=>{location.hash='#/app/a/SCOLARITE/eleves';}); await sleep(900);
 const S=await p.evaluate(async()=>{ const o={};
   // le collègue ajoute un élève (version avance) pendant que ma page est ouverte
   const d=await API.dataGet('FONDAMENTAL','eleves'); await API.dataSave('FONDAMENTAL','eleves',[...d.payload,{id:'col1',nom:'AJOUT COLLEGUE',classe:'6ème A',matricule:'C-1'}],d.version);
   // moi : j'enregistre avec ma version périmée
   await CURC.persist([...CURC.items,{id:'moi1',nom:'AJOUT MOI',classe:'6ème A',matricule:'M-1'}]); await new Promise(r=>setTimeout(r,500));
   o.apres=(await API.dataGet('FONDAMENTAL','eleves')).payload.map(x=>x.nom).sort().join(' | '); return o; });
 console.log('   ',JSON.stringify(S)); ok(S.apres==='AJOUT COLLEGUE | AJOUT MOI','saisie simultanée réelle : aucun des deux élèves perdu, aucun refus');
 // --- homonymes
 const H=await p.evaluate(async()=>{ const o={}; const v=CURC.visibles.filter(x=>true); const m=(COLL.eleves.validate({nom:'ajout moi',matricule:''},v,{},{},null)); o.homonyme=m; o.autreNom=COLL.eleves.validate({nom:'NOUVEAU NOM',matricule:''},v,{},{},null)||'ok'; const e=v.find(x=>x.nom==='AJOUT MOI'); o.memeFicheModifiee=COLL.eleves.validate({nom:'AJOUT MOI',matricule:'M-1'},v.filter(x=>x.id!==e.id),{},{},e)||'ok'; return o; });
 ok(/porte déjà exactement ce nom/.test(H.homonyme||''),'homonyme exact refusé avec explication'); ok(H.autreNom==='ok','un autre nom est accepté'); ok(H.memeFicheModifiee==='ok','modifier une fiche sans changer le nom reste possible');
 // --- correction d'un nom : notes, présences, paiements suivent
 const R=await p.evaluate(async()=>{ const cy='FONDAMENTAL'; const d=await API.dataGet(cy,'eleves'); const el=d.payload.find(x=>x.id==='moi1');
   await API.dataSave(cy,'notes',[{id:'n1',eleve:'AJOUT MOI',matiere:'Maths',periode:'T1',note:14}],(await API.dataGet(cy,'notes')).version);
   await API.dataSave(cy,'presences',[{id:'p1',date:'2027-01-01',classe:'6ème A',eleve:'Ajout Moi',statut:'Absent'}],(await API.dataGet(cy,'presences')).version);
   await API.dataSave(cy,'finances',[{id:'f1',type:'recu',eleve:'AJOUT MOI',montant:5000,statut:'Payé',numero:'R-1'},{id:'f2',type:'recu',eleve:'AJOUT COLLEGUE',montant:7000,statut:'Payé',numero:'R-2'}],(await API.dataGet(cy,'finances')).version);
   location.hash='#/app/a/SCOLARITE/eleves'; await new Promise(r=>setTimeout(r,800));
   const avant=CURC.items; const next=avant.map(x=>x.id==='moi1'?{...x,nom:'AJOUT MOI CORRIGE'}:x);
   await CURC.persist(next); await new Promise(r=>setTimeout(r,900));
   const n=(await API.dataGet(cy,'notes')).payload, pr=(await API.dataGet(cy,'presences')).payload, f=(await API.dataGet(cy,'finances')).payload;
   return {note:n[0].eleve,pres:pr[0].eleve,rec1:f.find(x=>x.id==='f1').eleve,rec2:f.find(x=>x.id==='f2').eleve,moy:moyennesEleve('AJOUT MOI CORRIGE',n,[{nom:'Maths',coef:1}],'A').moyenne}; });
 console.log('   ',JSON.stringify(R));
 ok(R.note==='AJOUT MOI CORRIGE'&&R.pres==='AJOUT MOI CORRIGE'&&R.rec1==='AJOUT MOI CORRIGE','nom corrigé : notes, présences et paiements suivent');
 ok(R.rec2==='AJOUT COLLEGUE'&&R.moy===14,'les autres élèves ne sont pas touchés ; la moyenne reste calculée ('+R.moy+')');
 ok(errs.length===0,'aucune erreur JS '+errs.join('|')); console.log(fails?'ÉCHECS '+fails:'FUTUR OK'); await b.close(); })();
