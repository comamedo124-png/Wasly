(() => {
'use strict';
const URL_SB='https://cefoaftjqubxjeyhwnxm.supabase.co';
const KEY_SB='sb_publishable_7OHpAu3Xtc2iAuWf-uggFw_7GsWX4rX';
const db=window.supabase.createClient(URL_SB,KEY_SB,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=id=>document.getElementById(id);
const state={user:null,role:'customer',profile:null,stores:[],products:[],coupons:[],merchants:[],staff:[],orders:[],cart:JSON.parse(localStorage.getItem('ws_cart')||'[]'),address:localStorage.getItem('ws_address')||'',category:'all',activeStoreId:null,appliedCoupon:null};
const STATUS={pending:['قيد الانتظار','bg-amber-100 text-amber-800'],accepted:['تم القبول','bg-blue-100 text-blue-800'],preparing:['جاري التحضير','bg-indigo-100 text-indigo-800'],ready:['جاهز للاستلام','bg-cyan-100 text-cyan-800'],on_the_way:['في الطريق إليك','bg-purple-100 text-purple-800'],delivered:['تم التوصيل','bg-emerald-100 text-emerald-800'],cancelled:['ملغي','bg-rose-100 text-rose-800']};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>Number(n||0).toFixed(2).replace(/\.00$/,'')+' ج.م';
function toast(m){const t=$('toast');if(!t)return;t.textContent=m;t.classList.remove('hidden');setTimeout(()=>t.classList.add('hidden'),2800);}
function errorToast(label,e){console.error(label,e);toast(label+': '+(e&&e.message?e.message:'حدث خطأ'));}
async function loadRole(){
 if(!state.user){state.role='customer';state.profile=null;return;}
 const r=await db.from('sh_profiles').select('role,full_name').eq('id',state.user.id).maybeSingle();
 if(r.error)throw r.error;state.profile=r.data||null;state.role=r.data?r.data.role:'customer';applyRoleVisibility();
}
function applyRoleVisibility(){
 document.querySelectorAll('[data-tab="admin"]').forEach(x=>x.classList.toggle('hidden',state.role!=='admin'&&state.role!=='customer'));
 document.querySelectorAll('[data-tab="courier"]').forEach(x=>x.classList.toggle('hidden',state.role!=='driver'&&state.role!=='customer'));
}
async function ensureSession(){
 const r=await db.auth.getSession();if(r.error)throw r.error;
 if(r.data.session){state.user=r.data.session.user;await loadRole();return;}
 const a=await db.auth.signInAnonymously();
 if(a.error)throw new Error('تعذر بدء جلسة العميل. فعّل Anonymous Sign-ins في إعدادات Supabase Auth.');
 state.user=a.data.user;state.role='customer';
}
async function refreshCatalog(){
 const results=await Promise.all([
  (state.role==='admin'?db.from('sh_shops').select('*'):db.from('sh_shops').select('*').eq('status','approved').eq('is_open',true)).order('created_at',{ascending:false}),
  (state.role==='admin'?db.from('ws_products').select('*'):db.from('ws_products').select('*').eq('is_available',true)).order('created_at',{ascending:false}),
  db.from('ws_coupons').select('id,code,discount_type,discount_value,active,starts_at,ends_at').eq('active',true)
 ]);
 const merchants=state.role==='admin'?await db.from('sh_profiles').select('id,full_name,role,created_at').in('role',['merchant','driver']).order('created_at',{ascending:false}):{data:[],error:null};
 if(merchants.error)throw merchants.error;
 state.staff=merchants.data||[];state.merchants=state.staff.filter(x=>x.role==='merchant');
 results.forEach(r=>{if(r.error)throw r.error;});
 state.stores=(results[0].data||[]).map(s=>({...s,delivery_fee:Number(s.delivery_fee||0),delivery_time:s.delivery_time||'25-35 دقيقة'}));
 state.products=(results[1].data||[]).map(p=>({...p,store_id:p.shop_id,price:Number(p.price),stock_quantity:Number(p.stock_quantity||0)}));
 state.coupons=results[2].data||[];
 renderHome();updateCartBadge();
 const badge=$('backendModeBadge');if(badge)badge.textContent='متصل بقاعدة Smarthub · '+state.stores.length+' متجر · '+state.products.length+' منتج';
}
async function refreshOrders(){
 if(!state.user){state.orders=[];return;}
 let q=db.from('ws_orders').select('*,sh_shops(name),ws_order_items(*)').order('created_at',{ascending:false}).limit(state.role==='admin'?200:100);
 if(state.role==='customer')q=q.eq('customer_id',state.user.id);
 else if(state.role==='driver')q=q.eq('courier_id',state.user.id);
 else if(state.role==='merchant'){
  const shops=await db.from('sh_shops').select('id').eq('merchant_id',state.user.id);
  if(shops.error)throw shops.error;const ids=(shops.data||[]).map(x=>x.id);if(!ids.length){state.orders=[];return;}
  q=q.in('shop_id',ids);
 } else if(state.role!=='admin'){state.orders=[];return;}
 const r=await q;if(r.error)throw r.error;state.orders=r.data||[];
}
async function refreshData(){
 try{await refreshCatalog();await refreshOrders();if(state.role==='admin')renderAdminView();if(state.role==='driver')renderCourierView();if(state.role==='merchant')renderMerchantView();if($('view-orders')&&!$('view-orders').classList.contains('hidden'))renderCustomerOrders();toast('تم تحديث البيانات من الخادم');}
 catch(e){errorToast('تعذر تحديث البيانات',e);}
}
function subscribeRealtime(){
 db.channel('wasly-live')
 .on('postgres_changes',{event:'*',schema:'public',table:'ws_orders'},async()=>{try{await refreshOrders();if(state.role==='admin')renderAdminView();if(state.role==='driver')renderCourierView();if(state.role==='merchant')renderMerchantView();if(state.role==='customer')renderCustomerOrders();}catch(e){console.error(e);}})
 .on('postgres_changes',{event:'*',schema:'public',table:'ws_products'},async()=>{try{await refreshCatalog();if(state.role==='admin')renderAdminView();if(state.role==='merchant')renderMerchantView();}catch(e){console.error(e);}})
 .on('postgres_changes',{event:'*',schema:'public',table:'sh_shops'},async()=>{try{await refreshCatalog();if(state.role==='admin')renderAdminView();if(state.role==='merchant')renderMerchantView();}catch(e){console.error(e);}})
 .subscribe();
}
function saveCart(){localStorage.setItem('ws_cart',JSON.stringify(state.cart));localStorage.setItem('ws_address',state.address||'');updateCartBadge();}
function updateCartBadge(){const el=$('cartCountBadge');if(el)el.textContent=state.cart.reduce((n,i)=>n+Number(i.qty||0),0);}
function switchTab(tab){
 if(tab==='admin'&&state.role!=='admin'&&state.role!=='customer')return toast('هذه الصفحة للإدارة فقط');
 if(tab==='merchant'&&state.role!=='merchant'&&state.role!=='customer')return toast('هذه الصفحة للتجار المعتمدين فقط');
 if(tab==='courier'&&state.role!=='driver'&&state.role!=='customer')return toast('هذه الصفحة للمندوبين المعتمدين فقط');
 document.querySelectorAll('.view-section').forEach(x=>x.classList.add('hidden'));
 const v=$('view-'+tab);if(v)v.classList.remove('hidden');
 document.querySelectorAll('.nav-btn,.mobile-nav-btn').forEach(x=>{const a=x.dataset.tab===tab;x.classList.toggle('text-emerald-600',a);x.classList.toggle('text-slate-500',!a);});
 if(tab==='home')renderHome();if(tab==='orders')renderCustomerOrders();if(tab==='admin')renderAdminView();if(tab==='courier')renderCourierView();if(tab==='merchant')renderMerchantView();
 window.scrollTo({top:0,behavior:'smooth'});window.lucide&&window.lucide.createIcons();
}
function setCategory(c){state.category=c;renderHome();}
function renderHome(){
 const q=($('searchInput')?.value||'').trim().toLocaleLowerCase('ar');
 const visibleStores=state.stores.filter(x=>x.status==='approved'&&x.is_open);
 const publicShopIds=new Set(visibleStores.map(x=>x.id));
 const visibleProducts=state.products.filter(p=>publicShopIds.has(p.store_id)&&p.is_available&&p.stock_quantity>0);
 document.querySelectorAll('.cat-btn').forEach(x=>{const active=x.dataset.cat===state.category;x.className='cat-btn shrink-0 px-4 py-2 rounded-xl text-sm font-bold border transition '+(active?'border-emerald-600 bg-emerald-600 text-white':'border-slate-200 bg-white text-slate-700');});
 const productCards=visibleProducts.filter(p=>!q||String(p.name||'').toLocaleLowerCase('ar').includes(q)||String(p.description||'').toLocaleLowerCase('ar').includes(q)).slice(0,8);
 $('trendingGrid').innerHTML=productCards.map(p=>'<article class="ws-product-card"><div class="ws-product-photo"><img loading="lazy" src="'+esc(p.image_url||'https://images.unsplash.com/photo-1542838132-92c53300491e?w=500&q=75')+'" alt="'+esc(p.name)+'"></div><div class="ws-product-info"><h4>'+esc(p.name)+'</h4><div class="flex items-center justify-between gap-2"><span class="ws-price">'+money(p.price)+'</span><button onclick="addToCart(\''+p.id+'\')" class="ws-add-btn" aria-label="أضف للسلة">+</button></div></div></article>').join('')||'<p class="text-sm text-slate-500 bg-white rounded-xl p-4">لا توجد منتجات متاحة حالياً. ستظهر المنتجات المعتمدة هنا تلقائياً.</p>';
 const list=visibleStores.filter(s=>(state.category==='all'||s.category===state.category)&&(!q||String(s.name||'').toLocaleLowerCase('ar').includes(q)||visibleProducts.some(p=>p.store_id===s.id&&(String(p.name||'').toLocaleLowerCase('ar').includes(q)||String(p.description||'').toLocaleLowerCase('ar').includes(q)))));
 $('storesCountLabel').textContent=list.length+' متجر';
 $('storesGrid').innerHTML=list.map(s=>'<article onclick="openStore(\''+s.id+'\')" class="ws-store-card"><div class="ws-store-photo"><img loading="lazy" src="'+esc(s.image_url||'https://images.unsplash.com/photo-1604719312566-8912e9c8a213?w=700&q=80')+'" alt="'+esc(s.name)+'"><span class="ws-store-tag">'+(s.category==='restaurant'?'مطعم':s.category==='pharmacy'?'صيدلية':s.category==='supermarket'?'سوبر ماركت':'متجر محلي')+'</span></div><div class="ws-store-info"><h4>'+esc(s.name)+'</h4><div class="ws-store-meta"><span>◷ '+esc(s.delivery_time)+'</span><b class="text-emerald-700">توصيل '+money(s.delivery_fee)+'</b></div></div></article>').join('')||'<div class="bg-white border rounded-xl p-6 text-center text-slate-500 col-span-full">لا توجد متاجر معتمدة متاحة في هذا القسم حالياً.</div>';
 window.lucide&&window.lucide.createIcons();
}
function openStore(id){
 state.activeStoreId=id;const s=state.stores.find(x=>x.id===id);if(!s||s.status!=='approved'||!s.is_open)return toast('هذا المتجر غير متاح للطلب حالياً.');
 $('storeHeaderCard').innerHTML='<div class="h-40 sm:h-52 bg-slate-100"><img src="'+esc(s.image_url||'https://images.unsplash.com/photo-1604719312566-8912e9c8a213?w=900&q=80')+'" alt="'+esc(s.name)+'" class="w-full h-full object-cover"></div><div class="p-4"><h2 class="font-extrabold text-xl">'+esc(s.name)+'</h2><p class="text-xs text-slate-500 mt-1">'+esc(s.address||'')+' · التوصيل '+money(s.delivery_fee)+'</p></div>';
 $('storePrescriptionBox').classList.toggle('hidden',s.category!=='pharmacy');
 const ps=state.products.filter(p=>p.store_id===id&&p.is_available&&p.stock_quantity>0);
 $('storeProductsGrid').innerHTML=ps.map(p=>'<article class="bg-white border rounded-2xl p-3 flex items-center gap-3"><img loading="lazy" src="'+esc(p.image_url||'https://images.unsplash.com/photo-1542838132-92c53300491e?w=240&q=70')+'" alt="'+esc(p.name)+'" class="w-20 h-20 object-cover rounded-xl bg-slate-100"><div class="min-w-0 flex-1"><h4 class="font-bold text-sm">'+esc(p.name)+'</h4><p class="text-xs text-slate-500 mt-1">'+esc(p.description||'')+'</p><p class="font-extrabold text-emerald-700 mt-2">'+money(p.price)+'</p></div><button onclick="addToCart(\''+p.id+'\')" class="bg-emerald-600 text-white font-bold text-xs px-3 py-2.5 rounded-xl shrink-0">+ أضف</button></article>').join('')||'<p class="text-sm text-slate-500">لا توجد منتجات متاحة بهذا المتجر.</p>';
 document.querySelectorAll('.view-section').forEach(x=>x.classList.add('hidden'));$('view-store').classList.remove('hidden');
 window.scrollTo({top:0,behavior:'smooth'});window.lucide&&window.lucide.createIcons();
}
function addToCart(id){
 const p=state.products.find(x=>x.id===id);if(!p)return;
 const inCart=state.cart.find(x=>x.id===id);if((inCart?.qty||0)>=p.stock_quantity)return toast('الكمية المطلوبة غير متاحة في المخزون.');
 if(state.cart.length&&state.cart.some(x=>x.store_id!==p.store_id))return toast('يمكنك إتمام طلب من متجر واحد في كل مرة.');
 const x=state.cart.find(x=>x.id===id);if(x)x.qty=Math.min(50,x.qty+1);else state.cart.push({id:p.id,store_id:p.store_id,name:p.name,price:p.price,qty:1});
 saveCart();toast('تمت إضافة المنتج للسلة');
}
function changeQty(id,d){const x=state.cart.find(x=>x.id===id);if(!x)return;x.qty+=d;if(x.qty<=0)state.cart=state.cart.filter(x=>x.id!==id);saveCart();renderCart();}
function openCart(){renderCart();$('cartModal').classList.remove('hidden');}
function closeCart(){$('cartModal').classList.add('hidden');}
function cartTotals(){
 const subtotal=state.cart.reduce((n,x)=>n+x.price*x.qty,0),shop=state.stores.find(x=>x.id===state.cart[0]?.store_id),delivery=state.cart.length?Number(shop?.delivery_fee||0):0;
 let discount=0;const c=state.appliedCoupon;if(c){if(c.discount_type==='percent')discount=Math.min(subtotal,subtotal*Number(c.discount_value)/100);if(c.discount_type==='fixed')discount=Math.min(subtotal,Number(c.discount_value));if(c.discount_type==='free_delivery')discount=delivery;}
 return {subtotal,delivery,discount,total:Math.max(0,subtotal+delivery-discount)};
}
function applyCoupon(){
 const code=$('couponInput').value.trim().toUpperCase(),c=state.coupons.find(x=>x.code.toUpperCase()===code);
 state.appliedCoupon=c||null;$('couponFeedback').classList.remove('hidden');
 $('couponFeedback').textContent=c?'سيتم التحقق من الكوبون عند تأكيد الطلب.':'الكوبون غير صالح أو غير متاح.';
 $('couponFeedback').className='text-xs font-bold '+(c?'text-emerald-600':'text-rose-600');renderCart();
}
function renderCart(){
 const list=$('cartItemsList'),form=$('cartCheckoutForm');
 if(!state.cart.length){list.innerHTML='<div class="text-center py-10 text-slate-400 font-bold">السلة فارغة حالياً</div>';form.classList.add('hidden');return;}
 form.classList.remove('hidden');
 list.innerHTML=state.cart.map(i=>'<div class="flex items-center justify-between border rounded-xl p-3"><div><p class="font-bold text-sm">'+esc(i.name)+'</p><p class="text-xs text-emerald-700 font-bold">'+money(i.price*i.qty)+'</p></div><div class="flex items-center gap-2"><button onclick="changeQty(\''+i.id+'\',-1)" class="w-7 h-7 rounded-lg bg-slate-100">-</button><span>'+i.qty+'</span><button onclick="changeQty(\''+i.id+'\',1)" class="w-7 h-7 rounded-lg bg-slate-100">+</button></div></div>').join('');
 const t=cartTotals();$('cartSubtotal').textContent=money(t.subtotal);$('cartDeliveryFee').textContent=money(t.delivery);$('cartDiscount').textContent='-'+money(t.discount);$('cartTotal').textContent=money(t.total);$('cartDiscountRow').classList.toggle('hidden',!t.discount);
 if(state.address)$('custAddress').value=state.address;
}
async function placeOrder(){
 if(!state.user||state.role!=='customer')return toast('سجّل الخروج من حساب الموظف أولاً.');
 if(!state.cart.length)return toast('السلة فارغة.');
 const name=$('custName').value.trim(),phone=$('custPhone').value.trim(),address=$('custAddress').value.trim();
 if(name.length<2||phone.replace(/\D/g,'').length<8||address.length<5)return toast('أكمل الاسم والهاتف والعنوان بشكل صحيح.');
 const payload={p_shop_id:state.cart[0].store_id,p_customer_name:name,p_customer_phone:phone,p_delivery_address:address,p_delivery_details:'',p_payment_method:'cash',p_notes:$('custNotes').value.trim(),p_items:state.cart.map(x=>({product_id:x.id,quantity:x.qty})),p_coupon_code:state.appliedCoupon?state.appliedCoupon.code:null};
 const b=document.querySelector('[onclick="placeOrder()"]');if(b)b.disabled=true;
 try{const r=await db.rpc('ws_place_order',payload);if(r.error)throw r.error;state.cart=[];state.appliedCoupon=null;saveCart();closeCart();$('custNotes').value='';await refreshOrders();renderCustomerOrders();toast('تم تسجيل الطلب بنجاح · '+r.data);switchTab('orders');}
 catch(e){errorToast('تعذر تسجيل الطلب',e);}finally{if(b)b.disabled=false;}
}
async function renderCustomerOrders(){
 const el=$('customerOrdersList');if(!el)return;
 try{await refreshOrders();}catch(e){el.innerHTML='<p class="text-sm text-rose-600">تعذر تحميل طلباتك الآن.</p>';return;}
 if(!state.orders.length){el.innerHTML='<div class="bg-white rounded-2xl border p-8 text-center text-slate-400 font-bold">لا توجد طلبات حتى الآن</div>';return;}
 let eventsByOrder={};
 try{
  const ids=state.orders.map(o=>o.id);
  const ev=await db.from('ws_order_events').select('order_id,old_status,new_status,note,created_at').in('order_id',ids).order('created_at',{ascending:true});
  if(ev.error)throw ev.error;
  for(const item of ev.data||[])(eventsByOrder[item.order_id]??=[]).push(item);
 }catch(e){console.warn('Order event history unavailable',e);}
 el.innerHTML=state.orders.map(o=>{
  const st=STATUS[o.status]||STATUS.pending,events=eventsByOrder[o.id]||[];
  const history=events.length?events.map((ev,i)=>'<div class="flex gap-3 relative"><div class="flex flex-col items-center"><span class="w-2.5 h-2.5 rounded-full '+(i===events.length-1?'bg-emerald-600':'bg-slate-300')+'"></span>'+(i<events.length-1?'<span class="w-px flex-1 min-h-5 bg-slate-200"></span>':'')+'</div><div class="pb-3 min-w-0"><b class="text-xs">'+esc((STATUS[ev.new_status]||['تم تحديث الطلب'])[0])+'</b><p class="text-[11px] text-slate-500">'+new Date(ev.created_at).toLocaleString('ar-EG')+(ev.note?' · '+esc(ev.note):'')+'</p></div></div>').join(''):'<p class="text-xs text-slate-500">سيظهر سجل حركة الطلب هنا عند تسجيل أول تحديث.</p>';
  return '<article class="bg-white rounded-2xl border p-4 shadow-sm space-y-3"><div class="flex justify-between gap-2"><b>طلب '+esc(o.order_number)+'</b><span class="text-xs font-bold px-2.5 py-1 rounded-full '+st[1]+'">'+st[0]+'</span></div><p class="text-xs text-slate-500">'+new Date(o.created_at).toLocaleString('ar-EG')+' · '+esc(o.delivery_address)+'</p><div class="text-xs bg-slate-50 rounded-xl p-3 space-y-1">'+(o.ws_order_items||[]).map(i=>'<div>'+i.quantity+' × '+esc(i.product_name)+' — '+money(i.unit_price*i.quantity)+'</div>').join('')+'</div><div class="border-t pt-3"><h3 class="text-xs font-extrabold mb-3">تتبع حالة الطلب</h3><div>'+history+'</div></div><div class="flex justify-between border-t pt-2"><span>الإجمالي</span><b class="text-emerald-700">'+money(o.total)+'</b></div></article>';
 }).join('');
}
async function loginRole(role){
 const isAdmin=role==='admin',prefix=isAdmin?'admin':role==='driver'?'courier':'merchant',email=$(prefix+'EmailInput').value.trim(),password=$(prefix+'PasswordInput').value;
 if(!email||!password)return toast('أدخل البريد الإلكتروني وكلمة المرور.');
 try{
  const old=await db.auth.getSession();if(old.data.session)await db.auth.signOut();
  const r=await db.auth.signInWithPassword({email,password});if(r.error)throw r.error;
  state.user=r.data.user;await loadRole();
  if(state.role!==role){await db.auth.signOut();await ensureSession();throw new Error('الحساب لا يحمل الصلاحية المطلوبة.');}
  await refreshCatalog();await refreshOrders();if(isAdmin)renderAdminView();else if(role==='driver')renderCourierView();else renderMerchantView();toast('تم تسجيل الدخول بنجاح.');
 }catch(e){errorToast('تعذر تسجيل الدخول',e);try{await ensureSession();}catch(x){console.error(x);}}
}
function loginAdmin(){return loginRole('admin');}
function loginCourier(){return loginRole('driver');}
function loginMerchant(){return loginRole('merchant');}
async function logoutStaff(){
 try{await db.auth.signOut();state.user=null;state.role='customer';state.profile=null;await ensureSession();await refreshData();switchTab('home');}
 catch(e){errorToast('تعذر تسجيل الخروج',e);}
}
function logoutAdmin(){return logoutStaff();}
function logoutCourier(){return logoutStaff();}
function switchAdminSubTab(s){
 if(s==='team')loadAdminTeam();if(s==='stores')loadAdminShops();
 document.querySelectorAll('.admin-sub').forEach(x=>x.classList.add('hidden'));if($('adminSub-'+s))$('adminSub-'+s).classList.remove('hidden');
 document.querySelectorAll('.admin-sub-btn').forEach(x=>x.className=x.dataset.sub===s?'admin-sub-btn px-3.5 py-1.5 rounded-lg text-sm font-bold bg-slate-900 text-white':'admin-sub-btn px-3.5 py-1.5 rounded-lg text-sm font-bold bg-white border');
}
async function renderAdminView(){
 const ok=state.role==='admin';$('adminLoginCard').classList.toggle('hidden',ok);$('adminDashboard').classList.toggle('hidden',!ok);if(!ok)return;
 try{
 await refreshOrders();const revenue=state.orders.filter(o=>o.status==='delivered').reduce((n,o)=>n+Number(o.total||0),0),pending=state.orders.filter(o=>o.status==='pending').length;
 const delivered=state.orders.filter(o=>o.status==='delivered').length,preparing=state.orders.filter(o=>['accepted','preparing','ready'].includes(o.status)).length,onWay=state.orders.filter(o=>o.status==='on_the_way').length,lowStock=state.products.filter(p=>Number(p.stock_quantity)<=5).length;
 $('backendModeBadge').textContent='● متصل بقاعدة بيانات Supabase';$('backendModeBadge').className='text-xs font-bold text-emerald-700';if($('backendModeBadgeSettings'))$('backendModeBadgeSettings').textContent='● الاتصال المركزي جاهز';
 $('adminStats').innerHTML=[['إجمالي الطلبات',state.orders.length,'text-slate-900'],['طلبات جديدة',pending,'text-amber-600'],['قيد التنفيذ',preparing,'text-blue-600'],['في الطريق',onWay,'text-violet-600'],['تم التوصيل',delivered,'text-emerald-600'],['إجمالي المبيعات',money(revenue),'text-emerald-700'],['المتاجر',state.stores.length,'text-slate-900'],['منتجات منخفضة المخزون',lowStock,'text-rose-600']].map(x=>'<div class="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm min-w-0"><div class="text-xs text-slate-500">'+x[0]+'</div><div class="font-extrabold text-xl mt-1 '+x[2]+'">'+x[1]+'</div></div>').join('');
 const outOfStock=state.products.filter(p=>Number(p.stock_quantity)===0).length,lowItems=state.products.filter(p=>Number(p.stock_quantity)<=5).sort((a,b)=>a.stock_quantity-b.stock_quantity),activeStores=state.stores.filter(s=>s.status==='approved'&&s.is_open).length,productCount=state.products.length,completion=state.orders.length?Math.round(delivered/state.orders.length*100):0;
 const drivers=state.staff.filter(x=>x.role==='driver'),storeSales=state.stores.map(s=>{const orders=state.orders.filter(o=>o.shop_id===s.id&&o.status==='delivered'),sales=orders.reduce((n,o)=>n+Number(o.total||0),0);return {shop:s,orders:orders.length,sales};}).sort((a,b)=>b.sales-a.sales);
 const liveOrders=state.orders.filter(o=>!['delivered','cancelled'].includes(o.status)).slice(0,8);
 const driverRows=drivers.map(d=>{const assigned=state.orders.filter(o=>o.courier_id===d.id),active=assigned.filter(o=>['ready','on_the_way'].includes(o.status)).length,done=assigned.filter(o=>o.status==='delivered').length;return {driver:d,assigned:assigned.length,active,done};}).sort((a,b)=>b.active-a.active);
 const panel=(title,body,extra='')=>'<section class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"><div class="flex items-center justify-between gap-2"><h3 class="font-extrabold text-sm">'+title+'</h3>'+extra+'</div>'+body+'</section>';
 const liveHtml=liveOrders.map(o=>'<div class="flex flex-wrap items-center justify-between gap-2 border-b last:border-0 py-2"><div class="min-w-0"><b class="text-xs">#'+esc(o.order_number)+'</b><div class="text-xs text-slate-500">'+esc(o.customer_name)+' · '+esc(o.sh_shops?.name||'متجر')+'</div></div><div class="flex items-center gap-2"><span class="text-[11px] rounded-full px-2 py-1 '+(STATUS[o.status]?.[1]||'bg-slate-100')+'">'+(STATUS[o.status]?.[0]||o.status)+'</span><b class="text-xs text-emerald-700">'+money(o.total)+'</b></div></div>').join('')||'<p class="text-xs text-slate-500">لا توجد طلبات نشطة حالياً.</p>';
 const salesHtml=storeSales.map(x=>'<div class="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b last:border-0 py-2"><div class="min-w-0"><b class="text-xs block truncate">'+esc(x.shop.name)+'</b><span class="text-[11px] text-slate-500">'+x.orders+' طلب</span></div><b class="text-xs text-emerald-700">'+money(x.sales)+'</b><span class="text-[11px] '+(x.shop.status==='approved'?'text-emerald-700':'text-amber-700')+'">'+(x.shop.status==='approved'?'معتمد':'معلق')+'</span></div>').join('')||'<p class="text-xs text-slate-500">لا توجد متاجر مسجلة.</p>';
 const driversHtml=driverRows.map(x=>'<div class="flex items-center justify-between gap-2 border-b last:border-0 py-2"><div class="min-w-0"><b class="text-xs">'+esc(x.driver.full_name||'مندوب')+'</b><div class="text-[11px] text-slate-500">'+x.assigned+' مسند · '+x.done+' مكتمل</div></div><span class="text-xs rounded-full px-2 py-1 '+(x.active?'bg-amber-100 text-amber-800':'bg-slate-100 text-slate-600')+'">'+x.active+' نشط</span></div>').join('')||'<p class="text-xs text-slate-500">لا توجد حسابات مندوبين حتى الآن.</p>';
 const stockHtml=lowItems.slice(0,10).map(p=>'<div class="flex items-center justify-between gap-2 border-b last:border-0 py-2"><div class="min-w-0"><b class="text-xs block truncate">'+esc(p.name)+'</b><span class="text-[11px] text-slate-500">'+esc(state.stores.find(s=>s.id===p.shop_id)?.name||'متجر')+'</span></div><span class="text-xs font-extrabold '+(p.stock_quantity===0?'text-rose-600':'text-amber-700')+'">'+(p.stock_quantity===0?'نافد':'متبقي '+p.stock_quantity)+'</span></div>').join('')||'<p class="text-xs text-emerald-700">لا توجد منتجات منخفضة المخزون.</p>';
 $('adminInsights').innerHTML='<div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><div class="ws-insight"><div class="ws-insight-label">المتاجر المفتوحة والمعتمدة</div><div class="ws-insight-value">'+activeStores+' / '+state.stores.length+'</div><div class="ws-progress"><span style="width:'+(state.stores.length?Math.round(activeStores/state.stores.length*100):0)+'%"></span></div></div><div class="ws-insight"><div class="ws-insight-label">المنتجات المتاحة</div><div class="ws-insight-value">'+(productCount-outOfStock)+' / '+productCount+'</div><div class="ws-progress"><span style="width:'+(productCount?Math.round((productCount-outOfStock)/productCount*100):0)+'%"></span></div></div><div class="ws-insight"><div class="ws-insight-label">معدل إتمام الطلبات</div><div class="ws-insight-value">'+completion+'%</div><div class="ws-progress"><span style="width:'+completion+'%"></span></div></div></div><div class="grid grid-cols-1 lg:grid-cols-2 gap-4">'+panel('الطلبات النشطة لحظياً',liveHtml,'<span class="text-[11px] text-emerald-700">تحديث مباشر</span>')+panel('المبيعات المكتملة حسب المتجر',salesHtml)+panel('متابعة المندوبين',driversHtml)+panel('تنبيهات المخزون · '+lowItems.length+' منتج',stockHtml)+'</div>';

 renderAdminOrders();
 $('newProdStore').innerHTML=state.stores.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join('');if($('bulkProdStore'))$('bulkProdStore').innerHTML=$('newProdStore').innerHTML;
 $('adminProductsList').innerHTML=state.products.map(p=>'<div class="bg-white border rounded-xl p-3 space-y-2">'+(p.image_url?'<img src="'+esc(p.image_url)+'" class="w-full h-28 object-cover rounded-lg" alt="">':'')+'<b class="text-sm">'+esc(p.name)+'</b><div class="grid grid-cols-2 gap-2"><label class="text-xs">السعر<input id="inv-price-'+p.id+'" type="number" min="0" step="0.01" value="'+p.price+'" class="w-full border rounded-lg p-2 mt-1"></label><label class="text-xs">الكمية<input id="inv-qty-'+p.id+'" type="number" min="0" step="1" value="'+p.stock_quantity+'" class="w-full border rounded-lg p-2 mt-1"></label></div><input id="inv-image-'+p.id+'" type="url" value="'+esc(p.image_url||'')+'" placeholder="رابط الصورة" class="w-full border rounded-lg p-2 text-xs"><p class="text-xs '+(p.stock_quantity>0?'text-emerald-700':'text-rose-600')+'">'+(p.stock_quantity>0?'متاح في المخزون':'نفد المخزون')+'</p><button onclick="updateProductInventory(\''+p.id+'\')" class="bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-lg">حفظ تعديل المخزون والسعر</button></div>').join('')||'<p class="text-xs text-slate-500">لا توجد منتجات مسجلة بعد.</p>';
 $('newStoreMerchant').innerHTML='<option value="">بدون تاجر محدد</option>'+state.merchants.map(m=>'<option value="'+m.id+'">'+esc(m.full_name||'حساب تاجر')+'</option>').join('');
 renderAdminShops();renderAdminTeam();
 $('adminCouponsList').innerHTML=state.coupons.map(c=>'<div class="bg-white border rounded-xl p-3 flex justify-between"><div><b>'+esc(c.code)+'</b> · '+esc(c.discount_type)+' · '+money(c.discount_value)+'</div><button onclick="deleteCoupon(\''+c.id+'\')" class="text-xs text-rose-600 font-bold">حذف</button></div>').join('')||'<p class="text-sm text-slate-500">لا توجد كوبونات.</p>';
 }catch(e){errorToast('تعذر تحميل لوحة الإدارة',e);}
}
function renderAdminOrders(){
 const host=$('adminSub-orders');if(!host)return;
 const q=($('adminOrderSearch')?.value||'').trim().toLowerCase(),status=$('adminOrderStatus')?.value||'';
 const rows=state.orders.filter(o=>{
  const hay=[o.order_number,o.customer_name,o.customer_phone,o.sh_shops?.name].join(' ').toLowerCase();
  return (!q||hay.includes(q))&&(!status||o.status===status);
 });
 host.innerHTML=rows.map(o=>{const driverOptions='<option value="">بدون مندوب</option>'+state.staff.filter(x=>x.role==='driver').map(d=>'<option value="'+d.id+'" '+(o.courier_id===d.id?'selected':'')+'>'+esc(d.full_name||'مندوب')+'</option>').join('');return '<article class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"><div class="flex flex-wrap items-center justify-between gap-2"><div><b class="text-sm">طلب '+esc(o.order_number)+'</b><div class="text-xs text-slate-500 mt-1">'+esc(o.sh_shops?.name||'متجر')+' · '+new Date(o.created_at).toLocaleString('ar-EG')+'</div></div><div class="flex items-center gap-2"><b class="text-emerald-700">'+money(o.total)+'</b><select onchange="updateOrderStatus(&quot;'+o.id+'&quot;,this.value)" class="text-xs border rounded-lg px-2 py-2">'+Object.keys(STATUS).map(k=>'<option value="'+k+'" '+(o.status===k?'selected':'')+'>'+STATUS[k][0]+'</option>').join('')+'</select></div></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-3"><div>👤 '+esc(o.customer_name)+'</div><div>📞 '+esc(o.customer_phone)+'</div><div class="sm:col-span-2">📍 '+esc(o.delivery_address)+'</div></div><div class="text-xs space-y-1">'+(o.ws_order_items||[]).map(i=>'<div class="flex justify-between gap-2"><span>'+i.quantity+' × '+esc(i.product_name)+'</span><b>'+money(i.unit_price*i.quantity)+'</b></div>').join('')+'</div><div class="flex gap-2"><select id="order-driver-'+o.id+'" class="flex-1 border rounded-lg px-3 py-2 text-xs">'+driverOptions+'</select><button onclick="assignCourier(&quot;'+o.id+'&quot;)" class="bg-slate-900 text-white rounded-lg px-3 py-2 text-xs font-bold">إسناد المندوب</button></div></article>';}).join('')||'<div class="bg-white border rounded-2xl p-6 text-center text-sm text-slate-500">'+(state.orders.length?'لا توجد طلبات تطابق البحث أو الفلتر.':'لا توجد طلبات مسجلة حتى الآن.')+'</div>'
}
async function loadAdminTeam(){
 if(state.role!=='admin')return;
 try{const r=await db.functions.invoke('wasly-admin-invite',{body:{action:'list'}});if(r.error)throw r.error;if(r.data?.error)throw new Error(r.data.error);state.staff=r.data.users||[];state.merchants=state.staff.filter(x=>x.role==='merchant');renderAdminTeam();$('newStoreMerchant').innerHTML='<option value="">بدون تاجر محدد</option>'+state.merchants.map(m=>'<option value="'+m.id+'">'+esc(m.full_name||'حساب تاجر')+'</option>').join('');}
 catch(e){errorToast('تعذر تحميل حسابات الفريق',e);}
}
function renderAdminTeam(){
 const host=$('adminTeamList');if(!host)return;
 host.innerHTML=state.staff.map(u=>'<div class="border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3"><div class="min-w-0"><b class="text-sm">'+esc(u.full_name||'بدون اسم')+'</b><div class="text-[11px] text-slate-500 break-all">'+esc(u.email||u.id)+'</div><div class="text-[11px] text-slate-500">'+new Date(u.created_at).toLocaleDateString('ar-EG')+'</div></div><div class="flex items-center gap-2"><select id="staff-role-'+u.id+'" class="border rounded-lg px-2 py-2 text-xs"><option value="merchant" '+(u.role==='merchant'?'selected':'')+'>تاجر</option><option value="driver" '+(u.role==='driver'?'selected':'')+'>مندوب</option><option value="admin" '+(u.role==='admin'?'selected':'')+' disabled>مدير</option></select><button onclick="saveStaffRole(&quot;'+u.id+'&quot;)" class="bg-slate-900 text-white rounded-lg px-3 py-2 text-xs font-bold">حفظ الدور</button></div></div>').join('')||'<p class="text-sm text-slate-500">لا توجد حسابات تجار أو مندوبين حتى الآن.</p>';
}
async function saveStaffRole(id){
 if(state.role!=='admin')return toast('غير مصرح.');
 const role=$('staff-role-'+id)?.value;if(!['merchant','driver'].includes(role))return toast('الدور غير صالح.');
 const r=await db.from('sh_profiles').update({role}).eq('id',id).in('role',['merchant','driver']);if(r.error)return errorToast('تعذر تحديث الصلاحية',r.error);
 await loadAdminTeam();await refreshCatalog();toast('تم تحديث دور الحساب.');
}
async function inviteStaff(){
 if(state.role!=='admin')return toast('غير مصرح.');
 const full_name=$('staffInviteName').value.trim(),email=$('staffInviteEmail').value.trim(),role=$('staffInviteRole').value;
 if(full_name.length<2||!email.includes('@'))return toast('أدخل الاسم والبريد الإلكتروني بشكل صحيح.');
 try{const r=await db.functions.invoke('wasly-admin-invite',{body:{full_name,email,role}});if(r.error)throw r.error;if(r.data?.error)throw new Error(r.data.error);
 $('staffInviteName').value='';$('staffInviteEmail').value='';await loadAdminTeam();toast('تم إرسال دعوة تفعيل الحساب بنجاح.');}
 catch(e){errorToast('تعذر إرسال الدعوة',e);}
}
function renderAdminShops(){
 const host=$('adminShopsList');if(!host)return;
 const pendingCount=state.stores.filter(shop=>shop.status!=='approved').length;const ordered=[...state.stores].sort((a,b)=>(a.status==='approved'?1:0)-(b.status==='approved'?1:0));host.innerHTML='<div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900">قائمة مراجعة المتاجر · '+pendingCount+' متجر بانتظار الاعتماد · لا يظهر أي متجر للعملاء قبل الاعتماد وفتحه.</div>'+ordered.map(shop=>'<article class="border rounded-xl p-3 space-y-2"><div class="flex flex-wrap justify-between gap-2"><div><b class="text-sm">'+esc(shop.name)+'</b><div class="text-xs text-slate-500">'+esc(shop.category)+' · '+esc(shop.phone||'بدون هاتف')+'</div><div class="text-xs '+(shop.status==='approved'?'text-emerald-700':'text-amber-700')+'">'+(shop.status==='approved'?'معتمد':'بانتظار الاعتماد')+' · '+(shop.is_open?'مفتوح':'مغلق')+'</div></div><div class="flex flex-wrap gap-2">'+(shop.status!=='approved'?'<button onclick="setShopStatus(&quot;'+shop.id+'&quot;,&quot;approved&quot;)" class="bg-emerald-600 text-white text-xs rounded-lg px-3 py-2">اعتماد المتجر</button>':'<button onclick="setShopStatus(&quot;'+shop.id+'&quot;,&quot;pending&quot;)" class="bg-amber-50 text-amber-700 text-xs rounded-lg px-3 py-2">إيقاف الاعتماد</button>')+'<button onclick="toggleShopOpen(&quot;'+shop.id+'&quot;,'+(!shop.is_open)+')" class="bg-slate-100 text-xs rounded-lg px-3 py-2">'+(shop.is_open?'إغلاق المتجر':'فتح المتجر')+'</button></div></div><div class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2"><select id="shop-merchant-'+shop.id+'" class="border rounded-lg px-3 py-2 text-xs"><option value="">بدون تاجر</option>'+state.merchants.map(m=>'<option value="'+m.id+'" '+(shop.merchant_id===m.id?'selected':'')+'>'+esc(m.full_name||'تاجر')+'</option>').join('')+'</select><button onclick="assignShopMerchant(&quot;'+shop.id+'&quot;)" class="bg-slate-900 text-white rounded-lg px-3 py-2 text-xs">إسناد التاجر</button></div></article>').join('')||'<p class="text-sm text-slate-500">لا توجد متاجر مسجلة. أضف متجرًا أو استعد بيانات المتاجر الأصلية.</p>';
}
async function loadAdminShops(){if(state.role!=='admin')return;try{await refreshCatalog();renderAdminShops();}catch(e){errorToast('تعذر تحميل المتاجر',e);}}
async function setShopStatus(id,status){if(state.role!=='admin'||!['approved','pending'].includes(status))return;const r=await db.from('sh_shops').update({status}).eq('id',id);if(r.error)return errorToast('تعذر تحديث اعتماد المتجر',r.error);await refreshCatalog();renderAdminShops();toast('تم تحديث حالة المتجر.');}
async function toggleShopOpen(id,is_open){if(state.role!=='admin')return;const r=await db.from('sh_shops').update({is_open}).eq('id',id);if(r.error)return errorToast('تعذر تحديث حالة المتجر',r.error);await refreshCatalog();renderAdminShops();toast(is_open?'تم فتح المتجر':'تم إغلاق المتجر');}
async function assignShopMerchant(id){if(state.role!=='admin')return;const merchant_id=$('shop-merchant-'+id).value||null;const r=await db.from('sh_shops').update({merchant_id}).eq('id',id);if(r.error)return errorToast('تعذر إسناد المتجر',r.error);await refreshCatalog();renderAdminShops();toast('تم تحديث التاجر المسؤول عن المتجر.');}
async function renderCourierView(){
 const ok=state.role==='driver';$('courierLoginCard').classList.toggle('hidden',ok);$('courierDashboard').classList.toggle('hidden',!ok);if(!ok)return;
 try{
 await refreshOrders();const done=state.orders.filter(o=>o.status==='delivered'),earn=done.reduce((n,o)=>n+Number(o.delivery_fee||0),0);
 $('courierStats').innerHTML='<div class="bg-white border rounded-xl p-3 text-center"><div class="text-xs">الطلبات</div><b>'+state.orders.length+'</b></div><div class="bg-white border rounded-xl p-3 text-center"><div class="text-xs">تم التوصيل</div><b>'+done.length+'</b></div><div class="bg-white border rounded-xl p-3 text-center"><div class="text-xs">رسوم التوصيل</div><b>'+money(earn)+'</b></div>';
 $('courierOrdersList').innerHTML=state.orders.map(o=>'<article class="bg-white border rounded-2xl p-4 space-y-3"><div class="flex justify-between gap-2"><b>'+esc(o.order_number)+' · '+esc(o.customer_name)+'</b><span class="text-xs font-bold">'+(STATUS[o.status]?.[0]||o.status)+'</span></div><div class="rounded-xl bg-slate-50 p-3 space-y-2"><p class="text-xs">📍 '+esc(o.delivery_address)+'</p><div class="flex flex-wrap gap-2"><a href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(o.delivery_address||'')+'" target="_blank" rel="noopener" class="text-xs font-bold text-blue-700 underline">فتح العنوان على الخريطة</a><a href="tel:'+esc(String(o.customer_phone||'').replace(/[^+0-9]/g,''))+'" class="text-xs font-bold text-emerald-700 underline">اتصال بالعميل</a></div></div><div class="text-xs space-y-1">'+(o.ws_order_items||[]).map(i=>'<p>'+Number(i.quantity)+' × '+esc(i.product_name)+'</p>').join('')+'</div><div class="flex justify-between border-t pt-2 text-sm"><span>إجمالي الطلب</span><b>'+money(o.total)+'</b></div><div class="flex gap-2">'+(o.status==='ready'?'<button onclick="updateOrderStatus(&quot;'+o.id+'&quot;,&quot;on_the_way&quot;)" class="bg-purple-600 text-white text-xs px-3 py-2 rounded-lg">استلام الطلب وبدء التوصيل</button>':'')+(o.status==='on_the_way'?'<button onclick="updateOrderStatus(&quot;'+o.id+'&quot;,&quot;delivered&quot;)" class="bg-emerald-600 text-white text-xs px-3 py-2 rounded-lg">تأكيد إتمام التوصيل</button>':'')+'</div></article>').join('')||'<p class="text-sm text-slate-500">لا توجد طلبات مسندة إليك.</p>';
 }catch(e){errorToast('تعذر تحميل طلبات المندوب',e);}
}
async function assignCourier(id){if(state.role!=='admin')return toast('صلاحية الإدارة مطلوبة.');const courier_id=$('order-driver-'+id)?.value||null;const order=state.orders.find(o=>o.id===id);if(!order)return;try{const u=await db.from('ws_orders').update({courier_id,updated_at:new Date().toISOString()}).eq('id',id);if(u.error)throw u.error;const ev=await db.from('ws_order_events').insert({order_id:id,actor_id:state.user.id,old_status:order.status,new_status:order.status,note:courier_id?'تم إسناد الطلب إلى مندوب':'تم إلغاء إسناد المندوب'});if(ev.error)throw ev.error;await refreshOrders();renderAdminView();toast(courier_id?'تم إسناد الطلب للمندوب وتسجيل الحركة.':'تم إلغاء إسناد المندوب.');}catch(e){errorToast('تعذر إسناد المندوب',e);}}
async function updateOrderStatus(id,status){
 try{
 const current=state.orders.find(o=>o.id===id);if(!current)return;
 const u=await db.from('ws_orders').update({status:status,updated_at:new Date().toISOString()}).eq('id',id);if(u.error)throw u.error;
 const ev=await db.from('ws_order_events').insert({order_id:id,actor_id:state.user.id,old_status:current.status,new_status:status,note:'تحديث حالة الطلب'});if(ev.error)throw ev.error;
 await refreshOrders();if(state.role==='admin')renderAdminView();if(state.role==='driver')renderCourierView();if(state.role==='merchant')renderMerchantView();toast('تم تحديث الحالة وتسجيل الحركة.');
 }catch(e){errorToast('رفض الخادم تحديث الحالة',e);}
}
async function addStore(){
 if(state.role!=='admin')return toast('صلاحية الإدارة مطلوبة.');
 const name=$('newStoreName').value.trim(),phone=$('newStorePhone').value.trim(),address=$('newStoreAddress').value.trim(),category=$('newStoreCat').value,fee=Number($('newStoreFee').value||0);
 if(name.length<2||phone.replace(/\D/g,'').length<8||address.length<5||fee<0)return toast('أكمل اسم المتجر والهاتف والعنوان ورسوم التوصيل.');
 const r=await db.from('sh_shops').insert({name:name,phone:phone,address:address,category:category,delivery_fee:fee,status:'pending',is_open:false,created_by:state.user.id}).select('id').single();if(r.error)return errorToast('تعذر إضافة المتجر',r.error);
 const merchantId=$('newStoreMerchant').value;if(merchantId){const own=await db.from('sh_shops').update({merchant_id:merchantId}).eq('id',r.data.id);if(own.error)return errorToast('تم إنشاء المتجر لكن تعذر إسناده للتاجر',own.error);}
 $('newStoreName').value='';$('newStorePhone').value='';$('newStoreAddress').value='';$('newStoreMerchant').value='';await refreshCatalog();renderAdminView();toast('تم إضافة المتجر وإسناده بنجاح.');
}
async function uploadProductImage(shopId,file){
 if(!file)return null;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw new Error('الصورة يجب أن تكون JPG أو PNG أو WebP وبحجم لا يتجاوز 5 ميجابايت.');
 const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
 const path=shopId+'/'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.'+ext;
 const up=await db.storage.from('wasly-products').upload(path,file,{contentType:file.type,upsert:false});
 if(up.error)throw up.error;
 return db.storage.from('wasly-products').getPublicUrl(path).data.publicUrl;
}
async function addProduct(){
 if(!['admin','merchant'].includes(state.role))return toast('تسجيل الدخول كتاجر أو مدير مطلوب.');
 const merchant=state.role==='merchant',shop=merchant?$('merchantProdStore').value:$('newProdStore').value,name=$(merchant?'merchantProdName':'newProdName').value.trim(),price=Number($(merchant?'merchantProdPrice':'newProdPrice').value),qty=Number($(merchant?'merchantProdQty':'newProdQty').value||0),imageUrl=$(merchant?'merchantProdImage':'newProdImage').value.trim(),imageFile=$(merchant?'merchantProdImageFile':'newProdImageFile')?.files?.[0],description=$(merchant?'merchantProdDesc':'newProdDesc').value.trim();
 if(!shop||name.length<2||!Number.isFinite(price)||price<=0||!Number.isInteger(qty)||qty<0)return toast('تحقق من المتجر والاسم والسعر والكمية.');
 if(imageUrl&&!/^https?:\/\//i.test(imageUrl))return toast('رابط الصورة يجب أن يبدأ بـ https:// أو http://');
 let finalImageUrl=imageUrl||null;try{if(imageFile)finalImageUrl=await uploadProductImage(shop,imageFile);}catch(e){return errorToast('تعذر رفع صورة المنتج',e);}
 const r=await db.from('ws_products').insert({shop_id:shop,name,price,description,image_url:finalImageUrl,stock_quantity:qty,is_available:qty>0});if(r.error)return errorToast('تعذر إضافة المنتج',r.error);
 const ids=merchant?['merchantProdName','merchantProdPrice','merchantProdQty','merchantProdImage','merchantProdDesc']:['newProdName','newProdPrice','newProdQty','newProdImage','newProdDesc'];ids.forEach(id=>$(id).value='');const file=$(merchant?'merchantProdImageFile':'newProdImageFile');if(file)file.value='';$(merchant?'merchantProdQty':'newProdQty').value='0';await refreshCatalog();if(merchant)renderMerchantView();else renderAdminView();toast('تم حفظ المنتج وبيانات مخزونه.');
}
async function updateProductInventory(id){
 if(!['admin','merchant'].includes(state.role))return toast('صلاحية الإدارة أو التاجر مطلوبة.');
 const price=Number($('inv-price-'+id).value),qty=Number($('inv-qty-'+id).value),image_url=$('inv-image-'+id).value.trim();
 if(!Number.isFinite(price)||price<=0||!Number.isInteger(qty)||qty<0||(image_url&&!/^https?:\/\//i.test(image_url)))return toast('تحقق من السعر والكمية ورابط الصورة.');
 let query=db.from('ws_products').update({price,stock_quantity:qty,is_available:qty>0,image_url:image_url||null,updated_at:new Date().toISOString()}).eq('id',id);if(state.role==='merchant')query=query.in('shop_id',state.stores.map(x=>x.id));const r=await query;
 if(r.error)return errorToast('تعذر تحديث بيانات المنتج',r.error);
 await refreshCatalog();if(state.role==='admin')renderAdminView();else renderMerchantView();toast('تم تحديث السعر والمخزون وحالة التوفر.');
}
async function bulkAddProducts(){
 if(state.role!=='admin')return toast('صلاحية الإدارة مطلوبة.');
 const shop=$('bulkProdStore').value,lines=$('bulkProductsInput').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(!shop||!lines.length)return toast('اختر المتجر وأدخل صفًا واحدًا على الأقل.');
 const rows=lines.map((line,i)=>{const [name,price,qty,image_url,description]=line.split('|').map(x=>x.trim());return {line:i+1,shop_id:shop,name,price:Number(price),stock_quantity:Number(qty),image_url:image_url||null,description:description||'',is_available:Number(qty)>0};});
 const bad=rows.filter(x=>!x.name||x.name.length<2||!Number.isFinite(x.price)||x.price<=0||!Number.isInteger(x.stock_quantity)||x.stock_quantity<0||(x.image_url&&!/^https?:\/\//i.test(x.image_url)));
 if(bad.length)return toast('راجع الصفوف: '+bad.map(x=>x.line).join(', '));
 const r=await db.from('ws_products').insert(rows.map(({line,...x})=>x));if(r.error)return errorToast('تعذر استيراد المنتجات',r.error);
 $('bulkProductsInput').value='';$('bulkProductsResult').textContent='تم استيراد '+rows.length+' منتج بنجاح.';await refreshCatalog();renderAdminView();toast('تم استيراد المنتجات وتحديث المخزون.');
}
async function addCoupon(){
 if(state.role!=='admin')return toast('صلاحية الإدارة مطلوبة.');
 const code=$('newCouponCode').value.trim().toUpperCase(),type=$('newCouponType').value,value=Number($('newCouponVal').value||0);
 if(code.length<3||value<0)return toast('تحقق من كود الخصم وقيمته.');
 const r=await db.from('ws_coupons').insert({code:code,discount_type:type,discount_value:value,active:true});if(r.error)return errorToast('تعذر إضافة الكوبون',r.error);
 $('newCouponCode').value='';await refreshCatalog();renderAdminView();toast('تم حفظ الكوبون.');
}
async function deleteCoupon(id){
 if(state.role!=='admin')return toast('صلاحية الإدارة مطلوبة.');
 const r=await db.from('ws_coupons').delete().eq('id',id);if(r.error)return errorToast('تعذر حذف الكوبون',r.error);
 await refreshCatalog();renderAdminView();toast('تم حذف الكوبون.');
}
async function renderMerchantView(){
 if(state.role!=='merchant')return;
 const login=$('merchantLoginCard'),dash=$('merchantDashboard');
 if(!login||!dash)return;
 login.classList.add('hidden');dash.classList.remove('hidden');
 try{
  const shopRes=await db.from('sh_shops').select('*').eq('merchant_id',state.user.id).order('created_at',{ascending:false});
  if(shopRes.error)throw shopRes.error;
  state.stores=shopRes.data||[];
  const ids=state.stores.map(s=>s.id);
  if(ids.length){
   const pr=await db.from('ws_products').select('*').in('shop_id',ids).order('created_at',{ascending:false});
   if(pr.error)throw pr.error;
   state.products=(pr.data||[]).map(p=>({...p,store_id:p.shop_id,price:Number(p.price),stock_quantity:Number(p.stock_quantity||0)}));
  }else state.products=[];
  await refreshOrders();
  $('merchantProdStore').innerHTML=state.stores.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('');
  $('merchantStats').innerHTML=[['المتاجر',state.stores.length],['المنتجات',state.products.length],['طلبات جديدة',state.orders.filter(o=>o.status==='pending').length],['مكتملة',state.orders.filter(o=>o.status==='delivered').length]].map(x=>'<div class="bg-white border rounded-xl p-3"><div class="text-xs text-slate-500">'+x[0]+'</div><b class="text-xl">'+x[1]+'</b></div>').join('');
  $('merchantProducts').innerHTML=state.products.map(p=>'<div class="bg-white border rounded-xl p-3 space-y-2"><b>'+esc(p.name)+'</b><p class="text-xs text-slate-500">المخزون: '+p.stock_quantity+'</p><div class="grid grid-cols-3 gap-2"><input id="inv-price-'+p.id+'" type="number" value="'+p.price+'" aria-label="السعر"><input id="inv-qty-'+p.id+'" type="number" value="'+p.stock_quantity+'" aria-label="الكمية"><input id="inv-image-'+p.id+'" value="'+esc(p.image_url||'')+'" placeholder="رابط الصورة"></div><button onclick="updateProductInventory(\''+p.id+'\')" class="bg-teal-700 text-white rounded-lg px-3 py-2 text-xs">حفظ التعديلات</button></div>').join('')||'<p class="text-sm text-slate-500">لا توجد منتجات بعد.</p>';
  $('merchantOrders').innerHTML=state.orders.map(o=>'<article class="bg-white border rounded-xl p-3 space-y-3"><div class="flex justify-between gap-2"><b>طلب '+esc(o.order_number)+'</b><span class="text-xs font-bold">'+(STATUS[o.status]?.[0]||o.status)+'</span></div><p class="text-xs">'+esc(o.customer_name)+' · <a class="text-emerald-700 underline" href="tel:'+esc(String(o.customer_phone||'').replace(/[^+0-9]/g,''))+'">'+esc(o.customer_phone)+'</a></p><p class="text-xs">'+esc(o.delivery_address)+'</p><div class="rounded-xl bg-slate-50 p-3 text-xs space-y-1">'+(o.ws_order_items||[]).map(i=>'<p>'+Number(i.quantity)+' × '+esc(i.product_name)+' — '+money(Number(i.unit_price)*Number(i.quantity))+'</p>').join('')+'</div><div class="flex justify-between border-t pt-2"><span class="text-sm">إجمالي الطلب</span><b>'+money(o.total)+'</b></div><div class="flex gap-2 flex-wrap">'+(o.status==='pending'?'<button onclick="updateOrderStatus(&quot;'+o.id+'&quot;,&quot;accepted&quot;)" class="bg-emerald-600 text-white px-3 py-2 rounded-lg text-xs">قبول الطلب</button>':'')+(o.status==='accepted'?'<button onclick="updateOrderStatus(&quot;'+o.id+'&quot;,&quot;preparing&quot;)" class="bg-blue-600 text-white px-3 py-2 rounded-lg text-xs">بدء التجهيز</button>':'')+(o.status==='preparing'?'<button onclick="updateOrderStatus(&quot;'+o.id+'&quot;,&quot;ready&quot;)" class="bg-cyan-700 text-white px-3 py-2 rounded-lg text-xs">جاهز لاستلام المندوب</button>':'')+'</div></article>').join('')||'<p class="text-sm text-slate-500">لا توجد طلبات حتى الآن.</p>';
 }catch(e){errorToast('تعذر تحميل لوحة التاجر',e);}
}
function exportOrdersCSV(){
 if(state.role!=='admin'||!state.orders.length)return toast('لا توجد طلبات متاحة للتصدير.');
 const rows=[['رقم الطلب','العميل','الهاتف','العنوان','الإجمالي','الحالة','التاريخ'],...state.orders.map(o=>[o.order_number,o.customer_name,o.customer_phone,o.delivery_address,o.total,STATUS[o.status]?.[0]||o.status,o.created_at])];
 const csv='\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='wasly-orders.csv';a.click();URL.revokeObjectURL(url);
}
function editDeliveryAddress(){const next=prompt('أدخل عنوان التوصيل:',state.address);if(next&&next.trim()){state.address=next.trim();$('headerAddress').textContent=state.address;$('custAddress').value=state.address;saveCart();}}
function handlePrescriptionUpload(){toast('رفع الروشتة سيتاح بعد تجهيز مساحة التخزين الآمنة. لم يتم حفظ الملف محليًا.');}
function copyCoupon(code){navigator.clipboard?.writeText(code);toast('تم نسخ الكود '+code);}
Object.assign(window,{switchTab,renderHome,setCategory,openStore,addToCart,changeQty,openCart,closeCart,applyCoupon,placeOrder,loginAdmin,loginCourier,loginMerchant,logoutAdmin,logoutCourier,switchAdminSubTab,renderAdminOrders,assignCourier,loadAdminTeam,inviteStaff,saveStaffRole,renderAdminShops,loadAdminShops,setShopStatus,toggleShopOpen,assignShopMerchant,updateOrderStatus,addStore,addProduct,updateProductInventory,bulkAddProducts,addCoupon,deleteCoupon,exportOrdersCSV,editDeliveryAddress,handlePrescriptionUpload,copyCoupon,refreshData});
db.auth.onAuthStateChange(async(_event,session)=>{if(session?.user){state.user=session.user;try{await loadRole();}catch(e){console.error(e);}}});
(async()=>{
 try{await ensureSession();await refreshCatalog();await refreshOrders();subscribeRealtime();if(state.address){$('headerAddress').textContent=state.address;$('custAddress').value=state.address;}updateCartBadge();switchTab('home');}
 catch(e){errorToast('تعذر تشغيل وصلّي',e);$('storesGrid').innerHTML='<div class="bg-white border rounded-xl p-5 text-center text-rose-600">تعذر الاتصال بالخادم. تأكد من تفعيل تسجيل دخول العميل المجهول في إعدادات Supabase.</div>';}
})();
})();