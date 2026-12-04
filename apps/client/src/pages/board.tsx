import {useEffect,useRef,useState} from 'react';
import {AnimatePresence,motion,useReducedMotion} from 'motion/react';
import {ArrowRight,Boxes,Clock3,History,MessagesSquare,PackageOpen,Send,SkipForward,Sparkles,TriangleAlert,Trophy,X} from 'lucide-react';
import {cardDefs,packageDefs} from '../../../../packages/shared/src/definitions.js';
import type {Card,Parcel,PrivateState,PublicState,TargetChoice} from '../../../../packages/shared/src/index.js';
import {Avatar,CardIllustration,Icon} from '../components/art.js';
import {ChatPanel} from '../components/chat.js';
import {Dialog} from '../components/dialog.js';
import {GhostDesk,GhostLeaderboard} from '../components/ghost.js';
import {request,useConnection} from '../stores/connection.js';

function Timer({game}:{game:PublicState}) {
  const offset=useConnection(s=>s.clockOffset);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),150);return()=>clearInterval(id);},[]);
  const remaining=Math.max(0,game.turnDeadline-(now+offset));
  const seconds=Math.ceil(remaining/1000);
  return <div className={`timer ${seconds<=5?'danger':''}`} aria-label={`剩餘 ${seconds} 秒`}><Clock3 size={19}/><strong>{seconds}</strong><span>秒</span><div className="time-track"><i style={{width:`${Math.min(100,remaining/(game.settings.turnSeconds*10))}%`}}/></div></div>;
}
export function CardFace({card}:{card:Card}) {
  const definition=cardDefs[card.type];
  return <>
    <span className="card-meta">{definition.category}<span>{({common:'普通',uncommon:'少見',rare:'稀有'})[definition.rarity]}</span></span>
    <span className="card-art"><CardIllustration name={definition.icon}/></span><strong>{definition.name}</strong><span className="card-text">{definition.description}</span>
  </>;
}
export function Board({game,priv,playerId,leave}:{game:PublicState;priv?:PrivateState;playerId:string;leave:()=>void}) {
  const {online,reconnecting,effects}=useConnection();
  const reduced=useReducedMotion();
  const [tab,setTab]=useState<'logs'|'chat'>('logs');
  const [event,setEvent]=useState<PublicState['event']>();
  const [history,setHistory]=useState<Parcel>();
  const [selection,setSelection]=useState<string>();
  const [choiceIndex,setChoiceIndex]=useState('');
  const [busy,setBusy]=useState(false);
  const pendingAction=useRef(false);
  const [transfer,setTransfer]=useState<{turnId:number;packageId?:string;targetId?:string}>();
  const [transferNotice,setTransferNotice]=useState('');
  const dispatchTable=useRef<HTMLElement>(null);
  const transferButton=useRef<HTMLButtonElement>(null);
  const [visuals,setVisuals]=useState<Set<number>>(new Set());
  const enabled=online&&!reconnecting&&priv?.stateVersion===game.stateVersion&&!!priv.canAct&&!busy;
  const hand=priv?.hand??[];
  const card=hand.find(c=>c.id===selection);
  const choices=card?priv?.cards[card.id]?.choices:undefined;
  const synchronized=priv?.stateVersion===game.stateVersion;
  const legalTransfers=synchronized?priv.transfers:[];
  const selectedTransfer=legalTransfers.find(choice=>choice.packageId===transfer?.packageId && choice.targetId===transfer?.targetId);
  const hasTransferTarget=(packageId?:string,targetId?:string)=>legalTransfers.some(choice=>
    (!packageId||choice.packageId===packageId) && (!targetId||choice.targetId===targetId));
  const transferInvalid=transfer && (
    !online||reconnecting?'連線中斷，已取消轉寄。':
    transfer.turnId!==game.turnId||game.phase!=='playing'?'回合已結束，已取消轉寄。':
    synchronized&&(!priv.canAct||!hasTransferTarget(transfer.packageId,transfer.targetId))?'包裹或收件人已無法選擇，已取消轉寄。':''
  );
  const canChooseTransfer=!!transfer&&enabled&&!transferInvalid;
  const actor=game.players.find(p=>p.id===game.actorId);
  const name=(id?:string)=>game.players.find(p=>p.id===id)?.name??'未知快遞員';
  const parcel=(id?:string)=>game.parcels.find(p=>p.id===id);
  const selectedParcel=parcel(transfer?.packageId);
  const parcelLabel=(id?:string)=>{
    const item=parcel(id);
    return item?`${packageDefs[item.type].name} · ${name(item.owner)} · ${item.rounds} 輪 · #${item.id.slice(1)}`:'';
  };
  useEffect(()=>{setSelection(undefined);setChoiceIndex('');},[game.turnId,game.phase]);
  useEffect(()=>{
    if(transferInvalid && (!busy || !online || reconnecting)) {
      setTransfer(undefined);
      setTransferNotice(transferInvalid);
    }
  },[transferInvalid,busy,online,reconnecting]);
  useEffect(()=>{
    if(!transfer) return;
    const focusTarget=transfer.targetId?'[data-confirm-transfer]':transfer.packageId?'[data-transfer-recipient]':'[data-transfer-parcel]';
    dispatchTable.current?.querySelector<HTMLButtonElement>(focusTarget)?.focus();
  },[transfer]);
  function cancelTransfer() {
    setTransfer(undefined);
    transferButton.current?.focus();
  }

  const eventId=game.event?.id;
  useEffect(()=>{
    if(!game.event) return;
    setEvent(game.event);
    const timeout=setTimeout(()=>setEvent(undefined),5500);
    return()=>clearTimeout(timeout);
  },[eventId]);
  useEffect(()=>{
    setVisuals(new Set(effects.slice(-12).map(log=>log.id)));
    const timeout=setTimeout(()=>setVisuals(new Set()),1400);
    return()=>clearTimeout(timeout);
  },[effects]);
  async function action(type:'skip'|'transfer'|'card',choice?:TargetChoice) {
    if(!enabled||pendingAction.current|| (type==='transfer'&&(!canChooseTransfer||!selectedTransfer))) return;
    pendingAction.current=true;
    const meta={actionId:Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join(''),turnId:game.turnId,stateVersion:game.stateVersion};
    setBusy(true);
    const succeeded=type==='skip'?await request('game:skipTurn',meta):
      type==='transfer'&&choice?.packageId&&choice.targetId?await request('game:transferPackage',{...meta,packageId:choice.packageId,targetId:choice.targetId}):
      type==='card'&&card&&choice?await request('game:playCard',{...meta,cardId:card.id,...choice}):false;
    pendingAction.current=false;
    setBusy(false);
    if(succeeded) {setSelection(undefined);setChoiceIndex('');setTransfer(undefined);}
  }
  const activeEffects=effects.filter(effect=>visuals.has(effect.id));
  const shipment=activeEffects.filter(effect=>effect.kind==='parcel'&&effect.playerId&&effect.targetId).at(-1);
  const usedCard=activeEffects.filter(effect=>effect.kind==='action'&&effect.text.includes(' 使用')).at(-1);
  const curse=activeEffects.filter(effect=>effect.kind==='parcel'&&!effect.playerId&&effect.parcelType).at(-1);
  const prediction=synchronized?priv.ghost:undefined;
  const observing=game.players.some(player=>player.id===playerId&&player.eliminatedRound!==undefined);
  if(game.phase==='ended') return <Results game={game} playerId={playerId} leave={leave} prediction={prediction}/>;
  return <main id="main" className="workspace board">
    <header className="panel board-header">
      <div><div className="section-label"><Boxes size={16}/> 配送台 <span className="mono">{game.code}</span></div><h1>第 {game.round} 輪 <small>/ 20</small></h1></div>
      <div className="turn-label">{actor&&<Avatar name={actor.avatar}/>}<div><small>目前回合</small><strong>{actor?.id===playerId?'輪到你了':actor?.name}</strong></div></div>
      <Timer game={game}/>
    </header>
    {observing&&<GhostDesk round={game.round} prediction={prediction} result={game.ghostResult}/>}
    <AnimatePresence>{event&&<motion.aside className="event-banner" role="status" initial={reduced?false:{opacity:0,y:-12}} animate={{opacity:1,y:0}} exit={{opacity:0}}><Sparkles size={23}/><div><strong>{event.name}</strong><p>{event.description} {event.result}</p></div><button className="icon-button" aria-label="關閉事件" onClick={()=>setEvent(undefined)}><X size={17}/></button></motion.aside>}</AnimatePresence>
    <div className="board-grid">
      <section ref={dispatchTable} className="table panel" aria-label="配送桌">
        <header className="panel-heading"><h2>配送桌</h2><small>{game.players.filter(p=>p.hp>0).length} 位在場</small></header>
        {transferNotice&&<p className="transfer-notice" role="status">{transferNotice}</p>}
        {transfer&&<div className="transfer-panel" aria-label="轉寄操作">
          <p role="status">{transfer.targetId?'請確認轉寄資料':transfer.packageId?'選擇收件人':'選擇要轉寄的包裹'}</p>
          {!transfer.targetId&&<button className="button secondary" disabled={busy} onClick={cancelTransfer}>取消</button>}
        </div>}
        <div className="player-grid">{game.players.map(player=>{
          const hits=activeEffects.filter(log=>log.kind==='damage'&&log.playerId===player.id);
          const elimination=activeEffects.find(log=>log.kind==='elimination'&&log.playerId===player.id);
          const canReceive=canChooseTransfer&&!!transfer.packageId&&hasTransferTarget(transfer.packageId,player.id);
          return <article key={player.id} aria-label={player.name} className={`player ${canReceive?'transfer-target':''} ${transfer?.targetId===player.id?'transfer-chosen':''} ${player.id===game.actorId?'active':''} ${player.hp===0?'eliminated':''} ${elimination?'elimination-fx':''}`}>
            <div className="player-title"><span className={hits.some(x=>x.amount!<0)?'shake':''}><Avatar name={player.avatar}/></span><div className="grow"><strong>{player.name}</strong><small>{player.id===playerId?'你 · ':''}{player.hp===0?'觀戰':player.online?'在線':'暫時離線'}</small></div><span className="pill">{player.handCount} 張</span>
              {hits.length>0&&<span key={hits.at(-1)?.id} className={`hp-float ${hits.at(-1)!.amount!<0?'red':'green'}`}>{hits.at(-1)!.amount!>0?'+':''}{hits.at(-1)!.amount} HP</span>}
            </div>
            <div className="hp-label"><span><Icon name="heart" size={14}/> HP</span><strong>{player.hp}/{game.settings.initialHp}</strong></div>
            <progress className="hp" value={player.hp} max={game.settings.initialHp} aria-label={`${player.name} 的生命值`}/>
            {(player.shield||player.blocked)&&<div className="player-status">{player.shield&&<span className="pill green"><Icon name="shield" size={13}/> 防護</span>}{player.blocked&&<span className="pill red"><Icon name="lock" size={13}/> 禁止轉寄</span>}</div>}
            {canReceive&&<button className="button secondary recipient-button" data-transfer-recipient
              aria-pressed={transfer.targetId===player.id} onClick={()=>setTransfer({...transfer,targetId:player.id})}>
              <Send size={15}/> 選擇 {player.name} 為收件人
            </button>}
            <div className="parcels">{game.parcels.filter(item=>item.owner===player.id).sort((a,b)=>a.rounds-b.rounds).map(item=>{
              const definition=packageDefs[item.type];
              const urgent=item.rounds===1;
              const effect=item.type==='quantum'||item.type==='doll'
                ?definition.description.replace(/^倒數歸零時/,'')
                :`造成 ${definition.damage} HP 傷害`;
              const warning=item.type==='haunted'
                ?`本輪結算造成 ${definition.damage} HP 傷害`
                :urgent?`本輪結算時發動 · ${effect}`:'';
              const selectable=canChooseTransfer&&hasTransferTarget(item.id);
              const label=`${definition.name} #${item.id.slice(1)}`;
              return <button key={item.id} data-parcel-id={item.id} data-rounds={item.rounds}
                data-transfer-parcel={selectable?true:undefined}
                className={`parcel ${urgent?'urgent':''} ${selectable?'transfer-target':''} ${transfer?.packageId===item.id?'transfer-chosen':''}`}
                disabled={!!transfer&&!selectable}
                aria-pressed={transfer?transfer.packageId===item.id:undefined}
                onClick={()=>selectable?setTransfer({turnId:game.turnId,packageId:item.id}):setHistory(item)}
                aria-label={`${transfer?'選擇包裹':'追蹤'} ${label}，剩餘 ${item.rounds} 輪${warning?`，${warning}`:''}`}>
                <span className="parcel-title"><Icon name={definition.icon} size={16}/><span>{definition.name}{item.clone?'・複製':''}</span><b>{item.rounds} 輪</b></span>
                {warning&&<span className="parcel-warning">{urgent&&<TriangleAlert size={15} aria-hidden="true"/>}{warning}</span>}
              </button>;
            })}</div>
          </article>;
        })}</div>
        {transfer?.targetId&&selectedParcel&&<div className="transfer-panel transfer-confirm" aria-label="確認轉寄資料">
          <p><strong>{packageDefs[selectedParcel.type].name}</strong> · 剩餘 {selectedParcel.rounds} 輪 → {name(transfer.targetId)}</p>
          <div className="button-row">
            <button className="button secondary" disabled={busy} onClick={cancelTransfer}>取消</button>
            <button className="button primary" data-confirm-transfer disabled={!canChooseTransfer||!selectedTransfer}
              onClick={()=>void action('transfer',selectedTransfer)}>{busy?'正在轉寄…':'確認轉寄'}</button>
          </div>
        </div>}
        {shipment&&<div className="flight-track" key={shipment.id}><span>{name(shipment.playerId)}</span><motion.div className="flight-item" initial={reduced?false:{left:shipment.text.includes('退貨')?'85%':'6%',opacity:0}} animate={{left:shipment.text.includes('退貨')?'6%':'85%',opacity:[0,1,1,0]}} transition={{duration:1.1}}><Boxes size={26}/></motion.div><span>{name(shipment.targetId)}</span></div>}
        {(curse||usedCard)&&<div key={(curse??usedCard)?.id} className={`resolution ${curse?'curse':''}`} role="status">{(curse??usedCard)?.text}</div>}
      </section>
      <aside className="panel activity"><div className="tabs"><button className={tab==='logs'?'selected':''} aria-pressed={tab==='logs'} onClick={()=>setTab('logs')}><History size={17}/> 物流紀錄</button><button className={tab==='chat'?'selected':''} aria-pressed={tab==='chat'} onClick={()=>setTab('chat')}><MessagesSquare size={17}/> 聊天室</button></div>
        {tab==='logs'?<div className="scroll-list" role="log" aria-label="物流紀錄">{[...game.logs].reverse().map(log=><p className={`log-${log.kind}`} key={log.id}><small>R{log.round}</small> {log.text}</p>)}</div>:<ChatPanel/>}
      </aside>
    </div>
    <section className="panel hand"><header className="panel-heading"><div><h2><PackageOpen size={20}/> 我的手牌 <small>{hand.length} / 8</small></h2><p>{enabled?'使用一張卡牌、轉寄一個包裹或跳過回合。':priv?.reason??'正在同步手牌。'}</p></div>
      <div className="button-row"><button ref={transferButton} className="button secondary" disabled={!enabled||!priv?.transfers.length} aria-pressed={!!transfer} title={priv?.reason??'需要至少一件可轉寄包裹'} onClick={()=>{setSelection(undefined);setTransferNotice('');setTransfer({turnId:game.turnId});}}><Send size={17}/> 轉寄包裹</button><button className="button secondary" disabled={!enabled||!!transfer} onClick={()=>void action('skip')}><SkipForward size={17}/> 跳過回合</button></div>
    </header>
    <div className="hand-row">
      {hand.map(item=><motion.button key={item.id} initial={reduced?false:{opacity:0,y:18}} animate={{opacity:1,y:0}} className={`playing-card category-${cardDefs[item.type].category} ${item.id===selection?'selected':''}`} title={priv?.cards[item.id]?.reason} disabled={!enabled||!!transfer||!priv?.cards[item.id]?.choices.length} aria-pressed={item.id===selection} onClick={()=>{setSelection(item.id);setChoiceIndex('');}}><CardFace card={item}/>{enabled&&priv?.cards[item.id]?.reason&&<span className="card-reason">{priv.cards[item.id].reason}</span>}</motion.button>)}
      {!hand.length&&<span className="muted">目前沒有手牌。</span>}
    </div></section>
    {card&&!!choices?.length&&<Dialog title={cardDefs[card.type].name} onClose={()=>setSelection(undefined)}>
      <form className="dialog-form" onSubmit={e=>{e.preventDefault();const choice=choices[choices.length===1?0:Number(choiceIndex)];if(choice)void action('card',choice);}}>
        {card&&<p>{cardDefs[card.type].description}</p>}
        {(choices.length>1||Object.keys(choices[0]).length>0)&&<label className="field">選擇合法目標<select value={choices.length===1?'0':choiceIndex} onChange={e=>setChoiceIndex(e.target.value)} required><option value="">請選擇</option>{choices.map((choice,i)=><option key={i} value={i}>{[parcelLabel(choice.packageId),parcelLabel(choice.otherPackageId),choice.targetId&&!choice.otherPackageId?name(choice.targetId):''].filter(Boolean).join(' → ')}</option>)}</select></label>}
        <div className="button-row"><button type="button" className="button secondary" onClick={()=>setSelection(undefined)}>取消選擇</button><button className="button primary" disabled={!enabled||(choices.length>1&&!choiceIndex)}>確認行動 <ArrowRight size={16}/></button></div>
      </form>
    </Dialog>}
    {history&&<Dialog title={packageDefs[history.type].name} onClose={()=>setHistory(undefined)}>
      <p>{packageDefs[history.type].description}</p><p>剩餘 {history.rounds} 輪 · 建立於第 {history.createdRound} 輪</p><h3>物流追蹤</h3>
      <ol className="history">{history.history.map((entry,i)=><li key={i}><span className="pill">第 {entry.round} 輪</span> {entry.from&&<>{name(entry.from)} <ArrowRight size={15}/> </>}{name(entry.to)} <small>{entry.reason}</small></li>)}</ol>
    </Dialog>}
  </main>;
}
function Results({game,playerId,leave,prediction}:{game:PublicState;playerId:string;leave:()=>void;prediction?:PrivateState['ghost']}) {
  const {online,reconnecting}=useConnection();
  return <main id="main" className="workspace">
    <section className="panel results"><div className="trophy"><Trophy size={42}/></div><h1>{game.draw?'全員淘汰，平手':game.winners.length>1?'並列冠軍':'配送完成'}</h1>
      {!!game.winners.length&&<p className="winner">{game.winners.map(id=>game.players.find(p=>p.id===id)?.name).join('、')} 獲勝</p>}
      <div className="results-scroll"><table><thead><tr><th>名次</th><th>快遞員</th><th>HP</th><th>造成傷害</th><th>承受傷害</th><th>轉寄</th><th>稱號</th></tr></thead>
      <tbody>{game.ranking.map(row=>{const p=game.players.find(player=>player.id===row.id)!;return <tr key={row.id}><td>{row.rank}</td><td><Avatar name={p.avatar} size={16}/> {p.name}</td><td>{p.hp}</td><td>{p.stats.dealt}</td><td>{p.stats.taken}</td><td>{p.stats.forwarded}</td><td>{row.title}</td></tr>;})}</tbody></table></div>
      <GhostLeaderboard game={game} prediction={prediction}/>
      <div className="button-row">{game.hostId===playerId?<button className="button primary" disabled={!online||reconnecting} onClick={()=>void request('game:rematch',{})}>再玩一局</button>:<p className="muted">等待房主重新開局。</p>}<button className="button secondary" onClick={leave}>返回首頁</button></div>
    </section>
  </main>;
}
