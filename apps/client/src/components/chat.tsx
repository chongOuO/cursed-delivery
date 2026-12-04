import {useState} from 'react';
import {MessagesSquare,Send} from 'lucide-react';
import {request,useConnection} from '../stores/connection.js';

export function ChatPanel() {
  const {chat,online,reconnecting}=useConnection();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  return <div className="chat-panel">
    <div className="scroll-list" role="log" aria-label="聊天室訊息">{chat.length?chat.map(item=><p key={item.id}><strong>{item.name}</strong> {item.text}</p>):<p className="muted">還沒有訊息。</p>}</div>
    <form className="chat-form" onSubmit={async e=>{e.preventDefault();if(!message.trim()||busy)return;setBusy(true);if(await request('chat:send',{text:message}))setMessage('');setBusy(false);}}>
      <input aria-label="聊天訊息" value={message} maxLength={180} onChange={e=>setMessage(e.target.value)} placeholder="輸入訊息"/>
      <button className="icon-button" aria-label="發送訊息" disabled={!message.trim()||busy||!online||reconnecting}><Send size={18}/></button>
    </form>
  </div>;
}

export function LobbyChat() {
  return <details className="panel fold-chat"><summary><MessagesSquare size={18}/> 房間聊天室</summary><ChatPanel/></details>;
}
