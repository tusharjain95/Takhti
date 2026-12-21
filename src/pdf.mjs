// Minimal PDF writer: pages arrive as JPEG images, one image per page.
// Rendering text to an image keeps Hindi, Hinglish and English identical to the app,
// and lets ink and photos sit on the page without embedding fonts.
function latin1(text){const out=new Uint8Array(text.length);for(let i=0;i<text.length;i++)out[i]=text.charCodeAt(i)&0xff;return out;}
function base64ToBytes(b64){const bin=atob(b64);const out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;}
function num(n){return (Math.round(n*100)/100).toString();}

export function makePdf({pages,title='Takhti note',createdAt=new Date().toISOString()}){
  if(!Array.isArray(pages)||!pages.length)throw new Error('Nothing to export yet.');
  const pageWidth=595.28, pageHeight=841.89;
  const objects=[]; // 1-based
  const push=(chunks)=>{objects.push(chunks);return objects.length;};

  const catalogRef=1, pagesRef=2;
  push(null);push(null);
  const pageRefs=[];
  for(const page of pages){
    const img=base64ToBytes(String(page.jpeg).replace(/^data:image\/jpeg;base64,/,''));
    const imgRef=push([`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`,img,'\nendstream']);
    const content=`q ${num(pageWidth)} 0 0 ${num(pageHeight)} 0 0 cm /Im0 Do Q`;
    const contentRef=push([`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
    pageRefs.push(push([`<< /Type /Page /Parent ${pagesRef} 0 R /MediaBox [0 0 ${num(pageWidth)} ${num(pageHeight)}] /Resources << /XObject << /Im0 ${imgRef} 0 R >> >> /Contents ${contentRef} 0 R >>`]));
  }
  objects[catalogRef-1]=[`<< /Type /Catalog /Pages ${pagesRef} 0 R >>`];
  objects[pagesRef-1]=[`<< /Type /Pages /Count ${pageRefs.length} /Kids [${pageRefs.map(r=>`${r} 0 R`).join(' ')}] >>`];
  const infoRef=push([`<< /Title (${String(title).replace(/[()\\]/g,m=>'\\'+m).slice(0,200)}) /Producer (Takhti) /CreationDate (D:${createdAt.replace(/[-:T]/g,'').slice(0,14)}) >>`]);

  const chunks=[latin1('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n')];
  let length=chunks[0].length;
  const offsets=[];
  objects.forEach((body,index)=>{
    offsets[index]=length;
    const head=latin1(`${index+1} 0 obj\n`);
    chunks.push(head);length+=head.length;
    for(const part of body){
      const bytes=typeof part==='string'?latin1(part):part;
      chunks.push(bytes);length+=bytes.length;
    }
    const tail=latin1('\nendobj\n');
    chunks.push(tail);length+=tail.length;
  });
  const xrefAt=length;
  let xref=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
  for(const offset of offsets)xref+=`${String(offset).padStart(10,'0')} 00000 n \n`;
  xref+=`trailer\n<< /Size ${objects.length+1} /Root ${catalogRef} 0 R /Info ${infoRef} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  chunks.push(latin1(xref));

  const total=chunks.reduce((n,c)=>n+c.length,0);
  const out=new Uint8Array(total);
  let at=0;
  for(const c of chunks){out.set(c,at);at+=c.length;}
  return out;
}

export function bytesToBase64(bytes){
  let binary='';
  const step=0x8000;
  for(let i=0;i<bytes.length;i+=step)binary+=String.fromCharCode.apply(null,bytes.subarray(i,i+step));
  return btoa(binary);
}
