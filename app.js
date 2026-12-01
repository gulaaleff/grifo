/* Grifo — captura, grifa e cola. Sem dependências, tudo local no aparelho. */
'use strict';

const VERSAO = '1.1.0';
const $ = (s) => document.querySelector(s);
const nativo = window.GrifoAndroid || null; /* dentro do app Android */
const isAndroid = /Android/i.test(navigator.userAgent);
const podeCapturar = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !isAndroid;
const standalone = matchMedia('(display-mode: standalone)').matches;
const DIA = 86400000;

/* ---------- Preferências e atalhos ---------- */
const TOOLS = [
  ['sel', 'Mover', 'M5 3l13 8-6 2-2 6z'],
  ['crop', 'Recortar', 'M6 2v14h14M2 6h14v14'],
  ['marca', 'Grifar', 'M4 21h16M7 17l-2-2 9-9 4 4-9 9zM5 15l-2 4 4-1'],
  ['caneta', 'Caneta', 'M4 20l4-1 11-11-3-3L5 16z'],
  ['seta', 'Seta', 'M5 19L19 5M10 5h9v9'],
  ['ret', 'Caixa', 'M4 6h16v12H4z'],
  ['texto', 'Texto', 'M5 5h14M12 5v14'],
  ['num', 'Passos', 'M12 3a9 9 0 1 0 .01 0M11 9l2-1v8'],
  ['blur', 'Ocultar', 'M4 6h16v12H4zM4 12l6-6M4 18L16 6M10 18l10-10'],
  ['borr', 'Apagar', 'M8 20h12M4 16l9-9 6 6-7 7H8z'],
];
const TOOL_IDS = TOOLS.map((t) => t[0]);
const CORES = [['#C6F432', 'Lima'], ['#FFD43B', 'Amarelo'], ['#FF4F8B', 'Rosa'], ['#4361EE', 'Azul'], ['#FF8A3D', 'Laranja'], ['#FFFFFF', 'Branco'], ['#111218', 'Preto']];

const DEF_BINDS = {
  capturar: 'Ctrl+Shift+G', colar: 'Ctrl+V', copiar: 'Ctrl+C', salvar: 'Ctrl+S',
  desfazer: 'Ctrl+Z', refazer: 'Ctrl+Y', excluir: 'Delete',
  sel: 'V', crop: 'C', marca: 'H', caneta: 'P', seta: 'A', ret: 'R', texto: 'T', num: 'N', blur: 'B', borr: 'E',
};
const BIND_NOMES = {
  capturar: 'Capturar tela', colar: 'Colar imagem', copiar: 'Copiar resultado', salvar: 'Salvar PNG',
  desfazer: 'Desfazer', refazer: 'Refazer', excluir: 'Excluir selecionado',
  sel: 'Mover', crop: 'Recortar', marca: 'Grifar', caneta: 'Caneta', seta: 'Seta', ret: 'Caixa',
  texto: 'Texto', num: 'Passos', blur: 'Ocultar', borr: 'Apagar',
};
const PREF_KEY = 'grifo.prefs';
const PREF_PADRAO = { colarAoAbrir: true, recorteWindows: true, capturarAoAbrir: false, cor: '#C6F432', esp: 1 };

function lerPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (_) { p = {}; }
  return { ...PREF_PADRAO, ...p, binds: { ...DEF_BINDS, ...(p.binds || {}) } };
}
let prefs = lerPrefs();
function salvarPrefs() { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) { /* sem armazenamento */ } }

/* ---------- Banco local (IndexedDB) ---------- */
const db = (() => {
  let aberto;
  const abrir = () => aberto || (aberto = new Promise((res, rej) => {
    const r = indexedDB.open('grifo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('caps', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (modo, fn) => {
    const d = await abrir();
    return new Promise((res, rej) => {
      const t = d.transaction('caps', modo);
      const req = fn(t.objectStore('caps'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    put: (v) => tx('readwrite', (s) => s.put(v)),
    get: (id) => tx('readonly', (s) => s.get(id)),
    del: (id) => tx('readwrite', (s) => s.delete(id)),
    all: () => tx('readonly', (s) => s.getAll()),
  };
})();

/* ---------- Utilidades ---------- */
let toastTimer;
function toast(msg, opts = {}) {
  const el = $('#toast');
  $('#toast-t').textContent = msg;
  el.classList.toggle('erro', !!opts.erro);
  const a = $('#toast-a');
  if (opts.acao) { a.textContent = opts.acao; a.hidden = false; a.onclick = () => { el.hidden = true; opts.fn(); }; }
  else a.hidden = true;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, opts.acao ? 6000 : 2400);
}
const fmtData = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const plural = new Intl.PluralRules('pt-BR');
function quando(ts) {
  const d = new Date(ts), hoje = new Date();
  const ontem = new Date(hoje.getTime() - DIA);
  if (d.toDateString() === hoje.toDateString()) return 'hoje, ' + fmtHora.format(d);
  if (d.toDateString() === ontem.toDateString()) return 'ontem, ' + fmtHora.format(d);
  return fmtData.format(d);
}
function marcacoes(n) {
  if (!n) return 'sem marcações';
  return n + (plural.select(n) === 'one' ? ' marcação' : ' marcações');
}
function nomeArquivo() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `grifo-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
}
function contraste(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#111218' : '#FFFFFF';
}
function carregarImagem(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => res({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('imagem inválida')); };
    img.src = url;
  });
}

/* ---------- Navegação ---------- */
let vista = 'home';
function mostrar(v) {
  vista = v;
  $('#v-home').hidden = v !== 'home';
  $('#v-editor').hidden = v !== 'editor';
  $('#v-atalhos').hidden = v !== 'atalhos';
  if (v === 'home') listarRecentes();
  if (v === 'atalhos') montarAtalhos();
  if (v === 'editor') requestAnimationFrame(render);
}
async function rota() {
  const h = location.hash.replace('#', '');
  if (vista === 'editor' && h !== 'editor') await persistir();
  if (h === 'editor' && ed.img) mostrar('editor');
  else if (h === 'atalhos') mostrar('atalhos');
  else mostrar('home');
}
window.addEventListener('hashchange', rota);
function irPara(h) { if (location.hash !== '#' + h) location.hash = h; else rota(); }

/* ---------- Entrada de imagens ---------- */
async function lerImagemCopiada() {
  if (!navigator.clipboard || !navigator.clipboard.read) throw new Error('sem-api');
  const itens = await navigator.clipboard.read();
  for (const item of itens) {
    const tipo = item.types.find((t) => t.startsWith('image/'));
    if (tipo) return item.getType(tipo);
  }
  return null;
}
let assinaturaClip = '';
const assinatura = (b) => b ? b.size + ':' + b.type : '';

async function colar() {
  if (nativo) {
    const nome = nativo.lerImagemCopiada();
    if (nome) window.grifoReceber('captura/' + nome);
    else toast('Não há imagem copiada agora.', { erro: true });
    return;
  }
  try {
    const b = await lerImagemCopiada();
    if (!b) { toast('Não há imagem copiada agora.', { erro: true }); return; }
    assinaturaClip = assinatura(b);
    abrirEditor(b);
  } catch (_) {
    toast('Sem acesso à área de transferência. Use Ctrl+V ou a galeria.', { erro: true });
  }
}
function escolherArquivo() { $('#file').click(); }
$('#file').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (f) abrirEditor(f);
});

async function capturar() {
  if (!podeCapturar) { toast('Neste aparelho, tire o print e use Compartilhar → Grifo.'); return; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false, selfBrowserSurface: 'exclude', preferCurrentTab: false });
  } catch (_) { return; /* usuário cancelou */ }
  try {
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 300));
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    abrirEditor(blob);
  } catch (_) {
    toast('Não consegui capturar a tela.', { erro: true });
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

document.addEventListener('paste', (e) => {
  if (e.target.closest && e.target.closest('textarea, input')) return;
  const f = [...((e.clipboardData && e.clipboardData.files) || [])].find((x) => x.type.startsWith('image/'));
  if (f) { e.preventDefault(); assinaturaClip = assinatura(f); abrirEditor(f); }
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = [...((e.dataTransfer && e.dataTransfer.files) || [])].find((x) => x.type.startsWith('image/'));
  if (f) abrirEditor(f);
});

/* ---------- Editor ---------- */
const cv = $('#cv');
const ctx = cv.getContext('2d');
const stage = $('#stage');
const ed = {
  img: null, url: '', blob: null, id: '', titulo: '', criado: 0,
  objs: [], crop: null, cropDraft: null, tool: 'marca', hist: [], fut: [], sel: -1,
  drag: null, view: null, k: 1,
};

async function abrirEditor(blob, reg) {
  let carregado;
  try { carregado = await carregarImagem(blob); }
  catch (_) { toast('Não consegui abrir essa imagem.', { erro: true }); return; }
  if (vista === 'editor' && ed.img) await persistir();
  if (ed.url) URL.revokeObjectURL(ed.url);
  const { img, url } = carregado;
  const agora = Date.now();
  Object.assign(ed, {
    img, url, blob,
    id: reg ? reg.id : 'c' + agora,
    titulo: reg ? reg.titulo : 'Captura · ' + fmtData.format(new Date(agora)),
    criado: reg ? reg.criado : agora,
    objs: reg ? JSON.parse(JSON.stringify(reg.objs || [])) : [],
    crop: reg && reg.crop ? { ...reg.crop } : { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight },
    hist: [], fut: [], sel: -1, drag: null,
    k: Math.max(img.naturalWidth, img.naturalHeight) / 1000,
  });
  $('#ed-titulo').textContent = ed.titulo;
  definirFerramenta(ed.tool === 'crop' || ed.tool === 'borr' ? 'marca' : ed.tool);
  atualizarDesfazer();
  irPara('editor');
  if (!reg) persistir();
}

function fonte() { return ed.tool === 'crop' ? { x: 0, y: 0, w: ed.img.naturalWidth, h: ed.img.naturalHeight } : ed.crop; }
function calcularVista(w, h) {
  const s = fonte();
  const padX = 24, padTop = 16, padBot = ($('#bottom').offsetHeight || 90) + 24;
  const sc = Math.min((w - padX * 2) / s.w, (h - padTop - padBot) / s.h, 4);
  return { s: sc, ox: (w - s.w * sc) / 2 - s.x * sc, oy: padTop + (h - padTop - padBot - s.h * sc) / 2 - s.y * sc, src: s };
}
function paraImagem(e) {
  const r = cv.getBoundingClientRect();
  const v = ed.view;
  return { x: (e.clientX - r.left - v.ox) / v.s, y: (e.clientY - r.top - v.oy) / v.s };
}

/* Larguras em pixels da imagem, proporcionais ao tamanho dela */
const TAM = { caneta: [3, 5, 9], seta: [4, 7, 11], ret: [3, 5, 9], marca: [16, 26, 40], texto: [22, 32, 46], num: [16, 22, 30] };
const larg = (o) => (TAM[o.tipo] ? TAM[o.tipo][o.esp] : 4) * ed.k;

function caminhoSuave(c, pts) {
  c.beginPath();
  c.moveTo(pts[0].x, pts[0].y);
  if (pts.length < 3) { const p = pts[pts.length - 1]; c.lineTo(p.x + 0.01, p.y); return; }
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
    c.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const u = pts[pts.length - 1];
  c.lineTo(u.x, u.y);
}
function retNorm(o) {
  return { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) };
}
function medirTexto(c, o) {
  const tam = larg(o);
  c.font = `700 ${tam}px Inter, "Segoe UI", system-ui, sans-serif`;
  const linhas = String(o.texto).split('\n');
  const w = Math.max(...linhas.map((l) => c.measureText(l).width));
  const lh = tam * 1.25, pad = tam * 0.55;
  return { linhas, tam, lh, pad, w: w + pad * 2, h: linhas.length * lh + pad * 1.4 };
}
function retRedondo(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
let pixelTmp;
function desenharObj(c, o, img) {
  c.save();
  switch (o.tipo) {
    case 'caneta':
    case 'marca': {
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.strokeStyle = o.cor; c.lineWidth = larg(o);
      if (o.tipo === 'marca') { c.globalAlpha = 0.45; c.globalCompositeOperation = 'multiply'; c.lineCap = 'butt'; }
      caminhoSuave(c, o.pts);
      c.stroke();
      break;
    }
    case 'seta': {
      const lw = larg(o), ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
      const cab = lw * 3.6;
      c.strokeStyle = o.cor; c.fillStyle = o.cor; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(o.x1, o.y1);
      c.lineTo(o.x2 - Math.cos(ang) * cab * 0.6, o.y2 - Math.sin(ang) * cab * 0.6);
      c.stroke();
      c.beginPath();
      c.moveTo(o.x2, o.y2);
      c.lineTo(o.x2 - cab * Math.cos(ang - 0.45), o.y2 - cab * Math.sin(ang - 0.45));
      c.lineTo(o.x2 - cab * Math.cos(ang + 0.45), o.y2 - cab * Math.sin(ang + 0.45));
      c.closePath(); c.fill();
      break;
    }
    case 'ret': {
      const r = retNorm(o);
      c.strokeStyle = o.cor; c.lineWidth = larg(o); c.lineJoin = 'round';
      retRedondo(c, r.x, r.y, r.w, r.h, larg(o) * 2);
      c.stroke();
      break;
    }
    case 'blur': {
      const r = retNorm(o);
      if (r.w < 2 || r.h < 2) break;
      const bloco = Math.max(6, 10 * ed.k);
      const tw = Math.max(1, Math.ceil(r.w / bloco)), th = Math.max(1, Math.ceil(r.h / bloco));
      pixelTmp = pixelTmp || document.createElement('canvas');
      pixelTmp.width = tw; pixelTmp.height = th;
      const t = pixelTmp.getContext('2d');
      t.imageSmoothingEnabled = true;
      t.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, tw, th);
      c.imageSmoothingEnabled = false;
      c.drawImage(pixelTmp, 0, 0, tw, th, r.x, r.y, r.w, r.h);
      break;
    }
    case 'texto': {
      const m = medirTexto(c, o);
      o.w = m.w; o.h = m.h;
      const sombra = m.tam * 0.14;
      retRedondo(c, o.x + sombra, o.y + sombra, m.w, m.h, m.tam * 0.5);
      c.fillStyle = '#111218'; c.fill();
      retRedondo(c, o.x, o.y, m.w, m.h, m.tam * 0.5);
      c.fillStyle = o.cor; c.fill();
      c.lineWidth = m.tam * 0.09; c.strokeStyle = '#111218'; c.stroke();
      c.fillStyle = contraste(o.cor); c.textBaseline = 'top';
      m.linhas.forEach((l, i) => c.fillText(l, o.x + m.pad, o.y + m.pad * 0.7 + i * m.lh + m.tam * 0.08));
      break;
    }
    case 'num': {
      const r = larg(o);
      c.beginPath(); c.arc(o.x, o.y, r, 0, Math.PI * 2);
      c.fillStyle = o.cor; c.fill();
      c.lineWidth = r * 0.16; c.strokeStyle = '#111218'; c.stroke();
      c.fillStyle = contraste(o.cor);
      c.font = `800 ${r * 1.15}px Inter, "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(o.n), o.x, o.y + r * 0.06);
      break;
    }
  }
  c.restore();
}
function desenharObjs(c, objs, img) {
  objs.filter((o) => o.tipo === 'blur').forEach((o) => desenharObj(c, o, img));
  objs.filter((o) => o.tipo !== 'blur').forEach((o) => desenharObj(c, o, img));
}
function caixa(o) {
  if (o.pts) {
    const xs = o.pts.map((p) => p.x), ys = o.pts.map((p) => p.y), m = larg(o) / 2;
    return { x: Math.min(...xs) - m, y: Math.min(...ys) - m, w: Math.max(...xs) - Math.min(...xs) + 2 * m, h: Math.max(...ys) - Math.min(...ys) + 2 * m };
  }
  if (o.tipo === 'texto') return { x: o.x, y: o.y, w: o.w || 50, h: o.h || 30 };
  if (o.tipo === 'num') { const r = larg(o); return { x: o.x - r, y: o.y - r, w: 2 * r, h: 2 * r }; }
  const r = retNorm(o), m = (o.tipo === 'blur' ? 0 : larg(o));
  return { x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m };
}
function acertar(p) {
  const folga = 10 / ed.view.s;
  for (let i = ed.objs.length - 1; i >= 0; i--) {
    const b = caixa(ed.objs[i]);
    if (p.x >= b.x - folga && p.x <= b.x + b.w + folga && p.y >= b.y - folga && p.y <= b.y + b.h + folga) return i;
  }
  return -1;
}
function mover(o, dx, dy) {
  if (o.pts) o.pts.forEach((p) => { p.x += dx; p.y += dy; });
  else if ('x1' in o) { o.x1 += dx; o.x2 += dx; o.y1 += dy; o.y2 += dy; }
  else { o.x += dx; o.y += dy; }
}

function render() {
  if (vista !== 'editor') return;
  const dpr = window.devicePixelRatio || 1;
  const r = stage.getBoundingClientRect();
  const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  if (!ed.img) return;
  ed.view = calcularVista(r.width, r.height);
  const { s, ox, oy, src } = ed.view;
  const X = ox + src.x * s, Y = oy + src.y * s, Wd = src.w * s, Hd = src.h * s;

  ctx.save();
  ctx.shadowColor = 'rgba(67,40,140,0.2)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#fff'; ctx.fillRect(X, Y, Wd, Hd);
  ctx.restore();

  ctx.save();
  ctx.beginPath(); ctx.rect(X, Y, Wd, Hd); ctx.clip();
  ctx.translate(ox, oy); ctx.scale(s, s);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(ed.img, 0, 0);
  const lista = ed.drag && ed.drag.preview ? ed.objs.concat([ed.drag.preview]) : ed.objs;
  desenharObjs(ctx, lista, ed.img);
  ctx.restore();

  if (ed.tool === 'sel' && ed.sel >= 0 && ed.objs[ed.sel]) {
    const b = caixa(ed.objs[ed.sel]);
    ctx.save();
    ctx.setLineDash([6, 5]); ctx.lineWidth = 2; ctx.strokeStyle = '#4361EE';
    ctx.strokeRect(ox + b.x * s - 4, oy + b.y * s - 4, b.w * s + 8, b.h * s + 8);
    ctx.restore();
  }
  if (ed.tool === 'crop' && ed.cropDraft) {
    const c = ed.cropDraft;
    const cx = ox + c.x * s, cy = oy + c.y * s, cw = c.w * s, ch = c.h * s;
    ctx.save();
    ctx.fillStyle = 'rgba(17,18,24,0.5)';
    ctx.beginPath(); ctx.rect(X, Y, Wd, Hd); ctx.rect(cx, cy, cw, ch); ctx.fill('evenodd');
    ctx.strokeStyle = '#C6F432'; ctx.lineWidth = 3; ctx.strokeRect(cx, cy, cw, ch);
    ctx.fillStyle = '#C6F432';
    [[cx, cy], [cx + cw, cy], [cx, cy + ch], [cx + cw, cy + ch]].forEach(([hx, hy]) => {
      ctx.beginPath(); ctx.arc(hx, hy, 8, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#111218'; ctx.stroke();
    });
    ctx.restore();
  }
}
new ResizeObserver(() => render()).observe(stage);

/* Histórico */
function snapshot() { return JSON.stringify({ o: ed.objs, c: ed.crop }); }
function empilhar() {
  ed.hist.push(snapshot());
  if (ed.hist.length > 80) ed.hist.shift();
  ed.fut = [];
  atualizarDesfazer();
}
function restaurar(json) { const d = JSON.parse(json); ed.objs = d.o; ed.crop = d.c; ed.sel = -1; }
function desfazer() { if (!ed.hist.length) return; ed.fut.push(snapshot()); restaurar(ed.hist.pop()); atualizarDesfazer(); render(); persistirDepois(); }
function refazer() { if (!ed.fut.length) return; ed.hist.push(snapshot()); restaurar(ed.fut.pop()); atualizarDesfazer(); render(); persistirDepois(); }
function atualizarDesfazer() { $('#ed-desfazer').disabled = !ed.hist.length; $('#ed-refazer').disabled = !ed.fut.length; }

/* Ponteiro */
const HANDLE = 22;
cv.addEventListener('pointerdown', (e) => {
  if (!ed.img || ed.drag) return;
  cv.setPointerCapture(e.pointerId);
  const p = paraImagem(e);
  const base = { id: e.pointerId, ini: p, ult: p };
  const t = ed.tool, cor = prefs.cor, esp = prefs.esp;
  if (t === 'sel') {
    ed.sel = acertar(p);
    ed.drag = ed.sel >= 0 ? { ...base, modo: 'mover', empilhou: false } : null;
  } else if (t === 'borr') {
    const i = acertar(p);
    if (i >= 0) { empilhar(); ed.objs.splice(i, 1); persistirDepois(); }
    ed.drag = { ...base, modo: 'apagar' };
  } else if (t === 'caneta' || t === 'marca') {
    ed.drag = { ...base, preview: { tipo: t, cor, esp, pts: [p] } };
  } else if (t === 'seta' || t === 'ret' || t === 'blur') {
    ed.drag = { ...base, preview: { tipo: t, cor, esp, x1: p.x, y1: p.y, x2: p.x, y2: p.y } };
  } else if (t === 'num') {
    empilhar();
    const n = ed.objs.filter((o) => o.tipo === 'num').reduce((m, o) => Math.max(m, o.n), 0) + 1;
    ed.objs.push({ tipo: 'num', cor, esp, x: p.x, y: p.y, n });
    persistirDepois();
  } else if (t === 'texto') {
    pedirTexto(p);
  } else if (t === 'crop') {
    const c = ed.cropDraft, s = ed.view.s;
    const cantos = [['nw', c.x, c.y], ['ne', c.x + c.w, c.y], ['sw', c.x, c.y + c.h], ['se', c.x + c.w, c.y + c.h]];
    const canto = cantos.find(([, hx, hy]) => Math.hypot((hx - p.x) * s, (hy - p.y) * s) < HANDLE);
    if (canto) ed.drag = { ...base, modo: 'canto', canto: canto[0], orig: { ...c } };
    else if (!(c.w >= ed.img.naturalWidth - 1 && c.h >= ed.img.naturalHeight - 1) && p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h) ed.drag = { ...base, modo: 'moverCrop', orig: { ...c } };
    else ed.drag = { ...base, modo: 'novoCrop' };
  }
  render();
});
cv.addEventListener('pointermove', (e) => {
  const d = ed.drag;
  if (!d || e.pointerId !== d.id) return;
  const p = paraImagem(e);
  const W = ed.img.naturalWidth, H = ed.img.naturalHeight;
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  if (d.preview) {
    if (d.preview.pts) {
      const u = d.preview.pts[d.preview.pts.length - 1];
      if (Math.hypot(p.x - u.x, p.y - u.y) * ed.view.s > 1.5) d.preview.pts.push(p);
    } else { d.preview.x2 = p.x; d.preview.y2 = p.y; }
  } else if (d.modo === 'mover') {
    if (!d.empilhou) { empilhar(); d.empilhou = true; }
    mover(ed.objs[ed.sel], p.x - d.ult.x, p.y - d.ult.y);
  } else if (d.modo === 'apagar') {
    const i = acertar(p);
    if (i >= 0) { empilhar(); ed.objs.splice(i, 1); }
  } else if (d.modo === 'novoCrop') {
    const x1 = cl(d.ini.x, 0, W), y1 = cl(d.ini.y, 0, H), x2 = cl(p.x, 0, W), y2 = cl(p.y, 0, H);
    ed.cropDraft = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(1, Math.abs(x2 - x1)), h: Math.max(1, Math.abs(y2 - y1)) };
  } else if (d.modo === 'moverCrop') {
    const o = d.orig;
    ed.cropDraft = { ...o, x: cl(o.x + p.x - d.ini.x, 0, W - o.w), y: cl(o.y + p.y - d.ini.y, 0, H - o.h) };
  } else if (d.modo === 'canto') {
    const o = d.orig;
    let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
    if (d.canto.includes('w')) x1 = cl(p.x, 0, x2 - 10); else x2 = cl(p.x, x1 + 10, W);
    if (d.canto.includes('n')) y1 = cl(p.y, 0, y2 - 10); else y2 = cl(p.y, y1 + 10, H);
    ed.cropDraft = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  d.ult = p;
  render();
});
function soltar(e) {
  const d = ed.drag;
  if (!d || e.pointerId !== d.id) return;
  ed.drag = null;
  if (d.preview) {
    const pv = d.preview, s = ed.view.s;
    const valido = pv.pts ? pv.pts.length > 1 || pv.tipo === 'caneta' : Math.hypot((pv.x2 - pv.x1) * s, (pv.y2 - pv.y1) * s) > 6;
    if (valido) {
      if (pv.tipo === 'marca' && pv.pts.length > 2) endireitar(pv);
      empilhar(); ed.objs.push(pv);
    }
  }
  if (d.modo === 'novoCrop' && ed.cropDraft && (ed.cropDraft.w * ed.view.s < 12 || ed.cropDraft.h * ed.view.s < 12)) {
    ed.cropDraft = { ...ed.crop };
  }
  if (d.modo !== 'novoCrop' && d.modo !== 'moverCrop' && d.modo !== 'canto') persistirDepois();
  render();
}
cv.addEventListener('pointerup', soltar);
cv.addEventListener('pointercancel', soltar);

/* Grifo quase reto vira reto, como marca-texto de verdade */
function endireitar(o) {
  const a = o.pts[0], b = o.pts[o.pts.length - 1];
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  if (dist < 20 * ed.k) return;
  const desvio = Math.max(...o.pts.map((p) => Math.abs((b.y - a.y) * p.x - (b.x - a.x) * p.y + b.x * a.y - b.y * a.x) / dist));
  if (desvio < larg(o) * 0.6) o.pts = [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b];
}

/* Texto */
let posTexto = null;
const dlg = $('#dlg-texto');
function pedirTexto(p) {
  posTexto = p;
  $('#txt').value = '';
  dlg.showModal();
  $('#txt').focus();
}
$('#txt').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); dlg.close('ok'); }
});
dlg.addEventListener('close', () => {
  const t = $('#txt').value.trim();
  if (dlg.returnValue === 'ok' && t && posTexto) {
    empilhar();
    ed.objs.push({ tipo: 'texto', cor: prefs.cor, esp: prefs.esp, x: posTexto.x, y: posTexto.y, texto: t });
    persistirDepois();
    render();
  }
  posTexto = null;
});

/* Ferramentas e paleta */
function montarDock() {
  const dock = $('#dock');
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  dock.innerHTML =
    TOOLS.map(([id, nome, d]) => `<button class="tool pr" data-tool="${id}" aria-label="${nome}" title="${nome}">${svg(d)}</button>`).join('') +
    '<span class="sep" aria-hidden="true"></span>' +
    CORES.map(([hex, nome]) => `<button class="cor pr" data-cor="${hex}" aria-label="Cor ${nome}" title="${nome}"><span style="background:${hex}${hex === '#111218' ? ';box-shadow:inset 0 0 0 2px #555' : ''}"></span></button>`).join('') +
    '<span class="sep" aria-hidden="true"></span>' +
    [0, 1, 2].map((n) => `<button class="esp pr" data-esp="${n}" aria-label="Espessura ${n + 1}" title="Espessura ${n + 1}"><span></span></button>`).join('');
  dock.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tool) definirFerramenta(b.dataset.tool);
    if (b.dataset.cor) { prefs.cor = b.dataset.cor; salvarPrefs(); aplicarEstiloSel(); atualizarDock(); }
    if (b.dataset.esp) { prefs.esp = +b.dataset.esp; salvarPrefs(); aplicarEstiloSel(); atualizarDock(); }
  });
}
function aplicarEstiloSel() {
  if (ed.tool === 'sel' && ed.sel >= 0 && ed.objs[ed.sel]) {
    empilhar();
    const o = ed.objs[ed.sel];
    if (o.tipo !== 'blur') o.cor = prefs.cor;
    o.esp = prefs.esp;
    persistirDepois();
    render();
  }
}
function atualizarDock() {
  document.querySelectorAll('.tool').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === ed.tool)));
  document.querySelectorAll('.cor').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cor === prefs.cor)));
  document.querySelectorAll('.esp').forEach((b) => {
    const on = +b.dataset.esp === prefs.esp;
    b.setAttribute('aria-pressed', String(on));
    const n = +b.dataset.esp, sp = b.firstElementChild;
    sp.style.width = sp.style.height = (n * 5 + 6) + 'px';
    sp.style.background = prefs.cor === '#111218' ? '#E6E7EE' : prefs.cor;
  });
  const t = TOOLS.find((x) => x[0] === ed.tool);
  const tecla = prefs.binds[ed.tool];
  $('#toolchip').innerHTML = '';
  $('#toolchip').append(t[1]);
  if (tecla && !isAndroid) { const sm = document.createElement('small'); sm.textContent = 'tecla ' + tecla; $('#toolchip').append(sm); }
}
function definirFerramenta(t) {
  if (ed.tool === 'crop' && t !== 'crop') ed.cropDraft = null;
  ed.tool = t;
  if (t === 'crop' && ed.img) ed.cropDraft = { ...ed.crop };
  if (t !== 'sel') ed.sel = -1;
  $('#crop-bar').hidden = t !== 'crop';
  $('#toolchip').hidden = t === 'crop';
  atualizarDock();
  render();
}
$('#crop-ok').addEventListener('click', () => {
  const c = ed.cropDraft;
  if (c) { empilhar(); ed.crop = { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) }; persistirDepois(); }
  definirFerramenta('marca');
});
$('#crop-tudo').addEventListener('click', () => { ed.cropDraft = { x: 0, y: 0, w: ed.img.naturalWidth, h: ed.img.naturalHeight }; render(); });

/* Exportar */
function exportar(escala = 1, tipo = 'image/png', q) {
  const { x, y, w, h } = ed.crop;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * escala)); c.height = Math.max(1, Math.round(h * escala));
  const g = c.getContext('2d');
  g.scale(escala, escala); g.translate(-x, -y);
  g.imageSmoothingQuality = 'high';
  g.drawImage(ed.img, 0, 0);
  desenharObjs(g, ed.objs, ed.img);
  return new Promise((r) => c.toBlob(r, tipo, q));
}
function paraBase64(blob) {
  return new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
}
async function copiarResultado() {
  if (!ed.img) return;
  if (nativo) {
    const ok = nativo.copiarImagem(await paraBase64(await exportar()));
    if (ok) { $('#ed-copiar-t').textContent = 'Copiado!'; setTimeout(() => { $('#ed-copiar-t').textContent = 'Copiar'; }, 1600); toast('Copiado. Agora é só colar no caderno.'); }
    else toast('Não consegui copiar. Use Compartilhar.', { erro: true });
    persistir();
    return;
  }
  try {
    if (!window.ClipboardItem || !navigator.clipboard || !navigator.clipboard.write) throw new Error('sem-api');
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': exportar() })]);
    const b = $('#ed-copiar-t');
    b.textContent = 'Copiado!';
    setTimeout(() => { b.textContent = 'Copiar'; }, 1600);
    toast('Copiado. Agora é só colar no caderno.');
    assinaturaClip = '';
  } catch (_) {
    const ok = await compartilhar(true);
    if (!ok) toast('Este navegador não deixou copiar a imagem. Use Salvar.', { erro: true });
  }
  persistir();
}
async function salvarArquivo() {
  if (!ed.img) return;
  const b = await exportar();
  if (nativo) {
    const ok = nativo.salvarImagem(await paraBase64(b), nomeArquivo());
    toast(ok ? 'Salvo em Imagens › Grifo.' : 'Não consegui salvar.', { erro: !ok });
    persistir();
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = nomeArquivo();
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(isAndroid ? 'Salvo em Downloads.' : 'PNG salvo.');
  persistir();
}
async function compartilhar(silencioso) {
  if (nativo) return nativo.compartilharImagem(await paraBase64(await exportar()));
  try {
    const b = await exportar();
    const f = new File([b], nomeArquivo(), { type: 'image/png' });
    if (!navigator.canShare || !navigator.canShare({ files: [f] })) return false;
    await navigator.share({ files: [f] });
    return true;
  } catch (err) {
    if (!silencioso && err && err.name !== 'AbortError') toast('Não deu para compartilhar.', { erro: true });
    return err && err.name === 'AbortError';
  }
}

/* Persistência das recentes */
let persistTimer;
function persistirDepois() { clearTimeout(persistTimer); persistTimer = setTimeout(persistir, 800); }
async function persistir() {
  clearTimeout(persistTimer);
  if (!ed.img || !ed.blob) return;
  try {
    const miniEscala = Math.min(1, 480 / ed.crop.w);
    const mini = await exportar(miniEscala, 'image/jpeg', 0.8);
    const thumb = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(mini); });
    await db.put({ id: ed.id, titulo: ed.titulo, criado: ed.criado, atualizado: Date.now(), blob: ed.blob, objs: ed.objs, crop: ed.crop, thumb });
  } catch (_) { /* armazenamento cheio ou indisponível */ }
}
async function listarRecentes() {
  let regs = [];
  try { regs = await db.all(); } catch (_) { regs = []; }
  const limite = Date.now() - 30 * DIA;
  const velhos = regs.filter((r) => (r.atualizado || r.criado) < limite);
  velhos.forEach((r) => db.del(r.id).catch(() => {}));
  regs = regs.filter((r) => (r.atualizado || r.criado) >= limite).sort((a, b) => b.atualizado - a.atualizado);
  const box = $('#recentes');
  box.innerHTML = '';
  $('#rec-vazio').hidden = regs.length > 0;
  regs.slice(0, 40).forEach((r) => {
    const el = document.createElement('div');
    el.className = 'rec';
    const abrir = document.createElement('button');
    abrir.className = 'rec-open';
    const im = document.createElement('div');
    im.className = 'rec-img';
    im.style.backgroundImage = `url("${r.thumb}")`;
    const t = document.createElement('span'); t.className = 'rec-t'; t.textContent = r.titulo;
    const m = document.createElement('span'); m.className = 'rec-m'; m.textContent = quando(r.atualizado) + ' · ' + marcacoes((r.objs || []).length);
    abrir.setAttribute('aria-label', 'Abrir ' + r.titulo);
    abrir.append(im, t, m);
    abrir.addEventListener('click', () => abrirEditor(r.blob, r));
    const del = document.createElement('button');
    del.className = 'rec-del pr';
    del.setAttribute('aria-label', 'Apagar ' + r.titulo);
    del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    del.addEventListener('click', async () => { await db.del(r.id); listarRecentes(); toast('Captura apagada.'); });
    el.append(abrir, del);
    box.append(el);
  });
}
async function ultimaCaptura() {
  const regs = (await db.all().catch(() => [])).sort((a, b) => b.atualizado - a.atualizado);
  if (regs[0]) abrirEditor(regs[0].blob, regs[0]);
  else toast('Ainda não há capturas.');
}

/* ---------- Atalhos de teclado ---------- */
function combo(e) {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return null;
  const p = [];
  if (e.ctrlKey || e.metaKey) p.push('Ctrl');
  if (e.altKey) p.push('Alt');
  if (e.shiftKey) p.push('Shift');
  let k;
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
  else if (e.key === ' ') k = 'Espaço';
  else k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  p.push(k);
  return p.join('+');
}
let gravando = null;
document.addEventListener('keydown', (e) => {
  if (gravando) {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { gravando = null; montarAtalhos(); return; }
    const c = combo(e);
    if (!c) return;
    const outro = Object.keys(prefs.binds).find((k) => k !== gravando && prefs.binds[k] === c);
    if (outro) { prefs.binds[outro] = ''; toast(`${c} saiu de "${BIND_NOMES[outro]}".`); }
    prefs.binds[gravando] = c;
    gravando = null;
    salvarPrefs(); montarAtalhos(); atualizarTeclaCaptura();
    return;
  }
  if (e.target.closest && e.target.closest('input, textarea, dialog')) return;
  if (e.key === 'Escape' && vista === 'editor' && ed.tool === 'crop') { definirFerramenta('marca'); return; }
  const c = combo(e);
  if (!c) return;
  const acao = Object.keys(prefs.binds).find((k) => prefs.binds[k] === c);
  if (!acao) return;
  const noEditor = vista === 'editor' && !!ed.img;
  if (TOOL_IDS.includes(acao)) { if (noEditor) { e.preventDefault(); definirFerramenta(acao); } return; }
  switch (acao) {
    case 'capturar': e.preventDefault(); capturar(); break;
    case 'colar': if (c !== 'Ctrl+V') { e.preventDefault(); colar(); } break; /* Ctrl+V cai no evento paste */
    case 'copiar': if (noEditor && !String(window.getSelection())) { e.preventDefault(); copiarResultado(); } break;
    case 'salvar': if (noEditor) { e.preventDefault(); salvarArquivo(); } break;
    case 'desfazer': if (noEditor) { e.preventDefault(); desfazer(); } break;
    case 'refazer': if (noEditor) { e.preventDefault(); refazer(); } break;
    case 'excluir': if (noEditor && ed.sel >= 0) { e.preventDefault(); empilhar(); ed.objs.splice(ed.sel, 1); ed.sel = -1; persistirDepois(); render(); } break;
  }
}, true);

function montarAtalhos() {
  const box = $('#binds');
  box.innerHTML = '';
  Object.keys(BIND_NOMES).forEach((acao) => {
    const linha = document.createElement('div');
    linha.className = 'bind';
    const nome = document.createElement('span'); nome.textContent = BIND_NOMES[acao];
    const tecla = document.createElement('span');
    const rec = gravando === acao, valor = prefs.binds[acao];
    tecla.className = 'key' + (rec ? ' rec-on' : '') + (!valor && !rec ? ' vazia' : '');
    tecla.textContent = rec ? 'pressione…' : (valor || 'sem atalho');
    const b = document.createElement('button');
    b.className = 'pr';
    b.textContent = rec ? 'Cancelar' : 'Alterar';
    b.addEventListener('click', () => { gravando = rec ? null : acao; montarAtalhos(); });
    linha.append(nome, tecla, b);
    box.append(linha);
  });
  document.querySelectorAll('.sw[data-pref]').forEach((s) => s.setAttribute('aria-checked', String(!!prefs[s.dataset.pref])));
  if (nativo) atualizarNativo();
}
document.querySelectorAll('.sw[data-pref]').forEach((s) => s.addEventListener('click', () => {
  prefs[s.dataset.pref] = !prefs[s.dataset.pref];
  salvarPrefs();
  s.setAttribute('aria-checked', String(prefs[s.dataset.pref]));
}));
$('#bind-reset').addEventListener('click', () => { prefs.binds = { ...DEF_BINDS }; salvarPrefs(); montarAtalhos(); atualizarTeclaCaptura(); toast('Atalhos restaurados.'); });
function atualizarTeclaCaptura() { $('#kbd-capturar').textContent = prefs.binds.capturar || 'sem atalho'; $('#kbd-capturar').hidden = !prefs.binds.capturar; }

/* ---------- Início rápido (precisa de toque) ---------- */
function pedirToque(msg, rotulo, fn) {
  $('#launch-msg').textContent = msg;
  $('#launch-go').textContent = rotulo;
  $('#launch').hidden = false;
  $('#launch-go').onclick = () => { $('#launch').hidden = true; fn(); };
  $('#launch-go').focus();
}
$('#launch-x').addEventListener('click', () => { $('#launch').hidden = true; });

async function permissaoClipboard() {
  try { return (await navigator.permissions.query({ name: 'clipboard-read' })).state; }
  catch (_) { return 'unknown'; }
}
async function verificarClipboard(origem) {
  if (await permissaoClipboard() !== 'granted') return false;
  try {
    const b = await lerImagemCopiada();
    const sig = assinatura(b);
    if (!b || sig === assinaturaClip) return false;
    assinaturaClip = sig;
    if (vista === 'editor' && origem === 'foco') {
      toast('Tem um recorte novo copiado.', { acao: 'Grifar', fn: () => abrirEditor(b) });
    } else abrirEditor(b);
    return true;
  } catch (_) { return false; }
}
window.addEventListener('focus', () => { if (prefs.recorteWindows && !isAndroid) verificarClipboard('foco'); });

/* ---------- App Android ---------- */
window.grifoReceber = async (caminho) => {
  try {
    const r = await fetch(caminho);
    if (!r.ok) throw new Error('sem arquivo');
    abrirEditor(await r.blob());
  } catch (_) { toast('Não recebi a imagem. Tente de novo.', { erro: true }); }
};
window.grifoVoltar = () => {
  for (const d of document.querySelectorAll('dialog[open]')) { d.close(); return true; }
  if (!$('#launch').hidden) { $('#launch').hidden = true; return true; }
  if (vista !== 'home') { irPara('inicio'); return true; }
  return false;
};
window.grifoRetomar = () => { atualizarNativo(); if (vista === 'home') listarRecentes(); };
window.grifoAtivar = () => { irPara('atalhos'); abrirAtivacao(); };

function abrirAtivacao() { const d = $('#dlg-ativar'); if (!d.open) d.showModal(); }
function atualizarNativo() {
  if (!nativo) return;
  const ativo = !!nativo.servicoAtivo();
  const card = $('#card-atalho');
  card.classList.toggle('on', ativo);
  $('#atalho-t').textContent = ativo ? 'Capturar agora' : 'Ativar atalho de print';
  $('#atalho-d').textContent = ativo
    ? 'O Grifo sai da frente e captura a tela de trás. No dia a dia, use o botão flutuante ou o bloco Grifo.'
    : 'Um toque no botão flutuante tira o print e abre aqui. Leva 1 minuto.';
  $('#nat-status-t').textContent = ativo ? 'Atalho de print ligado' : 'Atalho de print desligado';
  $('#nat-status-d').textContent = ativo ? 'Pronto. Use o botão flutuante ou o bloco nas Configurações rápidas.' : 'Ative uma vez e o print passa a ser um toque.';
  $('#nat-ativar').textContent = ativo ? 'Ajustes' : 'Ativar';
  $('#nat-bolha').setAttribute('aria-checked', String(!!nativo.bolhaLigada()));
  if (ativo && $('#dlg-ativar').open) { $('#dlg-ativar').close(); toast('Atalho ligado. Procure o botão na borda da tela.'); }
}
function prepararNativo() {
  $('#card-atalho').hidden = false;
  $('#and-nativo').hidden = false;
  $('#and-web').hidden = true;
  $('#at-windows').hidden = true;
  $('#card-atalho').addEventListener('click', () => { if (nativo.servicoAtivo()) nativo.capturarPorTras(); else abrirAtivacao(); });
  $('#nat-ativar').addEventListener('click', () => { if (nativo.servicoAtivo()) nativo.abrirAcessibilidade(); else abrirAtivacao(); });
  $('#nat-bolha').addEventListener('click', () => { const on = !nativo.bolhaLigada(); nativo.setBolha(on); atualizarNativo(); });
  $('#nat-ajustes').addEventListener('click', () => nativo.abrirAjustesDoApp());
  $('#ativar-abrir').addEventListener('click', () => nativo.abrirAcessibilidade());
  $('#ativar-liberar').addEventListener('click', () => nativo.abrirAjustesDoApp());
  const v = nativo.versao && nativo.versao();
  if (v) $('#versao').textContent = 'v' + v + ' (Android)';
  atualizarNativo();
}

async function lerCompartilhado() {
  try {
    const cache = await caches.open('grifo-share');
    const resp = await cache.match('shared-image');
    if (!resp) return null;
    const b = await resp.blob();
    await cache.delete('shared-image');
    return b;
  } catch (_) { return null; }
}

async function iniciar() {
  $('#versao').textContent = 'v' + VERSAO;
  montarDock();
  atualizarTeclaCaptura();
  $('#btn-capturar').hidden = !podeCapturar;
  $('#card-dica').hidden = podeCapturar || isAndroid;
  $('#card-apk').hidden = !isAndroid || !!nativo;
  (isAndroid ? $('#at-android .aqui') : $('#at-windows .aqui')).hidden = false;
  if (!isAndroid) $('.at-grid').prepend($('#at-windows'));
  $('#ed-compartilhar').hidden = !navigator.canShare && !nativo;
  if (nativo) prepararNativo();

  $('#btn-colar').addEventListener('click', colar);
  $('#btn-galeria').addEventListener('click', escolherArquivo);
  $('#btn-capturar').addEventListener('click', capturar);
  $('#ed-voltar').addEventListener('click', () => irPara('inicio'));
  $('#ed-desfazer').addEventListener('click', desfazer);
  $('#ed-refazer').addEventListener('click', refazer);
  $('#ed-copiar').addEventListener('click', copiarResultado);
  $('#ed-salvar').addEventListener('click', salvarArquivo);
  $('#ed-compartilhar').addEventListener('click', () => compartilhar(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden && vista === 'editor') persistir(); });

  let promptInstalar;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptInstalar = e; $('#btn-instalar').hidden = false; });
  window.addEventListener('appinstalled', () => { $('#btn-instalar').hidden = true; toast('Grifo instalado.'); });
  $('#btn-instalar').addEventListener('click', async () => { if (!promptInstalar) return; promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; $('#btn-instalar').hidden = true; });

  if ('serviceWorker' in navigator && !nativo) navigator.serviceWorker.register('sw.js').catch(() => {});

  const params = new URLSearchParams(location.search);
  const acao = params.get('acao');
  if (acao) history.replaceState(null, '', location.pathname + location.hash);
  if (location.hash === '#editor') history.replaceState(null, '', location.pathname);
  rota();

  if (acao === 'compartilhado') {
    const b = await lerCompartilhado();
    if (b) abrirEditor(b); else toast('Não recebi a imagem compartilhada. Tente de novo.', { erro: true });
    return;
  }
  if (acao === 'colar') { if (!(await verificarClipboard('inicio'))) pedirToque('Toque para colar a imagem copiada', 'Colar', colar); return; }
  if (acao === 'galeria') { pedirToque('Escolha um print da galeria', 'Abrir galeria', escolherArquivo); return; }
  if (acao === 'ultima') { ultimaCaptura(); return; }
  if (acao === 'capturar' || (prefs.capturarAoAbrir && podeCapturar && standalone)) {
    if (podeCapturar) pedirToque('Pressione Enter para escolher a tela', 'Capturar tela', capturar);
    return;
  }
  if (nativo) return;
  if (prefs.colarAoAbrir) verificarClipboard('inicio');
  else if (await permissaoClipboard() === 'granted') { try { assinaturaClip = assinatura(await lerImagemCopiada()); } catch (_) { /* nada */ } }
}
iniciar();
