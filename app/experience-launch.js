'use strict'
// 桌面首屏只负责显示。授权、勾选值、重复启动保护和停读均由宿主控制。
;((root)=>{
  const views=new WeakMap()
  // 静态内联图形没有外部引用，也不参与焦点或命中。
  const prism=`<svg class="xlPrism" viewBox="0 0 120 112" aria-hidden="true" focusable="false">
    <g class="xlOrbit" fill="none" stroke-width=".85">
      <path stroke="#305455" d="M-94 55H-27m174 0h67M-30 55Q60-8 150 55Q60 118-30 55Z"/>
      <path stroke="#54827b" d="M-3 55Q60-29 123 55Q60 139-3 55Z"/>
      <path stroke="#af996b" d="m-32 55 4-4 4 4-4 4zM144 55l4-4 4 4-4 4z"/>
      <path fill="#d2bd83" d="m-9 27 1 5 5 1-5 1-1 5-1-5-5-1 5-1zM128 72l1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/>
    </g>
    <path fill="#0c272c" stroke="#4cbbaa" stroke-width="1.1" d="m60 3 45 26v52l-45 26-45-26V29Z"/>
    <path fill="#b8ffeb" d="M60 9 20 32l17 8 23-14Z"/>
    <path fill="#63e6c3" d="m60 9 40 23-17 8-23-14Z"/>
    <path fill="#39afab" d="M20 32v46l17-9V40Z"/>
    <path fill="#166673" d="M100 32v46l-17-9V40Z"/>
    <path fill="#115968" d="m20 78 40 23V83L37 69Z"/>
    <path fill="#54cabb" d="m100 78-40 23V83l23-14Z"/>
    <path fill="#152f3c" stroke="#b6f9e1" stroke-width=".8" d="M60 26 37 40v29l23 14 23-14V40Z"/>
    <path fill="#277a7e" d="m60 26-23 14 23 14 23-14Z"/>
    <path fill="#195362" d="m37 40 23 14v29L37 69Z"/>
    <path fill="#dbfff3" d="m60 34 4 16 12 5-12 4-4 16-4-16-12-4 12-5Z"/>
    <path fill="none" stroke="#dcfff3" stroke-width="1" d="M20 78V32L60 9l40 23M20 32l17 8m46 0 17-8M60 83v18"/>
  </svg>`
  const scope='每 5 秒读取本机对局、装备和面板。前台识别城邦开场演出、卡面和本人计分板，短时观察选卡点击。'
  function create(target){
    // 仅插入固定模板。动态状态不拼入标记，轮询时保留原始控件。
    target.innerHTML=`<div class="xlLaunch">
      <header class="xlHeader">${prism}<div>
        <h1 aria-live="polite">全程跟局</h1>
        <p id="launchGrant">点击启动即授权本次运行，跨局有效，可随时停止。</p>
      </div></header>
      <section class="draftScope" aria-label="本次授权范围">
        <p class="xlRow"><b>选人</b><span>本机用临时口令只读阶段和本人英雄。仅选人时定位前台客户端，显示胜率与流派。切出收起。</span></p>
        <p class="xlRow"><b>局内</b><span class="xlLive"></span></p>
        <p class="xlRow"><b>复盘</b><span>仅本机保留最近快照。口令和画面<span class="xlTerm">不保存、不上传。</span>不代选、不买装、不触发自动 AI。</span></p>
        <div class="xlBench"><p id="benchScope">勾选后只读本机选人会话，可能含<span class="xlTerm">其他玩家信息。</span>仅取<span class="xlTerm">备选英雄编号，</span>其余立即丢弃，<span class="xlTerm">不保存、不上传。</span>取消勾选仍跟随本人。</p></div>
        <div class="usageRisk" id="launchRisk"><span>仅限国服 26.24 常规海斗。</span><span>实验功能未获官方批准，请核对区服政策。</span></div>
        <button type="button" class="xlStart" data-a="draftFollowAccept" data-v="full" aria-describedby="launchGrant launchRisk">启动</button>
      </section>
      <div class="xlLinks">
        <button type="button" data-a="launchOffline">离线使用</button>
        <button type="button" data-a="connection">跟局设置</button>
      </div>
    </div>`
    const find=s=>target.querySelector(s)
    const label=target.ownerDocument.createElement('label')
    label.className='draftConsent'
    label.innerHTML='<input id="draftAllowBench" type="checkbox" aria-describedby="benchScope">自动显示备选席胜率和 T 档'
    const retained=target.ownerDocument.createElement('p')
    retained.id='benchScope'
    retained.textContent='已在跟随选人，备选席沿用原授权。'
    return {page:find('.xlLaunch'),back:find('[data-a="launchOffline"]'),heading:find('h1'),live:find('.xlLive'),bench:find('.xlBench'),note:find('#benchScope'),retained,
      label,check:label.firstElementChild,buttons:target.querySelectorAll('button')}
  }
  function render(target,model){
    if(!model){
      target.replaceChildren()
      views.delete(target)
      return null
    }
    let ui=views.get(target)
    if(ui?.page.parentNode!==target){ui=create(target);views.set(target,ui)}
    const busy=model.busy===true,following=model.following===true
    const heading=busy?'正在连接…':'全程跟局'
    if(ui.heading.textContent!==heading)ui.heading.textContent=heading
    // 返回不会撤销已经生效的分项授权，避免让人误以为已停止读取。
    const back=following||model.live===true?'返回当前局面':'离线使用'
    if(ui.back.textContent!==back)ui.back.textContent=back
    const live=(model.live===true?'继续':'')+scope
    if(ui.live.textContent!==live)ui.live.textContent=live
    // 已跟随时从 DOM 移除整项，宿主不能把隐藏的默认勾选当成新授权。
    if(following){
      if(!ui.retained.parentNode)ui.bench.replaceChildren(ui.retained)
    }else{
      if(!ui.label.parentNode)ui.bench.replaceChildren(ui.label,ui.note)
      if(ui.check.checked!==(model.bench===true))ui.check.checked=model.bench===true
      if(ui.check.disabled!==busy)ui.check.disabled=busy
    }
    if(ui.page.getAttribute('aria-busy')!==String(busy))ui.page.setAttribute('aria-busy',String(busy))
    for(const button of ui.buttons)if(button.disabled!==busy)button.disabled=busy
    return ui.page
  }
  const api=Object.freeze({render})
  root.HexExperienceLaunch=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
