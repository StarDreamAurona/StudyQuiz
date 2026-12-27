/* StudyQuiz account synchronization. Public Supabase credentials only. */
const SQ_SYNC_SHAPES = Object.freeze({
    ma_quiz_wrong_book_v1:1, xi_quiz_wrong_book_v1:1, jin_quiz_wrong_book_v1:1,
    si_quiz_wrong_book_v1:1, mao_quiz_wrong_book_v1:1,
    study_quiz_progress_v1:1, study_quiz_mode_progress_v1:2, study_quiz_chapter_progress_v1:2,
    study_quiz_history_v1:2, study_quiz_practice_answers_v1:2, study_quiz_studied_v1:2,
    study_quiz_ma_exam_v1:0, study_quiz_ma_exam_history_v1:1
});
const sqNative = localStorage;
let sqContext = null, sqClient = null, sqImportRequested = false, sqAuthBusy = false;
let sqStatus = '未登录', sqTimer = null;
const sqParse = (raw,fallback) => { try { return raw == null ? fallback : JSON.parse(raw); } catch(e){ return fallback; } };
const sqObject = x => x && typeof x === 'object' && !Array.isArray(x);
const sqAllowed = k => Object.prototype.hasOwnProperty.call(SQ_SYNC_SHAPES,k);
function sqSegment(s) { return typeof s === 'string' && s.length > 0 && s.length <= 180 && !['__proto__','constructor','prototype'].includes(s); }
function sqFlatten(k,raw) {
    const result = new Map();
    const data = sqParse(raw,null), depth=SQ_SYNC_SHAPES[k];
    if (data===null) return result;
    if (depth===0) result.set(JSON.stringify([k]),data);
    else if (sqObject(data)) Object.entries(data).forEach(([a,v])=>{
        if(!sqSegment(a))return;
        if(depth===1)result.set(JSON.stringify([k,a]),k==='study_quiz_ma_exam_history_v1' ? sqCompactExam(v) : v);
        else if(sqObject(v))Object.entries(v).forEach(([b,w])=>{if(sqSegment(b))result.set(JSON.stringify([k,a,b]),w);});
    });
    return result;
}
function sqCompactExam(record) {
    if(!sqObject(record))return record;
    // Exam questions/choices stay in the versioned, public GitHub question bank.
    const ids=Array.isArray(record.ids)?record.ids:Array.isArray(record.paper)?record.paper.map(q=>q.id):null;
    if(!ids)return null;
    return {id:record.id,subject:record.subject||'Ma',version:record.version,
        startedAt:record.startedAt||null,submittedAt:record.submittedAt||null,ids,answers:record.answers,summary:record.summary};
}
function sqPath(key) {
    const p=sqParse(key,null);
    return Array.isArray(p) && sqAllowed(p[0]) && p.length===SQ_SYNC_SHAPES[p[0]]+1 && p.slice(1).every(sqSegment) ? p : null;
}
function sqScoped(ctx,k) {return 'studyquiz:user:'+ctx.uid+':'+k;}
function sqGet(ctx,k) {return sqNative.getItem(ctx?sqScoped(ctx,k):k);}
function sqWrite(ctx,k,raw) {
    const n=ctx?sqScoped(ctx,k):k;
    if(raw===null)sqNative.removeItem(n);else sqNative.setItem(n,raw);
}
function sqMetaKey(ctx){return 'studyquiz:sync:meta:'+ctx.uid;}
function sqReadMeta(uid){
    const m=sqParse(sqNative.getItem('studyquiz:sync:meta:'+uid),{})||{};
    return {versions:sqObject(m.versions)?m.versions:{},pending:sqObject(m.pending)?m.pending:{},last:Number(m.last)||0,imported:m.imported===true,pullWatermark:typeof m.pullWatermark==='string'?m.pullWatermark:null};
}
function sqPersist(ctx){
    try{sqNative.setItem(sqMetaKey(ctx),JSON.stringify(ctx.meta));return true;}
    catch(e){sqSetStatus('本机空间不足：同步队列暂存于内存，请勿关闭页面');return false;}
}
let sqWriter = sqNative.getItem('studyquiz:writer');
if(!sqWriter){sqWriter = typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);try{sqNative.setItem('studyquiz:writer',sqWriter);}catch(e){}}
function sqCmp(a,b) {
    if(!b)return 1;
    const d=Number(a[0])-Number(b[0]);
    return d || String(a[1]).localeCompare(String(b[1]));
}
function sqNext(ctx){ctx.meta.last=Math.max(Date.now()*1000,ctx.meta.last+1);return ctx.meta.last;}
function sqMark(ctx,key,payload,deleted=false) {
    const stamp=sqNext(ctx);
    const row={record_key:key,payload:deleted?null:payload,deleted,client_clock:stamp,writer:sqWriter};
    ctx.meta.versions[key]=[stamp,sqWriter];ctx.meta.pending[key]=row;
}
function sqCapture(ctx,k,before,after){
    const a=sqFlatten(k,before),b=sqFlatten(k,after);
    for(const [key,v] of b){if(!a.has(key)||JSON.stringify(a.get(key))!==JSON.stringify(v))sqMark(ctx,key,v);}
    for(const key of a.keys()){if(!b.has(key))sqMark(ctx,key,null,true);}
    sqPersist(ctx);
    sqSchedule();
}
const quizStorage = {
    getItem(k){return sqGet(sqAllowed(k)?sqContext:null,k);},
    setItem(k,v){
        const ctx=sqAllowed(k)?sqContext:null,old=sqGet(ctx,k),raw=String(v);
        sqWrite(ctx,k,raw);
        if(ctx&&old!==raw)sqCapture(ctx,k,old,raw);
    },
    removeItem(k){
        const ctx=sqAllowed(k)?sqContext:null,old=sqGet(ctx,k);
        sqWrite(ctx,k,null);
        if(ctx&&old!==null)sqCapture(ctx,k,old,null);
    }
};
function sqApplyRows(ctx,rows){
    const changed=new Map();
    let any=false;
    for(const row of rows) {
        const p=sqPath(row.record_key);
        if(!p)continue;
        const v=[Number(row.client_clock),row.writer];
        ctx.meta.last=Math.max(ctx.meta.last,v[0]);
        if(sqCmp(v,ctx.meta.versions[row.record_key])<=0)continue;
        const [k,a,b]=p;
        let group=changed.has(k)?changed.get(k):sqParse(sqGet(ctx,k),null);
        if(p.length===1)group=row.deleted?null:row.payload;
        else {
            if(!sqObject(group))group={};
            if(p.length===2){if(row.deleted)delete group[a];else group[a]=row.payload;}
            else {
                if(!sqObject(group[a]))group[a]={};
                if(row.deleted)delete group[a][b];else group[a][b]=row.payload;
            }
        }
        changed.set(k,group);
        ctx.meta.versions[row.record_key]=v;
        const pending=ctx.meta.pending[row.record_key];
        if(pending&&sqCmp(v,[pending.client_clock,pending.writer])>0)delete ctx.meta.pending[row.record_key];
        any=true;
    }
    for(const [k,value] of changed)sqWrite(ctx,k,value===null?null:JSON.stringify(value));
    sqPersist(ctx);
    return any;
}
function sqImportGuest(ctx) {
    if(ctx.meta.imported)return false;
    const additions=[];
    for(const k of Object.keys(SQ_SYNC_SHAPES)){
        for(const [key,value] of sqFlatten(k,sqGet(null,k))){
            if(ctx.meta.versions[key])continue;
            // A first import fills missing records only; remote records and tombstones take precedence.
            const stamp=sqNext(ctx);
            additions.push({record_key:key,payload:value,deleted:false,client_clock:stamp,writer:sqWriter});
        }
    }
    sqApplyRows(ctx,additions);
    for(const row of additions)ctx.meta.pending[row.record_key]=row;
    ctx.meta.imported=true;sqPersist(ctx);
    return additions.length>0;
}
function sqSetStatus(msg){
    sqStatus=msg;
    const el=document.getElementById('accountSyncStatus');if(el)el.textContent=msg;
    const button=document.getElementById('topSyncBtn');
    if(button){button.textContent=sqContext?'账号':'登录';button.title=msg;}
}
function sqSchedule(){
    if(!sqContext||!sqClient)return;
    clearTimeout(sqTimer);sqTimer=setTimeout(()=>sqSync(),650);
}
async function sqFlush(ctx) {
    const snapshot=Object.values(ctx.meta.pending);
    for(let i=0;i<snapshot.length;i+=100){
        if(sqContext!==ctx)throw Error('账号已切换');
        const batch=snapshot.slice(i,i+100);
        const {error}=await sqClient.rpc('studyquiz_merge_records',{p_user_id:ctx.uid,p_rows:batch});
        if(error)throw error;
        for(const r of batch){
            const pending=ctx.meta.pending[r.record_key];
            if(pending&&pending.client_clock===r.client_clock&&pending.writer===r.writer)delete ctx.meta.pending[r.record_key];
        }
        sqPersist(ctx);
    }
}
async function sqPull(ctx,forceFull=false){
    let changed=false, newest=ctx.meta.pullWatermark;
    const prior=Date.parse(ctx.meta.pullWatermark||'');
    // Small overlap tolerates concurrent updates and equal server timestamps; version merges are idempotent.
    const from=!forceFull && Number.isFinite(prior)?new Date(prior-60000).toISOString():null;
    for(let offset=0;;offset+=500){
        if(sqContext!==ctx)throw Error('账号已切换');
        let query=sqClient.from('studyquiz_records').select('record_key,payload,deleted,client_clock,writer,updated_at').eq('user_id',ctx.uid);
        if(from)query=query.gte('updated_at',from);
        const {data,error}=await query.order('record_key',{ascending:true}).range(offset,offset+499);
        if(error)throw error;
        if(sqContext!==ctx)throw Error('账号已切换');
        for(const row of (data||[]))if(row.updated_at&&(!newest||Date.parse(row.updated_at)>Date.parse(newest)))newest=row.updated_at;
        changed=sqApplyRows(ctx,data||[])||changed;
        if(!data||data.length<500)break;
    }
    ctx.meta.pullWatermark=newest;
    sqPersist(ctx);
    return changed;
}
async function sqSync(forceFull=false){
    const ctx=sqContext;
    if(!ctx||!sqClient)return false;
    if(ctx.running)return ctx.running;
    ctx.running=(async()=>{
        try{
            sqSetStatus('正在同步…');
            await sqFlush(ctx);
            let changed=await sqPull(ctx,forceFull||ctx.initialPull===true);
            if(ctx.wantImport){ctx.wantImport=false;changed=sqImportGuest(ctx)||changed;await sqFlush(ctx);}
            if(sqContext===ctx){
                const initial=ctx.initialPull===true;
                ctx.initialPull=false;
                if((changed||initial)&&typeof refreshAccountData==='function')refreshAccountData(initial);
                sqSetStatus(Object.keys(ctx.meta.pending).length?'有新记录等待同步':'已同步 · '+new Date().toLocaleTimeString('zh-CN',{hour12:false}));
            }
            return true;
        }catch(e){
            if(sqContext===ctx){sqSetStatus('同步未完成，本机记录保留：'+(e.message||'网络异常'));console.warn('StudyQuiz sync',e);}
            return false;
        }finally{ctx.running=null;if(sqContext===ctx&&Object.keys(ctx.meta.pending).length&&(sqStatus.startsWith('已同步')||sqStatus.startsWith('有新记录')))sqSchedule();}
    })();
    return ctx.running;
}
function sqAccountUi(){
    const guest=document.getElementById('accountGuest'),signed=document.getElementById('accountSigned'),email=document.getElementById('accountEmailLabel');
    if(guest)guest.hidden=!!sqContext;
    if(signed)signed.hidden=!sqContext;
    if(email)email.textContent=sqContext?sqContext.email:'';
    const summary=document.getElementById('accountSummary');if(summary&&sqContext&&typeof accountSummaryText==='function')summary.textContent=accountSummaryText();
    sqSetStatus(sqStatus);
}
async function sqActivate(session,mergeGuest=false){
    const u=session&&session.user;
    if(!u){
        if(sqContext){sqContext=null;clearTimeout(sqTimer);if(typeof refreshAccountData==='function')refreshAccountData(true);}
        sqSetStatus('未登录 · 本机记录');sqAccountUi();return;
    }
    if(sqContext&&sqContext.uid===u.id){
        if(mergeGuest&&!sqContext.meta.imported){sqContext.wantImport=true;sqSchedule();}
        return;
    }
    clearTimeout(sqTimer);
    sqContext={uid:u.id,email:u.email||'已登录',meta:sqReadMeta(u.id),wantImport:mergeGuest,running:null,initialPull:true};
    sqSetStatus('正在同步账号记录…');sqAccountUi();
    if(typeof refreshAccountData==='function')refreshAccountData(true);
    await sqSync();
}
function openAccountModal(){
    const m=document.getElementById('accountModal');if(m)m.classList.add('open');
    sqAccountUi();
    if(!sqClient)sqSetStatus('账号服务尚未连接或加载失败；本机模式可继续使用。');
}
function closeAccountModal(){document.getElementById('accountModal')?.classList.remove('open');}
function sqMessage(msg){const el=document.getElementById('accountMessage');if(el)el.textContent=msg;}
async function sqAuthAction(kind){
    if(!sqClient||sqAuthBusy){sqMessage('账号服务尚不可用');return;}
    const email=document.getElementById('accountEmail').value.trim(),password=document.getElementById('accountPassword').value;
    if(!email||!password){sqMessage('请输入邮箱和密码');return;}
    if(kind==='signup'&&password.length<8){sqMessage('密码至少8位');return;}
    sqImportRequested=document.getElementById('accountImportGuest').checked;
    sqAuthBusy=true;sqMessage('处理中…');
    try{
        const redirect=location.origin+location.pathname+'?s=Ma';
        const result=kind==='signup'?await sqClient.auth.signUp({email,password,options:{emailRedirectTo:redirect}})
            :await sqClient.auth.signInWithPassword({email,password});
        if(result.error)throw result.error;
        document.getElementById('accountPassword').value='';
        if(result.data.session){
            await sqActivate(result.data.session,sqImportRequested);
            sqMessage('登录成功，跨设备记录已开始同步。');
        }else {
            const verify=document.getElementById('accountVerifyArea');if(verify)verify.hidden=false;
            sqMessage('请查收确认邮件，点击确认后返回本站登录。如果验证后跳转到其他地址，仍可返回本站；也可粘贴未使用的确认链接直接确认。');
        }
    }catch(e){sqMessage(e.message||'登录失败');}
    finally{sqAuthBusy=false;}
}
async function sqVerifyLink(){
    if(!sqClient||sqAuthBusy)return;
    const input=document.getElementById('accountVerifyLink');
    let url;
    try{
        url=new URL(input.value.trim());
        if(url.origin!==new URL(window.STUDYQUIZ_SUPABASE.url).origin||url.pathname!=='/auth/v1/verify')throw Error('仅接受本网站的 Supabase 邮件确认链接');
        const token=url.searchParams.get('token')||url.searchParams.get('token_hash');
        const type=url.searchParams.get('type');
        if(!token||!['signup','email'].includes(type))throw Error('该链接不是有效的注册确认链接');
        sqAuthBusy=true;sqMessage('正在验证邮箱…');
        sqImportRequested=document.getElementById('accountImportGuest').checked;
        const result=await sqClient.auth.verifyOtp({token_hash:token,type:'email'});
        if(result.error)throw result.error;
        input.value='';
        if(result.data.session)await sqActivate(result.data.session,sqImportRequested);
        sqMessage('邮箱已确认，可以登录。');
    }catch(e){sqMessage(e.message||'确认失败，请返回邮箱检查链接。');}
    finally{sqAuthBusy=false;}
}
async function sqLogout(){
    if(!sqClient||!sqContext)return;
    const ok=await sqSync();
    if(!ok&&Object.keys(sqContext.meta.pending).length&&!window.confirm('有未同步记录。本机将保留，重新登录可继续同步。确定退出？'))return;
    const {error}=await sqClient.auth.signOut({scope:'local'});
    if(error){sqMessage(error.message);return;}
    await sqActivate(null);sqMessage('已退出登录');
}
async function sqInit(){
    const config=window.STUDYQUIZ_SUPABASE;
    if(!config||!config.url||!config.publishableKey||!window.supabase?.createClient){sqSetStatus('本机模式 · 账号服务未配置');return;}
    try{
        sqClient=window.supabase.createClient(config.url,config.publishableKey);
        sqClient.auth.onAuthStateChange((event,session)=>{
            // Do not invoke SDK calls under its own auth-event lock.
            setTimeout(()=>sqActivate(session,sqImportRequested&&event==='SIGNED_IN'),0);
        });
        const {data,error}=await sqClient.auth.getSession();
        if(error)throw error;
        await sqActivate(data.session);
        window.addEventListener('online',()=>sqSync());
        window.addEventListener('focus',()=>sqSync());
        document.addEventListener('visibilitychange',()=>{if(sqContext)sqSync();});
        window.addEventListener('pagehide',()=>{if(sqContext)sqSync();});
        setInterval(()=>{if(sqContext&&document.visibilityState!=='hidden')sqSync();},30000);
    }catch(e){sqSetStatus('账号服务连接失败，请稍后重试');console.warn('StudyQuiz account',e);}
}
