import {expect,test} from '@playwright/test';
test('a saved capture can be deleted from the detail dialog and stays deleted after reload',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.locator('#caption').fill('Delete me');await page.getByRole('button',{name:'Save capture'}).click();
 await page.getByRole('radio',{name:'Note',exact:true}).check();await page.getByRole('button',{name:'Save to notebook'}).click();
 await expect(page.locator('#count')).toHaveText('1 saved');
 await page.locator('#records .entry').first().click();
 await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('Delete me');
 await page.getByRole('button',{name:'Delete',exact:true}).click();
 await expect(page.locator('#count')).toHaveText('0 saved');
 await page.reload();
 await expect(page.locator('#count')).toHaveText('0 saved');
 expect(errors).toEqual([]);
});
