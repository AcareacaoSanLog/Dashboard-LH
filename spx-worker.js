// IBGE, Censo 2022: distritos e CNEFE da Bahia. Apenas referências públicas.
importScripts('vendor/xlsx.full.min.js');
const norm=s=>String(s??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const coord=value=>{
  const s=String(value??'').trim().replace(',','.');
  return /^[+-]?\d+(\.\d+)?$/.test(s)?Number(s):NaN;
};
function parse(data) {
  const book=XLSX.read(data,{type:'array',raw:true,codepage:65001});
  const points=new Map(),conflicts=new Set();
  let invalid=0,found=false;
  for(const sheet of book.SheetNames) {
    const [head,...lines]=XLSX.utils.sheet_to_json(book.Sheets[sheet],{header:1,defval:'',blankrows:false});
    if(!head)continue;
    const names=head.map(norm);
    const br=names.findIndex(n=>['BR','SLS TRACKING NUMBER'].includes(n));
    const lat=names.indexOf('LATITUDE'),lon=names.indexOf('LONGITUDE');
    if(Math.min(br,lat,lon)<0)continue;
    found=true;
    for(const line of lines) {
      const key=norm(line[br]),x=coord(line[lon]),y=coord(line[lat]);
      if(!/^BR[A-Z0-9]+$/.test(key)||!(Math.abs(x)<=180&&Math.abs(y)<=90)||(x===0&&y===0)){invalid++;continue;}
      const old=points.get(key);
      if(old&&(old.x!==x||old.y!==y))conflicts.add(key);
      points.set(key,{x,y});
    }
  }
  if(!found)throw Error('São necessárias as colunas BR, Latitude e Longitude.');
  for(const key of conflicts)points.delete(key);
  return {points,invalid,conflicts:conflicts.size};
}
function contains(rings,x,y) {
  let inside=false;
  for(const ring of rings) {
    for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [ax,ay]=ring[i],[bx,by]=ring[j];
      if((ay>y)!==(by>y)&&x<ax+(bx-ax)*(y-ay)/(by-ay))inside=!inside;
    }
  }
  return inside;
}
function estimate(area,x,y) {
  const [city,district,,,names,points]=area;
  if(!area.grid) {
    const grid=area.grid=new Map();
    for(let i=0;i<points.length;i+=3) {
      const key=Math.floor(points[i]/1000)*100000+Math.floor(points[i+1]/1000);
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push(i);
    }
  }
  const counts=new Map(),scale=111320*Math.cos(y*Math.PI/180);
  let total=0,best='',max=0;
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    const key=(Math.floor(x*1000)+dx)*100000+Math.floor(y*1000)+dy;
    for(const i of area.grid.get(key)||[]) {
      if(Math.hypot((points[i]/1e6-x)*scale,(points[i+1]/1e6-y)*111320)>80)continue;
      total++;
      const name=norm(names[points[i+2]]);
      if(!name)continue;
      const count=(counts.get(name)||0)+1;
      counts.set(name,count);
      if(count>max){max=count;best=name;}
    }
  }
  const generic=[norm(city),norm(district),'ZONA RURAL','SEDE','RURAL'].includes(best.replace(' DE ',' DA '));
  return max>=3&&max>=total*.8&&!generic?best:'';
}
onmessage=async ({data})=>{
  try {
    const {points,invalid,conflicts}=parse(data.file),active=new Set(data.keys);
    const response=await fetch('ibge-2022.bin?v=1');
    if(!response.ok)throw Error('Base IBGE indisponível.');
    const areas=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
    let absent=0,unmapped=0;
    const matches=[];
    for(const [key,{x,y}] of points) {
      if(!active.has(key)){absent++;continue;}
      const found=areas.filter(([,,[w,s,e,n],rings])=>x>=w&&x<=e&&y>=s&&y<=n&&contains(rings,x,y));
      if(found.length!==1){unmapped++;continue;}
      const area=found[0];
      const cell=':'+Math.floor(y*111195/160)+':'+Math.floor(x*106000/160);
      const q=(Math.floor(y*111195/80)&1)*2+(Math.floor(x*106000/80)&1);
      matches.push([key,{city:area[0],district:area[1],label:estimate(area,x,y),cell,q}]);
    }
    postMessage({matches,absent,invalid,conflicts,unmapped});
  } catch(e){postMessage({error:e.message});}
};
