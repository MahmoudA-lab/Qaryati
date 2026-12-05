export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
export type Village = {
  id:string; slug:string; currentNameAr:string; currentNameEn?:string|null; governorate:string;
  municipality?:string|null; locationDescription?:string|null; latitude?:number|null; longitude?:number|null;
  elevationMeters?:number|null; areaKm2?:number|null; meaningOrigin?:string|null; historicalOverview?:string|null;
  status:'DRAFT'|'PUBLISHED'|'VERIFIED'|'ARCHIVED'; updatedAt?:string;
  names?:any[]; populations?:any[]; events?:any[]; landmarks?:any[]; economies?:any[]; facilities?:any[]
}
export class ApiError extends Error { status:number; code?:string; constructor(message:string,status:number,code?:string){super(message);this.status=status;this.code=code} }
export async function api<T=any>(path:string, options:RequestInit={}, token?:string|null):Promise<T>{
  const headers = new Headers(options.headers || {})
  if(options.body && !headers.has('Content-Type')) headers.set('Content-Type','application/json')
  headers.set('Accept','application/json')
  if(token) headers.set('Authorization',`Bearer ${token}`)
  let response:Response
  try { response = await fetch(`${API_BASE}${path}`,{...options,headers}) }
  catch { throw new ApiError('تعذر الاتصال بالخادم. تأكد أن الـ Backend يعمل.',0,'NETWORK_ERROR') }
  const body = await response.json().catch(()=>({}))
  if(!response.ok) throw new ApiError(body?.error?.message || `Request failed (${response.status})`,response.status,body?.error?.code)
  return body as T
}
export const query = (values:Record<string,string|number|undefined>) => {
 const p = new URLSearchParams()
 Object.entries(values).forEach(([k,v])=>{if(v!==undefined && String(v).trim()!=='') p.set(k,String(v))})
 return p.toString()
}
