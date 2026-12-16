let ultraRange=30;
function elapsedLabel(n){
  if(n==null)return "—";
  if(n<60)return n+" 秒";
  if(n<3600)return Math.floor(n/60)+" 分 "+n%60+" 秒";
  return Math.floor(n/3600)+" 小时 "+Math.floor(n%3600/60)+" 分";
}
function ultraCells(items){
  return '<div class="ultraCells">'+items.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join("")+'</div>';
}
function timingReport(){
  const q=d.integrity;
  if(!q)return "";
  const held=q.held.length?'<div class="warn">待复核 '+q.held.length+' 期 · 暂停对应的对比和结算汇总。'+q.held.slice(0,10).map(id=>btn(id,"draw:"+id,"link")).join("")+'</div>':"";
  if(!reg)return held;
  const stamp=t=>t?t.slice(5,19).replace("T"," "):"待入库";
  return card(row("<h2>澳门开奖 · 采集时效</h2>",tag("UTC+8"))+held+
    (q.count?ultraCells([["有效快讯",q.count+" 期"],["60 秒内",q.within60+" 期"],["中位延迟",elapsedLabel(q.p50)],["P95 延迟",elapsedLabel(q.p95)]]) :cap("等待首份快讯。每日 21:32 开始查询。"))+
    q.samples.map((s,i)=>'<details class="ultraTimes" '+(i===0?"open":"")+'><summary>'+s.id+'　'+(s.status==="hold"?"来源冲突":s.status==="match"?"号码一致":"待历史库")+'　·　'+elapsedLabel(s.seconds)+'</summary>'+
      '<div><span>来源标注</span><b>'+stamp(s.opened)+'</b></div><div><span>首次获取 · '+(s.via==="annual"?"年度备用":"当期接口")+'</span><b>'+stamp(s.seen)+'</b></div><div><span>历史库首次入库</span><b>'+stamp(s.archived)+'</b></div>'+
      cap("历史库延迟 "+elapsedLabel(s.archiveSeconds))+'</details>').join("")+
    cap("最近 30 份快讯，延迟从来源标注时间算到本机首次获取，包含停机或补采时间。P95 表示至少 95% 的样本在该时间内获取。未获取的期次不参与统计。"));
}
function duelTrend(pairs){
  const control=seg([[7,"7 期"],[30,"30 期"],[60,"60 期"]],ultraRange,"ultraRange");
  if(!pairs.length)return control;
  const counts=[0,0,0];
  const bars=pairs.slice().reverse().map(r=>{
    const diff=r.system.n-r.person.n;
    counts[Math.sign(diff)+1]++;
    return '<i class="'+(diff>0?"ahead":diff<0?"behind":"even")+'" style="height:'+(diff?8+Math.abs(diff)*12:5)+'px" title="'+safe(r.issue)+' · 系统 '+r.system.n+' / 个人 '+r.person.n+'"></i>';
  }).join("");
  return row(control,muted(pairs.at(-1).issue+" — "+pairs[0].issue))+
    '<div class="ultraPlot">'+bars+'</div>'+cap("从左至右按开奖时间排列，柱高表示正码命中数之差。")+
    ultraCells([["系统领先 · 绿",counts[2]+" 期"],["持平 · 灰",counts[1]+" 期"],["个人领先 · 蓝",counts[0]+" 期"]]);
}
function reviewQueue(items){
  const review=items.filter(x=>x.hold||x.difference!=null);
  if(!review.length)return "";
  return '<section class="ultraReview"><h3>对账提醒 · '+review.length+' 张</h3>'+
    cap("待复核票据保留成本，暂停计入结算。版本一致但实收有差额的票据仍按实收统计。")+
    review.slice(0,10).map(x=>row('<span>'+safe(x.issue)+' · '+(x.hold?safe(x.hold):"实收减应得 "+money(x.difference,cc(x)))+'</span>',btn("查看票据","receipt:"+x.id,"link"))).join("")+'</section>';
}

function accuracyPanel(x,live){
  if(!x || snapshot)return "";
  const title='<h2>自动策略 · '+(live?"锁定实测":"逐期回测")+'</h2>';
  if(!x.size)return card(title+cap("暂无可评分记录。只统计有结果的期次，排除已知来源冲突。"));
  const pct=(n,total)=> (100*n/total).toFixed(2)+"%";
  const bar=(label,val,cls)=>'<div class="accuracyLine '+cls+'"><span>'+label+'</span><div><i style="width:'+val+'%"></i></div><b>'+val.toFixed(2)+'%</b></div>';
  const [lo,hi]=x.interval;
  return '<section class="card panel accuracy">'+row(title,tag(x.size+" 期有效"))+
    cap(x.first+" 至 "+x.last+" · 每期一组 6 个正码和 1 个特别号"+(x.omitted?" · 此卡排除 "+x.omitted+" 期来源冲突":""))+
    '<h3>至少中 1 个正码　'+x.one+' / '+x.size+' 期</h3>'+
    bar(live?"实测":"回测",x.rate,"")+bar("随机基准",x.chance,"baseline")+
    '<p>95% 参考区间 '+lo.toFixed(2)+'% – '+hi.toFixed(2)+'%'+(lo<=x.chance&&hi>=x.chance?"，包含随机基准。":"。")+'</p>'+
    ultraCells([["正码命中占比",pct(x.hits,x.size*6)],["至少中 3 个正码",pct(x.three,x.size)],["特别号命中率",pct(x.special,x.size)]])+
    '<details><summary>指标怎么算？</summary><p>正码命中占比为 '+x.hits+' / '+(6*x.size)+' 个。至少中 3 个正码共 '+x.three+' 期，特别号命中 '+x.special+' 期。至少中 1 个正码不等于中奖或盈利。</p>'+
    cap("公平独立开奖时，至少中 1 个正码的概率为 1 − C(43,6) / C(49,6)。区间按 Wilson 方法估计，仅描述历史波动；反复筛选策略和时段会影响解释。"+(live?"仅重算最近最多 300 期已完成的锁定自动预判。":"按当前设置回放历史。仅剔除冲突评分期，不修改历史训练序列。"))+'</details></section>';
}

function jointCard(stats,live){
  if(snapshot||!stats)return "";
  const title=row("<h2>双目标策略对比</h2>",tag(live?"锁定实测":"逐期回测"));
  if(!stats.size)return card(title+cap("等待两套策略在开奖前同时锁定并完成核对。旧期不会补填候选号码。"));
  const n=stats.size;
  const rate=(a,m)=>a+" / "+m+"<br><b>"+(100*a/m).toFixed(2)+"%</b>";
  const metric=(label,k,m)=>'<div class="jointRow"><span>'+label+'</span><span>'+rate(stats.current[k],m)+'</span><span>'+rate(stats.candidate[k],m)+'</span></div>';
  return '<section class="card panel jointCard">'+title+
    cap(stats.first+" 至 "+stats.last+" · "+n+" 期 · 每套每期各 6 个正码和 1 个特别号")+
    '<div class="jointRow"><strong>指标</strong><strong>当前策略</strong><strong>双目标候选</strong></div>'+
    metric("至少中 1 个","one",n)+metric("正码命中占比","total",6*n)+metric("至少中 3 个","three",n)+metric("特别号命中","special",n)+
    '<p>至少中 1 个正码的期数占比相差 '+(stats.delta>0?"+":"")+stats.delta.toFixed(2)+' 个百分点。仅候选命中 '+stats.won+' 期，仅当前策略命中 '+stats.lost+' 期。</p>'+
    cap("候选策略仅供观察，不改变当前预判和账本。")+
    '<details><summary>如何判断差异？</summary><p>对过去 120 期，每中 1 个正码计 1 分，有命中的期次再加 1 分。分三段按中位数排名，留出最近 60 期不参与策略排名。两套策略分别核对，命中不能合并。</p>'+
    cap("至少中 1 个正码的配对检验（双侧精确 McNemar）p "+(stats.p===0?"&lt; 0.00001":"= "+stats.p)+"。反复查看多个窗口或比较多套方案会增加偶然发现差异的机会。")+'</details></section>';
}
