// Turns a saved note into PDF pages drawn on a canvas: text, handwriting, photo and file list.
import {makePdf,bytesToBase64} from './pdf.mjs';
import {blocksWithRuns,firstLine} from './rich.js';

const W=1240,H=1754,M=90,BODY=31,LEAD=46;
const FONT='-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Sans Devanagari",system-ui,sans-serif';

function wrap(ctx,text,maxWidth){
  const lines=[];
  for(const paragraph of String(text).split(/\r?\n/)){
    if(!paragraph.trim()){lines.push('');continue;}
    let line='';
    for(const word of paragraph.split(/\s+/)){
      const next=line?`${line} ${word}`:word;
      if(ctx.measureText(next).width<=maxWidth)line=next;
      else{if(line)lines.push(line);line=word;}
    }
    if(line)lines.push(line);
  }
  return lines;
}

function sizeLabel(bytes){
  if(!Number.isFinite(bytes)||bytes<=0)return '';
  if(bytes<1024)return `${bytes} B`;
  if(bytes<1024*1024)return `${Math.round(bytes/1024)} KB`;
  return `${(bytes/1048576).toFixed(1)} MB`;
}

async function loadImage(src){
  if(!src)return null;
  return new Promise(resolve=>{
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>resolve(null);
    img.src=src;
  });
}

function inkCanvas(strokes,width,height){
  const points=strokes.flat().filter(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y));
  if(!points.length)return null;
  const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x));
  const minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y));
  const spanX=Math.max(.05,maxX-minX),spanY=Math.max(.05,maxY-minY);
  const pad=18;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);
  ctx.strokeStyle=ctx.fillStyle='#254637';ctx.lineCap=ctx.lineJoin='round';
  const px=x=>pad+((x-minX)/spanX)*(width-pad*2);
  const py=y=>pad+((y-minY)/spanY)*(height-pad*2);
  for(const stroke of strokes){
    const clean=stroke.filter(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y));
    if(!clean.length)continue;
    if(clean.length===1){ctx.beginPath();ctx.arc(px(clean[0].x),py(clean[0].y),3,0,2*Math.PI);ctx.fill();continue;}
    let prev=clean[0];
    for(let i=1;i<clean.length;i++){
      const point=clean[i],next=clean[i+1];
      const pressure=Math.min(1,Math.max(0,((point.p??.5)+(prev.p??.5))/2));
      ctx.lineWidth=2.2+5.5*Math.pow(pressure,.8);
      ctx.beginPath();
      ctx.moveTo(px((prev.x+point.x)/2),py((prev.y+point.y)/2));
      if(next)ctx.quadraticCurveTo(px(point.x),py(point.y),px((point.x+next.x)/2),py((point.y+next.y)/2));
      else ctx.lineTo(px(point.x),py(point.y));
      ctx.stroke();
      prev=point;
    }
  }
  return {canvas,aspect:spanY/spanX};
}

function inkToJpeg(strokes){
  if(!strokes?.length)return null;
  const drawn=inkCanvas(strokes,W-M*2,520);
  if(!drawn)return null;
  return drawn.canvas.toDataURL('image/jpeg',0.9);
}

function fontFor(run,size){const style=run.italic?'italic ':'';const weight=run.bold?'700':'400';return `${style}${weight} ${size}px ${FONT}`;}

function layoutRuns(ctx,runs,size,maxWidth){
  const words=[];
  for(const run of runs){
    const font=fontFor(run,size);
    for(const piece of String(run.text).split(/(\s+)/)){
      if(!piece)continue;
      if(/^\s+$/.test(piece)){words.push({space:true,text:' ',font});continue;}
      words.push({space:false,text:piece,font,href:run.href||''});
    }
  }
  const measure=word=>{ctx.font=word.font;return ctx.measureText(word.text).width;};
  const lines=[];let line=[];let width=0;
  for(const word of words){
    if(word.space){if(width>0){line.push(word);width+=measure(word);}continue;}
    const w=measure(word);
    if(width+w>maxWidth&&line.length){lines.push(line);line=[];width=0;}
    line.push(word);width+=w;
  }
  if(line.length)lines.push(line);
  return lines.map(l=>{while(l.length&&l[l.length-1].space)l.pop();return l;});
}

function drawRunLine(ctx,line,x,y,color){
  let cx=x;
  for(const word of line){
    ctx.font=word.font;
    ctx.fillStyle=word.href?'#1c5f47':color;
    ctx.fillText(word.text,cx,y);
    const w=ctx.measureText(word.text).width;
    if(word.href){ctx.strokeStyle='#1c5f47';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(cx,y+4);ctx.lineTo(cx+w,y+4);ctx.stroke();}
    cx+=w;
  }
  return cx;
}

export async function noteToPdf(record,{title='Takhti note'}={}){
  const pages=[];
  let canvas=document.createElement('canvas');
  canvas.width=W;canvas.height=H;
  let ctx=canvas.getContext('2d');
  const flush=()=>{pages.push({jpeg:canvas.toDataURL('image/jpeg',0.88),width:W,height:H});canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');};
  const paintBackground=()=>{ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);};
  const need=(extra)=>{if(y+extra>H-M){flush();paintBackground();y=M;}};
  paintBackground();
  let y=M;

  ctx.fillStyle='#202a24';
  ctx.font=`700 46px ${FONT}`;
  for(const line of wrap(ctx,record.title||firstLine(record.body)||'Untitled',W-M*2)){need(58);ctx.fillText(line,M,y+40);y+=58;}
  y+=6;
  ctx.font=`400 24px ${FONT}`;
  ctx.fillStyle='#5b6b61';
  const meta=[record.kind,record.due?`due ${record.due}`:'',new Date(record.createdAt).toLocaleString()].filter(Boolean).join('  ·  ');
  for(const line of wrap(ctx,meta,W-M*2)){need(32);ctx.fillText(line,M,y+22);y+=32;}
  y+=26;

  const ink=inkToJpeg(record.strokes);
  if(ink){
    const img=await loadImage(ink);
    if(img){
      const drawW=W-M*2, drawH=Math.round(drawW*img.height/img.width);
      need(drawH+24);
      ctx.drawImage(img,M,y,drawW,drawH);
      y+=drawH+28;
    }
  }

  const richRows=blocksWithRuns(record.body||'');
  if(richRows.length){
    for(const row of richRows){
      if(row.type==='h1'||row.type==='h2'||row.type==='h3'){
        const size=row.type==='h1'?38:row.type==='h2'?34:31;
        const runs=row.runs.map(run=>({...run,bold:true}));
        for(const line of layoutRuns(ctx,runs,size,W-M*2)){
          need(size+18);
          drawRunLine(ctx,line,M,y+size,'#202a24');
          y+=size+18;
        }
        y+=6;continue;
      }
      if(row.type==='li'){
        ctx.font=`400 ${BODY}px ${FONT}`;
        const indent=Math.max(26,Math.round(ctx.measureText(row.marker).width)+16);
        for(const line of layoutRuns(ctx,row.runs,BODY,W-M*2-indent)){
          need(LEAD);
          if(row.marker){ctx.font=`400 ${BODY}px ${FONT}`;ctx.fillStyle='#3d4b43';ctx.fillText(row.marker,M,y+BODY);}
          drawRunLine(ctx,line,M+indent,y+BODY,'#3d4b43');
          y+=LEAD;
        }
        continue;
      }
      for(const line of layoutRuns(ctx,row.runs,BODY,W-M*2)){
        need(LEAD);
        drawRunLine(ctx,line,M,y+BODY,'#3d4b43');
        y+=LEAD;
      }
      y+=12;
    }
    y+=14;
  }

  if(record.photo){
    const img=await loadImage(record.photo);
    if(img){
      const drawW=W-M*2, drawH=Math.round(drawW*img.height/img.width);
      const scale=drawH>620?620/drawH:1;
      need(Math.round(drawH*scale)+24);
      ctx.drawImage(img,M,y,Math.round(drawW*scale),Math.round(drawH*scale));
      y+=Math.round(drawH*scale)+28;
    }
  }

  const files=Array.isArray(record.attachments)?record.attachments:[];
  if(files.length){
    ctx.fillStyle='#202a24';
    ctx.font=`700 30px ${FONT}`;
    need(48);ctx.fillText('Files',M,y+30);y+=48;
    ctx.font=`400 26px ${FONT}`;
    for(const file of files){
      const label=`${file.name||'file'}${sizeLabel(file.size)?'  ·  '+sizeLabel(file.size):''}`;
      for(const line of wrap(ctx,`• ${label}`,W-M*2)){need(38);ctx.fillStyle='#3d4b43';ctx.fillText(line,M,y+26);y+=38;}
    }
    y+=10;
  }

  ctx.fillStyle='#8a9a90';
  ctx.font=`400 20px ${FONT}`;
  need(30);ctx.fillText('Exported from Takhti',M,H-M+10);
  pages.push({jpeg:canvas.toDataURL('image/jpeg',0.88),width:W,height:H});

  const bytes=makePdf({pages,title});
  return {base64:bytesToBase64(bytes),pageCount:pages.length};
}
