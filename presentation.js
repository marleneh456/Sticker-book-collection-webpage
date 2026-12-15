// Independent, read-only slide viewer. No new external libraries or database writes.
(() => {
    'use strict';
    const duration = 7000;
    const screen = document.getElementById('presentationScreen');
    const stage = document.getElementById('presentationStage');
    const previous = document.getElementById('presentationPrevious');
    const next = document.getElementById('presentationNext');
    const counter = document.getElementById('presentationCounter');
    const fullscreen = document.getElementById('presentationFullscreen');
    const exit = document.getElementById('presentationExit');
    const coverLaunch = document.getElementById('presentCoverBtn');
    const bookLaunch = document.getElementById('presentBookBtn');
    let active = false, index = -1, slides = [], animations = [], busy = false;
    let generation = 0, idleTimer, returnFocus, referenceWidth, referenceHeight;
    let ownsFullscreen = false;
    function showControls() {
        if (!active) return;
        screen.classList.remove('presentationIdle');
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => screen.classList.add('presentationIdle'), 2800);
    }
    function sizeSlides() {
        if (!active) return;
        stage.querySelectorAll('.presentationSlide').forEach(slide => {
            if (slide.classList.contains('presentationCoverSlide')) {
                // A cover has no saved sticker coordinates; render at the actual display size.
                // Do not scale its title down with the laptop page canvas.
                const canvas = slide.firstElementChild;
                slide.style.width = canvas.style.width = `${stage.clientWidth}px`;
                slide.style.height = canvas.style.height = `${stage.clientHeight}px`;
                canvas.style.transform = 'none';
                return;
            }
            const base = {width:Number(slide.dataset.width),height:Number(slide.dataset.height),left:0,top:0};
            const g = viewportPageGeometry(base,stage.clientWidth,stage.clientHeight);
            const width=g.width,height=g.height;
            const canvas=slide.firstElementChild;
            canvas.style.width=`${width}px`; canvas.style.height=`${height}px`;
            const factor = Math.min(stage.clientWidth / width, stage.clientHeight / height);
            slide.style.width = `${width * factor}px`;
            slide.style.height = `${height * factor}px`;
            canvas.style.transform = `scale(${factor})`;
            // Match the display exactly; rounding the logical bounds can leave a subpixel edge.
            if (mobileLayout.matches) {
                slide.style.width=`${stage.clientWidth}px`; slide.style.height=`${stage.clientHeight}px`;
                canvas.style.left=`${(stage.clientWidth-width*factor)/2}px`;
                canvas.style.top=`${(stage.clientHeight-height*factor)/2}px`;
            } else { canvas.style.left='0'; canvas.style.top='0'; }
            slide.classList.toggle('phoneFullSlide',mobileLayout.matches);
        });
    }
    function createSlide(data) {
        const slide = document.createElement('div');
        slide.className = 'presentationSlide';
        const canvas = document.createElement('div');
        canvas.className = 'presentationCanvas';
        const g = data.cover ? {width:referenceWidth,height:referenceHeight,left:0,top:0} : pageGeometry(data.items);
        const width=g.width-g.left,height=g.height-g.top;
        slide.dataset.width=width;slide.dataset.height=height;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        slide.append(canvas);
        if (data.cover) {
            canvas.classList.add('presentationCoverCanvas');
            slide.classList.add('presentationCoverSlide');
            canvas.style.backgroundImage = `url("${data.src}")`;
            const panel = document.createElement('div'); panel.className = 'presentationCoverTitle';

            const title = document.createElement('h1'); title.textContent = data.title;
            panel.append(title); canvas.append(panel);
        } else {
            const bg = data.background;
            const src = bg?.type === 'preset' && bg.id !== 'white' ? wallpaperPath(bg.id) : bg?.type === 'upload' ? bg.src : null;
            const fit = bg?.fit || 'cover';
            canvas.style.backgroundColor = bg?.type === 'color' ? bg.color : '#fff';
            canvas.style.backgroundImage = src ? `url("${src}")` : 'none';
            canvas.style.backgroundSize = fit === 'stretch' ? '100% 100%' : fit === 'tile' ? 'auto' : fit;
            canvas.style.backgroundRepeat = fit === 'tile' ? 'repeat' : 'no-repeat';
            for (const key of ['backgroundColor','backgroundImage','backgroundPosition','backgroundSize','backgroundRepeat']) slide.style[key] = canvas.style[key];
            slide.style.backgroundPosition = 'center';
            for (const item of data.items) {
                const el = document.createElement('div'); el.className = 'presentationObject';
                el.style.left = `${item.x-g.left}px`; el.style.top = `${item.y-g.top}px`;
                el.style.transform = `rotate(${item.rotation || 0}deg)`;
                if (item.type === 'sticker') {
                    el.style.width = `${item.size}px`;
                    const image = document.createElement('img'); image.src = item.src; image.alt = ''; el.append(image);
                } else {
                    el.classList.add('textItem'); el.style.fontFamily = item.font;
                    el.style.fontSize = `${item.size}px`; el.style.color = item.color;
                    el.textContent = item.text; applyEffectStyles(el, item);
                }
                canvas.append(el);
            }
        }
        return slide;
    }
    function updateControls() {
        counter.textContent = `${index === 0 ? 'Cover' : `Page ${index}`} · ${index + 1} / ${slides.length}`;
        previous.disabled = busy || index <= 0;
        next.disabled = busy;
        next.setAttribute('aria-label', index === slides.length - 1 ? 'End presentation' : 'Next slide');
        next.title = index === slides.length - 1 ? 'End presentation' : 'Next slide';
    }
    // Orbit-style motion: two flat slides circle an imaginary vertical axis,
    // receding and rotating in perspective rather than flipping on a book hinge.
    // Initial cover enters from the left. Subsequent transitions follow navigation:
    // forward enters from the right, backward enters from the left.
    function showSlide(target) {
        if (!active || busy || target === index || target < 0 || target >= slides.length) return;
        const token = ++generation;
        const outgoing = stage.querySelector('.presentationSlide');
        const incoming = createSlide(slides[target]);
        const side = index < 0 || target < index ? -1 : 1;
        index = target; busy = true; updateControls();
        stage.append(incoming); sizeSlides();
        // On a phone, keep the orbit close to the screen center. The original
        // desktop orbit and seven-second duration remain unchanged.
        const compact = mobileLayout.matches;
        const orbit = (x, angle, scale) => {
            if (compact) { x *= .22; angle *= .76; scale = .68 + .32*scale; }
            return `translate3d(${x}%,0,0) rotateY(${angle}deg) scale(${scale})`;
        };
        const timing = {duration, easing:'linear', fill:'both'};
        if (outgoing) {
            animations.push(outgoing.animate([
                {offset:0,transform:orbit(0,0,1),opacity:1,zIndex:2,easing:'ease-in-out'},
                {offset:.32,transform:orbit(-side*24,side*24,.73),opacity:1,zIndex:2,easing:'ease-in-out'},
                {offset:.62,transform:orbit(-side*82,side*62,.49),opacity:.8,zIndex:1,easing:'ease-in'},
                {offset:1,transform:orbit(-side*115,side*75,.43),opacity:0,zIndex:1}
            ],timing));
        }
        animations.push(incoming.animate([
            {offset:0,transform:orbit(side*115,-side*75,.43),opacity:0,zIndex:1,easing:'ease-out'},
            {offset:.38,transform:orbit(side*82,-side*62,.49),opacity:.88,zIndex:1,easing:'ease-in-out'},
            {offset:.68,transform:orbit(side*24,-side*24,.73),opacity:1,zIndex:3,easing:'ease-in-out'},
            {offset:1,transform:orbit(0,0,1),opacity:1,zIndex:3}
        ],timing));
        Promise.all(animations.map(a => a.finished)).then(() => {
            if (!active || token !== generation) return;
            outgoing?.remove();
            animations.forEach(a => a.cancel()); animations = [];
            busy = false; updateControls();
        }).catch(() => {});
    }
    function advance() {
        if (!active || busy) return;
        if (index === slides.length-1) stop(); else showSlide(index+1);
    }
    function toggleFullscreen() {
        if (document.fullscreenElement === screen) {
            ownsFullscreen = false;
            document.exitFullscreen().catch(() => {});
        } else if (!document.fullscreenElement && screen.requestFullscreen) {
            screen.requestFullscreen().then(() => {
                if (!active) { if (document.fullscreenElement === screen) document.exitFullscreen().catch(() => {}); return; }
                ownsFullscreen = true;
            }).catch(() => {});
        }
    }
    function start(event) {
        if (active) return;
        returnFocus = event.currentTarget;
        // Measure the editor at 100% (not the zoomed page bounding box).
        const base = getBasePageSize();
        referenceWidth = base.width;
        referenceHeight = base.height;
        const panel = coverScreen.querySelector('.coverContent');
        slides = [{cover:true,src:customCoverURL || defaultCoverURL,title:panel.querySelector('h1').textContent.trim()},
            ...pages.map((items,i) => ({items:items.map(item => ({...item})),background:pageBackgrounds[i] ? {...pageBackgrounds[i]} : null}))];
        index = -1; active = true; busy = false; ownsFullscreen = false;
        screen.hidden = false; coverScreen.inert = true; bookContainer.inert = true;
        screen.focus({preventScroll:true}); showControls(); toggleFullscreen();
        showSlide(0);
    }
    function stop() {
        if (!active) return;
        active = false; ++generation; busy = false;
        animations.forEach(a => a.cancel()); animations = [];
        clearTimeout(idleTimer); stage.replaceChildren(); slides = [];
        screen.hidden = true; coverScreen.inert = false; bookContainer.inert = false;
        if (document.fullscreenElement === screen) document.exitFullscreen().catch(() => {});
        ownsFullscreen = false; returnFocus?.focus({preventScroll:true});
    }
    coverLaunch.addEventListener('click',start); bookLaunch.addEventListener('click',start);
    previous.addEventListener('click',() => showSlide(index-1));
    next.addEventListener('click',advance); exit.addEventListener('click',stop);
    fullscreen.addEventListener('click',toggleFullscreen);
    stage.addEventListener('click',advance);
    screen.addEventListener('pointermove',showControls);
    screen.addEventListener('pointerdown',showControls);
    screen.addEventListener('focusin',showControls);
    window.addEventListener('resize',sizeSlides);
    if (typeof ResizeObserver === 'function') new ResizeObserver(sizeSlides).observe(stage);
    document.addEventListener('fullscreenchange',() => {
        fullscreen.textContent = document.fullscreenElement === screen ? 'Windowed' : 'Full Screen';
        if (active && ownsFullscreen && !document.fullscreenElement) { stop(); return; }
        sizeSlides();
    });
    document.addEventListener('keydown',e => {
        if (!active) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop(); return; }
        if (e.key === 'Tab') { showControls(); return; }
        if (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
        const actions = {'ArrowRight':advance,'ArrowDown':advance,'PageDown':advance,' ':advance,'Enter':advance,
            'ArrowLeft':()=>showSlide(index-1),'ArrowUp':()=>showSlide(index-1),'PageUp':()=>showSlide(index-1),
            'Home':()=>showSlide(0),'End':()=>showSlide(slides.length-1)};
        if (actions[e.key]) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) actions[e.key](); }
    },true);
})();
