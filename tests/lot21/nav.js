const { chromium } = require('playwright'); const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const b=await chromium.launch(); const p=await (await b.newContext({viewport:{width:430,height:900}})).newPage();
 await p.goto('http://localhost:8766/gestion_scolaire_saas.html#/connexion'); await sleep(600);
 await p.click('[data-act=demo-login][data-i="2"]'); await p.waitForSelector('.hbar'); await sleep(1500); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove()));
 await p.evaluate(()=>{ window.__c=[]; window.__all=new Set(); const o=API.dataGet.bind(API); API.dataGet=(cy,co)=>{ window.__c.push(cy+'|'+co); window.__all.add(cy+'|'+co); return o(cy,co); }; });
 const pages=['#/app/a/SCOLARITE/eleves','#/app/a/SCOLARITE/notes','#/app/a/SCOLARITE/presences','#/app/bulletins','#/app/a/SCOLARITE/classes','#/app/a/SCOLARITE/eleves','#/app/a/FINANCES/finances','#/app/statistiques','#/app/a/SCOLARITE/notes','#/app/a/TABLEAU/tableau'];
 const rows=[]; for(const h of pages){ await p.evaluate(()=>{window.__c=[];}); await p.evaluate(h=>{location.hash=h;},h); await sleep(900); const c=await p.evaluate(()=>window.__c.slice()); rows.push([h.replace('#/app/',''),c.length]); await p.evaluate(()=>document.querySelectorAll('.mback').forEach(x=>x.remove())); }
 const tot=rows.reduce((a,r)=>a+r[1],0); rows.forEach(r=>console.log(String(r[1]).padStart(3),'lectures  ',r[0]));
 console.log('TOTAL lectures de collections :',tot,' | collections distinctes :',await p.evaluate(()=>window.__all.size)); await b.close(); })();
