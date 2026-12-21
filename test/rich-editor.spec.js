import {expect,test} from '@playwright/test';

async function store(page,caption){
  await page.locator('#caption').fill(caption);
  await page.getByRole('button',{name:'Save capture'}).click();
  await page.getByRole('radio',{name:'Note',exact:true}).check();
  await page.getByRole('button',{name:'Save to notebook'}).click();
  await page.locator('#records .entry').first().click();
  await expect(page.locator('#detail-body')).toBeVisible();
}

test('rich body: headings, bold, lists, checklist and a link survive a reload',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await store(page,'Grocery plan');
  const body=page.locator('#detail-body');
  await body.click();
  await page.keyboard.type('Weekly plan');
  await page.getByRole('button',{name:'Heading 1'}).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Buy milk and rice');
  await page.keyboard.press('Shift+Home');
  await page.getByRole('button',{name:'Bold'}).click();
  await expect(body.locator('b, strong')).toHaveCount(1);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.getByRole('button',{name:'Bulleted list'}).click();
  await page.keyboard.type('Milk');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Rice');
  await expect(body.locator('ul li')).toHaveCount(2);
  await page.keyboard.press('Enter');
  await page.getByRole('button',{name:'Checklist'}).click();
  await page.keyboard.type('Check the fridge');
  await expect(body.locator('li.check')).toHaveCount(1);
  await body.locator('li.check').click({position:{x:8,y:8}});
  await expect(body.locator('li.check')).toHaveAttribute('data-checked','true');
  await page.getByRole('button',{name:'Add a link'}).click();
  await page.locator('#link-url').fill('example.com/takhti');
  await page.getByRole('button',{name:'Add',exact:true}).click();
  await expect(body.locator('a')).toHaveAttribute('href','https://example.com/takhti');
  await page.getByRole('button',{name:'Close'}).click();
  await page.reload();
  await page.locator('#records .entry').first().click();
  await expect(page.locator('#detail-body h1')).toHaveText('Weekly plan');
  await expect(page.locator('#detail-body')).toContainText('Buy milk and rice');
  await expect(page.locator('#detail-body b, #detail-body strong').first()).toBeVisible();
  await expect(page.locator('#detail-body ul li:not(.check)')).toHaveCount(2);
  await expect(page.locator('#detail-body li.check')).toHaveAttribute('data-checked','true');
  await expect(page.locator('#detail-body a')).toHaveAttribute('href','https://example.com/takhti');
  expect(errors).toEqual([]);
});

test('the body refuses injected markup, script and unsafe links',async({page})=>{
  await page.goto('/');
  await store(page,'Safe note');
  await page.evaluate(()=>{
    const box=document.querySelector('#detail-body');
    box.innerHTML='<img src=x onerror="window.__x=1"><p onclick="window.__x=2">plain words</p><script>window.__x=3</script><a href="javascript:window.__x=4">bad link</a>';
    box.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.getByRole('button',{name:'Close'}).click();
  await page.locator('#records .entry').first().click();
  const body=page.locator('#detail-body');
  await expect(body).toContainText('plain words');
  await expect(body.locator('img')).toHaveCount(0);
  await expect(body.locator('script')).toHaveCount(0);
  await expect(body.locator('p[onclick]')).toHaveCount(0);
  await expect(body.locator('a')).toHaveCount(0);
  const stored=await page.evaluate(()=>JSON.stringify(localStorage));
  expect(stored).not.toContain('<img');
  expect(stored).not.toContain('onclick');
  expect(stored).not.toContain('javascript:');
});

test('an old note with only a caption still opens and keeps its text',async({page})=>{
  await page.goto('/');
  await page.locator('#caption').fill('Picked up the draft');
  await page.getByRole('button',{name:'Save capture'}).click();
  await page.getByRole('radio',{name:'Breadcrumb',exact:true}).check();
  await page.getByRole('button',{name:'Save to notebook'}).click();
  await page.locator('#records .entry').first().click();
  await expect(page.locator('#detail-title')).toHaveText('Picked up the draft');
  await expect(page.locator('#detail-body')).toHaveText('');
  await page.locator('#detail-body').click();
  await page.keyboard.type('Next step is the outline.');
  await expect(page.locator('#detail-body')).toContainText('Next step is the outline.');
  await page.getByRole('button',{name:'Close'}).click();
  await page.waitForTimeout(400);
  await page.reload();
  await page.locator('#records .entry').first().click();
  await expect(page.locator('#detail-title')).toHaveText('Picked up the draft');
  await expect(page.locator('#detail-body')).toContainText('Next step is the outline.');
});

test('inline bold and italic survive as runs for the PDF',async({page})=>{
  await page.goto('/');
  const rows=await page.evaluate(async()=>{
    const m=await import('/rich.js');
    return m.blocksWithRuns('<h1>Title</h1><p>plain <strong>bold</strong> <em>slanted</em> <strong><em>both</em></strong> <a href="https://example.test">a link</a></p><ul><li><strong>item</strong></li></ul><ol><li>step</li></ol>');
  });
  const flat=rows.flatMap(row=>row.runs);
  expect(flat.some(run=>run.text==='bold'&&run.bold&&!run.italic)).toBeTruthy();
  expect(flat.some(run=>run.text==='slanted'&&run.italic&&!run.bold)).toBeTruthy();
  expect(flat.some(run=>run.text==='a link'&&run.href==='https://example.test')).toBeTruthy();
  expect(flat.some(run=>run.text==='both'&&run.bold&&run.italic)).toBeTruthy();
  expect(rows.find(row=>row.type==='li').marker).toBe('\u2022');
  expect(rows.filter(row=>row.type==='li')[1].marker).toBe('1.');
});
