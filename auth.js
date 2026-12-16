const status=document.querySelector('#authstatus'), login=document.querySelector('#google'), logout=document.querySelector('#logout'), area=document.querySelector('#authorized'), greeting=document.querySelector('#greeting');
const moderator=document.body.dataset.portal==='moderador';
const googleClientId='239106415748-v52tk09bmbmhn5a24rgt0epicm0f8sso.apps.googleusercontent.com';
const slot=document.createElement('div');slot.id='google-official-button';slot.hidden=true;login.replaceWith(slot);
const retry=document.createElement('button');retry.className='outline';retry.textContent='Tentar novamente';retry.hidden=true;retry.onclick=()=>location.reload();slot.after(retry);
const callback=new URL(location.href), hash=new URLSearchParams(callback.hash.slice(1));
const oauthError=callback.searchParams.has('error')||hash.has('error'), oauthCode=callback.searchParams.get('code');
let googleReady=false,busy=false,client;
function fail(message){status.textContent=message;slot.hidden=true;retry.hidden=false;busy=false;}
function loadGoogle(){return new Promise((resolve,reject)=>{if(window.google?.accounts?.id){resolve();return;}const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>window.google?.accounts?.id?resolve():reject(Error('GIS'));script.onerror=()=>reject(Error('GIS'));document.head.appendChild(script);});}
async function showSession(redirectHome=false){
 area.hidden=true;logout.hidden=true;
 const {data,error}=await client.auth.getUser();
 if(error||!data.user||data.user.is_anonymous)return false;
 slot.hidden=true;retry.hidden=true;logout.hidden=false;
 if(moderator){const {data:row,error:roleError}=await client.from('kevin_moderators').select('user_id').eq('user_id',data.user.id).maybeSingle();if(roleError||!row){status.textContent='Conta autenticada, mas sem autorização administrativa. Solicite autorização ao proprietário.';return true;}}
 if(redirectHome&&!moderator){location.replace('https://brunosoci0.github.io/kevin-barbearia/');return true;}
 greeting.textContent=moderator?'Moderador autorizado':'Conta Google conectada';status.textContent='Identidade verificada.';area.hidden=false;return true;
}
async function prepareGoogle(){
 slot.hidden=false;retry.hidden=true;status.textContent='Escolha sua conta Google para entrar com segurança.';
 if(googleReady)return;
 const nonce=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(nonce));
 const hashedNonce=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 await loadGoogle();
 window.google.accounts.id.initialize({client_id:googleClientId,nonce:hashedNonce,ux_mode:'popup',auto_select:false,use_fedcm_for_button:true,callback:async response=>{
  if(busy)return;busy=true;slot.hidden=true;status.textContent='Validando sua identidade no Supabase…';
  try{
   if(!response?.credential)throw Error('missing_token');
   const {error}=await client.auth.signInWithIdToken({provider:'google',token:response.credential,nonce});
   if(error)throw error;
   if(!await showSession(true))throw Error('session_missing');
  }catch(e){const code=typeof e?.code==='string'&&/^[a-z0-9_]{1,60}$/.test(e.code)?' ('+e.code+')':'';fail('Não foi possível validar a identidade Google'+code+'. Tente novamente.');}finally{busy=false;}
 }});
 window.google.accounts.id.renderButton(slot,{type:'standard',theme:'outline',size:'large',text:'continue_with',shape:'rectangular',locale:'pt-BR',width:Math.max(200,Math.min(320,Math.floor(slot.clientWidth||280)))});
 googleReady=true;
}
try{
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm');
 client=createClient('https://zhizdrfutgmlofaamgoy.supabase.co','sb_publishable_xa4CALYj8eoJOA4L7Q-JtA_uTAHFBQl',{auth:{...(moderator?{storageKey:'kevin-admin-session-v1'}:{}),flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true}});
 let returned=false;
 if(oauthCode&&!oauthError){const {error}=await client.auth.exchangeCodeForSession(oauthCode);returned=!error;}
 if(oauthCode||oauthError)history.replaceState(null,'',location.pathname);
 logout.onclick=async()=>{area.hidden=true;logout.disabled=true;try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;window.google?.accounts?.id?.disableAutoSelect();location.reload();}catch(e){logout.disabled=false;status.textContent='Não foi possível encerrar a sessão. Tente novamente.';}};
 if(!await showSession(returned))await prepareGoogle();
}catch(e){fail('Não foi possível carregar o login seguro. Abra o site no Chrome e tente novamente.');}
