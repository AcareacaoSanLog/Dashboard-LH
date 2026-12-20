(() => {
  'use strict';
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const districts = {
    MUCURI: [['Itabatã','ITABATAN?'],['Aroeira','AROEIRA|ARUEIRA']],
    CARAVELAS: [['Juerana'],['Rancho Alegre'],['Taquari'],['Santo Antônio / Barcelona','(?:(?:SANTO|STO|S) ANTONIO )?BARCELONA'],['Ponta de Areia'],['Barra de Caravelas']],
    'MEDEIROS NETO': [['Nova Lídice','(?:NOVA|N) LIDICE'],['Juracitaba'],['Itupeva']],
    ALCOBACA: [['São José','SAO JOSE(?: DE ALCOBACA)?'],['Canta Galo','CANTA ?GALO']],
    'NOVA VICOSA': [['Posto da Mata','POSTO (?:DA )?MATA'],['Argolo'],['Helvécia']],
    PRADO: [['Guarani','GUARANI|GUARANY'],['Cumuruxatiba'],['Guaratiba']],
    ITANHEM: [['Ibirajá']]
  };
  for (const rules of Object.values(districts)) for (const rule of rules) {
    rule[1] = new RegExp('\\b(?:' + (rule[1] || norm(rule[0])) + ')\\b');
  }
  function split(city, label) {
    const name = norm(city), raw = norm(label);
    const hits = (districts[name] || []).filter(([,re]) => re.test(raw));
    if (hits.length > 1) return ['',''];
    const [district, pattern] = hits[0] || [''];
    const rest = district ? raw.replace(pattern,' ').trim().replace(/^(?:DISTRITO|POVOADO|BAIRRO)(?: DE| DA| DO)?(?: |$)| (?:DO|DA|DE)$/g,'').trim() : raw;
    if (!rest || rest === name || rest.length > 48 || /^(?:SEM BAIRRO|RUA|R|AV|AVENIDA|TRAVESSA|ESTRADA|RODOVIA|NAO SEI|NULL|VAZIO|DISTRITO|BAIRRO|CEP GERAL|ZONA RURAL)\b|\d{5}/.test(rest)) return [district,''];
    return [district,district ? rest.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()) : label.trim()];
  }
  // Only unambiguous aliases used by the TXF postal map, never substring matches.
  const aliases=new Map([
    ['ITABATA',['Mucuri','Itabatã']],['ITABATAN',['Mucuri','Itabatã']],
    ['POSTO DA MATA',['Nova Viçosa','Posto da Mata']],['HELVECIA',['Nova Viçosa','Helvécia']],
    ['ARGOLO',['Nova Viçosa','Argolo']],['JUERANA',['Caravelas','Juerana']],
    ['BARCELONA',['Caravelas','Santo Antônio / Barcelona']],['GUARANI',['Prado','Guarani']]
  ]);
  function separate(city='',label='',postalCity='') {
    const alias=aliases.get(norm(city)),postal=aliases.get(norm(postalCity));
    const municipio=alias?.[0] || city;
    const [explicit,bairro]=split(municipio,label);
    const fallback=alias || postal;
    const district=explicit || (fallback && norm(fallback[0])===norm(municipio) ? fallback[1] : '');
    return {city:municipio,district,bairro};
  }
  function predict(mapped,shared,cell,fine) {
    const postal=separate(mapped?.cidade,shared?'':mapped?.bairro);
    const ref=fine || cell;
    const city=ref?.[0]?.[0] || postal.city;
    const same=norm(city)===norm(postal.city);
    return {city,district:ref?.[1]?.[0] || (same?postal.district:''),
      bairro:ref?.[2]?.[0] || (same?postal.bairro:'')};
  }
  function areaCode(cell,cep) {
    if(typeof cell!=='string' || !/^(?:\d{8})?:-\d{5}:-\d{5}$/.test(cell)) return undefined;
    const [prefix,y,x]=cell.split(':');
    if(prefix!==cep || +y<Math.floor(-19*111195/160) || +y>Math.floor(-16*111195/160) ||
        +x<Math.floor(-41.5*106000/160) || +x>Math.floor(-38*106000/160)) return undefined;
    return cell;
  }
  // Compare aliases only in the model. Keep the imported and synced labels intact.
  function canonical(text,city) {
    const key=norm(text).replace(/^BAIRRO (?:D[AO] )?/, '')
      .replace(/^JD /,'JARDIM ').replace(/^RES /,'RESIDENCIAL ')
      .replace(/^STO /,'SANTO ').replace(/^STA /,'SANTA ')
      .replace(/([A-Z])0?(\d+)$/, '$1 $2')
      .replace(/ (I|II|III|IV|V)$/,(_,n)=>' '+['','I','II','III','IV','V'].indexOf(n))
      .replace(/ 0+(\d+)$/, ' $1');
    const place=norm(city);
    if(place==='PRADO' && key==='SAO BRAZ') return 'SAO BRAS';
    if(place==='TEIXEIRA DE FREITAS' && key==='ESTANCIA BIQUINE') return 'ESTANCIA BIQUINI';
    if(place==='MUCURI' && key==='ITABATAN') return 'ITABATA';
    return key;
  }
  function consensus(tags) {
    // A disputed point counts once in the denominator and supports neither side.
    const votes=new Map();
    for(const label of tags.values()) {
      if(label.minimum>label.points.size) return null;
      for(const point of label.points) votes.set(point,votes.has(point)?null:label);
    }
    const counts=new Map();
    for(const label of votes.values()) if(label) counts.set(label,(counts.get(label)||0)+1);
    for(const [label,count] of counts) {
      const percent=Math.floor(100*count/votes.size);
      if(count>=3 && percent>=70) return {text:label.text,count,total:votes.size,percent,
        tier:percent>=95?'high':percent>=85?'check':'review'};
    }
    return null;
  }
  function ledger(shared) {
    const entries=new Map();
    function add({area,municipio,distrito,bairro,evidencia}) {
      if (!shared.has(area.slice(0,8)) || (!distrito && !bairro)) return;
      const key=JSON.stringify([area,municipio,distrito,bairro]);
      let e=entries.get(key);
      if (!e) {
        e={fields:{area,municipio,distrito,bairro},seeds:new Set(),points:new Set()};
        entries.set(key,e);
      }
      if (evidencia.startsWith('s:')) e.seeds.add(evidencia);
      else for(let i=2;i<evidencia.length;i+=8) e.points.add(evidencia.slice(i,i+8));
    }
    function model() {
      const areas=new Map(),cells={},conflicts=new Set(),covered=new Set(),ratings=new Map(),disputed=new Map();
      for (const e of entries.values()) {
        const {area,municipio,distrito,bairro}=e.fields;
        if (!areas.has(area)) areas.set(area,[new Map(),new Map(),new Map()]);
        const fields=areas.get(area);
        const seed=[0,0,0];
        for (const item of e.seeds) {
          const [,d,b]=item.split(':').map(Number);
          seed[0]=Math.max(seed[0],d,b);
          seed[1]=Math.max(seed[1],d);
          seed[2]=Math.max(seed[2],b);
        }
        [municipio,distrito,bairro].forEach((text,i)=>{
          if (!text) return;
          const k=i ? canonical(text,municipio) : norm(text), tags=fields[i];
          if (!tags.has(k)) tags.set(k,{text,points:new Set(),minimum:0});
          const label=tags.get(k);
          if(norm(text)===k) label.text=text;
          // A base antiga não contém IDs: nunca somar seu total aos mesmos pontos.
          label.minimum=Math.max(label.minimum,seed[i]);
          for (const p of e.points) label.points.add(p);
        });
      }
      for(const [area,fields] of areas) {
        if(fields.some(tags=>tags.size>1)) disputed.set(area,fields.map(tags=>tags.size>1));
        if(fields[0].size===1 && fields[1].size<=1 && fields[2].size>1) {
          const rating=consensus(fields[2]);
          if(rating) ratings.set(area,{...rating,city:fields[0].keys().next().value,district:fields[1].keys().next().value});
        }
        const result=fields.map((tags,i)=>{
          if (tags.size>1) conflicts.add(area);
          let winner=null;
          for (const label of tags.values()) {
            const count=Math.max(label.points.size,label.minimum);
            if (count>=3) {
              if(i && (label.minimum>=3 || (tags.size===1 && fields[0].size===1))) covered.add(area);
              winner=[label.text,count];
            }
          }
          return tags.size===1 ? winner : null;
        });
        if(result[0] && (result[1]||result[2])) cells[area]=result;
      }
      return {cells,conflicts,covered,ratings,disputed};
    }
    return {entries,add,model};
  }

  const quadrant=q=>Number.isInteger(q) && q>=0 && q<4 ? q : undefined;
  // Old 160 m evidence never implies a quadrant. Only an original ZIP can teach one.
  function fineGrid(base,history) {
    const groups=new Map();
    function register(parent,key) {
      if(!groups.has(parent)) groups.set(parent,new Set());
      groups.get(parent).add(key);
    }
    for(const {fields:{area}} of history.entries.values()) {
      const parent=area.slice(0,-2);
      if(base?.conflicts.has(parent)) register(parent,area);
    }
    function add(p) {
      if(!base?.conflicts.has(p?.cell)) return;
      const key=quadrant(p.quadrant)===undefined ? null : p.cell+':'+p.quadrant;
      register(p.cell,key);
      return key;
    }
    function evaluate() {
      const model=history.model(),hits=new Map();
      let complete=0,partial=0,mixed=0,insufficient=0;
      for(const [parent,keys] of groups) {
        if(keys.size===1 && keys.has(null)) continue;
        const fields=base.disputed.get(parent);
        let ok=0,conflict=false;
        for(const key of keys) {
          if(!key) continue;
          const cell=model.cells[key];
          if(model.conflicts.has(key)) { conflict=true; continue; }
          if(!cell || fields.some((needed,i)=>needed && !cell[i])) continue;
          hits.set(key,cell);
          ok++;
        }
        if(ok===keys.size && ok>=2 && fields.some((needed,i)=>needed &&
          new Set([...keys].map(k=>canonical(hits.get(k)[i][0],hits.get(k)[0][0]))).size>1)) complete++;
        else if(ok) partial++;
        if(conflict) mixed++;
        else if(ok<keys.size) insufficient++;
      }
      return {hits,complete,partial,mixed,insufficient};
    }
    return {add,evaluate};
  }
  const sharedCeps = new Set(`
    45834000 45836000 45839000 45900000 45908000 45909000 45910000 45920000 45923000 45925000
    45928000 45930000 45936000 45940000 45950000 45955000 45960000 45965000 45968000 45970000
    45972000 45980000 45983000 45985001 45985090 45985130 45985142 45985192 45985200 45985324
    45985396 45985398 45985410 45985709 45985711 45986000 45986044 45987000 45987002 45987010
    45987014 45987024 45987100 45987324 45987476 45987554 45987558 45987560 45987566 45987570
    45987578 45987624 45987632 45988142 45988478 45988502 45988594 45989052 45989124 45989142
    45989144 45989146 45989148 45989149 45989170 45989176 45989234 45989244 45989446 45989479
    45990000 45990102 45990280 45990289 45990307 45990678 45991000 45991002 45991010 45991038
    45992000 45992006 45992021 45992057 45992144 45992147 45992249 45992378 45992384 45992426
    45992432 45992538 45992554 45992562 45992586 45992590 45992634 45992690 45992694 45993036
    45993060 45993081 45993162 45993171 45993173 45993225 45993234 45993261 45993286 45993292
    45993350 45993383 45993413 45993419 45993434 45993437 45993440 45993464 45993465 45993469
    45994000 45994093 45994158 45994160 45994162 45994170 45994200 45994226 45994228 45994238
    45994240 45994369 45994375 45994667 45994710 45994770 45994850 45998000 45999000
  `.trim().split(/\s+/));
  const SUPABASE_URL = 'https://ionlbxgwaqyracpztoiv.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_5W-VMD2kk7OmRP1vpEYJ4g_TZCUB93g';
  // Only these two tables are read. The LH client and its cloud state stay separate.
  const el=id=>document.getElementById(id);
  let reader, temporary, user, active, version=0, last=0, pending, changed;
  const blank=()=>({coarse:{},fine:new Map(),conflicts:new Set()});
  let model=blank(), memo=new WeakMap();
  function client(persistent) {
    return window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
      auth:{persistSession:persistent,autoRefreshToken:false,detectSessionInUrl:false,
        ...(!persistent?{storageKey:'lh-geo-memory'}:{})},
      global:{fetch:(input,options={})=>{
        const url=new URL(input.url||input);
        if(url.origin!==SUPABASE_URL || !(url.pathname.startsWith('/auth/v1/') ||
          ((options.method||'GET')==='GET' && /^\/rest\/v1\/dashboard_geo_references(_80)?$/.test(url.pathname)))) {
          throw Error('Operação geográfica não permitida');
        }
        return fetch(input,options);
      }}
    });
  }
  function point(row,cep) {
    if(!sharedCeps.has(cep)) return;
    if(row.geo160) {
      const cell=areaCode(row.geo160,cep);
      if(cell)return {cell,q:quadrant(row.geo80)};
    }
    const lat=Number(String(row.Latitude??row.latitude??'').replace(',','.'));
    const lng=Number(String(row.Longitude??row.longitude??'').replace(',','.'));
    if(!(lat>=-19 && lat<=-16 && lng>=-41.5 && lng<=-38))return;
    return {cell:[cep,Math.floor(lat*111195/160),Math.floor(lng*106000/160)].join(':'),
      q:(Math.floor(lat*111195/80)&1)*2+(Math.floor(lng*106000/80)&1)};
  }
  function locate(row,cep,city,label,manual) {
    const cached=memo.get(row);
    if(cached && cached.cep===cep && cached.city===city && cached.label===label && cached.manual===manual) return cached.result;
    const postal=window.TXF_CEP_MAP[cep],shared=sharedCeps.has(cep),p=point(row,cep);
    const coarse=model.coarse[p?.cell],fine=p && model.fine.get(p.cell+':'+p.q);
    const byCep=predict(postal,shared),guess=predict(postal,shared,coarse,fine);
    const old=!!row.__txfRowId && !row.geoVersion && !p && !row.Latitude;
    if(old && shared && postal && city===postal.cidade && label===postal.bairro) {city='';label='';}
    const srcCity=manual?.cidade || (city==='Sem cidade'?'':city);
    const srcLabel=manual?.bairro || (label==='Sem bairro'?'':label);
    const source=separate(srcCity||byCep.city||guess.city,srcLabel);
    const mismatch=(a,b)=>a && b && norm(a)!==norm(b);
    const conflict=!!(mismatch(byCep.city,guess.city)||mismatch(source.city,guess.city)||
      mismatch(source.district,guess.district)||mismatch(byCep.district,guess.district));
    const district=source.district || (!conflict && guess.district) || '';
    const neighborhood=(source.district?source.bairro:srcLabel) || (!conflict && guess.bairro) || '';
    const origin=conflict?'Revisar município/distrito':manual?'CEP manual':srcLabel?'Planilha':
      fine?'80 m':coarse?'160 m':byCep.city?'CEP':'Sem referência';
    const result={city:source.city || 'Sem cidade',district,neighborhood,
      bairro:[district,neighborhood].filter(Boolean).join(' / ')||'Sem bairro',
      origin,review:conflict||!source.city||(!district&&!neighborhood),
      geo160:p?.cell,geo80:p?.q};
    memo.set(row,{cep,city,label,manual,result});
    return result;
  }
  function status(text,login=false) {
    el('geoState').textContent=text;
    el('geoConnect').hidden=!login;
  }
  async function layer(db,table,signal) {
    const data=ledger(sharedCeps);
    let cursor=0;
    for(;;){
      const {data:rows,error,status:code}=await db.from(table).select('id,area,municipio,distrito,bairro,evidencia')
        .gt('id',cursor).order('id').limit(1000).abortSignal(signal);
      if(error || !Array.isArray(rows))throw Object.assign(Error('Leitura indisponível'),{
        denied:code===401 || code===403 || ['42501','PGRST301','PGRST303'].includes(error?.code)
      });
      if(!rows.length)break;
      const next=Number(rows.at(-1).id);
      if(next<=cursor)throw Error('Página inválida');
      rows.forEach(data.add);
      cursor=next;
    }
    if(!cursor)throw Object.assign(Error('Sem referências autorizadas'),{denied:true});
    return data;
  }
  function reset() {
    version++;active?.abort();pending=null;user=null;temporary=null;last=0;
    memo=new WeakMap();model=blank();
    el('geoForm').reset();el('geoDialog').close();el('geoRefresh').disabled=false;
    status('Base de CEPs');
  }
  function disconnect() {
    const owner=user;
    reset();
    user=owner;
    status('Somente CEP · Conecte a conta da Expectativa',true);
    changed();
  }
  function sharedReader() {
    const db=client(true);
    db.auth.onAuthStateChange(event=>{
      if(event==='SIGNED_OUT' && user && !temporary) disconnect();
    });
    return db;
  }
  function refresh(force=false) {
    if(!user || pending || (!force && Date.now()-last<300000))return pending;
    const id=version,controller=active=new AbortController();
    const timer=setTimeout(()=>controller.abort(),60000);
    status('Consultando a base da Expectativa…');
    el('geoRefresh').disabled=true;
    pending=(async()=>{
      try {
        const db=temporary || (reader ||= sharedReader());
        const auth=await db.auth.getSession();
        if(version!==id)return;
        if(!auth.data?.session) {
          disconnect();
          return;
        }
        if(!auth.data.session.access_token) return disconnect();
        const [coarse,fine]=await Promise.all(['dashboard_geo_references','dashboard_geo_references_80']
          .map(table=>layer(db,table,controller.signal)));
        if(version!==id)return;
        const base=coarse.model(),detail=fineGrid(base,fine).evaluate();
        model={coarse:base.cells,fine:detail.hits,conflicts:base.conflicts};
        memo=new WeakMap();last=Date.now();
        status('Expectativa · '+new Set([...base.covered].map(k=>k.slice(0,8))).size+
          ' CEPs com referência · '+detail.hits.size+' subdivisões de 80 m');
        changed();
      } catch(e) {
        controller.abort();
        if(id===version && e.denied) return disconnect();
        if(id===version)status(last?'Atualização pendente · Última leitura mantida':'Sem acesso à base da Expectativa · Somente CEP',true);
      } finally {
        clearTimeout(timer);
        if(id===version){pending=null;el('geoRefresh').disabled=false;}
      }
    })();
    return pending;
  }
  function start(owner,onChange){
    if(user!==owner)reset();
    user=owner;changed=onChange;
    refresh();
  }
  el('geoRefresh').onclick=()=>refresh(true);
  el('geoConnect').onclick=()=>{el('geoError').textContent='';el('geoDialog').showModal();};
  el('geoClose').onclick=()=>el('geoDialog').close();
  el('geoDialog').onclose=()=>el('geoForm').reset();
  el('geoForm').onsubmit=async event=>{
    event.preventDefault();
    const id=version,btn=el('geoSubmit');
    btn.disabled=true;
    try {
      const db=client(false);
      const {error}=await db.auth.signInWithPassword({email:el('geoEmail').value.trim(),password:el('geoPass').value});
      if(error)throw error;
      if(!user||version!==id||!el('geoDialog').open)return;
      temporary=db;el('geoDialog').close();
      await pending;
      if(version===id)refresh(true);
    } catch {el('geoError').textContent='Não foi possível entrar na Expectativa.';}
    finally{btn.disabled=false;el('geoPass').value='';}
  };
  window.LhGeo={start,reset,locate,refresh};
})();
