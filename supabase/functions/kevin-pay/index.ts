import { createClient } from "npm:@supabase/supabase-js@2.89.0";
const origin="https://brunosoci0.github.io";
const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const base="https://api-sandbox.asaas.com/v3";
const key=()=>Deno.env.get("ASAAS_SANDBOX_API_KEY")||"";
const hook=()=>Deno.env.get("KEVIN_ASAAS_WEBHOOK_TOKEN")||"";
const configured=()=>!!key()&&hook().length>=24;
const response=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{...cors,"Content-Type":"application/json"}});
class Fail extends Error{status:number;constructor(message:string,status=400){super(message);this.status=status;}}
const uuid=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const safe=(x:any)=>{if(x.error)throw new Fail("Falha no banco de dados.",500);return x.data;};
const publicOrder=(x:any)=>({id:x.id,service_name:x.service_name,amount_cents:x.amount_cents,starts_at:x.starts_at,ends_at:x.ends_at,method:x.method,payment_status:x.payment_status,reservation_status:x.reservation_status,received_at:x.received_at,local_method:x.local_method});
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
async function asaas(path:string,method="GET",body?:unknown){
 if(!configured())throw new Fail("Asaas Sandbox ainda não configurado.",503);
 const r=await fetch(base+path,{method,headers:{"access_token":key(),"Content-Type":"application/json","User-Agent":"KevinBarbeariaSandbox/1.0"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new Fail("Não foi possível consultar ou criar cobrança no Asaas Sandbox. Confira a configuração.",502);
 return await r.json();
}
async function admin(id:string){return !!safe(await db.from("kevin_moderators").select("user_id").eq("user_id",id).maybeSingle());}
async function rowFor(id:unknown,userId:string,isAdmin=false){
 if(!uuid(id))throw new Fail("Reserva inválida.");
 const x=safe(await db.from("kevin_pay_orders").select("*").eq("id",id).maybeSingle());
 if(!x||(!isAdmin&&x.user_id!==userId))throw new Fail("Reserva não encontrada.",404);
 return x;
}
function verified(row:any,p:any){
 return p.id===row.provider_id&&p.externalReference===row.id&&Math.round(Number(p.value)*100)===row.amount_cents&&p.billingType===row.method;
}
async function sync(row:any){
 if(!row.provider_id||row.method==="LOCAL")return row;
 const p=await asaas("/payments/"+encodeURIComponent(row.provider_id));
 if(!verified(row,p))throw new Fail("Cobrança divergente; revisão necessária.",409);
 const map:Record<string,string>={RECEIVED:"received",CONFIRMED:"confirmed",PENDING:"pending",OVERDUE:"pending",REFUNDED:"refunded",REFUND_REQUESTED:"review",REFUND_IN_PROGRESS:"review",CHARGEBACK_REQUESTED:"review",CHARGEBACK_DISPUTE:"review",AWAITING_CHARGEBACK_REVERSAL:"review",DUNNING_REQUESTED:"review",DUNNING_RECEIVED:"review",RECEIVED_IN_CASH:"review",AWAITING_RISK_ANALYSIS:"pending",PARTIALLY_REFUNDED:"review"};
 const next=map[p.status]||"review";
 if(row.payment_status==="refunded"&&next!=="refunded")return row;
 if(row.payment_status==="received"&&["pending","confirmed"].includes(next))return row;
 if(row.payment_status==="review"&&["pending","confirmed"].includes(next))return row;
 if(row.payment_status==="confirmed"&&next==="pending")return row;
 if(next===row.payment_status&&p.status===row.provider_status)return row;
 const patch:any={payment_status:next,provider_status:p.status};
 if(next==="received"&&!row.received_at)patch.received_at=new Date().toISOString();
 const updated=safe(await db.from("kevin_pay_orders").update(patch).eq("id",row.id).eq("payment_status",row.payment_status).select("*").maybeSingle());
 return updated||safe(await db.from("kevin_pay_orders").select("*").eq("id",row.id).single());
}
async function checkout(row:any){
 const result:any={order:publicOrder(row),sandbox:true};
 if(!row.provider_id||!["pending","confirmed"].includes(row.payment_status))return result;
 if(row.method==="PIX"&&row.payment_status==="pending"){
  const q=await asaas("/payments/"+encodeURIComponent(row.provider_id)+"/pixQrCode");
  if(typeof q.encodedImage==="string"&&typeof q.payload==="string"){result.qr={encodedImage:q.encodedImage,payload:q.payload,expirationDate:q.expirationDate};}
 }else if(row.method==="CREDIT_CARD"&&row.payment_status==="pending"){
  const p=await asaas("/payments/"+encodeURIComponent(row.provider_id));
  if(!verified(row,p))throw new Fail("Cobrança divergente.",409);
  const u=new URL(p.invoiceUrl);
  if(u.protocol!=="https:"||!(u.hostname==="asaas.com"||u.hostname.endsWith(".asaas.com")))throw new Fail("Link de pagamento inválido.",502);
  result.invoiceUrl=u.href;
 }
 return result;
}
async function secureEqual(a:string,b:string){const x=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(a)));const y=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(b)));let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return response({error:"Método inválido."},405);
 try{
  if(req.headers.has("asaas-access-token")){
   if(!configured()||!await secureEqual(req.headers.get("asaas-access-token")||"",hook()))throw new Fail("Não autorizado.",401);
   const event=await req.json();const id=event?.payment?.id;
   if(typeof id!=="string"||!/^pay_[A-Za-z0-9]+$/.test(id))return response({ok:true});
   const row=safe(await db.from("kevin_pay_orders").select("*").eq("provider_id",id).maybeSingle());
   if(row){await sync(row);return response({ok:true});}
   const ref=event?.payment?.externalReference;
   if(uuid(ref)){const candidate=safe(await db.from("kevin_pay_orders").select("id").eq("id",ref).maybeSingle());if(candidate)throw new Fail("Cobrança em registro; tente novamente.",503);}
   return response({ok:true});
  }
  if(req.headers.get("origin")&&req.headers.get("origin")!==origin)throw new Fail("Origem não permitida.",403);
  const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if(!token)throw new Fail("Entre com sua conta.",401);
  const {data:{user},error}=await db.auth.getUser(token);
  if(error||!user||user.is_anonymous||!user.email||!user.email_confirmed_at)throw new Fail("Conta verificada necessária.",401);
  const b=await req.json();
  if(b.action==="config")return response({sandbox:true,online_available:configured()});
  if(b.action==="availability"){
   if(typeof b.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(b.date))throw new Fail("Data inválida.");
   const s=safe(await db.from("kevin_pay_services").select("*").eq("id",b.service_id).eq("active",true).maybeSingle());if(!s)throw new Fail("Serviço indisponível.");
   const start=new Date(b.date+"T00:00:00-03:00"),end=new Date(start.getTime()+86400000);
   if(!Number.isFinite(start.getTime())||b.date<today()||start.getTime()>Date.now()+61*86400000)throw new Fail("Escolha uma data nos próximos 60 dias.");
   const busy=safe(await db.from("kevin_pay_orders").select("starts_at,ends_at").neq("reservation_status","cancelled").lt("starts_at",end.toISOString()).gt("ends_at",start.toISOString()));
   const slots=[];for(let m=540;m+s.duration_minutes<=1140;m+=30){const t=new Date(start.getTime()+m*60000),e=new Date(t.getTime()+s.duration_minutes*60000);if(t.getTime()>Date.now()&&!busy.some((x:any)=>Date.parse(x.starts_at)<e.getTime()&&Date.parse(x.ends_at)>t.getTime()))slots.push(String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0"));}
   return response({slots});
  }
  if(b.action==="create"){
   if(!uuid(b.request_id)||!["PIX","CREDIT_CARD","LOCAL"].includes(b.method))throw new Fail("Pedido inválido.");
   const prev=safe(await db.from("kevin_pay_orders").select("*").eq("user_id",user.id).eq("request_id",b.request_id).maybeSingle());
   if(prev)return response(await checkout(prev));
   if(b.method!=="LOCAL"&&!configured())throw new Fail("Pagamento online de teste ainda indisponível.",503);
   const s=safe(await db.from("kevin_pay_services").select("*").eq("id",b.service_id).eq("active",true).maybeSingle());if(!s)throw new Fail("Serviço indisponível.");
   if(typeof b.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||typeof b.time!=="string"||!/^\d{2}:(00|30)$/.test(b.time))throw new Fail("Data ou horário inválido.");
   const [h,m]=b.time.split(":").map(Number);const minute=h*60+m;const start=new Date(b.date+"T"+b.time+":00-03:00");const end=new Date(start.getTime()+s.duration_minutes*60000);
   if(!Number.isFinite(start.getTime())||start.getTime()<=Date.now()||start.getTime()>Date.now()+61*86400000||minute<540||minute+s.duration_minutes>1140)throw new Fail("Horário indisponível.");
   const cpf=typeof b.test_cpf==="string"?b.test_cpf.replace(/\D/g,""):"";
   if(b.method!=="LOCAL"&&cpf.length!==11)throw new Fail("Informe um CPF exclusivamente de teste do Sandbox.");
   const insert=await db.from("kevin_pay_orders").insert({user_id:user.id,client_email:user.email,request_id:b.request_id,service_id:s.id,service_name:s.name,amount_cents:s.price_cents,starts_at:start.toISOString(),ends_at:end.toISOString(),method:b.method,payment_status:b.method==="LOCAL"?"unpaid":"creating"}).select("*").single();
   if(insert.error){if(insert.error.code==="23P01")throw new Fail("Horário ocupado. Escolha outro.",409);if(insert.error.code==="23505"){const existing=safe(await db.from("kevin_pay_orders").select("*").eq("user_id",user.id).eq("request_id",b.request_id).single());return response(await checkout(existing));}throw new Fail("Falha ao registrar reserva.",500);}
   let row=insert.data;
   if(b.method==="LOCAL")return response(await checkout(row));
   try{
    const customer=await asaas("/customers","POST",{name:"Cliente Sandbox Kevin",cpfCnpj:cpf,externalReference:user.id,notificationDisabled:true});
    if(typeof customer.id!=="string")throw new Fail("Cliente de teste não criado.",502);
    const payment=await asaas("/payments","POST",{customer:customer.id,billingType:row.method,value:row.amount_cents/100,dueDate:today(),description:"TESTE KEVIN - "+row.service_name,externalReference:row.id});
    if(typeof payment.id!=="string"||!/^pay_[A-Za-z0-9]+$/.test(payment.id))throw new Fail("Cobrança de teste não criada.",502);
    row=safe(await db.from("kevin_pay_orders").update({provider_id:payment.id,payment_status:"pending",provider_status:payment.status||"PENDING"}).eq("id",row.id).eq("payment_status","creating").select("*").single());
    return response(await checkout(row));
   }catch(e){
    await db.from("kevin_pay_orders").update({payment_status:"review"}).eq("id",row.id).eq("payment_status","creating");
    return response({order:publicOrder({...row,payment_status:row.provider_id?row.payment_status:"review"}),sandbox:true,warning:"Cobrança não concluída; consulte a administração antes de repetir."});
   }
  }
  if(b.action==="refresh"||b.action==="checkout"){
   const row=await rowFor(b.id,user.id,await admin(user.id));
   return response(await checkout(await sync(row)));
  }
  if(b.action==="record_local"||b.action==="cancel_local"){
   if(!await admin(user.id))throw new Fail("Acesso administrativo necessário.",403);
   const row=await rowFor(b.id,user.id,true);
   if(row.method!=="LOCAL"||row.payment_status!=="unpaid"||row.reservation_status!=="reserved")throw new Fail("Operação indisponível.",409);
   let patch:any={reservation_status:"cancelled"};
   if(b.action==="record_local"){if(!["cash","card","pix"].includes(b.local_method))throw new Fail("Forma inválida.");patch={payment_status:"received",local_method:b.local_method,received_at:new Date().toISOString(),received_by:user.id,reservation_status:"completed"};}
   const result=safe(await db.from("kevin_pay_orders").update(patch).eq("id",row.id).eq("payment_status","unpaid").eq("reservation_status","reserved").select("*").maybeSingle());
   if(!result)throw new Fail("Registro já alterado.",409);
   return response({order:publicOrder(result),sandbox:true});
  }
  throw new Fail("Operação desconhecida.");
 }catch(e){return response({error:e instanceof Fail?e.message:"Falha inesperada. Tente novamente."},e instanceof Fail?e.status:500);}
});
