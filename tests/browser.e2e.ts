import {expect,test,type Page} from '@playwright/test';

test('獨立裝置加入、聊天、轉寄、重新整理、完成對局並重開',async({browser,baseURL})=>{
  const desktop=await browser.newContext({baseURL});
  const mobile=await browser.newContext({baseURL,viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try {
    const host=await desktop.newPage(), guest=await mobile.newPage();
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
    await actor.getByRole('button',{name:'轉寄包裹',exact:true}).click();
    await expect(actor.getByRole('dialog')).toContainText('選擇合法目標');
    await actor.getByRole('button',{name:'確認行動'}).click();
    await expect(host.getByRole('log',{name:'物流紀錄'})).toContainText('（轉寄）');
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
    await desktop.close();
    await mobile.close();
  }
});
