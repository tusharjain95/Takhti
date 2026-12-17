import {expect,test} from '@playwright/test';
async function draw(page){const rect=await page.locator('#ink').boundingBox();await page.mouse.move(rect.x+30,rect.y+30);await page.mouse.down();await page.mouse.move(rect.x+140,rect.y+80,{steps:8});await page.mouse.up();}
async function store(page,kind,caption){if(caption)await page.locator('#caption').fill(caption);await page.getByRole('button',{name:'Save capture'}).click();await page.getByRole('radio',{name:kind}).check();await page.getByRole('button',{name:'Save to notebook'}).click();}
test('canvas, undo, four-second idle signal, restore and offline breadcrumb',async({page,context})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await expect(page.getByRole('heading',{name:'Pick up the pen.'})).toBeVisible();
 await draw(page);await expect(page.getByRole('button',{name:'Undo'})).toBeEnabled();await page.getByRole('button',{name:'Undo'}).click();await expect(page.getByRole('button',{name:'Save capture'})).toBeDisabled();
 await draw(page);await expect(page.getByRole('status')).toContainText('Capture ready',{timeout:6500});await store(page,'Breadcrumb','Resume the draft');
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBeTruthy();
 await context.setOffline(true);await page.reload();await page.getByRole('button',{name:'What was I doing?'}).click();await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('Resume the draft');await expect(page.locator('#detail-ink')).toBeVisible();await page.getByRole('button',{name:'Mark done'}).click();await page.getByRole('button',{name:'What was I doing?'}).click();await expect(page.getByRole('status')).toContainText('No open breadcrumb');expect(errors).toEqual([]);
});
test('phone layout stays inside viewport; focus, task, digest and text safety',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');const caption=await page.locator('#caption').boundingBox(),save=await page.locator('#save').boundingBox();expect(caption.x+caption.width+6).toBeLessThanOrEqual(save.x);await page.getByRole('button',{name:'Focus',exact:true}).click();await expect(page.getByRole('button',{name:'Exit focus'})).toBeVisible();await page.getByRole('button',{name:'Exit focus'}).click();
 const text='<img src=x onerror=alert(1)>';await page.locator('#caption').fill(text);await page.getByRole('button',{name:'Save capture'}).click();await page.getByRole('radio',{name:'Task',exact:true}).check();await page.locator('#due').fill('2020-01-01');await page.getByRole('button',{name:'Save to notebook'}).click();
 await page.getByRole('button',{name:'Morning digest'}).click();await expect(page.getByRole('heading',{name:'Today’s three'})).toBeVisible();await expect(page.getByText(text,{exact:false})).toHaveCount(2);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
