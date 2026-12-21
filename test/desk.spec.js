import {expect,test} from '@playwright/test';
async function draw(page){const rect=await page.locator('#ink').boundingBox();await page.mouse.move(rect.x+30,rect.y+30);await page.mouse.down();await page.mouse.move(rect.x+140,rect.y+80,{steps:8});await page.mouse.up();}
async function store(page,kind,caption){if(caption)await page.locator('#caption').fill(caption);await page.getByRole('button',{name:'Save capture'}).click();await page.getByRole('radio',{name:kind}).check();await page.getByRole('button',{name:'Save to notebook'}).click();}
test('canvas, undo, four-second idle signal, restore and offline breadcrumb',async({page,context})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await expect(page.getByRole('heading',{name:'Pick up the pen.'})).toBeVisible();
 await draw(page);await expect(page.getByRole('button',{name:'Undo'})).toBeEnabled();await page.getByRole('button',{name:'Undo'}).click();await expect(page.getByRole('button',{name:'Save capture'})).toBeDisabled();
 await draw(page);await expect(page.getByRole('status')).toContainText('Capture ready',{timeout:6500});await store(page,'Breadcrumb','Resume the draft');
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBeTruthy();
 await expect.poll(()=>page.evaluate(()=>new Promise(resolve=>{const open=indexedDB.open('takhti-notebook',1);open.onsuccess=()=>{const read=open.result.transaction('notebook').objectStore('notebook').get('state');read.onsuccess=()=>resolve(read.result?.records?.length||0);read.onerror=()=>resolve(0);};open.onerror=()=>resolve(0);})),{timeout:5000}).toBeGreaterThan(0);
 await context.setOffline(true);await page.reload();await page.getByRole('button',{name:'What was I doing?'}).click();await expect(page.locator('#detail-title')).toHaveText('Resume the draft');await expect(page.locator('#detail-ink')).toBeVisible();await page.getByRole('button',{name:'Mark done'}).click();await page.getByRole('button',{name:'What was I doing?'}).click();await expect(page.getByRole('status')).toContainText('No open breadcrumb');expect(errors).toEqual([]);
});
test('phone layout stays inside viewport; focus, task, digest and text safety',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');const caption=await page.locator('#caption').boundingBox(),save=await page.locator('#save').boundingBox();expect(caption.x+caption.width+6).toBeLessThanOrEqual(save.x);await page.getByRole('button',{name:'Focus',exact:true}).click();await expect(page.getByRole('button',{name:'Exit focus'})).toBeVisible();await page.getByRole('button',{name:'Exit focus'}).click();
 const text='<img src=x onerror=alert(1)>';await page.locator('#caption').fill(text);await page.getByRole('button',{name:'Save capture'}).click();await page.getByRole('radio',{name:'Task',exact:true}).check();await page.locator('#due').fill('2020-01-01');await page.getByRole('button',{name:'Save to notebook'}).click();
 await page.getByRole('button',{name:'Morning digest'}).click();await expect(page.getByRole('heading',{name:'Today’s three'})).toBeVisible();await expect(page.getByText(text,{exact:false})).toHaveCount(2);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
test('reminder choices start blank and persist locally without cloud access',async({page})=>{
 await page.goto('/');await page.getByText('Settings',{exact:true}).click();
 const time=page.getByLabel('Date-only task start');await expect(time).toHaveValue('');
 await time.fill('09:15');await page.getByLabel('Minutes before').fill('20');await page.getByRole('button',{name:'Save reminder times'}).click();
 await expect(page.getByText('Reminder times saved on this device.')).toBeVisible();await page.reload();await page.getByText('Settings',{exact:true}).click();await expect(time).toHaveValue('09:15');await expect(page.getByLabel('Minutes before')).toHaveValue('20');
});
test('opt-in never sends an old draft and a quota failure keeps the new ink',async({page})=>{
 let requests=0;
 await page.route('**/api/features',r=>r.fulfill({json:{googleClientId:'fixture',aiAvailable:true}}));
 await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'text/javascript',body:`window.google={accounts:{id:{initialize(o){window.cb=o.callback;},renderButton(el){const b=document.createElement('button');b.textContent='Fixture sign-in';b.onclick=()=>window.cb({credential:'fixture'});el.append(b);},disableAutoSelect(){}},oauth2:{initTokenClient(){return {};}}}};`}));
 await page.route('**/api/owner-session',r=>r.fulfill({json:{ok:true}}));
 await page.route('**/api/classify',r=>{requests++;return r.fulfill({status:429,json:{mode:'rate-limited'}});});
 await page.goto('/');await draw(page);
 await page.getByText('Settings',{exact:true}).click();await page.getByRole('button',{name:'Fixture sign-in'}).click();const autoSort=page.getByLabel('Auto-sort new ink');await expect(autoSort).toBeVisible();for(let i=0;i<3&&!await autoSort.isChecked();i++){await autoSort.click();await page.waitForTimeout(300);}await expect(autoSort).toBeChecked();
 await page.waitForTimeout(4200);expect(requests).toBe(0);await page.locator('#save').scrollIntoViewIfNeeded();await store(page,'Note');
 await page.locator('#ink').scrollIntoViewIfNeeded();await draw(page);
 await expect.poll(()=>requests,{timeout:6500}).toBe(1);await expect(page.getByText('Auto-sort is taking a break.',{exact:false})).toBeVisible();await expect(page.getByRole('button',{name:'Save capture'})).toBeEnabled();
});
