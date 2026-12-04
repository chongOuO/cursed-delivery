import {expect,test,type Page} from '@playwright/test';

test('獨立裝置加入、聊天、轉寄、重新整理、完成對局並重開',async({browser,baseURL})=>{
  const phone={baseURL,viewport:{width:390,height:844},isMobile:true,hasTouch:true};
  const hostContext=await browser.newContext(phone);
  const guestContext=await browser.newContext(phone);
  try {
    const host=await hostContext.newPage(), guest=await guestContext.newPage();
    const errors:string[]=[];
    for(const page of [host,guest]) page.on('pageerror',e=>errors.push(e.message));
    await host.goto('/');
    await expect(host.getByRole('heading',{name:'詛咒快遞'})).toBeVisible();
    await host.getByRole('button',{name:'遊戲教學'}).click();
    await expect(host.getByRole('dialog')).toContainText('整輪結束才自然倒數');
    await host.getByRole('button',{name:'關閉',exact:true}).click();
    await host.getByRole('button',{name:'卡牌圖鑑'}).click();
    await expect(host.getByRole('dialog')).toContainText('薛丁格的包裹');
    await host.keyboard.press('Escape');
    await host.getByLabel('暱稱').fill('午夜貓');
    await host.getByRole('button',{name:'黑貓',exact:true}).click();
    await host.getByRole('button',{name:'建立房間'}).click();
    await expect(host).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
    const code=host.url().split('/').at(-1)!;
    await host.getByLabel('初始生命值').fill('5');
    await host.getByRole('button',{name:'儲存設定'}).click();
    await expect(host.getByRole('button',{name:'儲存設定'})).toBeDisabled();
    await guest.goto(`/join/${code}`);
    await expect(guest.getByLabel('房間代碼')).toHaveValue(code);
    await guest.getByLabel('暱稱').fill('郵務幽靈');
    await guest.getByRole('button',{name:'加入房間',exact:true}).click();
    await expect(guest).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
    await guest.getByText('房間聊天室').click();
    await guest.getByRole('textbox',{name:'聊天訊息'}).fill('包裹到了');
    await guest.getByRole('button',{name:'發送訊息'}).click();
    await host.getByText('房間聊天室').click();
    await expect(host.getByRole('log',{name:'聊天室訊息'})).toContainText('包裹到了');
    await host.getByRole('button',{name:'準備',exact:true}).click();
    await guest.getByRole('button',{name:'準備',exact:true}).click();
    await host.getByRole('button',{name:'開始遊戲'}).click();
    await expect(guest.getByRole('heading',{name:'配送桌'})).toBeVisible();
    const pages=[host,guest];
    const skip=(page:Page)=>page.getByRole('button',{name:'跳過回合'});
    const canSkip=(page:Page)=>skip(page).isEnabled({timeout:150}).catch(()=>false);
    await expect.poll(async()=>await canSkip(host)||await canSkip(guest)).toBe(true);
    const actor=await canSkip(host)?host:guest;
    const senderName=actor===host?'午夜貓':'郵務幽靈';
    const recipientName=actor===host?'郵務幽靈':'午夜貓';
    const sender=actor.getByRole('article',{name:senderName,exact:true});
    const target=actor.getByRole('article',{name:recipientName,exact:true});
    const originalParcel=sender.getByRole('button',{name:/^追蹤 /}).first();
    const parcelId=await originalParcel.getAttribute('data-parcel-id');
    const rounds=await originalParcel.getAttribute('data-rounds');
    expect(parcelId).toBeTruthy();
    expect(rounds).toBeTruthy();
    const parcelSelector=`[data-parcel-id="${parcelId}"]`;
    const assertOwnership=async(owner:string)=>{
      for(const page of pages) {
        await expect(page.getByRole('article',{name:owner,exact:true}).locator(parcelSelector)).toHaveAttribute('data-rounds',rounds!);
      }
    };
    const chooseTransfer=async()=>{
      await actor.getByRole('button',{name:'轉寄包裹',exact:true}).tap();
      await expect(actor.getByRole('status').filter({hasText:'選擇要轉寄的包裹'})).toBeVisible();
      await sender.getByRole('button',{name:/^選擇包裹 /}).tap();
      await expect(actor.getByRole('status').filter({hasText:'選擇收件人'})).toBeVisible();
      await target.getByRole('button',{name:`選擇 ${recipientName} 為收件人`}).tap();
      await expect(actor.getByLabel('確認轉寄資料')).toContainText(`剩餘 ${rounds} 輪 → ${recipientName}`);
    };
    await chooseTransfer();
    await actor.getByRole('button',{name:'取消',exact:true}).tap();
    await expect(actor.getByRole('button',{name:'確認轉寄'})).toHaveCount(0);
    await assertOwnership(senderName);
    for(const page of pages) await expect(page.getByRole('log',{name:'物流紀錄'})).not.toContainText('（轉寄）');
    await chooseTransfer();
    await actor.getByRole('button',{name:'確認轉寄'}).tap();
    await assertOwnership(recipientName);
    for(const page of pages) await expect(page.getByRole('log',{name:'物流紀錄'})).toContainText('（轉寄）');
    const tracked=host.getByRole('button',{name:/^追蹤 /}).first();
    await tracked.click();
    await expect(host.getByRole('dialog')).toContainText('物流追蹤');
    await host.getByRole('button',{name:'關閉',exact:true}).click();
    await guest.reload();
    await expect(guest.getByRole('heading',{name:'配送桌'})).toBeVisible();
    await expect(guest.getByText('郵務幽靈',{exact:true}).first()).toBeVisible();
    for(let i=0;i<42;i++) {
      await expect.poll(async()=>{
        if(await host.getByRole('button',{name:'再玩一局'}).isVisible()) return true;
        for(const page of pages) if(await skip(page).isEnabled({timeout:100}).catch(()=>false)) return true;
        return false;
      }).toBe(true);
      if(await host.getByRole('button',{name:'再玩一局'}).isVisible()) break;
      for(const page of pages) {
        if(await skip(page).isEnabled({timeout:100}).catch(()=>false)) {await skip(page).click();break;}
      }
    }
    await expect(host.getByRole('button',{name:'再玩一局'})).toBeVisible();
    await expect(guest.getByRole('table')).toBeVisible();
    await host.getByRole('button',{name:'再玩一局'}).click();
    await expect(guest.getByRole('heading',{name:/^房間 /})).toBeVisible();
    expect(await guest.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});

test('幽靈在手機提交預測、重整後恢復並看見揭曉，其他玩家可完成對局',async({browser})=>{
  const {createApp}=await import('../apps/server/src/index.js');
  const {Rooms}=await import('../apps/server/src/application/rooms.js');
  const {seeded}=await import('../apps/server/src/domain/game.js');
  // The fixture uses a separate in-process server. Only the test can seed its packages.
  const rooms=new Rooms(Date.now,seeded(37));
  const server=createApp(rooms);
  await new Promise<void>(resolve=>server.http.listen(0,'127.0.0.1',resolve));
  const address=server.http.address();
  if(!address||typeof address==='string') throw new Error('測試伺服器無法啟動。');
  const baseURL=`http://127.0.0.1:${address.port}`;
  const contexts=await Promise.all([
    browser.newContext({baseURL}),
    browser.newContext({baseURL,viewport:{width:390,height:844},isMobile:true,hasTouch:true}),
    browser.newContext({baseURL}),
    browser.newContext({baseURL})
  ]);
  try {
    const pages=await Promise.all(contexts.map(context=>context.newPage()));
    const [host,ghost]=pages;
    const names=['調度員','幽靈學徒','快遞甲','快遞乙'];
    await host.goto('/');
    await host.getByLabel('暱稱').fill(names[0]);
    await host.getByRole('button',{name:'建立房間'}).click();
    await expect(host).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
    const code=host.url().split('/').at(-1)!;
    for(const [i,page] of pages.entries()) {
      if(i>0) {
        await page.goto(`/join/${code}`);
        await page.getByLabel('暱稱').fill(names[i]);
        await page.getByRole('button',{name:'加入房間',exact:true}).click();
        await expect(page).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
      }
      await page.getByRole('button',{name:'準備',exact:true}).click();
    }
    await host.getByRole('button',{name:'開始遊戲'}).click();
    await expect(ghost.getByRole('heading',{name:'配送桌'})).toBeVisible();
    const room=rooms.require(code);
    const game=room.game!;
    const eliminated=room.members[1];
    async function finishRound(round:number) {
      for(let i=0;i<pages.length&&game.round===round&&!game.ended;i++) {
        const turn=game.turnId;
        const active=room.members.findIndex(p=>p.id===game.actorId);
        await pages[active].getByRole('button',{name:'跳過回合'}).click();
        await expect.poll(()=>game.turnId!==turn||game.ended).toBe(true);
      }
    }
    game.parcels=[];
    eliminated.hp=1;
    game.addParcel(eliminated.id,'bomb').rounds=1;
    await finishRound(1);
    const desk=ghost.getByRole('region',{name:'幽靈調度台'});
    await expect(desk).toContainText('第 2 輪');
    await desk.getByRole('button',{name:'會',exact:true}).tap();
    await expect(desk).toContainText('已鎖定：會');
    await expect(host.getByRole('heading',{name:'幽靈調度台'})).toHaveCount(0);
    await ghost.reload();
    await expect(desk).toContainText('已鎖定：會');
    await expect(ghost.getByRole('heading',{name:'配送桌'})).toBeVisible();

    game.parcels=[];
    game.addParcel(room.members[0].id,'haunted');
    await finishRound(2);
    await expect(desk).toContainText('第 2 輪正解：會扣血');
    await expect(desk).toContainText('本輪得分 1');
    await expect(desk).toContainText('累計 1 分');
    await expect(ghost.getByRole('button',{name:'聊天室',exact:true})).toBeEnabled();

    // All remaining couriers take lethal natural package damage this round.
    game.parcels=[];
    for(const member of game.alive()) {
      member.hp=1;
      game.addParcel(member.id,'bomb').rounds=1;
    }
    await finishRound(3);
    await expect(host.getByRole('table')).toBeVisible();
    const ranking=ghost.getByRole('region',{name:'幽靈榜'});
    await expect(ranking).toContainText('幽靈學徒');
    await expect(ranking).toContainText('1 分');
    await expect(ranking).toContainText('午夜神算');
    await expect(host.getByRole('heading',{name:'全員淘汰，平手'})).toBeVisible();
  } finally {
    await Promise.all(contexts.map(context=>context.close()));
    await server.close();
  }
});
