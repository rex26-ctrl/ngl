'use strict';
/* ============ CONFIG: paste your deployed Apps Script Web App URL ============ */
const API_URL = 'https://script.google.com/macros/s/AKfycbwyS2PYsFofY554S2ReQoqHcoQ6PaouobXGjSWarWQzJiSnSRwrCJr5nYYeHDjYs_nIgw/exec';
/* ============================================================================= */

const $ = (s) => document.querySelector(s);
const KEY = 'anon_account';                        // { userId, token, username } - token is the private owner key
const params = new URLSearchParams(location.search);
const BASE = location.origin + location.pathname;  // main site URL (GitHub Pages)
let account = readAccount();
let pollTimer = null;

function readAccount() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
function clientId() {                              // random per-browser ID, used only for rate limiting
  let id = localStorage.getItem('anon_client');
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now()); localStorage.setItem('anon_client', id); }
  return id;
}
function show(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  clearInterval(pollTimer); window.scrollTo(0, 0);
}
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
/** Disable a button and show its spinner while a request is running. */
function busy(btn, on) { btn.disabled = on; btn.classList.toggle('loading', on); }
/** Run an async action for a button with the loading state applied. */
async function withBusy(btn, fn) { if (btn.disabled) return; busy(btn, true); try { await fn(); } finally { busy(btn, false); } }

/** POST as text/plain so the browser sends no CORS preflight (Apps Script can't answer OPTIONS). */
async function api(payload) {
  const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}
async function getProfile(id) {
  const res = await fetch(API_URL + '?action=profile&u=' + encodeURIComponent(id));
  return res.json();
}

/* ---------- Routing ---------- */
/**
 * Instagram's in-app browser blocks sharing and clipboard features, so we send the visitor to Chrome.
 * The CURRENT page address (including ?u=...) is passed to Chrome. If Chrome can't be opened, the link is copied
 * so it can be pasted into Chrome by hand.
 */
function openInChrome() {
  const u = new URL(location.href); let copied = false;
  try { navigator.clipboard.writeText(u.href).then(() => { copied = true; }, () => {}); } catch (e) {}
  const a = document.createElement('a');
  if (/Android/i.test(navigator.userAgent)) {       // Android: intent link that targets the Chrome app
    a.href = 'intent://' + u.host + u.pathname + u.search + '#Intent;scheme=' + u.protocol.replace(':', '') +
      ';package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(u.href) + ';end';
  } else {                                           // iPhone: Chrome's own URL scheme
    a.href = u.href.replace(/^https:/, 'googlechromes:').replace(/^http:/, 'googlechrome:');
  }
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => {                                 // still here after 1.5s => Chrome did not open
    if (document.hidden) return;
    $('#chrome-hint').textContent = copied
      ? 'Chrome did not open. The link is copied. Open Chrome and paste it in the address bar.'
      : 'Chrome did not open. Tap ••• at the top right and choose "Open in external browser".';
    $('#chrome-hint').hidden = false;
  }, 1500);
}

function init() {
  if (/Instagram/i.test(navigator.userAgent)) { show('browser'); return; }   // check first, before anything else
  if (API_URL.indexOf('PASTE_') === 0) { show('welcome'); $('#welcome-error').textContent = 'Set API_URL in script.js first.'; return; }
  const u = params.get('u');
  if (u) return initSend(u);
  if (account) return showLink();                    // one account per user: never show sign-up again
  show('welcome');
}

/* ---------- Welcome / register ---------- */
async function register() {
  const name = $('#username').value.trim(), err = $('#welcome-error'), btn = $('#btn-continue');
  if (btn.disabled) return;
  err.textContent = '';
  if (!/^[A-Za-z0-9_.]{3,20}$/.test(name)) { err.textContent = 'Use 3-20 letters, numbers, dots or underscores.'; return; }
  busy(btn, true);
  try {
    const d = await api({ action: 'register', username: name, clientId: clientId() });
    account = { userId: d.userId, token: d.token, username: d.username };
    localStorage.setItem(KEY, JSON.stringify(account));
    history.replaceState(null, '', BASE);
    showLink();
  } catch (e) { err.textContent = e.message; }
  busy(btn, false);
}

/* ---------- Personal link ---------- */
function myLink() { return BASE + '?u=' + account.userId; }
function showLink() {
  $('#link-name').textContent = '@' + account.username;
  $('#link-url').textContent = myLink();
  storyPromise = makeStoryFile().catch(() => null);   // prepare the story image ahead of the tap
  show('link');
}
async function copyLink() {
  try { await navigator.clipboard.writeText(myLink()); }
  catch (e) { const r = document.createRange(); r.selectNodeContents($('#link-url')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('copy'); }
  toast('Link copied');
}
const SHARE_TEXT = 'Send me an anonymous message 👇';
/** Generic overlay helpers: each resolves from a button tap (so the share sheet still counts as user-initiated). */
function choose() {
  return new Promise((res) => {
    const box = $('#choice'); box.hidden = false; $('#choice-story').focus();
    const done = (v) => { box.hidden = true; res(v); };
    $('#choice-story').onclick = () => done('story');
    $('#choice-other').onclick = () => done('other');
    $('#choice-no').onclick = () => done(null);
  });
}
/** Dialog telling the user the link is copied and how to add the sticker. Resolves true on Continue. */
function showSteps() {
  return new Promise((res) => {
    const box = $('#steps'), yes = $('#steps-yes'); box.hidden = false; yes.focus();
    const done = (v) => { box.hidden = true; res(v); };
    yes.onclick = () => done(true);
    $('#steps-no').onclick = () => done(false);
  });
}
function canShareFile(file) { return !!(file && navigator.canShare && navigator.canShare({ files: [file] })); }
function saveImage(file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = 'story.png'; a.click(); }

/** Share button: choose "Add to story" or "Others". */
async function shareLink() {
  const pick = await choose();
  if (pick === 'story') return addLinkToStory();
  if (pick === 'other') return shareOthers();
}
/** Others: normal share sheet (WhatsApp, Messages, ...) with text + link. */
async function shareOthers() {
  const text = SHARE_TEXT + '\n' + myLink();
  if (navigator.share) { try { await navigator.share({ text }); } catch (e) {} return; }
  try { await navigator.clipboard.writeText(text); toast('Text and link copied'); } catch (e) { toast('Copy the link above'); }
}
/** Add to story: copy the link, show the 3 steps, then open the share sheet with the story image (pick Instagram > Story). */
async function addLinkToStory() {
  try { navigator.clipboard.writeText(myLink()).catch(() => {}); } catch (e) {}
  const file = await storyPromise;
  if (!canShareFile(file)) {                          // desktop / no file sharing
    if (file) { saveImage(file); toast('Image saved and link copied. Post it from Instagram on your phone'); }
    else toast('Link copied');
    return;
  }
  if (!(await showSteps())) return;
  try { await navigator.share({ files: [file], text: SHARE_TEXT + '\n' + myLink() }); } catch (e) {}
}
/** Reply story: just the image, no steps and no link. */
async function shareReplyImage(file) {
  if (canShareFile(file)) { try { await navigator.share({ files: [file] }); } catch (e) {} return; }
  if (file) { saveImage(file); toast('Image saved'); }
}

/* ---------- Story images (1080x1920) ---------- */
let storyPromise = null;
const FONT = 'Sora, system-ui, sans-serif';
async function loadFonts() { try { await Promise.all([document.fonts.load('800 60px Sora'), document.fonts.load('600 40px Sora')]); } catch (e) {} }
function roundRect(x, px, py, w, h, r) {
  x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
}
function glow(x, cx, cy, r, color) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
}
/** Gradient background with soft glows. */
function storyBase() {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 1080, 1920);
  g.addColorStop(0, '#2a0f6b'); g.addColorStop(.45, '#7b2cbf'); g.addColorStop(.78, '#ff3d9a'); g.addColorStop(1, '#ff8a3d');
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
  glow(x, 1000, 160, 620, 'rgba(255,255,255,.22)'); glow(x, 60, 1720, 700, 'rgba(255,255,255,.16)'); glow(x, 90, 880, 380, 'rgba(255,138,61,.3)');
  return [c, x];
}
/** White card with a soft shadow and a gradient header band. */
function card(x, px, py, w, h, head) {
  x.save(); x.shadowColor = 'rgba(18,10,42,.4)'; x.shadowBlur = 70; x.shadowOffsetY = 26;
  x.fillStyle = '#fff'; roundRect(x, px, py, w, h, 64); x.fill(); x.restore();
  x.save(); roundRect(x, px, py, w, h, 64); x.clip();
  const g = x.createLinearGradient(px, py, px + w, py); g.addColorStop(0, '#6d3bff'); g.addColorStop(1, '#ff3d9a');
  x.fillStyle = g; x.fillRect(px, py, w, 150); x.restore();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 52px ' + FONT;
  x.fillText(head, px + w / 2, py + 76); x.textBaseline = 'alphabetic';
}
/** White circle with a down chevron (drawn, so it never depends on an emoji font). */
function arrow(x, cx, cy) {
  x.fillStyle = 'rgba(255,255,255,.96)'; x.beginPath(); x.arc(cx, cy, 46, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#6d3bff'; x.lineWidth = 9; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(cx - 18, cy - 8); x.lineTo(cx, cy + 12); x.lineTo(cx + 18, cy - 8); x.stroke();
}
/** Word-wrap text to maxW using the current canvas font; breaks very long words. */
function wrap(x, text, maxW) {
  const out = [];
  String(text).split('\n').forEach((para) => {
    let line = '';
    para.split(/\s+/).filter(Boolean).forEach((word) => {
      while (x.measureText(word).width > maxW) {
        let i = word.length; while (i > 1 && x.measureText(word.slice(0, i)).width > maxW) i--;
        if (line) { out.push(line); line = ''; }
        out.push(word.slice(0, i)); word = word.slice(i);
      }
      const t = line ? line + ' ' + word : word;
      if (x.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t;
    });
    out.push(line);
  });
  return out;
}
function toFile(c) { return new Promise((res) => c.toBlob((b) => res(b ? new File([b], 'story.png', { type: 'image/png' }) : null), 'image/png')); }

/** Story image for the Share button: invitation card + arrow (the Link sticker goes below it). */
async function makeStoryFile() {
  await loadFonts();
  const [c, x] = storyBase();
  card(x, 90, 556, 900, 620, '@' + account.username);
  x.textAlign = 'center'; x.fillStyle = '#1c1033'; x.font = '800 96px ' + FONT;
  ['Send me an', 'anonymous', 'message'].forEach((t, i) => x.fillText(t, 540, 850 + i * 112));
  arrow(x, 540, 1316);                                 // points at the empty spot where the Link sticker goes
  return toFile(c);
}
/**
 * Story image for a reply, in the classic "question sticker" style:
 * gradient header + dark body holding the anonymous message, and your reply as bold text underneath.
 */
async function makeReplyFile(message, reply) {
  await loadFonts();
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const x = c.getContext('2d'), PX = 90, W = 900, R = 72;
  x.fillStyle = '#141414'; x.fillRect(0, 0, 1080, 1920);

  // Header text ("send me anonymous messages!") wrapped to two lines
  x.font = '800 60px ' + FONT;
  const head = wrap(x, 'send me anonymous messages!', 720), headH = head.length * 78 + 110;

  // Message: pick the largest font size that fits
  const maxBody = reply ? 700 : 900;
  let size = 76, lines;
  for (; size >= 34; size -= 4) {
    x.font = '600 ' + size + 'px ' + FONT; lines = wrap(x, message, W - 140);
    if (lines.length * size * 1.3 <= maxBody) break;
  }
  size = Math.max(size, 34);
  const lh = size * 1.3, cardH = headH + lines.length * lh + 140;

  // Reply text: bold, centred under the card (shrinks to fit 4 lines)
  let rSize = 72, rLines = [];
  if (reply) {
    for (; rSize >= 44; rSize -= 4) {
      x.font = '800 ' + rSize + 'px ' + FONT; rLines = wrap(x, reply, 860);
      if (rLines.length <= 4) break;
    }
    rLines = rLines.slice(0, 4);
  }
  const rlh = rSize * 1.25, total = cardH + (reply ? 70 + rLines.length * rlh : 0);
  const top = Math.max(160, (1920 - total) / 2);

  // Card: gradient header + navy body, clipped to rounded corners
  x.save(); roundRect(x, PX, top, W, cardH, R); x.clip();
  const g = x.createLinearGradient(PX, top, PX + W, top + headH);
  g.addColorStop(0, '#e91e8c'); g.addColorStop(1, '#ff8a1f');
  x.fillStyle = g; x.fillRect(PX, top, W, headH);
  x.fillStyle = '#1e2a44'; x.fillRect(PX, top + headH, W, cardH - headH);
  x.restore();

  x.textAlign = 'center'; x.fillStyle = '#fff';
  x.font = '800 60px ' + FONT;
  head.forEach((t, i) => x.fillText(t, 540, top + (headH - head.length * 78) / 2 + 56 + i * 78));
  x.font = '600 ' + size + 'px ' + FONT;
  lines.forEach((t, i) => x.fillText(t, 540, top + headH + 70 + size * .97 + i * lh));
  if (reply) {
    x.font = '800 ' + rSize + 'px ' + FONT;
    rLines.forEach((t, i) => x.fillText(t, 540, top + cardH + 70 + rSize * .97 + i * rlh));
  }
  return toFile(c);
}

/* ---------- Send page ---------- */
let targetId = null;
async function initSend(id) {
  targetId = id;
  try {
    const p = await getProfile(id);
    if (!p.ok) throw 0;
    $('#send-name').textContent = '@' + p.username;
  } catch (e) { $('#send-form').hidden = true; $('#send-missing').hidden = false; }
  if (account) document.querySelectorAll('.js-create').forEach((b) => (b.textContent = 'Open my link'));
  show('send');
}
async function sendMessage() {
  const box = $('#message'), err = $('#send-error'), btn = $('#btn-send');
  if (btn.disabled) return;
  err.textContent = '';
  if (!box.value.trim()) { err.textContent = 'Write a message first.'; return; }
  busy(btn, true);
  try {
    await api({ action: 'send', userId: targetId, message: box.value, clientId: clientId(), website: $('#website').value });
    box.value = ''; $('#counter').textContent = '0/500';
    $('#send-form').hidden = true; $('#send-done').hidden = false;
    const c = $('.check'); c.replaceWith(c.cloneNode(true));   // replay checkmark animation
  } catch (e) { err.textContent = e.message; }
  busy(btn, false);
}

/* ---------- Dashboard ---------- */
async function openDashboard() {
  // Load first (button shows loading on the link screen), then switch screens
  if (!(await loadMessages(false))) return;
  show('dashboard');
  pollTimer = setInterval(() => { if (!document.hidden && !document.querySelector('.reply:not([hidden])')) loadMessages(false); }, 30000);   // skip refresh while a reply box is open
}
async function loadMessages(spin) {
  if (spin) { $('#dash-loading').hidden = false; $('#dash-list').innerHTML = ''; $('#dash-empty').hidden = true; }
  try {
    const d = await api({ action: 'messages', userId: account.userId, token: account.token });
    renderMessages(d);
    $('#dash-loading').hidden = true;
    return true;
  } catch (e) {
    toast(e.message === 'Unauthorized' ? 'This device lost access to the inbox.' : e.message);
    $('#dash-loading').hidden = true;
    return false;
  }
}
function renderMessages(d) {
  $('#dash-count').textContent = d.count;
  $('#dash-empty').hidden = d.count > 0;
  const list = $('#dash-list'); list.innerHTML = '';
  d.messages.forEach((m, i) => {
    const card = document.createElement('article'); card.className = 'msg';
    card.style.animationDelay = Math.min(i, 10) * 40 + 'ms';
    const p = document.createElement('p'); p.textContent = m.message;     // textContent => no HTML injection
    // Reply box: optional reply text + "Add to story" builds a story image of this message
    const box = document.createElement('div'); box.className = 'reply'; box.hidden = true;
    const ta = document.createElement('textarea'); ta.className = 'field'; ta.rows = 3; ta.maxLength = 150;
    ta.placeholder = 'Write a reply (optional)'; ta.setAttribute('aria-label', 'Your reply');
    const go = document.createElement('button'); go.className = 'btn primary'; go.textContent = 'Add to story';
    go.onclick = () => withBusy(go, async () => {
      const file = await makeReplyFile(m.message, ta.value.trim());
      await shareReplyImage(file);
    });
    box.append(ta, go);
    const f = document.createElement('footer');
    const t = document.createElement('time'); t.textContent = new Date(m.date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const acts = document.createElement('div'); acts.className = 'acts';
    const rep = document.createElement('button'); rep.className = 'btn ghost danger'; rep.textContent = 'Reply';
    rep.onclick = () => { box.hidden = !box.hidden; if (!box.hidden) ta.focus(); };
    acts.append(rep, actBtn('Delete', () => deleteMessage(m.id)));
    f.append(t, acts); card.append(p, f, box); list.append(card);
  });
}
function actBtn(label, fn) {
  const b = document.createElement('button'); b.className = 'btn ghost danger'; b.textContent = label;
  b.onclick = async () => {                          // disable the card's buttons while the request runs
    const all = [...b.parentNode.children]; all.forEach((x) => (x.disabled = true)); b.classList.add('loading');
    await fn();
    all.forEach((x) => (x.disabled = false)); b.classList.remove('loading');
  };
  return b;
}
async function deleteMessage(messageId) {
  try {
    await api({ action: 'status', userId: account.userId, token: account.token, messageId, status: 'deleted' });
    toast('Message deleted');
    await loadMessages(false);
  } catch (e) { toast(e.message); }
}

/* ---------- Delete account ---------- */
async function deleteAccount() {
  const no = $('#btn-delete-no'); no.disabled = true;
  try {
    await api({ action: 'deleteAccount', userId: account.userId, token: account.token });
  } catch (e) {
    if (e.message !== 'Unauthorized') { toast(e.message); no.disabled = false; return; }   // already gone on the server: clear locally
  }
  localStorage.removeItem(KEY); account = null;
  no.disabled = false; $('#delete-confirm').hidden = true; $('#btn-delete').hidden = false;
  $('#username').value = ''; show('welcome'); toast('Your link was deleted');
}

/* ---------- Events ---------- */
$('#btn-chrome').onclick = openInChrome;
$('#btn-continue').onclick = register;
$('#username').addEventListener('keydown', (e) => { if (e.key === 'Enter') register(); });
$('#btn-copy').onclick = copyLink;
$('#btn-share').onclick = (e) => withBusy(e.currentTarget, shareLink);
$('#btn-inbox').onclick = (e) => withBusy(e.currentTarget, openDashboard);
$('#btn-back').onclick = showLink;
$('#btn-delete').onclick = () => { $('#btn-delete').hidden = true; $('#delete-confirm').hidden = false; };
$('#btn-delete-no').onclick = () => { $('#delete-confirm').hidden = true; $('#btn-delete').hidden = false; };
$('#btn-delete-yes').onclick = (e) => withBusy(e.currentTarget, deleteAccount);
$('#btn-refresh').onclick = (e) => withBusy(e.currentTarget, () => loadMessages(false));
$('#btn-send').onclick = sendMessage;
$('#btn-again').onclick = () => { $('#send-done').hidden = true; $('#send-form').hidden = false; };
$('#message').addEventListener('input', (e) => { $('#counter').textContent = e.target.value.length + '/500'; });
document.querySelectorAll('.js-create').forEach((b) => (b.onclick = () => { location.href = BASE; }));

init();
