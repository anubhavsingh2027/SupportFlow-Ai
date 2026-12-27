import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    tickets: { executor: "ramping-vus", startVUs: 0, stages: [{duration:"30s",target:100},{duration:"1m",target:100},{duration:"30s",target:0}] }
  },
  thresholds: { http_req_failed: ["rate<0.05"] }
};

export default function () {
  const base = __ENV.BASE_URL || "http://localhost";
  const response = http.get(`${base}/health`);
  check(response, { "health is reachable": r => r.status === 200 });
  sleep(1);
}
