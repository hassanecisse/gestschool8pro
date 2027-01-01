const { chromium } = require('playwright'); const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let fails=0; const ok=(c,m)=>{ if(!c){fails++;console.log('ÉCHEC:',m);} else console.log('ok  :',m); };
(async()=>{ const b=await chromium.launch(); const p=await (await b.newContext()).newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(()=>{
  // faux client Supabase : latence 400 ms, compteur de requêtes, base en mémoire avec versions
  window.__db={}; window.__n={from:0,rpc:0}; window.__lat=400;
  const wait=()=>new Promise(r=>setTimeout(r,window.__lat));
  const key=(f)=>f.cycle+'|'+f.collection;
  window.supabase={createClient:()=>({
    auth:{getSession:async()=>({data:{session:null}})},
    rpc:async(n,a)=>{window.__n.rpc++; await wait();
      if(n==='lire_collections'){ window.__lastArgs=a; if(window.__grp_absent) return {data:null,error:{message:'Could not find the function public.lire_collections',code:'PGRST202'}};
        const o={}; a.p_noms.forEach(k=>{const r=window.__db[a.p_cycle+'|'+k]; if(r) o[k]=JSON.parse(JSON.stringify(r));}); return {data:o,error:null}; }
      return {data:null,error:null};},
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

 const G=await p.evaluate(async()=>{
  const out={}; window.__lat=200; const cy='LYCEE'; ['eleves','classes','matieres','notes','presences'].forEach((k,i)=>window.__db[cy+'|'+k]={payload:[{id:k,nom:k}],version:i+1});
  const f0=window.__n.from, r0=window.__n.rpc; let t=Date.now();
  const M=await Supa.dataGetMulti(cy,['eleves','classes','matieres','notes','presences','inexistante']);
  out.groupe={rpc:window.__n.rpc-r0,from:window.__n.from-f0,ms:Date.now()-t,cles:Object.keys(M).length,versions:['eleves','presences'].map(k=>M[k].version),vide:M.inexistante&&M.inexistante.version,tenant:window.__lastArgs.p_tenant};
  const f1=window.__n.from,r1=window.__n.rpc; const u=await Supa.dataGet(cy,'notes'); const M2=await Supa.dataGetMulti(cy,['eleves','notes']); out.cacheApresGroupe={req:(window.__n.from-f1)+(window.__n.rpc-r1),nom:u.payload[0].nom,ok:M2.eleves.payload[0].id};
  // partiellement en cache : seul le manquant est demandé
  window.__db[cy+'|discipline']={payload:[],version:1}; window.__db[cy+'|cahier']={payload:[],version:1}; const r2=window.__n.rpc; await Supa.dataGetMulti(cy,['eleves','discipline','cahier']); out.partiel={rpc:window.__n.rpc-r2,demandes:window.__lastArgs.p_noms};
  // un enregistrement vide le cache : la lecture groupée suivante repart au serveur
  await Supa.dataSave(cy,'eleves',[{id:'z',nom:'Z'}],1); const r3=window.__n.rpc; const M3=await Supa.dataGetMulti(cy,['eleves','classes']); out.apresEcriture={rpc:window.__n.rpc-r3,nom:M3.eleves.payload[0].nom};
  // repli : fonction SQL absente
  window.__grp_absent=true; Supa.dataGetMulti; const cy2='PRO'; ['eleves','classes','notes'].forEach(k=>window.__db[cy2+'|'+k]={payload:[{id:k}],version:1});
  const f4=window.__n.from; const M4=await Supa.dataGetMulti(cy2,['eleves','classes','notes']); out.repli={from:window.__n.from-f4,cles:Object.keys(M4).length,ok:!!M4.notes&&M4.notes.payload[0].id==='notes'};
  const r5=window.__n.rpc; ['eleves','classes','notes'].forEach(k=>window.__db['PETITE|'+k]={payload:[],version:1}); await Supa.dataGetMulti('PETITE',['eleves','classes','notes']); out.pasDeNouvelEssai=window.__n.rpc-r5;
  return out; });
 console.log(JSON.stringify(G));
 ok(G.groupe.rpc===1&&G.groupe.from===0&&G.groupe.cles===6&&G.groupe.ms<400,'lecture groupée : 6 collections en UNE requête ('+G.groupe.ms+' ms)');
 ok(G.groupe.versions.join()==='1,5'&&G.groupe.vide===0,'versions et collection absente (vide, version 0) corrects');
 ok(G.cacheApresGroupe.req===0&&G.cacheApresGroupe.nom==='notes','après lecture groupée, les lectures unitaires/groupées viennent du cache');
 ok(G.partiel.rpc===1&&G.partiel.demandes.join()==='discipline,cahier','lecture partielle : seules les collections manquantes sont demandées');
 ok(G.apresEcriture.rpc===1&&G.apresEcriture.nom==='Z','après enregistrement : relecture fraîche');
 ok(G.repli.from===3&&G.repli.ok,'fonction SQL absente : repli automatique sur 3 lectures unitaires, résultat identique');
 ok(G.pasDeNouvelEssai===0,'après un échec de la fonction groupée, plus aucun nouvel essai inutile');
 ok(errs.length===0,'aucune erreur JS '+errs.join('|'));
 console.log(fails?'ÉCHECS '+fails:'CACHE OK'); await b.close(); })();
