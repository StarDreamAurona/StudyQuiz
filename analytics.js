/* Anonymous traffic, home-grown and separate from user learning/account records. */
(() => {
  'use strict';
  const KEY='studyquiz:analytics_daily_v1', OPT='studyquiz:analytics_optout_v1';
  const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
  let context=null, timer=null, pendingView=false, busy=false, lastAttempt=0, memory=null, initialized=false;
  const day=()=>dayFormat.format(new Date());
  const privacySignal=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  function productionSite(){return location.origin==='https://stardreamaurona.github.io'&&location.pathname.startsWith('/StudyQuiz/');}
  function enabled(){try{return productionSite()&&!privacySignal()&&localStorage.getItem(OPT)!=='1';}catch{return false;}}
  function visitor(){
    const date=day();
    let saved;
    try{saved=JSON.parse(localStorage.getItem(KEY)||'null');}catch{}
    if(saved?.day===date&&/^[0-9a-f-]{36}$/i.test(saved.id))return saved.id;
    if(memory?.day!==date)memory={day:date,id:crypto.randomUUID()};
    try{localStorage.setItem(KEY,JSON.stringify(memory));}catch{}
    return memory.id;
  }
  function schedule(view=false){
    if(!initialized||!enabled())return;
    pendingView=pendingView||view;
    if(timer!==null)return;
    const delay=Math.max(300,3100-(Date.now()-lastAttempt));
    timer=setTimeout(()=>{timer=null;void send();},delay);
  }
  async function send(){
    if(busy||!enabled()||document.visibilityState==='hidden'||!navigator.onLine||!context)return;
    const config=window.STUDYQUIZ_SUPABASE,info=context();
    if(!config?.url||!config?.publishableKey||!['Ma','Xi','Jin','Si','Mao'].includes(info.subject)||!['practice','study','exam','wrongbook'].includes(info.mode))return;
    const view=pendingView;pendingView=false;busy=true;lastAttempt=Date.now();
    try{
      const response=await fetch(config.url.replace(/\/$/,'')+'/rest/v1/rpc/studyquiz_analytics_ping',{
        method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
        headers:{apikey:config.publishableKey,'Content-Type':'application/json'},
        body:JSON.stringify({p_visitor:visitor(),p_subject:info.subject,p_mode:info.mode,p_view:view}),
        keepalive:true
      });
      if(!response.ok)throw new Error('stats unavailable');
    }catch{pendingView=pendingView||view;}
    finally{busy=false;}
  }
  function renderControl(){
    const button=document.getElementById('analyticsPrivacyToggle');
    const note=document.getElementById('analyticsPrivacyNote');
    if(!button||!note)return;
    button.textContent=enabled()?'关闭匿名访问统计':'开启匿名访问统计';
    button.disabled=privacySignal()||!productionSite();
    note.textContent=!productionSite()?'本地或非正式站点不发送访问统计。':privacySignal()?'已遵循浏览器的隐私偏好。':'仅记录每日随机浏览器编号、访问次数、所在课程及模式，约30天后清理；不关联账号、不记录答题内容。';
  }
  function toggle(){
    if(privacySignal())return;
    try{
      if(enabled()){localStorage.setItem(OPT,'1');localStorage.removeItem(KEY);memory=null;pendingView=false;clearTimeout(timer);timer=null;}
      else{localStorage.removeItem(OPT);schedule(true);}
    }catch{}
    renderControl();
  }
  window.StudyQuizAnalytics={
    init(getContext){
      if(initialized)return;initialized=true;context=getContext;renderControl();
      document.getElementById('analyticsPrivacyToggle')?.addEventListener('click',toggle);
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule();});
      window.addEventListener('online',()=>schedule());
      window.addEventListener('storage',e=>{if(e.key===OPT){if(!enabled()){pendingView=false;clearTimeout(timer);timer=null;}renderControl();}});
      setInterval(()=>schedule(),45000);schedule(true);
    },
    pageView(){schedule(true);},
    contextChanged(){schedule();}
  };
})();
