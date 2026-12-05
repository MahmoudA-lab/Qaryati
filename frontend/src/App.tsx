import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError, query, type Village } from './api'

type User = {id:string;email:string;role:string}
type Toast = {kind:'ok'|'error';text:string}
const statusText:Record<string,string>={DRAFT:'مسودة',PUBLISHED:'منشورة',VERIFIED:'موثّقة',ARCHIVED:'مؤرشفة'}
const resourceLabels:Record<string,string>={names:'الأسماء البديلة',populations:'السكان',events:'الأحداث التاريخية',landmarks:'المعالم',economy:'الاقتصاد',facilities:'المرافق'}
const governorates=['القدس','رام الله والبيرة','بيت لحم','الخليل','نابلس','جنين','طوباس','طولكرم','قلقيلية','سلفيت','أريحا والأغوار','شمال غزة','غزة','دير البلح','خان يونس','رفح']

function App(){
 const [token,setToken]=useState<string|null>(()=>localStorage.getItem('qaryati_token'))
 const [user,setUser]=useState<User|null>(null)
 const [view,setView]=useState<'home'|'browse'|'detail'|'admin'|'login'>('home')
 const [villages,setVillages]=useState<Village[]>([])
 const [selected,setSelected]=useState<Village|null>(null)
 const [search,setSearch]=useState('')
 const [governorate,setGovernorate]=useState('')
 const [page,setPage]=useState(1)
 const [pages,setPages]=useState(1)
 const [total,setTotal]=useState(0)
 const [stats,setStats]=useState<any[]>([])
 const [toast,setToast]=useState<Toast|null>(null)
 const [busy,setBusy]=useState(false)
 const [lookup,setLookup]=useState('')
 const [lookupResult,setLookupResult]=useState<any>(null)
 const [weather,setWeather]=useState<any>(null)
 const [records,setRecords]=useState<Record<string,any[]>>({})
 const [relations,setRelations]=useState<any[]>([])
 const [loginEmail,setLoginEmail]=useState('')
 const [loginPassword,setLoginPassword]=useState('')
 const [showVillageForm,setShowVillageForm]=useState(false)
 const [editing,setEditing]=useState<Village|null>(null)
 const [form,setForm]=useState<any>({slug:'',currentNameAr:'',currentNameEn:'',governorate:'نابلس',municipality:'',locationDescription:'',latitude:'',longitude:'',elevationMeters:'',areaKm2:'',meaningOrigin:'',historicalOverview:''})
 const [childResource,setChildResource]=useState('populations')
 const [childForm,setChildForm]=useState<any>({})
 const [childOpen,setChildOpen]=useState(false)
 const [health,setHealth]=useState<'checking'|'online'|'offline'>('checking')

 const notify=(kind:'ok'|'error',text:string)=>{setToast({kind,text});window.setTimeout(()=>setToast(null),4200)}
 const loadStats=useCallback(async()=>{try{const r=await api<{data:any[]}>('/api/v1/villages/stats/population');setStats(r.data||[])}catch{setStats([])}},[])
 const loadVillages=useCallback(async()=>{
   setBusy(true)
   try{
     const r=await api<{data:Village[];meta:any}>(`/api/v1/villages?${query({page,limit:9,search,governorate:governorate||undefined,sort:'currentNameAr',order:'asc'})}`,{},token)
     setVillages(r.data||[]);setPages(r.meta?.pages||1);setTotal(r.meta?.total||0)
   }catch(e){notify('error',e instanceof Error?e.message:'تعذر تحميل القرى')}
   finally{setBusy(false)}
 },[page,search,governorate,token])
 useEffect(()=>{api('/health').then(()=>setHealth('online')).catch(()=>setHealth('offline'));loadStats()},[loadStats])
 useEffect(()=>{if(view==='browse'||view==='home'||view==='admin')loadVillages()},[view,loadVillages])
 useEffect(()=>{if(token){api<{data:User}>('/api/v1/auth/me',{},token).then(r=>setUser(r.data)).catch(()=>{localStorage.removeItem('qaryati_token');setToken(null);setUser(null)})}else setUser(null)},[token])
 const isAdmin=!!user && ['ADMIN','EDITOR','VERIFIER'].includes(user.role)
 const canManage=!!user && ['ADMIN','EDITOR'].includes(user.role)
 const canVerify=!!user && ['ADMIN','VERIFIER'].includes(user.role)
 const publishedCount=useMemo(()=>villages.filter(v=>['PUBLISHED','VERIFIED'].includes(v.status)).length,[villages])

 async function openVillage(v:Village){
   setBusy(true);setView('detail');setWeather(null);setRecords({});setRelations([])
   try{
     const r=await api<{data:Village}>(`/api/v1/villages/${v.id}`,{},token)
     setSelected(r.data)
     const [rel,...children]=await Promise.all([
       api<{data:any[]}>(`/api/v1/villages/${v.id}/relations`,{},token).catch(()=>({data:[]})),
       ...Object.keys(resourceLabels).map(k=>api<{data:any[]}>(`/api/v1/villages/${v.id}/${k}`,{},token).catch(()=>({data:[]})))
     ])
     setRelations(rel.data||[])
     const next:Record<string,any[]>={}
     Object.keys(resourceLabels).forEach((k,i)=>next[k]=children[i]?.data||[])
     setRecords(next)
   }catch(e){notify('error',e instanceof Error?e.message:'تعذر فتح القرية');setView('browse')}
   finally{setBusy(false)}
 }
 async function getWeather(){
   if(!selected)return
   try{const r=await api<{data:any}>(`/api/v1/villages/${selected.id}/weather`);setWeather(r.data)}
   catch(e){notify('error',e instanceof Error?e.message:'تعذر جلب الطقس')}
 }
 async function doLookup(e:React.FormEvent){
   e.preventDefault();if(!lookup.trim())return
   setBusy(true);setLookupResult(null)
   try{const r=await api<any>(`/api/v1/village-info?${query({name:lookup.trim()})}`);setLookupResult(r.data)}
   catch(e){notify('error',e instanceof Error?e.message:'لم يتم العثور على معلومات')}
   finally{setBusy(false)}
 }
 async function login(e:React.FormEvent){
   e.preventDefault();setBusy(true)
   try{
     const r=await api<{token:string;role:string}>('/api/v1/auth/login',{method:'POST',body:JSON.stringify({email:loginEmail,password:loginPassword})})
     localStorage.setItem('qaryati_token',r.token);setToken(r.token);setView('admin');notify('ok','تم تسجيل الدخول بنجاح')
   }catch(e){notify('error',e instanceof Error?e.message:'فشل تسجيل الدخول')}
   finally{setBusy(false)}
 }
 function logout(){localStorage.removeItem('qaryati_token');setToken(null);setUser(null);setView('home');notify('ok','تم تسجيل الخروج')}
 function resetForm(v?:Village){
   setEditing(v||null)
   setForm(v?{...v,latitude:v.latitude??'',longitude:v.longitude??'',elevationMeters:v.elevationMeters??'',areaKm2:v.areaKm2??''}:{slug:'',currentNameAr:'',currentNameEn:'',governorate:'نابلس',municipality:'',locationDescription:'',latitude:'',longitude:'',elevationMeters:'',areaKm2:'',meaningOrigin:'',historicalOverview:''})
   setShowVillageForm(true)
 }
 async function saveVillage(e:React.FormEvent){
   e.preventDefault();if(!token)return
   const payload:any={...form}
   for(const k of ['latitude','longitude','elevationMeters','areaKm2'])payload[k]=payload[k]===''?null:Number(payload[k])
   for(const k of ['currentNameEn','municipality','locationDescription','meaningOrigin','historicalOverview'])payload[k]=payload[k]||null
   setBusy(true)
   try{
     const r=await api<{data:Village}>(editing?`/api/v1/villages/${editing.id}`:'/api/v1/villages',{method:editing?'PATCH':'POST',body:JSON.stringify(payload)},token)
     notify('ok',editing?'تم تحديث القرية. أعاد النظام حالتها إلى مسودة للمراجعة.':'تمت إضافة القرية كمسودة بنجاح')
     setShowVillageForm(false);setEditing(null);setPage(1);await loadVillages()
     if(selected?.id===r.data.id)setSelected(r.data)
   }catch(e){notify('error',e instanceof Error?e.message:'تعذر حفظ القرية')}
   finally{setBusy(false)}
 }
 async function changeStatus(v:Village,status:string){
   try{await api(`/api/v1/villages/${v.id}/status`,{method:'PATCH',body:JSON.stringify({status})},token);notify('ok',`تم تغيير حالة ${v.currentNameAr} إلى ${statusText[status]}`);await loadVillages()}
   catch(e){notify('error',e instanceof Error?e.message:'تعذر تغيير الحالة')}
 }
 async function addChild(e:React.FormEvent){
   e.preventDefault();if(!selected||!token)return
   const body:any={...childForm}
   for(const k of ['year','population','latitude','longitude'])if(body[k]!==undefined&&body[k]!=='')body[k]=Number(body[k])
   for(const k of Object.keys(body))if(body[k]==='')delete body[k]
   try{
     const created=await api<{data:any}>(`/api/v1/villages/${selected.id}/${childResource}`,{method:'POST',body:JSON.stringify(body)},token)
     notify('ok','تمت إضافة السجل بنجاح');setChildOpen(false);setChildForm({})
     if(created?.data)setRecords(old=>({...old,[childResource]:[...(old[childResource]||[]),created.data]}))
     else if(['PUBLISHED','VERIFIED'].includes(selected.status)){
       const r=await api<{data:any[]}>(`/api/v1/villages/${selected.id}/${childResource}`)
       setRecords(old=>({...old,[childResource]:r.data}))
     }
   }catch(e){notify('error',e instanceof Error?e.message:'تعذر إضافة السجل')}
 }
 const go=(v:any)=>{setView(v);window.scrollTo({top:0,behavior:'smooth'})}
 const heroSearch=(e:React.FormEvent)=>{e.preventDefault();setPage(1);go('browse')}
 const input=(label:string,key:string,kind='text',required=false)=><label className="field"><span>{label}</span><input type={kind} required={required} value={form[key]??''} onChange={e=>setForm((f:any)=>({...f,[key]:e.target.value}))}/></label>

 return <div className="app-shell">
  <header className="topbar"><div className="topbar-inner">
   <button className="brand" onClick={()=>go('home')}><span className="brand-mark">ق</span><span><b>قريتي</b><small>ذاكرة المكان الفلسطيني</small></span></button>
   <nav><button className={view==='home'?'active':''} onClick={()=>go('home')}>الرئيسية</button><button className={view==='browse'?'active':''} onClick={()=>go('browse')}>استكشف القرى</button><a href="/api-docs" target="_blank" rel="noreferrer">توثيق API</a></nav>
   <div className="nav-actions">{user?<><button className="admin-link" onClick={()=>go('admin')}>لوحة الإدارة</button><button className="icon-btn" onClick={logout}>خروج</button></>:<button className="login-btn" onClick={()=>go('login')}>دخول الإدارة</button>}<span className={`health ${health}`} title="حالة الاتصال بالخادم"><i/>{health==='online'?'متصل':health==='offline'?'غير متصل':'يفحص'}</span></div>
   </div></header>

  <main>
   {view==='home'&&<><section className="hero"><div className="hero-content"><div className="eyebrow"><span/> أرشيف رقمي للقرى الفلسطينية</div><h1>لكل قرية حكاية،<br/><em>ولكل حكاية مكان.</em></h1><p>منصة قريتي تجمع ذاكرة المكان الفلسطيني وتفاصيله الجغرافية والتاريخية، لتبقى حاضرة ومتاحة للأجيال.</p><form className="hero-search" onSubmit={heroSearch}><span>⌕</span><input placeholder="ابحث عن قرية بالاسم العربي أو الإنجليزي..." value={search} onChange={e=>setSearch(e.target.value)}/><button>اكتشف القرى</button></form><div className="hero-meta"><span>● بيانات موثقة ومصادر واضحة</span><span>● ذاكرة جغرافية وتاريخية</span></div></div><div className="hero-art"><div className="arch arch-one"/><div className="arch arch-two"/><div className="sun"/><div className="olive"><span/><span/><span/><span/><span/><b/></div><div className="hero-note"><small>فلسطين · الأرض والذاكرة</small><strong>من الحكاية<br/>إلى الأرشيف</strong></div></div></section>
    <section className="stats-row"><div><b>{total||'—'}</b><span>قرية في نتائج العرض</span></div><div><b>{stats.length||'—'}</b><span>محافظات لديها سجلات سكانية</span></div><div><b>11</b><span>محافظة في الضفة الغربية</span></div><div><b>24/7</b><span>الوصول إلى الأرشيف</span></div></section>
    <section className="section"><div className="section-head"><div><span className="kicker">اكتشف المكان</span><h2>قرى تستحق أن تُروى</h2><p>تعرّف على القرى المتاحة في الأرشيف.</p></div><button className="text-link" onClick={()=>go('browse')}>عرض جميع القرى ←</button></div><VillageGrid villages={villages.slice(0,3)} open={openVillage} busy={busy}/></section>
    <section className="lookup-band"><div><span className="kicker light">بحث موسّع</span><h2>ابحث في مصادر المعرفة</h2><p>ابحث عن معلومات قرية في قاعدة قريتي والمصادر الخارجية المرتبطة بها.</p></div><form onSubmit={doLookup}><input placeholder="مثال: سبسطية أو Beita" value={lookup} onChange={e=>setLookup(e.target.value)}/><button disabled={busy}>بحث معرفي</button></form>{lookupResult&&<div className="lookup-results"><b>نتائج البحث</b><span>{lookupResult.villages?.length||0} سجل محلي · {lookupResult.articles?.length||0} مقالة · {lookupResult.wikidata?.length||0} نتيجة Wikidata</span>{(lookupResult.articles||[]).slice(0,2).map((a:any)=><a key={a.url} href={a.url} target="_blank" rel="noreferrer">{a.title}: {a.summary}</a>)}{(lookupResult.wikidata||[]).slice(0,2).map((w:any)=><a key={w.id} href={w.url} target="_blank" rel="noreferrer">{w.label}: {w.description}</a>)}</div>}</section>
    <section className="section values"><div><span className="value-icon">⌖</span><h3>المكان أولاً</h3><p>إحداثيات ووصف جغرافي يساعدان على فهم موقع كل قرية.</p></div><div><span className="value-icon">◷</span><h3>ذاكرة تاريخية</h3><p>أسماء قديمة وأحداث ومعالم تحفظ رواية المكان.</p></div><div><span className="value-icon">✳</span><h3>معرفة موثوقة</h3><p>مصادر واضحة وسجل مراجعة ونشر للمعلومات.</p></div></section></>}

   {view==='browse'&&<section className="section page-section"><div className="page-title"><span className="kicker">دليل القرى</span><h1>استكشف القرى الفلسطينية</h1><p>ابحث بالاسم أو اختر المحافظة للوصول إلى القرية.</p></div><div className="filters"><input placeholder="ابحث عن قرية..." value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}}/><select value={governorate} onChange={e=>{setGovernorate(e.target.value);setPage(1)}}><option value="">كل المحافظات</option>{governorates.map(g=><option key={g}>{g}</option>)}</select><span>{total} نتيجة</span></div><VillageGrid villages={villages} open={openVillage} busy={busy}/><div className="pagination"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>السابق</button><span>صفحة {page} من {Math.max(1,pages)}</span><button disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>التالي</button></div></section>}

   {view==='detail'&&selected&&<section className="section page-section"><button className="back-link" onClick={()=>go('browse')}>→ العودة إلى القرى</button><div className="detail-hero"><div><span className="kicker">{selected.governorate} · فلسطين</span><h1>{selected.currentNameAr}</h1><h3>{selected.currentNameEn}</h3><p>{selected.locationDescription||'لا يتوفر وصف جغرافي مسجل لهذه القرية بعد.'}</p><span className={`status ${selected.status}`}>{statusText[selected.status]}</span></div><div className="detail-seal">ق</div></div>
    <div className="detail-grid"><article className="panel"><h2>عن القرية</h2><p>{selected.historicalOverview||'لم تتم إضافة نبذة تاريخية بعد.'}</p><div className="facts"><div><small>المجلس المحلي</small><b>{selected.municipality||'غير متوفر'}</b></div><div><small>الارتفاع</small><b>{selected.elevationMeters??'—'} م</b></div><div><small>المساحة</small><b>{selected.areaKm2??'—'} كم²</b></div><div><small>أصل التسمية</small><b>{selected.meaningOrigin||'غير متوفر'}</b></div></div></article>
    <article className="panel"><h2>الموقع الجغرافي</h2>{selected.latitude!=null&&selected.longitude!=null?<><div className="map-frame"><iframe title="خريطة موقع القرية" loading="lazy" src={`https://www.openstreetmap.org/export/embed.html?bbox=${selected.longitude-.025}%2C${selected.latitude-.018}%2C${selected.longitude+.025}%2C${selected.latitude+.018}&layer=mapnik&marker=${selected.latitude}%2C${selected.longitude}`}/></div><small className="coords">{selected.latitude}, {selected.longitude}</small><a className="text-link" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${selected.latitude}&mlon=${selected.longitude}#map=14/${selected.latitude}/${selected.longitude}`}>فتح الخريطة ←</a></>:<p className="muted">لا تتوفر إحداثيات لهذه القرية.</p>}<button className="outline-btn" onClick={getWeather}>عرض الطقس الحالي</button>{weather&&<div className="weather-box"><b>{weather.temperatureC}°C</b><span>سرعة الرياح {weather.windSpeedKmh} كم/س</span><small>المصدر: Open-Meteo · {new Date(weather.time).toLocaleString('ar')}</small></div>}</article></div>
    <div className="records-section"><div className="section-head"><div><span className="kicker">تفاصيل الأرشيف</span><h2>سجلات القرية</h2></div></div><div className="record-grid">{Object.entries(resourceLabels).map(([key,label])=><article className="record-card" key={key}><h3>{label}</h3><b>{records[key]?.length||0}</b><div>{(records[key]||[]).slice(0,3).map((r:any,i:number)=><p key={r.id||i}>{r.name||r.title||r.year||r.population||'سجل'} {r.population?`· ${r.population.toLocaleString('en')}`:''}</p>)}</div>{!(records[key]||[]).length&&<small>لا توجد سجلات منشورة حالياً</small>}</article>)}</div>{canManage&&<div className="child-actions"><label className="field"><span>نوع السجل المراد إضافته</span><select value={childResource} onChange={e=>setChildResource(e.target.value)}>{Object.entries(resourceLabels).map(([k,v])=><option value={k}>{v}</option>)}</select></label><button className="primary-btn" onClick={()=>{setChildForm({});setChildOpen(true)}}>+ إضافة سجل للقرية</button></div>}</div>
    {relations.length>0&&<div className="panel relation-panel"><h2>العلاقات الجغرافية</h2>{relations.map((r:any)=><p key={r.id}>{r.villageA?.currentNameAr||'قرية'} — {r.relationType} — {r.villageB?.currentNameAr||'قرية'} {r.distanceKm?`(${r.distanceKm} كم)`:''}</p>)}</div>}
    </section>}

   {view==='login'&&<section className="login-wrap"><form className="login-card" onSubmit={login}><span className="brand-mark big">ق</span><span className="kicker">مساحة الإدارة</span><h1>مرحباً بعودتك</h1><p>سجّل الدخول لإدارة محتوى القرى ومراجعته.</p><label className="field"><span>البريد الإلكتروني</span><input type="email" required value={loginEmail} onChange={e=>setLoginEmail(e.target.value)} placeholder="admin@example.com"/></label><label className="field"><span>كلمة المرور</span><input type="password" required value={loginPassword} onChange={e=>setLoginPassword(e.target.value)}/></label><button className="primary-btn wide" disabled={busy}>{busy?'جارٍ الدخول...':'تسجيل الدخول'}</button><small>يتم التحقق من الحساب عبر خادم Qaryati.</small></form></section>}

   {view==='admin'&&<section className="section page-section"><div className="admin-heading"><div><span className="kicker">إدارة المحتوى</span><h1>لوحة إدارة قريتي</h1><p>{user?.email} · {user?.role}</p></div>{canManage&&<button className="primary-btn" onClick={()=>resetForm()}>+ إضافة قرية</button>}</div>{!isAdmin&&<div className="notice">حسابك لا يملك صلاحية إدارة القرى.</div>}<div className="admin-stats"><div><b>{total}</b><span>قرية في النتائج الحالية</span></div><div><b>{villages.filter(v=>v.status==='DRAFT').length}</b><span>مسودات</span></div><div><b>{villages.filter(v=>v.status==='PUBLISHED').length}</b><span>منشورة</span></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>القرية</th><th>المحافظة</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{villages.map(v=><tr key={v.id}><td><b>{v.currentNameAr}</b><small>{v.currentNameEn}</small></td><td>{v.governorate}</td><td><span className={`status ${v.status}`}>{statusText[v.status]}</span></td><td className="actions">{canManage&&<button onClick={()=>resetForm(v)}>تعديل</button>}{canVerify&&v.status!=='PUBLISHED'&&<button onClick={()=>changeStatus(v,'PUBLISHED')}>نشر</button>}{canVerify&&v.status==='PUBLISHED'&&<button onClick={()=>changeStatus(v,'DRAFT')}>إرجاع لمسودة</button>}<button onClick={()=>openVillage(v)}>عرض</button></td></tr>)}</tbody></table>{!villages.length&&<p className="empty">لا توجد نتائج في هذه الصفحة.</p>}</div><div className="pagination"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>السابق</button><span>صفحة {page} من {Math.max(1,pages)}</span><button disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>التالي</button></div></section>}

   {showVillageForm&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowVillageForm(false)}}><form className="modal" onSubmit={saveVillage}><div className="modal-head"><div><span className="kicker">بيانات القرية</span><h2>{editing?'تعديل القرية':'إضافة قرية جديدة'}</h2></div><button type="button" className="icon-btn" onClick={()=>setShowVillageForm(false)}>×</button></div><div className="form-grid">{input('Slug (بالإنجليزية)','slug','text',true)}{input('اسم القرية بالعربية','currentNameAr','text',true)}{input('الاسم بالإنجليزية','currentNameEn') }<label className="field"><span>المحافظة</span><select value={form.governorate} onChange={e=>setForm((f:any)=>({...f,governorate:e.target.value}))}>{governorates.map(g=><option>{g}</option>)}</select></label>{input('البلدية / المجلس القروي','municipality')}{input('خط العرض Latitude','latitude','number')}{input('خط الطول Longitude','longitude','number')}{input('الارتفاع بالمتر','elevationMeters','number')}{input('المساحة كم²','areaKm2','number')}{input('أصل التسمية','meaningOrigin')}{input('وصف الموقع','locationDescription')}{input('نبذة تاريخية','historicalOverview')}</div><div className="modal-actions"><button type="button" className="outline-btn" onClick={()=>setShowVillageForm(false)}>إلغاء</button><button className="primary-btn" disabled={busy}>{busy?'جارٍ الحفظ...':'حفظ كمسودة'}</button></div></form></div>}

   {childOpen&&selected&&<div className="modal-backdrop"><form className="modal" onSubmit={addChild}><div className="modal-head"><h2>إضافة سجل: {resourceLabels[childResource]}</h2><button type="button" className="icon-btn" onClick={()=>setChildOpen(false)}>×</button></div><div className="form-grid">{childResource==='populations'?<>{['year','population','source','notes'].map(k=><label className="field"><span>{k}</span><input required={k!=='notes'} type={['year','population'].includes(k)?'number':'text'} value={childForm[k]||''} onChange={e=>setChildForm((f:any)=>({...f,[k]:e.target.value}))}/></label>)}</>:childResource==='events'?<>{['title','year','description','source'].map(k=><label className="field"><span>{k}</span><input required={['title','description'].includes(k)} type={k==='year'?'number':'text'} value={childForm[k]||''} onChange={e=>setChildForm((f:any)=>({...f,[k]:e.target.value}))}/></label>)}</>:<>{(childResource==='names'?['name','type','language','source']:childResource==='landmarks'?['name','category','description','source','latitude','longitude']:childResource==='economy'?['name','category','description','source']:['name','category','description','address']).map(k=><label className="field"><span>{k}</span>{k==='type'?<select value={childForm[k]||'ALTERNATIVE'} onChange={e=>setChildForm((f:any)=>({...f,[k]:e.target.value}))}>{['ALTERNATIVE','TRANSLITERATION','FORMER','HISTORICAL'].map(v=><option key={v}>{v}</option>)}</select>:<input required={['name','category'].includes(k)} type={['latitude','longitude'].includes(k)?'number':'text'} value={childForm[k]||''} onChange={e=>setChildForm((f:any)=>({...f,[k]:e.target.value}))}/>}</label>)}</>}</div><div className="modal-actions"><button type="button" className="outline-btn" onClick={()=>setChildOpen(false)}>إلغاء</button><button className="primary-btn">إضافة السجل</button></div></form></div>}
  </main>
  <footer><div className="footer-inner"><div className="brand footer-brand"><span className="brand-mark">ق</span><span><b>قريتي</b><small>ذاكرة المكان الفلسطيني</small></span></div><p>حفظ ذاكرة القرى الفلسطينية وإتاحتها للأجيال القادمة.</p><span>© {new Date().getFullYear()} Qaryati</span></div></footer>
  {toast&&<div className={`toast ${toast.kind}`}>{toast.kind==='ok'?'✓':'!'} {toast.text}</div>}
 </div>
}

function VillageGrid({villages,open,busy}:{villages:Village[];open:(v:Village)=>void;busy:boolean}){
 if(busy&&!villages.length)return <div className="empty">جارٍ تحميل القرى...</div>
 if(!villages.length)return <div className="empty">لا توجد قرى مطابقة حالياً. قد تكون قاعدة البيانات لا تحتوي على سجلات منشورة بعد.</div>
 return <div className="village-grid">{villages.map((v,i)=><button className="village-card" key={v.id} onClick={()=>open(v)}><div className={`card-art art-${i%3}`}><span className="card-stamp">ق</span><small>{v.governorate}</small><strong>{v.currentNameAr}</strong></div><div className="card-body"><div><h3>{v.currentNameAr}</h3><span>{v.currentNameEn||v.slug}</span></div><b>←</b><p>{v.locationDescription||'اكتشف تاريخ القرية وموقعها وسجلاتها.'}</p></div></button>)}</div>
}

export default App
