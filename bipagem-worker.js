importScripts('vendor/xlsx.full.min.js');
const key = x => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const zone = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'medium'});
function parse(row, fallback) {
  const fields = Object.create(null);
  for(const [k,v] of Object.entries(row)) fields[key(k)] = v;
  const get = (...names) => String(names.map(n=>fields[n]).find(v=>v!=null && String(v).trim()) ?? '').trim();
  const br = get('slstrackingnumber','br','code','tracking').toUpperCase();
  if(!/^BR[A-Z0-9]+$/.test(br)) return;
  let day = get('data','diarelatorio','date') || fallback;
  let time = get('horario','hora','time','timestamp','datahora');
  const stamp = [time,day].find(v=>/^\d{4}-\d\d-\d\d[T ]\d\d:/.test(v));
  if(stamp) {
    const local = /Z$|[+-]\d\d:?\d\d$/.test(stamp) ? zone.format(new Date(stamp)) : stamp;
    day=local.slice(0,10);
    time=local.slice(11);
  }
  if(/^\d{5}(\.\d+)?$/.test(day)) day=XLSX.SSF.format('yyyy-mm-dd',Number(day));
  day=day.replace(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/,(_,d,m,y)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'));
  if(!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day) return;
  if(/^0(\.\d+)?$/.test(time)) time=XLSX.SSF.format('hh:mm:ss',Number(time));
  const t=time.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(\.\d+)?)?$/);
  if(!t) return;
  time=t[1].padStart(2,'0')+':'+t[2]+':'+(t[3]||'00')+(t[4]||'');
  return {br,day,time,op:get('operador','operator'),result:get('resultado','result'),
    msg:get('retornodaspx','retornospx','spxresponse','motivoerro','erro'),
    at:get('at','iddaat'),rt:get('rt','iddart'),device:get('bipador'),
    origin:get('origem'),check:get('conferencia'),id:get('idevento','iddoevento','eventid','id')};
}
async function rowsOf(file){
  if(/\.json$/i.test(file.name)){
    const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
    const rows=data.bipagens || data.eventos || data;
    if(!Array.isArray(rows)) throw Error('JSON SanLog sem lista de eventos.');
    return rows.filter(r=>r && (!r.kind || ['eventoDetalhado','bipagem'].includes(r.kind)));
  }
  const buffer=await file.arrayBuffer();
  const csv=/\.csv$/i.test(file.name);
  const opts={type:'array',cellHTML:false,cellText:false};
  if(csv) {
    opts.raw=true;
    try {new TextDecoder('utf-8',{fatal:true}).decode(buffer);opts.codepage=65001;}
    catch {opts.codepage=1252;}
  } else {
    const names=XLSX.read(buffer,{...opts,bookSheets:true}).SheetNames;
    const sheet=names.find(n=>key(n)==='bipagens') || (names.length===1 && names[0]);
    if(!sheet) throw Error('Aba Bipagens não encontrada.');
    opts.sheets=[sheet];
  }
  const book=XLSX.read(buffer,opts);
  return XLSX.utils.sheet_to_json(book.Sheets[opts.sheets?.[0] || book.SheetNames[0]],{defval:''});
}
function exportWorkbook(rows,byBR){
  const header=['BR','Data','Horário','Operador','Status LH','Situação','Resultado','Retorno da SPX','AT','RT','Bipador','Origem','Conferência','ID do evento'];
  const widths=[22,14,14,30,24,40,22,65,24,24,24,30,32,24];
  if(byBR){
    const groups=new Map();
    for(const row of rows){
      if(!groups.has(row[0])) groups.set(row[0],[]);
      groups.get(row[0]).push(row);
    }
    rows=Array.from(groups.values(),events=>{
      const values=events[0].map((value,i)=>{
        if([0,1,4].includes(i)) return value;
        const entries=events.map(row=>row[i]||'');
        if(i===5) return [...new Set(entries.flatMap(v=>v.split(' | ')))].join(' | ');
        return entries.some(Boolean)?entries.map(v=>v||'—').join(' | '):'';
      });
      values.push(events.length);
      return values;
    });
    header.push('Leituras');
    widths.push(12);
  }
  const sheet=XLSX.utils.aoa_to_sheet([header,...rows]);
  sheet['!cols']=widths.map(wch=>({wch}));
  sheet['!autofilter']={ref:sheet['!ref']};
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,sheet,'Bipagens');
  const buffer=XLSX.write(book,{type:'array',bookType:'xlsx',compression:true});
  postMessage({buffer},[buffer]);
}
onmessage=async ({data:{files,day,exportRows,byBR}})=>{
  try {
    if(exportRows) return exportWorkbook(exportRows,byBR);
    const events=[];
    let skipped=0;
    for(const f of files){
      const fallback=f.name.match(/\d{4}-\d\d-\d\d/)?.[0] || day;
      for(const row of await rowsOf(f)){
        const event=parse(row,fallback);
        if(event) events.push(event);
        else skipped++;
      }
    }
    if(!events.length) throw Error('Nenhuma leitura válida. Confira BR, data e horário.');
    postMessage({events,skipped});
  } catch(e){postMessage({error:e.message});}
};
