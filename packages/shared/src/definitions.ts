export const avatars = ['bat','cat','ghost','skull','pumpkin','eye','flame','moon'] as const;
export const packageDefs = {
  bomb: {name:'定時炸彈',rounds:2,damage:10,icon:'bomb',description:'倒數歸零時造成 10 點傷害。'},
  haunted: {name:'鬧鬼包裹',rounds:3,damage:3,icon:'ghost',description:'每輪結算造成 3 點傷害，持續 3 輪。'},
  virus: {name:'病毒包裹',rounds:3,damage:4,icon:'virus',description:'轉寄時可留下複製品。倒數歸零時造成 4 點傷害。'},
  doll: {name:'詛咒娃娃',rounds:2,damage:0,icon:'doll',description:'倒數歸零時隨機丟棄最多 2 張手牌。'},
  quantum: {name:'薛丁格的包裹',rounds:2,damage:8,icon:'cat',description:'倒數歸零時隨機失去或恢復 8 點生命。'},
  poison: {name:'劇毒包裹',rounds:3,damage:12,icon:'flask',description:'倒數歸零時造成 12 點傷害。'}
} as const;
export type PackageType = keyof typeof packageDefs;
const weights = {common:5, uncommon:3, rare:1};
type Category = '物流'|'防禦'|'攻擊'|'特殊';
type Target = 'self'|'ownPackage'|'exchange'|'package'|'player'|'none';
const card = <T extends string>(cardType:T,name:string,description:string,category:Category,rarity:keyof typeof weights,targetType:Target,icon:string,effectParameters:{amount?:number;limit?:number}={}) =>
  ({cardType,name,description,category,rarity,targetType,effectType:cardType,effectParameters,icon,weight:weights[rarity]});
export const cardDefs = {
  return:card('return','退貨通知','將自己的包裹退回上一任存活持有者。','物流','common','ownPackage','return'),
  redirect:card('redirect','地址錯誤','將自己的包裹隨機送給另一名存活玩家。','物流','common','ownPackage','shuffle'),
  swap:card('swap','交換地址','與另一名存活玩家各交換一個包裹。','物流','uncommon','exchange','swap'),
  shield:card('shield','防護包裝','抵擋下次生命傷害，最多一層。','防禦','common','self','shield',{limit:1}),
  destroy:card('destroy','包裹銷毀','移除自己的一個包裹。','防禦','uncommon','ownPackage','trash'),
  heal:card('heal','緊急醫療','恢復 6 點生命。','防禦','common','self','heart',{amount:6}),
  expedite:card('expedite','急件配送','讓指定包裹少一輪，歸零時立即發動。','攻擊','common','package','zap',{amount:1}),
  glue:card('glue','超級膠水','指定其他玩家下次行動無法轉寄包裹。','攻擊','common','player','lock'),
  open:card('open','強制拆封','立即發動指定包裹一次，然後移除。','攻擊','uncommon','package','bomb'),
  delay:card('delay','配送延遲','指定包裹增加一輪，最多 5 輪。','特殊','common','package','clock',{amount:1,limit:5}),
  strike:card('strike','物流罷工','所有其他玩家下次行動無法轉寄。','特殊','rare','none','stop'),
  crash:card('crash','系統崩潰','隨機重新分配場上的包裹，保留倒數。','特殊','rare','none','shuffle')
} as const;
export type CardType = keyof typeof cardDefs;
export const eventDefs = [
  ['雙十一購物節','每位存活玩家收到一個包裹。'],
  ['物流系統故障','重新分配所有詛咒包裹。'],
  ['黑色星期五','每位存活玩家抽兩張牌。'],
  ['地獄特急件','所有包裹倒數減少一輪。'],
  ['公司員工福利','每位存活玩家恢復 5 點生命。'],
  ['老闆的關愛','一位生命值最高的玩家收到包裹。'],
  ['神秘退貨日','有合法退貨地址的包裹退回。']
] as const;
