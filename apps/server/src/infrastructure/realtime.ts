import type {Server as HttpServer} from 'node:http';
import {Server,type Socket} from 'socket.io';
import {inputs,type Ack,type ClientEvents,type Input,type ServerEvents} from '../../../../packages/shared/src/index.js';
import {publicGame,publicRoom,Rooms,type Member,type Room} from '../application/rooms.js';
import {RuleError} from '../domain/game.js';

interface Connection {room?:string;member?:string;chatAt?:number;window?:{start:number;count:number}}
type Client=Socket<ClientEvents,ServerEvents,Record<string,never>,Connection>;
type Event=keyof ClientEvents;
export function realtime(http:HttpServer,rooms=new Rooms()) {
  const io=new Server<ClientEvents,ServerEvents,Record<string,never>,Connection>(http,{maxHttpBufferSize:8192});
  const limits=new Map<string,{start:number;count:number}>();
  const session=(room:Room,member:Member)=>({code:room.code,playerId:member.id,token:member.token});
  function send(socket:Client,room:Room,member:Member) {
    socket.emit('room:state',publicRoom(room));
    if(room.game) {
      socket.emit('game:publicState',publicGame(room,rooms.now()));
      socket.emit('game:privateState',room.game.privateState(member.id,room.version));
    }
  }
  function publish(room:Room) {
    io.to(room.code).emit('room:state',publicRoom(room));
    if(!room.game) return;
    io.to(room.code).emit('game:publicState',publicGame(room,rooms.now()));
    for(const member of room.members) {
      if(member.socketId) io.sockets.sockets.get(member.socketId)?.emit('game:privateState',room.game.privateState(member.id,room.version));
    }
  }
  function update(room:Room) {room.version++;room.touched=rooms.now();publish(room);}
  function mutateGame(room:Room,run:()=>void) {
    const game=room.game!;
    const oldTurn=game.turnId;
    const oldEnd=game.ended;
    const oldEvent=game.event?.id;
    const lastLog=game.logs.at(-1)?.id??0;
    run();
    update(room);
    for(const log of game.logs.filter(x=>x.id>lastLog)) {
      if(log.kind==='elimination') io.to(room.code).emit('game:playerEliminated',log);
      else if(log.kind==='action'||log.kind==='parcel'||log.kind==='damage') io.to(room.code).emit('game:actionResolved',log);
    }
    if(game.event && game.event.id!==oldEvent) io.to(room.code).emit('game:eventTriggered',game.event);
    if(game.ended && !oldEnd) io.to(room.code).emit('game:ended',publicGame(room,rooms.now()));
    else if(game.turnId!==oldTurn) io.to(room.code).emit('game:turnChanged',publicGame(room,rooms.now()));
    schedule(room);
  }
  function schedule(room:Room) {
    clearTimeout(room.timer);
    const game=room.game;
    if(!game || game.ended) return;
    const turn=game.turnId;
    room.timer=setTimeout(()=>{
      if(rooms.all.get(room.code)!==room || room.game!==game || game.turnId!==turn || game.ended) return;
      if(rooms.now()<game.deadline) {schedule(room);return;}
      mutateGame(room,()=>{game.expire(turn);});
    },Math.max(1,game.deadline-rooms.now()));
    room.timer.unref();
  }
  function closeRoom(room:Room,reason:string) {
    io.to(room.code).emit('room:closed',reason);
    for(const player of room.members) {
      const socket=player.socketId?io.sockets.sockets.get(player.socketId):undefined;
      if(socket) {socket.data.room=undefined;socket.data.member=undefined;void socket.leave(room.code);}
    }
    rooms.delete(room);
  }
  function bind(socket:Client,room:Room,member:Member) {
    const old=member.socketId?io.sockets.sockets.get(member.socketId):undefined;
    if(old && old!==socket) {
      old.data.room=old.data.member=undefined;
      void old.leave(room.code);
      old.emit('room:closed','這個座位已在另一個分頁恢復。');
      old.disconnect(true);
    }
    rooms.refreshHost(room);
    member.socketId=socket.id;
    member.online=true;
    delete member.offlineAt;
    socket.data.room=room.code;
    socket.data.member=member.id;
    void socket.join(room.code);
    rooms.refreshHost(room);
    update(room);
  }
  function memberOf(socket:Client) {
    const room=socket.data.room?rooms.require(socket.data.room):undefined;
    const member=room?.members.find(x=>x.id===socket.data.member && x.socketId===socket.id);
    if(!room || !member) throw new RuleError('請先加入或恢復房間。');
    return {room,member};
  }
  function depart(socket:Client,explicit:boolean) {
    if(!socket.data.room) return;
    const {room,member}=memberOf(socket);
    socket.data.room=socket.data.member=undefined;
    void socket.leave(room.code);
    member.online=false;
    member.socketId=undefined;
    member.offlineAt=rooms.now();
    if(explicit) {
      member.departed=true;
      if(!room.game) room.members=room.members.filter(x=>x!==member);
    }
    if(!room.members.length || room.members.every(x=>x.departed)) {closeRoom(room,'房間已關閉。');return;}
    rooms.refreshHost(room);
    update(room);
  }
  function rate(socket:Client,event:Event) {
    const now=rooms.now();
    let bucket=socket.data.window;
    if(!bucket || now-bucket.start>=1000) socket.data.window=bucket={start:now,count:0};
    if(++bucket.count>35) throw new RuleError('操作太頻繁，請稍後再試。');
    if(event==='room:create' || event==='room:join' || event==='session:resume') {
      const key=socket.handshake.address;
      let limit=limits.get(key);
      if(!limit || now-limit.start>=60_000) {
        if(limits.size>=4000 && !limits.has(key)) throw new RuleError('目前連線繁忙，請稍後再試。');
        limits.set(key,limit={start:now,count:0});
      }
      if(++limit.count>60) throw new RuleError('連線請求過多，請稍後再試。');
    }
  }
  io.on('connection',socket=>{
    function on<K extends Event>(key:K,handler:(payload:Input<K>)=>Ack) {
      const listener=(payload:unknown,ack?: (result:Ack)=>void)=>{
        if(typeof ack!=='function') return;
        try {
          rate(socket,key);
          const validated=inputs[key].safeParse(payload);
          if(!validated.success) throw new RuleError('輸入格式錯誤或超過長度限制。');
          ack(handler(validated.data as Input<K>));
        } catch(error) {
          const message=error instanceof RuleError?error.message:'伺服器暫時無法完成操作。';
          if(!(error instanceof RuleError)) console.error('Unexpected room operation failure',key);
          ack({ok:false,error:message});
        }
      };
      socket.on(key,listener as Parameters<typeof socket.on<K>>[1]);
    }
    const ok=(room?:Room):Ack=>({ok:true,stateVersion:room?.version??0});
    const unbound=()=>{if(socket.data.room) throw new RuleError('請先離開目前房間。');};
    on('room:create',data=>{
      unbound();
      const room=rooms.create();
      const member=rooms.join(room,data);
      bind(socket,room,member);
      return {ok:true,session:session(room,member),stateVersion:room.version};
    });
    on('room:join',data=>{
      unbound();
      const room=rooms.require(data.code),member=rooms.join(room,data);
      bind(socket,room,member);
      return {ok:true,session:session(room,member),stateVersion:room.version};
    });
    on('session:resume',data=>{
      if(socket.data.room && (socket.data.room!==data.code || socket.data.member!==data.playerId)) unbound();
      const room=rooms.require(data.code),member=rooms.resume(room,data);
      bind(socket,room,member);
      return {ok:true,session:session(room,member),stateVersion:room.version};
    });
    on('room:leave',()=>{depart(socket,true);return ok();});
    on('room:ready',data=>{
      const {room,member}=memberOf(socket);
      rooms.lobby(room);
      member.ready=data.ready;
      update(room);
      return ok(room);
    });
    on('room:updateSettings',data=>{
      const {room,member}=memberOf(socket);
      rooms.host(room,member);
      rooms.lobby(room);
      if(data.maxPlayers<room.members.length) throw new RuleError('上限不可少於目前人數。');
      room.settings=data;
      for(const player of room.members) player.hp=data.initialHp;
      update(room);
      return ok(room);
    });
    on('room:start',()=>{
      const {room,member}=memberOf(socket);
      rooms.start(room,member);
      update(room);
      io.to(room.code).emit('game:started',publicGame(room,rooms.now()));
      io.to(room.code).emit('game:turnChanged',publicGame(room,rooms.now()));
      schedule(room);
      return ok(room);
    });
    on('game:rematch',()=>{
      const {room,member}=memberOf(socket);
      rooms.rematch(room,member);
      update(room);
      return ok(room);
    });
    on('game:predict',data=>{
      const {room,member}=memberOf(socket);
      if(!room.game) throw new RuleError('遊戲尚未開始。');
      room.game.predict(member,data);
      socket.emit('game:privateState',room.game.privateState(member.id,room.version));
      return ok(room);
    });
    on('game:requestState',()=>{
      const {room,member}=memberOf(socket);
      send(socket,room,member);
      return ok(room);
    });
    for(const key of ['game:playCard','game:skipTurn','game:transferPackage'] as const) {
      on(key,data=>{
        const {room,member}=memberOf(socket);
        const game=room.game;
        if(!game) throw new RuleError('遊戲尚未開始。');
        if(game.duplicate(member.id,data.actionId)) return ok(room);
        if(!game.ended && rooms.now()>=game.deadline) mutateGame(room,()=>{game.expire(game.turnId);});
        mutateGame(room,()=>game.act(member.id,data,room.version));
        return ok(room);
      });
    }
    on('chat:send',data=>{
      const {room,member}=memberOf(socket);
      const now=rooms.now();
      if(socket.data.chatAt!==undefined && now-socket.data.chatAt<1200) throw new RuleError('聊天訊息發送得太快。');
      socket.data.chatAt=now;
      const message={id:++room.chatId,name:member.name,text:data.text,time:now};
      room.chat.push(message);
      if(room.chat.length>60) room.chat.shift();
      room.touched=now;
      io.to(room.code).emit('chat:message',message);
      return ok(room);
    });
    socket.on('disconnect',()=>depart(socket,false));
  });
  const sweep=setInterval(()=>{
    const now=rooms.now();
    for(const [key,limit] of limits) if(now-limit.start>=60_000) limits.delete(key);
    for(const room of rooms.all.values()) {
      if((room.members.every(x=>!x.online) && room.members.every(x=>now-(x.offlineAt??0)>=600_000)) ||
          ((!room.game || room.game.ended) && now-room.touched>=45*60_000)) {
        closeRoom(room,'房間長時間沒有活動，已自動關閉。');
        continue;
      }
      const oldHost=room.hostId;
      const oldCount=room.members.length;
      if(!room.game) room.members=room.members.filter(x=>x.online || now-(x.offlineAt??now)<60_000 || room.members.every(p=>!p.online));
      rooms.refreshHost(room);
      if(oldHost!==room.hostId || oldCount!==room.members.length) update(room);
    }
  },5000);
  sweep.unref();
  return {io,rooms,close:async()=>{
    clearInterval(sweep);
    for(const room of rooms.all.values()) clearTimeout(room.timer);
    await io.close();
  }};
}
