import {expect,test} from '@playwright/test';
test.use({serviceWorkers:'block'});
test('a failed settings load shows the error instead of an empty panel',async({page})=>{
  await page.route('**/connections.mjs',route=>route.fulfill({status:500,contentType:'text/javascript',body:'throw new Error("offline")'}));
  await page.goto('/');
  await expect.poll(()=>page.evaluate(()=>{
    const panel=document.getElementById('cloud-state');
    return {shown:!panel.hidden,text:panel.textContent.slice(0,120),inDetails:!!panel.closest('details')};
  }),{timeout:6000}).toMatchObject({shown:true});
  const state=await page.evaluate(()=>{const panel=document.getElementById('cloud-state');return {shown:!panel.hidden,text:panel.textContent.slice(0,120)};});
  expect(state.text).toContain('Settings could not load');
  await page.evaluate(()=>{const d=document.getElementById('takhti-settings');if(d)d.open=true;});
  await page.screenshot({path:'/downloads/settings-guard.png'});
});
