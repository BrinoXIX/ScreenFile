const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), img=(p,size='w500')=>/^\/[\w.-]+$/.test(p||'')?'https://image.tmdb.org/t/p/'+size+p:'', statuses=['Completed','Currently Watching','Watchlist','On Hold','Rewatching'];

const owner='db7eff7f-6caf-4331-812c-3ec3cacd2509';
const SESSION_KEY='screenfile-session';
let library=[];
try{library=JSON.parse(localStorage.getItem('screenfile-library')||'[]');if(!Array.isArray(library))library=[]}catch{}
let page='Home',filter='All',sort='Recent',q='',readOnly=true;
const share=new URLSearchParams(location.search).get('collection');
if(share){try{let x=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(share),c=>c.charCodeAt(0))));if(!Array.isArray(x))throw Error();library=x;readOnly=true}catch{alert('Invalid shared collection.')}}
const localBackup=structuredClone(library);
let cfg,session=null,rows=new Map(),busy=false;

function persistSession(){if(session)localStorage.setItem(SESSION_KEY,JSON.stringify(session));else localStorage.removeItem(SESSION_KEY)}
function clearSession(){session=null;persistSession()}
function restoreStoredSession(){try{let raw=localStorage.getItem(SESSION_KEY);if(!raw)return null;let saved=JSON.parse(raw);if(saved?.user?.id!==owner)return null;return saved}catch{return null}}
function sessionExpired(s){return !s?.expires_at||Date.now()/1000>=s.expires_at-60}

async function request(path,options={},auth=true){
  let headers={apikey:cfg.key,'Content-Type':'application/json',...options.headers};
  if(auth&&session?.access_token)headers.Authorization='Bearer '+session.access_token;
  let r=await fetch(cfg.url.replace(/\/$/,'')+path,{...options,headers});
  let raw=await r.text(),d=raw?JSON.parse(raw):null;
  if(!r.ok)throw Error(d?.msg||d?.message||d?.error_description||'Supabase request failed: '+r.status);
  return d;
}

async function refreshSession(){
  if(!session?.refresh_token)return false;
  try{
    session=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})},false);
    if(session.user?.id!==owner)throw Error('This account is not the ScreenFile owner.');
    persistSession();
    return true;
  }catch{
    clearSession();
    return false;
  }
}

async function load(){
  let data=await request('/rest/v1/screenfile_collection?select=id,user_id,entry,is_public');
  rows=new Map(data.map(x=>[x.entry.key,x]));
  library=data.map(x=>structuredClone(x.entry));
  localStorage.setItem('screenfile-library',JSON.stringify(library));
  readOnly=session?.user?.id!==owner;
  render();
  $('#account').textContent=readOnly?'Owner login':'Logout';
}

async function save(){
  if(readOnly||busy)throw Error('Not ready to save');
  busy=true;
  try{
    let current=new Map(library.map(e=>[e.key,e]));
    for(let [key,row] of rows){
      if(!current.has(key)&&row.user_id===owner){
        await request('/rest/v1/screenfile_collection?id=eq.'+row.id,{method:'DELETE',headers:{Prefer:'return=representation'}});
        rows.delete(key);
      }
    }
    for(let [key,entry] of current){
      let row=rows.get(key);
      if(row&&JSON.stringify(row.entry)===JSON.stringify(entry))continue;
      let d=await request('/rest/v1/screenfile_collection'+(row?'?id=eq.'+row.id:''),{
        method:row?'PATCH':'POST',
        headers:{Prefer:'return=representation'},
        body:JSON.stringify({entry,...(!row?{user_id:owner,is_public:true}:{})})
      });
      if(!d?.length)throw Error('Database did not save the entry');
      rows.set(key,structuredClone(d[0]));
    }
    localStorage.setItem('screenfile-library',JSON.stringify(library));
    render();
  }catch(e){
    notify('Save failed: '+e.message);
    try{await load()}catch{}
    throw e;
  }finally{busy=false}
}

async function login(){
  modal(`<div class="modalpad"><h2>Owner login</h2><form id="loginform"><label>Email<input name="email" type="email" required autocomplete="username"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><div class="actions"><button class="primary">Sign in</button></div><p id="loginerror"></p></form></div>`);
  $('#loginform').onsubmit=async ev=>{
    ev.preventDefault();
    let f=new FormData(ev.target);
    try{
      session=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:f.get('email'),password:f.get('password')})},false);
      if(session.user.id!==owner){clearSession();throw Error('This account is not the ScreenFile owner.')}
      persistSession();
      await load();
      $('#modal').close();
      notify('Signed in');
      if(localBackup.length&&!library.length&&confirm('Import your existing local collection into Supabase?')){library=structuredClone(localBackup);await save()}
    }catch(e){
      let el=$('#loginerror');
      if(el)el.textContent=e.message;else notify(e.message)
    }
  }
}

async function init(){
  if(share){$('#account').hidden=true;$('#add').hidden=true;render();return}
  library=[];
  render();
  try{
    cfg=await (await fetch('/api/config')).json();
    if(!cfg.url||!cfg.key)throw Error('Add Supabase credentials to your environment.');
    session=restoreStoredSession();
    if(session&&sessionExpired(session))await refreshSession();
    await load();
  }catch(e){notify(e.message)}
}

$('#account').onclick=async()=>{
  if(!cfg?.url||!cfg?.key)return notify('Supabase is not configured');
  if(session){
    try{await request('/auth/v1/logout',{method:'POST'})}catch{}
    clearSession();
    readOnly=true;
    library=[];
    render();
    try{await load();notify('Logged out')}catch(e){notify(e.message)}
  }else login()
};

const notify=s=>{let t=$('#toast');t.textContent=s;t.style.display='block';clearTimeout(notify.timer);notify.timer=setTimeout(()=>t.style.display='none',3500)};
async function api(path,q=''){let r=await fetch('/api/tmdb?'+new URLSearchParams({path,q})),d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d}
function background(e){let url=img(e?.backdrop,'original');return url?`background-image:linear-gradient(90deg,#090b14f2 0%,#0c101cc7 38%,#0d122638 100%),linear-gradient(0deg,#090b14 0%,transparent 55%),url('${url}')`:''}
function tile(e){return `<button class="tile" data-id="${esc(e.key)}"><div class="poster">${img(e.poster)?`<img loading="lazy" src="${img(e.poster)}" alt="${esc(e.title)} poster">`:'▸'}<span class="tag">${e.type==='tv'?'SERIES':'MOVIE'}</span>${e.rating?`<span class="score">★ ${esc(e.rating)}</span>`:''}</div><strong>${esc(e.title)}</strong><small>${esc(e.year)} · ${esc(e.status)}</small>${e.type==='tv'&&e.total?`<div class="bar"><i style="width:${Math.min(100,100*Object.keys(e.watched||{}).length/e.total)}%"></i></div>`:''}</button>`}

function render(){
  let nav=['Home','Movies','Series','My Space'];
  $('#nav').innerHTML=nav.map(n=>`<button class="${page===n?'active':''}" data-page="${n}">${n}</button>`).join('');
  $('#add').hidden=readOnly;
  let entries=library.filter(e=>(page!=='Movies'||e.type==='movie')&&(page!=='Series'||e.type==='tv')&&(filter==='All'||(filter==='Favourites'?e.favorite:e.status===filter))&&e.title.toLowerCase().includes(q.toLowerCase()));
  if(sort==='Rating')entries.sort((a,b)=>(b.rating||0)-(a.rating||0));
  if(sort==='Title')entries.sort((a,b)=>a.title.localeCompare(b.title));
  if(sort==='Recent')entries.sort((a,b)=>(b.updated||0)-(a.updated||0));
  let featured=library.find(e=>e.favorite&&e.backdrop)||library.find(e=>e.backdrop);
  let hero=page==='Home'?`<section class="hero" style="${background(featured)}"><div class="hero-ribbon">❄ Merry Christmas • ScreenFile Holiday Edition ❄</div><div class="hero-content"><div class="eyebrow">${readOnly?'Shared collection':'Your personal cinema archive'} / 01</div>${featured?`${img(featured.logo)?`<img class="hero-logo" src="${img(featured.logo,'original')}" alt="${esc(featured.title)}">`:`<h1>${esc(featured.title)}</h1>`}<p>${esc((featured.overview||'').slice(0,220))}</p><button class="primary" data-id="${esc(featured.key)}">View title ↗</button>`:`<h1>Every story.<br>Every frame.</h1><p>A place for the stories that stayed with you. Your movies, series, ratings and memories — all in one place.</p>${readOnly?'':'<button class="primary" data-add>Start your collection ↗</button>'}`}</div><div class="hero-decor" aria-hidden="true"><span>🎄</span><span>🎁</span><span>⛄</span><span>🎅</span></div></section>`:'';

  if(page==='My Space'){
    let done=library.filter(e=>e.status==='Completed'),rated=library.filter(e=>e.rating),genres={};
    library.forEach(e=>(e.genres||[]).forEach(g=>genres[g]=(genres[g]||0)+1));
    $('#main').innerHTML=`<section class="section"><div class="eyebrow">Personal dashboard</div><h1>My Space.</h1><div class="holiday-banner">🎄 Christmas lights on. Snow is falling. Time to rank your favorites. 🎁</div><div class="stats">${[['Movies completed',done.filter(e=>e.type==='movie').length],['Series completed',done.filter(e=>e.type==='tv').length],['Episodes tracked',library.reduce((n,e)=>n+Object.keys(e.watched||{}).length,0)],['Average rating',rated.length?(rated.reduce((n,e)=>n+Number(e.rating),0)/rated.length).toFixed(1):'—']].map(([k,v])=>`<div class="stat"><small>${k}</small><b>${v}</b></div>`).join('')}</div><h2 style="margin-top:35px">Your genres</h2>${Object.entries(genres).sort((a,b)=>b[1]-a[1]).map(([g,n])=>`<p>${esc(g)} · ${n}</p><div class="bar"><i style="width:${100*n/Math.max(1,library.length)}%"></i></div>`).join('')||'<p>Your viewing profile will appear here.</p>'}${readOnly?'':`<h2 style="margin-top:35px">Library settings</h2><p>Export a backup or share a read-only snapshot of your collection. Reviews are included.</p><div class="actions"><button id="export">Export JSON</button><button id="import">Import JSON</button><button id="share">Copy snapshot link</button><input id="file" type="file" accept="application/json" hidden></div>`}</section>`;
    return;
  }

  $('#main').innerHTML=hero+`<section class="section"><div class="holiday-banner">🎁 Holiday mode: snow, lights, wreath vibes and festive cinema energy all across your collection. 🎄</div><div class="section-head"><h2>${page==='Home'?'Your collection':page} <small> / ${entries.length}</small></h2><div class="actions" style="margin:0"><input id="localSearch" placeholder="Filter collection" value="${esc(q)}" style="width:155px"><select id="sort" style="width:110px">${['Recent','Rating','Title'].map(x=>`<option ${x===sort?'selected':''}>${x}</option>`).join('')}</select></div></div><div class="tabs">${['All',...statuses,'Favourites'].map(s=>`<button data-filter="${s}" class="${filter===s?'active':''}">${s}</button>`).join('')}</div>${entries.length?`<div class="grid">${entries.map(tile).join('')}</div>`:`<div class="empty"><h2>Nothing on this shelf yet.</h2><p>${library.length?'Try another filter.':'Add your first movie or TV series to begin.'}</p>${readOnly?'':'<button data-add>＋ Add title</button>'}</div>`}</section>`;
}

function modal(html){$('#modalbody').innerHTML='<button class="close" data-close aria-label="Close">✕</button>'+html;if(!$('#modal').open)$('#modal').showModal()}
function search(){if(readOnly)return;modal(`<div class="modalpad"><div class="eyebrow">Discover / TMDB</div><h2>Add to ScreenFile</h2><form id="searchform" class="actions"><input name="query" required placeholder="Search movies or series…" style="flex:1"><button class="primary">Search</button></form><div id="results" class="results"><p>Search by title to find official posters, details and more.</p></div><button id="manual">Add manually instead</button></div>`);$('#searchform input').focus();$('#searchform').onsubmit=async ev=>{ev.preventDefault();let r=$('#results');r.textContent='Searching…';try{let d=await api('search/multi',new FormData(ev.target).get('query'));let hits=d.results.filter(x=>['movie','tv'].includes(x.media_type));r.innerHTML=hits.map(x=>`<button class="result" data-pick="${x.media_type}/${x.id}">${img(x.poster_path)?`<img src="${img(x.poster_path,'w185')}" alt="">`:''}<div><strong>${esc(x.title||x.name)}</strong><br><small>${esc((x.release_date||x.first_air_date||'').slice(0,4))} · ${x.media_type==='tv'?'Series':'Movie'}</small></div>＋</button>`).join('')||'<p>No matching titles.</p>'}catch(e){r.textContent=e.message}}}
async function pick(path){let existing=library.find(e=>e.key===path);if(existing)return detail(existing);modal('<div class="modalpad">Loading title details…</div>');try{let d=await api(path),type=path.split('/')[0];edit({key:path,type,title:d.title||d.name,year:(d.release_date||d.first_air_date||'').slice(0,4),poster:d.poster_path,backdrop:d.backdrop_path,logo:(d.images?.logos||[]).find(l=>l.iso_639_1==='en')?.file_path||'',overview:d.overview,genres:(d.genres||[]).map(g=>g.name),runtime:d.runtime||0,total:d.number_of_episodes||0,seasons:(d.seasons||[]).filter(s=>s.season_number>0).map(s=>({number:s.season_number,name:s.name,count:s.episode_count})),creator:type==='movie'?(d.credits?.crew||[]).filter(c=>c.job==='Director').map(c=>c.name).join(', '):(d.created_by||[]).map(c=>c.name).join(', '),status:'Watchlist',watched:{}})}catch(e){notify(e.message);search()}}
function detail(e){modal(`<div class="detailhero" style="${background(e)}">${img(e.logo)?`<img class="hero-logo" src="${img(e.logo,'original')}" alt="${esc(e.title)}">`:`<h2>${esc(e.title)}</h2>`}<div class="detail-decor" aria-hidden="true">❄ 🎄 🎁</div></div><div class="modalpad"><div class="eyebrow">${e.type==='tv'?'Television':'Cinema'} / ${esc(e.status)}</div><h2>${esc(e.title)}</h2><p>${esc(e.year)} · ${esc((e.genres||[]).join(' / '))}${e.runtime?' · '+esc(e.runtime)+' min':''}</p><p>${esc(e.creator||'')}${e.rating?' · ★ '+esc(e.rating)+'/10':''}${e.favorite?' · ♥ Favourite':''}</p><details><summary>About the ${e.type==='tv'?'series':'movie'}</summary><p>${esc(e.overview||'No synopsis added.')}</p></details><details ${e.spoiler?'':'open'}><summary>My review ${e.spoiler?'(spoilers)':''}</summary><p style="white-space:pre-wrap">${esc(e.review||'No review yet.')}</p></details>${e.type==='tv'?`<h2 style="margin-top:20px">Episode progress</h2><p>${Object.keys(e.watched||{}).length} / ${e.total||'—'} tracked</p>${(e.seasons||[]).map(s=>`<details data-season="${s.number}"><summary>${esc(s.name)} · ${Object.keys(e.watched||{}).filter(k=>k.startsWith(s.number+':')).length}/${s.count}</summary><div class="episodes">${readOnly?'Read-only progress':'Expand to load episodes.'}</div></details>`).join('')}`:''}${readOnly?'':`<div class="actions"><button class="primary" id="edit">Edit entry</button><button id="delete">Remove title</button></div>`}</div>`);if(!readOnly){$('#edit').onclick=()=>edit(e);$('#delete').onclick=async()=>{if(confirm('Remove this title from your collection?')){library=library.filter(x=>x.key!==e.key);try{await save();$('#modal').close()}catch{}}};document.querySelectorAll('[data-season]').forEach(el=>el.addEventListener('toggle',async()=>{if(!el.open||el.dataset.loaded)return;let box=el.querySelector('.episodes'),n=el.dataset.season;box.textContent='Loading…';try{let d=await api(e.key+'/season/'+n);box.innerHTML=d.episodes.map(ep=>{let k=n+':'+ep.episode_number;return `<label class="episode"><input type="checkbox" data-episode="${k}" ${e.watched?.[k]?'checked':''}> ${ep.episode_number}. ${esc(ep.name)}</label>`}).join('');el.dataset.loaded='1';box.onchange=async ev=>{let k=ev.target.dataset.episode;if(!k)return;e.watched??={};if(ev.target.checked)e.watched[k]=true;else delete e.watched[k];try{await save()}catch{return}el.querySelector('summary').textContent=(e.seasons.find(s=>String(s.number)===n)?.name||'Season '+n)+' · '+Object.keys(e.watched).filter(k=>k.startsWith(n+':')).length+'/'+(e.seasons.find(s=>String(s.number)===n)?.count||0)}}catch(err){box.textContent=err.message}}))}}
function edit(e){modal(`<div class="modalpad"><div class="eyebrow">Your library</div><h2>${esc(e.title||'New title')}</h2><form id="entry"><div class="formgrid"><label>Title<input name="title" required value="${esc(e.title)}"></label><label>Type<select name="type" ${e.key.startsWith('manual-')?'':'disabled'}><option value="movie" ${e.type==='movie'?'selected':''}>Movie</option><option value="tv" ${e.type==='tv'?'selected':''}>Series</option></select></label><label>Year<input name="year" value="${esc(e.year)}"></label><label>Status<select name="status">${statuses.map(s=>`<option ${e.status===s?'selected':''}>${s}</option>`).join('')}</select></label><label>Personal rating (0–10)<input type="number" min="0" max="10" step="0.5" name="rating" value="${esc(e.rating)}"></label><label>Watched date<input type="date" name="date" value="${esc(e.date)}"></label></div><label style="margin-top:14px">Synopsis<textarea name="overview">${esc(e.overview)}</textarea></label><label>My review<textarea name="review" placeholder="What did this story mean to you?">${esc(e.review)}</textarea></label><label class="episode"><input type="checkbox" name="favorite" ${e.favorite?'checked':''}> Add to favourites</label><label class="episode"><input type="checkbox" name="spoiler" ${e.spoiler?'checked':''}> Review contains spoilers</label><div class="actions"><button class="primary">Save title</button></div></form></div>`);$('#entry').onsubmit=async ev=>{ev.preventDefault();let f=new FormData(ev.target);Object.assign(e,Object.fromEntries(f),{rating:f.get('rating')===''?null:Number(f.get('rating')),favorite:f.has('favorite'),spoiler:f.has('spoiler'),updated:Date.now()});library=[...library.filter(x=>x.key!==e.key),e];try{await save();detail(e);notify('Saved to your collection')}catch{}}}

document.addEventListener('click',async ev=>{let b=ev.target.closest('button');if(!b)return;if(b.dataset.page){page=b.dataset.page;filter='All';q='';render()}else if(b.dataset.filter){filter=b.dataset.filter;render()}else if(b.dataset.id){let e=library.find(x=>x.key===b.dataset.id);if(e)detail(e)}else if(b.hasAttribute('data-add')||b.id==='add')search();else if(b.hasAttribute('data-close'))$('#modal').close();else if(b.dataset.pick)pick(b.dataset.pick);else if(b.id==='manual')edit({key:'manual-'+crypto.randomUUID(),type:'movie',status:'Watchlist',watched:{}});else if(b.id==='theme'){document.body.classList.toggle('light');localStorage.setItem('screenfile-theme',document.body.classList.contains('light')?'light':'dark')}else if(b.id==='export'){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(library,null,2)],{type:'application/json'}));a.download='screenfile-library.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}else if(b.id==='import')$('#file').click();else if(b.id==='share'){try{let u=new URL(location.href);u.search='';u.searchParams.set('collection',btoa(Array.from(new TextEncoder().encode(JSON.stringify(library)),x=>String.fromCharCode(x)).join('')));await navigator.clipboard.writeText(u.href);notify('Read-only snapshot link copied')}catch{notify('Could not copy link. Try exporting instead.')}}});

document.addEventListener('change',async ev=>{if(ev.target.id==='sort'){sort=ev.target.value;render()}if(ev.target.id==='file'&&ev.target.files[0]){try{let data=JSON.parse(await ev.target.files[0].text());if(!Array.isArray(data)||!data.every(x=>typeof x.key==='string'&&typeof x.title==='string'&&['movie','tv'].includes(x.type)))throw Error();if(confirm('Replace your current cloud collection with this backup?')){library=data;await save();notify('Collection restored')}}catch{notify('Invalid ScreenFile backup')}}});
document.addEventListener('input',ev=>{if(ev.target.id==='localSearch'){q=ev.target.value;let pos=ev.target.selectionStart;render();$('#localSearch').focus();$('#localSearch').setSelectionRange(pos,pos)}});
if(localStorage.getItem('screenfile-theme')==='light')document.body.classList.add('light');
init();
