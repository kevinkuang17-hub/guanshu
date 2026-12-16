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
