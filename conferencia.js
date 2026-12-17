function createConference({db,table,id,openDb,store,rows,info,packageFields,actionOf,brOf,statusOf,html,number,prepare,icons,drivers,refresh,active,enabled}) {
  const $=id=>document.getElementById(id);
  const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'});
  const today=()=>calendar.format(new Date());
  const eventKey=e=>JSON.stringify([e.day,e.br,e.time,e.op,e.id || [e.at,e.rt,e.device,e.origin,e.check,e.result,e.msg]]);
  const failed=e=>/\b(erro|error|falha|rejeitad[oa]|inválid[oa]|recusad[oa]|failed|negad[oa])\b/i.test(e.result+' '+e.msg);
  let packs=new Map(), scans=new Map(), labels=new Set(), grouped=new Map();
  let lhDay='',day='',page=0,key='',busy=false,ready=false,report='',sync='',lastView='',token=0;
  const filters={};
  const h=html;
  const waiting='Aguardando LH';
  let operational=new Map();
  function forDay(date){
    const groups=new Map();
    for(const e of scans.values()){
      if(e.day!==date) continue;
      if(!groups.has(e.br)) groups.set(e.br,[]);
      groups.get(e.br).push(e);
    }
    for(const list of groups.values()) list.sort((a,b)=>a.time.localeCompare(b.time));
    return groups;
  }
  function index(){
    grouped=forDay(day);
    operational=day===lhDay?grouped:forDay(lhDay);
  }
  function restore(value={}){
    labels=new Set(value.labels || []);
    scans=new Map((value.events || []).map(e=>[eventKey(e),e]));
    index();
  }
  function snapshot(){return {labels:[...labels],events:[...scans.values()]};}
  function referenceId(value){
    const id=String(value ?? '').trim();
    return /^(?:[-–—]+|n\/?a|null|sem (?:at|rt)|não informado|não informada)$/i.test(id)?'':id;
  }
  function scanReference(event){
    for(const type of ['AT','RT']){
      const id=referenceId(event[type.toLowerCase()]);
      if(!id) continue;
      return {type,id,text:type+': '+id};
    }
    return null;
  }
  function annotate(br){
    const lines=labels.has(br)?['AVULSO']:[];
    for(const e of operational.get(br)||[]) lines.push([
      (e.op?'Bipado por '+e.op:'Bipagem sem operador informado')+' às '+e.time,
      scanReference(e)?.text,
      e.result && 'Resultado: '+e.result,e.msg && 'Retorno da SPX: '+e.msg
    ].filter(Boolean).join('\n'));
    return lines.join('\n\n');
  }
  function copyTreatment(br,action,manual,events=operational.get(br)||[]){
    const parts=labels.has(br)?['AVULSO']:[];
    for(const e of events){
      parts.push([e.time,e.op || 'Operador não informado',scanReference(e)?.text,e.result,e.msg && 'SPX: '+e.msg].filter(Boolean).join(' · '));
    }
    if(action && action!==manual) parts.push(action);
    if(manual) parts.push(parts.length?'Manual: '+manual:manual);
    return parts.join(' | ');
  }
  function treatmentHtml(br,manual=''){
    const content=labels.has(br)?['<strong class="lh-tag">AVULSO</strong>']:[];
    for(const e of operational.get(br)||[]){
      const operator=e.op?'Bipado por <strong>'+h(e.op)+'</strong>':'Operador não informado';
      const ref=scanReference(e);
      content.push('<div class="lh-reading"><div class="lh-person"><span>'+operator+'</span><time>'+h(e.time)+'</time></div>'+
        (ref?'<div class="lh-field"><span>'+ref.type+'</span><b>'+h(ref.id)+'</b></div>':'')+
        (e.result?'<div class="lh-field"><span>Resultado</span><b>'+h(e.result)+'</b></div>':'')+
        (e.msg?'<div class="lh-field"><span>Retorno SPX</span><div>'+h(e.msg)+'</div></div>':'')+'</div>');
    }
    if(manual) content.push('<div class="lh-manual">'+(content.length?'<b>Tratativa manual</b>':'')+h(manual)+'</div>');
    return content.join('');
  }
  function rebuild(epoch){
    packs=new Map();
    for(const row of rows()) packs.set(brOf(row),row);
    const next=epoch ? calendar.format(new Date(epoch)) : today();
    if(!day || next!==lhDay){day=next;lhDay=next;index();}
    render();
  }
  async function cache(value){
    const owner=key;
    const conn=await openDb();
    return new Promise((resolve,reject)=>{
      const tx=conn.transaction(store,value?'readwrite':'readonly');
      const object=tx.objectStore(store);
      const request=value?object.put(value,owner):object.get(owner);
      tx.oncomplete=()=>{conn.close();resolve(request.result);};
      tx.onabort=()=>{conn.close();reject(tx.error);};
    });
  }
  async function remote(){
    const {data,error}=await db.from(table).select('payload,updated_at').eq('id',id).single();
    if(error || !data) throw Error('Sem acesso à base LH');
    return data;
  }
  // Only replay explicit operations on the latest snapshot, never replace it with an old tab.
  function apply(actions){
    for(const a of actions){
      if(a.type==='add') for(const br of a.items) labels.add(br);
      if(a.type==='remove') for(const br of a.items) labels.delete(br);
      if(a.type==='read') for(const e of a.items) if(!scans.has(eventKey(e))) scans.set(eventKey(e),e);
      if(a.type==='erase') for(const k of a.items) scans.delete(k);
    }
    index();
  }
  let pending=[];
  async function synchronize(action){
    if(busy || !key) return;
    busy=true;
    const current=token;
    sync='Sincronizando…';
    render();
    try{
      if(!ready){
        const saved=await cache().catch(()=>null);
        if(current!==token) return;
        restore(saved?.state);
        pending=saved?.pending || [];
        ready=true;
      }
      if(action){
        apply([action]);
        if(enabled) pending.push(action);
        await cache({state:snapshot(),pending}).catch(()=>{sync='Armazenamento local indisponível';});
      }
      if(current!==token) return;
      if(enabled){
        for(let i=0;i<4;i++){
          const data=await remote();
          if(current!==token) return;
          drivers(data.payload.lhDrivers);
          restore(data.payload.lhConference);
          apply(pending);
          if(!pending.length) break;
          const payload={...data.payload,lhConference:snapshot()};
          const result=await db.from(table).update({payload}).eq('id',id).eq('updated_at',data.updated_at).select('updated_at');
          if(current!==token) return;
          if(result.error) throw result.error;
          if(result.data?.length){pending=[];break;}
        }
        if(pending.length) throw Error('Conflito');
        sync='Sincronizado com a nuvem';
      } else sync='Modo local';
      await cache({state:snapshot(),pending}).catch(()=>{sync=enabled?'Nuvem atualizada • sem cópia local':'Falha ao salvar localmente';});
    }catch{
      sync=pending.length?'Envio pendente • tente sincronizar':'Nuvem indisponível • confira a conexão';
    }finally{
      if(current===token){busy=false;render();refresh();}
    }
  }
  function start(user){
    const next='lh-conference-v1:'+user;
    if(next===key) return;
    token++;key=next;busy=false;ready=false;report='';pending=[];restore();
    synchronize();
  }
  function stop(){
    exportWorker?.terminate();
    exportWorker=null;
    token++;key='';ready=false;busy=false;restore();packs.clear();
    $('avulsos').replaceChildren();$('bipagem').replaceChildren();
  }
  function button(cmd,label,icon,style='mini-button'){
    return '<button type="button" class="'+style+'" data-cmd="'+cmd+'" title="'+label+'" aria-label="'+label+'">'+
      (icon?'<i data-lucide="'+icon+'"></i>':'')+(cmd.startsWith('del')?'':label)+'</button>';
  }
  function options(name,label,values){
    const entries=[...new Set(values)].sort((a,b)=>a.localeCompare(b,'pt-BR'));
    if(!entries.includes(filters[name])) filters[name]='';
    return '<label>'+label+'<select data-q="'+name+'"><option value="">Todos</option>'+entries.map(v=>'<option '+(filters[name]===v?'selected':'')+'>'+h(v)+'</option>').join('')+'</select></label>';
  }
  function summary(title,items){
    const counts=new Map();
    for(const name of items) counts.set(name,(counts.get(name)||0)+1);
    return '<section><strong>'+title+'</strong><div>'+[...counts].sort((a,b)=>b[1]-a[1]).map(([k,n])=>'<span>'+h(k)+' <b>'+number(n)+'</b></span>').join('')+'</div></section>';
  }
  let shown=[], exportWorker=null, card='all';
  const exportLabel=()=>card==='all'?'Exportar bipagens filtradas':'Exportar BRs únicas';
  const situations=e=>[
    packs.has(e.br)?'Na LH':waiting,
    failed(e)&&'Com erro',
    grouped.get(e.br)?.length>1&&'Múltiplas',
    (!e.result || /sem confirma/i.test(e.result))&&'Sem confirmação'
  ].filter(Boolean);

  function exportScans(list,byBR){
    if(exportWorker || !list.length || busy || !ready) return;
    const filename=(byBR?'BRs-LH-'+card+'-':'Bipagens-LH-')+day+'.xlsx';
    const finish=error=>{
      exportWorker?.terminate();
      exportWorker=null;
      const btn=$('bipagem').querySelector('[data-cmd="export"]');
      if(btn){
        btn.disabled=busy || !ready || btn.dataset.empty==='true';
        btn.lastChild.textContent=exportLabel();
      }
      if(error) alert('Não foi possível gerar a planilha. '+error);
    };
    try{
      exportWorker=new Worker('bipagem-worker.js?v=lh1217excel');
      const btn=$('bipagem').querySelector('[data-cmd="export"]');
      btn.disabled=true;
      btn.lastChild.textContent='Gerando Excel…';
      exportWorker.onerror=()=>finish('Verifique a conexão e tente novamente.');
      exportWorker.onmessage=({data})=>{
        if(data.error) return finish(data.error);
        try{
          const link=document.createElement('a');
          link.download=filename;
          link.href=URL.createObjectURL(new Blob([data.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
          link.click();
          setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        }finally{finish();}
      };
      const exportRows=list.map(record=>{
        const row=packs.get(record.br);
        const fields=row?packageFields(row):[record.br,waiting,'','','','',''];
        const events=byBR?record.events:[record];
        const note=copyTreatment(record.br,row && actionOf(row),row && info(row).manual,events);
        return [...fields,note].map(v=>String(v ?? ''));
      });
      exportWorker.postMessage({exportRows});
    }catch(error){finish(error.message);}
  }
  function render(){
    if($('avCount')) $('avCount').textContent=number(labels.size);
    const view=active();
    if(!['avulsos','bipagem'].includes(view) || !key) return;
    if(view!==lastView){lastView=view;page=0;report='';}
    const av=view==='avulsos',root=$(view),search=av?'aq':'bq';
    const byBR=!av && card!=='all';
    const old=$('avInput')?.value || '';
    const statusCache=new Map();
    const status=br=>{
      if(!packs.has(br)) return waiting;
      if(!statusCache.has(br)) statusCache.set(br,statusOf(packs.get(br)) || 'Sem status');
      return statusCache.get(br);
    };
    const op=e=>e.op || 'Não informado',result=e=>e.result || 'Sem resultado';
    const data=av?[...labels].map(br=>({br})):[...grouped.values()].flat();
    const tools=av?'<textarea id="avInput" rows="2" aria-label="BRs" placeholder="BR individual ou lista de BRs"></textarea>'+button('add','Cadastrar','plus','import-button'):
      '<label>Dia operacional<input type="date" id="scanDay" value="'+day+'"></label><input type="file" hidden multiple id="scanFiles" accept=".xls,.xlsx,.csv,.zip,.json">'+
      '<div class="cf-files">'+button('import','Importar bipagens','file-up','import-button')+
      button('export',exportWorker?'Gerando Excel…':exportLabel(),'file-down')+
      button('copy-brs','Copiar BRs','copy')+'</div>';
    const pendingName=av?'ap':'bp';
    const filterBar='<label>Buscar BR<input type="search" data-q="'+search+'" placeholder="BR…" value="'+h(filters[search]||'')+'"></label>'+
      (av?'':options('at','AT',data.map(e=>referenceId(e.at)||'Sem AT'))+
        options('rt','RT',data.map(e=>referenceId(e.rt)||'Sem RT'))+
        options('op','Operador',data.map(op))+options('status','Status LH',data.map(e=>status(e.br)))+options('result','Resultado',data.map(result)))+
      options(pendingName,'Situação',av?['Aguardando LH','Na LH']:['Aguardando LH','Na LH','Com erro','Múltiplas','Sem confirmação'])+button('reset','Limpar','filter-x');
    const query=(filters[search]||'').trim().toUpperCase();
    const filtered=data.filter(e=>{
      if(!e.br.includes(query)) return false;
      if(!av && filters.at && filters.at!==(referenceId(e.at)||'Sem AT')) return false;
      if(!av && filters.rt && filters.rt!==(referenceId(e.rt)||'Sem RT')) return false;
      if(!av && (filters.op && filters.op!==op(e) || filters.status && filters.status!==status(e.br) || filters.result && filters.result!==result(e))) return false;
      return !filters[pendingName] || situations(e).includes(filters[pendingName]);
    });
    const unique=new Set(filtered.map(e=>e.br)),found=[...unique].filter(br=>packs.has(br)).length;
    const errors=new Set(filtered.filter(failed).map(e=>e.br));
    const multiple=br=>grouped.get(br)?.length>1;
    const stats=av?[['Cadastradas',labels.size],['Na LH',found],['Fora da LH',unique.size-found]]:
      [['Leituras',filtered.length,'all'],['BRs únicas',unique.size,'unicas'],['Na LH',found,'na-lh',br=>packs.has(br)],
       ['Aguardando LH',unique.size-found,'aguardando',br=>!packs.has(br)],['BRs com múltiplas',[...unique].filter(multiple).length,'multiplas',multiple],
       ['BRs com erro',errors.size,'erro',br=>errors.has(br)]];
    const selected=stats.find(s=>s[2]===card);
    const list=selected?.[3]?filtered.filter(e=>selected[3](e.br)):filtered;
    const groups=new Map();
    if(byBR) for(const e of list){
      if(!groups.has(e.br)) groups.set(e.br,{br:e.br,events:[]});
      groups.get(e.br).events.push(e);
    }
    const records=byBR?[...groups.values()]:list;
    const pages=Math.max(1,Math.ceil(records.length/50));
    page=Math.min(page,pages-1);
    shown=records.slice(page*50,page*50+50);
    const columns=av?['BR','Status LH','Cidade','Tratativa']:byBR?['BR','Status LH','Leituras','Histórico de bipagens']:['BR','Status LH','Horário','Operador','Resultado','Retorno da SPX','AT / RT'];
    const table=shown.map((e,i)=>{
      if(byBR){
        const history=e.events.map(scan=>'<div class="lh-reading"><b>'+h(scan.time)+' · '+h(op(scan))+'</b> · '+
          h([scan.at,scan.rt,result(scan),scan.msg].filter(Boolean).join(' · '))+'</div>').join('');
        return '<tr class="'+(!packs.has(e.br)?'awaiting':'')+'"><td>'+h(e.br)+'</td><td>'+h(status(e.br))+'</td><td>'+e.events.length+'</td><td>'+history+'</td></tr>';
      }
      const row=packs.get(e.br);
      const detail=av && row?info(row):null;
      const cells=av?[e.br,status(e.br),detail?.city]:
        [e.br,status(e.br),e.time,op(e),result(e),e.msg,[e.at,e.rt].filter(Boolean).join(' / ')];
      const note=av?'<td class="cf-note">'+treatmentHtml(e.br,detail?.manual)+'</td>':'';
      return '<tr class="'+(!row?'awaiting':'')+'">'+cells.map(v=>'<td>'+h(v||'—')+'</td>').join('')+note+'<td>'+button('del'+i,'Remover','trash-2')+'</td></tr>';
    }).join('');
    root.innerHTML='<div class="cf-tools">'+tools+button('clear',av?'Remover avulsos':'Remover todas','trash-2','mini-button danger')+'</div>'+
      '<div class="cf-sync" role="status">'+h(sync)+' '+button('sync','Sincronizar','refresh-cw')+
      ' Tratativas da LH · '+lhDay.split('-').reverse().join('/')+' <b>'+h(report)+'</b>'+
      (av?'':'<b class="cf-copy-status"></b>')+'</div>'+
      '<div class="cf-stats">'+stats.map(([k,v,id])=>{
        const content='<span>'+k+'</span><strong>'+number(v)+'</strong>';
        return av?'<article class="kpi">'+content+'</article>':
          '<button type="button" class="kpi" data-card="'+id+'" aria-pressed="'+(card===id)+'">'+content+'</button>';
      }).join('')+'</div>'+
      (av?'':'<div class="cf-groups">'+summary('Leituras por operador',list.map(op))+summary('Leituras por status',list.map(e=>status(e.br)))+'</div>')+
      '<div class="cf-tools cf-filters">'+filterBar+'</div>'+
      (av?'':'<div class="cf-export"><span role="status">'+(byBR?selected[0]+' · <strong>'+number(records.length)+'</strong> BRs · '+number(list.length)+' leituras':'<strong>'+number(list.length)+'</strong> de '+number(data.length)+' leituras do dia')+'</span></div>')+
      '<div class="table-wrap"><table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+(byBR?'':'<th></th>')+'</tr></thead><tbody>'+table+'</tbody></table></div>'+
      '<div class="cf-tools">'+number(records.length)+' registros · '+(page+1)+' / '+pages+button('prev','Anterior','chevron-left')+button('next','Próxima','chevron-right')+'</div>';
    if(av) $('avInput').value=old;
    for(const b of root.querySelectorAll('[data-cmd]')) b.disabled=busy || !ready || b.dataset.cmd==='prev' && !page || b.dataset.cmd==='next' && page+1===pages;
    if(!av){
      const btn=root.querySelector('[data-cmd="export"]');
      btn.dataset.empty=String(!list.length);
      btn.disabled=btn.disabled || !list.length || !!exportWorker;
      btn.onclick=()=>exportScans(records,byBR);
      const copy=root.querySelector('[data-cmd="copy-brs"]');
      const feedback=root.querySelector('.cf-copy-status');
      copy.disabled=busy || !ready || !list.length;
      copy.onclick=async ()=>{
        const codes=[...new Set(list.map(e=>e.br))];
        try{
          await navigator.clipboard.writeText(codes.join('\n'));
          feedback.textContent=codes.length===1?'1 BR copiada':number(codes.length)+' BRs copiadas';
        }catch{
          feedback.textContent='Não foi possível copiar. Confira a permissão da área de transferência.';
        }
      };
      for(const tile of root.querySelectorAll('[data-card]')) tile.onclick=()=>{
        card=tile.dataset.card;page=0;render();
        root.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
      };
    }
    icons();
  }

  for(const root of [$('avulsos'),$('bipagem')]){
    root.addEventListener('input',({target:t})=>{
      if(!t.dataset.q) return;
      const name=t.dataset.q;
      filters[name]=t.value;page=0;
      const caret=t.selectionStart;
      render();
      const input=root.querySelector('[data-q="'+name+'"]');
      input.focus({preventScroll:true});
      if(caret!=null) input.setSelectionRange(caret,caret);
    });
    root.addEventListener('change',async ({target:t})=>{
      if(t.id==='scanDay'){day=t.value || day;page=0;report='';index();render();}
      if(t.id!=='scanFiles'|| !t.files.length || busy) return;
      const files=Array.from(t.files),current=token;
      busy=true;report='Lendo bipagens…';render();
      try{
        const json=files.filter(f=>/\.json$/i.test(f.name));
        const sheets=await prepare(files.filter(f=>!json.includes(f)));
        const {events,skipped}=await new Promise((resolve,reject)=>{
          const w=new Worker('bipagem-worker.js');
          w.onmessage=({data})=>{w.terminate();data.error?reject(Error(data.error)):resolve(data);};
          w.onerror=()=>{w.terminate();reject(Error('Falha ao processar o arquivo.'));};
          w.postMessage({files:[...sheets.files,...json],day});
        });
        if(current!==token) return;
        const days=new Set(events.map(e=>e.day));
        if(!days.has(day)) day=[...days].sort().pop();
        index();
        const unique=new Map(events.map(e=>[eventKey(e),e]));
        const items=[...unique.values()].filter(e=>!scans.has(eventKey(e)));
        report=number(items.length)+' novas · '+number(events.length-items.length)+' repetidas · '+number(skipped)+' inválidas · '+days.size+' dia(s)';
        page=0;busy=false;
        await synchronize({type:'read',items});
      }catch(e){if(current===token){report=e.message;busy=false;render();}}
    });
    root.addEventListener('click',({target})=>{
      const cmd=target.closest('[data-cmd]')?.dataset.cmd;
      if(!cmd || busy) return;
      const av=root.id==='avulsos';
      if(cmd==='import') return $('scanFiles').click();
      if(cmd==='sync') return synchronize();
      if(cmd==='add'){
        const input=$('avInput');
        const raw=input.value.toUpperCase().split(/[\s,;|]+/).filter(Boolean);
        const valid=raw.filter(x=>/^BR[A-Z0-9]+$/.test(x));
        const items=[...new Set(valid)].filter(br=>!labels.has(br));
        const missing=items.filter(br=>!packs.has(br));
        report=items.length+' cadastradas · '+(valid.length-items.length)+' repetidas · '+(raw.length-valid.length)+' inválidas · '+missing.length+' fora da LH '+missing.slice(0,5).join(', ');
        if(!items.length) return render();
        input.value='';filters.aq=filters.ap='';page=0;
        return synchronize({type:'add',items});
      }
      if(cmd==='clear'||cmd.startsWith('del')){
        const item=shown[Number(cmd.slice(3))];
        const items=cmd==='clear'?[...(av?labels:scans.keys())]:[av?item.br:eventKey(item)];
        if(!items.length || !confirm(cmd==='clear'?'Remover todos os registros de '+(av?'avulsos':'bipagem de todos os dias')+' ('+items.length+')?':'Remover '+(av?'a classificação':'esta leitura')+' de '+item.br+'?')) return;
        report='';return synchronize({type:av?'remove':'erase',items});
      }
      if(cmd==='reset'){for(const k of Object.keys(filters)) delete filters[k];if(!av) card='all';page=0;}
      if(cmd==='next') page++;
      if(cmd==='prev') page--;
      render();
    });
  }
  window.addEventListener('online',()=>synchronize());
  return {start,stop,annotate,copyTreatment,treatmentHtml,rebuild,render,count:()=>labels.size};
}
