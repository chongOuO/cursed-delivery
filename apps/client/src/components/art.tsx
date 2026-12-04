import {ArrowLeftRight,Bomb,Cat,Clock,Eye,Flame,FlaskConical,Ghost,Heart,Lock,MailWarning,Moon,Package,RotateCcw,Shield,Shuffle,Skull,Square,Trash2,VenetianMask,Wind,Zap} from 'lucide-react';
const icons={bat:VenetianMask,cat:Cat,ghost:Ghost,skull:Skull,pumpkin:Package,eye:Eye,flame:Flame,moon:Moon,bomb:Bomb,virus:MailWarning,doll:VenetianMask,flask:FlaskConical,return:RotateCcw,shuffle:Shuffle,swap:ArrowLeftRight,shield:Shield,trash:Trash2,heart:Heart,zap:Zap,lock:Lock,clock:Clock,stop:Square};
export function Icon({name,size=20}:{name:string;size?:number}) {
  const Component=icons[name as keyof typeof icons]??Wind;
  return <Component size={size} aria-hidden="true"/>;
}
export const avatarNames:Record<string,string>={bat:'夜蝠',cat:'黑貓',ghost:'幽靈',skull:'骷髏',pumpkin:'南瓜',eye:'魔眼',flame:'鬼火',moon:'月牙'};
export function Avatar({name,size=22}:{name:string;size?:number}) {
  return <span className={`avatar avatar-${name}`}><Icon name={name} size={size}/></span>;
}

const illustrations:Record<string,string> = {
  return:'M24 16H13v18h22V19l-5-4M22 10l-8 6 8 6M28 24h4m-4 4h4',
  shuffle:'M8 13h7c5 0 7 6 11 12s6 8 14 8m-6-6 6 6-6 6M8 34h7c5 0 7-6 11-12s6-8 14-8m-6-6 6 6-6 6',
  swap:'M12 13h16v13H12zM22 29h15v10H22zM31 13h9l-4-4m4 4-4 4M19 35H8l4-4m-4 4 4 4',
  shield:'M24 8l14 6v8c0 9-8 15-14 18-6-3-14-9-14-18v-8zM17 23l5 5 10-10',
  trash:'M12 16h24M19 16v-5h10v5M15 16l2 22h14l2-22M21 22v10m6-10v10',
  heart:'M24 38C17 33 9 26 9 18c0-7 10-10 15-3 5-7 15-4 15 3 0 8-8 15-15 20zM13 23h6l3-5 4 10 3-5h6',
  zap:'M27 7 12 26h11l-2 15 15-21H25zM11 13l-3 2m30 17 3-2',
  lock:'M13 20h22v17H13zM18 20v-5a6 6 0 0 1 12 0v5m-6 7v4M9 34l-3-2m36 2-3-2',
  bomb:'M31 16l4-5 6 2m-4-5 3-3m2 10 3 2M33 18l-3 3m4 8c0 7-6 12-13 12s-13-5-13-12 6-12 13-12 13 5 13 12zM14 28c1-3 3-5 6-5',
  clock:'M37 25a13 13 0 1 1-26 0 13 13 0 0 1 26 0zM24 17v9l6 3M18 8h12M13 13l-4-4m26 4 4-4',
  stop:'M17 10h14l8 8v13l-8 8H17l-8-8V18zM17 21h14m-14 7h14',
  ghost:'M10 37V24c0-9 5-14 14-14s14 5 14 14v13l-5-4-5 4-4-4-4 4-5-4zM19 22v2m10-2v2m-7 5h4',
  virus:'M10 16h28v20H10zM10 16l14 11 14-11M16 10l3 4m13-5-3 5M6 22h4m28 3h4M20 35l-4 5m14-4 3 4',
  doll:'M17 17a7 7 0 1 1 14 0 7 7 0 1 1-14 0zM18 24l-8 6 4 4 6-4-2 10h12l-2-10 6 4 4-4-8-6M20 17h2m4 0h2M33 11l5 4m-2-6 4 4',
  cat:'M12 29V12l8 7h8l8-7v17c0 7-6 9-12 9s-12-2-12-9zM17 26h3m8 0h3m-7 3v3m-11-2-6-2m28 2 6-2',
  flask:'M18 10h12m-10 0v11L11 34q-2 5 4 5h18q6 0 4-5l-9-13V10M16 30h16m-11 4h1m6 1h1'
};
export function CardIllustration({name,size=42}:{name:string;size?:number}) {
  const drawing=illustrations[name];
  if(!drawing) return <Icon name={name} size={size}/>;
  return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path d="M24 2 46 24 24 46 2 24z" fill="currentColor" opacity=".09"/>
    <path d="M7 8h5M9.5 5.5v5M35 41h6m-3-3v6" fill="none" stroke="currentColor" strokeWidth="1.1" opacity=".55" strokeLinecap="round"/>
    <path d={drawing} fill="none" stroke="currentColor" strokeWidth="2.15" strokeLinejoin="round" strokeLinecap="round"/>
  </svg>;
}
