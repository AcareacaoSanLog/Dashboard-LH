(() => {
  'use strict';
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const districts = {
    MUCURI: [['Itabatã','ITABATAN?'],['Aroeira','AROEIRA|ARUEIRA']],
    CARAVELAS: [['Juerana'],['Rancho Alegre'],['Taquari'],['Santo Antônio / Barcelona','(?:(?:SANTO|STO|S) ANTONIO (?:DE )?)?BARCELONA'],['Ponta de Areia'],['Barra de Caravelas']],
    'MEDEIROS NETO': [['Nova Lídice','(?:NOVA|N) LIDICE'],['Juracitaba'],['Itupeva']],
    ALCOBACA: [['São José','SAO JOSE(?: DE ALCOBACA)?'],['Canta Galo','CANTA ?GALO']],
    'NOVA VICOSA': [['Posto da Mata','POSTO (?:DA )?MATA'],['Argolo'],['Helvécia']],
    PRADO: [['Guarani','GUARANI|GUARANY'],['Cumuruxatiba'],['Guaratiba']],
    ITANHEM: [['Ibirajá'],['Batinga']],
    ITAMARAJU: [['Nova Alegria'],['Pirajá'],['Ita-Azul'],['São Paulinho']],
    VEREDA: [['São José do Prado']]
  };
  for (const rules of Object.values(districts)) for (const rule of rules) {
    rule[1] = new RegExp('\\b(?:' + (rule[1] || norm(rule[0])) + ')\\b');
  }
  function split(city, label) {
    const name = norm(city), raw = norm(label);
    if(/^(RUA|R|AVENIDA|AV|TRAVESSA|RODOVIA|ESTRADA) /.test(raw)) return ['',label.trim()];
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
    ['BARCELONA',['Caravelas','Santo Antônio / Barcelona']],['GUARANI',['Prado','Guarani']],
    ['SANTO ANTONIO DE BARCELONA',['Caravelas','Santo Antônio / Barcelona']],
    ['SANTO ANTONIO BARCELONA',['Caravelas','Santo Antônio / Barcelona']]
  ]);
  const cities=new Map(Object.values(window.TXF_CEP_MAP || {}).map(({cidade})=>[norm(cidade),cidade]));
  const districtLabels=new Map();
  for(const [city,rules] of Object.entries(districts)){
    for(const [name] of rules){
      districtLabels.set(norm(name),name);
      if(name!=='São José' && !aliases.has(norm(name))) aliases.set(norm(name),[cities.get(city),name]);
    }
  }
  const spellings=new Map(Object.entries({
    JUERANNA:'Juerana',JUREANA:'Juerana',TAQUARY:'Taquari',TAQUARI:'Taquari',
    TACUARI:'Taquari',ITABATAN:'Itabatã',GUARANY:'Guarani',HELVESSIA:'Helvécia',
    'POSTO DA MATTA':'Posto da Mata','POSTO MATA':'Posto da Mata','N LIDICE':'Nova Lídice',
    'CENTRRO':'Centro','CENTOR':'Centro','CENTRO':'Centro','SAO LOURENCO':'São Lourenço'
  }));
  const txfNames=new Map();
  function formatName(text,city){
    const key=canonical(text,city);
    if(!key || key==='SEM BAIRRO') return '';
    const known=spellings.get(key) || (norm(city)==='TEIXEIRA DE FREITAS' && txfNames.get(key));
    if(known) return known;
    return text.trim().toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').replace(/\p{L}+/gu,(word,i)=>{
      if(i && /^(de|da|do|das|dos|e)$/.test(word)) return word;
      if(/^(i|ii|iii|iv|v)$/.test(word)) return word.toUpperCase();
      return word[0].toUpperCase()+word.slice(1);
    });
  }
  function separate(city='',label='',postalCity='') {
    city=cities.get(norm(city)) || spellings.get(norm(city)) || city.trim();
    label=spellings.get(norm(label)) || label;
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
    if(typeof cell!=='string' || !/^(?:\d{8})?:-?\d{1,5}:-?\d{1,6}$/.test(cell)) return undefined;
    const [prefix,y,x]=cell.split(':');
    if(prefix!==cep || +y<Math.floor(-90*111195/160) || +y>Math.floor(90*111195/160) ||
        +x<Math.floor(-180*106000/160) || +x>Math.floor(180*106000/160)) return undefined;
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
  function ledger() {
    const entries=new Map();
    function add({area,municipio,distrito,bairro,evidencia}) {
      if (!distrito && !bairro) return;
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
  const snapshotId='torre-controle-txf-latest';
  const mapFields='day:payload->>trackingMapDay,stamp:payload->>importedAt,registry:payload->trackingLocationRegistry';
  const cepFields='stamp:payload->>importedAt,rows:payload->rows';
  function permittedSnapshot(url) {
    const q=url.searchParams;
    return url.pathname==='/rest/v1/dashboard_state' && q.get('id')==='eq.'+snapshotId &&
      [mapFields,cepFields].includes(q.get('select')) && [...q.keys()].length===2;
  }
  function client(persistent) {
    return window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
      auth:{persistSession:persistent,autoRefreshToken:false,detectSessionInUrl:false,
        ...(!persistent?{storageKey:'lh-geo-memory'}:{})},
      global:{fetch:(input,options={})=>{
        const url=new URL(input.url||input);
        if(url.origin!==SUPABASE_URL || !(url.pathname.startsWith('/auth/v1/') ||
          ((options.method||input.method||'GET')==='GET' &&
          (/^\/rest\/v1\/dashboard_geo_references(_80)?$/.test(url.pathname)||permittedSnapshot(url))))) {
          throw Error('Operação geográfica não permitida');
        }
        return fetch(input,options);
      }}
    });
  }
  function coordinate(value) {
    const text=String(value??'').trim().replace(',','.');
    return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  }
  function point(row,cep='') {
    if(row.spxGeo && areaCode(cep+row.spxGeo.cell,cep))
      return {cell:cep+row.spxGeo.cell,q:quadrant(row.spxGeo.q)};
    const lat=coordinate(row.Latitude??row.latitude);
    const lng=coordinate(row.Longitude??row.longitude);
    if(!(Math.abs(lat)<=90 && Math.abs(lng)<=180 && (lat!==0 || lng!==0))){
      const cell=areaCode(row.geo160,cep);
      return cell ? {cell,q:quadrant(row.geo80)} : undefined;
    }
    return {cell:[cep,Math.floor(lat*111195/160),Math.floor(lng*106000/160)].join(':'),
      q:(Math.floor(lat*111195/80)&1)*2+(Math.floor(lng*106000/80)&1)};
  }
  // December TXF history: no registered bairro, unanimous across at least three distinct BRs.
  const historical = new Map();
  for (const [name, codes] of Object.entries({
    'Bom Jesus':'45985048 45985050 45985060 45985064 45985078 45985082',
    'Centro':'45985100 45985138 45985146 45985240 45985242 45987050',
    'Santa Rita':'45985321 45985363 45985424',
    'Arutef':'45985390 45985408 45985426',
    'Residencial dos Pioneiros':'45985607 45985613',
    'Ouro Verde':'45985729 45985747',
    'Estância Biquine':'45986092',
    'Setor Bahia Sul':'45986334 45986336 45986346 45986374 45986392',
    'Wilson Guimarães Soares':'45987004 45987016 45987030',
    'Novo Horizonte':'45987056 45987062 45987076',
    'Recanto do Lago':'45987080 45987128 45987132 45987192 45987196 45987900',
    'Jardim Europa':'45987213',
    'Colina Verde':'45987276 45987344 45987396 45987412 45987444 45987730 45987732 45987742 45987766 45987772 45987774 45987792',
    'São José':'45988066 45988078 45988900',
    'Mirante do Rio':'45988140 45988148 45988153 45988158 45988167 45988172',
    'Vila Feliz':'45988344',
    'Nova América':'45988472 45988487 45988523 45988532',
    'Caminho do Mar':'45988558 45988582 45988586 45988598',
    'Caminho do Mar II':'45988616 45988628 45988630 45988646',
    'Irmã Dulce':'45989008 45989012 45989016',
    'Castelinho':'45989043',
    'Jerusalém':'45989151 45989161 45989186 45989190 45989201',
    'Nova Jerusalém':'45989222 45989230',
    'Nanuque':'45989389 45989398',
    'Monte Castelo':'45990015 45990051 45990072',
    'Bela Vista':'45990169 45990175 45990190 45990901',
    'Santa Rosa de Lima':'45990356 45990372 45990374 45990376 45990386',
    'Vila Caraípe':'45990400 45990462 45990482 45990520 45990538 45990544 45990552 45990580',
    'Jardim Planalto':'45990610 45990630',
    'Vila Verde':'45990670',
    'Jardim Caraípe':'45990716 45990744 45990764 45990794',
    'Urbis I':'45990850 45990866 45990874 45990888',
    'Urbis II':'45991014',
    'Bonadiman':'45991050 45991114 45991122 45991126 45991154 45991156',
    'Portal Sul':'45991160 45991180 45991200',
    'São Lourenço':'45992020 45992048 45992063 45992084 45992114 45992156 45992165 45992192',
    'Kaikan':'45992210 45992222 45992252 45992255',
    'Universitário':'45992273 45992282 45992309 45992315 45992339 45992342',
    'Liberdade II':'45992369 45992444',
    'Kaikan Sul':'45992506 45992518',
    'Eixo Sul':'45992598 45992610 45992658 45992660 45992686',
    'Vila Vargas':'45993003 45993009 45993030 45993057 45993072 45993084 45993093 45993099',
    'Tancredo Neves':'45993132 45993166 45993168 45993172 45993178 45993196 45993202 45993216',
    'Arco Verde':'45993323',
    'Redenção':'45994021',
    'Luís Eduardo Magalhães':'45994150 45994204',
    'Nova Teixeira':'45994314 45994318',
    'Jardim Liberdade':'45994366 45994378 45994381',
    'Ulisses Guimarães':'45994735 45994755 45994758 45994809 45994812 45994827',
    'Jardim Beira Rio':'45994874 45995061',
    'Residencial Terras da Bahia':'45995326 45995328 45995346 45995356'
  })) for (const code of codes.split(' ')) historical.set(code, name);

  for(const name of [...Object.values(window.TXF_CEP_MAP || {}).filter(v=>v.cidade==='Teixeira de Freitas').map(v=>v.bairro),
    ...historical.values(),'Vila Caraípe','Liberdade I','Liberdade II','Urbis I','Urbis II','Urbis III']){
    if(name) txfNames.set(canonical(name,'Teixeira de Freitas'),name);
  }
  // Explicit operational exceptions only. A neighborhood called Centro never selects a city.
  function resolveLabel(city,label,manual){
    const parts=label.split(/\s*[,;/|]\s*|\s+-\s+/).filter(Boolean);
    const matches=parts.map(part=>{
      const key=norm(part).replace(/^(?:DISTRITO|POVOADO|BAIRRO)(?: DE| DA| DO)? /,'');
      return aliases.get(norm(spellings.get(key)||key));
    });
    const candidates=matches.filter(Boolean);
    const source=separate(city,label);
    if(!candidates.length) return source;
    const [parent,district]=candidates[0];
    if(candidates.some(([,name])=>name!==district)) return {...source,review:true};
    const mismatch=source.city && norm(source.city)!==norm(parent);
    const exception=(norm(source.city)==='VEREDA' && district==='Ibirajá') ||
      (norm(source.city)==='ALCOBACA' && district==='Taquari');
    if(mismatch && (manual || !exception)) return {...source,review:true};
    return {city:parent,district,bairro:parts.filter((_,i)=>!matches[i]).join(' / '),review:!!mismatch};
  }

  // Compare the existing coarse cell to the public village center, never a recipient point.
  function nearVillage(point,lat,lon){
    if(!point) return false;
    const [,y,x]=point.cell.split(':').map(Number);
    return Math.hypot((y+.5)*160-lat*111195,(x+.5)*160-lon*106000)<500;
  }
  function reviewedLocation(cep,point,city,label,postal){
    const place=norm(city),name=norm(label);
    if(cep==='45834000' && (!place || place==='JUCURUCU') &&
        (name==='NOVA ALEGRIA' || (!name && nearVillage(point,-16.87104,-39.90944)))){
      return {city:'Itamaraju',district:'Nova Alegria',neighborhood:'',origin:'Localidade estimada',estimate:true};
    }
    if((cep==='45980000'||cep==='45983000') && (!place||place==='PRADO') &&
        /^(CUMURUXATIBA )?CANTA GALO$/.test(name)){
      return {city:'Prado',district:'Cumuruxatiba',neighborhood:'Canta Galo',origin:'Localidade'};
    }
    if(cep==='45938000' && (!place||place==='TEIXEIRA DE FREITAS') && !name){
      return {city:'Mucuri',district:'',neighborhood:'',origin:'Conferir distrito',review:true};
    }
    if((cep==='45985348' && place==='NOVA VICOSA' && name==='ARGOLO') ||
       (cep==='45993273' && place==='NOVA VICOSA' && name==='HELVECIA') ||
       (cep==='45985279' && place==='VEREDA' && !name)){
      return {city:postal.cidade,district:'',neighborhood:postal.bairro,origin:'CEP estimado',estimate:true};
    }
  }
  const postalAdditions={
    45989443:'Nanuque',45987144:'Recanto do Lago',45985345:'Santa Rita',45988570:'Caminho do Mar',
    45992614:'Eixo Sul',45987440:'Colina Verde',45987634:'Colina Verde',45986056:'Estância Biquine',
    45990133:'Bela Vista',45992258:'Kaikan',45992435:'Liberdade II',45993120:'Tancredo Neves',
    45986330:'Setor Bahia Sul',45992189:'São Lourenço',45985176:'Centro',45987584:'Colina Verde',
    45989122:'Castelinho',45990430:'Vila Caraípe',45993307:'Alto do Tancredo'
  };
  function locate(row,cep,city,label,manual) {
    const cached=memo.get(row);
    if(cached && cached.cep===cep && cached.city===city && cached.label===label && cached.manual===manual) return cached.result;
    const mapped=window.TXF_CEP_MAP[cep],p=point(row,cep);
    const postal=mapped && !mapped.bairro && postalAdditions[cep] ? {...mapped,bairro:postalAdditions[cep]} : mapped;
    const shared=sharedCeps.has(cep)||cep==='45992258'||cep==='45988570';
    // Store valid cells everywhere, but use the regional model only inside its coverage.
    const [,y,x]=p?p.cell.split(':'):[];
    const outside=p && (y<Math.floor(-19*111195/160)||y>Math.floor(-16*111195/160)||
      x<Math.floor(-41.5*106000/160)||x>Math.floor(-38*106000/160));
    const coarse=!outside && model.coarse[p?.cell],fine=p && !outside && model.fine.get(p.cell+':'+p.q);
    const byCep=predict(postal,shared),guess=predict(postal,shared,coarse,fine);
    const postalDistrict=({45965000:'Nova Lídice',45972000:'Ibirajá',45958000:'São José do Prado',45905000:'Ponta de Areia'})[cep];
    if(postalDistrict){
      byCep.district=postalDistrict;
      if(!guess.district && norm(guess.city)===norm(byCep.city)) guess.district=postalDistrict;
    }
    const old=!!row.__txfRowId && !row.geoVersion && !p && !row.Latitude;
    if(old && shared && postal && city===postal.cidade && label===postal.bairro) {city='';label='';}
    // A note about the shared postal code is not a neighborhood or a manual override.
    const generalNote=value=>cep==='45990000' && /^CEP GERAL\b/.test(norm(value));
    const manualLabel=generalNote(manual?.bairro)?'':manual?.bairro;
    const srcCity=manual?.cidade || (norm(city)==='SEM CIDADE'?'':city);
    const srcLabel=manualLabel || (norm(label)==='SEM BAIRRO' || generalNote(label)?'':label);
    const geoCity=guess.city;
    const geoLabel=resolveLabel(geoCity,guess.bairro||'',false);
    const geoDistrict=resolveLabel(geoCity,guess.district||'',false);
    const geoName=geoDistrict.district || districtLabels.get(norm(guess.district)) || guess.district;
    const area=geoName ? geoDistrict : geoLabel;
    guess.district=geoName || geoLabel.district;
    if(geoLabel.district && geoLabel.district===guess.district) guess.bairro=geoLabel.bairro;
    const source=resolveLabel(srcCity||byCep.city||geoCity,srcLabel,manual);
    if(!manual && !srcLabel && area.review && area.district && norm(source.city)===norm(geoCity)){
      source.city=area.city;
      source.district=area.district;
      source.bairro=guess.bairro;
      source.review=true;
    }
    const mismatch=(a,b)=>a && b && norm(a)!==norm(b);
    const conflict=!!(source.review||geoLabel.review||geoDistrict.review||mismatch(byCep.city,guess.city)||mismatch(source.city,guess.city)||
      mismatch(source.district,guess.district)||mismatch(byCep.district,guess.district));
    const district=source.district || (!conflict && guess.district) || '';
    let neighborhood=(source.district?source.bairro:srcLabel) || (!conflict && guess.bairro) || '';
    const teixeira=norm(source.city)==='TEIXEIRA DE FREITAS';
    const estimate=teixeira && !conflict && !district && !neighborhood && (!manual || generalNote(manual.bairro)) &&
      norm(postal?.cidade)===norm(source.city) && (postal.bairro || historical.get(cep));
    if(estimate) neighborhood=estimate;
    neighborhood=formatName(neighborhood,source.city);
    const origin=estimate?(postal.bairro?'CEP estimado':'Histórico estimado'):conflict?'Revisar município/distrito':manual?'CEP manual':srcLabel?'Planilha':
      fine?'80 m':coarse?'160 m':byCep.city?'CEP':'Sem referência';
    const result={city:source.city || 'Sem cidade',district,neighborhood,
      bairro:[district,neighborhood].filter(Boolean).join(' / ')||'Sem bairro',
      origin,estimate:!!estimate,review:!!estimate||conflict||!source.city||(!district&&!neighborhood),
      geo160:p?.cell,geo80:p?.q};
    const correction=!manual && reviewedLocation(cep,p,srcCity,srcLabel,postal);
    if(correction){
      Object.assign(result,{estimate:false,review:false},correction);
      result.bairro=[result.district,result.neighborhood].filter(Boolean).join(' / ')||'Sem bairro';
      result.review=!!(result.review||result.estimate);
    }
    const spx=row.spxGeo;
    if(spx && p && spx.city && spx.district) {
      const known=result.city && result.city!=='Sem cidade';
      const different=known && norm(result.city)!==norm(spx.city);
      const seat=norm(spx.city)===norm(spx.district);
      if(different || (!seat && mismatch(result.district,spx.district))) {
        result.review=true;
        result.origin='Revisar SPX / '+result.origin;
      } else {
        if(!known)result.city=spx.city;
        const inferred=spx.label && resolveLabel(spx.city,spx.label,false);
        if(!result.district)result.district=seat ? (inferred?.city===spx.city && inferred.district || '') : spx.district;
        // A CNEFE locality may share a name with a district in another municipality.
        const localityInDistrict=!seat && norm(spx.label)!==norm(spx.district);
        if(!result.neighborhood && inferred && (localityInDistrict || (!inferred.district && !inferred.review)) && !conflict) {
          result.neighborhood=formatName(spx.label,spx.city);
          result.estimate=true;
          result.origin='SPX · Bairro estimado';
        } else if(!known || result.origin==='Sem referência') {
          result.origin='SPX · IBGE';
        }
        result.review=!!(conflict || result.estimate || !result.neighborhood || result.origin.startsWith('Conferir'));
        result.bairro=[result.district,result.neighborhood].filter(Boolean).join(' / ')||'Sem bairro';
      }
      result.spx=true;
    }
    if(outside) {
      result.review=true;
      result.origin+=' · Fora da região';
    }
    memo.set(row,{cep,city,label,manual,result});
    return result;
  }
  function status(text,login=false) {
    el('geoState').textContent=text;
    el('geoConnect').hidden=!login;
  }
  async function layer(db,table,signal) {
    const data=ledger();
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
    clearTracking();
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
        loadTracking(force);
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
        if(id===version && e.denied) {
          status('Áreas da Expectativa indisponíveis',true);
          return;
        }
        if(id===version)status(last?'Atualização pendente · Última leitura mantida':'Sem acesso à base da Expectativa · Somente CEP',true);
      } finally {
        clearTimeout(timer);
        if(id===version){pending=null;el('geoRefresh').disabled=false;}
      }
    })();
    return pending;
  }
  // Keep the read-through supplement in this authenticated tab only.
  let trackingContext,request,loaded,extra=new Map();
  const trackingStatus=text=>{el('trackingState').textContent=text;};
  function clearTracking(){
    request?.abort();request=null;loaded=null;extra=new Map();
    trackingStatus('');
  }
  const brKey=v=>String(v||'').toUpperCase().replace(/\s+/g,'');
  const validCep=v=>{
    const digits=String(v||'').trim().replace(/[-.\s]/g,'');
    return /^\d{8}$/.test(digits)&&digits!=='00000000'?digits:'';
  };
  const cleanField=v=>typeof v==='string'&&v.length<=100&&norm(v)&&
    !/^(SEM (CIDADE|BAIRRO|DISTRITO|MUNICIPIO)|NAO INFORMADO|NULL|N A|0)$/.test(norm(v))?v.trim():'';
  function indexLocations(registry,rows,keys) {
    const indexed=new Map();
    function add(key,item,fromMap){
      key=brKey(key);
      if(!keys.has(key)||!item)return;
      const entry=indexed.get(key)||{};
      const city=cleanField(item.city)||cleanField(item.buyer_address_city_name)||cleanField(item.municipio);
      const district=cleanField(item.district)||cleanField(item.distrito);
      const bairro=cleanField(item.bairro)||cleanField(item.neighborhood);
      const loc=separate(city,bairro);
      // The district parser normalizes accents. Recover the original neighborhood spelling.
      const original=bairro.split(/\s*[,;/|]\s*|\s+-\s+/).find(s=>norm(s)===norm(loc.bairro));
      const values=fromMap?{city:loc.city,district:district||loc.district,neighborhood:original||loc.bairro,cep:validCep(item.cep)}:{cep:validCep(item.cep)};
      for(const [field,value] of Object.entries(values)){
        if(!value)continue;
        if(entry[field]&&norm(entry[field])!==norm(value)){
          if(field==='cep')entry.cepConflict=true;
          else entry.conflict=true;
        }else entry[field]=value;
      }
      indexed.set(key,entry);
    }
    for(const [key,item] of Object.entries(registry||{}))add(key,item,true);
    for(const row of rows||[])add(row.tracking,row,false);
    for(const item of indexed.values())if(item.cepConflict)delete item.cep;
    return indexed;
  }
  function combine(base,cep,item) {
    if(!item)return base;
    const city=cleanField(base.city),district=cleanField(base.district),bairro=cleanField(base.neighborhood);
    if(city&&district&&bairro&&validCep(cep))return base;
    const mismatch=(a,b)=>a&&b&&norm(a)!==norm(b);
    const mapped=window.TXF_CEP_MAP[item.cep];
    const postal=separate(mapped?.cidade,sharedCeps.has(item.cep)?'':mapped?.bairro);
    if(item.conflict||mismatch(city,item.city)||mismatch(district,item.district)||
       mismatch(validCep(cep),item.cep)||mismatch(city||item.city,postal.city)||
       mismatch(district||item.district,postal.district)||
       (mismatch(bairro,item.neighborhood)&&!base.estimate))return {...base,review:true,trackingConflict:true};
    const next={...base};
    const additions=[];
    if(!city&&(item.city||postal.city)){next.city=item.city||postal.city;additions.push('cidade');}
    if(!district&&(item.district||postal.district)){next.district=item.district||postal.district;additions.push('distrito');}
    if(!bairro&&(item.neighborhood||postal.bairro)){
      next.neighborhood=formatName(item.neighborhood||postal.bairro,next.city);
      if(next.neighborhood)additions.push('bairro');
    }
    if(!validCep(cep)&&item.cep){next.trackingCep=item.cep;additions.push('CEP');}
    if(item.cepConflict&&!validCep(cep))next.trackingConflict=true;
    if(!additions.length)return next.trackingConflict?{...next,review:true}:base;
    next.bairro=[next.district,next.neighborhood].filter(Boolean).join(' / ')||'Sem bairro';
    next.origin=(base.origin==='Sem referência'?'':base.origin+' · ')+'Rastreio Cidades: '+additions.join(', ');
    next.tracking=true;
    next.review=!!(next.trackingConflict||base.estimate||!cleanField(next.city)||!next.neighborhood||/Revisar|Conferir|Fora da região/.test(base.origin));
    return next;
  }
  function supplement(row,base,cep) {
    const hit=extra.get(row);
    if(!hit)return base;
    if(hit.base!==base||hit.cep!==cep){
      hit.base=base;hit.cep=cep;hit.result=combine(base,cep,hit.item);
    }
    return hit.result;
  }
  const dayOf=stamp=>Number.isFinite(Date.parse(stamp))?
    new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(stamp)):'';
  async function loadTracking(force=false){
    if(!user||!trackingContext)return;
    if(!force&&loaded===trackingContext(true))return;
    const ctx=trackingContext();
    if(!ctx.day||!ctx.source.length){clearTracking();return;}
    if(loaded!==ctx.source)clearTracking();
    if(!force&&loaded===ctx.source)return;
    const keys=new Set(ctx.entries.map(e=>e.key));
    if(!keys.size){clearTracking();loaded=ctx.source;trackingStatus('Rastreio · Sem lacunas');return;}
    request?.abort();
    const ctrl=request=new AbortController();
    loaded=ctx.source;
    const current=()=>request===ctrl && trackingContext(true)===ctx.source;
    const timer=setTimeout(()=>ctrl.abort(),25000);
    trackingStatus('Rastreio · Consultando BRs…');
    try{
      const db=temporary||(reader ||= sharedReader());
      const auth=await db.auth.getSession();
      if(!current())return;
      if(!auth.data?.session?.access_token)throw Error('Conecte a Expectativa');
      async function read(fields){
        const {data,error}=await db.from('dashboard_state').select(fields).eq('id',snapshotId)
          .abortSignal(ctrl.signal).maybeSingle();
        if(error||!data)throw Error('Leitura indisponível');
        return data;
      }
      const data=await read(mapFields);
      if(!current())return;
      if(dayOf(data.stamp)!==ctx.day||(data.day&&data.day!==ctx.day))throw Error('Dia diferente da LH');
      let rows=[],partial=false;
      if(ctx.entries.some(e=>!validCep(e.cep))){
        try{
          const res=await read(cepFields);
          if(res.stamp!==data.stamp||!Array.isArray(res.rows))throw Error();
          rows=res.rows;
        }catch{partial=true;}
      }
      if(!current())return;
      const byKey=indexLocations(data.registry,rows,keys);
      const next=new Map();
      let count=0,conflicts=0;
      for(const e of ctx.entries){
        const item=byKey.get(e.key);
        if(!item)continue;
        const result=combine(e.base,e.cep,item);
        if(result.tracking)count++;
        if(result.trackingConflict)conflicts++;
        next.set(e.row,{item});
      }
      extra=next;
      trackingStatus('Rastreio · '+count+' BRs complementadas'+(conflicts?' · '+conflicts+' divergentes':'')+
        (partial?' · CEP indisponível':''));
      changed();
    }catch(err){
      if(current())trackingStatus('Rastreio · '+err.message+(extra.size?' · Última leitura mantida':''));
    }finally{clearTimeout(timer);}
  }
  function start(owner,onChange,context){
    trackingContext=context;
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
  window.LhGeo={start,reset,locate,refresh,point,loadTracking,supplement,invalidate(){memo=new WeakMap();}};
})();
