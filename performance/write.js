import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
    vus: 2,
    duration: '30s',
    thresholds: {
        http_req_failed: ['rate<0.05'],
        http_req_duration: ['p(95)<1000']
    }
};

export default function () {
    const token = __ENV.TOKEN;

    if (!token) {
        throw new Error('Set TOKEN to an admin JWT');
    }

    const slug = `load-${__VU}-${__ITER}-${Date.now()}`;

    const response = http.post(
        `${__ENV.BASE_URL}/api/v1/villages`,
        JSON.stringify({
            slug,
            currentNameAr: 'قرية اختبار الأداء',
            governorate: 'NABLUS'
        }),
        {
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        }
    );

    check(response, {
        'village created successfully': r => r.status === 201
    });

    sleep(1);
}
