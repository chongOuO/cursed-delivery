import {create} from 'zustand';
import {io,type Socket} from 'socket.io-client';
import type {Ack,Chat,ClientEvents,Input,Log,PrivateState,PublicState,RoomState,ServerEvents,Session} from '../../../../packages/shared/src/index.js';

export const socket:Socket<ServerEvents,ClientEvents>=io({autoConnect:false});
const key='cursed-delivery-session';
function saved():Session|undefined {
  try {const raw=sessionStorage.getItem(key);return raw?JSON.parse(raw):undefined;} catch {return undefined;}
}
interface Connection {
  online:boolean;reconnecting:boolean;session?:Session;room?:RoomState;game?:PublicState;
  privateState?:PrivateState;error?:string;chat:Chat[];clockOffset:number;effects:Log[];
}
export const useConnection=create<Connection>(()=>({online:false,reconnecting:!!saved(),session:saved(),chat:[],clockOffset:0,effects:[]}));
export function clearSession(error?:string) {
  sessionStorage.removeItem(key);
  useConnection.setState({session:undefined,room:undefined,game:undefined,privateState:undefined,chat:[],effects:[],error,reconnecting:false});
}
export function report(error?:string) {useConnection.setState({error});}
export async function request<K extends keyof ClientEvents>(event:K,data:Input<K>) {
  if(!socket.connected) {report('尚未連上物流中心，請稍候。');return false;}
  report();
  const send=socket.timeout(6000).emit as unknown as (event:K,data:Input<K>,ack:(error:Error|null,result:Ack)=>void)=>void;
  return new Promise<boolean>(resolve=>{
    send.call(socket,event,data,(error,result)=>{
      if(error || !result) {report('伺服器回應逾時，請確認目前狀態。');resolve(false);return;}
      if(!result.ok) {report(result.error);resolve(false);return;}
      if(result.session) {
        sessionStorage.setItem(key,JSON.stringify(result.session));
        useConnection.setState({session:result.session});
      }
      resolve(true);
    });
  });
}
socket.on('connect',async()=>{
  const session=useConnection.getState().session;
  useConnection.setState({online:true,reconnecting:!!session});
  if(session) {
    const restored=await request('session:resume',session);
    if(!restored && socket.connected) clearSession(useConnection.getState().error??'房間已失效，請重新加入。');
  }
  useConnection.setState({reconnecting:false});
});
socket.on('disconnect',()=>useConnection.setState({online:false,reconnecting:!!useConnection.getState().session}));
socket.on('room:state',room=>useConnection.setState(state=>({
  room,chat:room.chat,game:room.phase==='lobby'?undefined:state.game,
  privateState:room.phase==='lobby'?undefined:state.privateState,effects:room.phase==='lobby'?[]:state.effects
})));
socket.on('game:publicState',game=>useConnection.setState({game,clockOffset:game.serverTime-Date.now()}));
socket.on('game:privateState',privateState=>useConnection.setState({privateState}));
socket.on('room:closed',reason=>clearSession(reason));
socket.on('app:error',report);
socket.on('chat:message',message=>useConnection.setState(state=>({chat:[...state.chat.filter(x=>x.id!==message.id),message].slice(-60)})));
const effect=(log:Log)=>useConnection.setState(state=>({effects:[...state.effects,log].slice(-24)}));
socket.on('game:actionResolved',effect);
socket.on('game:playerEliminated',effect);
export function connect() {socket.connect();}
