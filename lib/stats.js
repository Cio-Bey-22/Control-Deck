'use strict';
// System info for the info tiles: processor, memory, NVIDIA graphics card, disks, network speed.
// Sampled every 2 seconds, and only while a panel or the app shows a tile that needs it.

const os = require('os');
const fs = require('fs');
const { execFile } = require('child_process');
const { EventEmitter } = require('events');

const INTERVAL = 2000;
const HISTORY = 60; // two minutes of samples for the graphs
const DISK_EVERY = 15000;

function run(file, args, timeout = 2500) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout }, (err, stdout) => resolve(err ? null : String(stdout)));
  });
}

function cpuTimes() {
  let idle = 0;
  let total = 0;
  for (const c of os.cpus()) {
    const t = c.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

const num = (s) => { const n = parseFloat(s); return Number.isFinite(n) ? n : null; };
const round1 = (n) => Math.round(n * 10) / 10;

function shortCpuName(model) {
  return String(model || '')
    .replace(/\((R|TM)\)/gi, '')
    .replace(/\b(CPU|Processor|with Radeon Graphics)\b/gi, '')
    .replace(/\b\d+-Core\b/gi, '')
    .replace(/@.*$/, '')
    .replace(/^\s*\d+(st|nd|rd|th) Gen\s+/i, '')
    .replace(/^\s*(AMD|Intel)\s+/i, '') // "Ryzen 5 7500F", "Core i7-12700K": short enough for a small tile
    .replace(/\s+/g, ' ')
    .trim();
}

class Stats extends EventEmitter {
  constructor() {
    super();
    this.history = [];
    this.timer = null;
    this.busy = false;
    this.needs = { gpu: false, net: false, disks: [] };
    this.prevCpu = cpuTimes();
    this.prevNet = null;
    this.gpuMissingAt = 0;
    this.disks = {};
    this.disksAt = 0;
    this.cpuName = shortCpuName((os.cpus()[0] || {}).model);
  }

  /** What the tiles on the deck ask for: { gpu, net, disks: ['C:', ...] }. */
  setNeeds(needs) {
    this.needs = { gpu: !!needs.gpu, net: !!needs.net, disks: needs.disks || [] };
    this.disksAt = 0;
  }

  start() {
    if (this.timer) return;
    this.prevCpu = cpuTimes();
    this.prevNet = null;
    this.timer = setInterval(() => this.tick(), INTERVAL);
    this.tick();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const s = await this.sample();
      this.history.push(s);
      if (this.history.length > HISTORY) this.history.shift();
      this.emit('sample', s);
    } catch (e) {
      /* a missed sample is fine */
    } finally {
      this.busy = false;
    }
  }

  async sample() {
    const now = Date.now();
    const c = cpuTimes();
    const dTotal = c.total - this.prevCpu.total;
    const cpu = dTotal > 0 ? 100 * (1 - (c.idle - this.prevCpu.idle) / dTotal) : 0;
    this.prevCpu = c;
    const total = os.totalmem();
    const s = {
      t: now,
      cpu: round1(Math.max(0, Math.min(100, cpu))),
      cpuName: this.cpuName,
      cores: os.cpus().length,
      ram: { used: total - os.freemem(), total },
    };
    const jobs = [];
    if (this.needs.gpu) jobs.push(this.gpu().then((g) => { s.gpu = g; }));
    if (this.needs.net) jobs.push(this.net(now).then((n) => { s.net = n; }));
    if (this.needs.disks.length) jobs.push(this.diskInfo(now).then((d) => { s.disks = d; }));
    await Promise.all(jobs);
    return s;
  }

  async gpu() {
    if (this.gpuMissingAt && Date.now() - this.gpuMissingAt < 60000) return null; // no NVIDIA card: ask again in a minute
    const out = await run('nvidia-smi', ['--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits']);
    if (!out) { this.gpuMissingAt = Date.now(); return null; }
    this.gpuMissingAt = 0;
    const p = out.split(/\r?\n/)[0].split(',').map((x) => x.trim());
    return {
      name: p[0].replace(/^NVIDIA\s+/i, '').replace(/^GeForce\s+/i, ''),
      util: num(p[1]),
      temp: num(p[2]) === null ? null : Math.round(num(p[2])),
      memUsed: (num(p[3]) || 0) * 1048576,
      memTotal: (num(p[4]) || 0) * 1048576,
    };
  }

  async net(now) {
    // "netstat -e": total bytes received and sent on all network cards (the first line with two numbers)
    const out = await run('netstat', ['-e']);
    const m = out && /^[^\d\r\n]*\s(\d+)\s+(\d+)\s*$/m.exec(out);
    if (!m) return null;
    const cur = { t: now, rx: Number(m[1]), tx: Number(m[2]) };
    const prev = this.prevNet;
    this.prevNet = cur;
    if (!prev) return { down: 0, up: 0 };
    const sec = (cur.t - prev.t) / 1000;
    const down = cur.rx - prev.rx;
    const up = cur.tx - prev.tx;
    if (sec <= 0 || down < 0 || up < 0) return { down: 0, up: 0 }; // counter wrapped around
    return { down: Math.round(down / sec), up: Math.round(up / sec) };
  }

  async diskInfo(now) {
    if (now - this.disksAt < DISK_EVERY) return this.disks;
    this.disksAt = now;
    const out = {};
    await Promise.all(this.needs.disks.map((d) => new Promise((resolve) => {
      fs.statfs(d + '\\', (err, st) => {
        if (!err) out[d] = { used: (st.blocks - st.bavail) * st.bsize, total: st.blocks * st.bsize };
        resolve();
      });
    })));
    this.disks = out;
    return out;
  }
}

/** Drive letters that exist on this PC, for the disk tile's drive list. */
function drives() {
  const out = [];
  for (let i = 67; i <= 90; i++) { // C: .. Z:
    const d = String.fromCharCode(i) + ':';
    try { if (fs.existsSync(d + '\\')) out.push(d); } catch (e) { /* not ready */ }
  }
  return out;
}

module.exports = { Stats, drives, shortCpuName };
