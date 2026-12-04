import {cardDefs,eventDefs,packageDefs,type Card,type CardType,type Input,type GhostResult,type GhostPrediction,type Log,type PackageType,type Parcel,type PrivateState,type PublicPlayer,type PublicState,type Settings,type TargetChoice} from '../../../../packages/shared/src/index.js';

export type Fighter = Omit<PublicPlayer,'handCount'> & {hand:Card[]};
export type Action = Input<'game:playCard'> | Input<'game:transferPackage'> | Input<'game:skipTurn'>;
export class RuleError extends Error {}

export function seeded(seed:number) {
  return () => {
    seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const transfers = new Set<CardType>(['return','redirect','swap']);

export class Game {
  round = 1;
  turnId = 0;
  deadline = 0;
  actorId?:string;
  version = 0;
  ended = false;
  draw = false;
  winners:string[] = [];
  ranking:PublicState['ranking'] = [];
  event?:PublicState['event'];
  parcels:Parcel[] = [];
  logs:Log[] = [];
  deck:Card[] = [];
  discard:Card[] = [];
  ghostResult?:GhostResult;
  private predictions=new Map<string,Map<number,boolean>>();
  private ghostScores=new Map<string,number>();
  private sequence = 0;
  private order:string[] = [];
  private acted = new Set<string>();
  private accepted = new Map<string,Set<string>>();

  constructor(public players:Fighter[],public settings:Settings, private rng = Math.random, private now = Date.now,private matchId=0) {
    for(const def of Object.values(cardDefs)) {
      for(let i=0;i<def.weight*3;i++) this.deck.push({id:this.id('c'),type:def.cardType});
    }
    this.shuffle(this.deck);
    for(const p of players) {
      p.hp=settings.initialHp;
      p.hand=[];
      p.shield=false;
      p.blocked=false;
      p.stats={dealt:0,taken:0,forwarded:0};
      delete p.eliminatedRound;
      this.drawCards(p,5);
      this.addParcel(p.id);
    }
    const first=Math.floor(rng()*players.length);
    this.order=players.slice(first).concat(players.slice(0,first)).map(p=>p.id);
    this.advance();
  }

  private id(prefix:string) {return prefix + ++this.sequence;}
  private pick<T>(values:readonly T[]):T {return values[Math.floor(this.rng()*values.length)];}
  private shuffle<T>(values:T[]) {
    for(let i=values.length-1;i>0;i--) {
      const j=Math.floor(this.rng()*(i+1));
      [values[i],values[j]]=[values[j],values[i]];
    }
  }
  player(id?:string) {return this.players.find(p=>p.id===id);}
  alive() {return this.players.filter(p=>p.hp>0 && p.eliminatedRound===undefined);}
  private log(kind:Log['kind'],text:string,extra:Partial<Log>={}) {
    this.logs.push({id:++this.sequence,round:this.round,kind,text,...extra});
    if(this.logs.length>160) this.logs.shift();
  }
  drawCards(p:Fighter,count:number) {
    const overflow:Card[]=[];
    for(let i=0;i<count;i++) {
      if(!this.deck.length) {
        this.deck=this.discard.splice(0);
        this.shuffle(this.deck);
      }
      const next=this.deck.pop();
      if(!next) break;
      (p.hand.length<8?p.hand:overflow).push(next);
    }
    this.discard.push(...overflow);
  }
  addParcel(owner:string,type=this.pick(Object.keys(packageDefs) as PackageType[])) {
    const def=packageDefs[type];
    const parcel:Parcel={id:this.id('p'),type,owner,rounds:def.rounds,damage:def.damage,createdRound:this.round,clone:false,copied:false,history:[{to:owner,round:this.round,reason:'收件'}]};
    this.parcels.push(parcel);
    return parcel;
  }
  private remove(parcel:Parcel) {this.parcels=this.parcels.filter(p=>p!==parcel);}
  private previous(parcel:Parcel) {
    return this.alive().find(p=>p.id===parcel.previous && p.id!==parcel.owner);
  }
  move(parcel:Parcel,to:string,reason:string,copy=false) {
    const from=parcel.owner;
    if(from===to) {
      if(reason==='重新分配') parcel.history.push({from,to,round:this.round,reason:'重新分配（原地址）'});
      return;
    }
    if(copy && parcel.type==='virus' && !parcel.clone && !parcel.copied && !this.parcels.some(p=>p.owner===from && p.type==='virus' && p.clone)) {
      parcel.copied=true;
      const duplicate=this.addParcel(from,'virus');
      duplicate.clone=true;
      duplicate.rounds=parcel.rounds;
      duplicate.history[0].reason='病毒複製';
      this.log('parcel',`${this.player(from)?.name} 留下病毒複製品。`);
    }
    parcel.owner=to;
    parcel.previous=from;
    parcel.history.push({from,to,round:this.round,reason});
    this.player(from)!.stats.forwarded++;
    this.log('parcel',`${this.player(from)?.name} → ${this.player(to)?.name} · ${packageDefs[parcel.type].name}（${reason}）`,{playerId:from,targetId:to,parcelType:parcel.type});
  }
  private redistribute() {
    const ids=this.alive().map(p=>p.id);
    if(!ids.length) return;
    for(const parcel of [...this.parcels]) this.move(parcel,this.pick(ids),'重新分配');
  }
  changeHp(p:Fighter,delta:number,source?:string) {
    if(p.eliminatedRound!==undefined || p.hp===0) return;
    if(delta<0 && p.shield) {
      p.shield=false;
      this.log('action',`${p.name} 的防護包裝吸收傷害。`,{playerId:p.id});
      return;
    }
    const next=Math.max(0,Math.min(this.settings.initialHp,p.hp+delta));
    const change=next-p.hp;
    p.hp=next;
    if(change<0) {
      p.stats.taken-=change;
      const dealer=this.player(source);
      if(dealer && dealer!==p) dealer.stats.dealt-=change;
    }
    if(change) this.log('damage',`${p.name} ${change<0?'失去':'恢復'} ${Math.abs(change)} HP。`,{playerId:p.id,amount:change});
  }
  private trigger(parcel:Parcel,source?:string,remove=true) {
    const p=this.player(parcel.owner)!;
    this.log('parcel',`${p.name} 的${packageDefs[parcel.type].name}發動！`,{targetId:p.id,parcelType:parcel.type});
    if(parcel.type==='doll') {
      for(let i=0;i<2 && p.hand.length;i++) this.discard.push(...p.hand.splice(Math.floor(this.rng()*p.hand.length),1));
    } else {
      const sign=parcel.type==='quantum' && this.rng()<0.5?1:-1;
      this.changeHp(p,sign*parcel.damage,source??parcel.previous);
    }
    if(remove) this.remove(parcel);
  }
  private tick(snapshot:Parcel[],natural:boolean) {
    for(const parcel of snapshot) {
      parcel.rounds--;
      if(parcel.rounds===0 || (natural && parcel.type==='haunted')) this.trigger(parcel,undefined,parcel.rounds===0);
    }
  }
  private eliminate() {
    for(const p of this.players.filter(p=>p.hp===0 && p.eliminatedRound===undefined)) {
      p.eliminatedRound=this.round;
      this.discard.push(...p.hand.splice(0));
      this.parcels=this.parcels.filter(parcel=>parcel.owner!==p.id);
      p.shield=p.blocked=false;
      this.log('elimination',`${p.name} 已淘汰，進入觀戰。`,{playerId:p.id});
    }
  }
  private finish(checkLimit=false) {
    const alive=this.alive();
    if(alive.length>1 && !(checkLimit && this.round>=20)) return false;
    // A game-ending action can end the round without any natural package damage.
    if(this.ghostResult?.round!==this.round) this.revealPrediction(false);
    this.ended=true;
    this.actorId=undefined;
    this.deadline=0;
    this.draw=!alive.length;
    const best=Math.max(...alive.map(p=>p.hp));
    this.winners=alive.filter(p=>p.hp===best).map(p=>p.id);
    const scores=[...this.players].sort((a,b)=>b.hp-a.hp || (b.eliminatedRound??0)-(a.eliminatedRound??0));
    this.ranking=scores.map(p=>({
      id:p.id,
      rank:1+scores.filter(other=>other.hp>p.hp || (other.hp===p.hp && (other.eliminatedRound??0)>(p.eliminatedRound??0))).length,
      title:p.stats.forwarded>0 && p.stats.forwarded===Math.max(...scores.map(x=>x.stats.forwarded))?'轉寄大師':this.winners.includes(p.id)?'月台倖存者':p.stats.taken>0?'拒絕簽收':'幽靈快遞員'
    }));
    return true;
  }
  runEvent(index:number) {
    const [name,description]=eventDefs[index];
    const snapshot=[...this.parcels];
    const alive=this.alive();
    if(!alive.length) return;
    let result='';
    switch(index) {
      case 0: for(const p of alive) this.addParcel(p.id); result=`派出 ${alive.length} 件包裹。`; break;
      case 1: this.redistribute(); result=`重新分配 ${snapshot.length} 件包裹。`; break;
      case 2: for(const p of alive) this.drawCards(p,2); result=`${alive.length} 人取得抽牌機會。`; break;
      case 3: this.tick(snapshot,false); result=`${snapshot.length} 件包裹加速，${snapshot.length-this.parcels.length} 件已發動。`; break;
      case 4: {
        const before=alive.reduce((sum,p)=>sum+p.hp,0);
        for(const p of alive) this.changeHp(p,5);
        result=`共恢復 ${alive.reduce((sum,p)=>sum+p.hp,0)-before} HP。`;
        break;
      }
      case 5: {
        const best=Math.max(...alive.map(p=>p.hp));
        const p=this.pick(alive.filter(p=>p.hp===best));
        this.addParcel(p.id);
        result=`${p.name} 收到一件包裹。`;
        break;
      }
      case 6: {
        let count=0;
        for(const parcel of snapshot) {
          const previous=this.previous(parcel);
          if(previous) {this.move(parcel,previous.id,'神秘退貨');count++;}
        }
        result=`成功退回 ${count} 件包裹。`;
        break;
      }
    }
    this.event={id:++this.sequence,name,description,result};
    this.log('event',`${name} · ${result}`);
  }
  private predictionOpen(player:Fighter) {
    const lastTurn=this.alive().every(p=>p.id===this.actorId||this.acted.has(p.id));
    return !this.ended && player.eliminatedRound!==undefined && player.eliminatedRound<this.round &&
      this.ghostResult?.round!==this.round && !(lastTurn && this.now()>=this.deadline);
  }
  predict(player:Fighter,data:Input<'game:predict'>) {
    if(data.matchId!==this.matchId || data.round!==this.round || this.ended || this.ghostResult?.round===this.round) {
      throw new RuleError('此輪預測已截止或對局已更新。');
    }
    if(player.eliminatedRound===undefined) throw new RuleError('只有淘汰後的觀戰玩家可以預測。');
    const predictions=this.predictions.get(player.id)??new Map<number,boolean>();
    if(predictions.has(data.round)) {
      if(predictions.get(data.round)===data.answer) return;
      throw new RuleError('這一輪的預測已鎖定。');
    }
    if(!this.predictionOpen(player)) {
      throw new RuleError(player.eliminatedRound===this.round?'下一輪才能開始預測。':'此輪預測已截止。');
    }
    predictions.set(data.round,data.answer);
    this.predictions.set(player.id,predictions);
  }
  private revealPrediction(damaged:boolean) {
    this.ghostResult={round:this.round,damaged};
    for(const [id,answers] of this.predictions) {
      const answer=answers.get(this.round);
      if(answer===undefined) continue;
      this.ghostScores.set(id,(this.ghostScores.get(id)??0)+(answer===damaged?1:0));
    }
  }
  ghostRanking() {
    return [...this.ghostScores].map(([playerId,points])=>({playerId,points})).sort((a,b)=>b.points-a.points);
  }
  private ghostState(player:Fighter):GhostPrediction|undefined {
    if(player.eliminatedRound===undefined) return;
    const answers=this.predictions.get(player.id);
    const lastAnswer=this.ghostResult && answers?.get(this.ghostResult.round);
    return {
      matchId:this.matchId,round:this.round,open:this.predictionOpen(player),
      answer:answers?.get(this.round),points:this.ghostScores.get(player.id)??0,
      lastPoints:this.ghostResult && player.eliminatedRound<this.ghostResult.round
        ?Number(lastAnswer===this.ghostResult.damaged):undefined
    };
  }
  settle() {
    const alive=this.alive();
    const damageBefore=alive.reduce((sum,p)=>sum+p.stats.taken,0);
    this.tick([...this.parcels],true);
    this.revealPrediction(alive.reduce((sum,p)=>sum+p.stats.taken,0)>damageBefore);
    this.eliminate();
    if(this.round%3===0 && this.alive().length>0) {
      this.runEvent(Math.floor(this.rng()*eventDefs.length));
      this.eliminate();
    }
    if(this.finish(true)) return;
    const remaining=this.alive();
    while(this.parcels.length<remaining.length) this.addParcel(this.pick(remaining).id);
    this.round++;
    this.acted.clear();
  }
  private advance() {
    if(this.finish()) return;
    let actor=this.order.map(id=>this.player(id)!).find(p=>p.hp>0 && !this.acted.has(p.id));
    if(!actor) {
      this.settle();
      if(this.ended) return;
      actor=this.order.map(id=>this.player(id)!).find(p=>p.hp>0)!;
    }
    this.actorId=actor.id;
    this.turnId++;
    this.deadline=this.now()+this.settings.turnSeconds*1000;
    this.drawCards(actor,1);
    this.log('turn',`輪到 ${actor.name} 行動。`,{playerId:actor.id});
  }
  private endTurn(p:Fighter) {
    p.blocked=false;
    this.acted.add(p.id);
    this.eliminate();
    this.advance();
    this.version++;
  }
  expire(turnId:number) {
    if(this.ended || this.turnId!==turnId || this.now()<this.deadline) return false;
    const p=this.player(this.actorId)!;
    this.log('action',`${p.name} 超時，跳過回合。`,{playerId:p.id});
    this.endTurn(p);
    return true;
  }
  choices(p:Fighter,type:CardType):{choices:TargetChoice[];reason?:string} {
    if(p.blocked && transfers.has(type)) return {choices:[],reason:'膠水或罷工禁止本次轉寄。'};
    const own=this.parcels.filter(x=>x.owner===p.id);
    const others=this.alive().filter(x=>x!==p);
    const foreign=this.parcels.filter(x=>x.owner!==p.id);
    const parcelTargets=(list:Parcel[])=>list.map(x=>({packageId:x.id}));
    let choices:TargetChoice[];
    switch(type) {
      case 'return': choices=parcelTargets(own.filter(x=>this.previous(x))); break;
      case 'redirect': choices=others.length?parcelTargets(own):[]; break;
      case 'swap': choices=own.flatMap(x=>foreign.map(y=>({packageId:x.id,otherPackageId:y.id,targetId:y.owner}))); break;
      case 'destroy': choices=parcelTargets(own); break;
      case 'expedite': case 'open': choices=parcelTargets(this.parcels); break;
      case 'delay': choices=parcelTargets(this.parcels.filter(x=>x.rounds<cardDefs.delay.effectParameters.limit!)); break;
      case 'glue': choices=others.map(x=>({targetId:x.id})); break;
      case 'shield': choices=p.shield?[]:[{}]; break;
      case 'heal': choices=p.hp===this.settings.initialHp?[]:[{}]; break;
      case 'crash': choices=this.parcels.length && others.length?[{}]:[]; break;
      case 'strike': choices=others.length?[{}]:[]; break;
    }
    return choices.length?{choices}:{choices,reason:'目前沒有合法目標。'};
  }
  private transferChoices(p:Fighter) {
    return p.blocked?[]:this.parcels.filter(x=>x.owner===p.id).flatMap(parcel=>this.alive().filter(x=>x!==p).map(x=>({packageId:parcel.id,targetId:x.id})));
  }
  privateState(id:string,stateVersion:number):PrivateState {
    const p=this.player(id);
    const canAct=!!p && !this.ended && p.hp>0 && id===this.actorId;
    const hand=p?.hand??[];
    const reason=canAct?(p.blocked?'本回合無法轉寄包裹。':undefined):p?.hp===0?'你正在觀戰。':'尚未輪到你。';
    return {stateVersion,playerId:id,hand,ghost:p&&this.ghostState(p),canAct,canSkip:canAct,reason,cards:Object.fromEntries(hand.map(c=>[c.id,canAct?this.choices(p!,c.type):{choices:[],reason}])),transfers:canAct?this.transferChoices(p!):[]};
  }
  private matches(a:TargetChoice,b:TargetChoice) {
    return a.packageId===b.packageId && a.otherPackageId===b.otherPackageId && a.targetId===b.targetId;
  }
  duplicate(id:string,actionId:string) {return this.accepted.get(id)?.has(actionId)??false;}
  act(id:string,action:Action,roomVersion:number) {
    if(this.duplicate(id,action.actionId)) return;
    if(this.ended || this.actorId!==id) throw new RuleError('現在無法行動。');
    if(action.turnId!==this.turnId || action.stateVersion!==roomVersion || this.now()>=this.deadline) throw new RuleError('回合或狀態已更新，請重新選擇。');
    const p=this.player(id)!;
    if('cardId' in action) {
      const card=p.hand.find(c=>c.id===action.cardId);
      if(!card) throw new RuleError('找不到這張手牌。');
      const legal=this.choices(p,card.type);
      if(!legal.choices.some(choice=>this.matches(choice,action))) throw new RuleError(legal.reason??'目標不合法。');
      const parcel=this.parcels.find(x=>x.id===action.packageId);
      const other=this.parcels.find(x=>x.id===action.otherPackageId);
      const def=cardDefs[card.type];
      p.hand.splice(p.hand.indexOf(card),1);
      this.discard.push(card);
      this.log('action',`${p.name} 使用${def.name}。`,{playerId:p.id});
      switch(def.effectType) {
        case 'return': this.move(parcel!,parcel!.previous!,'退貨',true); break;
        case 'redirect': this.move(parcel!,this.pick(this.alive().filter(x=>x!==p)).id,'改址',true); break;
        case 'swap': this.move(parcel!,other!.owner,'交換',true); this.move(other!,p.id,'交換',true); break;
        case 'shield': p.shield=true; break;
        case 'destroy': this.remove(parcel!); break;
        case 'heal': this.changeHp(p,def.effectParameters.amount!); break;
        case 'expedite': if(--parcel!.rounds===0) this.trigger(parcel!,p.id); break;
        case 'glue': this.player(action.targetId)!.blocked=true; break;
        case 'open': this.trigger(parcel!,p.id); break;
        case 'delay': parcel!.rounds+=def.effectParameters.amount!; break;
        case 'strike': for(const opponent of this.alive().filter(x=>x!==p)) opponent.blocked=true; break;
        case 'crash': this.redistribute(); break;
      }
    } else if('packageId' in action) {
      if(!this.transferChoices(p).some(choice=>this.matches(choice,action))) throw new RuleError('無法轉寄至指定玩家。');
      this.move(this.parcels.find(x=>x.id===action.packageId)!,action.targetId,'轉寄',true);
    } else this.log('action',`${p.name} 跳過回合。`,{playerId:p.id});
    const actions=this.accepted.get(id)??new Set<string>();
    actions.add(action.actionId);
    this.accepted.set(id,actions);
    this.endTurn(p);
  }
}
