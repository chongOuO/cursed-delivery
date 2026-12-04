import {describe,expect,it} from 'vitest';
import {defaults,type CardType,type TargetChoice} from '../packages/shared/src/index.js';
import {Game,seeded,type Fighter} from '../apps/server/src/domain/game.js';
import {Rooms} from '../apps/server/src/application/rooms.js';

function setup(initialHp=30) {
  let now=1000;
  const players:Fighter[]=['A','B','C','D'].map(id=>({id,name:id,avatar:'ghost',online:true,ready:true,hp:0,hand:[],blocked:false,shield:false,stats:{dealt:0,taken:0,forwarded:0}}));
  const game=new Game(players,{...defaults,initialHp},seeded(37),()=>now);
  const actor=game.player(game.actorId)!;
  const other=players.find(p=>p!==actor)!;
  game.parcels=[];
  const meta=()=>({actionId:`turn-${game.turnId}`,turnId:game.turnId,stateVersion:game.version});
  function use(type:CardType,choice:TargetChoice={}) {
    actor.hand.push({id:'special',type});
    game.act(actor.id,{...meta(),cardId:'special',...choice},game.version);
    expect(actor.hand.some(card=>card.id==='special')).toBe(false);
  }
  return {game,actor,other,players,meta,use,setNow:(value:number)=>{now=value;}};
}

describe('遊戲引擎',()=>{
  it('以固定座位順序完成整輪，只在輪末扣倒數，轉寄保留倒數',()=>{
    const {game,actor,other,players,meta}=setup();
    const parcel=game.addParcel(actor.id,'bomb');
    game.act(actor.id,{...meta(),packageId:parcel.id,targetId:other.id},game.version);
    expect(parcel.rounds).toBe(2);
    expect(parcel.history.at(-1)?.from).toBe(actor.id);
    const first=players.indexOf(actor);
    for(let i=1;i<players.length;i++) {
      expect(game.actorId).toBe(players[(first+i)%players.length].id);
      game.act(game.actorId!,meta(),game.version);
    }
    expect(game.round).toBe(2);
    expect(parcel.rounds).toBe(1);
    expect(game.actorId).toBe(actor.id);
  });
  it('限制病毒複製品數量並保留複製時倒數',()=>{
    const {game,actor,other,players}=setup();
    const parcel=game.addParcel(actor.id,'virus');
    parcel.rounds=2;
    game.move(parcel,other.id,'轉寄',true);
    game.move(parcel,actor.id,'轉寄',true);
    const clone=game.parcels.find(p=>p.clone)!;
    game.move(clone,players.find(p=>p!==actor&&p!==other)!.id,'轉寄',true);
    expect(game.parcels).toHaveLength(2);
    expect(clone.rounds).toBe(2);
  });
  it('限制 HP 範圍並消耗一層防護',()=>{
    const {game,actor}=setup();
    game.changeHp(actor,6);
    expect(actor.hp).toBe(30);
    actor.shield=true;
    game.changeHp(actor,-100);
    expect(actor.hp).toBe(30);
    expect(actor.shield).toBe(false);
    game.changeHp(actor,-100);
    expect(actor.hp).toBe(0);
  });
  it('自然結算先於事件，補充最後才執行',()=>{
    const {game,actor}=setup();
    game.round=3;
    const bomb=game.addParcel(actor.id,'bomb');
    bomb.rounds=1;
    game.settle();
    expect(game.logs.findIndex(x=>x.kind==='damage')).toBeLessThan(game.logs.findIndex(x=>x.kind==='event'));
    expect(game.parcels.some(p=>p.id===bomb.id)).toBe(false);
    expect(game.parcels.length).toBeGreaterThanOrEqual(game.alive().length);
    expect(game.parcels.every(p=>p.rounds>0)).toBe(true);
  });
  it('批次結算產生平手及清除淘汰玩家資料',()=>{
    const {game,players}=setup(5);
    for(const p of players) {
      p.blocked=true;
      game.addParcel(p.id,'bomb').rounds=1;
    }
    game.settle();
    expect(game.ended).toBe(true);
    expect(game.draw).toBe(true);
    expect(game.winners).toEqual([]);
    expect(game.parcels).toEqual([]);
    expect(players.every(p=>p.hp===0 && !p.hand.length && !p.blocked && p.eliminatedRound===1)).toBe(true);
  });
  it('第 20 輪依生命值排名，最高生命可並列',()=>{
    const {game,players}=setup();
    game.round=20;
    players[2].hp=10;
    players[3].hp=5;
    game.settle();
    expect(game.winners).toEqual(['A','B']);
    expect(game.ranking.map(row=>row.rank)).toEqual([1,1,3,4]);
  });
  it('超時及過期回合最多推進一次',()=>{
    const {game,meta,actor,setNow}=setup();
    const action=meta();
    expect(game.expire(action.turnId)).toBe(false);
    setNow(game.deadline);
    expect(()=>game.act(actor.id,action,game.version)).toThrow('已更新');
    expect(game.expire(action.turnId)).toBe(true);
    expect(game.expire(action.turnId)).toBe(false);
    expect(game.turnId).toBe(action.turnId+1);
  });
  it('洗回棄牌堆，手牌溢出進棄牌堆，兩堆俱空時略過',()=>{
    const {game,actor}=setup();
    game.deck=[];
    game.discard=[{id:'new',type:'heal'}];
    actor.hand=[];
    game.drawCards(actor,2);
    expect(actor.hand.map(c=>c.id)).toEqual(['new']);
    actor.hand=Array.from({length:8},(_,i)=>({id:`old${i}`,type:'heal'}));
    game.deck=[{id:'overflow',type:'heal'}];
    game.drawCards(actor,2);
    expect(actor.hand).toHaveLength(8);
    expect(game.discard.map(c=>c.id)).toEqual(['overflow']);
  });
  it('不合法卡牌不消耗手牌或回合，重送 actionId 不重複傷害',()=>{
    const {game,actor,other,meta}=setup();
    const bomb=game.addParcel(other.id,'bomb');
    actor.hand=[{id:'open',type:'open'}];
    const invalid={...meta(),cardId:'open',packageId:'missing'};
    expect(()=>game.act(actor.id,invalid,game.version)).toThrow('不合法');
    expect(actor.hand).toHaveLength(1);
    expect(game.turnId).toBe(invalid.turnId);
    const valid={...invalid,packageId:bomb.id};
    game.act(actor.id,valid,game.version);
    game.act(actor.id,valid,game.version);
    expect(other.hp).toBe(20);
    expect(actor.stats.dealt).toBe(10);
    expect(game.turnId).toBe(valid.turnId+1);
  });
  it('掛鬼自然持續傷害，強制拆封只發動一次',()=>{
    const {game,actor,other,use}=setup();
    const haunted=game.addParcel(other.id,'haunted');
    game.settle();
    expect(other.hp).toBe(27);
    expect(haunted.rounds).toBe(2);
    use('open',{packageId:haunted.id});
    expect(other.hp).toBe(24);
    expect(game.parcels).not.toContain(haunted);
    expect(actor.stats.dealt).toBe(3);
  });
  it('娃娃只棄兩張手牌，劇毒與病毒會造成不同傷害',()=>{
    const {game,actor,other}=setup();
    const before=actor.hand.length;
    for (const type of ['doll','poison','virus'] as const) game.addParcel(type==='doll'?actor.id:other.id,type).rounds=1;
    game.settle();
    expect(actor.hand).toHaveLength(before-2);
    expect(other.hp).toBe(14);
  });
  it('薛丁格兩種分支可重現',()=>{
    const {players}=setup();
    const heals=new Game(players,{...defaults},()=>0.2);
    const p=players[0];
    heals.parcels=[];
    p.hp=20;
    heals.addParcel(p.id,'quantum').rounds=1;
    heals.settle();
    expect(p.hp).toBe(28);
    const hurts=new Game(players,{...defaults},()=>0.8);
    hurts.parcels=[];
    hurts.addParcel(p.id,'quantum').rounds=1;
    hurts.settle();
    expect(p.hp).toBe(22);
  });
  it('物流卡可退貨、改址和交換，不重置倒數',()=>{
    const first=setup();
    const returned=first.game.addParcel(first.other.id,'bomb');
    first.game.move(returned,first.actor.id,'收件');
    first.use('return',{packageId:returned.id});
    expect(returned.owner).toBe(first.other.id);
    const next=setup();
    const redirected=next.game.addParcel(next.actor.id,'bomb');
    redirected.rounds=1;
    next.use('redirect',{packageId:redirected.id});
    expect(redirected.owner).not.toBe(next.actor.id);
    expect(redirected.rounds).toBe(1);
    const exchange=setup();
    const own=exchange.game.addParcel(exchange.actor.id,'bomb');
    const foreign=exchange.game.addParcel(exchange.other.id,'doll');
    exchange.use('swap',{packageId:own.id,otherPackageId:foreign.id,targetId:exchange.other.id});
    expect([own.owner,foreign.owner]).toEqual([exchange.other.id,exchange.actor.id]);
  });
  it('轉寄限制涵蓋物流卡，回合結束即清除，系統崩潰仍可使用',()=>{
    const {game,actor,other,use}=setup();
    actor.blocked=true;
    const parcel=game.addParcel(actor.id,'bomb');
    game.addParcel(other.id,'doll');
    expect(game.choices(actor,'swap').choices).toEqual([]);
    expect(game.choices(actor,'redirect').choices).toEqual([]);
    expect(game.choices(actor,'return').choices).toEqual([]);
    expect(game.privateState(actor.id,0).transfers).toEqual([]);
    use('crash');
    expect(actor.blocked).toBe(false);
    expect(parcel.rounds).toBe(2);
  });
  it('防禦、延遲、急件和封鎖卡效果',()=>{
    const shield=setup();shield.use('shield');expect(shield.actor.shield).toBe(true);
    const heal=setup();heal.actor.hp=20;heal.use('heal');expect(heal.actor.hp).toBe(26);
    const destroy=setup();const removed=destroy.game.addParcel(destroy.actor.id);destroy.use('destroy',{packageId:removed.id});expect(destroy.game.parcels).toHaveLength(0);
    const delay=setup();const late=delay.game.addParcel(delay.other.id);late.rounds=4;delay.use('delay',{packageId:late.id});expect(late.rounds).toBe(5);
    const express=setup();const bomb=express.game.addParcel(express.other.id,'bomb');bomb.rounds=1;express.use('expedite',{packageId:bomb.id});expect(express.other.hp).toBe(20);
    const glue=setup();glue.use('glue',{targetId:glue.other.id});expect(glue.other.blocked).toBe(true);
    const strike=setup();strike.use('strike');expect(strike.players.filter(p=>p!==strike.actor).every(p=>p.blocked)).toBe(true);
  });
  it('事件依快照加速、發件、治療、抽牌、退貨和重新分配',()=>{
    const {game,players,actor,other}=setup();
    game.runEvent(0);expect(game.parcels).toHaveLength(4);
    const counters=game.parcels.map(p=>p.rounds);
    game.runEvent(1);expect(game.parcels.map(p=>p.rounds)).toEqual(counters);
    game.runEvent(2);expect(players.every(p=>p.hand.length>=7)).toBe(true);
    const bomb=game.addParcel(actor.id,'bomb');bomb.rounds=1;
    game.runEvent(3);expect(game.parcels).not.toContain(bomb);
    const hp=actor.hp;game.runEvent(4);expect(actor.hp).toBe(Math.min(30,hp+5));
    for(const p of players) p.hp=p===actor?30:20;
    game.runEvent(5);expect(game.parcels.at(-1)?.owner).toBe(actor.id);
    const returned=game.addParcel(other.id,'doll');game.move(returned,actor.id,'轉寄');
    game.runEvent(6);expect(returned.owner).toBe(other.id);
  });
});
describe('房間',()=>{
  it('唯一代碼、獨立玩家身分、座位上限及逾時換房主',()=>{
    let now=0;
    const rooms=new Rooms(()=>now);
    const room=rooms.create();
    expect(room.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(rooms.create().code).not.toBe(room.code);
    room.settings.maxPlayers=2;
    const player=rooms.join(room,{name:'主辦',avatar:'ghost'});
    const guest=rooms.join(room,{name:'訪客',avatar:'cat'});
    expect(player.id).not.toBe(guest.id);
    expect(player.token).toMatch(/^[0-9a-f]{64}$/);
    expect(()=>rooms.join(room,{name:'滿員',avatar:'bat'})).toThrow('已滿');
    expect(()=>rooms.start(room,guest)).toThrow('房主');
    player.online=false;player.offlineAt=now;
    now=59_999;rooms.refreshHost(room);expect(room.hostId).toBe(player.id);
    now=60_000;rooms.refreshHost(room);expect(room.hostId).toBe(guest.id);
  });
});

describe('幽靈預測',()=>{
  function enterObservation() {
    const setupGame=setup();
    const {game,other}=setupGame;
    other.hp=5;
    game.addParcel(other.id,'bomb').rounds=1;
    expect(()=>game.predict(other,{matchId:0,round:1,answer:true})).toThrow('只有淘汰後');
    game.settle();
    expect(other.eliminatedRound).toBe(1);
    expect(game.round).toBe(2);
    expect(game.privateState(other.id,0).ghost?.lastPoints).toBeUndefined();
    return setupGame;
  }
  it('鎖定答案、防止重複計分、拒絕舊輪次和同輪淘汰玩家',()=>{
    const {game,actor,other,players}=enterObservation();
    const justEliminated=players.find(p=>p!==actor&&p!==other)!;
    justEliminated.hp=0;
    justEliminated.eliminatedRound=game.round;
    const choice={matchId:0,round:2,answer:true};
    expect(()=>game.predict(justEliminated,choice)).toThrow('下一輪');
    expect(()=>game.predict(other,{...choice,matchId:1})).toThrow('已截止');
    game.predict(other,choice);
    game.predict(other,choice);
    expect(()=>game.predict(other,{...choice,answer:false})).toThrow('已鎖定');
    game.parcels=[];
    game.addParcel(actor.id,'bomb').rounds=1;
    game.settle();
    expect(game.ghostResult).toEqual({round:2,damaged:true});
    expect(game.privateState(other.id,0).ghost).toMatchObject({points:1,lastPoints:1});
    expect(game.privateState(justEliminated.id,0).ghost?.lastPoints).toBeUndefined();
    expect(()=>game.predict(other,choice)).toThrow('已截止');
  });
  it('防護完全抵擋、卡牌傷害和物流事件均不算自然扣血',()=>{
    const {game,actor,other}=enterObservation();
    game.round=3;
    game.predict(other,{matchId:0,round:3,answer:false});
    game.changeHp(actor,-2);
    actor.shield=true;
    game.parcels=[];
    game.addParcel(actor.id,'bomb').rounds=1;
    const eventParcel=game.addParcel(actor.id,'poison');
    eventParcel.rounds=2;
    // Force the extra-delivery event in this fixture.
    const event=game.runEvent.bind(game);
    game.runEvent=()=>event(3);
    game.settle();
    expect(actor.hp).toBe(16);
    expect(game.ghostResult).toEqual({round:3,damaged:false});
    expect(game.ghostRanking()).toEqual([{playerId:other.id,points:1}]);
  });
  it('若行動直接結束對局，最後一輪在產生正式排名前結算為未發生自然扣血',()=>{
    const {game,actor,other,players,use}=enterObservation();
    game.predict(other,{matchId:0,round:2,answer:false});
    const candidates=players.filter(p=>p!==actor&&p!==other);
    const [target,out]=candidates;
    game.changeHp(out,-30);
    target.hp=5;
    const bomb=game.addParcel(target.id,'bomb');
    use('open',{packageId:bomb.id});
    expect(game.ended).toBe(true);
    expect(game.winners).toEqual([actor.id]);
    expect(game.ghostResult).toEqual({round:2,damaged:false});
    expect(game.ghostRanking()).toEqual([{playerId:other.id,points:1}]);
  });
  it('最後一個行動回合逾時即停止收件',()=>{
    const {game,other,meta,setNow}=enterObservation();
    // Refresh the acting player and deadline by advancing through the round naturally.
    while(game.round===2 && game.alive().some(p=>p.id!==game.actorId && !game.logs.some(
      log=>log.round===2&&log.kind==='action'&&log.playerId===p.id
    ))) game.act(game.actorId!,meta(),game.version);
    expect(game.round).toBe(2);
    setNow(game.deadline);
    expect(()=>game.predict(other,{matchId:0,round:2,answer:true})).toThrow('已截止');
  });
});
