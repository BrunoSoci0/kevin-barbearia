const status=document.querySelector('#authstatus'), login=document.querySelector('#google'), logout=document.querySelector('#logout'), area=document.querySelector('#authorized'), greeting=document.querySelector('#greeting');
const moderator=document.body.dataset.portal==='moderador';
const redirectTo='https://brunosoci0.github.io/kevin-barbearia/'+(moderator?'moderador.html':'conta.html');
const callback=new URL(location.href);
const hashParams=new URLSearchParams(callback.hash.slice(1));
const oauthError=callback.searchParams.has('error')||hashParams.has('error');
const oauthCode=callback.searchParams.get('code');
try {
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm');
 const url='https://zhizdrfutgmlofaamgoy.supabase.co', key='sb_publishable_xa4CALYj8eoJOA4L7Q-JtA_uTAHFBQl';
 const client=createClient(url,key,{auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true}});
 let returned=false;
 let callbackFailed=oauthError;
 if(oauthCode&&!oauthError){const {error}=await client.auth.exchangeCodeForSession(oauthCode);callbackFailed=!!error;returned=!error;}
 if(oauthCode||oauthError){history.replaceState(null,'',location.pathname);}
 const refresh=async()=>{
  area.hidden=true; logout.hidden=true; login.hidden=false;
  if(callbackFailed){status.textContent='Não foi possível concluir o acesso Google. Confira as credenciais e o endereço de retorno no Supabase e tente novamente.';login.disabled=false;return;}
  const {data,error}=await client.auth.getUser();
  if(error||!data.user){status.textContent='Entre com sua conta Google. O provedor precisa estar ativado no Supabase.';login.disabled=false;return;}
  logout.hidden=false;login.hidden=true;
  if(moderator){
   const {data:row,error:roleError}=await client.from('kevin_moderators').select('user_id').eq('user_id',data.user.id).maybeSingle();
   if(roleError||!row){status.textContent='Acesso administrativo não autorizado. Solicite autorização ao proprietário.';return;}
  }
  if(returned&&!moderator){returned=false;location.replace('https://brunosoci0.github.io/kevin-barbearia/');return;}
  greeting.textContent=moderator?'Moderador autorizado':'Conta Google conectada';
  status.textContent='Identidade verificada.';area.hidden=false;
 };
 login.onclick=async()=>{callbackFailed=false;login.disabled=true;status.textContent='Conectando ao Google…';try{const settings=await fetch(url+'/auth/v1/settings',{headers:{apikey:key},cache:'no-store'});if(!settings.ok)throw Error('settings');const config=await settings.json();if(config.external?.google!==true){status.textContent='Login Google ainda não ativado pelo responsável. Nenhuma conta ou senha foi solicitada.';login.disabled=false;return;}const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo,scopes:'openid email profile'}});if(error)throw error;}catch(e){status.textContent='Não foi possível iniciar o login. Verifique se o Google está habilitado no Supabase.';login.disabled=false;}};
 logout.onclick=async()=>{area.hidden=true;const {error}=await client.auth.signOut();if(error){status.textContent='Não foi possível encerrar a sessão.';return;}await refresh();};
 await refresh();
}catch(e){status.textContent='Serviço de autenticação indisponível. Tente novamente ou contate o responsável.';}