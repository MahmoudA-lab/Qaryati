import http from 'k6/http';
import {check,sleep} from 'k6';
export const options={vus:10,duration:'30s',thresholds:{http_req_failed:['rate<0.05'],http_req_duration:['p(95)<1000']}};
export default function(){const r=http.get(`${__ENV.BASE_URL||'http://localhost:8000'}/api/v1/villages`);check(r,{'status 200':x=>x.status===200});sleep(1);}
