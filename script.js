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
function init() {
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
/** Opens the native share sheet (choose Instagram > Story). Link is inside the text so every app keeps both. */
const SHARE_TEXT = 'Send me an anonymous message 👇';
async function shareLink() {
  const full = SHARE_TEXT + '\n' + myLink();
  if (navigator.share) { try { await navigator.share({ text: full }); } catch (e) {} return; }
  try { await navigator.clipboard.writeText(full); toast('Text and link copied. Paste it in your story'); }
  catch (e) { copyLink(); }                          // desktop fallback
}

/* ---------- Instagram story ----------
 * Websites can't pre-fill Instagram's Link sticker, so we: copy the link, build a 1080x1920 story image,
 * and hand it to Instagram (share sheet on phones, or open the story camera). The user pastes the link in a Link sticker. */
let storyPromise = null;
function roundRect(x, px, py, w, h, r) {
  x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
}
async function makeStoryFile() {
  try { await document.fonts.ready; } catch (e) {}
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), F = 'Sora, system-ui, sans-serif';
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#2a0f6b'); g.addColorStop(.4, '#7b2cbf'); g.addColorStop(.75, '#ff3d9a'); g.addColorStop(1, '#ff8a3d');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = '#fff'; roundRect(x, 90, 620, 900, 560, 56); x.fill();
  x.textAlign = 'center';
  x.fillStyle = '#6d3bff'; x.font = '800 56px ' + F; x.fillText('@' + account.username, W / 2, 740);
  x.fillStyle = '#120a2a'; x.font = '800 84px ' + F;
  x.fillText('Send me an', W / 2, 880); x.fillText('anonymous', W / 2, 980); x.fillText('message', W / 2, 1080);
  x.font = '80px ' + F; x.fillText('👇', W / 2, 1400);
  return new Promise((res) => c.toBlob((b) => res(b ? new File([b], 'story.png', { type: 'image/png' }) : null), 'image/png'));
}
async function shareInstagram() {
  const link = myLink(), hint = 'Link copied. Add it with the Link sticker';
  try { navigator.clipboard.writeText(link); } catch (e) {}
  const file = await storyPromise;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {   // phones: choose Instagram > Story
    toast(hint);
    try { await navigator.share({ files: [file], text: SHARE_TEXT + '\n' + link }); } catch (e) {}
    return;
  }
  if (/Android|iPhone|iPad/i.test(navigator.userAgent)) {                      // no file sharing: open the story camera
    toast(hint);
    location.href = 'instagram://story-camera';
    setTimeout(() => { if (!document.hidden) window.open('https://www.instagram.com/', '_blank'); }, 1500);
    return;
  }
  if (file) {                                                                  // desktop: save the image
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = 'story.png'; a.click();
    toast('Image saved and link copied. Post it from Instagram on your phone');
  }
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
  pollTimer = setInterval(() => { if (!document.hidden) loadMessages(false); }, 30000);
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
    const card = document.createElement('article');
    card.className = 'msg' + (m.status === 'reported' ? ' reported' : '');
    card.style.animationDelay = Math.min(i, 10) * 40 + 'ms';
    const p = document.createElement('p'); p.textContent = m.message;     // textContent => no HTML injection
    const f = document.createElement('footer');
    const t = document.createElement('time'); t.textContent = new Date(m.date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const acts = document.createElement('div'); acts.className = 'acts';
    if (m.status !== 'reported') acts.append(actBtn('Report', () => setStatus(m.id, 'reported')));
    acts.append(actBtn('Delete', () => setStatus(m.id, 'deleted')));
    f.append(t, acts); card.append(p, f); list.append(card);
  });
}
function actBtn(label, fn) {
  const b = document.createElement('button'); b.className = 'btn ghost danger'; b.textContent = label;
  b.onclick = async () => {                          // disable both card buttons while the request runs
    const all = [...b.parentNode.children]; all.forEach((x) => (x.disabled = true)); b.classList.add('loading');
    await fn();
    all.forEach((x) => (x.disabled = false)); b.classList.remove('loading');
  };
  return b;
}
async function setStatus(messageId, status) {
  try {
    await api({ action: 'status', userId: account.userId, token: account.token, messageId, status });
    toast(status === 'deleted' ? 'Message deleted' : 'Reported and flagged for review');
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
$('#btn-continue').onclick = register;
$('#username').addEventListener('keydown', (e) => { if (e.key === 'Enter') register(); });
$('#btn-copy').onclick = copyLink;
$('#btn-share').onclick = shareLink;
$('#btn-insta').onclick = (e) => withBusy(e.currentTarget, shareInstagram);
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
