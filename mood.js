/* Premium Mood Journal — pure HTML/CSS/JS (modular Firebase) */
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-auth.js";
import { getFirestore, collection, addDoc, query, orderBy, onSnapshot, where, doc, deleteDoc, getDocs, serverTimestamp, updateDoc } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";

// ----- CONFIGURE -----
const firebaseConfig = {
apiKey: "AIzaSyCvLXQ4q_118-nw1_Jl7g7HAP90dQ66I-A",
  authDomain: "learnup-863f7.firebaseapp.com",
  projectId: "learnup-863f7",
  storageBucket: "learnup-863f7.appspot.com",
  messagingSenderId: "873460589421",
  appId: "1:873460589421:web:0c12b2b8a364a5027d7064"
};
// ---------------------

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// UI
const noteEl = document.getElementById('note');
const suggestBtn = document.getElementById('suggest-btn');
const saveBtn = document.getElementById('save-btn');
const moodPreview = document.getElementById('mood-preview');
const dailyPromptEl = document.getElementById('daily-prompt');
const coachMsg = document.getElementById('coach-msg');
const entriesEl = document.getElementById('entries');
const streakEl = document.getElementById('streak');
const lastMoodEl = document.getElementById('last-mood');
const exportBtn = document.getElementById('export-btn');
const clearBtn = document.getElementById('clear-btn');
const badgesList = document.querySelector('.badge-list');
const userNameEl = document.getElementById('user-name');

let currentUser = null;
let unsubscribe = null;
let chart = null;

// simple local sentiment mapping (fallback)
const moodMap = {
  very_happy: {emoji:'😁', score:5, label:'Very happy'},
  happy: {emoji:'🙂', score:4, label:'Happy'},
  neutral: {emoji:'😐', score:3, label:'Neutral'},
  sad: {emoji:'😟', score:2, label:'Sad'},
  angry: {emoji:'😠', score:1, label:'Angry'}
};

// daily prompts
const prompts = [
  'Name one good thing that happened today.',
  'What is one thing you are grateful for?',
  'Describe a small win you had today.',
  'What relaxed you today?',
  'What is one goal for tomorrow?'
];

function pickDailyPrompt(){
  const idx = new Date().getDate() % prompts.length;
  dailyPromptEl.textContent = prompts[idx];
}
pickDailyPrompt();

// basic AI analyzer (client-side heuristic). You can replace with a server/API call.
function analyzeTextSimple(text){
  const t = (text||'').toLowerCase();
  const pos = ['good','happy','great','love','nice','excited','proud','calm','relax','enjoy'];
  const neg = ['sad','tired','angry','hate','stress','depress','worried','anxious','bad','lonely'];
  let score = 3;
  pos.forEach(p=>{ if(t.includes(p)) score++ });
  neg.forEach(n=>{ if(t.includes(n)) score-- });
  score = Math.max(1, Math.min(5, score));
  if(score>=5) return 'very_happy';
  if(score>=4) return 'happy';
  if(score===3) return 'neutral';
  if(score===2) return 'sad';
  return 'angry';
}

// short coach replies
function coachReplyFor(moodKey){
  const replies = {
    very_happy:['That is wonderful — keep celebrating small wins! 😊','Share this joy with a friend today.'],
    happy:['Nice! Keep the momentum — maybe note what helped.','Good vibes — try a small gratitude list.'],
    neutral:['A balanced day — try a short walk to boost energy.','Neutral days are stable — small positive habit helps.'],
    sad:['I am sorry you felt sad — try breathing for 2 minutes.','It helps to write one thing you appreciated today.'],
    angry:["Take 3 deep breaths. Physical activity can help.","Pause and count to 10, then try a quick walk."]
  };
  const arr = replies[moodKey]||['I am here — would you like a tip?'];
  return arr[Math.floor(Math.random()*arr.length)];
}

// render mood preview
function renderMoodPreview(key){
  const m = moodMap[key]||moodMap.neutral;
  moodPreview.textContent = `${m.emoji} ${m.label}`;
}
renderMoodPreview('neutral');

// Chart setup
function initChart(){
  const ctx = document.getElementById('moodChart').getContext('2d');
  chart = new Chart(ctx, {
    type:'line',
    data:{labels:[], datasets:[{label:'Mood (1-5)', data:[], tension:0.3, fill:true}]},
    options:{scales:{y:{min:1,max:5,ticks:{stepSize:1}}}, plugins:{legend:{display:false}}}
  });
}
initChart();

// auth state — we assume the site already has sign-in flow; we just read current user
onAuthStateChanged(auth, user=>{
  currentUser = user;
  if(user){
    userNameEl.textContent = user.displayName || 'Student';
    startListening(user.uid);
  } else {
    userNameEl.textContent = 'Guest';
    // Optionally, instruct: please sign in to save entries
    entriesEl.innerHTML = '<div class="entry-card">Please sign in to save and view your mood entries.</div>';
  }
});

// Listen to user's entries
async function startListening(uid){
  if(unsubscribe) unsubscribe();
  const q = query(collection(db,'mood_journal'), orderBy('createdAt','desc'));
  unsubscribe = onSnapshot(q, snap=>{
    const docs = [];
    snap.forEach(d=>{ const data = d.data(); data._id = d.id; if(data.uid===uid) docs.push(data); });
    renderEntries(docs.slice(0,30));
    renderChart(docs.slice(0,14));
    calcStreakAndBadges(docs);
  });
}

// save entry
saveBtn.addEventListener('click', async ()=>{
  if(!currentUser){ alert('Please sign in to save entries.'); return; }
  const text = noteEl.value.trim();
  const moodKey = analyzeTextSimple(text);
  const createdAt = new Date().toISOString();
  const payload = { uid: currentUser.uid, note: text, mood: moodKey, createdAt };
  try{
    await addDoc(collection(db,'mood_journal'), payload);
    // update user meta (streak, lastSaved) in separate doc
    await updateUserMeta(currentUser.uid, createdAt);
    noteEl.value = '';
    renderMoodPreview(moodKey);
    coachMsg.textContent = coachReplyFor(moodKey);
  }catch(err){ console.error(err); alert('Save failed: '+err.message) }
});

// Suggest / analyze button
suggestBtn.addEventListener('click', ()=>{
  const text = noteEl.value.trim();
  if(!text){ alert('Write a short note first.'); return; }
  const moodKey = analyzeTextSimple(text);
  renderMoodPreview(moodKey);
  coachMsg.textContent = coachReplyFor(moodKey);
  // optional: call external AI API here (commented)
  /*
  fetch('/api/analyze', {method:'POST', body: JSON.stringify({text})})
    .then(r=>r.json()).then(res=>{ /* handle AI response * / })
  */
});
// 🔹 AI Mood Analyzer using DeepSeek (Hugging Face)
async function getAIMood(noteText) {
  const apiUrl = "https://api-inference.huggingface.co/models/deepseek-ai/deepseek-llm";
  const apiKey = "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"; // ← replace with your key

  const prompt = `
  Analyze this student's journal entry and return a JSON:
  {
    "emotion": "one word emotion (e.g., Happy, Sad, Anxious, Excited)",
    "reflection": "one short motivational sentence"
  }

  Entry: "${noteText}"
  `;

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ inputs: prompt })
    });

    const data = await response.json();
    const text = data[0]?.generated_text || "";
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    return jsonMatch ? JSON.parse(jsonMatch[0]) : {
      emotion: "Neutral",
      reflection: "Stay positive and consistent 💪"
    };
  } catch (err) {
    console.error("AI Mood Analyzer Error:", err);
    return { emotion: "Neutral", reflection: "Keep moving forward 🌱" };
  }
}

// render entries list
function renderEntries(items){
  entriesEl.innerHTML = '';
  if(!items.length){ entriesEl.innerHTML = '<div class="entry-card">No entries yet. Write something and save to start your streak!</div>'; lastMoodEl.textContent='—'; return; }
  items.forEach(it=>{
    const el = document.createElement('div'); el.className='entry-card';
    const left = document.createElement('div'); left.className='entry-left';
    const right = document.createElement('div'); right.className='entry-right';
    const m = moodMap[it.mood]||moodMap.neutral;
    left.innerHTML = `<div style="font-size:16px">${m.emoji} <strong>${m.label}</strong></div><div style="margin-top:6px;color:var(--muted)">${escapeHtml(it.note||'No note')}</div>`;
    right.innerHTML = `<div style="font-size:12px;color:var(--muted)">${formatDate(it.createdAt)}</div><div style="margin-top:8px"><button class="btn ghost" data-id="${it._id}">Delete</button></div>`;
    el.appendChild(left); el.appendChild(right); entriesEl.appendChild(el);
  });

  // attach delete handlers
  entriesEl.querySelectorAll('button[data-id]').forEach(b=>{
    b.addEventListener('click', async ()=>{
      if(!confirm('Delete this entry?')) return; const id = b.getAttribute('data-id'); try{ await deleteDoc(doc(db,'mood_journal',id)); }catch(err){ alert('Delete failed: '+err.message) }
    });
  });
  // last mood
  lastMoodEl.textContent = items.length ? (moodMap[items[0].mood].emoji + ' ' + moodMap[items[0].mood].label) : '—';
}

// chart render
function renderChart(items){
  const labels = items.slice().reverse().map(i=>shortDate(i.createdAt));
  const data = items.slice().reverse().map(i=> (moodMap[i.mood]||{score:3}).score );
  chart.data.labels = labels;
  chart.data.datasets[0].data = data;
  chart.update();
}

// streak and badges
async function updateUserMeta(uid, lastSavedIso){
  const metaRef = doc(db,'mood_meta', uid);
  try{
    // naive: store lastSaved and streak — get current doc
    const snap = await getDocs(collection(db,'mood_meta'));
    // rather than complex upsert via SDK, keep simple: write a user meta doc using set in your backend. For demo, skip.
  }catch(e){ console.warn('meta update skip', e) }
}

function calcStreakAndBadges(items){
  // items sorted desc
  if(!items.length){ streakEl.textContent = '0 🔥'; badgesList.innerHTML=''; return; }
  // compute streak in days
  let streak = 0; let lastDate = null;
  for(const it of items){
    const day = (new Date(it.createdAt)).toDateString();
    if(!lastDate){ streak = 1; lastDate = day; continue; }
    const d1 = new Date(lastDate); const d2 = new Date(day);
    const diff = (d1 - d2)/(1000*60*60*24);
    if(diff===1){ streak++; lastDate = day; } else if(diff===0){ continue; } else break;
  }
  streakEl.textContent = `${streak} 🔥`;
  renderBadges(streak);
}

function renderBadges(streak){
  const badges = [];
  if(streak>=3) badges.push('3-Day Streak');
  if(streak>=7) badges.push('7-Day Streak');
  if(streak>=30) badges.push('30-Day Zen');
  badgesList.innerHTML = '';
  badges.forEach(b=>{ const el = document.createElement('div'); el.className='badge'; el.textContent=b; badgesList.appendChild(el); });
}

// export json
exportBtn.addEventListener('click', async ()=>{
  if(!currentUser){ alert('Please sign in'); return; }
  const qSnap = await getDocs(collection(db,'mood_journal'));
  const docs = [];
  qSnap.forEach(d=>{ const data=d.data(); if(data.uid===currentUser.uid) docs.push({...data,id:d.id}); });
  const blob = new Blob([JSON.stringify(docs,null,2)], {type:'application/json'});
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=`mood_journal_${currentUser.uid}.json`; a.click(); URL.revokeObjectURL(url);
});

clearBtn.addEventListener('click', ()=>{ noteEl.value=''; renderMoodPreview('neutral'); coachMsg.textContent = 'Ready when you are.'; });

// small helpers
function formatDate(iso){ if(!iso) return ''; return new Date(iso).toLocaleString(); }
function shortDate(iso){ if(!iso) return ''; const d = new Date(iso); return `${d.getMonth()+1}/${d.getDate()}`; }
function escapeHtml(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// initial placeholder state
entriesEl.innerHTML = '<div class="entry-card">Loading entries…</div>';

/*
  NOTES / NEXT STEPS:
  - This implementation assumes your existing auth is active on the page. No sign-up UI is included.
  - For a stronger AI Mood Analyzer, replace analyzeTextSimple() with a server-side / API call to an LLM or sentiment model.
  - To maintain per-user meta (accurate streaks across devices), create a document at collection('mood_meta').doc(uid) and update lastSaved/streak server-side or via secure Firestore rules.
  - You can customize prompts, badges, and theme colors in mood.css and the prompts array.
*/