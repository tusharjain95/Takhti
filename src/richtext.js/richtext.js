// Rich note body: a small, strict subset of HTML, rebuilt node by node.
// Nothing from a note can inject markup, attributes or script, because every
// allowed node is re-created from escaped text rather than copied.
const LIMIT=20000;
const blockNames=new Set(['h1','h2','h3','p','ul','ol','li']);

export function escapeText(value){
  return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

export function safeHref(value){
  const raw=String(value??'').trim().slice(0,2000);
  if(!raw)return '';
  if(/^(https?:\/\/|mailto:)/i.test(raw))return raw;
  if(/^[\w-]+(\.[\w-]+)+(\/|$|\?|#)/i.test(raw))return `https://${raw}`;
  return '';
}

function inline(node){
  let html='';
  for(const child of node.childNodes){
    if(child.nodeType===3){html+=escapeText(child.nodeValue);continue;}
    if(child.nodeType!==1)continue;
    const tag=child.tagName.toLowerCase();
    if(tag==='br'){html+='<br>';continue;}
    const inner=inline(child);
    if(!inner)continue;
    if(tag==='strong'||tag==='b')html+=`<strong>${inner}</strong>`;
    else if(tag==='em'||tag==='i')html+=`<em>${inner}</em>`;
    else if(tag==='a'){
      const href=safeHref(child.getAttribute('href'));
      html+=href?`<a href="${escapeText(href)}" target="_blank" rel="noreferrer noopener">${inner}</a>`:inner;
    }
    else if(blockNames.has(tag))html+=` ${inline(child)}`;
    else html+=inner;
  }
  return html;
}

function listBlock(node,out){
  const ordered=node.tagName.toLowerCase()==='ol';
  const items=[];
  for(const child of node.children){
    const tag=child.tagName.toLowerCase();
    if(tag!=='li'){const nested=[];collect(child,nested);out.push(...nested);continue;}
    const body=inline(child).trim();
    if(!body)continue;
    const check=child.classList.contains('check')||child.hasAttribute('data-check');
    items.push(check
      ?`<li class="check" data-checked="${child.getAttribute('data-checked')==='true'?'true':'false'}">${body}</li>`
      :`<li>${body}</li>`);
  }
  if(items.length)out.push(`<${ordered?'ol':'ul'}>${items.join('')}</${ordered?'ol':'ul'}>`);
}

function collect(node,out){
  for(const child of node.childNodes){
    if(child.nodeType===3){const text=child.nodeValue;if(text.trim())out.push(`<p>${escapeText(text)}</p>`);continue;}
    if(child.nodeType!==1)continue;
    const tag=child.tagName.toLowerCase();
    if(tag==='ul'||tag==='ol'){listBlock(child,out);continue;}
    if(tag==='h1'||tag==='h2'||tag==='h3'){const body=inline(child).trim();if(body)out.push(`<${tag}>${body}</${tag}>`);continue;}
    if(tag==='p'||tag==='li'){const body=inline(child).trim();if(body)out.push(`<p>${body}</p>`);continue;}
    if(tag==='script'||tag==='style'||tag==='template')continue;
    collect(child,out);
  }
}

export function sanitizeRich(html){
  const source=String(html??'').slice(0,LIMIT);
  if(!source.trim())return '';
  const doc=new DOMParser().parseFromString(`<body>${source}</body>`,'text/html');
  const out=[];
  collect(doc.body,out);
  return out.join('').slice(0,LIMIT);
}

export function blocks(html){
  const clean=sanitizeRich(html);
  if(!clean)return [];
  const doc=new DOMParser().parseFromString(`<body>${clean}</body>`,'text/html');
  const rows=[];
  for(const node of doc.body.children){
    const tag=node.tagName.toLowerCase();
    if(tag==='ul'||tag==='ol'){
      const ordered=tag==='ol';
      [...node.children].forEach((li,index)=>{
        const check=li.classList.contains('check');
        const marker=check?(li.getAttribute('data-checked')==='true'?'☑':'☐'):ordered?`${index+1}.`:'•';
        rows.push({type:'li',marker,text:li.textContent.trim()});
      });
      continue;
    }
    rows.push({type:tag,marker:'',text:node.textContent.trim()});
  }
  return rows.filter(row=>row.text||row.marker);
}

export function richToText(html){
  return blocks(html).map(row=>row.type==='li'?`${row.marker} ${row.text}`:row.text).join('\n');
}

export function firstLine(html){
  const row=blocks(html).find(r=>r.text.trim());
  return row?row.text.trim().slice(0,80):'';
}

export function isEmptyRich(html){
  return !richToText(html).trim();
}
