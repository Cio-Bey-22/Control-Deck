'use strict';
// Batteries of wireless things: what Windows knows (laptop, Bluetooth, game controllers) and Logitech's own devices,
// asked from the G HUB program on this PC (its local connection is not documented, so any surprise just means "no list").
const GHUB = 'ws://127.0.0.1:9010';

/** [{ name, v, on, kind }] of the Logitech devices with a battery; [] when G HUB is not there. */
function ghub(url = GHUB, ms = 2500) {
  return new Promise((resolve) => {
    const out = [];
    const waiting = new Map(); // device id -> { name, kind }
    let ws = null;
    let timer = null;
    const end = () => { clearTimeout(timer); resolve(out); try { ws.close(); } catch (e) { /* never opened */ } };
    if (typeof WebSocket === 'undefined') { resolve(out); return; }
    try { ws = new WebSocket(url, { protocols: ['json'], headers: { Origin: 'file://' } }); } catch (e) { resolve(out); return; }
    timer = setTimeout(end, ms);
    ws.onerror = end;
    ws.onclose = end;
    ws.onopen = () => ws.send(JSON.stringify({ msgId: 'list', verb: 'GET', path: '/devices/list' }));
    ws.onmessage = (m) => {
      let d = null;
      try { d = JSON.parse(String(m.data)); } catch (e) { return; }
      const p = d.payload || {};
      if (d.path === '/devices/list') {
        for (const x of Array.isArray(p.deviceInfos) ? p.deviceInfos : []) {
          if (!x || !x.id || !(x.capabilities && x.capabilities.hasBatteryStatus)) continue;
          waiting.set(String(x.id), { name: String(x.extendedDisplayName || x.displayName || 'Logitech').slice(0, 60), kind: String(x.deviceType || '').toLowerCase() });
          ws.send(JSON.stringify({ msgId: 'b', verb: 'GET', path: `/battery/${x.id}/state` }));
        }
        if (!waiting.size) end();
        return;
      }
      const hit = /^\/battery\/(.+)\/state$/.exec(String(d.path || ''));
      const dev = hit && waiting.get(hit[1]);
      if (!dev) return;
      waiting.delete(hit[1]);
      const v = Number(p.percentage);
      if (Number.isFinite(v)) out.push({ name: dev.name, kind: dev.kind, v: Math.max(0, Math.min(100, Math.round(v))), on: !!p.charging });
      if (!waiting.size) end();
    };
  });
}

/** Everything with a battery: the emptiest first. */
async function batteries(ask, url) {
  const [win, logi] = await Promise.all([ask({ cmd: 'desk', op: 'battery' }, 12000).catch(() => []), ghub(url)]);
  const list = (win || []).map((x) => ({ name: x.name || (x.kind === 'pc' ? 'Bilgisayar' : `Oyun kolu ${x.n || ''}`.trim()), kind: x.kind, v: x.v, on: !!x.on, about: !!x.about }));
  for (const x of logi) if (!list.some((y) => y.name === x.name)) list.push(x);
  return list.sort((a, b) => a.v - b.v);
}

module.exports = { batteries, ghub };
