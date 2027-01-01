const { chromium } = require('playwright'); const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:430,height:900}}); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:8766/gestion_scolaire_saas.html#/connexion'); await sleep(600);
 await p.click('[data-act=demo-login][data-i="2"]'); await p.waitForSelector('.hbar'); await sleep(1500); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
 const info=await p.evaluate(async()=>{ const cy='FONDAMENTAL'; const uid=()=>Math.random().toString(36).slice(2,10);
  const put=async(c,items)=>{const d=await API.dataGet(cy,c); await API.dataSave(cy,c,items,d.version);};
  const CL=Array.from({length:9},(_,i)=>(i+1)+'ème A'); await put('classes',CL.map(n=>({id:uid(),nom:n,niveau:n})));
  const MAT=['Maths','Français','Sciences','Histoire','Géo','Anglais','EPS','Dessin'].map((nom,i)=>({id:uid(),nom,coef:1+(i%3)})); await put('matieres',MAT);
  const el=Array.from({length:800},(_,i)=>({id:uid(),nom:'ELEVE'+String(i).padStart(4,'0')+' Prénom',sexe:i%2?'M':'F',classe:CL[i%9],matricule:'G-'+i,tel:'+22370'+String(100000+i)})); await put('eleves',el);
  const notes=[]; el.forEach((e,i)=>['T1','T2','T3'].forEach(P=>MAT.forEach(m=>notes.push({id:uid(),eleve:e.nom,matiere:m.nom,periode:P,note:6+((i*7+m.coef*3)%14)})))); await put('notes',notes);
  return {eleves:el.length,notes:notes.length}; });
 console.log('jeu',JSON.stringify(info));
 const cdp=await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 for(const h of ['#/app/a/SCOLARITE/eleves','#/app/a/SCOLARITE/notes','#/app/bulletins','#/app/statistiques','#/app/a/TABLEAU/tableau','#/app/a/SCOLARITE/passage']){
   const t=await p.evaluate(async(h)=>{ const t0=performance.now(); location.hash=h; await new Promise(r=>setTimeout(r,60)); while(document.getElementById('gsbar')) await new Promise(r=>setTimeout(r,30)); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); document.querySelectorAll('.mback').forEach(x=>x.remove()); return Math.round(performance.now()-t0); },h);
   const dom=await p.evaluate(()=>document.querySelectorAll('*').length); console.log(h.padEnd(32),String(t).padStart(6),'ms (CPU x4)  éléments DOM:',dom); }
 console.log('erreurs',errs.length); await b.close(); })();
