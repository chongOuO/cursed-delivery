import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,useLocation,useNavigate} from 'react-router-dom';
import {BookOpen,ChevronLeft,Layers3,PackageCheck,TriangleAlert,Volume2,VolumeX,X} from 'lucide-react';
import {cardDefs,packageDefs} from '../../../packages/shared/src/definitions.js';
import {Dialog} from './components/dialog.js';
import {CardIllustration} from './components/art.js';
import {Home} from './pages/home.js';
import {Lobby} from './pages/lobby.js';
import {Board,CardFace} from './pages/board.js';
import {clearSession,connect,report,request,useConnection} from './stores/connection.js';
import './style.css';

function Handbook({mode,close}:{mode:'help'|'cards';close:()=>void}) {
  return <Dialog title={mode==='help'?'配送員手冊':'卡牌圖鑑'} onClose={close}>
    {mode==='help'?<div className="guide">
      <p>2–8 名快遞員互相轉寄危險包裹，最後一名存活的人獲勝。</p>
      <ol>
        <li><strong>先抽一張牌。</strong> 每人開局有 5 張行動卡、1 個詛咒包裹和預設 30 HP。手牌上限 8 張。</li>
        <li><strong>每回合行動一次。</strong> 使用一張行動卡、轉寄一件包裹或跳過。超時自動跳過。</li>
        <li><strong>整輪結束才自然倒數。</strong> 轉寄會保留倒數。點包裹可查看效果和物流紀錄。</li>
        <li><strong>每 3 輪發生物流事件。</strong> 生命歸零後進入觀戰。若所有剩餘玩家同時淘汰則平手。20 輪後以剩餘 HP 決勝，同分並列。</li>
      </ol>
    </div>:<><div className="catalog">{Object.values(cardDefs).map(def=><div key={def.cardType} className={`playing-card category-${def.category}`}><CardFace card={{id:def.cardType,type:def.cardType}}/></div>)}</div>
    <h3>詛咒包裹</h3><div className="parcel-catalog">{Object.entries(packageDefs).map(([key,def])=><article key={key}><CardIllustration name={def.icon} size={30}/><div><strong>{def.name} · {def.rounds} 輪</strong><p>{def.description}</p></div></article>)}</div></>}
  </Dialog>;
}

function App() {
  const {session,room,game,privateState,reconnecting,error,effects}=useConnection();
  const navigate=useNavigate();
  const {pathname}=useLocation();
  const [guide,setGuide]=useState<'help'|'cards'>();
  const [confirm,setConfirm]=useState(false);
  const [sound,setSound]=useState(localStorage.getItem('cursed-sound')==='on');
  const audio=useRef<AudioContext>(null);
  const lastEffect=useRef<number>(0);
  const invite=pathname.match(/^\/join\/([a-z0-9]{6})\/?$/i)?.[1].toUpperCase();
  useEffect(()=>connect(),[]);
  useEffect(()=>{
    if(session && room && pathname!==`/room/${room.code}`) navigate(`/room/${room.code}`,{replace:true});
    else if(!session && !room && pathname.startsWith('/room/')) navigate('/',{replace:true});
  },[session,room?.code,pathname,navigate]);
  function play(frequency:number) {
    const ctx=audio.current;
    if(!ctx||ctx.state!=='running') return;
    const tone=ctx.createOscillator(), volume=ctx.createGain();
    tone.type='triangle';tone.frequency.setValueAtTime(frequency,ctx.currentTime);
    tone.frequency.exponentialRampToValueAtTime(frequency*.65,ctx.currentTime+.14);
    volume.gain.setValueAtTime(.075,ctx.currentTime);
    volume.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.19);
    tone.connect(volume);volume.connect(ctx.destination);tone.start();tone.stop(ctx.currentTime+.2);
  }
  useEffect(()=>{
    if(!sound) return;
    const unlock=()=>{
      audio.current??=new AudioContext();
      void audio.current.resume().catch(()=>{});
    };
    window.addEventListener('pointerdown',unlock,{once:true});
    window.addEventListener('keydown',unlock,{once:true});
    return()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);};
  },[sound]);
  useEffect(()=>{
    const last=effects.at(-1);
    if(!last) {lastEffect.current=0;return;}
    if(sound && last.id!==lastEffect.current) play(last.kind==='damage'?180:last.kind==='elimination'?130:430);
    lastEffect.current=last.id;
  },[effects,sound]);
  function toggleSound() {
    const value=!sound;
    if(value) {audio.current??=new AudioContext();void audio.current.resume().then(()=>play(540)).catch(()=>{});}
    localStorage.setItem('cursed-sound',value?'on':'off');
    setSound(value);
  }
  async function leave() {
    const ok=await request('room:leave',{});
    if(ok || !useConnection.getState().online) {
      clearSession();
      navigate('/',{replace:true});
      setConfirm(false);
    }
  }
  return <>
    <a className="skip-link" href="#main">跳至主要內容</a>
    <header className="site-header"><div className="nav"><button className="brand" onClick={()=>session?setConfirm(true):navigate('/')}><span className="brand-mark"><PackageCheck size={23}/></span><span><strong>CURSED DELIVERY</strong><small>詛咒快遞</small></span></button>
      <nav aria-label="主選單"><button className="text-button" onClick={()=>setGuide('help')}><BookOpen size={17}/> <span>遊戲教學</span></button><button className="text-button" onClick={()=>setGuide('cards')}><Layers3 size={17}/> <span>卡牌圖鑑</span></button>
        <button className="icon-button volume" aria-label={sound?'關閉音效':'開啟音效'} aria-pressed={sound} onClick={toggleSound}>{sound?<Volume2 size={18}/>:<VolumeX size={18}/>}</button></nav>
    </div></header>
    {reconnecting&&session&&<div className="notice" role="status">正在與物流中心重新連線…</div>}
    {error&&<div className="notice error" role="alert"><TriangleAlert size={18}/>{error}<button className="icon-button" aria-label="關閉提示" onClick={()=>report()}><X size={16}/></button></div>}
    {session&&room?(room.phase==='lobby'?<Lobby room={room} playerId={session.playerId}/>:game?<Board game={game} priv={privateState} playerId={session.playerId} leave={()=>setConfirm(true)}/>:<main id="main" className="workspace">正在同步配送台…</main>):<Home key={invite??'home'} invite={invite} showHelp={()=>setGuide('help')}/>}
    {session&&room&&room.phase!=='ended'&&<div className="leave-row"><button className="text-button" onClick={()=>setConfirm(true)}><ChevronLeft size={17}/> 離開房間</button></div>}
    <footer className="footer"><span><PackageCheck size={16}/> 詛咒快遞</span><span>午夜物流局</span></footer>
    {guide&&<Handbook mode={guide} close={()=>setGuide(undefined)}/>}
    {confirm&&<Dialog title="離開房間？" onClose={()=>setConfirm(false)}><p>主動離開後，這個座位的連線憑證會失效。</p><div className="button-row"><button className="button secondary" onClick={()=>setConfirm(false)}>留在房間</button><button className="button primary" onClick={()=>void leave()}>離開房間</button></div></Dialog>}
  </>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><App/></BrowserRouter>);
