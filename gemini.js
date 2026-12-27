const BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** `send(model, body)` does the HTTP call. Retries busy replies, then tries the smaller model. */
export function makeCaller(send, onWait = () => {}) {
  let m = 0, used = MODELS[0];
  const call = async (body) => {
    for (let attempt = 0; ; attempt++) {
      used = MODELS[m];
      const res = await send(used, body);
      if (res.ok) { const j = await res.json(); if (j.modelVersion) call.model = j.modelVersion; return j; }
      const msg = (await res.json().catch(() => ({})))?.error?.message || res.statusText;
      if ([404, 429, 500, 503].includes(res.status) && attempt < 5) {
        m = (m + 1) % MODELS.length; // the other model has its own limit
        if (attempt >= 1) { onWait(); await sleep(res.status === 429 ? 15000 : 3000); }
        continue;
      }
      throw new Error(`Model error ${res.status}: ${msg.slice(0, 200)}`);
    }
  };
  call.model = MODELS[0];
  return call;
}
export const direct = (key) => (model, body) => fetch(`${BASE}/models/${model}:generateContent`,
  { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }).catch(() => new Response('{"error":{"message":"No reply in 30 seconds"}}', { status: 503 }));
