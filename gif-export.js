/* Local animated GIF export. No additional CDN, server or upload required. */
(() => {
    'use strict';
    const pause = () => new Promise(resolve => setTimeout(resolve, 0));
    function makePalette(rgba) {
        // Build a 5-bit RGB histogram. Median-cut boxes are weighted by pixel count.
        const counts = new Uint32Array(32768), sums = new Uint32Array(32768 * 3);
        for (let i = 0; i < rgba.length; i += 4) {
            const r = rgba[i], g = rgba[i+1], b = rgba[i+2];
            const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
            counts[k]++; sums[k*3] += r; sums[k*3+1] += g; sums[k*3+2] += b;
        }
        const entries = [];
        for (let k=0; k<counts.length; k++) if (counts[k]) entries.push({k,n:counts[k],c:[sums[k*3]/counts[k],sums[k*3+1]/counts[k],sums[k*3+2]/counts[k]]});
        function box(items) {
            const lo=[255,255,255],hi=[0,0,0]; let weight=0;
            for (const e of items) { weight+=e.n; for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],e.c[j]);hi[j]=Math.max(hi[j],e.c[j]);} }
            const ranges=hi.map((v,j)=>(v-lo[j])*[.85,1,.75][j]); const axis=ranges.indexOf(Math.max(...ranges));
            return {items,weight,axis,score:items.length>1?ranges[axis]*Math.sqrt(weight):0};
        }
        const boxes=[box(entries)];
        while(boxes.length<256) {
            let best=0; for(let i=1;i<boxes.length;i++) if(boxes[i].score>boxes[best].score) best=i;
            const x=boxes[best]; if(x.items.length<2 || !x.score) break;
            x.items.sort((a,b)=>a.c[x.axis]-b.c[x.axis]);
            let sum=0,cut=1; for(let i=0;i<x.items.length-1;i++){sum+=x.items[i].n;cut=i+1;if(sum>=x.weight/2)break;}
            boxes.splice(best,1,box(x.items.slice(0,cut)),box(x.items.slice(cut)));
        }
        const palette=new Uint8Array(768), lookup=new Uint8Array(32768);
        boxes.forEach((x,i)=>{const c=[0,0,0];for(const e of x.items){for(let j=0;j<3;j++)c[j]+=e.c[j]*e.n;lookup[e.k]=i;}for(let j=0;j<3;j++)palette[i*3+j]=Math.round(c[j]/x.weight);});
        const pixels=new Uint8Array(rgba.length/4);
        for(let i=0,j=0;i<rgba.length;i+=4,j++) pixels[j]=lookup[((rgba[i]>>3)<<10)|((rgba[i+1]>>3)<<5)|(rgba[i+2]>>3)];
        return {palette,pixels};
    }
    function lzw(pixels) {
        const output=[]; let acc=0,used=0,bits=9,next=258,dict=new Map();
        function emit(code){acc|=code<<used;used+=bits;while(used>=8){output.push(acc&255);acc>>>=8;used-=8;}}
        emit(256);
        let prefix=pixels[0];
        for(let i=1;i<pixels.length;i++){
            const k=pixels[i],key=(prefix<<8)|k,found=dict.get(key);
            if(found!==undefined){prefix=found;continue;}
            emit(prefix);
            if(next<4096){dict.set(key,next++);if(next>(1<<bits)&&bits<12)bits++;}
            else {emit(256);dict.clear();bits=9;next=258;}
            prefix=k;
        }
        emit(prefix);
        // The decoder adds one final entry after reading the final prefix.
        if(next===(1<<bits)&&bits<12)bits++;
        emit(257);if(used)output.push(acc&255);
        return Uint8Array.from(output);
    }
    class GifWriter {
        constructor(width,height,repeat){
            this.parts=[];this.size=0;
            this.add([71,73,70,56,57,97,width&255,width>>8,height&255,height>>8,0x70,0,0]);
            if(repeat!==0){const loops=repeat===Infinity?0:Math.min(65535,Math.max(1,repeat));this.add([0x21,0xff,11,78,69,84,83,67,65,80,69,50,46,48,3,1,loops&255,loops>>8,0]);}
            this.width=width;this.height=height;
        }
        add(bytes){const a=bytes instanceof Uint8Array?bytes:Uint8Array.from(bytes);this.parts.push(a);this.size+=a.length;if(this.size>256*1024*1024)throw new Error('GIF is too large to export safely. Try a shorter wallpaper.');}
        frame(rgba,delay){
            const {palette,pixels}=makePalette(rgba),w=this.width,h=this.height;
            const cs=Math.max(0,Math.min(65535,Math.round(delay/10000)));
            this.add([0x21,0xf9,4,4,cs&255,cs>>8,0,0,0x2c,0,0,0,0,w&255,w>>8,h&255,h>>8,0x87]);
            this.add(palette);this.add([8]);const data=lzw(pixels);
            // Package GIF sub-blocks in a single buffer (not thousands of Blob parts).
            const blocks=new Uint8Array(data.length+Math.ceil(data.length/255)+1);let at=0;
            for(let i=0;i<data.length;i+=255){const n=Math.min(255,data.length-i);blocks[at++]=n;blocks.set(data.subarray(i,i+n),at);at+=n;}
            this.add(blocks);
        }
        finish(){this.add([0x3b]);return new Blob(this.parts,{type:'image/gif'});}
    }
    // GIF89a reader: local palettes, interlaced rows, transparency and disposal 0–3.
    function parseGif(bytes) {
        let p=0;const fail=()=>{throw new Error('This GIF is damaged or cannot be decoded.');};
        function u8(){if(p>=bytes.length)fail();return bytes[p++];}
        function u16(){return u8()|(u8()<<8);}
        function take(n){if(p+n>bytes.length)fail();const x=bytes.subarray(p,p+n);p+=n;return x;}
        function blocks(){const chunks=[];let total=0,n;while((n=u8())){chunks.push(take(n));total+=n;}const data=new Uint8Array(total);let at=0;for(const c of chunks){data.set(c,at);at+=c.length;}return data;}
        if(!/^GIF8[79]a$/.test(String.fromCharCode(...take(6))))fail();
        const width=u16(),height=u16(),flags=u8(),bgIndex=u8();u8();
        if(!width||!height||width*height>32000000)throw new Error('This GIF wallpaper is too large to decode safely.');
        const global=flags&128?take(3*(2<<(flags&7))):null;
        let control={delay:0,disposal:0,transparent:-1},repeat=0;const frames=[];
        while(p<bytes.length){
            const marker=u8();if(marker===0x3b)break;
            if(marker===0x21){const label=u8();
                if(label===0xf9){if(u8()!==4)fail();const f=u8(),delay=u16(),t=u8();if(u8()!==0)fail();control={delay,disposal:(f>>2)&7,transparent:f&1?t:-1};}
                else if(label===0xff){const id=String.fromCharCode(...take(u8())),data=blocks();if((id==='NETSCAPE2.0'||id==='ANIMEXTS1.0')&&data.length>=3&&data[0]===1){const n=data[1]|data[2]<<8;repeat=n===0?Infinity:n;}}
                else {blocks();if(label===0x01)control={delay:0,disposal:0,transparent:-1};}
            }else if(marker===0x2c){
                const x=u16(),y=u16(),w=u16(),h=u16(),f=u8();const palette=f&128?take(3*(2<<(f&7))):global;
                if(!w||!h||w*h>32000000||!palette)fail();
                const min=u8(),data=blocks();if(min<2||min>8)fail();frames.push({x,y,w,h,interlace:!!(f&64),palette,min,data,...control});control={delay:0,disposal:0,transparent:-1};
            }else if(marker!==0)fail();
        }
        if(!frames.length)fail();return {width,height,global,bgIndex,repeat,frames};
    }
    function decodePixels(frame){
        const {min,data,w,h}=frame,clear=1<<min,end=clear+1,prefix=new Uint16Array(4096),suffix=new Uint8Array(4096),stack=new Uint8Array(4097),out=new Uint8Array(w*h);
        let next=end+1,bits=min+1,bit=0,old=-1,first=0,at=0;
        for(let i=0;i<clear;i++)suffix[i]=i;
        while(bit+bits<=data.length*8&&at<out.length){
            const byte=bit>>3,code=((data[byte]|((data[byte+1]||0)<<8)|((data[byte+2]||0)<<16))>>(bit&7))&((1<<bits)-1);bit+=bits;
            if(code===clear){next=end+1;bits=min+1;old=-1;continue;}if(code===end)break;
            if(code>next||code>=4096||(old<0&&code>=clear))throw new Error('Invalid GIF image data.');
            let c=code,n=0;if(c===next){stack[n++]=first;c=old;}
            while(c>=clear){if(c>=next||n>=4096)throw new Error('Invalid GIF dictionary.');stack[n++]=suffix[c];c=prefix[c];}
            first=suffix[c];stack[n++]=first;
            while(n&&at<out.length)out[at++]=stack[--n];
            if(old>=0&&next<4096){prefix[next]=old;suffix[next++]=first;if(next===(1<<bits)&&bits<12)bits++;}old=code;
        }
        if(at!==out.length)throw new Error('Incomplete GIF image data.');return out;
    }
    function* decodedFrames(gif){
        const {width,height,global,bgIndex,frames}=gif,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d'),image=ctx.createImageData(width,height),rgba=image.data;
        function clearArea(f){
            const opaque=f.transparent<0&&global&&bgIndex*3+2<global.length;
            for(let y=Math.max(0,f.y);y<Math.min(height,f.y+f.h);y++)for(let x=Math.max(0,f.x);x<Math.min(width,f.x+f.w);x++){
                const i=(y*width+x)*4;rgba[i]=opaque?global[bgIndex*3]:0;rgba[i+1]=opaque?global[bgIndex*3+1]:0;rgba[i+2]=opaque?global[bgIndex*3+2]:0;rgba[i+3]=opaque?255:0;
            }
        }
        clearArea({x:0,y:0,w:width,h:height,transparent:frames[0].transparent});
        for(const f of frames){
            const restore=f.disposal===3?rgba.slice():null,pixels=decodePixels(f),rows=[];
            if(f.interlace){for(const [start,step] of [[0,8],[4,8],[2,4],[1,2]])for(let y=start;y<f.h;y+=step)rows.push(y);}else for(let y=0;y<f.h;y++)rows.push(y);
            let at=0;for(const row of rows){const y=f.y+row;for(let col=0;col<f.w;col++){
                const c=pixels[at++],x=f.x+col;if(c===f.transparent||x>=width||y>=height)continue;
                const k=c*3,i=(y*width+x)*4;if(k+2>=f.palette.length)throw new Error('Invalid GIF palette.');
                rgba[i]=f.palette[k];rgba[i+1]=f.palette[k+1];rgba[i+2]=f.palette[k+2];rgba[i+3]=255;
            }}
            ctx.putImageData(image,0,0);yield {image:canvas,duration:f.delay*10000};
            if(f.disposal===2)clearArea(f);else if(restore)rgba.set(restore);
        }
    }
    function drawWallpaper(ctx,frame,fit,w,h){
        const iw=frame.width,ih=frame.height;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
        if(fit==='stretch'){ctx.drawImage(frame,0,0,w,h);return;}
        if(fit==='tile'){
            const pattern=ctx.createPattern(frame,'repeat');
            pattern.setTransform(new DOMMatrix().translate((w-iw)/2,(h-ih)/2));
            ctx.fillStyle=pattern;ctx.fillRect(0,0,w,h);
            return;
        }
        const scale=(fit==='contain'?Math.min:Math.max)(w/iw,h/ih);
        ctx.drawImage(frame,(w-iw*scale)/2,(h-ih*scale)/2,iw*scale,ih*scale);
    }
    window.StickerGifExport = {
        supported:()=>true,
        async render({src,fit,width,height,overlay,progress,signal}){
            const check=()=>{if(signal?.aborted)throw new DOMException('Export cancelled','AbortError');};
            let bytes;
            if(/^data:[^,]*;base64,/i.test(src))bytes=Uint8Array.from(atob(src.slice(src.indexOf(',')+1)),c=>c.charCodeAt(0));
            else bytes=new Uint8Array(await (await fetch(src)).arrayBuffer());
            check();const gif=parseGif(bytes),count=gif.frames.length;
            // Preserve every frame; reduce output dimensions for unusually long GIFs.
            const scale=Math.min(1,1280/Math.max(width,height),Math.sqrt(160000000/(count*width*height)));
            const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
            const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
            const ctx=canvas.getContext('2d',{willReadFrequently:true}),writer=new GifWriter(w,h,gif.repeat);
            let i=0;
            for(const frame of decodedFrames(gif)){
                check();ctx.setTransform(w/width,0,0,h/height,0,0);
                drawWallpaper(ctx,frame.image,fit,width,height);
                ctx.drawImage(overlay,0,0,width,height);
                writer.frame(ctx.getImageData(0,0,w,h).data,frame.duration);
                progress(++i,count,w,h);await pause();
            }
            check();return writer.finish();
        }
    };
})();
