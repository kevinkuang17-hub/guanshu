const maxNames={mt:"MT · 香港结果与派彩",steve:"MarkSix RD · 香港历史",onewan:"OneWan · 澳门历史"};
function maxStrip(){
  if(snapshot)return "";
  const checks=Object.values(d.maxChecks||{}), last=d.rows.at(-1)?.id;
  const fresh=checks.filter(x=>x.current && x.sample?.includes(last));
  if(d.integrity?.held.includes(last))return card(row("<b>第 "+last+" 期 · 来源冲突</b>",btn("查看差异","page:3","link")));
  const count=fresh.length+(last?(dualRow(d.rows.at(-1))?2:1):0);
  const problems=d.integrity?.held.length||0;
  const state=d.paused?"暂停核对":d.error?"等待重试":problems?problems+" 条历史差异":fresh.length?"已交叉核对":"等待补充核对";
  return '<section class="maxStrip"><b>ULTRA</b><span>'+(last?'第 '+last+' 期 · '+count+' 个发布方日期与号码'+(count>1?'一致':'已收录'):'等待同步')+'</span>'+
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
    const trust=!x.current?"暂不可核验":x.conflicts?"有差异待复核":x.lag?"历史参考":"已跟上且一致";
    const pct=x.compared?100*x.matches/x.compared:0;
    const status=!x.attempt?"等待首检":!x.ok?x.error+(x.at?" · 展示上次结果":""):!x.current?"等待重新核对":x.lag?"落后 "+x.lag+" 期":"已核至 "+x.latest;
    return '<article class="maxSource"><div class="row"><b>'+maxNames[k]+'</b><span class="'+(!x.current||x.lag?"lag":"good")+'">'+safe(status)+'</span></div>'+
      cap("参考库状态 · "+trust)+
      (x.compared?'<div class="maxCount"><strong>'+x.matches.toLocaleString()+'</strong> / '+x.compared.toLocaleString()+' 期日期与号码一致</div>'+
      '<div class="maxMeter"><i style="width:'+pct+'%"></i></div>'+
      '<p>一致率 '+pct.toFixed(2)+'%　'+(x.payouts?'另核对 '+x.payouts+' 项派彩　':'')+(x.conflicts?'发现 '+x.conflicts+' 处差异':'无差异')+'</p>'+
      (x.examples.length?'<details open><summary>最近差异（最多 10 期）</summary>'+x.examples.map(maxDiff).join("")+'</details>':''):"")+
      '<details><summary>来源与校验记录</summary><a href="'+safe(x.url)+'" target="_blank" rel="noreferrer">'+safe(x.url)+'</a><p>尝试 '+fmt(x.attempt)+' · 成功 '+fmt(x.at)+'</p><code>SHA-256　'+safe(x.sha||"暂无")+'</code></details></article>';
  }).join("");
  return timingReport()+card(row('<h2>ULTRA · 多源交叉核对</h2>',tag("参考库只读"))+
    '<div class="maxSources">'+(rows||"等待主库首轮同步")+'</div>'+
    cap("以相同期号为准，分别核对日期、六个正码和特别号。参考库不改写主库或账本。多个发布方可能共用上游，一致率与预判命中率无关。")+
    '<h3>最近 '+history.length+' 次主同步</h3><div class="maxBeats">'+history.map(x=>'<i class="'+(!x.ok?'bad':x.partial||x.mirror?'warnBeat':'')+
      '" title="'+fmt(x.at)+' · '+(x.ms/1000).toFixed(1)+' 秒"></i>').join("")+'</div>'+
    cap(last?'成功 '+history.filter(x=>x.ok).length+' 次 · 最近耗时 '+(last.ms/1000).toFixed(1)+' 秒 · 绿色正常，橙色启用备用通道或部分资料缺失，红色失败。':'等待同步记录'));
}
function maxLive(){
  if(snapshot)return "";
  const x=d.maxLive;
  if(!x)return card('<h2>ULTRA · 同期实测</h2>'+cap("等待自动策略和个人所选策略同时完成事前锁定及开奖核对。历史回测不计入实测。"));
  const [lo,hi]=x.limits;
  const state=x.hits<lo?'低于参考区间':x.hits>hi?'高于参考区间':'处于参考区间';
  return card(row('<h2>ULTRA · 同期实测</h2>',tag(x.size+' 期'))+
    '<p>'+x.first+' 至 '+x.last+' · 自动策略正码命中合计 '+x.hits+' 个，特别号命中 '+x.special+' 期。</p>'+
    '<div class="maxBars">'+[['自动策略',x.hits],['所选策略',x.selected],['随机对照',x.control]].map(([label,value])=>
      '<div><b>'+label+'</b><div class="maxMeter"><i style="width:'+(100*value/Math.max(1,x.hits,x.selected,x.control))+'%"></i></div><strong>'+value+'</strong></div>').join("")+'</div>'+
    '<p>公平独立开奖下，正码命中总数的 95% 参考区间为 '+lo+'–'+hi+' 个。自动策略'+state+'。</p>'+
    '<details><summary>每期正码命中分布</summary><p>'+x.distribution.map((v,i)=>'中 '+i+' 个 · '+v+' 期').join("　")+'</p></details>'+
    cap("最近最多 60 期，三组策略使用相同实测期次。随机对照为单次样本，短期领先无法证明未来优势。"));
}

function flashPanel(){
  if(snapshot || !reg || !d.watch)return "";
  const w=d.watch, r=d.duels?.[w.id], f=r?.flash;
  if(!f)return card('<b>澳门快讯 · '+w.id+'</b><p>'+safe(w.state)+' · '+fmt(w.since)+' 起</p>'+cap("21:32 起独立查询第三方接口，历史库同步继续运行。"));
  return card(row('<h2>澳门快讯 · '+w.id+'</h2>',tag(r.blocked?"暂停对比":r.provisional?"待历史库复核":"已与历史库核对"))+
    balls(f.balls)+flashStamp(f)+btn("查看系统与个人对比","page:6","link"));
}
function flashStamp(f){
  const url=f.via==="annual"?"https://history.macaumarksix.com/history/macaujc2/y/"+f.day.slice(0,4):"https://api.macaumarksix.com/api/macaujc2.com";
  return cap('<a href="'+url+'"  target="_blank" rel="noreferrer">'+(f.via==="annual"?"第三方年度接口":"第三方当期接口")+'</a> · 来源标注 '+f.opened.slice(0,19).replace("T"," ")+" · 首次获取 "+f.seen.slice(0,19).replace("T"," ")+"（UTC+8）");
}
function verdict(a,b){
  return a===b?"持平":a>b?"系统领先":"个人领先";
}
function duel(id){
  const r=d.duels?.[id];
  if(!r)return "";
  let s='<section class="duel"><h3>'+id+' · 系统与个人对比</h3>';
  if(r.flash)s+=balls(r.flash.balls)+flashStamp(r.flash);
  if(r.blocked)return s+'<p class="danger">'+(r.conflict?"来源有差异":"主库已暂停")+'，暂停本期对比。</p></section>';
  const a=r.system,b=r.person;
  s+=cap(r.provisional?"快讯试对 · 尚未计入汇总":r.paired?"多库一致":"单源试对 · 尚未计入汇总");
  for(const [name,x] of [["系统自动",a],["个人末版",b]]){
    s+='<div class="duelSide"><b>'+name+'</b>　';
    if(!x){s+="无有效事前记录</div>";continue}
    s+='正码 '+x.n+'/6 · 特别号'+(x.special?'命中':'未中')+balls(x.numbers)+cap("记录时间 "+fmt(x.time));
    for(const [k,t] of Object.entries(x.actual||{})){
      s+=cap("同号单式票 · 成本 "+money(t.cost,k)+" · "+(t.net==null?"待登记全部实收":"实收净额 "+money(t.net,k)));
    }
    s+='</div>';
  }
  if(a&&b){
    s+='<p>正码'+verdict(a.n,b.n)+' · 特别号'+verdict(+a.special,+b.special)+'</p>';
    if(a.net!=null&&b.net!=null)s+=cap("同额试算 · 各投入 "+money(r.amount)+"，系统净额 "+money(a.net)+"，个人净额 "+money(b.net)+(privateMode?"":" · "+verdict(a.net,b.net)));
    else s+=cap(reg?"澳门缺少已核实的派彩规则，不估算奖金。":"同额试算需多源核对、整注港币及有效派彩。");
    const same=a.numbers.slice(0,6).sort().join()===b.numbers.slice(0,6).sort().join();
    if(same)s+=cap("两组正码相同，同一票据只记账一次。");
    else if(!privateMode)for(const [k,t] of Object.entries(a.actual||{})){
      const other=b.actual?.[k];
      if(t.net!=null&&other?.net!=null)s+=cap(k+" 实收净额 · "+verdict(BigInt(t.net),BigInt(other.net))+"（按实际成本）");
    }
  }
  return s+'</section>';
}
function cashHistory(pairs){
  return currencyNames.map(([k])=>{
    const done=pairs.filter(({system:a,person:b})=>
      a.actual?.[k]?.net!=null && b.actual?.[k]?.net!=null &&
      a.numbers.slice(0,6).sort().join()!==b.numbers.slice(0,6).sort().join());
    if(!done.length)return "";
    const sum=(name,field)=>done.reduce((s,r)=>s+BigInt(r[name].actual[k][field]),0n);
    const a=sum("system","net"),b=sum("person","net");
    const roi=name=>privateMode?"••••":(Number(sum(name,"net")*10000n/sum(name,"cost"))/100).toFixed(2)+"%";
    return '<h3>'+k+' 同期实收 · '+done.length+' 期</h3>'+
      '<p>系统成本 '+money(sum("system","cost"),k)+' · 净额 '+money(a,k)+
      '<br>个人成本 '+money(sum("person","cost"),k)+' · 净额 '+money(b,k)+'</p>'+
      cap("实收净额 / 成本　系统 "+roi("system")+" · 个人 "+roi("person"))+
      cap("仅计双方号码不同且均已登记全部实收的期次。"+(privateMode?"":"累计净额"+verdict(a,b)));
  }).join("");
}
function duelHistory(){
  if(snapshot)return "";
  const keys=Object.keys(d.duels||{}).sort().reverse();
  const pairs=keys.map(k=>({...d.duels[k],issue:k})).filter(r=>r.paired&&r.system&&r.person).slice(0,ultraRange);
  const total=(key,field)=>pairs.reduce((s,r)=>s+Number(r[key][field]),0);
  const n=pairs.length;
  const summary=n?["system","person"].map((key,i)=>{
    const h=total(key,"n");
    return '<p class="ultraScore"><b>'+(i?"个人末版":"系统自动")+'</b>　<span>正码 '+h+"/"+6*n+"（"+(100*h/(6*n)).toFixed(1)+"%）</span><span>特别号 "+total(key,"special")+"/"+n+" 期</span></p>";
  }).join("")+cap("正码命中率"+verdict(total("system","n"),total("person","n"))+" · 特别号命中率"+verdict(total("system","special"),total("person","special"))):cap("等待双方都有事前记录、且经多源核对的开奖。");
  const paid=pairs.filter(r=>r.system.net!=null&&r.person.net!=null);
  const net=k=>paid.reduce((s,r)=>s+BigInt(r[k].net),0n);
  const latest=keys[0];
  return card('<h2>同期对比 · 最近 '+n+' 期</h2>'+duelTrend(pairs)+summary+
    (paid.length?'<p>同额试算 '+paid.length+' 期 · 系统净额 '+money(net("system"))+' · 个人净额 '+money(net("person"))+'</p>':"")+
    cashHistory(pairs)+cap("只比较同期开奖。实收按同号单式票及已登记到账分币种核算。试算不入账，预判特别号不参与香港单式派彩。")+
    (latest?duel(latest):"")+cap("往期对比可在「开奖记录 → 详情」查看。"));
}
