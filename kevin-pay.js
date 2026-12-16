const $=id=>document.getElementById(id),isAdmin=document.body.dataset.payAdmin==='true';
const url='https://zhizdrfutgmlofaamgoy.supabase.co',key='sb_publishable_xa4CALYj8eoJOA4L7Q-JtA_uTAHFBQl';
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const datefmt=x=>new Date(x).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const labels={unpaid:'A pagar no local',creating:'Criando cobrança',pending:'Aguardando pagamento',confirmed:'Confirmado — aguardando recebimento',received:'Recebido (teste)',refunded:'Estornado',review:'Em revisão'};
const methods={PIX:'Pix',CREDIT_CARD:'Cartão online',LOCAL:'Presencial',cash:'Dinheiro',card:'Cartão',pix:'Pix presencial'};
const reservation={reserved:'Reservado (teste)',cancelled:'Cancelado',completed:'Concluído (teste)'};
let client,userId,orders=[],services=[],current=null,requestId=crypto.randomUUID(),working=false,ready=false;
const message=t=>{$('pay-status').textContent=t;};
function item(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function button(text,handler){const e=item('button',text,'outline');e.type='button';e.onclick=async()=>{e.disabled=true;try{await handler()}catch(err){message(err.message||'Não foi possível concluir.');}finally{e.disabled=false;}};return e;}
async function api(body){
 const {data:{session}}=await client.auth.getSession();if(!session)throw Error('Entre novamente com Google.');
 const r=await fetch(url+'/functions/v1/kevin-pay',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 let d;try{d=await r.json()}catch{throw Error('Serviço indisponível.');}if(!r.ok)throw Error(d.error||'Falha na operação.');return d;
}
async function adminCheck(){const {data,error}=await client.from('kevin_moderators').select('user_id').maybeSingle();return !error&&!!data;}
function showDenied(text){ready=false;orders=[];$('pay-content').hidden=true;$('login-needed').hidden=false;message(text);}
async function loadOrders(){
 if(!ready)return;
 if(isAdmin&&!await adminCheck()){showDenied('Acesso administrativo não autorizado.');return;}
 const rows=[]; for(let offset=0;;offset+=500){let q=client.from('kevin_pay_orders').select('id,client_email,service_name,amount_cents,starts_at,method,payment_status,reservation_status,received_at,local_method,created_at').order('created_at',{ascending:false}).order('id',{ascending:false});if(!isAdmin)q=q.eq('user_id',userId);const {data,error}=await q.range(offset,offset+499);if(error)throw Error('Não foi possível consultar os registros.');rows.push(...(data||[]));if((data||[]).length<500)break;} orders=rows;renderOrders();
}
function renderOrders(){
 const container=$('pay-orders');container.replaceChildren();
 if(isAdmin){
  const sums=[['Recebido bruto (teste)',orders.filter(o=>o.payment_status==='received').reduce((a,o)=>a+o.amount_cents,0)],['Pix recebido (teste)',orders.filter(o=>o.payment_status==='received'&&o.method==='PIX').reduce((a,o)=>a+o.amount_cents,0)],['A receber / pendente',orders.filter(o=>o.reservation_status!=='cancelled'&&['unpaid','pending','creating','confirmed'].includes(o.payment_status)).reduce((a,o)=>a+o.amount_cents,0)],['Estornado (teste)',orders.filter(o=>o.payment_status==='refunded').reduce((a,o)=>a+o.amount_cents,0)],['Em revisão',orders.filter(o=>o.payment_status==='review').reduce((a,o)=>a+o.amount_cents,0)]];
  $('pay-stats').replaceChildren(...sums.map(([l,v])=>{const d=item('div');d.append(item('small',l),item('strong',money(v)));return d;}));
 }
 const priority=o=>['received','confirmed'].includes(o.payment_status)?0:1;
 if(isAdmin&&$('admin-clients'))renderAdminViews();
 const term=($('admin-search')?.value||'').trim().toLowerCase(), day=$('admin-date')?.value||'', state=$('admin-status')?.value||'';
 const localDay=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x));
 const list=isAdmin?[...orders].filter(o=>(!term||(o.client_email+' '+o.service_name).toLowerCase().includes(term))&&(!day||localDay(o.starts_at)===day)&&(!state||o.payment_status===state)).sort((a,b)=>priority(a)-priority(b)||Date.parse(a.starts_at)-Date.parse(b.starts_at)):orders;
 if(!list.length){container.append(item('p','Nenhum registro de teste encontrado.','muted'));return;}
 for(const o of list){const d=item('article',undefined,'pay-item');d.append(item('h3',o.service_name+' · '+money(o.amount_cents)),item('p',datefmt(o.starts_at)+' · '+reservation[o.reservation_status]),item('p',(methods[o.method]||o.method)+' · '+(labels[o.payment_status]||o.payment_status)+(o.local_method?' / '+methods[o.local_method]:'')));
 if(isAdmin)d.append(item('p',o.client_email),item('p','ID: '+o.id,'muted'));
 if(o.received_at)d.append(item('p','Recebimento registrado: '+datefmt(o.received_at),'muted'));
 if(o.method!=='LOCAL'&&['pending','confirmed','received','review'].includes(o.payment_status))d.append(button(isAdmin?'Conciliar com Asaas':'Consultar pagamento',async()=>{const x=await api({action:'refresh',id:o.id});if(!isAdmin)showPayment(x);await loadOrders();message('Registro consultado.');}));
 if(isAdmin&&o.method==='LOCAL'&&o.payment_status==='unpaid'&&o.reservation_status==='reserved'){
  const select=item('select');for(const m of ['cash','card','pix']){const opt=item('option',methods[m]);opt.value=m;select.append(opt);}d.append(select,button('Registrar recebimento presencial de teste',async()=>{if(!confirm('Registrar como recebido somente para teste?'))return;await api({action:'record_local',id:o.id,local_method:select.value});await loadOrders();}),button('Cancelar reserva de teste',async()=>{if(!confirm('Cancelar esta reserva de teste?'))return;await api({action:'cancel_local',id:o.id});await loadOrders();}));}
 container.append(d);
 }
}
function renderAdminViews(){
 const people=new Map();
 for(const o of orders){const p=people.get(o.client_email)||{count:0,received:0};p.count++;if(o.payment_status==='received')p.received+=o.amount_cents;people.set(o.client_email,p);}
 const list=$('admin-clients');list.replaceChildren();for(const [email,p] of [...people].sort((a,b)=>a[0].localeCompare(b[0]))){const d=item('article',undefined,'pay-item');d.append(item('h3',email),item('p',p.count+' agendamento(s) · Recebido (teste): '+money(p.received)));list.append(d);}if(!people.size)list.append(item('p','Nenhum cliente com agendamento ainda.','muted'));
 const ledger=$('admin-ledger');ledger.replaceChildren();for(const o of orders){const d=item('article',undefined,'pay-item');d.append(item('h3',money(o.amount_cents)+' · '+(labels[o.payment_status]||o.payment_status)),item('p',o.client_email+' · '+o.service_name),item('p',(methods[o.method]||o.method)+(o.local_method?' / '+methods[o.local_method]:'')+' · '+datefmt(o.created_at)),item('p','ID: '+o.id,'muted'));ledger.append(d);}if(!orders.length)ledger.append(item('p','Nenhuma transação registrada.','muted'));
}
async function loadCatalog(){
 if(!ready||!isAdmin||!await adminCheck()){showDenied('Acesso administrativo não autorizado.');return;}
 const {data,error}=await client.from('kevin_pay_services').select('id,name,price_cents,duration_minutes,active').order('name');if(error)throw Error('Não foi possível consultar o catálogo.');
 const list=$('admin-catalog');list.replaceChildren();
 for(const s of data||[]){
 const form=item('form',undefined,'pay-item');const name=item('input');name.value=s.name;name.required=true;name.maxLength=100;
 const price=item('input');price.type='number';price.min='0.01';price.max='100000';price.step='0.01';price.required=true;price.value=(s.price_cents/100).toFixed(2);
 const dur=item('input');dur.type='number';dur.min='10';dur.max='180';dur.step='1';dur.required=true;dur.value=s.duration_minutes;
 const active=item('input');active.type='checkbox';active.checked=s.active;
 function field(label,el){const l=item('label',label);l.append(el);return l;}
 const save=item('button','Salvar serviço','gold');save.type='submit';const result=item('p','','muted');result.setAttribute('role','status');
 form.append(item('h3',s.name),field('Nome',name),field('Preço de teste (R$)',price),field('Duração (minutos)',dur),field('Serviço disponível',active),save,result);
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{
 if(!await adminCheck())throw Error('Acesso administrativo não autorizado.');
 const n=name.value.trim(),c=Math.round(Number(price.value)*100),m=Number(dur.value);
 if(!n||!Number.isInteger(c)||c<1||c>10000000||!Number.isInteger(m)||m<10||m>180)throw Error('Confira os campos.');
 const {data,error}=await client.from('kevin_pay_services').update({name:n,price_cents:c,duration_minutes:m,active:active.checked}).eq('id',s.id).select('id').maybeSingle();
 if(error||!data)throw Error('Não foi possível salvar. Verifique a autorização.');
 form.querySelector('h3').textContent=n;result.textContent='Serviço atualizado no banco.';
 }catch(err){result.textContent=err.message||'Erro ao salvar.';}finally{save.disabled=false;}};
 list.append(form);
 }
}

function showPayment(x){current=x.order;if(!current)return;$('payment-details').hidden=false;$('payment-text').textContent=money(current.amount_cents)+' · '+labels[current.payment_status]+(x.warning?' — '+x.warning:'');$('payment-qr').hidden=true;$('pix-field').hidden=true;$('card-link').hidden=true;
 if(x.qr&&/^[A-Za-z0-9+/=\r\n]+$/.test(x.qr.encodedImage)){const img=$('payment-qr');img.src='data:image/png;base64,'+x.qr.encodedImage;img.hidden=false;$('pix-code').value=x.qr.payload;$('pix-field').hidden=false;if(x.qr.expirationDate)$('payment-text').textContent+=' · Validade: '+x.qr.expirationDate;}
 if(x.invoiceUrl){try{const u=new URL(x.invoiceUrl);if(u.protocol==='https:'&&(u.hostname==='asaas.com'||u.hostname.endsWith('.asaas.com'))){$('card-link').href=u.href;$('card-link').hidden=false;}}catch{}}
 $('refresh-payment').hidden=current.method==='LOCAL';
}
let slotVersion=0;
async function updateSlots(){const seq=++slotVersion,s=services.find(x=>x.id===$('pay-service').value),d=$('pay-date').value;$('pay-price').textContent=s?money(s.price_cents):'—';$('pay-time').replaceChildren();$('pay-create').disabled=true;if(!s||!d)return;try{const x=await api({action:'availability',service_id:s.id,date:d});if(seq!==slotVersion)return;for(const t of x.slots||[]){const opt=item('option',t);opt.value=t;$('pay-time').append(opt);}if(!x.slots?.length){const opt=item('option','Sem horários');opt.value='';$('pay-time').append(opt);}else $('pay-create').disabled=false;}catch(e){if(seq===slotVersion)message(e.message);}}
async function setupCustomer(){
 const {data,error}=await client.from('kevin_pay_services').select('id,name,price_cents,duration_minutes').eq('active',true).order('name');if(error)throw Error('Catálogo indisponível.');services=data||[];
 for(const s of services){const opt=item('option',s.name+' · '+money(s.price_cents));opt.value=s.id;$('pay-service').append(opt);}
 const selected=new URLSearchParams(location.search).get('servico');if(services.some(s=>s.id===selected))$('pay-service').value=selected;
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());$('pay-date').min=day;$('pay-date').value=day;
 const cfg=await api({action:'config'});for(const opt of $('pay-method').options)if(opt.value!=='LOCAL')opt.disabled=!cfg.online_available;
 $('provider-status').textContent=cfg.online_available?'Asaas Sandbox configurado. Nenhum pagamento real.':'Pix e cartão online aguardam credenciais Asaas Sandbox. O agendamento presencial de teste está disponível.';
 $('pay-method').onchange=()=>{$('cpf-field').hidden=$('pay-method').value==='LOCAL';$('test-cpf').required=$('pay-method').value!=='LOCAL';};
 $('pay-service').onchange=updateSlots;$('pay-date').onchange=updateSlots;
 $('pay-form').onsubmit=async e=>{e.preventDefault();if(working)return;working=true;$('pay-create').disabled=true;message('Registrando agendamento de teste…');try{const x=await api({action:'create',request_id:requestId,service_id:$('pay-service').value,date:$('pay-date').value,time:$('pay-time').value,method:$('pay-method').value,test_cpf:$('test-cpf').value});if(x.order){showPayment(x);requestId=crypto.randomUUID();$('test-cpf').value='';}message(x.warning||'Agendamento de teste registrado.');await loadOrders();await updateSlots();}catch(err){message(err.message);$('pay-create').disabled=false;}finally{working=false;}};
 $('copy-pix').onclick=async()=>{try{await navigator.clipboard.writeText($('pix-code').value);message('Código de teste copiado.');}catch{ $('pix-code').select();message('Selecione e copie o código.');}};
 $('refresh-payment').onclick=async()=>{try{if(current){showPayment(await api({action:'refresh',id:current.id}));await loadOrders();}}catch(e){message(e.message);}};
 await updateSlots();
}
try{
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm');
 client=createClient(url,key,{auth:{...(isAdmin?{storageKey:'kevin-admin-session-v1'}:{}),persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});
 const {data,error}=await client.auth.getUser();
 if(error||!data.user||data.user.is_anonymous){showDenied('Entre com Google para acessar.');}
 else if(isAdmin&&!await adminCheck()){showDenied('Acesso administrativo não autorizado.');}
 else{userId=data.user.id;ready=true;$('pay-content').hidden=false;message('Conta verificada. Ambiente de teste online.');
 $('reload-orders').onclick=async()=>{try{await loadOrders();message('Lista atualizada.');}catch(e){message(e.message);}};
 if(isAdmin){if($('admin-search')){for(const id of ['admin-search','admin-date','admin-status'])$(id).addEventListener(id==='admin-search'?'input':'change',renderOrders);$('reload-catalog').onclick=()=>loadCatalog().catch(e=>message(e.message));await loadCatalog().catch(e=>message(e.message));}$('export-orders').onclick=()=>{const cell=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';const rows=[['ID','Cliente','Serviço','Valor BRL','Agendamento','Forma','Status','Recebido em'],...orders.map(o=>[o.id,o.client_email,o.service_name,(o.amount_cents/100).toFixed(2),o.starts_at,o.method,o.payment_status,o.received_at])];const blob=new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(';')).join('\n')],{type:'text/csv;charset=utf-8'});const href=URL.createObjectURL(blob);const a=item('a');a.href=href;a.download='kevin-pay-extrato-teste.csv';a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);};}
 else await setupCustomer();
 await loadOrders();
 client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')showDenied('Sessão encerrada.');});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ready)loadOrders().catch(e=>message(e.message));});
 setInterval(()=>{if(ready&&!document.hidden)loadOrders().catch(()=>{});},20000);
 }
}catch(e){message(e.message||'Não foi possível carregar o Kevin Pay.');}
