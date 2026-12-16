const link=document.getElementById('account-link');
const here=new URL(location.href), hash=new URLSearchParams(here.hash.slice(1));
if(here.searchParams.has('code')||here.searchParams.has('error')||hash.has('error')){
 location.replace('https://brunosoci0.github.io/kevin-barbearia/conta.html'+here.search+here.hash);
}else{
 try{
  const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm');
  const client=createClient('https://zhizdrfutgmlofaamgoy.supabase.co','sb_publishable_xa4CALYj8eoJOA4L7Q-JtA_uTAHFBQl',{auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true}});
  const update=async()=>{const {data,error}=await client.auth.getUser();link.textContent=!error&&data.user?'Minha conta':'Entrar';};
  await update();
  client.auth.onAuthStateChange(event=>{if(event==='SIGNED_IN'||event==='SIGNED_OUT')setTimeout(update,0);});
 }catch(e){link.textContent='Entrar';}
}