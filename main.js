 
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const ASSET_PATH = 'assets/';

const SPRITES = {};
const assets = [
  // Johnny (player)
  'johnny_stand.png','johnny_right.png','johnny_right2.png','johnny_left.png','johnny_left2.png',
  // Coco
  'coco_stand.png','coco_right.png','coco_right2.png','coco_left.png','coco_left2.png',
  // World
  'tile.png','question.png','bg_riverside2.jpg',
  // Enemies
  'mush_walk.png','mush_dead.png',
  // UI & SFX
  'heart.png','balloon.png','cake.png','banner.png',
  'jump.wav','hit.wav','correct.wav'
];
let loaded = 0;
let initStarted = false;
const maybeStart = () => { if(!initStarted && loaded===assets.length){ initStarted = true; init(); } };
assets.forEach((a)=>{
  if(a.endsWith('.wav')){ SPRITES[a]=a; loaded++; maybeStart(); return; }
  const img = new Image();
  img.src = ASSET_PATH + a;
  img.onload = ()=>{ loaded++; maybeStart(); };
  img.onerror = ()=>{ loaded++; console.warn('Failed to load asset:', a); maybeStart(); };
  SPRITES[a]=img;
});
// safety: start even if some assets never fire events (shouldn't happen but helps debugging)
setTimeout(()=>{ if(!initStarted){ console.warn('Starting despite incomplete asset load. loaded=', loaded,'of',assets.length); initStarted=true; init(); } }, 4000);

const keys = {};
window.addEventListener('keydown', e=> keys[e.key]=true);
window.addEventListener('keyup', e=> keys[e.key]=false);

const state = {
  mode:'intro', // intro -> play -> end
  player: {x:40,y:300,w:40,h:56, vx:0, vy:0, onGround:false, facing:1, frame:0, animTick:0},
  coco: {x:700,y:300,w:40,h:56, facing: 1, vx: 0, frame: 0, animTick: 0},
  tiles: [],
  questions: [],
  mushrooms: [],
  cameraX:0,
  bgX: 0,
  bgKey: 'bg_riverside2.jpg',
  bgLazyAttempted: false,
  showDebugBG: true,
  hearts:0,
  showCelebration:false,
  introTick:0
};

const QUESTIONS = [
  {q:"我們第一次見面是去做什麼？", options:["看電影","吃晚餐","去爬山"], answer:0, anim:'ticket', reply:"沒錯～那天我們一起看了那部，但我記得的只有你。"},
  {q:"未來會養什麼？", options:["COCO寶貝","黃金獵犬","小孩","貓咪"], answer:null, multi:true, anim:'silhouette', reply:"我們的未來會很熱鬧，但我只在乎你在我身邊。"},
  {q:"猜猜我最想對你說什麼？", options:["我愛你","生日快樂","我們去旅行"], answer:-1, anim:'party', reply:"親親最愛的寶貝愛你生日快樂！！"}
];

function init(){
  // tiles
  for(let i=0;i<50;i++) state.tiles.push({x:i*64,y:384,w:64,h:32});
  // question blocks (placed higher so player must jump to reach)
  state.questions.push({x:360,y:260,w:48,h:48, qIndex:0, hit:false});
  state.questions.push({x:760,y:260,w:48,h:48, qIndex:1, hit:false});
  state.questions.push({x:1160,y:260,w:48,h:48, qIndex:2, hit:false});
  // mushrooms
  state.mushrooms.push({x:520,y:344,w:40,h:32,vx:1,dead:false,deadTick:0});
  state.mushrooms.push({x:920,y:344,w:40,h:32,vx:1,dead:false,deadTick:0});
  requestAnimationFrame(loop);
}

function loop(ts){
  update();
  render();
  requestAnimationFrame(loop);
}

function update(){
  if(state.mode==='intro'){
    state.introTick++;
    // simple intro: Johnny walks to Coco
    state.player.vx = 1.2;
    state.player.x += state.player.vx;
    if(state.player.x > 220){
      state.player.vx = 0;
      state.mode = 'play';
      showDialog("開場：Johnny 遇見 Coco，按 OK 開始遊戲");
    }
    return;
  }
  if(state.mode==='end') return;

  // player controls
  const p = state.player;
  p.vx = 0;
  if(keys["ArrowLeft"]||keys["a"]){ p.vx = -3; p.facing=-1; }
  if(keys["ArrowRight"]||keys["d"]){ p.vx = 3; p.facing=1; }
  if((keys["ArrowUp"]||keys["w"]) && p.onGround){ p.vy = -10; p.onGround=false; playSound('jump.wav'); }
  p.vy += 0.6; // gravity
  p.x += p.vx;
  // update background scroll based on player movement
  state.bgX += p.vx * 0.5; // parallax factor
  p.y += p.vy;
  // floor collision
  p.onGround=false;
  for(const t of state.tiles){
    if(rectIntersect(p,t)){
      if(p.vy>0 && (p.y + p.h) - t.y < 20){
        p.y = t.y - p.h;
        p.vy = 0;
        p.onGround = true;
      }
    }
  }
  // update mushrooms
  for(const m of state.mushrooms){
    if(m.dead){ m.deadTick++; continue; }
    m.x += m.vx;
    // reverse on edges
    if(m.x < 200 || m.x > 1400) m.vx *= -1;
    // collide with player
    if(rectIntersect(p, m)){
      if(p.vy > 2){ // stomped
        m.dead = true; m.deadTick=0; p.vy = -6; state.hearts += 1; playSound('correct.wav');
      } else {
        // hit
        playSound('hit.wav');
        // knockback
        p.x -= p.facing * 30;
      }
    }
  }
  // coco follow: stay at player's left-lower side
  const coco = state.coco;
  const followOffsetX = 60;  // pixels to the left of player
  const followOffsetY = 12;  // pixels below player
  const desiredX = state.player.x - followOffsetX;
  const desiredY = state.player.y + followOffsetY;
  // face toward player
  const pCenterX = state.player.x + state.player.w/2;
  const cocoCenterX = coco.x + coco.w/2;
  coco.facing = (pCenterX - cocoCenterX) >= 0 ? 1 : -1;
  // horizontal movement toward desired position
  const maxSpeed = 2.2;
  const deltaX = desiredX - coco.x;
  coco.vx = Math.abs(deltaX) < 0.5 ? 0 : Math.max(-maxSpeed, Math.min(maxSpeed, deltaX));
  coco.x += coco.vx;
  // vertical soft follow
  const deltaY = desiredY - coco.y;
  const maxStepY = 1.8;
  coco.y += Math.abs(deltaY) < 0.5 ? 0 : Math.max(-maxStepY, Math.min(maxStepY, deltaY));
  // animate coco
  coco.animTick++;
  if(coco.animTick > 10){ coco.frame = (coco.frame + 1) % 2; coco.animTick = 0; }
  // question block collisions: trigger only when hitting from below while jumping up
  for(const qb of state.questions){
    if(qb.hit) continue;
    const horizontallyOverlapping = (p.x + p.w > qb.x) && (p.x < qb.x + qb.w);
    const headY = p.y;
    const blockBottomY = qb.y + qb.h;
    const headNearBottom = headY <= blockBottomY && headY >= (blockBottomY - 12);
    if(p.vy < 0 && horizontallyOverlapping && headNearBottom){
      openQuestion(qb);
      qb.hit = true;
      // bounce player slightly downward after hit
      p.vy = 2;
    }
  }
  // camera
  state.cameraX = Math.max(0, p.x - 240);
  // hearts cap and end condition
  if(state.hearts >= 5 && !state.showCelebration){
    state.showCelebration = true;
    state.mode = 'end';
    // celebration effects could be triggered
  }
  // update animation frame (2-frame walk cycle)
  p.animTick++;
  if(p.animTick > 8){ p.frame = (p.frame+1)%2; p.animTick=0; }
}

function rectIntersect(a,b){
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function render(){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  // scrolling background using bg_riverside
  let bg = SPRITES[state.bgKey];
  // show runtime debug for background key resolution
  if(state.showDebugBG){
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(8, 8, 460, 76);
    ctx.fillStyle = '#fff';
    ctx.font = '14px monospace';
    const keys = Object.keys(SPRITES).filter(k=>k.includes('bg_river')).join(', ');
    ctx.fillText(`bgKey(expect): ${state.bgKey}`, 16, 28);
    ctx.fillText(`SPRITES has: ${keys||'(none matching bg_river*)'}`, 16, 48);
  }
  if(!bg && !state.bgLazyAttempted){
    // fallback: if user placed JPEG with unexpected name, try auto-detect existing keys once
    state.bgLazyAttempted = true;
    const candidates = ['bg_riverside2.jpg','bg_riverside2.png','bg_riverside.jpg','bg_riverside.png'];
    for(const k of candidates){ if(SPRITES[k]){ state.bgKey = k; bg = SPRITES[k]; break; } }
  }
  if(bg){
    const tileW = bg.width || bg.naturalWidth || 1;
    const scroll = ((state.bgX % tileW) + tileW) % tileW; // handle negative
    for(let x = -scroll; x < canvas.width; x += tileW){
      ctx.drawImage(bg, x, 0, tileW, canvas.height);
    }
    if(state.showDebugBG){
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(8, 8, 320, 56);
      ctx.fillStyle = '#fff';
      ctx.font = '14px monospace';
      ctx.fillText(`bgKey: ${state.bgKey}`, 16, 28);
      ctx.fillText(`imgSize: ${bg.width||0}x${bg.height||0}`, 16, 48);
    }
  } else {
    ctx.fillStyle = '#a7eaff'; ctx.fillRect(0,0,canvas.width,canvas.height);
    if(state.showDebugBG){
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(8, 8, 380, 56);
      ctx.fillStyle = '#fff';
      ctx.font = '14px monospace';
      ctx.fillText('bg image not loaded', 16, 28);
      ctx.fillText(`expect: ${state.bgKey}`, 16, 48);
    }
  }
  // tiles
  for(const t of state.tiles){ const sx = t.x - state.cameraX; ctx.drawImage(SPRITES['tile.png'], sx, t.y, t.w, t.h); }
  // question blocks (draw with slight bounce when just hit could be added later)
  for(const qb of state.questions){
    const sx = qb.x - state.cameraX;
    ctx.drawImage(SPRITES['question.png'], sx, qb.y, qb.w, qb.h);
  }
  // mushrooms
  for(const m of state.mushrooms){
    const sx = m.x - state.cameraX;
    if(m.dead) ctx.drawImage(SPRITES['mush_dead.png'], sx, m.y, m.w, m.h/2);
    else ctx.drawImage(SPRITES['mush_walk.png'], sx, m.y, m.w, m.h);
  }
  // coco (moving + directional frames)
  {
    const coco = state.coco;
    const cx = coco.x - state.cameraX;
    let cocoFrame;
    if(Math.abs(coco.vx) < 0.1){
      // idle: choose a facing-specific idle by reusing stand (no separate idle frames provided)
      cocoFrame = 'coco_stand.png';
    } else if(coco.vx > 0){
      cocoFrame = (coco.frame % 2 === 0) ? 'coco_right.png' : 'coco_right2.png';
    } else {
      cocoFrame = (coco.frame % 2 === 0) ? 'coco_left.png' : 'coco_left2.png';
    }
    ctx.drawImage(SPRITES[cocoFrame], cx, coco.y, coco.w, coco.h);
  }
  // player sprite selection
  const p = state.player;
  let frameName;
  if(Math.abs(p.vx) < 0.1){
    frameName = 'johnny_stand.png';
  } else if(p.vx > 0){
    frameName = (p.frame % 2 === 0) ? 'johnny_right.png' : 'johnny_right2.png';
  } else {
    frameName = (p.frame % 2 === 0) ? 'johnny_left.png' : 'johnny_left2.png';
  }
  const px = p.x - state.cameraX;
  ctx.drawImage(SPRITES[frameName], px, p.y, p.w, p.h);
  // UI hearts
  const heartsDiv = document.getElementById('hearts');
  heartsDiv.innerHTML = '';
  for(let i=0;i<state.hearts;i++){
    const img = document.createElement('img'); img.src = ASSET_PATH + 'heart.png'; heartsDiv.appendChild(img);
  }
  // celebration overlay if end
  if(state.mode==='end' || state.showCelebration){
    ctx.fillStyle='rgba(0,0,0,0.05)'; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(SPRITES['balloon.png'], 40, 20, 48, 64);
    ctx.drawImage(SPRITES['cake.png'], 620, 20, 96, 72);
    ctx.drawImage(SPRITES['banner.png'], 300, 8, 400, 64);
  }
}

function openQuestion(qb){
  state.paused = true;
  const q = QUESTIONS[qb.qIndex];
  const modal = document.getElementById('question-modal');
  modal.classList.remove('hidden');
  const qTitle = document.getElementById('q-title');
  qTitle.innerText = q.q;
  qTitle.classList.add('pixel-title');
  const opts = document.getElementById('q-options');
  opts.innerHTML = '';
  q.options.forEach((opt, idx)=>{
    const b = document.createElement('button'); b.innerText = opt; b.className = 'pixel-btn';
    b.onclick = ()=>{
      let isCorrect = false;
      if(q.multi) isCorrect = true;
      else if(q.answer === -1) isCorrect = false;
      else isCorrect = (q.answer === idx);
      if(isCorrect){ state.hearts += 1; showDialog(q.reply); playSound('correct.wav'); }
      else{ showDialog('好像不是喔～'); playSound('hit.wav'); }
      modal.classList.add('hidden');
      state.paused = false;
      if(q.anim === 'party'){ state.showCelebration = true; state.mode='end'; }
    };
    opts.appendChild(b);
  });
}

function showDialog(text){
  const d = document.getElementById('dialog');
  const dText = document.getElementById('dialog-text');
  dText.innerText = text;
  dText.classList.add('pixel-text');
  d.classList.remove('hidden');
  const ok = document.getElementById('dialog-ok');
  ok.classList.add('pixel-btn');
  ok.onclick = ()=> d.classList.add('hidden');
}

function playSound(name){
  // placeholder: if assets are real audio files, we can play them
  try{
    const url = ASSET_PATH + name;
    const a = new Audio(url);
    a.play().catch(()=>{});
  }catch(e){}
}

// allow down key to interact with nearby blocks
window.addEventListener('keydown',(e)=>{
  if(e.key==='ArrowDown'){
    const p = state.player;
    for(const qb of state.questions){
      if(Math.abs((qb.x+qb.w/2) - (p.x+p.w/2)) < 48){ if(!qb.hit) openQuestion(qb); qb.hit=true; }
    }
  }
});

window.addEventListener('load',()=>{
  showDialog('歡迎！操作：← → 移動，↑ 跳，↓ 互動。按 OK 開始。');
});
