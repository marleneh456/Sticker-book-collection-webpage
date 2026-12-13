/* Local animated GIF export. No additional CDN, server or upload required. */
(() => {
    'use strict';

    const pause = () => new Promise(resolve => setTimeout(resolve, 0));

    function makePalette(rgba) {
        const counts = new Uint32Array(32768), sums = new Uint32Array(32768 * 3);
        for (let i = 0; i < rgba.length; i += 4) {
            const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
            const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
            counts[k]++;
            sums[k * 3] += r;
            sums[k * 3 + 1] += g;
            sums[k * 3 + 2] += b;
        }
        const entries = [];
        for (let k = 0; k < counts.length; k++) {
            if (counts[k]) entries.push({ k, n: counts[k], c: [sums[k * 3] / counts[k], sums[k * 3 + 1] / counts[k], sums[k * 3 + 2] / counts[k]] });
        }
        function box(items) {
            const lo = [255, 255, 255], hi = [0, 0, 0];
            let weight = 0;
            for (const e of items) {
                weight += e.n;
                for (let j = 0; j < 3; j++) {
                    lo[j] = Math.min(lo[j], e.c[j]);
                    hi[j] = Math.max(hi[j], e.c[j]);
                }
            }
            const ranges = hi.map((v, j) => (v - lo[j]) * [.85, 1, .75][j]);
            const axis = ranges.indexOf(Math.max(...ranges));
            return { items, weight, axis, score: items.length > 1 ? ranges[axis] * Math.sqrt(weight) : 0 };
        }
        const boxes = [box(entries)];
        while (boxes.length < 256) {
            let best = 0;
            for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[best].score) best = i;
            const x = boxes[best];
            if (x.items.length < 2 || !x.score) break;
            x.items.sort((a, b) => a.c[x.axis] - b.c[x.axis]);
            let sum = 0, cut = 1;
            for (let i = 0; i < x.items.length - 1; i++) {
                sum += x.items[i].n;
                cut = i + 1;
                if (sum >= x.weight / 2) break;
            }
            boxes.splice(best, 1, box(x.items.slice(0, cut)), box(x.items.slice(cut)));
        }
        const palette = new Uint8Array(768), lookup = new Uint8Array(32768);
        boxes.forEach((x, i) => {
            const c = [0, 0, 0];
            for (const e of x.items) {
                for (let j = 0; j < 3; j++) c[j] += e.c[j] * e.n;
                lookup[e.k] = i;
            }
            for (let j = 0; j < 3; j++) palette[i * 3 + j] = Math.round(c[j] / x.weight);
        });
        const pixels = new Uint8Array(rgba.length / 4);
        for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
            pixels[j] = lookup[((rgba[i] >> 3) << 10) | ((rgba[i + 1] >> 3) << 5) | (rgba[i + 2] >> 3)];
        }
        return { palette, pixels };
    }

    function lzw(pixels) {
        const output = [];
        let acc = 0, used = 0, bits = 9, next = 258;
        const dict = new Map();
        function emit(code) {
            acc |= code << used;
            used += bits;
            while (used >= 8) {
                output.push(acc & 255);
                acc >>>= 8;
                used -= 8;
            }
        }
        emit(256);
        let prefix = pixels[0] ?? 0;
        for (let i = 1; i < pixels.length; i++) {
            const k = pixels[i], key = (prefix << 8) | k, found = dict.get(key);
            if (found !== undefined) {
                prefix = found;
                continue;
            }
            emit(prefix);
            if (next < 4096) {
                dict.set(key, next++);
                if (next > (1 << bits) && bits < 12) bits++;
            } else {
                emit(256);
                dict.clear();
                bits = 9;
                next = 258;
            }
            prefix = k;
        }
        emit(prefix);
        if (next === (1 << bits) && bits < 12) bits++;
        emit(257);
        if (used) output.push(acc & 255);
        return Uint8Array.from(output);
    }

    class GifWriter {
        constructor(width, height, repeat) {
            this.parts = [];
            this.size = 0;
            this.width = width;
            this.height = height;
            this.add([71, 73, 70, 56, 57, 97, width & 255, width >> 8, height & 255, height >> 8, 0x70, 0, 0]);
            if (repeat !== 0) {
                const loops = repeat === Infinity ? 0 : Math.min(65535, Math.max(1, repeat));
                this.add([0x21, 0xff, 11, 78, 69, 84, 83, 67, 65, 80, 69, 50, 46, 48, 3, 1, loops & 255, loops >> 8, 0]);
            }
        }
        add(bytes) {
            const a = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
            this.parts.push(a);
            this.size += a.length;
            if (this.size > 256 * 1024 * 1024) throw new Error('GIF is too large to export safely. Try a shorter animation.');
        }
        frame(rgba, delay) {
            const { palette, pixels } = makePalette(rgba), w = this.width, h = this.height;
            const cs = Math.max(1, Math.min(65535, Math.round((delay || 100) / 10)));
            this.add([0x21, 0xf9, 4, 4, cs & 255, cs >> 8, 0, 0, 0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0x87]);
            this.add(palette);
            this.add([8]);
            const data = lzw(pixels);
            const blocks = new Uint8Array(data.length + Math.ceil(data.length / 255) + 1);
            let at = 0;
            for (let i = 0; i < data.length; i += 255) {
                const n = Math.min(255, data.length - i);
                blocks[at++] = n;
                blocks.set(data.subarray(i, i + n), at);
                at += n;
            }
            this.add(blocks);
        }
        finish() {
            this.add([0x3b]);
            return new Blob(this.parts, { type: 'image/gif' });
        }
    }

    function parseGif(bytes) {
        let p = 0;
        const fail = () => { throw new Error('This GIF is damaged or cannot be decoded.'); };
        function u8() { if (p >= bytes.length) fail(); return bytes[p++]; }
        function u16() { return u8() | (u8() << 8); }
        function take(n) { if (p + n > bytes.length) fail(); const x = bytes.subarray(p, p + n); p += n; return x; }
        function blocks() {
            const chunks = [];
            let total = 0, n;
            while ((n = u8())) { chunks.push(take(n)); total += n; }
            const data = new Uint8Array(total);
            let at = 0;
            for (const c of chunks) { data.set(c, at); at += c.length; }
            return data;
        }
        if (!/^GIF8[79]a$/.test(String.fromCharCode(...take(6)))) fail();
        const width = u16(), height = u16(), flags = u8(), bgIndex = u8();
        u8();
        if (!width || !height || width * height > 32000000) throw new Error('This GIF is too large to decode safely.');
        const global = flags & 128 ? take(3 * (2 << (flags & 7))) : null;
        let control = { delay: 0, disposal: 0, transparent: -1 }, repeat = 0;
        const frames = [];
        while (p < bytes.length) {
            const marker = u8();
            if (marker === 0x3b) break;
            if (marker === 0x21) {
                const label = u8();
                if (label === 0xf9) {
                    if (u8() !== 4) fail();
                    const f = u8(), delay = u16(), t = u8();
                    if (u8() !== 0) fail();
                    control = { delay, disposal: (f >> 2) & 7, transparent: f & 1 ? t : -1 };
                } else if (label === 0xff) {
                    const id = String.fromCharCode(...take(u8())), data = blocks();
                    if ((id === 'NETSCAPE2.0' || id === 'ANIMEXTS1.0') && data.length >= 3 && data[0] === 1) {
                        const n = data[1] | (data[2] << 8);
                        repeat = n === 0 ? Infinity : n;
                    }
                } else {
                    blocks();
                    if (label === 0x01) control = { delay: 0, disposal: 0, transparent: -1 };
                }
            } else if (marker === 0x2c) {
                const x = u16(), y = u16(), w = u16(), h = u16(), f = u8();
                const palette = f & 128 ? take(3 * (2 << (f & 7))) : global;
                if (!w || !h || w * h > 32000000 || !palette) fail();
                const min = u8(), data = blocks();
                if (min < 2 || min > 8) fail();
                frames.push({ x, y, w, h, interlace: !!(f & 64), palette, min, data, ...control });
                control = { delay: 0, disposal: 0, transparent: -1 };
            } else if (marker !== 0) {
                fail();
            }
        }
        if (!frames.length) fail();
        return { width, height, global, bgIndex, repeat, frames };
    }

    function decodePixels(frame) {
        const { min, data, w, h } = frame;
        const clear = 1 << min, end = clear + 1;
        const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097), out = new Uint8Array(w * h);
        let next = end + 1, bits = min + 1, bit = 0, old = -1, first = 0, at = 0;
        for (let i = 0; i < clear; i++) suffix[i] = i;
        while (bit + bits <= data.length * 8 && at < out.length) {
            const byte = bit >> 3;
            const code = ((data[byte] | ((data[byte + 1] || 0) << 8) | ((data[byte + 2] || 0) << 16)) >> (bit & 7)) & ((1 << bits) - 1);
            bit += bits;
            if (code === clear) { next = end + 1; bits = min + 1; old = -1; continue; }
            if (code === end) break;
            if (code > next || code >= 4096 || (old < 0 && code >= clear)) throw new Error('Invalid GIF image data.');
            let c = code, n = 0;
            if (c === next) { stack[n++] = first; c = old; }
            while (c >= clear) {
                if (c >= next || n >= 4096) throw new Error('Invalid GIF dictionary.');
                stack[n++] = suffix[c];
                c = prefix[c];
            }
            first = suffix[c];
            stack[n++] = first;
            while (n && at < out.length) out[at++] = stack[--n];
            if (old >= 0 && next < 4096) {
                prefix[next] = old;
                suffix[next++] = first;
                if (next === (1 << bits) && bits < 12) bits++;
            }
            old = code;
        }
        if (at !== out.length) throw new Error('Incomplete GIF image data.');
        return out;
    }

    function decodeFrames(gif) {
        const { width, height, global, bgIndex, frames } = gif;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        const image = ctx.createImageData(width, height);
        const rgba = image.data;
        function clearArea(f) {
            const opaque = f.transparent < 0 && global && bgIndex * 3 + 2 < global.length;
            for (let y = Math.max(0, f.y); y < Math.min(height, f.y + f.h); y++) {
                for (let x = Math.max(0, f.x); x < Math.min(width, f.x + f.w); x++) {
                    const i = (y * width + x) * 4;
                    rgba[i] = opaque ? global[bgIndex * 3] : 0;
                    rgba[i + 1] = opaque ? global[bgIndex * 3 + 1] : 0;
                    rgba[i + 2] = opaque ? global[bgIndex * 3 + 2] : 0;
                    rgba[i + 3] = opaque ? 255 : 0;
                }
            }
        }
        clearArea({ x: 0, y: 0, w: width, h: height, transparent: frames[0].transparent });
        const decoded = [];
        for (const f of frames) {
            const restore = f.disposal === 3 ? rgba.slice() : null;
            const pixels = decodePixels(f), rows = [];
            if (f.interlace) {
                for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = start; y < f.h; y += step) rows.push(y);
            } else {
                for (let y = 0; y < f.h; y++) rows.push(y);
            }
            let at = 0;
            for (const row of rows) {
                const y = f.y + row;
                for (let col = 0; col < f.w; col++) {
                    const c = pixels[at++], x = f.x + col;
                    if (c === f.transparent || x >= width || y >= height) continue;
                    const k = c * 3, i = (y * width + x) * 4;
                    if (k + 2 >= f.palette.length) throw new Error('Invalid GIF palette.');
                    rgba[i] = f.palette[k];
                    rgba[i + 1] = f.palette[k + 1];
                    rgba[i + 2] = f.palette[k + 2];
                    rgba[i + 3] = 255;
                }
            }
            ctx.putImageData(image, 0, 0);
            const frameCanvas = document.createElement('canvas');
            frameCanvas.width = width;
            frameCanvas.height = height;
            frameCanvas.getContext('2d').drawImage(canvas, 0, 0);
            decoded.push({ image: frameCanvas, duration: Math.max(20, (f.delay || 10) * 10) });
            if (f.disposal === 2) clearArea(f); else if (restore) rgba.set(restore);
        }
        return decoded;
    }

    async function loadBytes(src) {
        if (/^data:[^,]*;base64,/i.test(src)) {
            return Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), c => c.charCodeAt(0));
        }
        const response = await fetch(src);
        return new Uint8Array(await response.arrayBuffer());
    }

    async function loadAnimation(src) {
        const bytes = await loadBytes(src);
        const gif = parseGif(bytes);
        const frames = decodeFrames(gif);
        const cycleDuration = frames.reduce((sum, frame) => sum + (frame.duration || 100), 0) || 100;
        return { src, frames, repeat: gif.repeat, cycleDuration };
    }

    function loadStaticImage(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.decoding = 'sync';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Could not decode one of the page images.'));
            img.src = src;
        });
    }

    function drawWallpaper(ctx, frame, fit, w, h) {
        const iw = frame.width, ih = frame.height;
        if (fit === 'stretch') {
            ctx.drawImage(frame, 0, 0, w, h);
            return;
        }
        if (fit === 'tile') {
            const pattern = ctx.createPattern(frame, 'repeat');
            if (pattern?.setTransform) pattern.setTransform(new DOMMatrix().translate((w - iw) / 2, (h - ih) / 2));
            ctx.fillStyle = pattern || '#fff';
            ctx.fillRect(0, 0, w, h);
            return;
        }
        const scale = (fit === 'contain' ? Math.min : Math.max)(w / iw, h / ih);
        ctx.drawImage(frame, (w - iw * scale) / 2, (h - ih * scale) / 2, iw * scale, ih * scale);
    }

    function applyItemTransform(ctx, item, draw) {
        ctx.save();
        ctx.translate(item.left + item.width / 2, item.top + item.height / 2);
        const m = item.matrix || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        ctx.translate(-item.width / 2, -item.height / 2);
        draw();
        ctx.restore();
    }

    function drawTextItem(ctx, item) {
        applyItemTransform(ctx, item, () => {
            ctx.font = item.font;
            ctx.fillStyle = item.color;
            ctx.textBaseline = 'alphabetic';
            const text = item.text.replace(/\s+/g, ' ');
            const metrics = ctx.measureText(text);
            const fontSize = item.fontSize || parseFloat(String(item.font).match(/(\d+(?:\.\d+)?)px/)?.[1] || '16');
            const ascent = metrics.fontBoundingBoxAscent || fontSize * 0.8;
            const descent = metrics.fontBoundingBoxDescent || fontSize * 0.2;
            const y = (item.height - (ascent + descent)) / 2 + ascent;
            const shadowString = item.textShadow || 'none';
            const shadows = shadowString === 'none' ? [] : shadowString.match(/(?:rgba?\([^)]*\)|#[0-9a-f]+|[a-z]+)\s+-?[\d.]+px\s+-?[\d.]+px(?:\s+[\d.]+px)?/gi) || [];
            for (const shadow of shadows.reverse()) {
                const parts = shadow.match(/-?[\d.]+px/g) || [];
                if (parts.length < 2) continue;
                const color = shadow.slice(0, shadow.indexOf(parts[0])).trim();
                ctx.shadowColor = color;
                ctx.shadowOffsetX = parseFloat(parts[0]);
                ctx.shadowOffsetY = parseFloat(parts[1]);
                ctx.shadowBlur = parseFloat(parts[2]) || 0;
                ctx.fillText(text, 0, y);
            }
            ctx.shadowColor = 'transparent';
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;
            ctx.shadowBlur = 0;
            const stroke = item.strokeWidth || 0;
            if (stroke) {
                ctx.lineWidth = stroke;
                ctx.strokeStyle = item.strokeColor;
                ctx.strokeText(text, 0, y);
            }
            ctx.fillText(text, 0, y);
        });
    }

    function drawImageItem(ctx, item, image) {
        applyItemTransform(ctx, item, () => {
            ctx.drawImage(image, item.innerLeft, item.innerTop, item.innerWidth, item.innerHeight);
        });
    }

    function gcd(a, b) {
        a = Math.round(Math.abs(a));
        b = Math.round(Math.abs(b));
        while (b) [a, b] = [b, a % b];
        return a || 1;
    }

    function lcm(a, b) {
        return Math.abs(a / gcd(a, b) * b);
    }

    function chooseTimelineDuration(animations) {
        const cycles = animations.map(animation => Math.max(20, Math.round(animation.cycleDuration || 100)));
        let total = cycles[0] || 100;
        for (let i = 1; i < cycles.length; i++) {
            total = lcm(total, cycles[i]);
            if (!Number.isFinite(total) || total > 12000) {
                total = Math.max(...cycles);
                break;
            }
        }
        return Math.max(20, Math.min(total, 12000));
    }

    function frameAt(animation, time) {
        if (!animation.frames.length) return null;
        if (animation.frames.length === 1) return animation.frames[0];
        const cycle = animation.cycleDuration || 100;
        if (animation.repeat !== Infinity && Number.isFinite(animation.repeat) && time >= cycle * animation.repeat) {
            return animation.frames[animation.frames.length - 1];
        }
        let local = cycle ? time % cycle : 0;
        for (const frame of animation.frames) {
            const duration = Math.max(20, frame.duration || 100);
            if (local < duration) return frame;
            local -= duration;
        }
        return animation.frames[animation.frames.length - 1];
    }

    function collectTimeline(animations, totalDuration) {
        const set = new Set([0, totalDuration]);
        for (const animation of animations) {
            const cycle = animation.cycleDuration || 100;
            let cycleStart = 0;
            const repeats = animation.repeat === Infinity ? Math.ceil(totalDuration / cycle) : Math.max(1, Math.min(animation.repeat || 1, Math.ceil(totalDuration / cycle)));
            for (let r = 0; r < repeats && cycleStart < totalDuration; r++, cycleStart += cycle) {
                let t = cycleStart;
                for (const frame of animation.frames) {
                    if (t >= totalDuration) break;
                    set.add(t);
                    t += Math.max(20, frame.duration || 100);
                }
            }
        }
        const times = [...set].filter(value => value >= 0 && value <= totalDuration).sort((a, b) => a - b);
        const compact = [];
        for (const value of times) {
            if (!compact.length || value !== compact[compact.length - 1]) compact.push(value);
        }
        return compact;
    }

    async function renderComposite({ width, height, background, items, progress, signal }) {
        const check = () => { if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError'); };
        const animationSources = [];
        const staticSources = new Map();

        if (background?.type === 'gif') animationSources.push({ kind: 'background', fit: background.fit || 'cover', animation: await loadAnimation(background.src) });
        else if (background?.type === 'image') staticSources.set(`background:${background.src}`, await loadStaticImage(background.src));

        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.type === 'image') {
                staticSources.set(`item:${i}`, await loadStaticImage(item.src));
            } else if (item.type === 'gif') {
                animationSources.push({ kind: 'item', index: i, animation: await loadAnimation(item.src) });
            }
        }
        check();
        if (!animationSources.length) throw new Error('Add a GIF wallpaper or GIF sticker to use GIF download.');

        const logicalWidth = width;
        const logicalHeight = height;
        const sourceCountEstimate = animationSources.reduce((max, entry) => Math.max(max, entry.animation.frames.length), 1);
        const scale = Math.min(1, 1280 / Math.max(logicalWidth, logicalHeight), Math.sqrt(160000000 / (sourceCountEstimate * logicalWidth * logicalHeight)));
        const w = Math.max(1, Math.round(logicalWidth * scale));
        const h = Math.max(1, Math.round(logicalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        const totalDuration = chooseTimelineDuration(animationSources.map(entry => entry.animation));
        const timeline = collectTimeline(animationSources.map(entry => entry.animation), totalDuration);
        const writer = new GifWriter(w, h, Infinity);

        for (let i = 0; i < timeline.length - 1; i++) {
            check();
            const now = timeline[i];
            const duration = Math.max(20, timeline[i + 1] - now);

            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, w, h);
            ctx.setTransform(w / logicalWidth, 0, 0, h / logicalHeight, 0, 0);

            ctx.fillStyle = background?.color || '#ffffff';
            ctx.fillRect(0, 0, logicalWidth, logicalHeight);

            if (background?.type === 'image') {
                drawWallpaper(ctx, staticSources.get(`background:${background.src}`), background.fit || 'cover', logicalWidth, logicalHeight);
            } else if (background?.type === 'gif') {
                const bgEntry = animationSources.find(entry => entry.kind === 'background');
                const bgFrame = frameAt(bgEntry.animation, now);
                drawWallpaper(ctx, bgFrame.image, background.fit || 'cover', logicalWidth, logicalHeight);
            }

            for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
                const item = items[itemIndex];
                if (item.type === 'text') {
                    drawTextItem(ctx, item);
                } else if (item.type === 'image') {
                    drawImageItem(ctx, item, staticSources.get(`item:${itemIndex}`));
                } else if (item.type === 'gif') {
                    const entry = animationSources.find(source => source.kind === 'item' && source.index === itemIndex);
                    const frame = frameAt(entry.animation, now);
                    drawImageItem(ctx, item, frame.image);
                }
            }

            writer.frame(ctx.getImageData(0, 0, w, h).data, duration);
            progress(i + 1, Math.max(1, timeline.length - 1), w, h);
            await pause();
        }
        check();
        return writer.finish();
    }

    window.StickerGifExport = {
        supported: () => true,
        isGifSource: src => typeof src === 'string' && (/^data:image\/gif[;,]/i.test(src) || /\.gif(?:$|[?#])/i.test(src)),
        async render({ src, fit, width, height, overlay, progress, signal }) {
            return renderComposite({
                width,
                height,
                background: { type: 'gif', src, fit: fit || 'cover', color: '#ffffff' },
                items: [{ type: 'image', src: overlay.toDataURL('image/png'), left: 0, top: 0, width, height, innerLeft: 0, innerTop: 0, innerWidth: width, innerHeight: height, matrix: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 } }],
                progress,
                signal
            });
        },
        renderComposite,
        loadAnimation
    };
})();
