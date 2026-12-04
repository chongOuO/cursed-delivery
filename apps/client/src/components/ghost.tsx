import {useRef,useState} from 'react';
import {Ghost,Trophy} from 'lucide-react';
import type {GhostPrediction,GhostResult,PublicState} from '../../../../packages/shared/src/index.js';
import {request,useConnection} from '../stores/connection.js';

function RoundResult({result,points}:{result:GhostResult;points?:number}) {
  return <p role="status">第 {result.round} 輪正解：{result.damaged?'會':'不會'}扣血
    {points!==undefined&&` · 本輪得分 ${points}`}</p>;
}

export function GhostDesk({round,prediction,result}:{round:number;prediction?:GhostPrediction;result?:GhostResult}) {
  const online=useConnection(state=>state.online&&!state.reconnecting);
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  const canSubmit=online&&prediction?.open&&prediction.answer===undefined&&!busy;
  async function submit(answer:boolean) {
    if(!canSubmit||pending.current||!prediction)return;
    pending.current=true;
    setBusy(true);
    try {
      await request('game:predict',{matchId:prediction.matchId,round,answer});
    } finally {
      pending.current=false;
      setBusy(false);
    }
  }
  return <section className="panel ghost-desk" aria-labelledby="ghost-title">
    <header className="panel-heading"><h2 id="ghost-title"><Ghost size={21}/> 幽靈調度台</h2>
      <span className="pill">第 {round} 輪 · 累計 {prediction?.points??0} 分</span>
    </header>
    <p>本輪結算時，是否會有存活玩家因詛咒包裹而失去 HP？</p>
    {prediction?.answer!==undefined
      ?<p role="status">已鎖定：{prediction.answer?'會':'不會'} · 等待本輪結算</p>
      :prediction?.open?<div className="button-row">
        <button className="button secondary" disabled={!canSubmit} onClick={()=>void submit(true)}>會</button>
        <button className="button secondary" disabled={!canSubmit} onClick={()=>void submit(false)}>不會</button>
        <small>{!online?'連線恢復後可繼續預測。':'可以跳過本輪。'}</small>
      </div>:<p role="status">{prediction?'本輪無法提交，請等下一輪。':'正在同步預測。'}</p>}
    {result&&<RoundResult result={result} points={prediction?.lastPoints}/>}
  </section>;
}

export function GhostLeaderboard({game,prediction}:{game:PublicState;prediction?:GhostPrediction}) {
  const standings=game.ghostRanking??[];
  const highest=standings[0]?.points??0;
  return <section className="ghost-leaderboard" aria-labelledby="ghost-rank">
    <h2 id="ghost-rank"><Ghost size={20}/> 幽靈榜</h2>
    {game.ghostResult&&<RoundResult result={game.ghostResult} points={prediction?.lastPoints}/>}
    {standings.length===0?<p>這局還沒有人提交預測。</p>:<ol>
      {standings.map(row=><li key={row.playerId}>
        <span>{game.players.find(player=>player.id===row.playerId)?.name}</span>
        <strong>{row.points} 分</strong>
        {highest>0&&row.points===highest&&<span className="pill"><Trophy size={15}/> 午夜神算</span>}
      </li>)}
    </ol>}
  </section>;
}
