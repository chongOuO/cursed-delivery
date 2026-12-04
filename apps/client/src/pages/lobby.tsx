import {useState} from 'react';
import {Check,Copy,Crown,Link2,Play,Settings2,Users} from 'lucide-react';
import type {RoomState,Settings} from '../../../../packages/shared/src/index.js';
import {Avatar} from '../components/art.js';
import {LobbyChat} from '../components/chat.js';
import {request,useConnection} from '../stores/connection.js';
export function Lobby({room,playerId}:{room:RoomState;playerId:string}) {
  const {online,reconnecting}=useConnection();
  const [copied,setCopied]=useState(false);
  const [link,setLink]=useState('');
  const me=room.players.find(p=>p.id===playerId);
  const host=room.hostId===playerId;
  const enabled=online&&!reconnecting;
  const canStart=room.players.length>=2 && room.players.every(p=>p.ready&&p.online);
  async function copy() {
    const url=new URL(`/join/${room.code}`,location.origin).href;
    try {await navigator.clipboard.writeText(url);setCopied(true);} catch {setLink(url);}
  }
  return <main id="main" className="workspace">
    <header className="room-banner panel"><div><div className="section-label"><Link2 size={15}/> 配送大廳</div><h1>房間 <span className="mono">{room.code}</span></h1><p>邀請其他快遞員加入，所有人準備完畢後即可出發。</p></div>
      <div><button className="button secondary" onClick={copy}>{copied?<Check size={18}/>:<Copy size={18}/>} {copied?'已複製':'複製邀請連結'}</button>{link&&<input aria-label="邀請連結" readOnly value={link} onFocus={e=>e.target.select()}/>}</div>
    </header>
    <div className="lobby-grid">
      <section className="panel section"><header className="panel-heading"><h2><Users size={19}/> 快遞員</h2><span className="pill">{room.players.length} / {room.settings.maxPlayers}</span></header>
        <ul className="roster">{room.players.map(player=><li key={player.id}>
          <Avatar name={player.avatar}/><span className="grow">{player.name} {player.id===playerId&&<small>（你）</small>} {player.id===room.hostId&&<Crown size={16} aria-label="房主" className="amber"/>}</span>
          <span className={`pill ${player.online&&player.ready?'green':''}`}>{!player.online?'暫時離線':player.ready?'已準備':'未準備'}</span>
        </li>)}</ul>
        <div className="button-row">
          <button className="button secondary" disabled={!enabled} onClick={()=>void request('room:ready',{ready:!me?.ready})}><Check size={18}/> {me?.ready?'取消準備':'準備'}</button>
          {host&&<button className="button primary" disabled={!enabled||!canStart} onClick={()=>void request('room:start',{})}><Play size={18}/> 開始遊戲</button>}
        </div>
      </section>
      <section className="panel section"><header className="panel-heading"><h2><Settings2 size={19}/> 房間設定</h2></header>
        <RoomSettings key={JSON.stringify(room.settings)} settings={room.settings} minPlayers={room.players.length} editable={host&&enabled}/>
      </section>
    </div>
    <LobbyChat/>
  </main>;
}
function RoomSettings({settings,minPlayers,editable}:{settings:Settings;minPlayers:number;editable:boolean}) {
  const [draft,setDraft]=useState(settings);
  return <form className="setting-form" onSubmit={e=>{e.preventDefault();void request('room:updateSettings',draft);}}>
    <label className="field">人數上限<input type="number" min={Math.max(minPlayers,2)} max={8} disabled={!editable} value={Number.isNaN(draft.maxPlayers)?'':draft.maxPlayers} onChange={e=>setDraft({...draft,maxPlayers:e.target.valueAsNumber})} required/></label>
    <label className="field">回合秒數<input type="number" min={5} max={90} disabled={!editable} value={Number.isNaN(draft.turnSeconds)?'':draft.turnSeconds} onChange={e=>setDraft({...draft,turnSeconds:e.target.valueAsNumber})} required/></label>
    <label className="field">初始生命值<input type="number" min={5} max={60} disabled={!editable} value={Number.isNaN(draft.initialHp)?'':draft.initialHp} onChange={e=>setDraft({...draft,initialHp:e.target.valueAsNumber})} required/></label>
    {editable&&<button className="button secondary" disabled={JSON.stringify(settings)===JSON.stringify(draft)}>儲存設定</button>}
  </form>;
}
