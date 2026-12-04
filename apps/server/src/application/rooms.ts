import {randomBytes,randomInt,randomUUID,timingSafeEqual} from 'node:crypto';
import {defaults,type Chat,type Input,type PublicState,type RoomState,type Settings} from '../../../../packages/shared/src/index.js';
import {Game,RuleError,type Fighter} from '../domain/game.js';

export type Member = Fighter & {token:string;socketId?:string;offlineAt?:number;departed?:boolean};
export interface Room {
  code:string;hostId:string;settings:Settings;members:Member[];version:number;
  touched:number;game?:Game;timer?:ReturnType<typeof setTimeout>;chat:Chat[];chatId:number;
}
export const publicRoom=(room:Room):RoomState=>({
  code:room.code,hostId:room.hostId,settings:room.settings,stateVersion:room.version,
  phase:room.game?(room.game.ended?'ended':'playing'):'lobby',chat:room.chat,
  players:room.members.map(({id,name,avatar,online,ready,hp,hand,shield,blocked,stats,eliminatedRound})=>({
    id,name,avatar,online,ready,hp,handCount:hand.length,shield,blocked,stats,eliminatedRound
  }))
});
export function publicGame(room:Room,now:number):PublicState {
  const game=room.game!;
  return {...publicRoom(room),round:game.round,turnId:game.turnId,actorId:game.actorId,
    turnDeadline:game.deadline,serverTime:now,parcels:game.parcels,logs:game.logs,
    winners:game.winners,draw:game.draw,ranking:game.ranking,event:game.event,ghostResult:game.ghostResult,
    ghostRanking:game.ended?game.ghostRanking():undefined};
}
export class Rooms {
  all=new Map<string,Room>();
  constructor(public now=Date.now,private random=Math.random) {}
  require(code:string) {
    const room=this.all.get(code);
    if(!room) throw new RuleError('找不到房間。伺服器可能已重新啟動，請重新建立或加入。');
    return room;
  }
  create() {
    if(this.all.size>=150) throw new RuleError('目前房間已滿，請稍後再試。');
    const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code:string;
    do {code=Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('');} while(this.all.has(code));
    const room:Room={code,hostId:'',settings:{...defaults},members:[],version:0,touched:this.now(),chat:[],chatId:0};
    this.all.set(code,room);
    return room;
  }
  join(room:Room,input:Input<'room:create'>) {
    if(room.game) throw new RuleError('遊戲已開始，只有原本的玩家可以重連。');
    if(room.members.length>=room.settings.maxPlayers) throw new RuleError('房間已滿。');
    const member:Member={
      id:randomUUID(),token:randomBytes(32).toString('hex'),name:input.name,avatar:input.avatar,
      ready:false,online:true,hp:room.settings.initialHp,hand:[],shield:false,blocked:false,stats:{dealt:0,taken:0,forwarded:0}
    };
    room.members.push(member);
    room.hostId ||= member.id;
    return member;
  }
  resume(room:Room,input:Input<'session:resume'>) {
    const member=room.members.find(x=>x.id===input.playerId && !x.departed);
    if(!member || !timingSafeEqual(Buffer.from(member.token,'hex'),Buffer.from(input.token,'hex'))) {
      throw new RuleError('連線憑證已失效，請重新加入房間。');
    }
    return member;
  }
  start(room:Room,member:Member) {
    this.host(room,member);
    this.lobby(room);
    if(room.members.length<2 || room.members.some(x=>!x.ready || !x.online)) throw new RuleError('至少兩人在線且全員準備後才能出發。');
    room.game=new Game(room.members,room.settings,this.random,this.now,room.version);
  }
  lobby(room:Room) {if(room.game) throw new RuleError('此操作限房間大廳使用。');}
  host(room:Room,member:Member) {if(room.hostId!==member.id) throw new RuleError('只有房主可以執行此操作。');}
  rematch(room:Room,member:Member) {
    this.host(room,member);
    if(!room.game?.ended) throw new RuleError('遊戲尚未結束。');
    clearTimeout(room.timer);
    room.game=undefined;
    room.members=room.members.filter(x=>!x.departed);
    for(const x of room.members) {
      x.ready=false;
      x.hp=room.settings.initialHp;
      x.hand=[];
      x.shield=x.blocked=false;
      x.stats={dealt:0,taken:0,forwarded:0};
      delete x.eliminatedRound;
    }
  }
  refreshHost(room:Room) {
    const host=room.members.find(x=>x.id===room.hostId);
    if(host?.online || (host?.offlineAt!==undefined && !host.departed && this.now()-host.offlineAt<60_000)) return;
    room.hostId=room.members.find(x=>x.online)?.id??'';
  }
  delete(room:Room) {
    clearTimeout(room.timer);
    this.all.delete(room.code);
  }
}
