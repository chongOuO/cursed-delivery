import {afterEach,expect,it} from 'vitest';
import {io,type Socket} from 'socket.io-client';
import {createApp} from '../apps/server/src/index.js';
import {Rooms} from '../apps/server/src/application/rooms.js';
import {seeded} from '../apps/server/src/domain/game.js';
import {defaults,type Ack,type ClientEvents,type Input,type PrivateState,type PublicState,type RoomState,type ServerEvents,type Session} from '../packages/shared/src/index.js';

type Client=Socket<ServerEvents,ClientEvents>;
type View={room?:RoomState;game?:PublicState;privateState?:PrivateState;events:number};
let app:ReturnType<typeof createApp>|undefined;
const clients:Client[]=[];
afterEach(async()=>{
  for(const socket of clients.splice(0)) socket.disconnect();
  await app?.close();
  app=undefined;
});
const until=async(check:()=>boolean)=>{
  await expect.poll(check,{timeout:3000,interval:10}).toBe(true);
};
const send=<K extends keyof ClientEvents>(s:Client,event:K,data:Input<K>)=>new Promise<Ack>((resolve,reject)=>{
  const emit=s.timeout(2500).emit as unknown as (event:K,data:Input<K>,ack:(err:unknown,result:Ack)=>void)=>void;
  emit.call(s,event,data,(err,result)=>err?reject(err):resolve(result));
});
function auth(result:Ack):Session {
  if(!result.ok || !result.session) throw new Error(result.ok?'Missing session':result.error);
  return result.session;
}
function connections(server:ReturnType<typeof createApp>) {
  const address=server.http.address();
  if(!address || typeof address==='string') throw new Error('Missing port');
  const base=`http://127.0.0.1:${address.port}`;
  return async function connect() {
    const socket:Client=io(base,{transports:['websocket'],forceNew:true});
    clients.push(socket);
    const view:View={events:0};
    socket.on('room:state',state=>view.room=state);
    socket.on('game:publicState',state=>view.game=state);
    socket.on('game:privateState',state=>{view.privateState=state;view.events++;});
    await new Promise<void>((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);});
    return {socket,view};
  }
}
it('四人同步、手牌隔離、斷線恢復、逾時競爭、同時死亡和重開',async()=>{
  let now=1000;
  const rooms=new Rooms(()=>now,seeded(128));
  app=createApp(rooms);
  await new Promise<void>(resolve=>app!.http.listen(0,'127.0.0.1',resolve));
  const connect=connections(app);
  const players=await Promise.all(Array.from({length:4},()=>connect()));
  const host=auth(await send(players[0].socket,'room:create',{name:'甲',avatar:'ghost'}));
  const sessions=[host,...await Promise.all(players.slice(1).map(async({socket},i)=>auth(await send(socket,'room:join',{code:host.code,name:`隊員${i+1}`,avatar:'cat'}))))];
  await until(()=>players.every(({view})=>view.room?.players.length===4));
  expect(new Set(sessions.map(s=>s.playerId)).size).toBe(4);
  expect((await send(players[1].socket,'room:start',{})).ok).toBe(false);
  expect((await send(players[0].socket,'room:updateSettings',{...defaults,turnSeconds:5})).ok).toBe(true);
  for(const {socket} of players) expect((await send(socket,'room:ready',{ready:true})).ok).toBe(true);
  expect((await send(players[0].socket,'room:start',{})).ok).toBe(true);
  await until(()=>players.every(({view})=>!!view.privateState));
  expect(players.map(({view},i)=>view.privateState!.playerId===sessions[i].playerId)).toEqual([true,true,true,true]);
  const syncVersion=players[0].view.game!.stateVersion;
  expect(players.every(({view},i)=>view.game!.stateVersion===syncVersion&&view.privateState!.playerId===sessions[i].playerId)).toBe(true);
  for(const {view} of players) {
    const publicJson=JSON.stringify(view.game);
    for(const s of sessions) expect(publicJson).not.toContain(s.token);
    expect(view.game!.players.every(p=>!('hand' in p))).toBe(true);
    for(const {view:other} of players) {
      if(other===view) continue;
      expect(view.privateState!.hand.some(card=>other.privateState!.hand.some(c=>c.id===card.id))).toBe(false);
    }
  }
  const outsider=await connect();
  expect((await send(outsider.socket,'room:join',{code:host.code,name:'陌生人',avatar:'cat'})).ok).toBe(false);
  expect((await send(outsider.socket,'session:resume',{...sessions[2],token:'0'.repeat(64)})).ok).toBe(false);
  expect(outsider.view.events).toBe(0);
  const originalHand=players[2].view.privateState!.hand;
  players[2].socket.disconnect();
  await until(()=>players[0].view.room?.players.find(p=>p.id===sessions[2].playerId)?.online===false);
  const restored=await connect();
  expect(auth(await send(restored.socket,'session:resume',sessions[2])).playerId).toBe(sessions[2].playerId);
  expect(restored.view.privateState?.hand).toEqual(originalHand);
  players[2]=restored;
  const replacement=await connect();
  expect((await send(replacement.socket,'session:resume',sessions[2])).ok).toBe(true);
  await until(()=>!restored.socket.connected);
  players[2]=replacement;

  const room=rooms.require(host.code);
  const game=room.game!;
  const currentIndex=sessions.findIndex(s=>s.playerId===game.actorId);
  const turnId=game.turnId;
  const stateVersion=room.version;
  const simultaneous={actionId:'expired',turnId,stateVersion};
  now=game.deadline;
  const results=await Promise.all([send(players[currentIndex].socket,'game:skipTurn',simultaneous),send(players[currentIndex].socket,'game:skipTurn',simultaneous)]);
  expect(results.every(r=>!r.ok)).toBe(true);
  expect(game.turnId).toBe(turnId+1);

  // Deterministic fixture for an otherwise rare simultaneous elimination.
  game.parcels=[];
  for(const p of game.alive()) {p.hp=1;game.addParcel(p.id,'bomb').rounds=1;}
  const active=sessions.findIndex(s=>s.playerId===game.actorId);
  expect((await send(players[(active+1)%4].socket,'game:skipTurn',{actionId:'wrong-player',turnId:game.turnId,stateVersion:room.version})).ok).toBe(false);
  while(!game.ended) {
    const i=sessions.findIndex(s=>s.playerId===game.actorId);
    const payload={actionId:`skip-${game.turnId}`,turnId:game.turnId,stateVersion:room.version};
    expect((await send(players[i].socket,'game:skipTurn',payload)).ok).toBe(true);
    expect((await send(players[i].socket,'game:skipTurn',payload)).ok).toBe(true);
  }
  await until(()=>players.every(({view})=>view.game?.draw===true&&view.game.players.every(p=>p.hp===0)));
  expect((await send(players[1].socket,'game:rematch',{})).ok).toBe(false);
  expect((await send(players[0].socket,'game:rematch',{})).ok).toBe(true);
  await until(()=>players.every(({view})=>view.room?.phase==='lobby'&&view.room.players.every(p=>!p.ready)));
});

it('幽靈提交只回傳本人、可重連、末輪揭曉後重開會清除預測資料',async()=>{
  const rooms=new Rooms(Date.now,seeded(128));
  app=createApp(rooms);
  await new Promise<void>(resolve=>app!.http.listen(0,'127.0.0.1',resolve));
  const connect=connections(app);
  const players=await Promise.all(Array.from({length:4},()=>connect()));
  const host=auth(await send(players[0].socket,'room:create',{name:'主持',avatar:'ghost'}));
  const sessions=[host];
  for(const [i,player] of players.entries()) {
    if(i>0) sessions.push(auth(await send(player.socket,'room:join',{code:host.code,name:`玩家${i}`,avatar:'cat'})));
    await send(player.socket,'room:ready',{ready:true});
  }
  expect((await send(players[0].socket,'room:start',{})).ok).toBe(true);
  const room=rooms.require(host.code);
  const game=room.game!;
  const skip=()=>send(players[sessions.findIndex(s=>s.playerId===game.actorId)].socket,'game:skipTurn',
    {actionId:`ghost-skip-${game.turnId}`,turnId:game.turnId,stateVersion:room.version});
  const requestId=room.version-1;
  const prediction=(round:number,answer:boolean)=>({matchId:requestId,round,answer});
  expect(await send(players[3].socket,'game:predict',prediction(1,true))).toMatchObject({ok:false,error:expect.stringContaining('淘汰')});
  game.parcels=[];
  for(const session of sessions.slice(2)) {
    game.player(session.playerId)!.hp=1;
    game.addParcel(session.playerId,'bomb').rounds=1;
  }
  while(game.round===1) expect((await skip()).ok).toBe(true);
  await until(()=>players[2].view.privateState?.ghost?.open===true&&players[3].view.privateState?.ghost?.open===true);
  const payload={matchId:players[2].view.privateState!.ghost!.matchId,round:2,answer:true};
  const version=room.version;
  const otherPrivateEvents=players[3].view.events;
  expect(await send(players[2].socket,'game:predict',{...payload,round:1})).toMatchObject({ok:false,error:expect.stringContaining('截止')});
  expect((await send(players[2].socket,'game:predict',payload)).ok).toBe(true);
  expect((await send(players[2].socket,'game:predict',payload)).ok).toBe(true);
  expect(await send(players[2].socket,'game:predict',{...payload,answer:false})).toMatchObject({ok:false,error:expect.stringContaining('鎖定')});
  expect(room.version).toBe(version);
  expect(players[3].view.events).toBe(otherPrivateEvents);
  expect(players[3].view.privateState?.ghost?.answer).toBeUndefined();
  expect(players[0].view.game?.ghostRanking).toBeUndefined();
  expect(JSON.stringify(players[0].view.game)).not.toContain('"answer"');
  players[2].socket.disconnect();
  const restored=await connect();
  expect((await send(restored.socket,'session:resume',sessions[2])).ok).toBe(true);
  players[2]=restored;
  expect(restored.view.privateState?.ghost).toMatchObject({answer:true,round:2,points:0});
  expect((await send(players[3].socket,'game:predict',{...payload,answer:true})).ok).toBe(true);
  game.parcels=[];
  for(const p of game.alive()) {
    p.hp=1;
    game.addParcel(p.id,'bomb').rounds=1;
  }
  while(!game.ended) expect((await skip()).ok).toBe(true);
  await until(()=>players.every(p=>p.view.game?.phase==='ended'));
  expect(restored.view.game?.ghostResult).toEqual({round:2,damaged:true});
  expect(restored.view.game?.ghostRanking).toEqual(sessions.slice(2).map(session=>({playerId:session.playerId,points:1})));
  expect(restored.view.privateState?.ghost).toMatchObject({points:1,lastPoints:1});
  expect((await send(players[0].socket,'game:rematch',{})).ok).toBe(true);
  for(const player of players) await send(player.socket,'room:ready',{ready:true});
  expect((await send(players[0].socket,'room:start',{})).ok).toBe(true);
  await until(()=>players.every(p=>p.view.game?.round===1&&p.view.game.phase==='playing'));
  expect(restored.view.game?.ghostResult).toBeUndefined();
  expect(restored.view.privateState?.ghost).toBeUndefined();
  expect(await send(restored.socket,'game:predict',{...payload,round:1})).toMatchObject({ok:false,error:expect.stringContaining('已更新')});
});
