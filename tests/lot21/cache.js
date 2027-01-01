const { chromium } = require('playwright'); const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let fails=0; const ok=(c,m)=>{ if(!c){fails++;console.log('ÉCHEC:',m);} else console.log('ok  :',m); };
(async()=>{ const b=await chromium.launch(); const p=await (await b.newContext()).newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(()=>{
  // faux client Supabase : latence 400 ms, compteur de requêtes, base en mémoire avec versions
  window.__db={}; window.__n={from:0,rpc:0}; window.__lat=400;
  const wait=()=>new Promise(r=>setTimeout(r,window.__lat));
  const key=(f)=>f.cycle+'|'+f.collection;
  window.supabase={createClient:()=>({
    auth:{getSession:async()=>({data:{session:null}})},
    rpc:async(n,a)=>{window.__n.rpc++; await wait(); return {data:null,error:null};},
    from:(t)=>{ const f={}; const q={
      select(){return q;}, eq(k,v){f[k]=v;return q;}, insert(o){q._ins=o;return q;}, update(o){q._upd=o;return q;}, single(){q._single=true;return q;},
      async maybeSingle(){ window.__n.from++; await wait(); const r=window.__db[key(f)]; return {data:r?JSON.parse(JSON.stringify(r)):null,error:null}; },
      then(res,rej){ return (async()=>{ window.__n.from++; await wait();
        if(q._ins){ const o=q._ins; window.__db[o.cycle+'|'+o.collection]={payload:o.payload,version:1}; return {data:{version:1},error:null}; }
        if(q._upd){ const r=window.__db[key(f)]; if(!r||r.version!==f.version) return {data:[],error:null}; r.payload=q._upd.payload; r.version++; return {data:[{version:r.version}],error:null}; }
        return {data:null,error:null}; })().then(res,rej); } }; return q; } }) };
 });
 await p.goto('http://localhost:8766/gestion_scolaire_saas.html#/connexion'); await sleep(800);
 const R=await p.evaluate(async()=>{
  const out={}; const n=()=>window.__n.from; await Supa.init();
  window.__db['FONDAMENTAL|eleves']={payload:[{id:'a',nom:'A'}],version:3};
  let t=Date.now(), n0=n();
  const [x,y,z]=await Promise.all([Supa.dataGet('FONDAMENTAL','eleves'),Supa.dataGet('FONDAMENTAL','eleves'),Supa.dataGet('FONDAMENTAL','eleves')]);
  out.simultanees={req:n()-n0,ms:Date.now()-t,v:x.version};
  t=Date.now(); n0=n(); const w=await Supa.dataGet('FONDAMENTAL','eleves'); out.cache={req:n()-n0,ms:Date.now()-t};
  w.payload.push({id:'zz'}); w.payload[0].nom='MUTE'; const w2=await Supa.dataGet('FONDAMENTAL','eleves'); out.isolation={len:w2.payload.length,nom:w2.payload[0].nom};
  n0=n(); const v=await Supa.dataSave('FONDAMENTAL','eleves',[{id:'a',nom:'A'},{id:'b',nom:'B'}],3); const r2=await Supa.dataGet('FONDAMENTAL','eleves'); out.apresEcriture={req:n()-n0,len:r2.payload.length,version:r2.version,vSave:v};
  // écriture PENDANT une lecture : la réponse périmée ne doit pas rester en cache
  window.__lat=300; const pend=Supa.dataGet('FONDAMENTAL','eleves'); await new Promise(r=>setTimeout(r,50)); window.__db['FONDAMENTAL|eleves']={payload:[{id:'c',nom:'C'}],version:9}; window.__lat=10; await Supa.dataSave('FONDAMENTAL','eleves',[{id:'c',nom:'C2'}],9).catch(()=>{}); await pend; window.__lat=10;
  const apres=await Supa.dataGet('FONDAMENTAL','eleves'); out.lectureEnCoursPuisEcriture={nom:apres.payload[0].nom,version:apres.version};
  // conflit de version
  try{ await Supa.dataSave('FONDAMENTAL','eleves',[],1); out.conflit='aucune erreur'; }catch(e){ out.conflit=e.code; }
  // lecture rpc n'efface pas ; écriture rpc efface
  window.__lat=10; await Supa.dataGet('FONDAMENTAL','eleves'); n0=n(); await Supa.mesPermissions().catch(()=>{}); await Supa.dataGet('FONDAMENTAL','eleves'); out.rpcLectureGardeCache=n()-n0;
  n0=n(); try{ await Supa.annulerDemandeAbo?.(); }catch(_){} 
  return out; });
 console.log(JSON.stringify(R,null,1));
 ok(R.simultanees.req===1,'3 lectures simultanées = 1 seule requête');
 ok(R.simultanees.ms<900,'les 3 lectures simultanées prennent ~1 aller-retour ('+R.simultanees.ms+' ms)');
 ok(R.cache.req===0&&R.cache.ms<30,'lecture suivante servie par le cache (0 requête)');
 ok(R.isolation.len===1&&R.isolation.nom==='A','modifier le résultat reçu ne corrompt pas le cache');
 ok(R.apresEcriture.len===2&&R.apresEcriture.version===4,'après enregistrement, la lecture suivante est fraîche (version '+R.apresEcriture.version+')');
 ok(R.lectureEnCoursPuisEcriture.nom==='C2'&&R.lectureEnCoursPuisEcriture.version===10,'réponse périmée arrivée après une écriture : non gardée en cache');
 ok(R.conflit==='CONFLIT_VERSION','version périmée : CONFLIT_VERSION conservé ('+R.conflit+')');
 ok(errs.length===0,'aucune erreur JS '+errs.join('|'));
 console.log(fails?'ÉCHECS '+fails:'CACHE OK'); await b.close(); })();
