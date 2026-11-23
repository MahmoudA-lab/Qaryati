import http from 'k6/http';
import {check,sleep} from 'k6';
export const options={vus:2,duration:'30s'};
export default function(){
 const token=__ENV.TOKEN;
 if(!token) throw new Error('Set TOKEN to an editor/admin JWT');
 const slug=`load-${__VU}-${__ITER}-${Date.now()}`;
 const r=http.post(`${__ENV.BASE_URL||'http://localhost:8000'}/api/v1/villages`,JSON.stringify({slug,currentNameAr:'قرية اختبار',governorate:'NABLUS'}),{headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'}});
 check(r,{'created':x=>x.status===201});sleep(1);
}
