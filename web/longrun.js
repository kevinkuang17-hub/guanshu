const studyRate=(a,n)=>n?(100*a/n).toFixed(2)+"%":"—";
function longTable(x){
  if(!x.size)return cap("暂无可用期次");
  const names={current:"当前自动",joint:"双目标",freq:"60 期频次",decay:"60 期加权",random:"随机对照"};
  return '<div class="longGrid"><b>策略</b><b>至少中 1</b><b>正码占比</b><b>至少中 3</b>'+
    Object.entries(names).map(([k,label])=>{
      const r=x[k];
      return '<span>'+label+'</span><strong>'+studyRate(r.one,x.size)+'</strong><span>'+studyRate(r.total,6*x.size)+'</span><span>'+studyRate(r.three,x.size)+'</span>';
    }).join("")+'</div>';
}
function longDashboard(){
  const r=d.longrun;
  if(!r)return card("<h2>正在更新长期验证</h2>"+cap("后台完成后自动刷新，日常采集继续运行。"));
  if(r.waiting)return card("<h2>等待历史数据</h2>"+cap("还需要 "+r.waiting+" 期。"));
  const x=r.full;
  if(!x.size)return card("<h2>暂无有效评分期次</h2>");
  const segments=r.blocks.slice().reverse().map(b=>
    '<details class="longPeriod"><summary>'+b.first+' – '+b.last+'　'+b.size+' 期</summary>'+longTable(b)+'</details>').join("");
  const trend=r.blocks.map(b=>'<div><span>'+b.first+'</span><div><i style="width:'+b.current.one*100/b.size+'%"></i><i style="width:'+b.decay.one*100/b.size+'%"></i></div><small>'+studyRate(b.current.one,b.size)+'<br>'+studyRate(b.decay.one,b.size)+'</small></div>').join("");
  return '<section class="card panel longStudy">'+row("<h2>长期验证 · "+(reg?"澳门":"香港")+"</h2>",tag(x.size+" 期"))+
    cap(x.first+" 至 "+x.last+" · 前 "+r.warm+" 期用于初始化，按时间顺序逐期回测。使用默认设置，不应用个人排除号码。")+
    longTable(x)+cap("每组 6 个正码。公平随机开奖时至少中 1 个的概率约 56.40%。随机对照只模拟一组，历史排名不能证明未来优势。")+
    '<h3>分段比较 · 至少中 1 个正码</h3><p class="longLegend">● 当前自动　<span>● 60 期加权</span></p><div class="longTrend">'+trend+'</div>'+
    cap("从旧到新，每段 300 个有效期次。末段 "+r.blocks.at(-1).size+" 期。短段波动较大，建议展开查看。")+
    '<details class="longPeriod"><summary>逐段查看五套策略</summary>'+segments+'</details>'+
    '<details class="longPeriod"><summary>排除受冲突影响的历史窗口 · '+r.clean.size+' 期</summary>'+
    cap("上表已剔除 "+r.excluded+" 个冲突评分期。下表再移除前 304 期输入包含已知冲突的 "+r.touched+" 期，保留原始时间顺序。")+longTable(r.clean)+'</details>'+
    cap("自动策略 v"+safe(r.version)+" · "+safe(r.jointVersion)+" · 计算于 "+fmt(r.at))+'</section>'+stabilityCheck(r)+reviewPanel();
}
function reviewPanel(){
  const r=d.review;
  if(!r)return "";
  const warning=r.decline?"最近 60 期的命中率区间低于前 60 期，建议复核。":r.low?"最近 60 期的命中率区间低于随机基准，建议复核。":r.size<60?"积累 60 期后检查随机基准，120 期后比较前后两段。":"暂未触发下降提醒。";
  const a=r.observer;
  return card(row("<h2>本账号 · 锁定实测</h2>",tag(r.size+" 期"))+
    (r.low||r.decline?'<div class="warn">'+warning+'</div>':cap(warning))+
    ultraCells([["最近 "+r.recent.size+" 期",studyRate(r.recent.one,r.recent.size)],["此前 "+r.prior.size+" 期",studyRate(r.prior.one,r.prior.size)]])+
    cap("以至少中 1 个正码计。最近 60 期的 95% 区间上限低于随机基准或前 60 期区间下限时提示。仅作复核提醒。")+
    '<h3>60 期加权 · 前瞻观察</h3>'+
    (a.size?'<p>有效配对 '+a.size+' 期 · 当前自动 '+studyRate(a.current.one,a.size)+' · 近期加权 '+studyRate(a.candidate.one,a.size)+'</p>':cap("等待升级后首次锁定并完成开奖核对，不补写旧期。"))+
    cap("观察版本 "+safe(r.observerVersion)+" · 仅对比，不更改默认策略或账本。")+
    (r.size?'<details class="longPeriod"><summary>版本与最近 10 期未命中号码</summary>'+
      cap(Object.entries(r.versions).map(([v,n])=>"自动策略 "+safe(v)+" · "+n+" 期").join("　"))+
      r.last.map(t=>'<p>'+btn(t.id,"draw:"+t.id,"link")+" 正码中 "+t.n+" 个 · 特别号"+(t.special?"命中":"未中")+"<br>未中正码　"+(t.missed.map(pad).join(" ")||"无")+"</p>").join("")+"</details>":""));
}

function stabilityCheck(r){
  const t=r.validation;
  if(!t)return "";
  return card('<h2>历史选优复核</h2>'+
    cap("只用前段的至少中 1 个正码比例选择策略，再检查未参与这次选择的后段。使用排除冲突输入后的样本。")+
    '<h3>'+({current:"当前自动",joint:"双目标",freq:"60 期频次",decay:"60 期加权"})[t.key]+'</h3>'+
    ultraCells([["前段 "+t.train.size+" 期",studyRate(t.train[t.key].one,t.train.size)],["后段 "+t.test.size+" 期",studyRate(t.test[t.key].one,t.test.size)]])+
    cap(t.test.first+" 至 "+t.test.last+" · "+(t.test[t.key].one/t.test.size<0.5640350244883086?"后段低于随机理论基准，留意历史选优偏差。":"单次切分无法确认长期优势。")));
}
