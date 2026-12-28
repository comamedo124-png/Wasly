import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
Deno.serve(async (req) => {
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return new Response(JSON.stringify({error:"Method not allowed"}),{status:405,headers:{...cors,"Content-Type":"application/json"}});
 try {
  const url=Deno.env.get("SUPABASE_URL")!; const anon=Deno.env.get("SUPABASE_ANON_KEY")!; const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const auth=req.headers.get("Authorization")||""; if(!auth.startsWith("Bearer ")) throw new Error("Authentication required");
  const caller=createClient(url,anon,{global:{headers:{Authorization:auth}}}); const {data:userData,error:userError}=await caller.auth.getUser();
  if(userError||!userData.user) throw new Error("Invalid session");
  const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:profile,error:profileError}=await admin.from("sh_profiles").select("role").eq("id",userData.user.id).maybeSingle();
  if(profileError||profile?.role!=="admin") throw new Error("Admin permission required");
  const body=await req.json(); const email=String(body.email||"").trim().toLowerCase(); const full_name=String(body.full_name||"").trim(); const role=String(body.role||"");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||full_name.length<2||full_name.length>120||!["merchant","driver"].includes(role)) return new Response(JSON.stringify({error:"بيانات الحساب غير صحيحة"}),{status:400,headers:{...cors,"Content-Type":"application/json"}});
  const {data:invited,error:inviteError}=await admin.auth.admin.inviteUserByEmail(email,{data:{full_name}}); if(inviteError) throw inviteError;
  const {error:insertError}=await admin.from("sh_profiles").upsert({id:invited.user.id,role,full_name},{onConflict:"id"}); if(insertError) throw insertError;
  return new Response(JSON.stringify({ok:true,user_id:invited.user.id,role}),{status:200,headers:{...cors,"Content-Type":"application/json"}});
 } catch(error) { return new Response(JSON.stringify({error:error instanceof Error?error.message:"Unexpected error"}),{status:400,headers:{...cors,"Content-Type":"application/json"}}); }
});