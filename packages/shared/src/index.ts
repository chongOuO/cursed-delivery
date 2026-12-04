import {z} from 'zod';

import {avatars,type CardType,type PackageType} from './definitions.js';
export * from './definitions.js';

const safeText = (max:number) => z.string().trim().min(1).max(max).regex(/^[^<>\p{Cc}\p{Cf}]+$/u);
const id = z.string().max(64).min(1);
export const roomCode = z.string().trim().transform(code=>code.toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]{6}$/));
const profile = {name:safeText(16),avatar:z.enum(avatars)};
export const settingsSchema = z.object({maxPlayers:z.number().int().min(2).max(8),turnSeconds:z.number().int().min(5).max(90),initialHp:z.number().int().min(5).max(60)}).strict();
export type Settings = z.infer<typeof settingsSchema>;
export const defaults: Settings = {maxPlayers:8,turnSeconds:25,initialHp:30};
const command = {actionId:id,turnId:z.number().int().positive(),stateVersion:z.number().int().nonnegative()};
const empty = z.object({}).strict();
export const inputs = {
  'room:create':z.object(profile).strict(),
  'room:join':z.object({...profile,code:roomCode}).strict(),
  'room:leave':empty,
  'room:ready':z.object({ready:z.boolean()}).strict(),
  'room:updateSettings':settingsSchema,
  'room:start':empty,
  'session:resume':z.object({code:roomCode,playerId:id,token:z.string().regex(/^[0-9a-f]{64}$/)}).strict(),
  'game:playCard':z.object({...command,cardId:id,packageId:id.optional(),otherPackageId:id.optional(),targetId:id.optional()}).strict(),
  'game:transferPackage':z.object({...command,packageId:id,targetId:id}).strict(),
  'game:skipTurn':z.object(command).strict(),
  'game:predict':z.object({matchId:z.number().int().nonnegative(),round:z.number().int().min(1).max(20),answer:z.boolean()}).strict(),
  'game:requestState':empty,
  'game:rematch':empty,
  'chat:send':z.object({text:safeText(180)}).strict()
};
export type Input<K extends keyof typeof inputs> = z.infer<typeof inputs[K]>;
export type Session = Input<'session:resume'>;
export interface Card {id:string; type:CardType}
export interface Parcel {
  id:string; type:PackageType; owner:string; previous?:string; rounds:number; damage:number; createdRound:number;
  clone:boolean; copied:boolean; history:{from?:string;to:string;round:number;reason:string}[];
}
export interface Stats {dealt:number;taken:number;forwarded:number}
export interface PublicPlayer {
  id:string;name:string;avatar:typeof avatars[number];online:boolean;ready:boolean;
  hp:number;handCount:number;shield:boolean;blocked:boolean;stats:Stats;eliminatedRound?:number;
}
export interface Log {id:number;round:number;text:string;kind:'turn'|'parcel'|'damage'|'event'|'elimination'|'action';playerId?:string;targetId?:string;parcelType?:PackageType;amount?:number}
export interface Chat {id:number;name:string;text:string;time:number}
export interface RoomState {
  code:string;hostId:string;settings:Settings;phase:'lobby'|'playing'|'ended';players:PublicPlayer[];
  stateVersion:number;chat:Chat[];
}
export interface GhostResult {round:number; damaged:boolean}
export interface GhostStanding {playerId:string;points:number}
export interface GhostPrediction {
  matchId:number;round:number;open:boolean;answer?:boolean;points:number;lastPoints?:number;
}
export interface PublicState extends RoomState {
  round:number;turnId:number;actorId?:string;turnDeadline:number;serverTime:number;parcels:Parcel[];logs:Log[];
  winners:string[];draw:boolean;ranking:{id:string;rank:number;title:string}[];
  ghostResult?:GhostResult;ghostRanking?:GhostStanding[];
  event?:{id:number;name:string;description:string;result:string};
}
export interface TargetChoice {packageId?:string;otherPackageId?:string;targetId?:string}
export interface PrivateState {
  stateVersion:number;playerId:string;hand:Card[];canAct:boolean;canSkip:boolean;reason?:string;
  ghost?:GhostPrediction;
  cards:Record<string,{choices:TargetChoice[];reason?:string}>;transfers:TargetChoice[];
}
export type Ack = {ok:true;session?:Session;stateVersion:number}|{ok:false;error:string;code?:string};
export type ClientEvents = {[K in keyof typeof inputs]:(payload:Input<K>,ack:(result:Ack)=>void)=>void};
export interface ServerEvents {
  'room:state':(state:RoomState)=>void;
  'room:closed':(reason:string)=>void;
  'game:started':(state:PublicState)=>void;
  'game:publicState':(state:PublicState)=>void;
  'game:privateState':(state:PrivateState)=>void;
  'game:turnChanged':(state:PublicState)=>void;
  'game:actionResolved':(log:Log)=>void;
  'game:eventTriggered':(event:NonNullable<PublicState['event']>)=>void;
  'game:playerEliminated':(log:Log)=>void;
  'game:ended':(state:PublicState)=>void;
  'chat:message':(chat:Chat)=>void;
  'app:error':(error:string)=>void;
}
