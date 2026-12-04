import {useState} from 'react';
import {ArrowDownRight,ArrowRight,BookOpen,Boxes,Clock3,DoorOpen,PackagePlus,ScanLine,Users,Wifi} from 'lucide-react';
import {avatars} from '../../../../packages/shared/src/definitions.js';
import {Avatar,avatarNames} from '../components/art.js';
import {report,request,useConnection} from '../stores/connection.js';
import parcelArt from '../assets/parcel.svg';

export function Home({invite,showHelp}:{invite?:string;showHelp:()=>void}) {
  const [name,setName]=useState(localStorage.getItem('cursed-name')??'');
  const [avatar,setAvatar]=useState<(typeof avatars)[number]>('ghost');
  const [code,setCode]=useState(invite??'');
  const [joining,setJoining]=useState(!!invite);
  const [busy,setBusy]=useState(false);
  const {online,reconnecting}=useConnection();
  async function submit() {
    if(!name.trim()) {report('請先輸入暱稱。');document.getElementById('nickname')?.focus();return;}
    if(joining && !/^[A-Z0-9]{6}$/.test(code)) {report('請輸入六位英數字房間代碼。');return;}
    setBusy(true);
    localStorage.setItem('cursed-name',name.trim());
    if(joining) await request('room:join',{name,avatar,code});
    else await request('room:create',{name,avatar});
    setBusy(false);
  }
  return <main id="main" className="home">
    <section className="hero">
      <div className="hero-copy">
        <div className="hero-tag"><ScanLine size={15}/> 午夜物流局</div>
        <h1>詛咒<span>快遞</span></h1>
        <div className="english-title">CURSED DELIVERY</div>
        <p>包裹有詛咒，簽收請三思。<br/>趁倒數歸零前，把麻煩寄給你的朋友！</p>
        <div className="hero-facts"><span><Users size={17}/>2–8 人</span><span><Clock3 size={17}/>10–15 分鐘</span><span><Wifi size={17}/>即時連線</span></div>
        <button className="text-button learn" onClick={showHelp}><BookOpen size={17}/> 遊戲規則 <ArrowDownRight size={15}/></button>
      </div>
      <div className="hero-art"><img src={parcelArt} alt="紫色幽靈從貼著警告標籤的快遞箱飄出"/><div className="art-label"><span/> HANDLE WITH CURSE</div></div>
    </section>
    <section className="dispatch panel" aria-labelledby="dispatch-title">
      <div className="panel-heading"><div className="dispatch-heading"><span className="square-icon"><Boxes size={22}/></span><div><h2 id="dispatch-title">快遞員報到</h2><p>選好代號與頭像，準備上工。</p></div></div><span className="status"><i className={online?'on':''}/>{online?'物流中心在線':reconnecting?'正在恢復連線':'連線中'}</span></div>
      <form className="dispatch-body" onSubmit={e=>{e.preventDefault();void submit();}}>
        <label className="field">暱稱
          <input id="nickname" value={name} autoComplete="nickname" maxLength={16} onChange={e=>setName(e.target.value)} placeholder="輸入快遞員暱稱"/>
        </label>
        <fieldset className="avatars"><legend>選擇頭像</legend><div>{avatars.map(item=><button type="button" key={item} className={item===avatar?'chosen':''} onClick={()=>setAvatar(item)} aria-label={avatarNames[item]} aria-pressed={item===avatar}><Avatar name={item}/></button>)}</div></fieldset>
        <div className="dispatch-actions">
          {joining&&<label className="field">房間代碼<input maxLength={6} value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="ABC123" autoCapitalize="characters"/></label>}
          <div className="button-row">
            <button className="button primary" type="submit" disabled={!online||reconnecting||busy}>{joining?<DoorOpen size={19}/>:<PackagePlus size={19}/>} {joining?'加入房間':'建立房間'} <ArrowRight size={17}/></button>
            <button className="button secondary" type="button" onClick={()=>setJoining(!joining)}>{joining?<PackagePlus size={18}/>:<DoorOpen size={18}/>} {joining?'改為建立房間':'加入房間'}</button>
          </div>
        </div>
      </form>
    </section>
  </main>;
}
