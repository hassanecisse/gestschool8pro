const { chromium } = require('playwright'); const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let fails=0; const ok=(c,m)=>{ if(!c){fails++;console.log('ÉCHEC:',m);} else console.log('ok  :',m); };
(async()=>{ const b=await chromium.launch(); const p=await (await b.newContext({viewport:{width:1280,height:900}})).newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{ if(m.type()==='error'&&!/config\.js|404/.test(m.text())) errs.push(m.text()); });
 await p.goto('http://localhost:8766/gestion_scolaire_saas.html#/connexion'); await sleep(700);
 await p.click('[data-act=demo-login][data-i="2"]'); await p.waitForSelector('.hbar'); await sleep(1500);
 await p.evaluate(async()=>{ document.querySelectorAll('.mback').forEach(x=>x.remove()); try{API.nouveautesLues&&await API.nouveautesLues();}catch(_){} });
 const go=async(h)=>{ await p.evaluate(h=>{location.hash=h;},h); await sleep(350); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.classList.contains('keep')||0)); };
 // ---------- préparation : école vide, 9 classes, 8 matières, barème d'écolage
 const prep=await p.evaluate(async()=>{
  const cy='FONDAMENTAL'; const uid=()=>Math.random().toString(36).slice(2,10);
  for(const c of ['eleves','classes','matieres','notes','presences','finances','inscriptions','archives','remises','discipline','cahier','edt','examens','depenses','personnel','enseignants']){ const d=await API.dataGet(cy,c); if(d.payload.length) await API.dataSave(cy,c,[],d.version); }
  const put=async(c,items)=>{ const d=await API.dataGet(cy,c); await API.dataSave(cy,c,items,d.version); };
  const CL=['1ère A','2ème A','3ème A','4ème A','5ème A','6ème A','7ème A','8ème A','9ème A'];
  await put('classes',CL.map(n=>({id:uid(),nom:n,niveau:n.split(' ')[0]})));
  const MAT=[['Mathématiques',4],['Français',4],['Sciences',2],['Histoire',2],['Géographie',1],['Anglais',2],['EPS',1],['Dessin',1]];
  await put('matieres',MAT.map(([nom,coef])=>({id:uid(),nom,coef})));
  await put('finances',CL.map(n=>({id:uid(),kind:'frais_classe',classe:n,rubrique:'Scolarité',echeances:[{date:'2023-10-01',montant:30000,libelle:'Échéance 1'},{date:'2024-01-15',montant:30000,libelle:'Échéance 2'},{date:'2024-04-01',montant:30000,libelle:'Échéance 3'}]})));
  return {ecole:ST.etat.ecole.nom_ecole, max:ST.etat.ecole.echelle_note_max, passage:ST.etat.ecole.echelle_note_passage};
 });
 console.log('École de test :',JSON.stringify(prep));
 const ANNEES=['2023-2024','2024-2025','2025-2026']; const trace=[];
 for(let ia=0; ia<ANNEES.length; ia++){
  const an=ANNEES[ia];
  // ---------- 1) inscriptions + notes + présences + encaissements de l'année
  const S=await p.evaluate(async({ia,an})=>{
   const cy='FONDAMENTAL'; const uid=()=>Math.random().toString(36).slice(2,10);
   const get=async(c)=>await API.dataGet(cy,c), put=async(c,items)=>{const d=await get(c); await API.dataSave(cy,c,items,d.version);};
   let sd=1000+ia*77; const rnd=()=>{sd=(sd*9301+49297)%233280;return sd/233280;};
   let el=(await get('eleves')).payload.filter(x=>!x._del);
   // nouveaux élèves en 1ère A (24 par an)
   const nouveaux=Array.from({length:24},(_,i)=>{ const n=ia*24+i+1; return {id:uid(),nom:'ELEVE'+String(n).padStart(3,'0')+' Prénom'+n,sexe:n%2?'M':'F',classe:'1ère A',matricule:'M-'+an.slice(0,4)+'-'+String(i+1).padStart(3,'0'),tel:'+2237'+String(1000000+n),niveau_latent:0}; });
   // le niveau latent reste attaché au nom (mémoire de test hors application)
   window.__niv=window.__niv||{}; nouveaux.forEach(x=>{ window.__niv[x.nom]=7+rnd()*9; delete x.niveau_latent; });
   // élèves existants d'une année sur l'autre : 24 nouveaux + ceux des classes > 1 déjà là
   if(ia===0){ // année 1 : 24 élèves dans chaque classe (ancienne cohorte)
     const CL=['2ème A','3ème A','4ème A','5ème A','6ème A','7ème A','8ème A','9ème A']; let k=1000;
     CL.forEach(c=>{ for(let i=0;i<24;i++){ k++; const nom='ANC'+k+' Prénom'+k; window.__niv[nom]=7+rnd()*9; nouveaux.push({id:uid(),nom,sexe:k%2?'M':'F',classe:c,matricule:'A-'+k,tel:'+2237'+String(2000000+k)}); } });
   }
   el=[...el,...nouveaux]; await put('eleves',el);
   const act=el.filter(x=>!x.archive);
   const mats=(await get('matieres')).payload; const notes=[]; const presences=[]; const recus=[];
   act.forEach(e=>{ const niv=(window.__niv[e.nom]||10)+(rnd()*2-1); ['T1','T2','T3'].forEach(per=>mats.forEach(m=>notes.push({id:uid(),eleve:e.nom,matiere:m.nom,periode:per,note:Math.max(2,Math.min(20,Math.round((niv+(rnd()*6-3))*2)/2))}))); });
   act.forEach(e=>{ if(rnd()<0.15) presences.push({id:uid(),date:an.slice(0,4)+'-11-'+String(1+Math.floor(rnd()*27)).padStart(2,'0'),classe:e.classe,eleve:e.nom,statut:'Absent',motif:''}); });
   // paiement : 1/3 paient tout (90 000), 1/3 la moitié (45 000), 1/3 rien
   let nrec=(await get('finances')).payload.filter(x=>x.type==='recu').length;
   act.forEach((e,i)=>{ const part=[90000,45000,0][i%3]; window.__paye=window.__paye||{}; if(part){ recus.push({id:uid(),type:'recu',libelle:'Scolarité — '+e.nom,eleve:e.nom,numero:'R-'+String(++nrec).padStart(5,'0'),montant:part,statut:'Payé',date:an.slice(0,4)+'-10-10',compte:'Caisse'}); } });
   await put('notes',notes); await put('presences',presences);
   const fin=(await get('finances')).payload; await put('finances',[...fin,...recus]);
   return {eleves:act.length,notes:notes.length,presences:presences.length,recus:recus.length};
  },{ia,an});
  console.log(`\n=== ${an} : ${JSON.stringify(S)}`);
  // ---------- 2) vérification indépendante des moyennes annuelles (moyenne des 3 périodes, coef. par matière)
  const V=await p.evaluate(async()=>{
   const cy='FONDAMENTAL'; const el=(await API.dataGet(cy,'eleves')).payload.filter(x=>!x.archive), notes=(await API.dataGet(cy,'notes')).payload, mats=(await API.dataGet(cy,'matieres')).payload;
   let maxEcart=0, n=0, adm=0, diffDec=0; const att={};
   el.forEach(e=>{ const per=['T1','T2','T3'].map(P=>{ let s=0,c=0; mats.forEach(m=>{ const L=notes.filter(x=>x.eleve===e.nom&&x.matiere===m.nom&&x.periode===P).map(x=>x.note); if(L.length){ s+=m.coef*(L.reduce((a,b)=>a+b,0)/L.length); c+=m.coef; } }); return c?s/c:null; }).filter(v=>v!==null);
     const mine=per.reduce((a,b)=>a+b,0)/per.length; const app=moyennesEleve(e.nom,notes,mats,'A').moyenne; maxEcart=Math.max(maxEcart,Math.abs(mine-app)); n++; att[e.nom]=mine>=10?'Admis':'Redoublant'; if(mine>=10)adm++; });
   window.__att=att; return {n,maxEcart,adm};
  });
  ok(V.maxEcart<0.01,`moyennes annuelles : ${V.n} élèves, écart maximal logiciel / calcul indépendant = ${V.maxEcart.toExponential(1)}`);
  const R0=await p.evaluate(async()=>{
   const cy='FONDAMENTAL'; const fin=(await API.dataGet(cy,'finances')).payload, el=(await API.dataGet(cy,'eleves')).payload.filter(x=>!x.archive), rem=(await API.dataGet(cy,'remises')).payload;
   window.__dus=window.__dus||{}; window.__cl0={}; const paid={}; fin.filter(x=>x.type==='recu').forEach(r=>paid[r.eleve]=(paid[r.eleve]||0)+r.montant);
   let maxEcart=0, n=0; const mal=[];
   el.forEach(e=>{ window.__dus[e.nom]=(window.__dus[e.nom]||0)+90000; window.__cl0[e.nom]=e.classe;
     const vrai=Math.max(0,window.__dus[e.nom]-(paid[e.nom]||0)); const app=sitEleve(e,fin,rem,'2099-01-01').reste; const d=Math.abs(vrai-app); maxEcart=Math.max(maxEcart,d); n++; if(d>0&&mal.length<3) mal.push({nom:e.nom,vrai,app}); });
   return {n,maxEcart,mal};
  });
  ok(R0.maxEcart===0,`reste à payer affiché (avant passage) : ${R0.n} élèves, écart maximal avec le calcul indépendant = ${R0.maxEcart} F ${R0.maxEcart?JSON.stringify(R0.mal):''}`);
  // ---------- 3) passage par l'interface réelle, de la classe terminale vers la 1ère A
  await go('#/app/a/SCOLARITE/passage'); await p.waitForSelector('[data-act=ps-sel]',{timeout:8000});
  const CLs=['9ème A','8ème A','7ème A','6ème A','5ème A','4ème A','3ème A','2ème A','1ère A'];
  for(const c of CLs){
    await p.evaluate(c=>{ const s=document.querySelector('[data-act=ps-sel]'); s.value=c; s.dispatchEvent(new Event('change',{bubbles:true})); },c); await sleep(450);
    const dis=await p.evaluate(()=>{const b=document.querySelector('[data-act=ps-go]'); return !b||b.disabled;});
    if(dis) continue;
    await p.click('[data-act=ps-go]'); await sleep(250);
    await p.evaluate(a=>{ const f=document.querySelector('.mback form'); f.elements['annee'].value=a; f.requestSubmit(); },ANNEES[Math.min(ia+1,2)]); await sleep(700);
    await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
  }
  // ---------- 4) vérification du passage (décisions, classes, archives)
  const W=await p.evaluate(async()=>{
   const cy='FONDAMENTAL'; const all=(await API.dataGet(cy,'eleves')).payload; const att=window.__att, cl0=window.__cl0; const CLS=['1ère A','2ème A','3ème A','4ème A','5ème A','6ème A','7ème A','8ème A','9ème A'];
   let faux=[], verifies=0;
   Object.keys(att).forEach(nom=>{ const e=all.find(x=>x.nom===nom); if(!e){faux.push(nom+' introuvable');return;} const i=CLS.indexOf(cl0[nom]); verifies++;
     if(att[nom]==='Admis'){ if(i===8){ if(!e.archive) faux.push(nom+' devait être archivé'); } else if(e.archive||e.classe!==CLS[i+1]) faux.push(nom+' devait passer en '+CLS[i+1]+' (est en '+e.classe+(e.archive?', archivé':'')+')'); }
     else if(e.archive||e.classe!==cl0[nom]) faux.push(nom+' devait redoubler en '+cl0[nom]+' (est en '+e.classe+')'); });
   const fin=(await API.dataGet(cy,'finances')).payload; const paid={}; fin.filter(x=>x.type==='recu').forEach(r=>paid[r.eleve]=(paid[r.eleve]||0)+r.montant);
   let finFaux=[]; all.forEach(e=>{ if(window.__dus[e.nom]===undefined) return; const r=reportDe(e.nom,fin); const vrai=window.__dus[e.nom]-(paid[e.nom]||0); const app=r.solde-r.avoir; if(app!==vrai) finFaux.push({nom:e.nom,vrai,app}); });
   return {actifs:all.filter(x=>!x.archive).length, archives:all.filter(x=>x.archive).length, verifies, faux:faux.slice(0,5), nbFaux:faux.length, nbFinFaux:finFaux.length, finFaux:finFaux.slice(0,3), parClasse:Object.fromEntries(CLS.map(c=>[c,all.filter(x=>!x.archive&&x.classe===c).length]))};
  });
  ok(W.nbFaux===0,`passage : ${W.verifies} élèves vérifiés (admis → classe supérieure, 9ème → archivés, redoublants maintenus)`+(W.nbFaux?' '+JSON.stringify(W.faux):''));
  ok(W.nbFinFaux===0,`reports financiers : écart avec « dû cumulé − payé cumulé » sur ${W.verifies} élèves : ${W.nbFinFaux} erreur(s) `+(W.nbFinFaux?JSON.stringify(W.finFaux):''));
  console.log('   après passage :',JSON.stringify(W));
  trace.push({an,...W});
  // ---------- 5) reports financiers : comparaison au calcul indépendant
  const F=await p.evaluate(async()=>{
   const cy='FONDAMENTAL'; const fin=(await API.dataGet(cy,'finances')).payload; const el=(await API.dataGet(cy,'eleves')).payload;
   const rep=(nom)=>reportDe(nom,fin); let somSolde=0,somAvoir=0; el.forEach(e=>{ const r=rep(e.nom); somSolde+=r.solde; somAvoir+=r.avoir; });
   // vérité indépendante : dû cumulé - payé cumulé, calculé élève par élève (90 000 par année passée en classe + arriérés)
   const recus=fin.filter(x=>x.type==='recu'); const payeTot={}; recus.forEach(r=>payeTot[r.eleve]=(payeTot[r.eleve]||0)+r.montant);
   return {somSolde,somAvoir,nbReports:fin.filter(x=>x.kind==='report').length,payeTot:Object.values(payeTot).reduce((a,b)=>a+b,0)};
  });
  console.log('   finances :',JSON.stringify(F));
  trace[trace.length-1].fin=F;
  // ---------- 6) clôture de l'année (archive + préparation de la nouvelle année) par l'interface réelle
  await go('#/app/a/SCOLARITE/archives'); await p.waitForSelector('[data-act=ar-new]',{timeout:8000}); await p.click('[data-act=ar-new]'); await sleep(250);
  await p.evaluate(a=>{ const f=document.querySelector('.mback form'); f.elements['label'].value=a; f.elements['reset'].checked=true; f.requestSubmit(); },an); await sleep(1500);
  await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
  const T=await p.evaluate(async()=>{ const cy='FONDAMENTAL'; const size=async(c)=>JSON.stringify((await API.dataGet(cy,c)).payload).length; const a=(await API.dataGet(cy,'archives')).payload; return {archives:a.length, oct_archives:await size('archives'), oct_notes:await size('notes'), oct_eleves:await size('eleves'), oct_finances:await size('finances'), nbNotesApresReset:(await API.dataGet(cy,'notes')).payload.length}; });
  console.log('   après clôture :',JSON.stringify(T)); trace[trace.length-1].tailles=T;
  ok(T.archives===ia+1,`archives : ${T.archives} année(s) conservée(s)`);
  ok(T.nbNotesApresReset===0,'nouvelle année préparée : notes remises à zéro');
 }
 // ---------- 6b) archives compressées : relecture exacte, ancien format toujours lisible, affichage
 const AR=await p.evaluate(async()=>{ const cy='FONDAMENTAL'; const a=(await API.dataGet(cy,'archives')).payload; const res=[];
   for(const x of a){ const d=await archDonnees(x); res.push({label:x.label,zip:!!x.zdata,plain:!!x.data,nEleves:(d.eleves||[]).length,compte:x.counts.eleves,nNotes:(d.notes||[]).length,compteN:x.counts.notes,ko:Math.round(JSON.stringify(x).length/1024)}); }
   // ancien format (données en clair) : doit rester lisible
   const st=await API.dataGet(cy,'archives'); const vieux={id:'old1',label:'2019-2020',date:'2020-07-01T00:00:00Z',par:'Ancien',counts:{eleves:1,notes:0},data:{eleves:[{nom:'ANCIEN Élève',matricule:'X',classe:'6ème A'}]}}; await API.dataSave(cy,'archives',[...st.payload,vieux],st.version);
   return res; });
 console.log('   archives :',JSON.stringify(AR));
 ok(AR.every(x=>x.zip&&!x.plain&&x.nEleves===x.compte&&x.nNotes===x.compteN),'archives : compressées et relues à l\'identique (élèves et notes)');
 const ko=AR.map(x=>x.ko); console.log('   poids par archive (Ko) :',ko.join(', '),'— avant compression : ~530 à 600 Ko chacune');
 ok(Math.max(...ko)<250,'chaque année archivée pèse moins de 250 Ko (au lieu de ~550 Ko)');
 await go('#/app/a/SCOLARITE/archives'); await sleep(1200);
 const V1=await p.evaluate(async()=>{ const b=[...document.querySelectorAll('[data-act=ar-view]')]; const ids=b.map(x=>x.dataset.id); return ids.length; });
 await p.evaluate(()=>{ document.querySelector('[data-act=ar-view][data-id="old1"]').click(); }); await sleep(500);
 ok(await p.evaluate(()=>/ANCIEN Élève/.test(document.body.innerText)),'ancienne archive (format en clair) : consultation OK'); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
 await p.evaluate(()=>{ const b=[...document.querySelectorAll('[data-act=ar-view]')].find(x=>x.dataset.id!=='old1'); b.click(); }); await sleep(900);
 ok(await p.evaluate(()=>/ELEVE|ANC\d+/.test(document.querySelector('.mback')?document.querySelector('.mback').innerText:'')),'archive compressée : consultation affiche les élèves'); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
 // ---------- 6c) toutes les pages importantes sur l'école à 3 ans de données
 const routes=['#/app','#/app/a/TABLEAU/tableau','#/app/bulletins','#/app/statistiques','#/app/a/SCOLARITE/eleves','#/app/a/SCOLARITE/notes','#/app/a/SCOLARITE/presences','#/app/a/FINANCES/finances','#/app/rapports','#/app/archives','#/app/a/SCOLARITE/passage','#/app/notation','#/app/abonnement'];
 const lent=[]; for(const r of routes){ const t=Date.now(); await p.evaluate(h=>{location.hash=h;},r); await sleep(120); await p.waitForFunction(()=>!document.getElementById('gsbar'),{timeout:15000}).catch(()=>{}); await sleep(200); const ms=Date.now()-t-320;
   const bad=await p.evaluate(()=>{ document.querySelectorAll('.mback').forEach(x=>x.remove()); const t=document.body.innerText; return /\bNaN\b|undefined|\[object/.test(t)?t.match(/.{0,40}(NaN|undefined|\[object).{0,40}/)[0]:''; });
   console.log('   page',r.padEnd(34),String(Math.max(0,ms)).padStart(5),'ms', bad?'  <-- ANOMALIE: '+bad:''); if(bad) fails++; if(ms>1500) lent.push(r); }
 ok(lent.length===0,'aucune page ne dépasse 1,5 s de calcul sur l\'école à 3 ans ('+lent.join(', ')+')');
 // ---------- 7) bilans finaux
 const last=trace[trace.length-1];
 const fin=await p.evaluate(async()=>{ const cy='FONDAMENTAL'; const fin=(await API.dataGet(cy,'finances')).payload, el=(await API.dataGet(cy,'eleves')).payload; const cfg=fin.filter(k=>k.kind==='frais_classe'); const mesures=[]; 
   el.filter(e=>!e.archive).forEach(e=>{ const recus=fin.filter(x=>x.type==='recu'&&x.eleve===e.nom); const paye=recus.reduce((a,b)=>a+b.montant,0); const c=cfg.find(k=>k.classe===e.classe); const brut=c?c.echeances.reduce((a,y)=>a+y.montant,0):0; const r=reportDe(e.nom,fin); const netApp=brut+r.solde-r.avoir; mesures.push({nom:e.nom,paye,brut,solde:r.solde,avoir:r.avoir,resteApp:Math.max(0,netApp-paye)}); });
   return {mesures:mesures.length,exemple:mesures.filter(m=>m.paye>0).slice(0,3)}; });
 console.log('\nÉchantillon situation financière fin de test :',JSON.stringify(fin.exemple));
 console.log('\nTRACE',JSON.stringify(trace.map(t=>({an:t.an,actifs:t.actifs,archives:t.archives,tailles:t.tailles})),null,0));
 ok(errs.length===0,'aucune erreur JavaScript pendant tout le parcours '+JSON.stringify(errs.slice(0,3)));
 console.log(fails?'ÉCHECS '+fails:'ÉCOLE 3 ANS OK'); await b.close(); })();
