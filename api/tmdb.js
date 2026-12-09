export async function tmdb(path, query = '') {
  if (!/^(search\/multi|(?:movie|tv)\/\d+|tv\/\d+\/season\/\d+)$/.test(path)) return [400,{error:'Unsupported endpoint'}];
  const token=process.env.TMDB_READ_TOKEN, key=process.env.TMDB_API_KEY;
  if(!token&&!key)return [503,{error:'Add TMDB_READ_TOKEN or TMDB_API_KEY to your server environment.'}];
  const url=new URL('https://api.themoviedb.org/3/'+path);
  url.searchParams.set('language','en-US');
  if(path==='search/multi'){url.searchParams.set('query',query.slice(0,200));url.searchParams.set('include_adult','false');}
  else if(!path.includes('/season/'))url.searchParams.set('append_to_response','images,credits');
  if(!token)url.searchParams.set('api_key',key);
  try {const r=await fetch(url,{headers:token?{Authorization:'Bearer '+token}:{},signal:AbortSignal.timeout(12000)});return [r.status, r.ok?await r.json():{error:'TMDB request failed ('+r.status+'). Check credentials or try again.'}];} catch{return [502,{error:'Could not reach TMDB.'}];}
}
export default async function handler(req,res){if(req.method!=='GET')return res.status(405).json({error:'GET only'});const [status,data]=await tmdb(String(req.query.path||''),String(req.query.q||''));res.status(status).json(data);}
