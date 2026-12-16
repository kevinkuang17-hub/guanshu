const maxNames={mt:"MT · 香港结果与派彩",steve:"MarkSix RD · 香港历史",onewan:"OneWan · 澳门历史"};
function maxStrip(){
  if(snapshot)return "";
  const checks=Object.values(d.maxChecks||{}), last=d.rows.at(-1)?.id;
  const fresh=checks.filter(x=>x.current && x.sample?.includes(last));
  const count=fresh.length+(last?(dualRow(d.rows.at(-1))?2:1):0);
  const problems=checks.reduce((s,r)=>s+(r.current?r.conflicts:0),0);
  const state=d.paused?"暂停核对":d.error?"等待重试":problems?problems+" 条历史差异":fresh.length?"已交叉核对":"等待补充核对";
  return '<section class="maxStrip"><b>MAX</b><span>'+(last?'第 '+last+' 期 · '+count+' 个发布方日期与号码'+(count>1?'一致':'已收录'):'等待同步')+'</span>'+
    '<button class="link" data-act="page:3">'+state+' ↗</button></section>';
}
function maxDiff(x){
  const line=(day,nums)=>safe(day)+"　"+nums.slice(0,6).map(pad).join(" ")+" + "+pad(nums[6]);
  const prize=Object.keys(x.basePrizes).filter(k=>k in x.prizes&&x.prizes[k]!==x.basePrizes[k])
    .map(k=>'第 '+safe(k)+' 奖　HK$ '+x.basePrizes[k]+' / '+x.prizes[k]).join('<br>');
  return '<div class="maxDiff"><b>'+safe(x.id)+' · '+safe(x.reason)+'不同</b><br>主库　'+line(x.baseDay,x.base)+
    '<br>参考　'+line(x.day,x.numbers)+(prize?'<br>'+prize:'')+btn("主库留档","evidence:"+x.id,"link")+'</div>';
}
function maxSources(){
  if(snapshot)return "";
  const history=d.health||[], last=history.at(-1);
  const rows=Object.entries(d.maxChecks||{}).map(([k,x])=>{
    const pct=x.compared?100*x.matches/x.compared:0;
    const status=!x.attempt?"等待首检":!x.ok?x.error+(x.at?" · 展示上次结果":""):!x.current?"等待重新核对":x.lag?"落后 "+x.lag+" 期":"已核至 "+x.latest;
    return '<article class="maxSource"><div class="row"><b>'+maxNames[k]+'</b><span class="'+(!x.current||x.lag?"lag":"good")+'">'+safe(status)+'</span></div>'+
      (x.compared?'<div class="maxCount"><strong>'+x.matches.toLocaleString()+'</strong> / '+x.compared.toLocaleString()+' 期日期与号码一致</div>'+
      '<div class="maxMeter"><i style="width:'+pct+'%"></i></div>'+
      '<p>一致率 '+pct.toFixed(2)+'%　'+(x.payouts?'另核对 '+x.payouts+' 项派彩　':'')+(x.conflicts?'发现 '+x.conflicts+' 处差异':'无差异')+'</p>'+
      (x.examples.length?'<details open><summary>最近差异（最多 10 期）</summary>'+x.examples.map(maxDiff).join("")+'</details>':''):"")+
      '<details><summary>来源与校验记录</summary><a href="'+safe(x.url)+'" target="_blank" rel="noreferrer">'+safe(x.url)+'</a><p>尝试 '+fmt(x.attempt)+' · 成功 '+fmt(x.at)+'</p><code>SHA-256　'+safe(x.sha||"暂无")+'</code></details></article>';
  }).join("");
  return card(row('<h2>MAX · 多源交叉核对</h2>',tag("参考库只读"))+
    '<div class="maxSources">'+(rows||"等待主库首轮同步")+'</div>'+
    cap("以相同期号为准，分别核对日期、六个正码和特别号。参考库不改写主库或账本。多个发布方可能共用上游，一致率与预判命中率无关。")+
    '<h3>最近 '+history.length+' 次主同步</h3><div class="maxBeats">'+history.map(x=>'<i class="'+(!x.ok?'bad':x.partial||x.mirror?'warnBeat':'')+
      '" title="'+fmt(x.at)+' · '+(x.ms/1000).toFixed(1)+' 秒"></i>').join("")+'</div>'+
    cap(last?'成功 '+history.filter(x=>x.ok).length+' 次 · 最近耗时 '+(last.ms/1000).toFixed(1)+' 秒 · 绿色正常，橙色启用备用通道或部分资料缺失，红色失败。':'等待同步记录'));
}
function maxLive(){
  if(snapshot)return "";
  const x=d.maxLive;
  if(!x)return card('<h2>MAX · 同期实测</h2>'+cap("等待自动策略和个人所选策略同时完成事前锁定及开奖核对。历史回测不计入实测。"));
  const [lo,hi]=x.limits;
  const state=x.hits<lo?'低于参考区间':x.hits>hi?'高于参考区间':'处于参考区间';
  return card(row('<h2>MAX · 同期实测</h2>',tag(x.size+' 期'))+
    '<p>'+x.first+' 至 '+x.last+' · 自动策略正码命中合计 '+x.hits+' 个，特别号命中 '+x.special+' 期。</p>'+
    '<div class="maxBars">'+[['自动策略',x.hits],['所选策略',x.selected],['随机对照',x.control]].map(([label,value])=>
      '<div><b>'+label+'</b><div class="maxMeter"><i style="width:'+(100*value/Math.max(1,x.hits,x.selected,x.control))+'%"></i></div><strong>'+value+'</strong></div>').join("")+'</div>'+
    '<p>公平独立开奖下，正码命中总数的 95% 参考区间为 '+lo+'–'+hi+' 个。自动策略'+state+'。</p>'+
    '<details><summary>每期正码命中分布</summary><p>'+x.distribution.map((v,i)=>'中 '+i+' 个 · '+v+' 期').join("　")+'</p></details>'+
    cap("最近最多 60 期，三组策略使用相同实测期次。随机对照为单次样本，短期领先无法证明未来优势。"));
}
