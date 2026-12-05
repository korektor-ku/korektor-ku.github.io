'use strict';
/* ===== Util & State ===== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const LSg = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } };
const LSs = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { if (!LSs.w) { LSs.w = 1; setTimeout(() => toast('Penyimpanan perangkat penuh — hapus hasil lama', 'err'), 0) } } };
/* >>> PASTE URL WEB APP (hasil deploy Apps Script, berakhiran /exec) DI SINI <<< */
const GAS_URL = 'https://script.google.com/macros/s/AKfycbwBcPE3HXwiBnRm-NsfmTENyOZG5Z9uCQDdfio_ZiGohApO81lZ14xdk9v9VuAdYkbg-Q/exec';
const HAS_URL = /^https:\/\/script\.google\.com\/.+\/exec$/.test(GAS_URL.trim());
const DEF = { vmin: 17, vmax: 48, cancel: 50, pad: 10, bsMin: 14, bsT: 2.5, padBsT: 12, C: 20, Cbs: 10, Cd: 8,   // ASAT: hasil kalibrasi pada foto LJK contoh
  vmin2: 18, vmax2: 48, pad2: 15, padBs2: 8, bsMin2: 12, C2: 20 };                        // ASAS SMPN 2 Kragan (dikalibrasi pada 4 foto contoh)
const S = {
  url: HAS_URL ? GAS_URL.trim() : LSg('ljk_url', ''), siswa: LSg('ljk_siswa', []), kunci: LSg('ljk_kunci', []), hasil: LSg('ljk_hasil', []),
  cfg: { ...DEF, ...LSg('ljk_cfg3', {}) }, exam: LSg('ljk_exam', ''), cv: false, rExam: '*', rSort: LSg('ljk_rsort', 'kelas-no'), rKelas: '*', guide: LSg('ljk_guide', true), hDel: LSg('ljk_hdel', []), lastPull: '', essayMax: LSg('ljk_essaymax', {}), guru: LSg('ljk_guru', ''), kPend: LSg('ljk_kpend', {}), ed: null, stream: null, cur: null, man: null, tpl: LSg('ljk_tpl', 'asat'), tplMap: LSg('ljk_tplmap', {}),
  mode: LSg('ljk_mode', 'cv'), aiCensor: LSg('ljk_aicensor', false), rubrik: LSg('ljk_rubrik', {})   // mode pemindaian: 'cv' (OpenCV offline) | 'ai' (Gemini)
};
const save = () => { LSs('ljk_siswa', S.siswa); LSs('ljk_kunci', S.kunci); LSs('ljk_hasil', S.hasil); LSs('ljk_cfg3', S.cfg); LSs('ljk_url', S.url); LSs('ljk_exam', S.exam); LSs('ljk_essaymax', S.essayMax); LSs('ljk_kpend', S.kPend); LSs('ljk_hdel', S.hDel); LSs('ljk_tpl', S.tpl); LSs('ljk_tplmap', S.tplMap); LSs('ljk_mode', S.mode); LSs('ljk_aicensor', S.aiCensor); LSs('ljk_rubrik', S.rubrik) };
const icons = () => window.lucide && lucide.createIcons();
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = v => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return isNaN(n) ? NaN : n };   // terima 1.5 maupun 1,5
const posNum = (v, d = 1) => { const n = num(v); return n > 0 ? n : d };
const exams = () => [...new Set(S.kunci.map(k => k.ID_Ujian))];

function toast(msg, t = 'ok') {
  const c = { ok: 'bg-emerald-600', warn: 'bg-amber-500', err: 'bg-rose-600', info: 'bg-slate-800' }[t];
  const d = document.createElement('div');
  d.className = `${c} text-white text-sm font-semibold px-4 py-3 rounded-2xl shadow-lg transition-all duration-300 opacity-0 -translate-y-2`;
  d.textContent = msg; $('#toasts').append(d);
  requestAnimationFrame(() => d.classList.remove('opacity-0', '-translate-y-2'));
  setTimeout(() => { d.classList.add('opacity-0'); setTimeout(() => d.remove(), 300) }, t === 'err' ? 7000 : 3000);
}
function status() {
  const set = (id, cls, txt) => { const e = $(id); e.className = 'pill ' + cls; e.querySelector('span').textContent = txt };
  set('#pCv', S.cv ? 'ok' : 'wait', S.cv ? 'OpenCV siap' : 'Memuat OpenCV');
  set('#pNet', navigator.onLine ? 'ok' : 'off', navigator.onLine ? 'Online' : 'Offline');
  const n = S.hasil.filter(h => !h.synced).length; set('#pQ', n ? 'warn' : 'ok', n + ' antre');
}

/* ===== Navigasi ===== */
function tab(n) {
  $$('[data-sec]').forEach(s => s.classList.toggle('hidden', s.dataset.sec !== n));
  $$('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === n));
  n === 'scan' ? startCam() : stopCam();
  if (n === 'kunci') renderKunci(); if (n === 'rekap') { renderRekap(); if (S.url && navigator.onLine) pull(true) } if (n === 'set') renderSet();
  icons();
}
function menu(open) {   // buka/tutup menu garis tiga
  const on = open === undefined ? !$('#menu').classList.contains('open') : open;
  ['#menu', '#menuBg', '#btnMenu'].forEach(s => $(s).classList.toggle('open', on)); $('#btnMenu').setAttribute('aria-expanded', on);
}
$$('[data-tab]').forEach(b => b.onclick = () => { tab(b.dataset.tab); menu(false) });
$('#btnMenu').onclick = () => menu(); $('#menuBg').onclick = () => menu(false);
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu(false) });

/* ===== Kamera & Upload ===== */
/* ===== Kamera: ketuk untuk fokus, flash (torch), zoom, foto resolusi penuh ===== */
let camTrack = null, camCap = {};
async function startCam() {
  if (S.stream) return;
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    $('#vid').srcObject = S.stream; camTrack = S.stream.getVideoTracks()[0]; camInit();
  } catch (e) { toast('Kamera tidak dapat diakses. Gunakan tombol unggah foto.', 'warn') }
}
function stopCam() { S.stream && S.stream.getTracks().forEach(t => t.stop()); S.stream = null; camTrack = null; S.torch = false }
function camInit() {
  const cap = camCap = (camTrack.getCapabilities && camTrack.getCapabilities()) || {};
  if ((cap.focusMode || []).includes('continuous')) camTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
  $('#btnTorch').classList.toggle('hidden', !cap.torch); setTorchIcon(false);
  const z = $('#zoom');
  if (cap.zoom && cap.zoom.max > cap.zoom.min) { z.min = cap.zoom.min; z.max = cap.zoom.max; z.step = cap.zoom.step || 0.1; z.value = (camTrack.getSettings().zoom) || cap.zoom.min; z.classList.remove('hidden') }
  else z.classList.add('hidden');
}
function setTorchIcon(on) {
  const b = $('#btnTorch'); b.innerHTML = `<i data-lucide="${on ? 'zap' : 'zap-off'}" class="w-5 h-5"></i>`;
  b.classList.toggle('!bg-amber-400', on); b.classList.toggle('!text-slate-900', on); icons();
}
$('#btnTorch').onclick = async () => {
  if (!camTrack) return;
  try { await camTrack.applyConstraints({ advanced: [{ torch: !S.torch }] }); S.torch = !S.torch; setTorchIcon(S.torch) }
  catch (e) { toast('Flash tidak dapat dinyalakan di perangkat ini', 'warn') }
};
$('#zoom').oninput = e => { camTrack && camTrack.applyConstraints({ advanced: [{ zoom: +e.target.value }] }).catch(() => { }) };
$('#camBox').addEventListener('click', async e => {   // ketuk layar = fokus di titik itu
  if (!camTrack || e.target.closest('#btnTorch,#zoom,#btnGuide')) return;
  const box = $('#camBox'), r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, ring = $('#fring');
  ring.style.left = (x - 32) + 'px'; ring.style.top = (y - 32) + 'px'; ring.classList.remove('hidden', 'fpulse'); void ring.offsetWidth; ring.classList.add('fpulse');
  clearTimeout(ring._t); ring._t = setTimeout(() => ring.classList.add('hidden'), 1300);
  const v = $('#vid'), vw = v.videoWidth || r.width, vh = v.videoHeight || r.height, sc = Math.max(r.width / vw, r.height / vh);   // object-cover
  const px = Math.min(1, Math.max(0, (x + (vw * sc - r.width) / 2) / (vw * sc))), py = Math.min(1, Math.max(0, (y + (vh * sc - r.height) / 2) / (vh * sc)));
  const modes = camCap.focusMode || [], mode = modes.includes('single-shot') ? 'single-shot' : modes.includes('continuous') ? 'continuous' : null;
  const tries = [{ ...(mode && { focusMode: mode }), pointsOfInterest: [{ x: px, y: py }] }, ...(mode ? [{ focusMode: mode }] : [])];
  let ok = false;
  for (const adv of tries) { try { await camTrack.applyConstraints({ advanced: [adv] }); ok = true; break } catch (_) { } }
  if (!ok) return S.noFocusMsg || (S.noFocusMsg = 1, toast('Fokus manual tidak didukung perangkat ini — autofokus bawaan tetap aktif', 'info'));
  if (mode === 'single-shot' && modes.includes('continuous')) setTimeout(() => { camTrack && camTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { }) }, 2500);
});
function blobToCanvas(blob) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => { const s = Math.min(1, 1800 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src); res(c) };
    im.onerror = () => rej(new Error('foto tidak terbaca')); im.src = URL.createObjectURL(blob);
  });
}
$('#btnCap').onclick = async () => {
  const v = $('#vid'); if (!v.videoWidth) return toast('Kamera belum siap', 'warn');
  let c = null;
  if (camTrack && window.ImageCapture) {   // foto resolusi penuh (lebih tajam untuk OMR); gagal -> ambil dari frame video
    try { const blob = await Promise.race([new ImageCapture(camTrack).takePhoto(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000))]); c = await blobToCanvas(blob) } catch (e) { c = null }
  }
  const fromVideo = () => { const f = document.createElement('canvas'); f.width = v.videoWidth; f.height = v.videoHeight; f.getContext('2d').drawImage(v, 0, 0); return f };
  if (S.guide && TPLS[S.tpl].guide && S.mode !== 'ai') {   // WYSIWYG: foto dipakai bila rasionya sama dengan preview, lalu dipotong sesuai area yang terlihat
    if (!c || Math.abs(c.width / c.height - v.videoWidth / v.videoHeight) > 0.02) c = fromVideo();
    c = cropView(c);
  } else if (!c) c = fromVideo();
  run(c, S.guide && !!TPLS[S.tpl].guide);
};
$('#file').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const im = new Image();
  im.onload = () => {
    const s = Math.min(1, 1800 / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = im.width * s; c.height = im.height * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    URL.revokeObjectURL(im.src); run(c);
  };
  im.src = URL.createObjectURL(f); e.target.value = '';
};

/* ===== Mesin OMR ===== */
const TW = 300, TH = 660, BW = 330, BH = 196;   // ukuran hasil warp (tabel PG: 11 baris x 60px; B/S: 6 baris x 60px)
/* ===== Titik panduan: sudut tabel [KiriAtas, KananAtas, KananBawah, KiriBawah] sebagai pecahan bingkai kamera (3:4), dari LJK contoh ===== */
const GUIDE = [[[166, 467], [319, 468], [318, 790], [166, 790]], [[333, 468], [481, 467], [482, 789], [334, 790]], [[496, 467], [645, 465], [647, 789], [498, 790]],
  [[660, 465], [811, 462], [814, 789], [662, 790]], [[167, 875], [503, 873], [504, 1080], [163, 1082]]].map(t => t.map(([x, y]) => [x / 960, y / 1280]));
const GUIDE_R = 0.055;   // radius pencarian di sekitar tiap titik (pecahan lebar gambar)
function detectGuided(src) {   // cari sudut tabel yang sebenarnya HANYA di dalam radius tiap titik panduan
  const m = cv.imread(src), g0 = new cv.Mat(), g = new cv.Mat(), b = new cv.Mat(), bin = new cv.Mat(), hl = new cv.Mat(), vl = new cv.Mat(), grid = new cv.Mat(), closed = new cv.Mat();
  cv.cvtColor(m, g0, cv.COLOR_RGBA2GRAY);
  const W = 1280, sc = W / g0.cols, H = Math.round(g0.rows * sc), R = GUIDE_R * W;
  cv.resize(g0, g, new cv.Size(W, H), 0, 0, cv.INTER_AREA); cv.GaussianBlur(g, b, new cv.Size(3, 3), 0);
  cv.adaptiveThreshold(b, bin, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, Math.round(W * 0.043) | 1, S.cfg.Cd);
  const kh = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(Math.floor(W * 0.015), 1)), kv = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(1, Math.floor(H * 0.008)));
  cv.morphologyEx(bin, hl, cv.MORPH_OPEN, kh); cv.morphologyEx(bin, vl, cv.MORPH_OPEN, kv); cv.bitwise_or(hl, vl, grid);
  const ks = Math.max(5, Math.round(W * 0.0085)) | 1, ker = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(ks, ks));
  cv.morphologyEx(grid, closed, cv.MORPH_CLOSE, ker);
  const SCORE = [p => -(p.x + p.y), p => p.x - p.y, p => p.x + p.y, p => p.y - p.x];   // sudut terjauh ke arah KA, KN, KB, KiB
  const quads = []; let ok = true;
  for (const t of GUIDE) {
    const P = t.map(([x, y]) => ({ x: x * W, y: y * H })), xs = P.map(p => p.x), ys = P.map(p => p.y);
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - R * 1.2)), x1 = Math.min(W, Math.ceil(Math.max(...xs) + R * 1.2));
    const y0 = Math.max(0, Math.floor(Math.min(...ys) - R * 1.2)), y1 = Math.min(H, Math.ceil(Math.max(...ys) + R * 1.2));
    const roi = closed.roi(new cv.Rect(x0, y0, x1 - x0, y1 - y0)), rc = roi.clone(), cs = new cv.MatVector(), hh = new cv.Mat();
    cv.findContours(rc, cs, hh, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    const qa = (P[1].x - P[0].x) * (P[3].y - P[0].y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    let best = null;
    for (let i = 0; i < cs.size(); i++) {   // kontur tabel = yang terdekat dengan pusat titik-titik
      const c = cs.get(i); let keep = false;
      if (cv.contourArea(c) >= 0.3 * qa) { const r = cv.boundingRect(c), d = Math.hypot(x0 + r.x + r.width / 2 - cx, y0 + r.y + r.height / 2 - cy); if (!best || d < best.d) { if (best) best.c.delete(); best = { d, c }; keep = true } }
      if (!keep) c.delete();
    }
    let q = null;
    if (best) {
      const hull = new cv.Mat(); cv.convexHull(best.c, hull);
      const pts = []; for (let j = 0; j < hull.rows; j++) pts.push({ x: hull.data32S[j * 2] + x0, y: hull.data32S[j * 2 + 1] + y0 });
      q = P.map((D, k) => { let bp = null; pts.forEach(p => { if (Math.hypot(p.x - D.x, p.y - D.y) <= R && (!bp || SCORE[k](p) > SCORE[k](bp))) bp = p }); return bp });
      hull.delete(); best.c.delete(); if (q.some(p => !p)) q = null;
    }
    roi.delete(); rc.delete(); cs.delete(); hh.delete();
    if (!q) { ok = false; break }
    quads.push(q.map(p => [p.x / sc, p.y / sc]));
  }
  [m, g0, g, b, bin, hl, vl, grid, closed, kh, kv, ker].forEach(x => x.delete());
  return ok ? quads : null;
}
function cropView(c) {   // potong ke area yang terlihat di preview (3:4, tengah) agar posisi titik panduan = posisi di gambar
  const a = 0.75, w = c.width, h = c.height; let cw = w, ch = h;
  if (w / h > a) cw = Math.round(h * a); else ch = Math.round(w / a);
  const s = Math.min(1, 1800 / Math.max(cw, ch)), o = document.createElement('canvas'); o.width = Math.round(cw * s); o.height = Math.round(ch * s);
  o.getContext('2d').drawImage(c, Math.round((w - cw) / 2), Math.round((h - ch) / 2), cw, ch, 0, 0, o.width, o.height); return o;
}
function drawGuide() {
  const G = S.mode === 'ai' ? null : TPLS[S.tpl].guide, svg = $('#guide');
  $('#btnGuide').classList.toggle('hidden', !G);   // ASAS: tanpa titik panduan (foto penuh + auto-orientasi)
  svg.style.display = (G && S.guide) ? '' : 'none';
  if (!G) { svg.innerHTML = ''; return }
  svg.innerHTML = G.map(t => `<polygon points="${t.map(([x, y]) => `${x * 960},${y * 1280}`).join(' ')}" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="2" stroke-dasharray="10 8"/>`).join('')
    + G.flat().map(([x, y]) => `<circle cx="${x * 960}" cy="${y * 1280}" r="9" fill="#fff" stroke="#4F46E5" stroke-width="3"/>`).join('');
  $('#btnGuide').classList.toggle('!bg-indigo-500', S.guide);
}
$('#btnGuide').onclick = () => { S.guide = !S.guide; LSs('ljk_guide', S.guide); drawGuide(); toast(S.guide ? 'Titik panduan aktif — cocokkan dengan sudut tabel' : 'Titik panduan dimatikan', 'info') };
function run(src, guided) {
  if (S.mode === 'ai') return aiCapture(src);   // Mode Cerdas AI: foto 1-2 halaman, tanpa OpenCV
  if (TPLS[S.tpl].free) return toast('Template Bebas hanya untuk Mode Cerdas AI — pilih mode ✨ di atas, atau ganti template ujian', 'warn');
  if (!S.cv) return toast('OpenCV masih dimuat, tunggu sebentar…', 'warn');
  $('#busy').classList.remove('hidden');
  setTimeout(() => {
    try {
      const T = TPLS[S.tpl]; let q = null;
      if (T.orient) {                                // ASAS: pengaman pra-pemrosesan sebelum deteksi tabel
        src = orientPortrait(src);                   // 1) tertidur (lebar > tinggi) -> putar 90° searah jarum jam
        q = detect(src, T.id);                       // 2) hanya 4 tabel di pita y 22–78%
        if (!q) { const r = rotateCanvas(src, '180'), q2 = detect(r, T.id); if (q2) { src = r; q = q2 } }   // foto terbalik
      } else q = (guided && detectGuided(src)) || detect(src, T.id);
      if (q) finish(src, q, false, q);
      else { toast(`${T.n} tabel tidak terdeteksi — geser titik sudut ke pojok tabel`, 'warn'); openEditor(src, null) }
    } catch (e) { console.error(e); toast('Gagal memproses: ' + e.message, 'err') }
    $('#busy').classList.add('hidden');
  }, 60);
}
/* Deteksi otomatis 5 tabel: 4 tabel sejajar (No. 1-40) + 1 tabel Benar-Salah di kiri bawah */
function orderCorners(pts) {   // -> [Top-Left, Top-Right, Bottom-Right, Bottom-Left]
  pts.sort((a, b) => a.y - b.y);
  const top = pts.slice(0, 2).sort((a, b) => a.x - b.x), bottom = pts.slice(2, 4).sort((a, b) => a.x - b.x);
  return [top[0], top[1], bottom[1], bottom[0]];
}
// binaryMat = topeng GARIS tabel (putih di latar hitam), lihat detect()
function autoDetectTables(binaryMat, imgWidth, imgHeight, tplId) {
  if (tplId === 'asas') return autoDetectTablesAsas(binaryMat, imgWidth, imgHeight);   // ASAS: 4 tabel di pita y 22–78%
  return autoDetectTablesAsat(binaryMat, imgWidth, imgHeight);   // ASAT: 4 tabel PG (baris atas) + 1 tabel B/S
}
/* ASAT: 4 tabel PG/PGK sejajar di atas + tabel B/S di kiri-bawah. Penyesuaian untuk LJK dengan garis tebal pemisah di atas tabel B/S
   (garis itu menyatu dengan tepi atas tabel -> dibuang dulu), kotak identitas yang mirip tabel, dan tepi kertas yang tertutup (RETR_LIST). */
function pickAsat(pg, bs, W, H) {
  if (pg.length < 4 || !bs.length) return null;
  const P = pg.slice().sort((a, b) => b.area - a.area).slice(0, 6); let best = null;
  for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) for (let c = b + 1; c < P.length; c++) for (let d = c + 1; d < P.length; d++) {
    const cb = [P[a], P[b], P[c], P[d]], ys = cb.map(t => t.rect.y);
    if (Math.max(...ys) - Math.min(...ys) > 0.06 * H) continue;                                   // sejajar di baris atas
    const s = cb.slice().sort((x, y) => x.rect.x - y.rect.x);
    if (s.some((t, i) => i < 3 && t.rect.x + t.rect.width > s[i + 1].rect.x + 0.05 * t.rect.width)) continue;   // tidak saling tumpang tindih
    const tot = cb.reduce((m, t) => m + t.area, 0); if (!best || tot > best.tot) best = { tot, s };
  }
  if (!best) return null;
  const bottom = Math.max(...best.s.map(t => t.rect.y + t.rect.height));
  const cand = bs.filter(t => t.rect.y > bottom - 0.02 * H && t.rect.x < best.s[1].rect.x);       // B/S di bawah & di kiri tabel ke-2
  if (!cand.length) return null;
  return [...best.s, cand.reduce((m, t) => t.area > m.area ? t : m)];
}
function autoDetectTablesAsat(binaryMat, imgWidth, imgHeight) {
  const imgArea = imgWidth * imgHeight, kt = Math.max(4, Math.round(imgWidth * 0.0043));
  const thick = new cv.Mat(), dil = new cv.Mat(), inv = new cv.Mat(), clean = new cv.Mat();
  cv.morphologyEx(binaryMat, thick, cv.MORPH_OPEN, cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(kt, kt)));   // hanya garis TEBAL (pemisah bagian) yang lolos
  cv.dilate(thick, dil, cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3)));
  cv.bitwise_not(dil, inv); cv.bitwise_and(binaryMat, inv, clean);
  thick.delete(); dil.delete(); inv.delete();
  let result = null;
  for (const f of [0.0085, 0.0039, 0.007]) {                                                       // kernel bawaan dulu, lalu yang lebih kecil
    const ks = Math.max(5, Math.round(imgWidth * f)) | 1, closed = new cv.Mat(), kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(ks, ks));
    cv.morphologyEx(clean, closed, cv.MORPH_CLOSE, kernel);
    const contours = new cv.MatVector(), hierarchy = new cv.Mat(); cv.findContours(closed, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    const pg = [], bs = [];
    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i), area = cv.contourArea(cnt);
      if (area >= imgArea * 0.006 && area <= imgArea * 0.15) {
        const rect = cv.boundingRect(cnt), ar = rect.width / rect.height;
        if (rect.width <= imgWidth * 0.6 && rect.y >= imgHeight * 0.15 && ((ar >= 0.3 && ar <= 0.75) || (ar >= 0.9 && ar <= 2.4))) {
          const hull = new cv.Mat(), approx = new cv.Mat();
          cv.convexHull(cnt, hull); cv.approxPolyDP(hull, approx, 0.035 * cv.arcLength(hull, true), true);
          if (approx.rows === 4 && cv.contourArea(approx) / (rect.width * rect.height) >= 0.6) {
            const pts = []; for (let j = 0; j < 4; j++) pts.push({ x: approx.data32S[j * 2], y: approx.data32S[j * 2 + 1] });
            const bx = { rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, area, points: orderCorners(pts) };
            (ar <= 0.75 ? pg : bs).push(bx);                                                       // tabel PG tinggi-sempit; B/S lebar
          }
          hull.delete(); approx.delete();
        }
      }
      cnt.delete();
    }
    closed.delete(); kernel.delete(); contours.delete(); hierarchy.delete();
    result = pickAsat(pg, bs, imgWidth, imgHeight); if (result) break;
  }
  clean.delete();
  return result;                                                                                   // null -> editor sudut manual
}
/* ===== ASAS: pra-pemrosesan & deteksi 4 tabel ===== */
function rotateCanvas(src, dir) {   // dir: 'cw' (90° searah jarum jam) | '180'
  try {
    const m = cv.imread(src), r = new cv.Mat();
    cv.rotate(m, r, dir === 'cw' ? cv.ROTATE_90_CLOCKWISE : cv.ROTATE_180);
    const c = document.createElement('canvas'); cv.imshow(c, r); m.delete(); r.delete(); return c;
  } catch (e) {   // cadangan: rotasi Canvas 2D bila cv.rotate tidak ada pada build OpenCV.js
    const w = src.width, h = src.height, c = document.createElement('canvas'), x = c.getContext('2d');
    if (dir === 'cw') { c.width = h; c.height = w; x.translate(h, 0); x.rotate(Math.PI / 2) } else { c.width = w; c.height = h; x.translate(w, h); x.rotate(Math.PI) }
    x.drawImage(src, 0, 0); return c;
  }
}
function orientPortrait(src) { return src.width > src.height ? rotateCanvas(src, 'cw') : src }   // imgWidth > imgHeight (tertidur) -> tegak
// Pilih 4 tabel & urutkan: 3 tabel PG (kiri->kanan) + 1 tabel B/S (kiri-bawah). null bila tata letak tidak cocok.
function pickAsas(boxes, W, H) {
  if (boxes.length < 4) return null;
  const b = boxes.slice().sort((a, c) => c.area - a.area).slice(0, 4);
  const bs = b.reduce((m, t) => t.rect.y > m.rect.y ? t : m);
  const pg = b.filter(t => t !== bs).sort((a, c) => a.rect.x - c.rect.x), top = Math.min(...pg.map(t => t.rect.y));
  const ok = pg.every(t => Math.abs(t.rect.y - top) <= H * 0.08)                      // 3 tabel PG sejajar di baris atas
    && bs.rect.y > pg[0].rect.y + pg[0].rect.height * 0.6                               // B/S di bawah tabel PG 1
    && bs.rect.x + bs.rect.width / 2 < pg[1].rect.x + pg[1].rect.width / 2             // dan di kiri tabel PG 2
    && pg[2].rect.height < pg[0].rect.height * 0.9;                                     // PG 31-40 lebih pendek dari PG 1-15
  return ok ? [...pg, bs] : null;
}
// binaryMat = topeng garis tabel. Hanya 4 blok tabel dengan PUSAT di pita y 22%-78% tinggi gambar:
// kop sekolah/identitas (atas) dan 6 garis Uraian Singkat (bawah) tidak ikut. RETR_LIST agar tepi kertas yang
// tertutup (meja gelap/kaca hitam) tidak menyembunyikan tabel di dalamnya. Kernel kecil dulu: garis bawah judul
// "I. PILIHAN GANDA" tidak menempel ke tabel 1.
function autoDetectTablesAsas(binaryMat, imgWidth, imgHeight) {
  const imgArea = imgWidth * imgHeight;
  for (const f of [0.0039, 0.007, 0.0102]) {
    const ks = Math.max(3, Math.round(imgWidth * f)) | 1;
    const closed = new cv.Mat(), kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(ks, ks));
    cv.morphologyEx(binaryMat, closed, cv.MORPH_CLOSE, kernel);
    const contours = new cv.MatVector(), hierarchy = new cv.Mat();
    cv.findContours(closed, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    const boxes = [];
    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i), area = cv.contourArea(cnt);
      if (area >= imgArea * 0.006 && area <= imgArea * 0.15) {          // tabel B/S ±1,1% area; buang tepi kertas (>15%)
        const rect = cv.boundingRect(cnt), ar = rect.width / rect.height, cy = rect.y + rect.height / 2;
        if (ar >= 0.25 && ar <= 1.2 && rect.width <= imgWidth * 0.45 && cy >= imgHeight * ASAS_BAND[0] && cy <= imgHeight * ASAS_BAND[1]) {
          const hull = new cv.Mat(), approx = new cv.Mat();
          cv.convexHull(cnt, hull); cv.approxPolyDP(hull, approx, 0.035 * cv.arcLength(hull, true), true);
          if (approx.rows === 4 && cv.contourArea(approx) / (rect.width * rect.height) >= 0.6) {
            const pts = []; for (let j = 0; j < 4; j++) pts.push({ x: approx.data32S[j * 2], y: approx.data32S[j * 2 + 1] });
            boxes.push({ rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, area, points: orderCorners(pts) });
          }
          hull.delete(); approx.delete();
        }
      }
      cnt.delete();
    }
    closed.delete(); kernel.delete(); contours.delete(); hierarchy.delete();
    const r = pickAsas(boxes, imgWidth, imgHeight); if (r) return r;
  }
  return null;
}
function detect(src, tplId) {
  // Kerja di lebar 1280px agar parameter konsisten untuk foto berukuran berapa pun
  const m = cv.imread(src), g0 = new cv.Mat(), g = new cv.Mat(), b = new cv.Mat(), bin = new cv.Mat(), hl = new cv.Mat(), vl = new cv.Mat(), grid = new cv.Mat();
  cv.cvtColor(m, g0, cv.COLOR_RGBA2GRAY);
  const W = 1280, sc = W / g0.cols, H = Math.round(g0.rows * sc);
  cv.resize(g0, g, new cv.Size(W, H), 0, 0, cv.INTER_AREA);
  cv.GaussianBlur(g, b, new cv.Size(3, 3), 0);
  cv.adaptiveThreshold(b, bin, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, Math.round(W * 0.043) | 1, S.cfg.Cd);
  // Garis tabel foto kopi sering putus & tipis: ambil hanya garis horizontal/vertikal, abaikan tulisan & coretan
  const kh = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(Math.floor(W * 0.015), 1));
  const kv = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(1, Math.floor(H * 0.008)));
  cv.morphologyEx(bin, hl, cv.MORPH_OPEN, kh); cv.morphologyEx(bin, vl, cv.MORPH_OPEN, kv); cv.bitwise_or(hl, vl, grid);
  const res = autoDetectTables(grid, W, H, tplId);
  [m, g0, g, b, bin, hl, vl, grid, kh, kv].forEach(x => x.delete());
  return res ? res.map(o => o.points.map(q => [q.x / sc, q.y / sc])) : null;
}
function finish(src, quads, keep, auto, ai) {
  const T = TPLS[S.tpl];
  if (quads.length !== T.n) return toast('Jumlah tabel tidak sesuai template', 'err');
  const m = cv.imread(src), g = new cv.Mat(); cv.cvtColor(m, g, cv.COLOR_RGBA2GRAY); m.delete();
  const ans = {}, bases = [], act = new Set(numsOf(S.exam));   // hanya nomor yang punya kunci pada ujian aktif
  quads.forEach((q, t) => {
    const sp = T.tables[t], w = sp.W, h = sp.H;
    const f = cv.matFromArray(4, 1, cv.CV_32FC2, q.flat()), d = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]);
    const M = cv.getPerspectiveTransform(f, d), o = new cv.Mat();
    cv.warpPerspective(g, o, M, new cv.Size(w, h), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
    const cvs = document.createElement('canvas'); cv.imshow(cvs, o); bases.push(cvs);
    readTable(o, sp, T, ans, act);
    [f, d, M, o].forEach(x => x.delete());
  });
  g.delete();
  const pa = ai || (keep && S.cur && S.cur.ai ? S.cur.ai : null);   // Mode AI: proses ulang sudut tetap memakai jawaban AI
  if (pa) applyAi(ans, pa);
  S.cur = { src, quads: quads.map(t => t.map(p => [p[0], p[1]])), ans, bases, tpl: T.id, auto: auto || null, uraian: T.uraian || !!pa, ai: pa };
  openSheet(keep);
}
/* Geometri LJK (pecahan dari ukuran tabel hasil warp). Baris header tabel lebih pendek dari baris soal. */
const GEO = { pg: { hdr: 0.072, row: 0.0928, no: 0.223 }, bs: { re: [0.102, 0.275, 0.447, 0.644, 0.816, 0.990], ce: [0.236, 0.603, 1.0] } };   // B/S: batas baris & kolom terukur (baris tidak sama tinggi; hanya centang, tanpa huruf cetak)
/* ===== Template LJK (multi-template) =====
   ASAT : 5 tabel (PG 1-10, 11-20, PGK 21-30, 31-40, B/S 41-45)
   ASAS : 4 tabel (PG 1-15, 16-30, 31-40, B/S 41-45) + Uraian Singkat (skor manual).
   Geometri ASAS terukur dari foto contoh: baris header = baris soal (1/16, 1/11, 1/6), kolom NO & A-D sama lebar. */
const ASAS_BAND = [0.22, 0.78];   // pita vertikal pencarian tabel ASAS (pecahan tinggi gambar, diukur di PUSAT tabel)
const U1 = rows => ({ hdr: 1 / rows, row: 1 / rows, no: 0.2 });
const TPLS = {
  asat: {
    id: 'asat', short: 'ASAT', label: 'ASAT SMP (40 PG/PGK + 5 BS)', n: 5, orient: false, uraian: false, maxPG: 20, maxPGK: 20, maxBS: 5,
    type: n => n <= 20 ? 'PG' : n <= 40 ? 'PGK' : 'BS',
    names: ['PG 1–10', 'PG 11–20', 'PGK 21–30', 'PGK 31–40', 'B/S 41–45'],
    legend: 'No. 1-20 PG, 21-40 PGK, 41-45 Benar-Salah (sesuai LJK)',
    hint: 'Cocokkan titik panduan dengan sudut kelima tabel, ketuk layar untuk fokus, lalu ambil foto. Titik bisa dimatikan lewat tombol di kiri atas.',
    guide: GUIDE,
    tables: [0, 1, 2, 3].map(t => ({ first: t * 10 + 1, n: 10, W: TW, H: TH, m: 4, kind: t < 2 ? 'PG' : 'PGK', geo: GEO.pg, cls: 'w-full' }))
      .concat([{ first: 41, n: 5, W: BW, H: BH, m: 2, kind: 'BS', geo: GEO.bs, cls: 'col-span-2 w-4/5 mx-auto' }])
  },
  asas: {
    id: 'asas', short: 'ASAS', label: 'ASAS SMPN 2 Kragan (20 PG + 20 PGK + 5 BS + Uraian)', n: 4, orient: true, uraian: true, maxPG: 20, maxPGK: 20, maxBS: 5,
    type: n => n <= 20 ? 'PG' : n <= 40 ? 'PGK' : 'BS',
    names: ['PG 1–15', 'PG 16–20 · PGK 21–30', 'PGK 31–40', 'B/S 41–45'],
    legend: 'No. 1-20 PG, 21-40 PGK, 41-45 Benar-Salah (sesuai LJK ASAS)',
    hint: 'Foto seluruh LJK dari atas (posisi tertidur dikoreksi otomatis). Pastikan 3 tabel Pilihan Ganda dan tabel Benar/Salah terlihat jelas, lalu ambil foto atau unggah.',
    guide: null,
    defQ: [[[0.115, 0.249], [0.329, 0.249], [0.328, 0.526], [0.116, 0.526]], [[0.369, 0.249], [0.579, 0.249], [0.578, 0.525], [0.370, 0.525]],
      [[0.619, 0.249], [0.829, 0.249], [0.830, 0.439], [0.618, 0.440]], [[0.111, 0.553], [0.242, 0.552], [0.241, 0.640], [0.111, 0.641]]],
    tables: [
      { first: 1, n: 15, W: 300, H: 864, m: 4, kind: 'PG', geo: U1(16), cls: 'w-full' },
      { first: 16, n: 15, W: 300, H: 864, m: 4, kind: 'PG', geo: U1(16), cls: 'w-full' },
      { first: 31, n: 10, W: 300, H: 594, m: 4, kind: 'PG', geo: U1(11), cls: 'w-full' },
      { first: 41, n: 5, W: 270, H: 396, m: 2, kind: 'BS', geo: U1(6), cls: 'w-full' }
    ]
  }
};
TPLS.bebas = {   // khusus Mode Cerdas AI: jenis & nomor soal sepenuhnya dari kunci (PG, PGK, B–S, B–S bertingkat)
  id: 'bebas', short: 'Bebas', label: 'Bebas (khusus Mode Cerdas AI)', n: 0, orient: false, uraian: true, free: true, maxPG: 60, maxPGK: 60, maxBS: 60,
  type: n => 'PG', names: [], legend: 'Jenis soal sesuai kunci (template Bebas)',
  hint: 'Template Bebas hanya untuk Mode Cerdas AI — ganti mode di bagian atas halaman Scan.', guide: null, tables: []
};
TPLS.asas.tables[3].geo = { hdr: 1 / 6, row: 1 / 6, no: 1 / 3 };   // tabel B/S: 3 kolom sama lebar (NO | B | S)
function cell(sp, r, c) {   // sp = spesifikasi tabel; r, c mulai dari 1 (di luar header & kolom No) -> pecahan 0..1
  const g = sp.geo;
  if (g.re) return { x: g.ce[c - 1], y: g.re[r - 1], w: g.ce[c] - g.ce[c - 1], h: g.re[r] - g.re[r - 1] };   // batas eksplisit (tabel B/S ASAT)
  const cw = (1 - g.no) / sp.m;
  return { x: g.no + (c - 1) * cw, y: g.hdr + (r - 1) * g.row, w: cw, h: g.row };
}
// Kepekatan tinta pada cincin (r 10–18 px) di sekeliling PUSAT HURUF (titik berat tinta di tengah sel) — tahan geser beberapa piksel
function ringInk(th, cx, cy) {
  const w = th.cols, h = th.rows, d = th.data, X = Math.round(cx), Y = Math.round(cy);
  let n = 0, sx = 0, sy = 0;
  for (let y = Math.max(0, Y - 14); y <= Math.min(h - 1, Y + 14); y++) for (let x = Math.max(0, X - 12); x <= Math.min(w - 1, X + 12); x++) if (d[y * w + x]) { n++; sx += x; sy += y }
  if (n < 4) return 0;
  const mx = sx / n, my = sy / n; let tot = 0, ink = 0;
  for (let y = Math.max(0, Math.floor(my) - 18); y <= Math.min(h - 1, Math.ceil(my) + 18); y++) for (let x = Math.max(0, Math.floor(mx) - 18); x <= Math.min(w - 1, Math.ceil(mx) + 18); x++) {
    const r = Math.hypot(x - mx, y - my); if (r >= 10 && r <= 18) { tot++; if (d[y * w + x]) ink++ }
  }
  return tot ? ink / tot : 0;
}
function readTable(o, sp, T, ans, act) {
  const asas = T.id === 'asas', bs = sp.kind === 'BS', w = o.cols, h = o.rows, b = new cv.Mat(), th = new cv.Mat();
  cv.GaussianBlur(o, b, new cv.Size(3, 3), 0);
  cv.adaptiveThreshold(b, th, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 41, asas ? S.cfg.C2 : bs ? S.cfg.Cbs : S.cfg.C);
  const ratio = (x, y, ww, hh) => {
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y)); ww = Math.min(w - x, Math.round(ww)); hh = Math.min(h - y, Math.round(hh));
    const roi = th.roi(new cv.Rect(x, y, ww, hh)), v = cv.countNonZero(roi) / (ww * hh); roi.delete(); return v;
  };
  const p = (asas ? (bs ? S.cfg.padBs2 : S.cfg.pad2) : (bs ? S.cfg.padBsT : S.cfg.pad)) / 100;   // ASAS: padding 15% (PG) / 8% (B/S)
  for (let r = 1; r <= sp.n; r++) {
    const rt = [];
    for (let c = 1; c <= sp.m; c++) {
      const q = cell(sp, r, c);
      rt.push(ratio((q.x + q.w * p) * w, (q.y + q.h * p) * h, q.w * (1 - 2 * p) * w, q.h * (1 - 2 * p) * h));
    }
    const no = sp.first + r - 1;
    const ty = bs ? 'BS' : T.type(no);   // tabel ASAS no. 16–30 memuat PG (16–20) & PGK (21–30)
    ans[no] = act.has(no) ? classify(rt, ty, T.id) : { sel: [], doubt: false, rt, type: ty, L: bs ? ['B', 'S'] : ['A', 'B', 'C', 'D'], off: true };   // tanpa kunci: tidak dipindai
  }
  b.delete(); th.delete();
}
function classify(rt, type, tplId) {
  const L = type === 'BS' ? ['B', 'S'] : ['A', 'B', 'C', 'D'], c = S.cfg;
  let sel = [];
  if (tplId === 'asas') {
    if (type === 'BS') {   // silang X / lingkaran pada B atau S: ambil yang paling pekat bila >= batas
      const i = rt[0] >= rt[1] ? 0 : 1; if (rt[i] >= c.bsMin2 / 100) sel = [L[i]];
    } else {               // <15% kosong, 18-48% silang valid (ambil 1 tertinggi), >50% coretan ralat diabaikan
      const mn = c.vmin2 / 100, mx = c.vmax2 / 100;
      sel = rt.map((r, i) => r >= mn && r <= mx ? i : -1).filter(i => i >= 0).sort((a, b) => rt[b] - rt[a]).slice(0, type === 'PG' ? 1 : 2).map(i => L[i]).sort();   // PG 1 jawaban, PGK maks. 2
    }
    return { sel, doubt: false, rt, type, L };
  }
  const mn = c.vmin / 100, mx = c.vmax / 100;
  if (type === 'BS') {   // lingkaran bolpoin: ambil huruf yang punya tanda
    const i = rt[0] >= rt[1] ? 0 : 1; if (rt[i] >= c.bsT / 100) sel = [L[i]];   // ASAT: centang/silang pada kolom BENAR atau SALAH
  } else {               // silang valid 17–48% (>48% = coretan ralat, diabaikan); PG maks. 1 jawaban, PGK maks. 2 (yang terpekat)
    const v = rt.map((r, i) => r >= mn && r <= mx ? i : -1).filter(i => i >= 0).sort((a, b) => rt[b] - rt[a]);
    sel = v.slice(0, type === 'PG' ? 1 : 2).map(i => L[i]).sort();
  }
  return { sel, doubt: false, rt, type, L };
}

/* ===== Skor ===== */
function score(ans, ex) {
  const ks = S.kunci.filter(k => k.ID_Ujian === ex); if (!ks.length) return null;
  const r = { PG: 0, PGK: 0, BS: 0 }, det = {}; let max = 0;
  ks.forEach(k => {
    const no = +k.Nomor_Soal, b = num(k.Bobot) || 1, a = (ans[no] && ans[no].sel) || [];
    const key = String(k.Kunci).split(',').map(s => s.trim().toUpperCase()).filter(Boolean); let p = 0, mx = b;
    if (k.Tipe_Soal === 'BSM' || k.Tipe_Soal === 'BSF') {   // B–S bertingkat: butir dibandingkan menurut urutan
      const hit = key.filter((x, i) => a[i] === x).length; mx = key.length * b; p = k.Tipe_Soal === 'BSM' ? hit * b : (hit === key.length ? mx : 0);   // BSM: tiap butir benar = bobot; BSF: semua benar baru dapat nilai
      max += mx; r.BS += p; det[no] = { j: key.map((_, i) => a[i] || '?').join(','), k: key.join(','), s: +p.toFixed(2) }; return;
    }
    if (k.Tipe_Soal === 'PGK') { p = a.filter(x => key.includes(x)).length * b; mx = key.length * b }   // PGK: bobot = poin per jawaban benar (kunci AC, bobot 1,5: AC = 3, AB = 1,5)
    else p = (a.length === 1 && key.length === 1 && a[0] === key[0]) ? b : 0;
    max += mx; r[k.Tipe_Soal] = (r[k.Tipe_Soal] || 0) + p; det[no] = { j: a.join(','), k: key.join(','), s: +p.toFixed(2) };
  });
  const f = x => +x.toFixed(2);
  return { PG: f(r.PG), PGK: f(r.PGK), BS: f(r.BS), max, total: max ? (r.PG + r.PGK + r.BS) / max * 100 : 0, det };
}


/* ===== Mode Cerdas AI (Gemini Vision lewat Apps Script) — modul tambahan, alur OpenCV tidak diubah ===== */
function applyMode() {
  const ai = S.mode === 'ai';
  $$('[data-mode]').forEach(b => { const on = b.dataset.mode === S.mode; b.classList.toggle('bg-white', on); b.classList.toggle('shadow', on); b.classList.toggle('text-indigo-600', on); b.classList.toggle('text-slate-500', !on) });
  const ab = $('#aiBox'); if (ab) ab.classList.toggle('hidden', !ai);
  const tw = $('#tplWrap'); if (tw) tw.classList.toggle('hidden', ai);   // AI tidak memakai template/OpenCV
  if (!ai && S.aiPend) { S.aiPend = null; aiStageDraw() }
  if (!ai || !ab) return;
  $('#aiCensor').checked = !!S.aiCensor; $('#aiRubrik').value = S.rubrik[S.exam] || ''; $('#aiMaks').value = S.essayMax[S.exam] || '';
}
$$('[data-mode]').forEach(b => b.onclick = () => { S.mode = b.dataset.mode; save(); fillTpl(); toast(S.mode === 'ai' ? 'Mode Cerdas AI aktif (butuh internet)' : 'Mode Cepat / Offline aktif', 'info') });
if ($('#aiCensor')) {
  $('#aiCensor').onchange = e => { S.aiCensor = e.target.checked; save() };
  $('#aiRubrik').oninput = e => { S.rubrik[S.exam] = e.target.value; save() };
  $('#aiMaks').oninput = e => { S.essayMax[S.exam] = Math.max(0, num(e.target.value) || 0); save() };
}
const setBusy = t => { const b = $('#busy'); b.textContent = t || 'Memproses…'; b.classList.toggle('hidden', !t) };
function cropTop(c, f) { const y = Math.round(c.height * f), o = document.createElement('canvas'); o.width = c.width; o.height = c.height - y; o.getContext('2d').drawImage(c, 0, y, c.width, o.height, 0, 0, c.width, o.height); return o }
function compressJpeg(c, mw, q) {   // default lebar maks 1200px, JPEG 0,8
  const k = Math.min(1, (mw || 1200) / c.width), o = document.createElement('canvas'); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k);
  const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0, o.width, o.height);
  return { canvas: o, b64: o.toDataURL('image/jpeg', q || 0.8).split(',')[1] };
}
/* ---- Rubrik / kunci uraian dari GAMBAR: AI membaca lalu mengisi kolom rubrik (bisa diedit) ---- */
if ($('#aiRubrikImg')) $('#aiRubrikImg').onchange = async e => {
  const files = [...e.target.files].slice(0, 3); e.target.value = ''; if (!files.length) return;
  const st = $('#aiRubrikSt');
  if (!S.url) return toast('URL Web App belum diatur (menu Pengaturan)', 'warn');
  if (!navigator.onLine) return toast('Membaca rubrik dari gambar butuh internet', 'warn');
  st.textContent = 'AI sedang membaca rubrik dari gambar…'; st.className = 'text-[11px] text-indigo-600 mt-1';
  try {
    const imgs = []; for (const f of files) imgs.push(compressJpeg(await blobToCanvas(f), 1400, 0.82).b64);
    const j = await api({ method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'ai_rubrik', imagesBase64: imgs }) });
    const r = j.result, cur = (S.rubrik[S.exam] || '').trim();
    S.rubrik[S.exam] = cur ? cur + '\n\n' + r.rubrik : r.rubrik; $('#aiRubrik').value = S.rubrik[S.exam];
    if (r.skor_maks > 0 && !(+S.essayMax[S.exam] > 0)) { S.essayMax[S.exam] = r.skor_maks; $('#aiMaks').value = r.skor_maks }   // skor maks hanya diisi bila belum diatur
    save(); st.className = 'text-[11px] text-emerald-600 mt-1';
    st.textContent = `✔ Rubrik terbaca${r.skor_maks ? ` · skor maks terdeteksi ${r.skor_maks}` : ''}${cur ? ' (ditambahkan di bawah rubrik sebelumnya)' : ''}. Periksa & edit bila perlu.` + (r.catatan ? ' Catatan AI: ' + r.catatan : '');
  } catch (err) { console.error(err); st.className = 'text-[11px] text-rose-600 mt-1'; st.textContent = 'Gagal membaca rubrik: ' + err.message }
};
/* ---- Alur foto 1-2 halaman ---- */
function aiCapture(src) {   // dipanggil tiap kali foto diambil/diunggah pada Mode Cerdas AI
  const P = S.aiPend;
  if (P && P.waiting2) { P.p2 = src; P.waiting2 = false; aiStageDraw(); return runAI() }   // foto berikutnya = Halaman 2 -> langsung proses
  S.aiPend = { p1: src, p2: null, waiting2: false }; aiStageDraw();
}
function thumbTo(el, src) {   // kotak maks. 80x96 px: foto landscape/2 halaman tidak boleh melebarkan halaman
  const k = Math.min(96 / src.height, 80 / src.width); el.height = Math.max(1, Math.round(src.height * k)); el.width = Math.max(1, Math.round(src.width * k));
  el.style.width = el.width + 'px'; el.style.height = el.height + 'px'; el.getContext('2d').drawImage(src, 0, 0, el.width, el.height);
}
function aiStageDraw() {
  const st = $('#aiStage'), P = S.aiPend; if (!st) return;
  st.classList.toggle('hidden', !P); if (!P) return;
  thumbTo($('#aiTh1'), P.p1); $('#aiTh2Box').classList.toggle('hidden', !P.p2); if (P.p2) thumbTo($('#aiTh2'), P.p2);
  $('#aiStageMsg').textContent = P.waiting2 ? 'Sekarang foto / unggah Halaman 2 (sisi belakang kertas) — otomatis diproses setelahnya.' : 'Halaman 1 siap. Tambahkan halaman belakang bila uraian bersambung ke sana.';
  $('#aiAdd2').classList.toggle('hidden', P.waiting2);
  $('#aiGo').textContent = P.waiting2 ? 'Batal Halaman 2 — proses 1 halaman saja' : 'Langsung Proses 1 Halaman';
}
if ($('#aiAdd2')) {
  $('#aiAdd2').onclick = () => { if (S.aiPend) { S.aiPend.waiting2 = true; aiStageDraw() } };
  $('#aiGo').onclick = () => { if (S.aiPend) { S.aiPend.waiting2 = false; runAI() } };
  $('#aiCancelStage').onclick = () => { S.aiPend = null; aiStageDraw() };
}
async function runAI() {
  const P = S.aiPend; if (!P) return;
  if (!S.url) return toast('URL Web App belum diatur (menu Pengaturan)', 'warn');
  if (!navigator.onLine) return toast('Mode Cerdas AI butuh internet — pakai Mode Cepat (offline)', 'warn');
  const ks = S.kunci.filter(k => k.ID_Ujian === S.exam);
  if (!ks.length) return toast('Isi dulu kunci jawaban ujian ini di tab Kunci, lalu pindai lagi', 'err');
  setBusy('AI sedang membaca jawaban & tulisan tangan…');
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 150000);
  try {
    const up = c => c.width > c.height ? rotateCanvas(c, 'cw') : c;   // foto tertidur ditegakkan
    let c1 = up(P.p1); if (S.aiCensor) c1 = cropTop(c1, 0.2);          // privasi: 20% atas hanya pada Halaman 1 (kop & identitas)
    const i1 = compressJpeg(c1, 1300, 0.82), i2 = P.p2 ? compressJpeg(up(P.p2), 1300, 0.82) : null, em = +(S.essayMax[S.exam] || 0);
    const payload = { action: 'ai_grade', id_ujian: S.exam, imagesBase64: i2 ? [i1.b64, i2.b64] : [i1.b64],
      kunciJawaban: { soal: ks.map(k => ({ no: +k.Nomor_Soal, tipe: k.Tipe_Soal, kunci: String(k.Kunci), bobot: num(k.Bobot) || 1, butir: /^BS[MF]$/.test(k.Tipe_Soal) ? String(k.Kunci).split(',').filter(Boolean).length : 1 })), uraian: { rubrik: (S.rubrik[S.exam] || '').trim(), maks: em } } };
    let j; try { j = await api({ method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload), signal: ctl.signal }) }
    catch (e) { throw new Error(ctl.signal.aborted ? 'AI terlalu lama merespons (>2,5 menit) — coba lagi' : e.message) }
    S.aiPend = null; aiStageDraw();
    showAi(i1.canvas, j.result, ks, i2 && i2.canvas);
  } catch (e) { console.error(e); toast('AI gagal: ' + e.message + ' — foto tetap tersimpan, tekan proses lagi', 'err') }   // aiPend dipertahankan agar bisa dicoba ulang
  clearTimeout(tm); setBusy('');
}
function applyAi(ans, res) {   // timpa jawaban hasil baca OpenCV dengan jawaban AI (nomor tanpa kunci tetap nonaktif)
  const m = {}; (res.jawaban || []).forEach(a => m[a.no] = a);
  Object.keys(ans).forEach(k => { const a = ans[k]; if (a.off) return; const r = m[k]; a.sel = r ? r.sel.filter(x => a.L.includes(x)) : []; a.doubt = !!(r && r.ragu) });
}
function rngNo(a) {   // [31,32,33,35] -> "31–33, 35"
  const o = []; for (let i = 0; i < a.length; i++) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; o.push(j > i ? a[i] + '–' + a[j] : '' + a[i]); i = j } return o.join(', ');
}
function fillAiIdentity(res) {
  const id = res.identitas || {}, u = res.uraian || {}, em = +(S.essayMax[S.exam] || 0), dua = !!(S.cur && S.cur.bg2);
  const kosong = Object.keys(S.cur.ans).map(Number).filter(n => !S.cur.ans[n].off && !S.cur.ans[n].sel.some(Boolean)).sort((a, b) => a - b);
  $('#nama').value = id.nama || ''; $('#kelas').value = id.kelas || '';
  $('#nopes').value = id.nomor_peserta || ''; $('#nopes').oninput();   // bila ada di Master_Siswa, nama & kelas diisi dari master
  $('#essayIn').value = String(em > 0 ? Math.min(em, u.skor || 0) : (u.skor || 0));
  const nt = $('#aiNote');
  if (nt) {
    nt.classList.remove('hidden');
    nt.innerHTML = `<b>Catatan AI</b> — periksa sebelum menyimpan.` + (res.catatan ? `<br>${esc(res.catatan)}` : '')
      + `<br><span class="text-amber-700">Sel kuning = AI ragu/kosong; klik sel pada grid untuk mengoreksi.</span>`
      + (kosong.length ? `<br><b class="text-rose-600">Belum terisi (${kosong.length}):</b> No. ${esc(rngNo(kosong))} — cek di foto, mungkin memang tidak dijawab.` : '') + (res.diulang ? `<br>AI membaca ulang ${res.diulang} nomor yang semula terlewat.` : '')
      + (u.dinilai ? `<div class="mt-2 font-bold">Transkripsi tulisan tangan${dua ? ' (Halaman 1 + 2)' : ''}</div><div class="mt-1 p-2 bg-white/80 rounded-lg whitespace-pre-wrap max-h-44 overflow-auto text-slate-700">${esc(u.tulisan_siswa || '-')}</div><div class="mt-2"><b>Alasan penilaian:</b> ${esc(u.alasan || '-')}</div>`
        : `<br>${esc(u.alasan || 'Uraian tidak dinilai (rubrik/skor maks belum diisi).')}`);
  }
  recalc();
}
function aiBlocks(lay, ks) {   // blok diurutkan seperti membaca (baris atas dulu, kiri->kanan); nomor awal dihitung berurutan, BUKAN dari tebakan AI
  const bsNos = (ks || []).filter(k => k.Tipe_Soal === 'BS').map(k => +k.Nomor_Soal), bs0 = bsNos.length ? Math.min(...bsNos) : 0;
  const grp = []; (lay || []).slice().sort((a, b) => a.box[0] - b.box[0]).forEach(b => { const g = grp.find(g => Math.abs(g.y - b.box[0]) <= 80); if (g) g.items.push(b); else grp.push({ y: b.box[0], items: [b] }) });
  const ordered = []; grp.forEach(g => g.items.sort((a, b) => a.box[1] - b.box[1]).forEach(b => ordered.push(b)));
  let nxt = 1, nbs = bs0;
  return ordered.map(b => {
    const isBS = b.opsi.length === 2 && b.opsi[0] === 'B' && b.opsi[1] === 'S';
    let n0; if (isBS && bs0) { n0 = nbs; nbs += b.baris } else { n0 = nxt; nxt += b.baris }
    return { judul: b.judul || '', rows: b.baris, cols: b.kolom, opsi: b.opsi.slice(), no0: n0, no00: n0, box: b.box.slice(), box0: b.box.slice() };
  });
}
function showAi(canvas, res, ks, canvas2) {
  const map = {}, ans = {}, lay = res.layout_tabel || []; (res.jawaban || []).forEach(a => map[a.no] = a);
  const hasE = lay.some(b => (b.opsi || []).includes('E'));
  ks.forEach(k => {
    const no = +k.Nomor_Soal, type = k.Tipe_Soal, L = type === 'BS' ? ['B', 'S'] : (hasE ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D']), r = map[no];
    if (type === 'BSM' || type === 'BSF') {   // B–S bertingkat: urutan butir dipertahankan ('' = tidak terbaca)
      const kn = String(k.Kunci).split(',').filter(Boolean).length;
      ans[no] = { sel: Array.from({ length: kn }, (_, i) => r && (r.sel[i] === 'B' || r.sel[i] === 'S') ? r.sel[i] : ''), doubt: !!(r && r.ragu), rt: [], type, L: ['B', 'S'], k: kn }; return;
    }
    ans[no] = { sel: r ? r.sel.filter(x => L.includes(x)) : [], doubt: !!(r && r.ragu), rt: [], type, L };
  });
  S.cur = { src: canvas, quads: [], ans, bases: [], tpl: S.tpl, ai: res, uraian: true, auto: null, bg: canvas.toDataURL('image/jpeg', 0.82), bg2: canvas2 ? canvas2.toDataURL('image/jpeg', 0.82) : '', blocks: aiBlocks(lay, ks), az: { zoom: 1, page: 1, grid: true, sel: 0, edit: false, step: 8 } };
  if (!S.cur.blocks.length) toast('AI tidak melaporkan letak tabel — jawaban tampil sebagai daftar', 'warn');
  openSheet(false); fillAiIdentity(res);
}
/* ---- Panel verifikasi visual: foto asli + grid interaktif transparan ---- */
function renderAiOverlay() {
  const box = $('#tables'), C = S.cur, A = C.az; box.className = 'block'; box.onclick = null; box.style.backgroundImage = '';
  A.step = A.step || 8;
  const bt = 'px-2 py-1 rounded-lg border text-[11px] font-bold';
  box.innerHTML = `<div class="bg-white rounded-2xl shadow-sm p-2 space-y-2">
    <div class="flex flex-wrap items-center gap-1">
      ${C.bg2 ? `<button type="button" data-ap="1" class="${bt}">Hal. 1 (grid)</button><button type="button" data-ap="2" class="${bt}">Hal. 2 (foto)</button><span class="w-1"></span>` : ''}
      ${[1, 2, 3].map(z => `<button type="button" data-az="${z}" class="${bt}">${z}×</button>`).join('')}
      <button type="button" id="aiEdit" class="${bt}">✋ Atur Grid</button>
      <label class="ml-auto flex items-center gap-1 text-[11px] font-semibold text-slate-500"><input id="aiShowGrid" type="checkbox" ${A.grid ? 'checked' : ''}>Grid</label>
    </div>
    <div id="aiScroll" class="overflow-auto rounded-xl border border-slate-200 bg-slate-100" style="max-height:62vh;-webkit-overflow-scrolling:touch">
      <div id="aiWrap" class="relative" style="width:${A.zoom * 100}%"><img id="aiImg" alt="Foto LJK" class="block w-full select-none" draggable="false"><div id="aiLayer" class="absolute inset-0"></div></div>
    </div>
    <div class="text-[11px] font-bold text-slate-500">PENYESUAIAN GRID</div>
    <p class="text-[11px] text-slate-400">Tekan “✋ Atur Grid”, lalu <b>seret blok</b> untuk menggeser dan <b>titik di pojok</b> untuk mengubah ukuran (zoom 2×–3× agar lebih presisi). Atau pakai tombol di bawah.</p>
    <div class="flex items-center gap-1.5"><select id="aiBlk" class="inp text-xs flex-1"></select><label class="text-[11px] text-slate-500">No. awal</label><input id="aiNo0" type="number" min="1" max="99" class="inp text-xs w-16"></div>
    <div class="flex items-center gap-1.5 text-[11px] text-slate-500">Langkah tombol <select id="aiStep" class="inp text-xs flex-1"><option value="3">Halus</option><option value="8">Sedang</option><option value="20">Kasar</option></select></div>
    <div id="aiAdj" class="grid grid-cols-5 gap-1 text-[11px] font-bold">
      ${[['l', '◀'], ['u', '▲'], ['d', '▼'], ['r', '▶'], ['reset', 'Reset']].map(([k, t]) => `<button type="button" data-adj="${k}" class="py-2 rounded-lg bg-slate-100 text-slate-700 active:bg-slate-200">${t}</button>`).join('')}
      ${[['w-', 'Lebar −'], ['w+', 'Lebar +'], ['h-', 'Tinggi −'], ['h+', 'Tinggi +']].map(([k, t]) => `<button type="button" data-adj="${k}" class="py-2 rounded-lg bg-slate-100 text-slate-700 active:bg-slate-200">${t}</button>`).join('')}
    </div></div>`;
  $('#aiBlk').innerHTML = C.blocks.map((b, i) => `<option value="${i}">${i + 1}. ${esc(b.judul || 'Blok')} (${b.rows}×${b.cols})</option>`).join('');
  $('#aiStep').value = String(A.step);
  const sync = () => { const b = C.blocks[A.sel]; $('#aiBlk').value = A.sel; $('#aiNo0').value = b.no0 };
  const view = () => {
    $('#aiImg').src = A.page === 2 && C.bg2 ? C.bg2 : C.bg; $('#aiWrap').style.width = A.zoom * 100 + '%';
    $$('[data-ap]').forEach(b => { const on = +b.dataset.ap === A.page; b.classList.toggle('bg-indigo-600', on); b.classList.toggle('text-white', on) });
    $$('[data-az]').forEach(b => { const on = +b.dataset.az === A.zoom; b.classList.toggle('bg-indigo-600', on); b.classList.toggle('text-white', on) });
    const ed = $('#aiEdit'); ed.classList.toggle('bg-amber-500', !!A.edit); ed.classList.toggle('text-white', !!A.edit);
    aiPaint();
  };
  $$('[data-ap]').forEach(b => b.onclick = () => { A.page = +b.dataset.ap; view() });
  $$('[data-az]').forEach(b => b.onclick = () => { A.zoom = +b.dataset.az; view() });
  $('#aiEdit').onclick = () => { A.edit = !A.edit; if (A.edit) { A.grid = true; $('#aiShowGrid').checked = true; A.page = 1 } view() };
  $('#aiShowGrid').onchange = e => { A.grid = e.target.checked; aiPaint() };
  $('#aiBlk').onchange = e => { A.sel = +e.target.value; sync(); aiPaint() };
  $('#aiStep').onchange = e => { A.step = +e.target.value };
  $('#aiNo0').onchange = e => { C.blocks[A.sel].no0 = Math.max(1, Math.round(+e.target.value) || 1); aiPaint(); recalc() };
  const cl = v => Math.max(0, Math.min(1000, v));
  const step = act => {   // tombol geser / ubah ukuran blok (satuan 0–1000 dari lebar/tinggi foto)
    const b = C.blocks[A.sel]; if (!b) return; const s = A.step; let [y0, x0, y1, x1] = b.box;
    if (act === 'reset') { b.box = b.box0.slice(); b.no0 = b.no00; sync(); return aiPaint() }
    if (act === 'l') { x0 -= s; x1 -= s } else if (act === 'r') { x0 += s; x1 += s } else if (act === 'u') { y0 -= s; y1 -= s } else if (act === 'd') { y0 += s; y1 += s }
    else if (act === 'w+') { x0 -= s; x1 += s } else if (act === 'w-') { if (x1 - x0 > 60) { x0 += s; x1 -= s } }
    else if (act === 'h+') { y0 -= s; y1 += s } else if (act === 'h-') { if (y1 - y0 > 60) { y0 += s; y1 -= s } }
    b.box = [cl(y0), cl(x0), cl(y1), cl(x1)]; aiPaint();
  };
  const adj = $('#aiAdj'); let t1 = 0, t2 = 0; const stop = () => { clearTimeout(t1); clearInterval(t2) };
  adj.onpointerdown = e => { const b = e.target.closest('[data-adj]'); if (!b) return; e.preventDefault(); const a = b.dataset.adj; step(a); if (a !== 'reset') t1 = setTimeout(() => { t2 = setInterval(() => step(a), 70) }, 350) };   // tahan = geser terus
  adj.onpointerup = adj.onpointerleave = adj.onpointercancel = stop;
  const L = $('#aiLayer'); let drag = null, raf = 0;
  L.onclick = e => {   // klik sel = tambah / ganti / batalkan jawaban (nonaktif saat mode Atur Grid)
    if (A.edit) return;
    const b = e.target.closest('button[data-b]'); if (!b) return;
    const blk = C.blocks[+b.dataset.b], no = blk.no0 + +b.dataset.r, o = blk.opsi[+b.dataset.c], a = C.ans[no]; if (!a || a.off || isBsm(a)) return;
    const i = a.sel.indexOf(o);
    if (a.type === 'PGK') { i >= 0 ? a.sel.splice(i, 1) : a.sel.push(o); a.sel.sort() } else a.sel = i >= 0 ? [] : [o];
    a.doubt = false; aiPaint(); recalc();
  };
  L.onpointerdown = e => {   // mode Atur Grid: seret blok / titik pojok
    if (!A.edit) return; const h = e.target.closest('[data-h]'); if (!h) return;
    e.preventDefault(); const bi = +h.dataset.b; A.sel = bi; sync();
    drag = { bi, h: h.dataset.h, x: e.clientX, y: e.clientY, b0: C.blocks[bi].box.slice(), id: e.pointerId };
    try { L.setPointerCapture(e.pointerId) } catch (x) { }
    aiPaint();
  };
  L.onpointermove = e => {
    if (!drag || e.pointerId !== drag.id) return; e.preventDefault();
    const w = $('#aiWrap'), dx = (e.clientX - drag.x) / (w.clientWidth || 1) * 1000, dy = (e.clientY - drag.y) / (w.clientHeight || 1) * 1000, m = 30;
    let [y0, x0, y1, x1] = drag.b0;
    if (drag.h === 'move') { const bw = x1 - x0, bh = y1 - y0, nx = Math.max(0, Math.min(1000 - bw, x0 + dx)), ny = Math.max(0, Math.min(1000 - bh, y0 + dy)); y0 = ny; x0 = nx; y1 = ny + bh; x1 = nx + bw }
    else {
      if (drag.h[0] === 't') y0 = Math.min(y1 - m, y0 + dy); else y1 = Math.max(y0 + m, y1 + dy);
      if (drag.h[1] === 'l') x0 = Math.min(x1 - m, x0 + dx); else x1 = Math.max(x0 + m, x1 + dx);
    }
    C.blocks[drag.bi].box = [cl(y0), cl(x0), cl(y1), cl(x1)];
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; aiPaint() });
  };
  L.onpointerup = L.onpointercancel = () => { if (drag) { drag = null; aiPaint() } };
  sync(); view();
}
function aiPaint() {
  const C = S.cur, L = $('#aiLayer'); if (!L || !C.blocks) return;
  const A = C.az; L.style.display = (A.grid && A.page === 1) ? '' : 'none';
  L.innerHTML = C.blocks.map((b, bi) => {
    const [y0, x0, y1, x1] = b.box; let cells = '';
    for (let r = 0; r < b.rows; r++) {
      const a = C.ans[b.no0 + r], off = !a || a.off || isBsm(a), dbt = !off && a.doubt;
      for (let c = 0; c < b.cols; c++) {
        const on = !off && a.sel.includes(b.opsi[c]);
        const bg = off ? 'rgba(100,116,139,.10)' : on ? (dbt ? 'rgba(245,158,11,.45)' : 'rgba(16,185,129,.35)') : dbt ? 'rgba(245,158,11,.16)' : 'transparent';
        cells += `<button type="button" class="p-0 m-0 border-0" data-b="${bi}" data-r="${r}" data-c="${c}" ${off ? 'disabled' : ''} style="background:${bg};box-shadow:inset 0 0 0 .5px rgba(79,70,229,.55);${A.edit ? 'pointer-events:none;' : ''}"></button>`;
      }
    }
    const sel = bi === A.sel;
    const edit = !A.edit ? '' : `<div data-h="move" data-b="${bi}" style="position:absolute;inset:0;touch-action:none;cursor:move;z-index:2"></div>`
      + `<span style="position:absolute;left:2px;top:2px;z-index:3;font-size:10px;font-weight:700;background:#4F46E5;color:#fff;border-radius:6px;padding:0 4px;pointer-events:none">${bi + 1}</span>`
      + ['tl', 'tr', 'bl', 'br'].map(k => `<div data-h="${k}" data-b="${bi}" style="position:absolute;${k[0] === 't' ? 'top' : 'bottom'}:-15px;${k[1] === 'l' ? 'left' : 'right'}:-15px;width:30px;height:30px;display:flex;align-items:center;justify-content:center;touch-action:none;z-index:4"><span style="width:14px;height:14px;border-radius:50%;background:${sel ? '#4F46E5' : '#10B981'};border:2px solid #fff;box-shadow:0 0 3px rgba(0,0,0,.55)"></span></div>`).join('');
    return `<div style="position:absolute;left:${x0 / 10}%;top:${y0 / 10}%;width:${(x1 - x0) / 10}%;height:${(y1 - y0) / 10}%;display:grid;grid-template-columns:repeat(${b.cols},1fr);grid-template-rows:repeat(${b.rows},1fr);${sel ? 'outline:2px dashed #4F46E5;outline-offset:1px;' : (A.edit ? 'outline:1px dashed #10B981;' : '')}">${cells}${edit}</div>`;
  }).join('');
}
function viewPhoto() {   // foto LJK layar penuh (gulir untuk menggeser)
  const o = document.createElement('div'); o.className = 'fixed inset-0 z-[80] bg-black overflow-auto';
  o.innerHTML = `<button type="button" class="fixed top-3 right-3 z-10 bg-white/90 rounded-full px-4 py-2 text-sm font-bold">Tutup</button><img alt="Foto LJK" src="${S.cur.bg}" style="width:220%;max-width:none">`;
  o.querySelector('button').onclick = () => o.remove(); document.body.append(o);
}
function renderAiBsm() {   // B–S bertingkat: butir a, b, c… (tulisan tangan siswa) — ketuk B / S untuk koreksi
  const C = S.cur, box = $('#tables'), nos = Object.keys(C.ans).map(Number).filter(n => isBsm(C.ans[n])).sort((a, b) => a - b); if (!nos.length) return;
  const d = document.createElement('div'); d.id = 'aiBsm'; d.className = 'col-span-2 bg-white rounded-2xl shadow-sm p-3 mt-2 space-y-1.5';
  const paint = () => {
    d.innerHTML = `<div class="text-xs font-extrabold text-sky-600">BENAR–SALAH BERTINGKAT <span class="font-medium text-slate-400">· tulisan tangan siswa (a, b, c… berurutan)</span></div>`
      + nos.map(n => { const a = C.ans[n];
        return `<div class="flex items-center gap-2 flex-wrap rounded-xl px-2 py-1.5 ${a.doubt ? 'bg-amber-50 border border-amber-200' : 'bg-slate-50'}"><span class="w-8 text-xs font-bold text-slate-500 text-right">${n}</span>`
          + a.sel.map((v, i) => `<span class="flex items-center gap-1"><span class="text-[10px] text-slate-400">${String.fromCharCode(97 + i)}</span>${['B', 'S'].map(l => `<button type="button" data-bn="${n}" data-bi="${i}" data-bl="${l}" class="w-8 h-8 rounded-lg text-xs font-bold ${v === l ? 'bg-emerald-500 text-white' : 'bg-white border border-slate-200 text-slate-500'}">${l}</button>`).join('')}</span>`).join('') + `</div>`; }).join('');
  };
  d.onclick = e => { const b = e.target.closest('button[data-bn]'); if (!b) return; const a = C.ans[+b.dataset.bn], i = +b.dataset.bi, l = b.dataset.bl; a.sel[i] = a.sel[i] === l ? '' : l; a.doubt = a.sel.some(x => !x); paint(); recalc() };
  paint(); box.append(d);
}
function renderAiGrid() {
  const box = $('#tables'); box.innerHTML = '';
  // LJK tampil di belakang jawaban terdeteksi: foto jadi latar (dipudarkan), kartu & huruf di atasnya
  box.className = 'rounded-2xl border border-slate-200 p-2';
  box.style.backgroundImage = `linear-gradient(rgba(248,250,252,.72),rgba(248,250,252,.72)), url(${S.cur.bg})`; box.style.backgroundSize = '100% 100%'; box.style.backgroundRepeat = 'no-repeat';
  const nos = Object.keys(S.cur.ans).map(Number).sort((a, b) => a - b).filter(n => !isBsm(S.cur.ans[n]));   // B–S bertingkat ditampilkan terpisah
  const list = document.createElement('div'); list.className = 'grid grid-cols-2 gap-x-1.5 gap-y-1.5';
  list.style.gridAutoFlow = 'column'; list.style.gridTemplateRows = `repeat(${Math.max(1, Math.ceil(nos.length / 2))}, auto)`;   // urut NOMOR KE BAWAH: kolom kiri 1…n/2, kolom kanan sisanya
  nos.forEach(no => {
    const a = S.cur.ans[no], row = document.createElement('div');
    row.className = 'flex items-center gap-1 min-w-0 bg-white/80 backdrop-blur-[1px] rounded-xl border border-slate-200 px-1 py-1';
    row.innerHTML = `<span class="w-5 shrink-0 text-[11px] font-bold text-slate-500 text-right">${no}</span>` + a.L.map(l => {
      const on = a.sel.includes(l);
      return `<button type="button" data-no="${no}" data-l="${l}" class="flex-1 min-w-0 max-w-[30px] h-7 rounded-lg text-xs font-bold ${on ? 'bg-emerald-500 text-white' : a.doubt && !a.sel.length ? 'bg-amber-100 text-amber-700' : 'bg-white/90 text-slate-500 border border-slate-200'}">${l}</button>`;
    }).join('');
    list.append(row);
  });
  box.append(list);
  box.onclick = e => {
    const b = e.target.closest('button[data-no]'); if (!b) return; const a = S.cur.ans[+b.dataset.no], l = b.dataset.l, i = a.sel.indexOf(l);
    if (a.type === 'PGK') { i >= 0 ? a.sel.splice(i, 1) : a.sel.push(l); a.sel.sort() } else a.sel = i >= 0 ? [] : [l];
    a.doubt = false; renderAiGrid(); recalc();
  };
}
function upsertSiswaLocal(no, nama, kelas) {   // peserta yang diinput saat scan ikut masuk Master_Siswa (server: lewat penyimpanan hasil)
  no = String(no || '').trim(); nama = String(nama || '').trim(); kelas = String(kelas || '').trim(); if (!no || !nama) return;
  const m = S.siswa.find(x => String(x.Nomor_Peserta).trim() === no);
  if (m) { if (m.Nama_Siswa !== nama || (kelas && m.Kelas !== kelas)) { m.Nama_Siswa = nama; if (kelas) m.Kelas = kelas } }
  else S.siswa.push({ Nomor_Peserta: no, Nama_Siswa: nama, Kelas: kelas, _local: true });
}
/* Hasil AI untuk siswa yang SUDAH punya hasil (ujian & nomor peserta sama): hanya skor uraian yang digabungkan */
function aiMergeUI() {
  const C = S.cur; if (!C || !C.ai) return;
  const no = $('#nopes').value.trim(), pv = no ? S.hasil.find(h => h.id_ujian === S.exam && h.nomor_peserta === no) : null;
  C.merge = pv || null; if (!pv) C.mergeFull = false;
  let b = $('#aiMergeBox');
  if (!b) { b = document.createElement('div'); b.id = 'aiMergeBox'; $('#tables').insertAdjacentElement('beforebegin', b); b.onchange = e => { if (e.target.id === 'aiMergeFull') { S.cur.mergeFull = e.target.checked; aiMergeUI(); recalc() } } }
  b.className = pv ? 'bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-3 text-xs leading-relaxed' : 'hidden';
  if (pv) b.innerHTML = `<b>✔ Hasil siswa ini sudah ada</b> (${esc(pv.nama_siswa || no)} · PG ${pv.skor_pg} · PGK ${pv.skor_pgk} · B/S ${pv.skor_bs} · nilai ${pv.total_nilai}).<br><b>Skor uraian dari AI digabungkan</b> ke hasil tersebut; jawaban pilihan ganda sebelumnya tidak diubah.`
    + `<label class="flex items-center gap-2 mt-2 font-semibold"><input id="aiMergeFull" type="checkbox" ${C.mergeFull ? 'checked' : ''}>Timpa juga jawaban PG/PGK/B–S dengan hasil baca AI</label>`;
  $('#tables').classList.toggle('hidden', !!(pv && !C.mergeFull));
  const sv = $('#btnSave'); if (sv && sv.lastChild && sv.lastChild.nodeType === 3) sv.lastChild.textContent = pv && !C.mergeFull ? 'Gabungkan Uraian & Kirim ke Sheets' : 'Simpan Hasil & Kirim ke Sheets';
}
function mergeCalc(h, es, em) {   // nilai gabungan = skor objektif lama + skor uraian baru (aman bila detail per soal tidak ada)
  if (h.detail && Object.keys(h.detail).length) { const h2 = Object.assign({}, h, { essay: es, maks_essay: em }); reconcile(h2); return h2 }
  const r0 = score({}, h.id_ujian), obj = (+h.skor_pg || 0) + (+h.skor_pgk || 0) + (+h.skor_bs || 0), mx = r0 ? r0.max : 0;
  return Object.assign({}, h, { essay: es, maks_essay: em, total_nilai: mx ? +((em > 0 ? (obj + es) / (mx + em) : obj / mx) * 100).toFixed(2) : h.total_nilai });
}
function saveMerge(no) {   // gabungkan skor uraian ke hasil yang sudah ada (detail PG/PGK/B–S tetap)
  const h = S.hasil.find(x => x.id_ujian === S.exam && x.nomor_peserta === no); if (!h) return toast('Hasil siswa tidak ditemukan', 'err');
  const em = +(S.essayMax[S.exam] || 0), es = essayVal(), nm = $('#nama').value.trim(), kl = $('#kelas').value.trim();
  h.essay = es; h.maks_essay = em; if (nm) h.nama_siswa = nm; if (kl) h.kelas = kl;
  const h2 = mergeCalc(h, es, em); ['skor_pg', 'skor_pgk', 'skor_bs', 'total_nilai', 'detail'].forEach(k => { if (h2[k] !== undefined) h[k] = h2[k] });   // total = hasil lama + skor uraian
  h.synced = false; h.timestamp = new Date().toISOString();
  upsertSiswaLocal(no, h.nama_siswa, h.kelas); save(); closeSheet(); status();
  toast(`Skor uraian ${es} digabungkan ke hasil ${h.nama_siswa || no} (nilai ${h.total_nilai})`);
  if (!S.url) toast('Atur URL Web App agar bisa terkirim', 'warn'); else if (!navigator.onLine) toast('Offline — tersimpan di perangkat, terkirim otomatis saat online', 'warn'); else sync(true);
}

/* ===== Panel Verifikasi ===== */
function openSheet(keep) {
  renderTables();
  if (!keep) { ['#nopes', '#nama', '#kelas'].forEach(i => $(i).value = ''); $('#lookup').textContent = ''; $('#essayIn').value = '0' }   // 'keep': proses ulang dari editor sudut, isian guru dipertahankan
  $('#essayBox').classList.toggle('hidden', !S.cur.uraian); $('#btnMan').classList.toggle('hidden', !!(S.cur.ai && !S.cur.quads.length));
  const nt = $('#aiNote'); if (nt && !S.cur.ai) nt.classList.add('hidden');
  const mb = $('#aiMergeBox'); if (mb) mb.classList.add('hidden'); $('#tables').classList.remove('hidden');   // sisa mode gabung dari scan AI sebelumnya
  const pb = $('#prevBox'); if (pb) pb.classList.toggle('hidden', !!S.cur.ai);   // mode AI: foto sudah ada di panel grid
  const sv = $('#btnSave'); if (sv && sv.lastChild && sv.lastChild.nodeType === 3) sv.lastChild.textContent = S.cur.ai ? 'Simpan Hasil & Kirim ke Sheets' : 'Simpan';
  drawPrev(); recalc(); $('#sheet').classList.remove('translate-y-full'); icons();
}
function closeSheet() { $('#sheet').classList.add('translate-y-full') }
function drawPrev() {   // pratinjau foto: hanya area tabel, garis tipis + titik sudut = hasil deteksi
  if (!S.cur.quads.length) { const c0 = $('#prev'), s0 = S.cur.src; c0.width = s0.width; c0.height = s0.height; c0.getContext('2d').drawImage(s0, 0, 0); return }   // mode AI: foto utuh
  const c = $('#prev'), s = S.cur.src, Q = S.cur.quads, xs = Q.flat().map(p => p[0]), ys = Q.flat().map(p => p[1]);
  const mg = 0.03 * Math.max(s.width, s.height), x0 = Math.max(0, Math.min(...xs) - mg), y0 = Math.max(0, Math.min(...ys) - mg);
  const x1 = Math.min(s.width, Math.max(...xs) + mg), y1 = Math.min(s.height, Math.max(...ys) + mg), k = Math.min(1, 560 / (x1 - x0));
  c.width = Math.round((x1 - x0) * k); c.height = Math.round((y1 - y0) * k);
  const x = c.getContext('2d'); x.drawImage(s, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
  Q.forEach(q => {
    x.beginPath(); q.forEach((p, i) => { const X = (p[0] - x0) * k, Y = (p[1] - y0) * k; i ? x.lineTo(X, Y) : x.moveTo(X, Y) }); x.closePath();
    x.strokeStyle = '#10B981'; x.lineWidth = 1.5; x.stroke();
    q.forEach(p => { x.beginPath(); x.arc((p[0] - x0) * k, (p[1] - y0) * k, 4, 0, 7); x.fillStyle = '#10B981'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.stroke() });
  });
}
function renderTables() {
  const box = $('#tables'), T = TPLS[S.cur.tpl]; box.innerHTML = '';
  if (S.cur.ai) {   // Mode AI: foto asli + grid transparan (cadangan: daftar jawaban bila AI tak melaporkan letak tabel)
    if (S.cur.blocks && S.cur.blocks.length) renderAiOverlay(); else { box.className = 'grid grid-cols-2 gap-2'; renderAiGrid() }
    return renderAiBsm();
  }
  box.className = 'grid grid-cols-2 gap-2'; box.onclick = null; box.style.backgroundImage = '';
  S.cur.bases.forEach((b, t) => {
    const c = document.createElement('canvas'); c.width = b.width; c.height = b.height;
    c.className = 'rounded-xl border border-slate-200 bg-white ' + T.tables[t].cls;
    c.onclick = e => tap(e, t, c); box.append(c); S.cur['c' + t] = c; draw(t);
  });
}
function draw(t) {
  const sp = TPLS[S.cur.tpl].tables[t], c = S.cur['c' + t], x = c.getContext('2d');
  x.drawImage(S.cur.bases[t], 0, 0); x.lineWidth = 3; x.fillStyle = 'rgba(16,185,129,.4)'; x.strokeStyle = '#10B981';
  for (let r = 1; r <= sp.n; r++) {
    const a = S.cur.ans[sp.first + r - 1];
    if (a.doubt && !a.sel.length && !a.off) { const q0 = cell(sp, r, 1), q1 = cell(sp, r, sp.m); x.strokeStyle = '#F59E0B'; x.lineWidth = 3; x.strokeRect(q0.x * c.width + 2, q0.y * c.height + 2, (q1.x + q1.w - q0.x) * c.width - 4, q0.h * c.height - 4); x.strokeStyle = '#10B981' }   // AI ragu/kosong
    a.L.forEach((l, i) => {
      if (!a.sel.includes(l)) return;
      const q = cell(sp, r, i + 1), X = q.x * c.width + 3, Y = q.y * c.height + 3, w = q.w * c.width - 6, h = q.h * c.height - 6;
      x.fillRect(X, Y, w, h); x.strokeRect(X, Y, w, h);
    });
  }
}
function tap(e, t, c) {
  const sp = TPLS[S.cur.tpl].tables[t], r0 = c.getBoundingClientRect();
  const fx = (e.clientX - r0.left) / r0.width, fy = (e.clientY - r0.top) / r0.height;
  let row = 0, col = 0;   // sel yang tersentuh (mendukung batas baris/kolom eksplisit)
  for (let r = 1; r <= sp.n; r++) for (let c2 = 1; c2 <= sp.m; c2++) { const q = cell(sp, r, c2); if (fx >= q.x && fx < q.x + q.w && fy >= q.y && fy < q.y + q.h) { row = r; col = c2 } }
  if (!row) return;
  const a = S.cur.ans[sp.first + row - 1]; if (a.off) return;   // nomor tanpa kunci tidak bisa diubah
  const l = a.L[col - 1], i = a.sel.indexOf(l);
  if (a.type === 'PGK') { i >= 0 ? a.sel.splice(i, 1) : a.sel.push(l); a.sel.sort() } else a.sel = i >= 0 ? [] : [l];
  a.doubt = false; draw(t); recalc();
}
const essayRaw = () => Math.max(0, num($('#essayIn').value) || 0);
const essayVal = () => { const em = +(S.essayMax[S.exam] || 0), v = essayRaw(); return em > 0 ? Math.min(v, em) : v };
function recalc() {
  const T = TPLS[S.cur.tpl], r = S.cur.score = score(S.cur.ans, S.exam), em = +(S.essayMax[S.exam] || 0), es = S.cur.uraian ? essayVal() : 0;
  if (S.cur.merge && !S.cur.mergeFull) {   // mode gabung: nilai = hasil lama + skor uraian baru
    const h2 = mergeCalc(S.cur.merge, es, em);
    S.cur.total = h2.total_nilai; $('#sc').textContent = (+h2.total_nilai).toFixed(1); $('#scd').textContent = `PG ${h2.skor_pg} · PGK ${h2.skor_pgk} · B/S ${h2.skor_bs} · Uraian ${es} (gabungan)`;
    if (S.cur.uraian) $('#essayHint').textContent = em > 0 ? (essayRaw() > em ? `Melebihi maks ${em} — dihitung ${em}.` : `Maks ${em} — digabungkan ke nilai akhir.`) : 'Skor maks uraian belum diatur: skor dicatat saja. Atur di Rekap → Skor Maks Essay.';
    return;
  }
  let tot = r ? r.total : 0;
  if (r && S.cur.uraian && em > 0) tot = (r.PG + r.PGK + r.BS + es) / (r.max + em) * 100;   // sama dengan reconcile() di rekap
  S.cur.total = tot;
  $('#sc').textContent = r ? tot.toFixed(1) : '–';
  $('#scd').textContent = r ? `PG ${r.PG} · PGK ${r.PGK} · B/S ${r.BS}` + (S.cur.uraian ? ` · Uraian ${es}` : '') : 'Kunci ujian belum dimuat';
  if (S.cur.uraian) $('#essayHint').textContent = em > 0 ? (essayRaw() > em ? `Melebihi maks ${em} — dihitung ${em}.` : `Maks ${em} — ikut dihitung ke nilai akhir.`) : 'Skor maks uraian belum diatur: skor dicatat saja (belum masuk nilai). Atur di Rekap → Skor Maks Essay.';
  const on = Object.values(S.cur.ans).filter(a => !a.off);
  $('#dbt').textContent = `${on.filter(a => a.sel.some(Boolean)).length}/${on.length} soal terisi`;
}
$('#essayIn').oninput = () => { if (S.cur) recalc() };
$('#nopes').oninput = () => {
  const v = $('#nopes').value.trim(), s = S.siswa.find(x => String(x.Nomor_Peserta).trim() === v);
  if (s) { $('#nama').value = s.Nama_Siswa; $('#kelas').value = s.Kelas }
  $('#lookup').textContent = v ? (s ? '✓ Siswa ditemukan' : 'Tidak ada di Master_Siswa — isi nama manual') : '';
  $('#lookup').style.color = s ? '#059669' : '#D97706';
  if (S.cur && S.cur.uraian) {   // siswa sudah pernah disimpan: pakai skor uraian tersimpan agar tidak tertimpa 0
    const pv = S.hasil.find(h => h.id_ujian === S.exam && h.nomor_peserta === v);
    if (pv && pv.essay != null && essayRaw() === 0) { $('#essayIn').value = String(pv.essay); recalc() }
  }
  if (S.cur && S.cur.ai) { aiMergeUI(); recalc() }   // siswa sudah punya hasil -> mode gabung uraian
};
$('#btnClose').onclick = closeSheet;
$('#prev').onclick = $('#btnMan').onclick = () => { if (S.cur.ai && !S.cur.quads.length) return viewPhoto(); closeSheet(); openEditor(S.cur.src, S.cur.quads, { fromSheet: true, auto: S.cur.auto }) };
$('#btnSave').onclick = () => {
  const no = $('#nopes').value.trim(); if (!no) return toast('Isi Nomor Peserta dulu', 'warn');
  if (S.cur.ai && S.cur.merge && !S.cur.mergeFull) return saveMerge(no);   // hasil sudah ada: hanya skor uraian yang digabungkan
  const r = S.cur.score; if (!r) return toast('Kunci jawaban ujian ini belum ada', 'err');
  const T = TPLS[S.cur.tpl], em = +(S.essayMax[S.exam] || 0), es = S.cur.uraian ? essayVal() : null;
  const tot = (S.cur.uraian && em > 0) ? (r.PG + r.PGK + r.BS + es) / (r.max + em) * 100 : r.total;
  const it = { id_ujian: S.exam, nomor_peserta: no, nama_siswa: $('#nama').value.trim(), kelas: $('#kelas').value.trim(), skor_pg: r.PG, skor_pgk: r.PGK, skor_bs: r.BS, total_nilai: +tot.toFixed(2), detail: r.det, essay: es, maks_essay: em, timestamp: new Date().toISOString(), synced: false };
  const prev = S.hasil.find(h => h.id_ujian === it.id_ujian && h.nomor_peserta === no); if (prev && es === null) it.essay = prev.essay ?? null;
  S.hasil = S.hasil.filter(h => !(h.id_ujian === it.id_ujian && h.nomor_peserta === no)); S.hasil.push(it);
  S.hDel = S.hDel.filter(k => k !== it.id_ujian + '|' + no);
  upsertSiswaLocal(no, it.nama_siswa, it.kelas);   // peserta baru / data yang diubah masuk Master_Siswa
  save(); closeSheet(); status();
  if (!S.url) toast('Tersimpan di perangkat — atur URL Web App agar bisa terkirim', 'warn');
  else if (!navigator.onLine) toast('Offline — tersimpan di perangkat, akan terkirim otomatis saat online', 'warn');
  else { toast('Mengirim ke Google Sheets…', 'info'); sync(true) }   // langsung kirim, bukan menunggu antrean
};

/* ===== Editor Sudut Tabel: seret titik (sentuh & mouse), kaca pembesar, proses ulang ===== */
const DOT_R = 10, HIT_R = 32, LOUPE = 120, LOUPE_MAG = 3.2;   // radius titik 10px; area sentuh 32px; loupe 120px perbesaran 3,2x
const cloneQ = q => q.map(t => t.map(p => [p[0], p[1]]));
const defQuads = (T, w, h) => (T.guide || T.defQ).map(t => t.map(([x, y]) => [x * w, y * h]));
function quadOk(q) {   // cembung & tidak berpilin (bowtie) & tidak terlalu kecil
  let sg = 0, area = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cr === 0) return false; if (sg && Math.sign(cr) !== sg) return false; sg = Math.sign(cr); area += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area) / 2 > 400;
}
function openEditor(src, quads, opt) {
  opt = opt || {}; const T = TPLS[S.tpl];
  S.man = { src, T, quads: quads ? cloneQ(quads) : defQuads(T, src.width, src.height), auto: opt.auto ? cloneQ(opt.auto) : (quads ? cloneQ(quads) : null), fromSheet: !!opt.fromSheet, zoom: '1', drag: null, k: 1, ds: 1 };
  const b = $('#manBase'); b.width = src.width; b.height = src.height; b.getContext('2d').drawImage(src, 0, 0);
  $('#manT').textContent = `Atur Sudut Tabel · ${T.short} (${T.n} tabel)`;
  $('#man').classList.remove('hidden'); mZoomBtns(); mLayout();
  const ps = S.man.quads.flat(), box = $('#manBox'), k = S.man.k;   // pusatkan tampilan ke area tabel
  box.scrollLeft = Math.max(0, (Math.min(...ps.map(p => p[0])) + Math.max(...ps.map(p => p[0]))) / 2 * k - box.clientWidth / 2);
  box.scrollTop = Math.max(0, (Math.min(...ps.map(p => p[1])) + Math.max(...ps.map(p => p[1]))) / 2 * k - box.clientHeight / 2);
}
function mLayout() {
  const m = S.man; if (!m) return;
  const box = $('#manBox'), W = m.src.width, H = m.src.height, bw = box.clientWidth, bh = box.clientHeight;
  const kk = m.zoom === 'fit' ? Math.min(bw / W, bh / H) : bw / W * (+m.zoom), cw = Math.round(W * kk), ch = Math.round(H * kk);
  $('#manWrap').style.width = cw + 'px'; $('#manWrap').style.height = ch + 'px';
  [$('#manBase'), $('#manC')].forEach(c => { c.style.width = cw + 'px'; c.style.height = ch + 'px' });
  const o = $('#manC'); m.k = (o.clientWidth || cw) / W;   // skala piksel gambar asli (naturalWidth) -> layar (clientWidth)
  m.ds = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(cw, ch)); o.width = Math.round(cw * m.ds); o.height = Math.round(ch * m.ds);
  mDraw();
}
function mZoomBtns() { $$('[data-mz]').forEach(b => b.classList.toggle('!bg-indigo-500', b.dataset.mz === S.man.zoom)) }
$$('[data-mz]').forEach(b => b.onclick = () => {
  const m = S.man; if (!m) return; const box = $('#manBox'), wr = $('#manWrap');
  const fx = (box.scrollLeft + box.clientWidth / 2) / (wr.offsetWidth || 1), fy = (box.scrollTop + box.clientHeight / 2) / (wr.offsetHeight || 1);
  m.zoom = b.dataset.mz; mZoomBtns(); mLayout();
  box.scrollLeft = fx * wr.offsetWidth - box.clientWidth / 2; box.scrollTop = fy * wr.offsetHeight - box.clientHeight / 2;
});
function mDraw() {
  const m = S.man; if (!m) return; const c = $('#manC'), x = c.getContext('2d'), k = m.k, ds = m.ds;
  x.setTransform(ds, 0, 0, ds, 0, 0); x.clearRect(0, 0, c.width / ds, c.height / ds); x.lineJoin = 'round';
  m.quads.forEach((q, t) => {   // garis tipis tiap tabel
    const P = q.map(p => [p[0] * k, p[1] * k]);
    x.beginPath(); P.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath();
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 3.5; x.stroke(); x.strokeStyle = '#10B981'; x.lineWidth = 1.5; x.stroke();
    const cx = P.reduce((s, p) => s + p[0], 0) / 4, cy = P.reduce((s, p) => s + p[1], 0) / 4, tx = m.T.names[t];
    x.font = '700 12px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; const tw = x.measureText(tx).width + 14;
    x.fillStyle = 'rgba(15,23,42,.7)'; x.fillRect(cx - tw / 2, cy - 11, tw, 22); x.fillStyle = '#fff'; x.fillText(tx, cx, cy);
  });
  const dots = []; m.quads.forEach((q, t) => q.forEach((p, i) => dots.push([t, i, p[0] * k, p[1] * k])));
  dots.sort((a, b) => (m.drag && m.drag.t === b[0] && m.drag.i === b[1]) - (m.drag && m.drag.t === a[0] && m.drag.i === a[1]));   // titik aktif digambar terakhir
  dots.forEach(([t, i, X, Y]) => {
    const on = m.drag && m.drag.t === t && m.drag.i === i;
    x.beginPath(); x.arc(X, Y, DOT_R, 0, 7); x.fillStyle = on ? '#4F46E5' : '#10B981'; x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 4; x.fill(); x.shadowBlur = 0;
    x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke();
  });
}
function mHit(cx, cy) {   // titik terdekat dalam radius area sentuh
  const m = S.man, r = $('#manC').getBoundingClientRect(), px = cx - r.left, py = cy - r.top; let best = null;
  m.quads.forEach((q, t) => q.forEach((p, i) => {
    const X = p[0] * m.k, Y = p[1] * m.k, d = Math.hypot(X - px, Y - py);
    if (d <= HIT_R && (!best || d < best.d)) best = { t, i, d, ox: X - px, oy: Y - py };
  }));
  return best;
}
function mGrab(h, cx, cy, id) { S.man.drag = { t: h.t, i: h.i, ox: h.ox, oy: h.oy, id }; mMove(cx, cy) }   // selisih jari-titik dipertahankan: titik tidak melompat
function mMove(cx, cy) {
  const m = S.man, d = m.drag; if (!d) return; const r = $('#manC').getBoundingClientRect();
  const nx = Math.min(m.src.width, Math.max(0, (cx - r.left + d.ox) / m.k)), ny = Math.min(m.src.height, Math.max(0, (cy - r.top + d.oy) / m.k));
  m.quads[d.t][d.i] = [nx, ny]; mDraw(); mLoupe(nx, ny, cx);
}
function mRelease() { const m = S.man; if (!m || !m.drag) return; m.drag = null; $('#manLoupe').classList.add('hidden'); mDraw() }
function mLoupe(nx, ny, cx) {   // kaca pembesar di sudut atas layar, di sisi yang berlawanan dengan jari
  const m = S.man, L = $('#manLoupe'), g = L.getContext('2d'), N = L.width, rs = LOUPE / (m.k * LOUPE_MAG);
  L.classList.remove('hidden'); const left = cx >= innerWidth / 2; L.style.left = left ? '8px' : 'auto'; L.style.right = left ? 'auto' : '8px';
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.drawImage(m.src, nx - rs / 2, ny - rs / 2, rs, rs, 0, 0, N, N);
  g.strokeStyle = 'rgba(255,0,80,.9)'; g.lineWidth = 2; g.beginPath();
  g.moveTo(N / 2, 0); g.lineTo(N / 2, N / 2 - 8); g.moveTo(N / 2, N / 2 + 8); g.lineTo(N / 2, N);
  g.moveTo(0, N / 2); g.lineTo(N / 2 - 8, N / 2); g.moveTo(N / 2 + 8, N / 2); g.lineTo(N, N / 2); g.stroke();
  g.beginPath(); g.arc(N / 2, N / 2, 3, 0, 7); g.stroke();
}
(() => {
  const ov = $('#manC');
  ov.addEventListener('touchstart', e => {
    const m = S.man; if (!m || m.drag) return; const t = e.changedTouches[0], h = mHit(t.clientX, t.clientY);
    if (!h) return;   // bukan titik: biarkan gulir bawaan (geser foto)
    e.preventDefault(); mGrab(h, t.clientX, t.clientY, t.identifier);
  }, { passive: false });
  ov.addEventListener('touchmove', e => {
    const m = S.man; if (!m || !m.drag) return; const t = [...e.touches].find(x => x.identifier === m.drag.id); if (!t) return;
    e.preventDefault(); mMove(t.clientX, t.clientY);
  }, { passive: false });
  const end = e => { const m = S.man; if (!m || !m.drag) return; if (![...e.changedTouches].some(x => x.identifier === m.drag.id)) return; e.preventDefault(); mRelease() };
  ov.addEventListener('touchend', end, { passive: false }); ov.addEventListener('touchcancel', end, { passive: false });
  ov.addEventListener('mousedown', e => { const m = S.man; if (!m || e.button) return; const h = mHit(e.clientX, e.clientY); if (!h) return; e.preventDefault(); mGrab(h, e.clientX, e.clientY, 'mouse') });
  window.addEventListener('mousemove', e => { const m = S.man; if (!m) return; if (m.drag) mMove(e.clientX, e.clientY); else if (e.target === ov) ov.style.cursor = mHit(e.clientX, e.clientY) ? 'grab' : 'default' });
  window.addEventListener('mouseup', mRelease);
  ov.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('resize', () => { if (S.man) mLayout() });
})();
$('#manReset').onclick = () => { const m = S.man; if (!m) return; m.quads = m.auto ? cloneQ(m.auto) : defQuads(m.T, m.src.width, m.src.height); mDraw() };
$('#manCancel').onclick = () => { const m = S.man; S.man = null; $('#man').classList.add('hidden'); $('#manLoupe').classList.add('hidden'); if (m && m.fromSheet && S.cur) $('#sheet').classList.remove('translate-y-full') };
$('#manGo').onclick = () => {   // Proses Ulang / Koreksi: warpPerspective + baca grid dengan titik sudut terbaru
  const m = S.man; if (!m) return;
  const bad = m.quads.findIndex(q => !quadOk(q)); if (bad >= 0) return toast(`Titik tabel ${bad + 1} bersilangan / terlalu kecil — rapikan dulu`, 'warn');
  S.man = null; $('#man').classList.add('hidden'); $('#manLoupe').classList.add('hidden');
  try { finish(m.src, m.quads, m.fromSheet, m.auto) } catch (e) { console.error(e); toast('Gagal memproses: ' + e.message, 'err') }
};

/* ===== Kunci, Rekap, Pengaturan ===== */
function fillExam() {
  const ex = exams(); if (!ex.includes(S.exam)) S.exam = ex[0] || '';
  if (S.exam) S.tpl = tplOf(S.exam); if (!TPLS[S.tpl]) S.tpl = 'asat';   // template mengikuti ujian aktif
  $$('.examSel').forEach(s => {
    s.innerHTML = ex.length ? ex.map(e => `<option ${e === S.exam ? 'selected' : ''}>${esc(e)}</option>`).join('') : '<option value="">(belum ada kunci — muat di Pengaturan)</option>';
    s.onchange = () => { S.exam = s.value; save(); fillExam(); renderKunci() };
  });
  fillTpl();
}
/* Template per ujian: pilihan guru, tersimpan di perangkat (bawaan ASAT) */
const catT = t => (t === 'BSM' || t === 'BSF') ? 'BS' : t;   // B–S bertingkat dihitung sebagai kategori B–S
const isBsm = a => !!a && (a.type === 'BSM' || a.type === 'BSF');
const kunciTpl = ex => S.kunci.some(k => k.ID_Ujian === ex && (k.Tipe_Soal === 'BSM' || k.Tipe_Soal === 'BSF')) ? 'bebas' : null;   // B–S bertingkat hanya ada di template Bebas
//   // ASAT & ASAS berjenis soal sama (1-20 PG, 21-40 PGK, 41-45 B/S): template murni pilihan guru
const tplOf = ex => (ex && TPLS[S.tplMap[ex]] ? S.tplMap[ex] : ex && kunciTpl(ex)) || 'asat';
function typeFn(ex) {   // jenis soal per nomor: dari Tipe_Soal kunci, cadangan aturan template
  const m = new Map(S.kunci.filter(k => k.ID_Ujian === ex).map(k => [+k.Nomor_Soal, k.Tipe_Soal])), T = TPLS[tplOf(ex)];
  return n => m.get(n) || T.type(n);
}
function fillTpl() {
  const opts = Object.values(TPLS).map(t => `<option value="${t.id}">${esc(t.label)}</option>`).join('');
  $$('.tplSel,.tplOpt').forEach(s => { if (s.dataset.f !== '1') { s.innerHTML = opts; s.dataset.f = '1' } });
  $$('.tplSel').forEach(s => { s.value = S.tpl; s.onchange = () => setTpl(s.value) });
  $('#camHint').textContent = S.mode === 'ai' ? 'Mode Cerdas AI: isi dulu kunci di tab Kunci. Foto Halaman 1 (depan) dengan tulisan jelas & cahaya cukup, lalu pilih tambah Halaman 2 (balik kertas) atau langsung proses.' : TPLS[S.tpl].hint; drawGuide(); applyMode();
}
function setTpl(id) {
  if (!TPLS[id]) return;
  S.tpl = id; if (S.exam) S.tplMap[S.exam] = id; save(); renderKunci();
  const kt = S.exam && kunciTpl(S.exam); if (kt && kt !== id) toast(`Kunci ujian ini berformat ${TPLS[kt].short} — pilih template yang sama dengan LJK yang dipindai`, 'warn');
}
function renderKunci() {
  fillExam();
  const ks = S.kunci.filter(k => k.ID_Ujian === S.exam).sort((a, b) => a.Nomor_Soal - b.Nomor_Soal);
  const col = { PG: 'bg-indigo-50 text-indigo-700', PGK: 'bg-violet-50 text-violet-700', BS: 'bg-sky-50 text-sky-700' };
  $('#kInfo').textContent = ks.length ? `${ks[0].Mata_Pelajaran} · ${ks.length} soal (PG ${ks.filter(k => k.Tipe_Soal === 'PG').length} · PGK ${ks.filter(k => k.Tipe_Soal === 'PGK').length} · B–S ${ks.filter(k => catT(k.Tipe_Soal) === 'BS').length}) · LJK ${TPLS[tplOf(S.exam)].short}${S.kPend[S.exam] ? ' · menunggu sinkron' : ''}` : 'Belum ada kunci. Tekan "+ Ujian Baru" untuk membuat, atau muat dari server di Pengaturan.';
  $('#kEdit').disabled = $('#kDel').disabled = !S.exam;
  $('#kGrid').innerHTML = ks.map(k => `<div class="rounded-xl py-2 text-center ${col[catT(k.Tipe_Soal)] || ''}"><div class="text-[10px] opacity-60">${esc(k.Nomor_Soal)}</div><div class="font-bold text-sm">${esc(/^BS[MF]$/.test(k.Tipe_Soal) ? String(k.Kunci).replace(/,/g, '') : k.Kunci)}</div></div>`).join('');
}
/* ===== Rekap: tabel, Excel, PDF ===== */
const MAXQ = 60;   // nomor soal maksimum (template bebas)
const ALL = Array.from({ length: 45 }, (_, i) => i + 1);
// Nomor soal yang punya kunci pada ujian itu (ujian boleh lebih sedikit dari kapasitas LJK)
function numsOf(ex) {
  const s = new Set(S.kunci.filter(k => k.ID_Ujian === ex).map(k => +k.Nomor_Soal).filter(n => n >= 1 && n <= MAXQ));
  return s.size ? [...s].sort((a, b) => a - b) : ALL;
}
function totOf(ex) { const t = { PG: 0, PGK: 0, BS: 0 }, ty = typeFn(ex); numsOf(ex).forEach(n => t[catT(ty(n))]++); return t }
const frac = (r, t) => r.tot[t] ? `${r.ok[t].length}/${r.tot[t]}` : '–';
const norm = s => String(s || '').split(',').map(t => t.trim()).filter(Boolean).sort().join(',');
// Hitung ulang skor dari rincian jawaban + nilai essay (aturan PGK terbaru, skor maks essay). true bila ada yang berubah.
function reconcile(h) {
  const ans = {}, d = h.detail || {};
  Object.keys(d).forEach(n => ans[n] = { sel: d[n].j ? String(d[n].j).split(',') : [] });
  const r = score(ans, h.id_ujian); if (!r) return false;
  const em = h.maks_essay != null ? +h.maks_essay : +(S.essayMax[h.id_ujian] || 0), es = h.essay == null || h.essay === '' ? 0 : +h.essay, obj = r.PG + r.PGK + r.BS;
  const nv = { skor_pg: r.PG, skor_pgk: r.PGK, skor_bs: r.BS, total_nilai: +((em > 0 ? (obj + es) / (r.max + em) : obj / r.max) * 100).toFixed(2) };
  const ch = Object.keys(nv).some(k => h[k] !== nv[k]);
  if (ch) { Object.assign(h, nv); h.detail = r.det; h.synced = false }
  return ch;
}
function analyze(h) {
  const d = h.detail || {}, act = new Set(numsOf(h.id_ujian)), ans = [], st = [], ok = { PG: [], PGK: [], BS: [] }, part = [], ty = typeFn(h.id_ujian);
  for (let n = 1; n <= MAXQ; n++) {
    if (!act.has(n)) { ans.push(''); st.push('na'); continue }   // nomor di luar soal ujian ini
    const x = d[n] || { j: '', k: '' }, j = x.j || '', J = norm(j).split(',').filter(Boolean), K = norm(x.k).split(',').filter(Boolean);
    let s = 'kosong';
    if (ty(n) === 'BSM' || ty(n) === 'BSF') {
      const JJ = String(j).split(','), KK = String(x.k).split(','), hit = KK.filter((t, i) => JJ[i] === t).length;
      s = JJ.every(t => !t || t === '?') ? 'kosong' : hit === KK.length ? 'benar' : (ty(n) === 'BSM' && hit) ? 'sebagian' : 'salah';
    } else if (j) {
      if (ty(n) === 'PGK') { const hit = J.filter(t => K.includes(t)).length; s = hit && hit >= K.length ? 'benar' : hit ? 'sebagian' : 'salah' }
      else s = j === norm(x.k) ? 'benar' : 'salah';
    }
    ans.push(ty(n) === 'BSM' || ty(n) === 'BSF' ? String(j).replace(/,/g, '') : j); st.push(s); if (s === 'benar') ok[catT(ty(n))].push(n); if (s === 'sebagian') part.push(n);
  }
  return { h, nama: h.nama_siswa || '(tanpa nama)', no: String(h.nomor_peserta), kelas: h.kelas || '', nilai: h.total_nilai, ujian: h.id_ujian, ans, st, ok, part, tot: totOf(h.id_ujian) };
}
const nm = (a, b) => a.nama.localeCompare(b.nama, 'id');
const SORTS = {
  'time-desc': (a, b) => (b.h.timestamp || '').localeCompare(a.h.timestamp || ''),
  'time-asc': (a, b) => (a.h.timestamp || '').localeCompare(b.h.timestamp || ''),
  'name-asc': nm, 'name-desc': (a, b) => nm(b, a),
  'no-asc': (a, b) => a.no.localeCompare(b.no, undefined, { numeric: true }),
  'kelas-no': (a, b) => a.kelas.localeCompare(b.kelas, 'id', { numeric: true }) || a.no.localeCompare(b.no, undefined, { numeric: true }) || nm(a, b),
  'kelas': (a, b) => a.kelas.localeCompare(b.kelas, 'id', { numeric: true }) || nm(a, b),
  'score-desc': (a, b) => b.nilai - a.nilai || nm(a, b), 'score-asc': (a, b) => a.nilai - b.nilai || nm(a, b)
};
function rekapRows() {
  const ex = S.rExam || '*';
  const kf = S.rKelas || '*';
  return S.hasil.filter(h => (ex === '*' || h.id_ujian === ex) && (kf === '*' || (h.kelas || '').trim() === (kf === '__none' ? '' : kf))).map(analyze).sort(SORTS[S.rSort] || SORTS['kelas-no']);
}
function viewNums(R) {   // nomor yang ditampilkan = gabungan nomor berkunci dari ujian pada tabel
  const s = new Set(); [...new Set(R.map(r => r.ujian))].forEach(e => numsOf(e).forEach(n => s.add(n)));
  return [...s].sort((a, b) => a - b);
}
function kunciRow() {   // kunci (array 45, indeks n-1) bila rekap menampilkan satu ujian saja
  let ex = S.rExam; if (!ex || ex === '*') { const e = exams(); ex = e.length === 1 ? e[0] : ''; if (!ex || !S.hasil.every(h => h.id_ujian === ex)) return null }
  const k = Array(MAXQ).fill('');
  S.kunci.filter(x => x.ID_Ujian === ex).forEach(x => { const n = +x.Nomor_Soal; if (n >= 1 && n <= MAXQ) k[n - 1] = String(x.Kunci) });
  return k.some(Boolean) ? k : null;
}
const ST_CLS = { benar: 'bg-emerald-50 text-emerald-700', salah: 'bg-rose-50 text-rose-600', sebagian: 'bg-amber-50 text-amber-600', kosong: 'text-slate-300', na: 'bg-slate-50' };
function renderRekap() {
  if (S.hasil.map(reconcile).some(Boolean)) { save(); status() }
  const sc = $('#rList').firstElementChild ? $('#rList').firstElementChild.scrollLeft : 0;
  const exs = [...new Set(S.hasil.map(h => h.id_ujian))];
  if (S.rExam !== '*' && !exs.includes(S.rExam)) S.rExam = '*';
  $('#rExam').innerHTML = `<option value="*">Semua ujian</option>` + exs.map(e => `<option ${e === S.rExam ? 'selected' : ''}>${esc(e)}</option>`).join('');
  $('#rExam').onchange = e => { S.rExam = e.target.value; renderRekap() };
  if (!$('#rKelas')) { const sel = document.createElement('select'); sel.id = 'rKelas'; sel.className = 'inp text-sm flex-1 min-w-[120px]'; sel.setAttribute('aria-label', 'Filter kelas'); $('#rExam').after(sel) }   // dibuat dari JS bila index.html lama masih di cache
  if (!$('#rSort option[value="kelas-no"]')) { const o = document.createElement('option'); o.value = 'kelas-no'; o.textContent = 'Kelas, lalu nomor peserta'; $('#rSort').prepend(o) }
  const kls = [...new Set(S.hasil.filter(h => S.rExam === '*' || h.id_ujian === S.rExam).map(h => (h.kelas || '').trim()))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  if (S.rKelas !== '*' && !kls.includes(S.rKelas === '__none' ? '' : S.rKelas)) S.rKelas = '*';
  $('#rKelas').innerHTML = `<option value="*">Semua kelas</option>` + kls.map(k => `<option value="${k || '__none'}" ${(k || '__none') === S.rKelas ? 'selected' : ''}>${k ? 'Kelas ' + esc(k) : '(tanpa kelas)'}</option>`).join('');
  $('#rKelas').onchange = e => { S.rKelas = e.target.value; renderRekap() };
  $('#rSort').value = SORTS[S.rSort] ? S.rSort : 'kelas-no';
  $('#rSort').onchange = e => { S.rSort = e.target.value; LSs('ljk_rsort', S.rSort); renderRekap() };
  const em = $('#rEssayMax'), one = S.rExam !== '*';
  em.disabled = !one; em.value = one ? (S.essayMax[S.rExam] || 0) : '';
  $('#rEssayHint').textContent = one ? (S.essayMax[S.rExam] > 0 ? 'Essay ikut dihitung ke nilai akhir' : '0 = essay dicatat saja, tidak masuk nilai') : 'Pilih satu ujian untuk mengatur';
  em.onchange = () => {
    const v = Math.max(0, num(em.value) || 0); S.essayMax[S.rExam] = v;
    S.hasil.filter(h => h.id_ujian === S.rExam && h.maks_essay !== v).forEach(h => { h.maks_essay = v; h.synced = false; reconcile(h) });
    save(); status(); renderRekap();
  };
  $('#rSrc').textContent = !S.url ? 'Mode lokal — atur URL Web App di Pengaturan agar data tampil di semua perangkat' : S.lastPull ? `Data dari Google Sheet · diperbarui ${S.lastPull}${S.hasil.some(h => !h.synced) ? ' · ' + S.hasil.filter(h => !h.synced).length + ' menunggu kirim' : ''}` : 'Memuat data dari Google Sheet…';
  const R = rekapRows(), n = R.length, avg = n ? R.reduce((s, r) => s + r.nilai, 0) / n : 0;
  $('#rStat').innerHTML = [['Siswa', n], ['Rata-rata', avg.toFixed(1)], ['Tertinggi', n ? Math.max(...R.map(r => r.nilai)).toFixed(1) : '–']]
    .map(([a, b]) => `<div class="bg-white rounded-2xl p-3 shadow-sm text-center"><div class="text-xs text-slate-500">${a}</div><div class="text-xl font-extrabold text-indigo-600">${b}</div></div>`).join('');
  if (!n) { $('#rList').innerHTML = '<p class="text-center text-slate-400 py-10">Belum ada hasil koreksi.</p>'; return icons() }
  const th = 'px-2 py-2 font-bold text-slate-500 whitespace-nowrap bg-slate-50', ks = kunciRow(), NU = viewNums(R), TV = typeFn(R[0].ujian), TC = { PG: 'text-indigo-500', PGK: 'text-violet-500', BS: 'text-sky-500' };
  const nums = NU.map(n => `<th class="px-1 py-2 font-bold text-center w-7 min-w-[28px] bg-slate-50 ${TC[catT(TV(n))]}">${n}</th>`).join('');
  const keyRow = ks ? `<tr class="bg-indigo-50"><td class="px-2 py-2"></td><td class="px-2 py-2 font-extrabold text-indigo-700 sticky left-0 bg-indigo-50 z-10">KUNCI</td><td colspan="8" class="px-2 py-2 text-[10px] text-indigo-400">Kunci jawaban</td>
    ${NU.map(n => `<td class="px-0.5 py-1 text-center font-extrabold bg-indigo-100 text-indigo-700">${ks[n - 1] ? esc(ks[n - 1].replace(/,/g, '')) : '-'}</td>`).join('')}<td></td></tr>` : '';
  $('#rList').innerHTML = `<div class="overflow-x-auto rounded-2xl bg-white shadow-sm"><table class="text-xs border-collapse w-max min-w-full">
    <thead><tr><th class="${th} text-left">No</th><th class="${th} text-left sticky left-0 z-10">Nama</th><th class="${th} text-left">No. Peserta</th><th class="${th} text-left">Kelas</th><th class="${th} text-center">Nilai</th>
    <th class="${th} text-center">PG</th><th class="${th} text-center">PGK</th><th class="${th} text-center">BS</th><th class="${th} text-center">Essay</th><th class="${th} text-center">Status</th>${nums}<th class="${th}"></th></tr></thead>
    <tbody>${keyRow}${R.map((r, i) => {
      const c = r.nilai >= 75 ? 'text-emerald-600' : r.nilai >= 50 ? 'text-amber-500' : 'text-rose-500', key = `${r.ujian}|${r.no}`;
      return `<tr class="border-t border-slate-100"><td class="px-2 py-2 text-slate-400">${i + 1}</td>
      <td class="px-2 py-2 font-bold whitespace-nowrap sticky left-0 bg-white z-10 max-w-[150px] truncate">${esc(r.nama)}</td>
      <td class="px-2 py-2 whitespace-nowrap">${esc(r.no)}</td><td class="px-2 py-2 whitespace-nowrap">${esc(r.kelas)}</td>
      <td class="px-2 py-2 text-center font-extrabold text-sm ${c}">${r.nilai.toFixed(1)}</td>
      <td class="px-2 py-2 text-center font-semibold text-indigo-600" title="Skor ${r.h.skor_pg}">${frac(r, 'PG')}</td><td class="px-2 py-2 text-center font-semibold text-violet-600" title="Skor ${r.h.skor_pgk}">${frac(r, 'PGK')}</td><td class="px-2 py-2 text-center font-semibold text-sky-600" title="Skor ${r.h.skor_bs}">${frac(r, 'BS')}</td>
      <td class="px-1 py-1 text-center"><input type="text" inputmode="decimal" data-essay="${esc(key)}" value="${r.h.essay ?? ''}" placeholder="–" class="w-16 text-center border border-slate-200 rounded-lg py-1 font-bold focus:outline-none focus:border-indigo-500"></td>
      <td class="px-2 py-2 text-center"><span class="pill ${r.h.synced ? 'ok' : 'warn'}"><span>${r.h.synced ? 'Terkirim' : 'Antre'}</span></span></td>
      ${NU.map(n => { const a = r.ans[n - 1], s = r.st[n - 1]; return `<td class="px-0.5 py-1 text-center font-bold ${ST_CLS[s]}" title="No. ${n}">${s === 'na' ? '' : a ? esc(a.replace(/,/g, '')) : '-'}</td>` }).join('')}
      <td class="px-2 py-2"><button data-del="${esc(key)}" class="text-slate-400"><i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i></button></td></tr>`;
    }).join('')}</tbody></table></div>`;
  $('#rList').firstElementChild.scrollLeft = sc; icons();
}
$('#rList').addEventListener('change', e => {   // input nilai essay manual
  const k = e.target.dataset && e.target.dataset.essay; if (!k) return;
  const h = S.hasil.find(x => x.id_ujian + '|' + x.nomor_peserta === k); if (!h) return;
  const v = e.target.value.trim(); h.essay = v === '' ? null : Math.max(0, num(v) || 0); h.synced = false; reconcile(h); save(); status(); renderRekap();
});
function mapelOf() {
  const ids = S.rExam && S.rExam !== '*' ? [S.rExam] : [...new Set(S.hasil.map(h => h.id_ujian))];
  return [...new Set(S.kunci.filter(k => ids.includes(k.ID_Ujian)).map(k => k.Mata_Pelajaran))].join(', ') || '-';
}
const STT = { benar: 'Benar', salah: 'Salah', sebagian: 'Sebagian', kosong: 'Kosong', na: '' };
const kelasLbl = () => S.rKelas && S.rKelas !== '*' ? (S.rKelas === '__none' ? 'Tanpa kelas' : 'Kelas ' + S.rKelas) : 'Semua kelas';
function fname(ext) { return `Rekap_${(S.rExam && S.rExam !== '*' ? S.rExam : 'Semua')}${S.rKelas && S.rKelas !== '*' ? '_' + kelasLbl() : ''}_${new Date().toISOString().slice(0, 10)}.${ext}`.replace(/[^\w.\-]+/g, '_') }
function exportXlsx() {
  if (!window.XLSX) return toast('Pustaka Excel belum termuat — buka sekali saat online', 'warn');
  const R = rekapRows(); if (!R.length) return toast('Belum ada data untuk diunduh', 'warn');
  const nums = viewNums(R), ks = kunciRow();
  const pre = [['REKAP NILAI'], ['Ujian', S.rExam && S.rExam !== '*' ? S.rExam : 'Semua ujian'], ['Kelas', kelasLbl()], ['Mata Pelajaran', mapelOf()], ['Guru', S.guru.trim() || '-'], ['Tanggal cetak', new Date().toLocaleDateString('id-ID')], []];
  const head = ['No', 'Nama', 'No. Peserta', 'Kelas', 'ID Ujian', 'Nilai', 'Benar PG', 'Benar PGK', 'Benar BS', 'Skor PG', 'Skor PGK', 'Skor BS', 'Nilai Essay', 'No. Benar PG', 'No. Benar PGK', 'No. Benar BS', 'Sebagian (PGK)'];
  const s1 = [...pre, [...head, ...nums.map(n => 'J' + n)]];
  if (ks) s1.push(['', 'KUNCI', ...Array(head.length - 2).fill(''), ...nums.map(n => ks[n - 1])]);   // kunci tepat di atas baris siswa
  R.forEach((r, i) => s1.push([i + 1, r.nama, r.no, r.kelas, r.ujian, +r.nilai.toFixed(2), frac(r, 'PG'), frac(r, 'PGK'), frac(r, 'BS'),
    r.h.skor_pg, r.h.skor_pgk, r.h.skor_bs, r.h.essay == null ? '' : +r.h.essay, r.ok.PG.join(', '), r.ok.PGK.join(', '), r.ok.BS.join(', '), r.part.join(', '), ...nums.map(n => r.ans[n - 1])]));
  const s2 = [...pre, ['No', 'Nama', 'No. Peserta', 'Kelas', ...nums.map(n => 'No. ' + n)]];
  if (ks) s2.push(['', 'KUNCI', '', '', ...nums.map(n => ks[n - 1])]);
  R.forEach((r, i) => s2.push([i + 1, r.nama, r.no, r.kelas, ...nums.map(n => STT[r.st[n - 1]])]));
  const wb = XLSX.utils.book_new(), w1 = XLSX.utils.aoa_to_sheet(s1), w2 = XLSX.utils.aoa_to_sheet(s2);
  w1['!cols'] = [{ wch: 4 }, { wch: 26 }, { wch: 12 }, { wch: 8 }, { wch: 16 }, { wch: 8 }, { wch: 9 }, { wch: 10 }, { wch: 9 }, { wch: 8 }, { wch: 9 }, { wch: 8 }, { wch: 11 }, { wch: 28 }, { wch: 28 }, { wch: 14 }, { wch: 14 }, ...nums.map(() => ({ wch: 6 }))];
  w2['!cols'] = [{ wch: 4 }, { wch: 26 }, { wch: 12 }, { wch: 8 }, ...nums.map(() => ({ wch: 9 }))];
  XLSX.utils.book_append_sheet(wb, w1, 'Rekap'); XLSX.utils.book_append_sheet(wb, w2, 'Keterangan Jawaban');
  XLSX.writeFile(wb, fname('xlsx')); toast('File Excel diunduh');
}
function exportPdf() {
  const J = window.jspdf; if (!J || !J.jsPDF) return toast('Pustaka PDF belum termuat — buka sekali saat online', 'warn');
  const R = rekapRows(); if (!R.length) return toast('Belum ada data untuk diunduh', 'warn');
  const doc = new J.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  if (typeof doc.autoTable !== 'function') return toast('Pustaka tabel PDF belum termuat', 'warn');
  const avg = R.reduce((s, r) => s + r.nilai, 0) / R.length, ex = S.rExam && S.rExam !== '*' ? S.rExam : 'Semua ujian';
  doc.setFontSize(14); doc.text('Rekap Nilai - ' + ex + ' - ' + kelasLbl(), 10, 12);
  doc.setFontSize(9); doc.setTextColor(100); doc.text(`Mata pelajaran: ${mapelOf()}  |  Guru: ${S.guru.trim() || '-'}`, 10, 17);
  doc.text(`${R.length} siswa  |  rata-rata ${avg.toFixed(1)}  |  dicetak ${new Date().toLocaleString('id-ID')}`, 10, 21);
  doc.autoTable({
    startY: 25, theme: 'grid', styles: { fontSize: 8, cellPadding: 1.6 }, headStyles: { fillColor: [79, 70, 229] },
    head: [['No', 'Nama', 'No. Peserta', 'Kelas', 'Nilai', 'Benar PG', 'Benar PGK', 'Benar BS', 'Essay', 'Sebagian PGK']],
    body: R.map((r, i) => [i + 1, r.nama, r.no, r.kelas, r.nilai.toFixed(1), frac(r, 'PG'), frac(r, 'PGK'), frac(r, 'BS'), r.h.essay == null ? '-' : r.h.essay, r.part.length]),
    columnStyles: { 0: { cellWidth: 10 }, 4: { fontStyle: 'bold', halign: 'center' }, 5: { halign: 'center' }, 6: { halign: 'center' }, 7: { halign: 'center' }, 8: { halign: 'center' }, 9: { halign: 'center' } }
  });
  // Halaman keterangan jawaban per nomor: baris KUNCI paling atas, lalu siswa (hijau benar, merah salah, kuning sebagian)
  const nums = viewNums(R), N = nums.length, ks = kunciRow(), fs = N > 30 ? 5 : N > 20 ? 6 : 7;
  const rows = [...(ks ? [{ st: null, cells: ['KUNCI', ...nums.map(n => ks[n - 1].replace(/,/g, ''))] }] : []),
    ...R.map(r => ({ st: nums.map(n => r.st[n - 1]), cells: [r.nama, ...nums.map(n => r.st[n - 1] === 'na' ? '' : r.ans[n - 1] ? r.ans[n - 1].replace(/,/g, '') : '-')] }))];
  doc.addPage(); doc.setFontSize(12); doc.setTextColor(0); doc.text('Keterangan Jawaban per Nomor', 6, 10);
  doc.setFontSize(7); doc.setTextColor(100); doc.text('Hijau = benar, merah = salah, kuning = sebagian (PGK), - = kosong. ' + TPLS[tplOf(R[0].ujian)].legend + '.', 6, 14);
  const cs = { 0: { halign: 'left', cellWidth: 30 } }; for (let i = 1; i <= N; i++) cs[i] = { cellWidth: Math.min(9, 255 / N) };
  const COL = { benar: [209, 250, 229], salah: [254, 226, 226], sebagian: [254, 243, 199], kosong: [241, 245, 249], na: [255, 255, 255] };
  doc.autoTable({
    startY: 17, theme: 'grid', margin: { left: 6, right: 6 }, styles: { fontSize: fs, cellPadding: 0.5, halign: 'center', overflow: 'hidden' }, columnStyles: cs,
    headStyles: { fillColor: [79, 70, 229], fontSize: fs }, head: [['Nama', ...nums.map(String)]], body: rows.map(r => r.cells),
    didParseCell: d => { if (d.section === 'body' && d.column.index > 0) { const r = rows[d.row.index]; if (r.st) d.cell.styles.fillColor = COL[r.st[d.column.index - 1]]; else { d.cell.styles.fillColor = [224, 231, 255]; d.cell.styles.fontStyle = 'bold' } } }
  });
  doc.save(fname('pdf')); toast('File PDF diunduh');
}
$('#btnXlsx').onclick = exportXlsx; $('#btnPdf').onclick = exportPdf;
$('#rList').onclick = e => {
  const b = e.target.closest('[data-del]'); if (!b || !confirm('Hapus hasil ini? (juga dihapus dari Google Sheet)')) return;
  const k = b.dataset.del; S.hasil = S.hasil.filter(h => h.id_ujian + '|' + h.nomor_peserta !== k);
  if (!S.hDel.includes(k)) S.hDel.push(k);
  save(); status(); renderRekap(); pushHDel();
};
/* ===== Editor kunci jawaban (input langsung dari web) ===== */
const EDL = n => n > 40 ? ['B', 'S'] : ['A', 'B', 'C', 'D'];
/* ===== Template Bebas (khusus Mode Cerdas AI): bagian soal bebas + Benar–Salah bertingkat ===== */
const FL = ['A', 'B', 'C', 'D', 'E'];
const secCat = t => (t === 'BSM' || t === 'BSF' || t === 'BS') ? 'BS' : t;
function freeInit(rows) {   // bagian soal dari kunci tersimpan (nomor berurutan & kategori sama = satu bagian)
  const F = { sections: [], mode: 'BSM', kb: {} };
  if (rows && rows.length) {
    rows.slice().sort((a, b) => +a.Nomor_Soal - +b.Nomor_Soal).forEach(r => {
      const n = +r.Nomor_Soal, c = secCat(r.Tipe_Soal), last = F.sections[F.sections.length - 1], k = c === 'BS' ? Math.max(1, String(r.Kunci).split(',').filter(Boolean).length) : 1;
      if (r.Tipe_Soal === 'BSF') F.mode = 'BSF';
      if (last && last.type === c && last.to === n - 1) { last.to = n; if (c === 'BS' && k !== last.k) F.kb[n] = k } else F.sections.push({ type: c, from: n, to: n, k });
    });
  } else F.sections.push({ type: 'PG', from: 1, to: 10, k: 1 });
  return F;
}
const kbOf = n => { const F = S.ed.free, sc = F.sections.find(s => s.type === 'BS' && n >= s.from && n <= s.to); return sc ? (F.kb[n] || sc.k || 1) : 1 };
const secOf = n => S.ed.free.sections.find(s => n >= s.from && n <= s.to);
function renderFree() {
  let el = $('#kFree');
  if (!el) {
    el = document.createElement('div'); el.id = 'kFree'; el.className = 'bg-white rounded-2xl shadow-sm p-4 mt-3 space-y-2'; $('#kRows').insertAdjacentElement('beforebegin', el);
    el.onchange = e => {
      const t = e.target, F = S.ed.free; if (t.id === 'kFMode') { F.mode = t.value; return }
      const i = +t.dataset.i, f = t.dataset.f, sc = F.sections[i]; if (!sc || !f) return;
      if (f === 'type') { sc.type = t.value; sc.k = sc.type === 'BS' ? (sc.k || 1) : 1; F.kb = {}; S.ed.k = {}; renderFree(); return renderEd() }
      sc[f] = Math.max(1, Math.min(f === 'k' ? 8 : MAXQ, Math.round(+t.value) || 1)); if (sc.to < sc.from) sc.to = sc.from; if (f === 'k') F.kb = {};
      renderFree(); renderEd();
    };
    el.onclick = e => {
      const F = S.ed.free, b = e.target.closest('[data-del],[data-add]'); if (!b) return;
      if (b.dataset.add !== undefined) { const last = F.sections[F.sections.length - 1], from = last ? Math.min(MAXQ, last.to + 1) : 1; F.sections.push({ type: 'PG', from, to: Math.min(MAXQ, from + 4), k: 1 }) }
      else F.sections.splice(+b.dataset.del, 1);
      renderFree(); renderEd();
    };
  }
  const F = S.ed.free, inp = 'inp text-xs';
  el.classList.remove('hidden');
  el.innerHTML = `<div class="text-xs font-extrabold text-slate-600">BAGIAN SOAL (TEMPLATE BEBAS)</div>
    <p class="text-[11px] text-slate-400">Atur nomor &amp; jenis tiap bagian. Template ini khusus <b>Mode Cerdas AI</b> (tanpa tabel tetap). Untuk <b>Benar–Salah</b>, tiap nomor bisa punya beberapa butir (mis. no. 11 = 3 butir: <b>BSS</b>); siswa menjawab dengan tulisan tangan, mis. “BSS” atau “Benar-Salah-Salah”.</p>`
    + F.sections.map((sc, i) => `<div class="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-slate-50">
      <select data-i="${i}" data-f="type" class="${inp} w-28"><option value="PG" ${sc.type === 'PG' ? 'selected' : ''}>PG</option><option value="PGK" ${sc.type === 'PGK' ? 'selected' : ''}>PG Kompleks</option><option value="BS" ${sc.type === 'BS' ? 'selected' : ''}>Benar–Salah</option></select>
      <span class="text-[11px] text-slate-500">no.</span><input data-i="${i}" data-f="from" type="number" min="1" max="${MAXQ}" inputmode="numeric" class="${inp} w-16" value="${sc.from}">
      <span class="text-[11px] text-slate-500">s/d</span><input data-i="${i}" data-f="to" type="number" min="1" max="${MAXQ}" inputmode="numeric" class="${inp} w-16" value="${sc.to}">
      ${sc.type === 'BS' ? `<span class="text-[11px] text-slate-500">butir/no.</span><input data-i="${i}" data-f="k" type="number" min="1" max="8" inputmode="numeric" class="${inp} w-14" value="${sc.k || 1}">` : ''}
      <button type="button" data-del="${i}" class="ml-auto text-xs text-rose-500 px-2 py-1">Hapus</button></div>`).join('')
    + `<button type="button" data-add class="btn bg-indigo-50 text-indigo-700 text-xs w-full py-2">+ Tambah bagian</button>
    <div><label class="text-[11px] font-bold text-slate-500">PENILAIAN B–S BERTINGKAT (lebih dari 1 butir per nomor)</label>
    <select id="kFMode" class="${inp} mt-1"><option value="BSM" ${F.mode === 'BSM' ? 'selected' : ''}>Per butir — tiap butir yang benar dapat poin</option><option value="BSF" ${F.mode === 'BSF' ? 'selected' : ''}>Penuh — semua butir harus benar, baru dapat nilai</option></select>
    <p class="text-[11px] text-slate-400 mt-1">Contoh: bobot B–S <b>2</b> per butir, kunci <b>BSS</b>: jawab BSS = <b>6</b> · BSB = <b>4</b> (mode per butir); mode penuh: BSS = 6, BSB = 0.</p></div>`;
}
function renderEdFree() {
  const F = S.ed.free, sec = (t, c, txt) => `<div class="text-xs font-extrabold ${c} mt-4 mb-1">${t} <span class="font-medium text-slate-400">${txt}</span></div>`; let h = '';
  F.sections.forEach(sc => {
    h += sc.type === 'PG' ? sec(`PILIHAN GANDA ${sc.from}–${sc.to}`, 'text-indigo-600', '· pilih 1 jawaban') : sc.type === 'PGK' ? sec(`PG KOMPLEKS ${sc.from}–${sc.to}`, 'text-violet-600', '· pilih semua jawaban benar') : sec(`BENAR–SALAH ${sc.from}–${sc.to}`, 'text-sky-600', '· tiap butir B atau S; jumlah butir per nomor bisa diubah − / +');
    for (let n = sc.from; n <= sc.to; n++) {
      if (sc.type === 'BS') {
        const k = kbOf(n), key = S.ed.k[n] || [];
        h += `<div class="mb-2 p-2 bg-white rounded-xl border border-slate-200"><div class="flex items-center gap-2"><span class="w-7 text-xs font-bold text-slate-400 text-right">${n}</span><span class="text-[11px] text-slate-500">butir</span>
          <button type="button" data-kbm="${n}" data-d="-1" class="kb" style="min-width:34px;height:34px">−</button><b class="w-4 text-center">${k}</b><button type="button" data-kbm="${n}" data-d="1" class="kb" style="min-width:34px;height:34px">+</button></div>
          <div class="flex flex-wrap gap-x-3 gap-y-1.5 mt-1.5 pl-9">${Array.from({ length: k }, (_, i) => `<span class="flex items-center gap-1"><span class="text-[10px] text-slate-400">${String.fromCharCode(97 + i)}</span>${['B', 'S'].map(l => `<button type="button" data-kbs="${n}" data-i="${i}" data-l="${l}" class="kb ${key[i] === l ? 'on' : ''}" style="min-width:34px;height:34px">${l}</button>`).join('')}</span>`).join('')}</div></div>`;
      } else h += `<div class="flex items-center gap-2 mb-1.5"><span class="w-7 text-xs font-bold text-slate-400 text-right">${n}</span>${FL.map(l => `<button type="button" data-k="${n}" data-l="${l}" class="kb ${(S.ed.k[n] || []).includes(l) ? 'on' : ''}" style="min-width:40px">${l}</button>`).join('')}</div>`;
    }
  });
  $('#kRows').innerHTML = h || '<p class="text-center text-slate-400 py-6 text-sm">Tambah minimal satu bagian soal.</p>';
}
function freeRowClick(e) {
  const F = S.ed.free; let b = e.target.closest('[data-kbs]');
  if (b) { const n = +b.dataset.kbs, i = +b.dataset.i, l = b.dataset.l, k = kbOf(n), cur = (S.ed.k[n] || []).slice(0, k); while (cur.length < k) cur.push(''); cur[i] = cur[i] === l ? '' : l; S.ed.k[n] = cur; return renderEd() }
  b = e.target.closest('[data-kbm]');
  if (b) { const n = +b.dataset.kbm, k = Math.max(1, Math.min(8, kbOf(n) + +b.dataset.d)), cur = (S.ed.k[n] || []).slice(0, k); F.kb[n] = k; while (cur.length < k) cur.push(''); S.ed.k[n] = cur; return renderEd() }
  b = e.target.closest('.kb[data-k]');
  if (b) { const n = +b.dataset.k, l = b.dataset.l, cur = S.ed.k[n] || [], i = cur.indexOf(l), sc = secOf(n);
    if (sc && sc.type === 'PGK') { i >= 0 ? cur.splice(i, 1) : cur.push(l); cur.sort(); S.ed.k[n] = cur } else S.ed.k[n] = i >= 0 ? [] : [l];
    renderEd() }
}
function saveFree() {
  const id = $('#kId').value.trim(), mapel = $('#kMapel').value.trim(), F = S.ed.free;
  if (!id || !mapel) return toast('Isi ID Ujian dan Mata Pelajaran', 'warn');
  if (S.ed.isNew && exams().includes(id)) return toast('ID Ujian sudah ada — pilih ujiannya lalu tekan Ubah Kunci', 'warn');
  if (!F.sections.length) return toast('Tambah minimal satu bagian soal', 'warn');
  const used = {}, rows = [], miss = [], bpg = posNum($('#kBPG').value), bpgk = posNum($('#kBPGK').value), bbs = posNum($('#kBBS').value);
  for (const sc of F.sections) {
    if (sc.from > sc.to) return toast(`Bagian no. ${sc.from}–${sc.to}: nomor awal lebih besar dari akhir`, 'warn');
    for (let n = sc.from; n <= sc.to; n++) {
      if (used[n]) return toast(`Nomor ${n} dipakai dua bagian — rapikan rentang nomor`, 'warn'); used[n] = 1;
      const raw = S.ed.k[n] || []; let key, tipe, bobot;
      if (sc.type === 'BS') { const k = kbOf(n); key = raw.slice(0, k); while (key.length < k) key.push(''); if (key.some(x => !x)) miss.push(n); tipe = k === 1 ? 'BS' : F.mode; bobot = bbs }
      else { key = raw.slice(); if (!key.length) miss.push(n); tipe = sc.type; bobot = sc.type === 'PG' ? bpg : bpgk }
      rows.push({ ID_Ujian: id, Mata_Pelajaran: mapel, Nomor_Soal: String(n), Tipe_Soal: tipe, Kunci: key.join(','), Bobot: String(bobot) });
    }
  }
  if (miss.length) return toast('Kunci belum lengkap: no. ' + miss.slice(0, 8).join(', ') + (miss.length > 8 ? ` (+${miss.length - 8})` : ''), 'warn');
  S.kunci = S.kunci.filter(k => k.ID_Ujian !== id).concat(rows); S.exam = id; S.tplMap[id] = 'bebas'; S.tpl = 'bebas'; S.kPend[id] = 'save'; save();
  $('#kEd').classList.add('translate-y-full'); fillExam(); renderKunci(); toast(`Kunci disimpan (${rows.length} soal)`); pushKunci();
}

const TL = () => TPLS[(S.ed && S.ed.tpl) || S.tpl];
const edN = () => { const T = TL(), c = (id, mx) => Math.max(0, Math.min(mx, Math.floor(+$(id).value) || 0)); return { PG: c('#kNPG', T.maxPG), PGK: c('#kNPGK', T.maxPGK), BS: c('#kNBS', T.maxBS) } };
const edIn = (n, N) => n <= 20 ? n <= N.PG : n <= 40 ? n - 20 <= N.PGK : n - 40 <= N.BS;
function edUI() {   // sesuaikan editor dengan template (ASAS tidak punya PG Kompleks)
  const T = TL(), asas = false, free = !!T.free;   // ASAT & ASAS sama-sama punya PGK
  [$('#kNw'), $('#kNote'), $('#kqGo').parentElement, $('#kBw').nextElementSibling].forEach(el => el && el.classList.toggle('hidden', free));
  if (free) { if (!S.ed.free) S.ed.free = freeInit(null); renderFree() } else { const f = $('#kFree'); if (f) f.classList.add('hidden') }
  const lb = $('#kBBS').previousElementSibling; if (lb) lb.innerHTML = free ? 'BOBOT B–S<br>/ butir' : 'BOBOT B–S<br>/ soal';
  $('#kTpl').value = T.id; $('#kTpl').disabled = !S.ed.isNew;
  ['#kBPGKw', '#kNPGKw', '#kqPGK'].forEach(s => $(s).classList.toggle('hidden', asas));
  ['#kBw', '#kNw'].forEach(s => { $(s).classList.toggle('grid-cols-2', asas); $(s).classList.toggle('grid-cols-3', !asas) });
  $('#kNPG').max = T.maxPG; $('#kNPGK').max = T.maxPGK; $('#kNBS').max = T.maxBS;
  $('#kqPG').placeholder = 'PG 1–20: ABCDABCD… (20 huruf)';
  $('#kNote').textContent = 'Maks. PG 20, PGK 20, B–S 5 (kapasitas LJK). Soal dihitung dari awal tiap bagian: PG mulai no. 1, PGK no. 21, B–S no. 41.'+(T.uraian ? ' Uraian Singkat dinilai manual saat verifikasi scan.' : '')+' Nilai akhir = total poin ÷ poin maksimal × 100.';
}
$('#kTpl').onchange = () => {   // hanya ujian baru yang boleh ganti template
  if (!S.ed || !S.ed.isNew) return; S.ed.tpl = $('#kTpl').value; S.ed.k = {}; S.ed.free = TPLS[S.ed.tpl].free ? freeInit(null) : null; $('#kNPG').value = 20; $('#kNPGK').value = 20; $('#kNBS').value = 5; edUI(); renderEd();
};   // nomor ikut ujian ini?
function openEd(id) {
  const rows = id ? S.kunci.filter(k => k.ID_Ujian === id) : [], k = {};
  rows.forEach(r => { k[+r.Nomor_Soal] = String(r.Kunci).split(',').map(s => s.trim().toUpperCase()).filter(Boolean) });
  S.ed = { isNew: !id, k, tpl: id ? tplOf(id) : S.tpl }; if (TPLS[S.ed.tpl].free) S.ed.free = freeInit(rows); edUI();
  $('#kId').value = id || ''; $('#kId').disabled = !!id; $('#kMapel').value = rows[0] ? rows[0].Mata_Pelajaran : '';
  const bp = rows.find(r => r.Tipe_Soal === 'PG'), bb = rows.find(r => /^BS/.test(r.Tipe_Soal));
  const bk = rows.find(r => r.Tipe_Soal === 'PGK') || rows.find(r => +r.Nomor_Soal >= 21 && +r.Nomor_Soal <= 40);
  $('#kBPG').value = bp ? posNum(bp.Bobot) : 1; $('#kBPGK').value = bk ? posNum(bk.Bobot) : 1; $('#kBBS').value = bb ? posNum(bb.Bobot) : 1;
  const nm = r => +r.Nomor_Soal, mx = (lo, hi, off) => Math.max(0, ...rows.filter(r => nm(r) >= lo && nm(r) <= hi).map(r => nm(r) - off));   // jumlah soal dihitung dari NOMOR (kunci lama bisa bertipe PG untuk no. 21-40)
  $('#kNPG').value = id ? mx(1, 20, 0) : TL().maxPG; $('#kNPGK').value = id ? mx(21, 40, 20) : TL().maxPGK; $('#kNBS').value = id ? mx(41, 45, 40) : 5;
  ['#kqPG', '#kqPGK', '#kqBS'].forEach(i => $(i).value = '');
  $('#kEdT').textContent = id ? 'Ubah Kunci Jawaban' : 'Ujian Baru';
  renderEd(); $('#kEd').classList.remove('translate-y-full'); icons();
}
function renderEd() {
  if (TL().free) return renderEdFree();
  const N = edN(), sec = (t, c, txt) => `<div class="text-xs font-extrabold ${c} mt-4 mb-1">${t} <span class="font-medium text-slate-400">${txt}</span></div>`;
  let h = '';
  for (let n = 1; n <= 45; n++) {
    if (!edIn(n, N)) continue;
    if (n === 1) h += sec(`PILIHAN GANDA 1–${N.PG}`, 'text-indigo-600', '· pilih 1 jawaban');
    if (n === 21) h += sec(`PG KOMPLEKS 21–${20 + N.PGK}`, 'text-violet-600', '· pilih semua jawaban benar (biasanya 2)');
    if (n === 41) h += sec(`BENAR–SALAH 41–${40 + N.BS}`, 'text-sky-600', '· B atau S');
    h += `<div class="flex items-center gap-2 mb-1.5"><span class="w-7 text-xs font-bold text-slate-400 text-right">${n}</span>${EDL(n).map(l => `<button type="button" data-k="${n}" data-l="${l}" class="kb ${S.ed.k[n] && S.ed.k[n].includes(l) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  }
  $('#kRows').innerHTML = h || '<p class="text-center text-slate-400 py-6 text-sm">Isi jumlah soal minimal satu bagian.</p>';
}
['#kNPG', '#kNPGK', '#kNBS'].forEach(i => $(i).oninput = renderEd);
$('#kRows').onclick = e => {
  if (TL().free) return freeRowClick(e);
  const b = e.target.closest('.kb'); if (!b) return;
  const n = +b.dataset.k, l = b.dataset.l, cur = S.ed.k[n] || [], i = cur.indexOf(l);
  if (TL().type(n) === 'PGK') { i >= 0 ? cur.splice(i, 1) : cur.push(l); cur.sort(); S.ed.k[n] = cur; b.classList.toggle('on', i < 0) }   // PGK: boleh >1
  else { S.ed.k[n] = i >= 0 ? [] : [l]; b.parentElement.querySelectorAll('.kb').forEach(x => x.classList.toggle('on', x === b && i < 0)) }
};
$('#kqGo').onclick = () => {   // isi cepat: PG "ABCD...", PGK "AC BD AB ..." (pisah spasi), B/S "BSBBS" — sesuai jumlah soal
  const N = edN(), pg = ($('#kqPG').value.toUpperCase().match(/[A-D]/g) || []).slice(0, N.PG), bs = ($('#kqBS').value.toUpperCase().match(/[BS]/g) || []).slice(0, N.BS);
  const pk = $('#kqPGK').value.toUpperCase().split(/[\s;]+/).map(g => [...new Set(g.match(/[A-D]/g) || [])].sort()).filter(g => g.length).slice(0, N.PGK);
  pg.forEach((l, i) => S.ed.k[i + 1] = [l]); pk.forEach((g, i) => S.ed.k[21 + i] = g); bs.forEach((l, i) => S.ed.k[41 + i] = [l]);
  renderEd(); toast(`Terisi: ${pg.length} PG, ${pk.length} PGK, ${bs.length} B/S`, 'info');
};
$('#kSave').onclick = () => {
  if (TL().free) return saveFree();
  const id = $('#kId').value.trim(), mapel = $('#kMapel').value.trim(), N = edN();
  if (!id || !mapel) return toast('Isi ID Ujian dan Mata Pelajaran', 'warn');
  if (S.ed.isNew && exams().includes(id)) return toast('ID Ujian sudah ada — pilih ujiannya lalu tekan Ubah Kunci', 'warn');
  const use = ALL.filter(n => edIn(n, N)); if (!use.length) return toast('Isi jumlah soal minimal satu bagian', 'warn');
  const miss = use.filter(n => !(S.ed.k[n] && S.ed.k[n].length));
  if (miss.length) return toast('Kunci belum lengkap: no. ' + miss.slice(0, 8).join(', ') + (miss.length > 8 ? ` (+${miss.length - 8})` : ''), 'warn');
  const bpg = posNum($('#kBPG').value), bpgk = posNum($('#kBPGK').value), bbs = posNum($('#kBBS').value);
  const rows = use.map(n => { const t = TL().type(n); return { ID_Ujian: id, Mata_Pelajaran: mapel, Nomor_Soal: String(n), Tipe_Soal: t, Kunci: S.ed.k[n].join(','), Bobot: String(t === 'PG' ? bpg : t === 'BS' ? bbs : bpgk) } });
  S.kunci = S.kunci.filter(k => k.ID_Ujian !== id).concat(rows); S.exam = id; S.tplMap[id] = S.ed.tpl; S.tpl = S.ed.tpl; S.kPend[id] = 'save'; save();
  $('#kEd').classList.add('translate-y-full'); fillExam(); renderKunci(); toast(`Kunci disimpan (${use.length} soal)`); pushKunci();
};
$('#kClose').onclick = () => $('#kEd').classList.add('translate-y-full');
$('#kNew').onclick = () => openEd(''); $('#kEdit').onclick = () => S.exam && openEd(S.exam);
$('#kDel').onclick = () => {
  if (!S.exam || !confirm(`Hapus kunci ujian "${S.exam}"? Hasil koreksi yang sudah tersimpan tidak ikut terhapus.`)) return;
  const id = S.exam; S.kunci = S.kunci.filter(k => k.ID_Ujian !== id); S.kPend[id] = 'del'; S.exam = exams()[0] || '';
  save(); fillExam(); renderKunci(); toast('Kunci dihapus'); pushKunci();
};
async function pushKunci() {   // kirim perubahan kunci (simpan/hapus) ke Apps Script
  if (!S.url || !navigator.onLine || !Object.keys(S.kPend).length) return;
  for (const id of Object.keys(S.kPend)) {
    try {
      await api({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(S.kPend[id] === 'del' ? { action: 'deleteKunci', id_ujian: id } : { action: 'saveKunci', id_ujian: id, kunci: S.kunci.filter(k => k.ID_Ujian === id) }) });
      delete S.kPend[id]; save(); toast(`Kunci "${id}" tersinkron`);
    } catch (e) { toast('Kunci belum terkirim: ' + e.message, 'warn'); break }
  }
  renderKunci();
}
/* ===== Nama guru ===== */
$('#rGuru').value = S.guru; $('#rGuru').oninput = e => { S.guru = e.target.value; LSs('ljk_guru', S.guru) };

const FIELDS = [['vmin', 'Silang valid min (%)'], ['vmax', 'Silang valid maks (%)'], ['cancel', 'Coretan ralat > (%)'], ['pad', 'Padding PG/PGK (%)'], ['bsT', 'Centang B/S min (%)'], ['padBsT', 'Padding B/S (%)'], ['C', 'Konstanta C baca PG'], ['Cbs', 'Konstanta C baca B/S'], ['Cd', 'Konstanta C deteksi tabel']];
const FIELDS2 = [['vmin2', 'Silang valid min (%)'], ['vmax2', 'Silang valid maks (%)'], ['pad2', 'Padding PG (%)'], ['padBs2', 'Padding B/S (%)'], ['bsMin2', 'Tanda B/S min (%)'], ['C2', 'Konstanta C baca']];
function renderSet() {
  $('#url').value = S.url;
  const fld = ([k, l]) => `<div><label class="text-[11px] font-bold text-slate-500">${l}</label><input id="cfg_${k}" type="number" class="inp mt-1" value="${S.cfg[k]}"></div>`, hd = t => `<div class="col-span-2 text-[11px] font-extrabold text-indigo-500 tracking-wide mt-1">${t}</div>`;
  $('#cfgBox').innerHTML = hd('TEMPLATE ASAT SMP') + FIELDS.map(fld).join('') + hd('TEMPLATE ASAS SMPN 2 KRAGAN') + FIELDS2.map(fld).join('');
}
$('#btnUrl').onclick = () => {
  if (HAS_URL) return toast('URL sudah diatur di app.js', 'info');
  S.url = $('#url').value.trim(); save(); toast('URL disimpan');
};
$('#btnCfg').onclick = () => { [...FIELDS, ...FIELDS2].forEach(([k]) => S.cfg[k] = +$('#cfg_' + k).value || DEF[k]); save(); toast('Kalibrasi disimpan') };
$('#btnReset').onclick = () => { if (confirm('Hapus SEMUA hasil lokal (termasuk antrean belum terkirim)?')) { S.hasil = []; save(); status(); toast('Data lokal dihapus', 'info') } };
$('#btnPull').onclick = () => pull();
$('#btnTest').onclick = async () => { try { const j = await api(); toast(`Koneksi OK: ${j.siswa.length} siswa, ${j.kunci.length} butir kunci`) } catch (e) { toast(e.message, 'err') } }; $('#btnSync').onclick = () => sync(); $('#btnSyncR').onclick = async () => { await sync(); await pull(true) };

/* ===== Sinkronisasi ===== */
async function api(opt) {
  let r;
  try { r = await fetch(S.url, { redirect: 'follow', cache: 'no-store', credentials: 'omit', ...opt }) }
  catch (e) { throw new Error(navigator.onLine ? 'Server tidak terjangkau. Cek deployment Apps Script: Execute as "Me" + akses "Anyone", lalu buka URL /exec di tab incognito.' : 'Perangkat sedang offline') }
  const t = await r.text(); let j;
  try { j = JSON.parse(t) } catch { throw new Error('Respons bukan JSON — deployment belum publik / belum diizinkan / URL salah') }
  if (j.status !== 'success') throw new Error(j.message || 'Ditolak server');
  return j;
}
async function pull(silent) {
  if (!S.url) return toast('Atur URL Web App dulu', 'warn');
  await pushKunci(); await pushHDel();
  try {
    const j = await api();
    S.siswa = j.siswa.concat(S.siswa.filter(x => x._local && !j.siswa.some(y => String(y.Nomor_Peserta).trim() === String(x.Nomor_Peserta).trim()))); S.kunci = j.kunci.filter(k => !S.kPend[k.ID_Ujian]).concat(S.kunci.filter(k => S.kPend[k.ID_Ujian] === 'save')); if (!exams().includes(S.exam)) S.exam = exams()[0] || '';
    mergeHasil(j.hasil || []); S.lastPull = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    save(); status(); fillExam(); renderKunci();
    if (!$('[data-sec="rekap"]').classList.contains('hidden')) renderRekap();
    if (silent !== true) toast(`Dimuat: ${j.siswa.length} siswa, ${j.kunci.length} butir kunci, ${(j.hasil || []).length} hasil`);
  } catch (e) { silent === true ? toast('Server tidak terjangkau — menampilkan data di perangkat ini', 'info') : toast('Gagal memuat: ' + e.message, 'err') }
}
// Gabungkan hasil dari Google Sheet ke data lokal (semua perangkat melihat data yang sama)
function mergeHasil(list) {
  const key = h => h.id_ujian + '|' + h.nomor_peserta, local = new Map(S.hasil.map(h => [key(h), h])), del = new Set(S.hDel), onSrv = new Set();
  list.forEach(sv => {
    const k = key(sv); onSrv.add(k); if (del.has(k)) return;           // sedang menunggu dihapus di server
    const lc = local.get(k);
    if (!lc) S.hasil.push({ ...sv, synced: true });
    else if (lc.synced) Object.assign(lc, sv, { synced: true });        // baris tersinkron: server = sumber kebenaran
    if (!lc || lc.synced) { if (sv.maks_essay != null) S.essayMax[sv.id_ujian] = +sv.maks_essay }
  });
  S.hasil = S.hasil.filter(h => !h.synced || onSrv.has(key(h)));        // sudah dihapus dari perangkat lain
}
async function pushHDel() {   // hapus hasil di Google Sheet
  if (!S.url || !navigator.onLine || !S.hDel.length) return;
  try {
    await api({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'deleteHasil', items: S.hDel.map(k => { const i = k.indexOf('|'); return { id_ujian: k.slice(0, i), nomor_peserta: k.slice(i + 1) } }) }) });
    S.hDel = []; save();
  } catch (e) { toast('Penghapusan belum terkirim: ' + e.message, 'warn') }
}
let syncBusy = false, syncAgain = false;
async function sync(silent) {
  if (syncBusy) { syncAgain = true; return }   // scan berikutnya saat pengiriman berjalan: kirim lagi setelah selesai
  syncBusy = true;
  try { await syncRun(silent) } finally { syncBusy = false; if (syncAgain) { syncAgain = false; sync(true) } }
}
async function syncRun(silent) {
  if (!S.url) return silent || toast('Atur URL Web App dulu', 'warn');
  await pushKunci(); await pushHDel(); S.hasil.forEach(reconcile); const p = S.hasil.filter(h => !h.synced); if (!p.length) return silent || toast('Tidak ada antrean', 'info');
  try {
    const j = await api({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'saveResults', data: p.map(({ synced, ...x }) => x) }) });
    p.forEach(h => h.synced = true); save(); toast(`${j.saved} data terkirim`);
  } catch (e) { toast('Gagal terkirim (' + e.message + ') — tersimpan di perangkat, dicoba lagi otomatis', 'err') }
  status(); renderRekap();
}

/* ===== Init ===== */
window.addEventListener('online', () => { status(); sync(true) }); window.addEventListener('offline', status);
const iv = setInterval(() => { if (window.cv && cv.Mat) { S.cv = true; status(); clearInterval(iv) } }, 400);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
drawGuide(); fillExam(); status(); tab('scan');
if (S.url && navigator.onLine) pull(true);   // pertama kali dibuka: otomatis muat siswa & kunci
