const root='https://brunosoci0.github.io/kevin-barbearia/';
const restricted=document.getElementById('restricted-dashboard');
const notice=document.getElementById('gate-status');
const deny=()=>{restricted.hidden=true;location.replace(root+'moderador.html');};
try {
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm');
 const client=createClient('https://zhizdrfutgmlofaamgoy.supabase.co','sb_publishable_xa4CALYj8eoJOA4L7Q-JtA_uTAHFBQl',{auth:{storageKey:'kevin-admin-session-v1',flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true}});
 async function allowed(){const {data,error}=await client.auth.getUser();if(error||!data.user||data.user.is_anonymous)return false;const {data:role,error:roleError}=await client.from('kevin_moderators').select('user_id').eq('user_id',data.user.id).maybeSingle();return !roleError&&!!role;}
 if(!await allowed())deny();else{
  notice.hidden=true;restricted.hidden=false;
  const script=document.createElement('script');script.src='app.js';script.onerror=()=>{restricted.hidden=true;notice.hidden=false;notice.textContent='Não foi possível carregar o painel.';};document.body.appendChild(script);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)allowed().then(ok=>{if(!ok)deny()}).catch(deny);});
  client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')deny();});
 }
}catch(e){deny();}
