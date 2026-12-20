// script.js

// --- 1. IndexedDB System ---
let db;
let syncBookResolve; const syncBookReady=new Promise(resolve=>syncBookResolve=resolve);
let syncBookLoaded=0; function syncBookPart(){if(++syncBookLoaded>=2)syncBookResolve();}
let syncBookFailed=false; function syncBookError(){syncBookFailed=true;syncBookResolve();}
const request = indexedDB.open("StickerBookDB", 30); 

request.onupgradeneeded = (e) => {
    db = e.target.result;
    if (!db.objectStoreNames.contains("bookData")) {
        db.createObjectStore("bookData");
    }
};

request.onerror = syncBookError; request.onblocked=syncBookError;
request.onsuccess = (e) => {
    db = e.target.result;
    loadData();
    loadSavedCover(); 
};

const menuToggle = document.getElementById("menu-toggle");
const topBar = document.querySelector(".topBar");

// START CLOSED
topBar.classList.add("collapsed");

menuToggle.onclick = () => {
    menuToggle.classList.toggle("open");
    topBar.classList.toggle("collapsed");
    if (!topBar.classList.contains("collapsed")) toggleItemsPanel(false);
};

// --- 2. App State ---
let pages = [[]];
let pageBackgrounds = [null];
const mobileLayout = window.matchMedia('(max-width: 1000px) and (pointer: coarse), (max-width: 600px)');
const portraitPhone = () => mobileLayout.matches && window.innerHeight > window.innerWidth;
const defaultViewZoom = () => 1;
let zoomLevel = defaultViewZoom(); // relative to Fit Page, not raw CSS scale
let sharedPageSize = null;
let viewScale = 1;
const imageRatios = new Map();
const loadingRatios = new Set();
const measureContext = document.createElement('canvas').getContext('2d');
function validPageSize(v) { return v && Number.isInteger(v.width) && Number.isInteger(v.height) && v.width >= 100 && v.height >= 100 && v.width <= 16384 && v.height <= 16384; }
function getBasePageSize() {
    if (sharedPageSize) return sharedPageSize;
    const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight;
    return w <= 1000 ? {width:1280,height:720} : {width:w,height:h};
}
function pageGeometry(items = pages[currentPage] || []) {
    const base = getBasePageSize();
    let right = base.width, bottom = base.height, left = 0, top = 0;
    for (const item of items) {
        let w = item.size, h = item.size;
        if (item.type === 'sticker') h *= imageRatios.get(item.src) || 1;
        else { measureContext.font = `${item.size}px ${item.font || 'Arial'}`; const lines = String(item.text || "").split(/\r?\n/); w = Math.max(1,...lines.map(line=>measureContext.measureText(line).width)); h = item.size * 1.25 * lines.length; }
        const a = (item.rotation || 0)*Math.PI/180;
        const bw = Math.abs(w*Math.cos(a))+Math.abs(h*Math.sin(a)), bh = Math.abs(w*Math.sin(a))+Math.abs(h*Math.cos(a));
        const cx = item.x+w/2, cy = item.y+h/2;
        right = Math.max(right, cx+bw/2); bottom = Math.max(bottom, cy+bh/2);
        left = Math.min(left, cx-bw/2); top = Math.min(top, cy-bh/2);
    }
    return {width:Math.ceil(right),height:Math.ceil(bottom),left:Math.floor(left),top:Math.floor(top)};
}
// Keep the saved desktop coordinates on every device so the phone matches the laptop layout.
function viewportPageGeometry(g) {
    return g;
}
function prepareImageRatios() {
    for (const items of pages) for (const item of items) {
        if (item.type !== 'sticker' || imageRatios.has(item.src) || loadingRatios.has(item.src)) continue;
        const src = item.src; loadingRatios.add(src);
        const img = new Image();
        img.onload = () => { loadingRatios.delete(src); if(img.naturalWidth) imageRatios.set(src,img.naturalHeight/img.naturalWidth); if(!activePageExport && !pageGesture) updateZoom(); };
        img.onerror = () => {loadingRatios.delete(src);}; img.src = src;
    }
}
let pageGesture = false;
let currentPage = 0;
let isFlipping = false;
let selectedItem = null;
let selectedIndices = new Set();
let multiSelectMode = false;
// Keep a deep, in-memory snapshot across page turns; never sync clipboard content.
let itemClipboard = null;
let saveTimeout = null;
let localSaveState='Local saving is available.',localWriteCount=0;
function trackBookWrite(tx){const serial=++localWriteCount;localSaveState='Saving to this device…';tx.addEventListener('complete',()=>{if(serial===localWriteCount)localSaveState='Last local save: '+new Date().toLocaleString();});tx.addEventListener('abort',()=>{if(serial===localWriteCount)localSaveState='Local save failed: '+(tx.error?.message||'storage transaction failed')+'. Download a backup and retry local save.';});}

// --- 3. DOM Elements ---
const page = document.getElementById("page");
const pageWrapper = document.getElementById("pageWrapper");
const pageStage = document.getElementById("pageStage");
const pageNumber = document.getElementById("pageNumber");
const zoomLabel = document.getElementById("zoomLabel");
const fontPanel = document.getElementById("fontPanel");
const fontSelect = document.getElementById("fontSelect");
const effectSelect = document.getElementById("effectSelect");
const colorPicker = document.getElementById("colorPicker");
const textEditBox = document.getElementById("textEditBox");
const layerPanel = document.getElementById("layerPanel");
const leftArrow = document.getElementById("leftArrow");
const rightArrow = document.getElementById("rightArrow");
const coverScreen = document.getElementById("coverScreen");
const bookContainer = document.getElementById("bookContainer");
const resetPageBtn = document.getElementById("resetPageBtn");
const itemsToggle = document.getElementById('itemsToggle');
const itemClipboardPanel = document.getElementById('itemClipboardPanel');
const multiSelectBtn = document.getElementById('multiSelectBtn');
const selectAllItemsBtn = document.getElementById('selectAllItemsBtn');
const copyItemsBtn = document.getElementById('copyItemsBtn');
const pasteItemsBtn = document.getElementById('pasteItemsBtn');
const clearItemsBtn = document.getElementById('clearItemsBtn');
const itemClipboardStatus = document.getElementById('itemClipboardStatus');

const neonColorPicker = document.getElementById("neonColorPicker");
const shadowAColorPicker = document.getElementById("shadowAColorPicker");
const shadowBColorPicker = document.getElementById("shadowBColorPicker");
const shadowCColorPicker = document.getElementById("shadowCColorPicker");
const neonColorControls = document.getElementById("neonColorControls");
const multiShadowColorControls = document.getElementById("multiShadowColorControls");

const zoomInBtn = document.getElementById("zoomInBtn");
const zoomOutBtn = document.getElementById("zoomOutBtn");
const downloadPageBtn = document.getElementById("downloadPageBtn");

const frontBtn = document.getElementById("frontBtn");
const backBtnLayer = document.getElementById("backBtnLayer");


// --- Draggable and Resizable Menu Panels ---
let floatingPanelZIndex = 120;

function saveFloatingPanelState(panel) {
    const state = {
        left: panel.style.left,
        top: panel.style.top,
        width: panel.style.width,
        height: panel.style.height
    };

    localStorage.setItem(`stickerBook-${panel.id}`, JSON.stringify(state));
}

function loadFloatingPanelState(panel) {
    const savedState = localStorage.getItem(`stickerBook-${panel.id}`);
    if (!savedState) return;

    try {
        const state = JSON.parse(savedState);

        if (state.left) {
            panel.style.left = state.left;
            panel.style.right = "auto";
        }
        if (state.top) panel.style.top = state.top;
        if (state.width) panel.style.width = state.width;
        if (state.height) panel.style.height = state.height;
    } catch (error) {
        console.error(`Could not load ${panel.id} position:`, error);
    }
}

function keepFloatingPanelInsideScreen(panel) {
    const containerRect = bookContainer.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();

    let left = panelRect.left - containerRect.left;
    let top = panelRect.top - containerRect.top;

    const maxLeft = Math.max(0, containerRect.width - panelRect.width);
    const maxTop = Math.max(0, containerRect.height - panelRect.height);

    left = Math.max(0, Math.min(left, maxLeft));
    top = Math.max(0, Math.min(top, maxTop));

    panel.style.right = "auto";
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
}

function enableFloatingPanel(panel) {
    const dragHandle = panel.querySelector(".panelDragHandle");
    const resizeHandle = panel.querySelector(".panelResizeHandle");

    if (!dragHandle || !resizeHandle) return;

    panel.addEventListener("pointerdown", () => {
        floatingPanelZIndex += 1;
        panel.style.zIndex = floatingPanelZIndex;
    });

    dragHandle.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();

        const containerRect = bookContainer.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();
        const startPointerX = event.clientX;
        const startPointerY = event.clientY;
        const startLeft = panelRect.left - containerRect.left;
        const startTop = panelRect.top - containerRect.top;

        panel.style.right = "auto";
        panel.style.left = `${startLeft}px`;
        panel.style.top = `${startTop}px`;
        panel.classList.add("panelMoving");
        dragHandle.setPointerCapture(event.pointerId);

        const movePanel = (moveEvent) => {
            let newLeft = startLeft + moveEvent.clientX - startPointerX;
            let newTop = startTop + moveEvent.clientY - startPointerY;

            const maxLeft = Math.max(0, bookContainer.clientWidth - panel.offsetWidth);
            const maxTop = Math.max(0, bookContainer.clientHeight - panel.offsetHeight);

            newLeft = Math.max(0, Math.min(newLeft, maxLeft));
            newTop = Math.max(0, Math.min(newTop, maxTop));

            panel.style.left = `${newLeft}px`;
            panel.style.top = `${newTop}px`;
        };

        const stopDragging = (endEvent) => {
            panel.classList.remove("panelMoving");

            if (dragHandle.hasPointerCapture(endEvent.pointerId)) {
                dragHandle.releasePointerCapture(endEvent.pointerId);
            }

            dragHandle.removeEventListener("pointermove", movePanel);
            saveFloatingPanelState(panel);
        };

        dragHandle.addEventListener("pointermove", movePanel);
        dragHandle.addEventListener("pointerup", stopDragging, { once: true });
        dragHandle.addEventListener("pointercancel", stopDragging, { once: true });
    });

    resizeHandle.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();

        const startPointerX = event.clientX;
        const startPointerY = event.clientY;
        const startWidth = panel.offsetWidth;
        const startHeight = panel.offsetHeight;
        const panelRect = panel.getBoundingClientRect();
        const containerRect = bookContainer.getBoundingClientRect();

        panel.classList.add("panelResizing");
        resizeHandle.setPointerCapture(event.pointerId);

        const resizePanel = (moveEvent) => {
            const minimumWidth = mobileLayout.matches ? 210 : 180;
            const minimumHeight = mobileLayout.matches ? 150 : 100;
            const availableWidth = containerRect.right - panelRect.left;
            const availableHeight = containerRect.bottom - panelRect.top;

            let newWidth = startWidth + moveEvent.clientX - startPointerX;
            let newHeight = startHeight + moveEvent.clientY - startPointerY;

            newWidth = Math.max(minimumWidth, Math.min(newWidth, availableWidth));
            newHeight = Math.max(minimumHeight, Math.min(newHeight, availableHeight));

            panel.style.width = `${newWidth}px`;
            panel.style.height = `${newHeight}px`;
        };

        const stopResizing = (endEvent) => {
            panel.classList.remove("panelResizing");

            if (resizeHandle.hasPointerCapture(endEvent.pointerId)) {
                resizeHandle.releasePointerCapture(endEvent.pointerId);
            }

            resizeHandle.removeEventListener("pointermove", resizePanel);
            keepFloatingPanelInsideScreen(panel);
            saveFloatingPanelState(panel);
        };

        resizeHandle.addEventListener("pointermove", resizePanel);
        resizeHandle.addEventListener("pointerup", stopResizing, { once: true });
        resizeHandle.addEventListener("pointercancel", stopResizing, { once: true });
    });
}

// --- 4. Database Functions ---
function saveData() {
    if (!db) return;
    if (!mobileLayout.matches && !sharedPageSize) {
        const width = bookContainer.clientWidth || window.innerWidth;
        const height = bookContainer.clientHeight || window.innerHeight;
        if (validPageSize({width, height})) sharedPageSize = {width, height};
    }
    clearTimeout(saveTimeout);
    localSaveState='Saving to this device…';
    saveTimeout = setTimeout(() => {
        saveTimeout=null;
        const tx = db.transaction("bookData", "readwrite");
        const store = tx.objectStore("bookData");
        trackBookWrite(tx);
        store.put(JSON.parse(JSON.stringify(pages)), "pages");
        store.put(pageBackgrounds, "pageBackgrounds");
        store.put(zoomLevel, "fitZoomLevel");
        if (mobileLayout.matches) store.put(zoomLevel, "phoneFullViewZoom");
        store.put(sharedPageSize, "sharedPageSize");
        store.put(currentPage, "currentPage");
    }, 200);
}

function loadData() {
    if (!db) return;
    const tx = db.transaction("bookData", "readonly");
    tx.onerror=tx.onabort=syncBookError;
    const store = tx.objectStore("bookData");
    
    store.get("pages").onsuccess = (e) => {
        if (e.target.result && e.target.result.length > 0) pages = e.target.result;
        store.get("currentPage").onsuccess = (ev) => {
            if (ev.target.result !== undefined) currentPage = ev.target.result;
            store.get(mobileLayout.matches ? "phoneFullViewZoom" : "fitZoomLevel").onsuccess = (evZ) => {
                if (Number.isFinite(evZ.target.result)) zoomLevel = Math.max(.5,Math.min(5,evZ.target.result));
                store.get("pageBackgrounds").onsuccess = (evBg) => {
                    const saved = Array.isArray(evBg.target.result) ? evBg.target.result : [];
                    pageBackgrounds = pages.map((_, i) => saved[i] || null);
                    currentPage = Math.max(0, Math.min(currentPage, pages.length - 1));
                    store.get("sharedPageSize").onsuccess = (evSize) => { sharedPageSize = validPageSize(evSize.target.result) ? evSize.target.result : null; renderPage(); syncBookPart(); };
                };
            };
        };
    };
}

// --- Page wallpaper controls ---
const backgroundBtn = document.getElementById("backgroundBtn");
const backgroundPanel = document.getElementById("backgroundPanel");
const wallpaperOptions = document.getElementById("wallpaperOptions");
const pageColorPicker = document.getElementById("pageColorPicker");
const backgroundFit = document.getElementById("backgroundFit");
const uploadBackground = document.getElementById("uploadBackground");
const backgroundStatus = document.getElementById("backgroundStatus");
const wallpaperPresets = [
    {id:"white", name:"White", color:"#ffffff"},
    {id:"pastel", name:"Pastel dots"}, {id:"clouds", name:"Blue clouds"},
    {id:"stars", name:"Starry night"}, {id:"grid", name:"Grid paper"},
    {id:"flowers", name:"Pink flowers"}, {id:"botanical", name:"Botanical"},
    {id:"sunset", name:"Soft sunset"}, {id:"snow", name:"Snowflakes"}
];
const wallpaperPath = id => `wallpapers/${id}.png`;
wallpaperPresets.forEach(preset => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wallpaperOption";
    button.dataset.wallpaper = preset.id;
    const preview = document.createElement("span");
    preview.className = "wallpaperPreview";
    if (preset.color) preview.style.backgroundColor = preset.color;
    else preview.style.backgroundImage = `url("${wallpaperPath(preset.id)}")`;
    const label = document.createElement("span");
    label.textContent = preset.name;
    button.append(preview, label);
    button.onclick = () => setPageBackground(preset.id === "white" ? null : {type:"preset", id:preset.id, fit:"cover"});
    wallpaperOptions.appendChild(button);
});
function toggleBackgroundPanel(open) {
    backgroundPanel.hidden = !open;
    backgroundBtn.setAttribute("aria-expanded", String(open));
    if (open) renderBackground();
}
backgroundBtn.onclick = () => toggleBackgroundPanel(backgroundPanel.hidden);
document.getElementById("closeBackgroundBtn").onclick = () => { toggleBackgroundPanel(false); backgroundBtn.focus(); };
document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !backgroundPanel.hidden) { toggleBackgroundPanel(false); backgroundBtn.focus(); }
});
document.addEventListener("pointerdown", e => {
    if (!backgroundPanel.hidden && !backgroundPanel.contains(e.target) && !backgroundBtn.contains(e.target)) toggleBackgroundPanel(false);
});
function renderBackground() {
    const bg = pageBackgrounds[currentPage];
    const preset = bg?.type === "preset" && wallpaperPresets.find(p => p.id === bg.id);
    const src = preset && !preset.color ? wallpaperPath(preset.id) : bg?.type === "upload" ? bg.src : null;
    const fit = bg?.fit || "cover";
    page.style.backgroundColor = bg?.type === "color" ? bg.color : "#ffffff";
    page.style.backgroundImage = src ? `url("${src}")` : "none";
    page.style.backgroundPosition = "center";
    page.style.backgroundSize = fit === "stretch" ? "100% 100%" : fit === "tile" ? "auto" : fit;
    page.style.backgroundRepeat = fit === "tile" ? "repeat" : "no-repeat";
    // The viewport wallpaper and the logical artwork canvas are separate on phones.
    // Keep the original page's inline background for the desktop and exports.
    for (const key of ['backgroundColor','backgroundImage','backgroundPosition','backgroundSize','backgroundRepeat']) {
        pageWrapper.style[key] = page.style[key];
    }
    wallpaperOptions.querySelectorAll("button").forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.wallpaper === (!bg ? "white" : preset ? preset.id : ""))));
    pageColorPicker.value = bg?.type === "color" ? bg.color : "#ffffff";
    backgroundFit.value = fit;
    backgroundFit.disabled = !src;
    document.getElementById("backgroundPageLabel").textContent = `Customize page ${currentPage + 1} · changes save automatically`;
    backgroundStatus.textContent = bg?.type === "upload" ? `Current image: ${bg.name}` : "";
}
function setPageBackground(bg) {
    pageBackgrounds[currentPage] = bg;
    renderBackground();
    saveData();
}
pageColorPicker.oninput = () => setPageBackground({type:"color", color:pageColorPicker.value});
backgroundFit.onchange = () => {
    const bg = pageBackgrounds[currentPage];
    if (bg) setPageBackground({...bg, fit:backgroundFit.value});
};
document.getElementById("removeBackgroundBtn").onclick = () => setPageBackground(null);
async function readUploadedImage(file) {
    if (!file || (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type) && !(file.type === "" && /\.(png|jpe?g|webp|gif)$/i.test(file.name)))) throw new Error("Choose a PNG, JPG, WEBP or GIF image.");
    const src = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not read this file."));
        reader.onabort = reader.onerror;
        reader.readAsDataURL(file);
    });
    const img = new Image(); img.src = src; await img.decode();
    return src;
}
uploadBackground.onchange = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const targetPage = pages[currentPage];
    const previousBackground = pageBackgrounds[currentPage];
    const report = message => { if (pages[currentPage] === targetPage) backgroundStatus.textContent = message; };
    report("Loading image…");
    try {
        const src = await readUploadedImage(file);
        const index = pages.indexOf(targetPage);
        if (index < 0 || pageBackgrounds[index] !== previousBackground) return;
        pageBackgrounds[index] = {type:"upload", src, name:file.name, fit:"cover"};
        if (index === currentPage) renderBackground();
        saveData();
    } catch (error) { report("Could not open that image. Please try another file."); }
};

// --- 5. Core Rendering ---
function renderPage() {
    selectedIndices = new Set([...selectedIndices].filter(i => pages[currentPage]?.[i]));
    selectedItem = selectedIndices.size === 1 ? [...selectedIndices][0] : null;
    if (selectedItem === null || multiSelectMode) {
        fontPanel.style.display = 'none'; layerPanel.style.display = 'none';
    }
    page.innerHTML = "";
    prepareImageRatios();
    if (!pages[currentPage]) pages[currentPage] = [];
    pageNumber.textContent = `Page ${currentPage + 1} / ${pages.length}`;
    renderBackground();

    pages[currentPage].forEach((item, index) => {
        let div = document.createElement("div");
        div.className = "item";
        div.style.left = item.x + "px";
        div.style.top = item.y + "px";
        div.style.transform = `rotate(${item.rotation || 0}deg)`;
        div.style.touchAction = "none"; 

        // Keep the displayed degree between 0 and 359.
        let displayRot = Math.round((item.rotation || 0) % 360);
        if (displayRot < 0) displayRot += 360;

        if (item.type === "sticker") {
            div.style.width = item.size + "px";
            div.innerHTML = `<img style="width:100%;height:auto;display:block;pointer-events:none;">
                             <button class="deleteBtn">x</button>
                             <div class="resizeHandle"></div>
                             <div class="rotateHandle"></div>
                             <div class="rotateLabel" style="transform:translateX(-50%) rotate(${-(item.rotation || 0)}deg);">${displayRot}&#176;</div>`;
        } else {
            div.classList.add("textItem");
            div.style.fontFamily = item.font;
            div.style.fontSize = item.size + "px";
            div.style.color = item.color;
            applyEffectStyles(div, item);
            
            // Fix: Enforce the font-family directly inline on the span to guarantee html2canvas reads it
            div.innerHTML = `<span class="textContent"></span>
                             <button class="deleteBtn">x</button>
                             <div class="resizeHandle"></div>
                             <div class="rotateHandle"></div>
                             <div class="rotateLabel" style="transform:translateX(-50%) rotate(${-(item.rotation || 0)}deg);">${displayRot}&#176;</div>`;
        }

        if(item.type === "sticker") {const img = div.querySelector("img"); img.addEventListener('load',()=>{if(img.naturalWidth){imageRatios.set(item.src,img.naturalHeight/img.naturalWidth);if(div.isConnected&&!activePageExport&&!pageGesture)updateZoom();}}); img.src=item.src;}
        else {const span=div.querySelector(".textContent");span.style.fontFamily=item.font;span.innerText=item.text;}
        page.appendChild(div);
        enableDrag(div, index);
        enableResize(div, index);
        enableRotate(div, index);
        enableDelete(div, index);
    });

    paintSelection();
    updateZoom();
    updateArrows();
}

// --- 6. Effects Logic ---
function applyEffectStyles(div, item) {
    div.style.textShadow = "none";
    div.style.webkitTextStroke = "0px transparent";
    
    const nCol = item.effectColor || "#ff00de";
    const sA = item.shadowA || "#ff00de";
    const sB = item.shadowB || "#00d4ff";
    const sC = item.shadowC || "#15a033";

    if (item.effect === "neon") {
        div.style.textShadow = `0 0 5px #fff, 0 0 10px #fff, 0 0 20px ${nCol}, 0 0 30px ${nCol}`;
    } else if (item.effect === "multiShadow") {
        div.style.textShadow = `3px 3px 0px ${sA}, 6px 6px 0px ${sB}, 9px 9px 0px ${sC}`;
    } else if (item.effect === "fire") {
        div.style.textShadow = `0 0 20px #fefcc9, 10px -10px 30px #feec85, -20px -20px 40px #ffae42, 0 -40px 100px #ec3e00`;
    } else if (item.effect === "outline") {
        div.style.webkitTextStroke = "2px black";
    } else if (item.effect === "emboss") {
        div.style.textShadow = `2px 2px 2px rgba(255,255,255,0.5), -2px -2px 2px rgba(0,0,0,0.5)`;
    }
}

function updateItemData(key, value) {
    if (selectedItem !== null) {
        pages[currentPage][selectedItem][key] = value;
        const div = document.querySelectorAll(".item")[selectedItem];
        if (div) {
            if (key === 'color') div.style.color = value;
            applyEffectStyles(div, pages[currentPage][selectedItem]);
        }
        saveData();
    }
}

// --- 7. Event Listeners ---
colorPicker.oninput = (e) => updateItemData('color', e.target.value);
neonColorPicker.oninput = (e) => updateItemData('effectColor', e.target.value);
shadowAColorPicker.oninput = (e) => updateItemData('shadowA', e.target.value);
shadowBColorPicker.oninput = (e) => updateItemData('shadowB', e.target.value);
shadowCColorPicker.oninput = (e) => updateItemData('shadowC', e.target.value);

textEditBox.oninput = () => {
    if (selectedItem !== null) {
        const val = textEditBox.value;
        pages[currentPage][selectedItem].text = val;
        const div = document.querySelectorAll(".item")[selectedItem];
        if (div) div.querySelector('.textContent').innerText = val;
        updateZoom(); saveData();
    }
};

// --- 8. Selection & Interactions ---
function updateSelectionPanels() {
    const item = pages[currentPage]?.[selectedItem];
    if (!item) return;
    if (item.type === 'text' && mobileLayout.matches) layerPanel.style.display = 'none';
    for (const panel of [fontPanel, layerPanel]) {
        if (panel.style.display === 'block') keepFloatingPanelInsideScreen(panel);
    }
}
function refreshClipboardControls(message = '') {
    const count = selectedIndices.size;
    const copied = itemClipboard?.items.length || 0;
    multiSelectBtn.setAttribute('aria-pressed', String(multiSelectMode));
    multiSelectBtn.textContent = multiSelectMode ? 'Multi-select: on' : 'Multi-select';
    copyItemsBtn.disabled = count === 0;
    pasteItemsBtn.disabled = copied === 0;
    clearItemsBtn.disabled = count === 0 && !multiSelectMode;
    selectAllItemsBtn.disabled = !(pages[currentPage]?.length);
    itemsToggle.textContent = count ? `Items (${count})` : 'Items';
    itemClipboardStatus.textContent = (message ? message + ' · ' : '') +
        `${count} selected · ${copied} copied`;
}
function paintSelection(message) {
    page.classList.toggle('groupSelection', selectedIndices.size > 1 || multiSelectMode);
    page.querySelectorAll('.item').forEach((div, index) => {
        div.classList.toggle('selected', selectedIndices.has(index));
    });
    refreshClipboardControls(message);
}
function showSelectionPanels() {
    const item = pages[currentPage]?.[selectedItem];
    layerPanel.style.display = item && !multiSelectMode ? 'block' : 'none';
    fontPanel.style.display = item?.type === 'text' && !multiSelectMode ? 'block' : 'none';
    if (!item || multiSelectMode) return;
    if (item.type === 'text') {
        updateEffectUI(item.effect);
        fontSelect.value = item.font;
        effectSelect.value = item.effect || 'none';
        colorPicker.value = item.color;
        textEditBox.value = item.text;
        neonColorPicker.value = item.effectColor || '#ff00de';
        shadowAColorPicker.value = item.shadowA || '#ff00de';
        shadowBColorPicker.value = item.shadowB || '#00d4ff';
        shadowCColorPicker.value = item.shadowC || '#15a033';
    }
    updateSelectionPanels();
}
function setSelection(indices, showPanels = true) {
    selectedIndices = new Set(indices.filter(i => pages[currentPage]?.[i]));
    selectedItem = selectedIndices.size === 1 ? [...selectedIndices][0] : null;
    paintSelection();
    if (showPanels) showSelectionPanels();
    else { fontPanel.style.display = 'none'; layerPanel.style.display = 'none'; }
}
function clearSelection() {
    multiSelectMode = false;
    setSelection([]);
}
function toggleSelectedIndex(index) {
    const next = new Set(selectedIndices);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelection([...next]);
}
function setMultiSelectMode(on) {
    multiSelectMode = on;
    paintSelection();
    showSelectionPanels();
}
function selectAllItems() {
    setSelection((pages[currentPage] || []).map((_, i) => i), false);
}
function copySelectedItems() {
    if (!selectedIndices.size || pageGesture || isFlipping) return;
    // The data model includes the original image (including GIF), text, font,
    // colors, effect and all custom effect colors, size, position and rotation.
    const items = [...selectedIndices].sort((a, b) => a - b)
        .map(i => pages[currentPage][i]).filter(Boolean);
    if (!items.length) return;
    const pasteCounts = new WeakMap();
    pasteCounts.set(pages[currentPage], 1);
    itemClipboard = {items: JSON.parse(JSON.stringify(items)), pasteCounts};
    refreshClipboardControls(`Copied ${items.length}`);
}
function pasteCopiedItems() {
    if (!itemClipboard?.items.length || pageGesture || isFlipping) return;
    const target = pages[currentPage];
    if (!target) return;
    const copy = JSON.parse(JSON.stringify(itemClipboard.items));
    // Preserve the copied group's exact positions on a different page;
    // successive duplicates on that page are offset together, not individually.
    const count = itemClipboard.pasteCounts.get(target) || 0;
    const offset = count * 24;
    for (const item of copy) { item.x += offset; item.y += offset; }
    itemClipboard.pasteCounts.set(target, count + 1);
    const start = target.length;
    target.push(...copy);
    multiSelectMode = false;
    selectedIndices = new Set(copy.map((_, i) => start + i));
    renderPage();
    showSelectionPanels();
    refreshClipboardControls(`Pasted ${copy.length}`);
    saveData();
}
function toggleItemsPanel(open) {
    itemClipboardPanel.hidden = !open;
    itemsToggle.setAttribute('aria-expanded', String(open));
}
itemsToggle.onclick = () => {
    const open = itemClipboardPanel.hidden;
    if (open) {
        topBar.classList.add('collapsed');
        menuToggle.classList.remove('open');
    }
    toggleItemsPanel(open);
};
multiSelectBtn.onclick = () => {
    setMultiSelectMode(!multiSelectMode);
    // Free the canvas on a small screen; the Items button still shows the count.
    if (multiSelectMode && mobileLayout.matches) toggleItemsPanel(false);
};
selectAllItemsBtn.onclick = selectAllItems;
copyItemsBtn.onclick = copySelectedItems;
pasteItemsBtn.onclick = pasteCopiedItems;
clearItemsBtn.onclick = clearSelection;

document.addEventListener('keydown', e => {
    // Leave regular text editing, modal dialogs, cover and presentation shortcuts alone.
    if (bookContainer.style.display !== 'block' || bookContainer.inert ||
        document.querySelector('dialog[open], #presentationScreen:not([hidden])') ||
        e.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])') ||
        e.isComposing || pageGesture || isFlipping || e.defaultPrevented) return;
    if (e.key === 'Escape') {
        if (!itemClipboardPanel.hidden) { toggleItemsPanel(false); itemsToggle.focus(); }
        else clearSelection();
        return;
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const key = e.key.toLowerCase();
    if (key === 'a') { e.preventDefault(); selectAllItems(); }
    else if (key === 'c' && selectedIndices.size) { e.preventDefault(); if (!e.repeat) copySelectedItems(); }
    else if (key === 'v' && itemClipboard?.items.length) { e.preventDefault(); if (!e.repeat) pasteCopiedItems(); }
});

function enableDrag(div, index) {
    div.addEventListener("pointerdown", (e) => {
        if (pageGesture || e.button !== 0 || !e.isPrimary || e.target.tagName === "BUTTON" || e.target.className.includes("Handle")) return;
        e.stopPropagation();
        if (multiSelectMode || e.ctrlKey || e.metaKey || e.shiftKey) {
            e.preventDefault();
            document.activeElement?.blur?.();
            toggleSelectedIndex(index);
            return;
        }
        if (!selectedIndices.has(index) || selectedIndices.size === 1) setSelection([index]);
        // Drag a copied/selected group together without losing its spacing or layer order.
        const elements = [...page.querySelectorAll('.item')];
        const group = [...selectedIndices].map(i => ({
            item: pages[currentPage][i], element: elements[i],
            x: pages[currentPage][i].x, y: pages[currentPage][i].y
        }));
        const startX = e.clientX, startY = e.clientY, scale = viewScale;
        const lowX = Math.min(0, ...group.map(o => o.x));
        const lowY = Math.min(0, ...group.map(o => o.y));
        const minDX = lowX - Math.min(...group.map(o => o.x));
        const minDY = lowY - Math.min(...group.map(o => o.y));
        const maxDX = Math.max(0, Math.min(...group.map(o => page.clientWidth - o.element.offsetWidth - o.x)));
        const maxDY = Math.max(0, Math.min(...group.map(o => page.clientHeight - o.element.offsetHeight - o.y)));
        if (group.length === 1) div.style.zIndex = 1000;
        pageGesture = true;
        div.setPointerCapture(e.pointerId);

        const moveDrag = (me) => {
            if (me.pointerId !== e.pointerId) return;
            const dx = Math.max(minDX, Math.min((me.clientX - startX) / scale, maxDX));
            const dy = Math.max(minDY, Math.min((me.clientY - startY) / scale, maxDY));
            for (const o of group) {
                o.item.x = o.x + dx; o.item.y = o.y + dy;
                o.element.style.left = o.item.x + "px";
                o.element.style.top = o.item.y + "px";
            }
        };
        const endDrag = (me) => {
            if (me.pointerId !== e.pointerId) return;
            div.style.zIndex = "";
            if (div.hasPointerCapture(me.pointerId)) div.releasePointerCapture(me.pointerId);
            pageGesture = false;
            div.removeEventListener("pointerup", endDrag);
            div.removeEventListener("pointercancel", endDrag);
            div.removeEventListener("pointermove", moveDrag);
            updateZoom(); saveData();
        };
        div.addEventListener("pointermove", moveDrag);
        div.addEventListener("pointerup", endDrag);
        div.addEventListener("pointercancel", endDrag);
    });
}

function enableResize(div, index) {
    let handle = div.querySelector(".resizeHandle");
    handle.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        let startX = e.clientX; 
        let startSize = pages[currentPage][index].size;
        pageGesture = true;
        handle.setPointerCapture(e.pointerId);
        const moveResize = (me) => {
            let ns = Math.max(20, startSize + (me.clientX - startX) / viewScale);
            pages[currentPage][index].size = ns;
            if (pages[currentPage][index].type === "sticker") div.style.width = ns + "px";
            else div.style.fontSize = ns + "px";
        };
        const endResize = (me) => { 
            if(handle.hasPointerCapture(me.pointerId)) handle.releasePointerCapture(me.pointerId);
            pageGesture = false;
            handle.removeEventListener("pointermove", moveResize);
            handle.removeEventListener("pointerup",endResize); handle.removeEventListener("pointercancel",endResize);
            updateZoom(); saveData(); 
        };
        handle.addEventListener("pointermove", moveResize);
        handle.addEventListener("pointerup", endResize, {once:true});
        handle.addEventListener("pointercancel", endResize, {once:true});
    });
}

function enableRotate(div, index) {
    let handle = div.querySelector(".rotateHandle");
    handle.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        pageGesture = true;
        handle.setPointerCapture(e.pointerId);
        const moveRotate = (me) => {
            let rect = div.getBoundingClientRect();
            let angle = Math.atan2(me.clientY - (rect.top + rect.height / 2), me.clientX - (rect.left + rect.width / 2)) * 180 / Math.PI + 90;
            div.style.transform = `rotate(${angle}deg)`;
            pages[currentPage][index].rotation = angle;
            // Keep the displayed degree between 0 and 359.
            let displayRot = Math.round(angle % 360);
            if (displayRot < 0) displayRot += 360;
            const rotateLabel = div.querySelector(".rotateLabel");
            rotateLabel.textContent = displayRot + String.fromCharCode(176);

            // Counter-rotate the degree label so the number stays upright.
            rotateLabel.style.transform = `translateX(-50%) rotate(${-angle}deg)`;
        };
        const endRotate = (me) => { 
            if(handle.hasPointerCapture(me.pointerId)) handle.releasePointerCapture(me.pointerId);
            pageGesture = false;
            handle.removeEventListener("pointermove", moveRotate);
            handle.removeEventListener("pointerup",endRotate); handle.removeEventListener("pointercancel",endRotate);
            updateZoom(); saveData(); 
        };
        handle.addEventListener("pointermove", moveRotate);
        handle.addEventListener("pointerup", endRotate, {once:true});
        handle.addEventListener("pointercancel", endRotate, {once:true});
    });
}

function enableDelete(div, index) {
    div.querySelector(".deleteBtn").onclick = (e) => { 
        e.stopPropagation(); 
        pages[currentPage].splice(index, 1); 
        clearSelection();
        renderPage(); 
        saveData();
    };
}

// --- 9. Toolbar Helpers ---
function updateZoom() {
    pageWrapper.classList.toggle('phoneWallpaper', mobileLayout.matches);
    const w = pageWrapper.clientWidth, h = pageWrapper.clientHeight;
    if (!w || !h) return;
    const g = viewportPageGeometry(pageGeometry(), w, h);
    page.style.width = `${g.width}px`; page.style.height = `${g.height}px`;
    // Always use a single uniform scale. Include any pre-existing off-page positions in the view.
    const fullW = g.width-g.left, fullH = g.height-g.top;
    const fit = Math.min(mobileLayout.matches ? Infinity : 1, w / fullW, h / fullH);
    viewScale = fit * zoomLevel;
    const stageW = Math.max(w,Math.ceil(fullW*viewScale)), stageH = Math.max(h,Math.ceil(fullH*viewScale));
    pageStage.style.width = `${stageW}px`; pageStage.style.height = `${stageH}px`;
    page.style.left = `${(stageW-fullW*viewScale)/2-g.left*viewScale}px`;
    page.style.top = `${(stageH-fullH*viewScale)/2-g.top*viewScale}px`;
    page.style.setProperty('--page-scale', viewScale);
    page.style.transform = '';
    zoomLabel.textContent = Math.round(zoomLevel * 100) + "%";
    zoomLabel.title = 'Zoom relative to Fit Page';
    // Screen-sized controls: do not modify any saved image or font sizes.
    page.style.setProperty('--screen-handle', `${32/viewScale}px`);
    page.style.setProperty('--screen-handle-mark', `${18/viewScale}px`);
    page.style.setProperty('--screen-handle-gap', `${4/viewScale}px`);
    page.style.setProperty('--screen-handle-font', `${16/viewScale}px`);
    page.style.setProperty('--screen-label-font', `${12/viewScale}px`);
}
function fitPage() { zoomLevel = 1; updateZoom(); pageWrapper.scrollTo(0,0); saveData(); }
function changeViewZoom(multiplier) {
    const old = viewScale;
    const wr = pageWrapper.getBoundingClientRect(), pr = page.getBoundingClientRect();
    const centerX = (wr.left + wr.width / 2 - pr.left) / old;
    const centerY = (wr.top + wr.height / 2 - pr.top) / old;
    zoomLevel = Math.max(.5, Math.min(5, zoomLevel * multiplier));
    updateZoom();
    const now = page.getBoundingClientRect();
    pageWrapper.scrollLeft += now.left + centerX * viewScale - (wr.left + wr.width / 2);
    pageWrapper.scrollTop += now.top + centerY * viewScale - (wr.top + wr.height / 2);
    saveData();
}
zoomInBtn.onclick = () => changeViewZoom(1.25);
zoomOutBtn.onclick = () => changeViewZoom(.8);
document.getElementById('fitPageBtn').onclick = fitPage;

resetPageBtn.onclick = () => {
    pages[currentPage] = [];
    pageBackgrounds[currentPage] = null;
    clearSelection();
    renderPage();
    saveData();
};

function updateArrows() {
    leftArrow.classList.toggle("disabled", currentPage === 0);
    rightArrow.classList.toggle("disabled", currentPage >= pages.length - 1);
}
function updateEffectUI(effect) {
    neonColorControls.style.display = (effect === "neon") ? "block" : "none";
    multiShadowColorControls.style.display = (effect === "multiShadow") ? "block" : "none";
}

// --- 10. Navigation, Buttons, and Download ---
fontSelect.onchange = () => { if(selectedItem!==null){ pages[currentPage][selectedItem].font=fontSelect.value; renderPage(); saveData(); }};
effectSelect.onchange = () => { if(selectedItem!==null){ pages[currentPage][selectedItem].effect=effectSelect.value; updateEffectUI(effectSelect.value); renderPage(); saveData(); }};

addTextBtn.onclick = () => {
    pages[currentPage].push({ type: "text", text: "New Text", font: "Arial", color: "#000000", x: 150, y: 250, size: 40, rotation: 0, effect: "none", effectColor: "#ff00de", shadowA: "#ff00de", shadowB: "#00d4ff", shadowC: "#15a033" });
    renderPage(); saveData();
};

document.getElementById("uploadSticker").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const targetPage = pages[currentPage];
    try {
        const src = await readUploadedImage(file);
        const index = pages.indexOf(targetPage);
        if (index < 0) return;
        pages[index].push({type:"sticker", src, x:150, y:250, size:150, rotation:0});
        if (index === currentPage) renderPage();
        saveData();
    } catch (error) { alert("Could not open that sticker image. Please choose a valid image."); }
    finally { e.target.value = ""; }
};

// Page export: original full-resolution PNG, or all frames of an animated GIF.
const pageDownloadMenu = document.getElementById('pageDownloadMenu');
const pageDownloadGIF = document.getElementById('downloadPageGIF');
const pageExportDialog = document.getElementById('pageExportDialog');
const pageExportStatus = document.getElementById('pageExportStatus');
const pageExportProgress = document.getElementById('pageExportProgress');
const cancelPageExport = document.getElementById('cancelPageExport');
let activePageExport = null;
function isGifSource(src) {
    return window.StickerGifExport?.isGifSource?.(src) || (/^data:image\/gif[;,]/i.test(src || '') || /\.gif(?:$|[?#])/i.test(src || ''));
}
function isGifBackground(bg) {
    return !!bg?.src && isGifSource(bg.src);
}
function hasGifStickerOnPage() {
    return [...page.querySelectorAll('.item img')].some(img => isGifSource(img.currentSrc || img.src));
}
function hasGifContentOnPage() {
    return isGifBackground(pageBackgrounds[currentPage]) || hasGifStickerOnPage();
}
function exportBackgroundConfig() {
    const bg = pageBackgrounds[currentPage];
    const fit = bg?.fit || 'cover';
    if (!bg) return { type:'color', color:'#ffffff' };
    if (bg.type === 'color') return { type:'color', color:bg.color || '#ffffff' };
    if (bg.type === 'preset') {
        const preset = wallpaperPresets.find(p => p.id === bg.id);
        if (preset?.color) return { type:'color', color:preset.color };
        return { type:'image', src: wallpaperPath(bg.id), fit, color:'#ffffff' };
    }
    if (bg.type === 'upload') {
        return { type: isGifSource(bg.src) ? 'gif' : 'image', src:bg.src, fit, color:'#ffffff' };
    }
    return { type:'color', color:'#ffffff' };
}
function collectGifExportItems() {
    const items = [];
    for (const el of page.querySelectorAll('.item')) {
        const st = getComputedStyle(el);
        const w = el.offsetWidth, h = el.offsetHeight;
        const matrix = new DOMMatrix(st.transform === 'none' ? undefined : st.transform);
        const base = {
            left: el.offsetLeft,
            top: el.offsetTop,
            width: w,
            height: h,
            matrix: { a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d, e: matrix.e, f: matrix.f }
        };
        const img = el.querySelector('img');
        const span = el.querySelector('.textContent');
        if (img) {
            const src = img.currentSrc || img.src;
            items.push({
                type: isGifSource(src) ? 'gif' : 'image',
                src,
                innerLeft: img.offsetLeft,
                innerTop: img.offsetTop,
                innerWidth: img.offsetWidth,
                innerHeight: img.offsetHeight,
                ...base
            });
        } else if (span) {
            const ss = getComputedStyle(span);
            items.push({
                type: 'text',
                text: span.textContent || '',
                font: `${ss.fontStyle} ${ss.fontWeight} ${ss.fontSize} ${ss.fontFamily}`,
                fontSize: parseFloat(ss.fontSize) || 16,
                color: ss.color,
                textShadow: st.textShadow !== 'none' ? st.textShadow : ss.textShadow,
                strokeWidth: parseFloat(st.webkitTextStrokeWidth || ss.webkitTextStrokeWidth) || 0,
                strokeColor: st.webkitTextStrokeColor || ss.webkitTextStrokeColor || '#000000',
                ...base
            });
        }
    }
    return items;
}
function toggleDownloadMenu(open) {
    if (open) {
        const gif = hasGifContentOnPage();
        const supported = window.StickerGifExport?.supported();
        pageDownloadGIF.disabled = !gif || !supported;
        document.getElementById('pageDownloadHint').textContent = !gif ? 'Add a GIF wallpaper or GIF sticker to enable animated export.' : !supported ? 'The GIF exporter could not load. Refresh the webpage.' : 'GIF keeps animated wallpapers and GIF stickers moving in the downloaded page.';
    }
    pageDownloadMenu.hidden = !open;
    downloadPageBtn.setAttribute('aria-expanded', String(open));
}
downloadPageBtn.onclick = () => toggleDownloadMenu(pageDownloadMenu.hidden);
document.addEventListener('click', e => {
    if (!e.target.closest('.pageDownloadWrap')) toggleDownloadMenu(false);
});
document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !pageDownloadMenu.hidden) { toggleDownloadMenu(false); downloadPageBtn.focus(); }
});
function savePageBlob(blob, name) {
    const link = document.createElement('a'), url = URL.createObjectURL(blob);
    link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
// Draw a local transparent layer once, using the actual editor dimensions and item order.
// This fallback is independent of html2canvas and is used if the existing CDN is unavailable.
async function localStickerOverlay(width,height) {
    const canvas = document.createElement('canvas'); canvas.width=width; canvas.height=height;
    const ctx=canvas.getContext('2d');
    for (const el of page.querySelectorAll('.item')) {
        const img=el.querySelector('img'), span=el.querySelector('.textContent');
        const st=getComputedStyle(el), w=el.offsetWidth,h=el.offsetHeight;
        const matrix=new DOMMatrix(st.transform === 'none' ? undefined : st.transform);
        ctx.save(); ctx.translate(el.offsetLeft+w/2,el.offsetTop+h/2);ctx.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f);ctx.translate(-w/2,-h/2);
        if(img){await img.decode();ctx.drawImage(img,img.offsetLeft,img.offsetTop,img.offsetWidth,img.offsetHeight);}
        else if(span){
            const ss=getComputedStyle(span);ctx.font=`${ss.fontStyle} ${ss.fontWeight} ${ss.fontSize} ${ss.fontFamily}`;
            ctx.fillStyle=ss.color;ctx.textBaseline='alphabetic';
            const text=span.textContent.replace(/\s+/g,' '), metrics=ctx.measureText(text);
            const y=(h-(metrics.fontBoundingBoxAscent+metrics.fontBoundingBoxDescent))/2+metrics.fontBoundingBoxAscent;
            const shadows=st.textShadow==='none'?[]:st.textShadow.match(/(?:rgba?\([^)]*\)|#[0-9a-f]+|[a-z]+)\s+-?[\d.]+px\s+-?[\d.]+px(?:\s+[\d.]+px)?/gi)||[];
            for(const shadow of shadows.reverse()){
                const parts=shadow.match(/-?[\d.]+px/g)||[];const color=shadow.slice(0,shadow.indexOf(parts[0])).trim();
                ctx.shadowColor=color;ctx.shadowOffsetX=parseFloat(parts[0]);ctx.shadowOffsetY=parseFloat(parts[1]);ctx.shadowBlur=parseFloat(parts[2])||0;ctx.fillText(text,0,y);
            }
            ctx.shadowColor='transparent';ctx.shadowOffsetX=ctx.shadowOffsetY=ctx.shadowBlur=0;
            const stroke=parseFloat(st.webkitTextStrokeWidth)||0;if(stroke){ctx.lineWidth=stroke;ctx.strokeStyle=st.webkitTextStrokeColor;ctx.strokeText(text,0,y);}
            ctx.fillText(text,0,y);
        }
        ctx.restore();
    }
    return canvas;
}
async function capturePage(transparent, scale) {
    if (typeof html2canvas !== 'function') {
        if(transparent) return localStickerOverlay(page.clientWidth,page.clientHeight);
        throw new Error('The PNG download library could not load. Reconnect to the internet and reload the webpage.');
    }
    try {
        return await html2canvas(page, {
            backgroundColor:null, scale, useCORS:true, logging:false,
            onclone(doc) {
                const clone=doc.getElementById('page');clone.style.transform='none';clone.style.transition='none';clone.style.boxShadow='none';clone.style.left='0';clone.style.top='0';clone.style.overflow='hidden';const stage=doc.getElementById('pageStage');stage.style.width=clone.style.width;stage.style.height=clone.style.height;stage.style.overflow='visible';const wrap=doc.getElementById('pageWrapper');wrap.style.overflow='visible';wrap.style.top='0';wrap.style.left='0';wrap.scrollTop=0;wrap.scrollLeft=0;
                clone.classList.add('pageExportCopy');
                if(transparent){clone.style.background='transparent';}
                clone.querySelectorAll('.deleteBtn,.resizeHandle,.rotateHandle,.rotateLabel').forEach(el=>el.remove());
            }
        });
    } catch(error) {
        if(transparent) return localStickerOverlay(page.clientWidth,page.clientHeight);
        throw error;
    }
}
function closePageExport() { if(pageExportDialog.open)pageExportDialog.close(); }
async function exportPage(format) {
    if(activePageExport || isFlipping) return;
    const bg=pageBackgrounds[currentPage], number=currentPage+1;
    if(format==='gif' && !hasGifContentOnPage())return;
    toggleDownloadMenu(false);
    clearSelection();
    toggleItemsPanel(false);
    const controller=new AbortController();activePageExport=controller;
    const oldTransform=page.style.transform,oldTransition=page.style.transition;
    page.style.transition='none';page.style.transform='none';
    downloadPageBtn.disabled=true;pageExportProgress.hidden=false;pageExportProgress.removeAttribute('value');
    cancelPageExport.textContent='Cancel';pageExportStatus.textContent='Preparing page…';pageExportDialog.showModal();
    try {
        await document.fonts.ready;
        if(controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
        let blob;
        if(format==='gif') {
            const width=page.clientWidth,height=page.clientHeight;
            if(!width||!height)throw new Error('Open a stickerbook page before exporting.');
            const items = collectGifExportItems();
            const background = exportBackgroundConfig();
            blob=await StickerGifExport.renderComposite({width,height,background,items,signal:controller.signal,
                progress(done,total,w,h){pageExportProgress.max=total;pageExportProgress.value=done;pageExportStatus.textContent=`Rendering GIF frame ${done} of ${total} · ${w} × ${h} pixels`;}});
        } else {
            const canvas=await capturePage(false,2);
            blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG creation failed.')),'image/png'));
        }
        if(controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
        savePageBlob(blob,`Sticker-Page-${number}.${format}`);closePageExport();
    } catch(error) {
        if(error.name==='AbortError'){closePageExport();}
        else{console.warn(error);pageExportStatus.textContent=error.message||'Could not download this page. Please try again.';pageExportProgress.hidden=true;cancelPageExport.textContent='Close';}
    } finally {
        page.style.transform=oldTransform;page.style.transition=oldTransition;activePageExport=null;downloadPageBtn.disabled=false;updateZoom();
    }
}
cancelPageExport.onclick=()=>{if(activePageExport){activePageExport.abort();pageExportStatus.textContent='Cancelling…';}else closePageExport();};
pageExportDialog.addEventListener('cancel',e=>{if(activePageExport){e.preventDefault();activePageExport.abort();pageExportStatus.textContent='Cancelling…';}});
document.getElementById('downloadPagePNG').onclick=()=>exportPage('png');
pageDownloadGIF.onclick=()=>exportPage('gif');

// Animate a screen-sized copy of the visible page, rather than rotating the
// full, zoomed logical page around a hinge that may be outside the viewport.
function visibleFlipSheet() {
    const wr = pageWrapper.getBoundingClientRect(), pr = page.getBoundingClientRect();
    const phone = mobileLayout.matches;
    const left = Math.max(wr.left, phone ? wr.left : pr.left, 0), top = Math.max(wr.top, phone ? wr.top : pr.top, 0);
    const right = Math.min(wr.right, phone ? wr.right : pr.right, window.innerWidth), bottom = Math.min(wr.bottom, phone ? wr.bottom : pr.bottom, window.innerHeight);
    if (right-left < 2 || bottom-top < 2) return null;
    const stage = document.createElement('div'); stage.className = 'pageFlipViewport';
    stage.setAttribute('aria-hidden','true'); stage.inert = true;
    Object.assign(stage.style,{left:`${left}px`,top:`${top}px`,width:`${right-left}px`,height:`${bottom-top}px`,perspective:`${Math.max(850,(right-left)*2.3)}px`});
    const sheet = document.createElement('div'); sheet.className = 'pageFlipSheet';
    const copy = page.cloneNode(true); copy.removeAttribute('id'); copy.className = 'pageFlipCopy';
    copy.querySelectorAll('.deleteBtn,.resizeHandle,.rotateHandle,.rotateLabel').forEach(el=>el.remove());
    copy.querySelectorAll('.selected').forEach(el=>el.classList.remove('selected'));
    Object.assign(copy.style,{position:'absolute',left:`${pr.left-left}px`,top:`${pr.top-top}px`,width:page.style.width,height:page.style.height,transform:`scale(${viewScale})`,transformOrigin:'top left',transition:'none',visibility:'visible',opacity:'1'});
    if (phone) {
        for (const key of ['backgroundColor','backgroundImage','backgroundPosition','backgroundSize','backgroundRepeat']) sheet.style[key] = pageWrapper.style[key];
        copy.style.background = 'transparent';
    }
    const shade = document.createElement('div'); shade.className = 'pageFlipShade';
    sheet.append(copy,shade); stage.append(sheet); bookContainer.append(stage);
    return {stage,sheet,shade};
}
function animateFlipHalf(view, direction, entering) {
    if (!view) return Promise.resolve();
    const edge = direction * (entering ? 1 : -1);
    const flat = 'translateX(0%) rotateY(0deg)';
    const folded = `translateX(${edge*12}%) rotateY(${edge*82}deg)`;
    const timing = {duration:300,easing:'ease-in-out',fill:'both'};
    if (typeof view.sheet.animate !== 'function') return Promise.resolve();
    const animation = view.sheet.animate(entering ? [{transform:folded},{transform:flat}] : [{transform:flat},{transform:folded}],timing);
    view.shade.style.background = `linear-gradient(${edge>0?'90':'270'}deg,rgba(0,0,0,.48),transparent 85%)`;
    view.shade.animate(entering ? [{opacity:1},{opacity:0}] : [{opacity:0},{opacity:1}],timing);
    // A timeout also releases the navigation lock if the browser suspends animation.
    return Promise.race([animation.finished.catch(()=>{}),new Promise(resolve=>setTimeout(resolve,380))]);
}
async function turnBookPage(direction) {
    const target = currentPage + direction;
    if (isFlipping || activePageExport || pageGesture || target<0 || target>=pages.length) return;
    isFlipping = true;
    const priorVisibility = page.style.visibility;
    const priorWallpaperHidden = pageWrapper.classList.contains('flippingWallpaper');
    let outgoing, incoming;
    const oldInert = bookContainer.inert;
    try {
        clearSelection();
        toggleBackgroundPanel(false);
        bookContainer.inert = true;
        const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (animate) {
            outgoing = visibleFlipSheet();
            if (outgoing) {page.style.visibility='hidden'; pageWrapper.classList.add('flippingWallpaper'); await animateFlipHalf(outgoing,direction,false);}
        }
        currentPage=target;
        renderPage();
        // Each new page starts centered in its own scrollable viewport. Zoom is unchanged.
        pageWrapper.scrollLeft = Math.max(0,(pageWrapper.scrollWidth-pageWrapper.clientWidth)/2);
        pageWrapper.scrollTop = portraitPhone() ? 0 : Math.max(0,(pageWrapper.scrollHeight-pageWrapper.clientHeight)/2);
        if (animate) {
            incoming = visibleFlipSheet();
            outgoing?.stage.remove();
            if (incoming) {page.style.visibility='hidden'; pageWrapper.classList.add('flippingWallpaper'); await animateFlipHalf(incoming,direction,true);}
        }
        saveData();
    } finally {
        outgoing?.stage.remove(); incoming?.stage.remove();
        page.style.visibility = priorVisibility;
        pageWrapper.classList.toggle('flippingWallpaper',priorWallpaperHidden);
        bookContainer.inert = oldInert;
        isFlipping=false;
    }
}
leftArrow.onclick = () => turnBookPage(-1);
rightArrow.onclick = () => turnBookPage(1);

addPageBtn.onclick = () => { if (pageGesture || isFlipping) return; clearSelection(); pages.push([]); pageBackgrounds.push(null); currentPage = pages.length - 1; renderPage(); saveData(); };
deletePageBtn.onclick = () => { if(!pageGesture && !isFlipping && pages.length > 1) { clearSelection(); pages.splice(currentPage, 1); pageBackgrounds.splice(currentPage, 1); currentPage = Math.max(0, currentPage - 1); renderPage(); saveData(); }};

// Cover wallpaper and PNG download. The displayed image is also the exported image.
const downloadCoverBtn = document.getElementById("downloadCoverBtn");
const coverDownloadStatus = document.getElementById("coverDownloadStatus");
const coverWallpaperFile = document.getElementById("coverWallpaperFile");
const resetCoverBtn = document.getElementById("resetCoverBtn");
const originalCoverURL = "https://img.freepik.com/free-vector/dark-blue-polygonal-mosaic-background_1035-18012.jpg";
const localCoverURL = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNzAwIiBoZWlnaHQ9IjkwMCIgdmlld0JveD0iMCAwIDE3MDAgOTAwIj48cG9seWdvbiBwb2ludHM9IjAuMCwwLjAgMjQyLjksMC4wIDI0Ni40LDIwOS40IiBmaWxsPSIjMDQxNTQzIiBzdHJva2U9IiMwNDE1NDMiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMC4wLDAuMCAwLjAsMTgwLjAgMjQ2LjQsMjA5LjQiIGZpbGw9IiMwNTEyNDgiIHN0cm9rZT0iIzA1MTI0OCIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIyNDIuOSwwLjAgNDg1LjcsMC4wIDI0Ni40LDIwOS40IiBmaWxsPSIjMDQyOTU1IiBzdHJva2U9IiMwNDI5NTUiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iNDg1LjcsMC4wIDI0Ni40LDIwOS40IDU1OS40LDE1OS44IiBmaWxsPSIjMDMzNTVkIiBzdHJva2U9IiMwMzM1NWQiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iNDg1LjcsMC4wIDcyOC42LDAuMCA3NzEuMSwxOTkuNiIgZmlsbD0iIzAzNDg2ZCIgc3Ryb2tlPSIjMDM0ODZkIiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjQ4NS43LDAuMCA1NTkuNCwxNTkuOCA3NzEuMSwxOTkuNiIgZmlsbD0iIzAzNTg4NyIgc3Ryb2tlPSIjMDM1ODg3IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjcyOC42LDAuMCA5NzEuNCwwLjAgNzcxLjEsMTk5LjYiIGZpbGw9IiMwMjU3NzkiIHN0cm9rZT0iIzAyNTc3OSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI5NzEuNCwwLjAgNzcxLjEsMTk5LjYgOTk3LjIsMTQyLjYiIGZpbGw9IiMwMjc4YTEiIHN0cm9rZT0iIzAyNzhhMSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI5NzEuNCwwLjAgMTIxNC4zLDAuMCAxMTM4LjYsMTY4LjkiIGZpbGw9IiMwMTg5YjEiIHN0cm9rZT0iIzAxODliMSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI5NzEuNCwwLjAgOTk3LjIsMTQyLjYgMTEzOC42LDE2OC45IiBmaWxsPSIjMDI4NGFiIiBzdHJva2U9IiMwMjg0YWIiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMTIxNC4zLDAuMCAxNDU3LjEsMC4wIDExMzguNiwxNjguOSIgZmlsbD0iIzAxODA5ZiIgc3Ryb2tlPSIjMDE4MDlmIiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjE0NTcuMSwwLjAgMTEzOC42LDE2OC45IDE0OTYuNiwxNTYuMiIgZmlsbD0iIzAxYjVkYyIgc3Ryb2tlPSIjMDFiNWRjIiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjE0NTcuMSwwLjAgMTcwMC4wLDAuMCAxNzAwLjAsMTgwLjAiIGZpbGw9IiMwMGRlZmYiIHN0cm9rZT0iIzAwZGVmZiIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIxNDU3LjEsMC4wIDE0OTYuNiwxNTYuMiAxNzAwLjAsMTgwLjAiIGZpbGw9IiMwMGFjY2QiIHN0cm9rZT0iIzAwYWNjZCIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIwLjAsMTgwLjAgMjQ2LjQsMjA5LjQgMC4wLDM2MC4wIiBmaWxsPSIjMDQxNTNlIiBzdHJva2U9IiMwNDE1M2UiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMjQ2LjQsMjA5LjQgMC4wLDM2MC4wIDI0My4xLDM0Mi41IiBmaWxsPSIjMDUyOTVjIiBzdHJva2U9IiMwNTI5NWMiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMjQ2LjQsMjA5LjQgNTU5LjQsMTU5LjggNTQxLjEsNDAyLjciIGZpbGw9IiMwMzQ1NzEiIHN0cm9rZT0iIzAzNDU3MSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIyNDYuNCwyMDkuNCAyNDMuMSwzNDIuNSA1NDEuMSw0MDIuNyIgZmlsbD0iIzAzMzM1OSIgc3Ryb2tlPSIjMDMzMzU5IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjU1OS40LDE1OS44IDc3MS4xLDE5OS42IDU0MS4xLDQwMi43IiBmaWxsPSIjMDI0NTY1IiBzdHJva2U9IiMwMjQ1NjUiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iNzcxLjEsMTk5LjYgNTQxLjEsNDAyLjcgNzEyLjgsNDA3LjkiIGZpbGw9IiMwMzZjOTkiIHN0cm9rZT0iIzAzNmM5OSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI3NzEuMSwxOTkuNiA5OTcuMiwxNDIuNiA5MDEuNCwzOTAuMCIgZmlsbD0iIzAyNmY5NCIgc3Ryb2tlPSIjMDI2Zjk0IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9Ijc3MS4xLDE5OS42IDcxMi44LDQwNy45IDkwMS40LDM5MC4wIiBmaWxsPSIjMDI2ZTk1IiBzdHJva2U9IiMwMjZlOTUiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iOTk3LjIsMTQyLjYgMTEzOC42LDE2OC45IDkwMS40LDM5MC4wIiBmaWxsPSIjMDE3ODliIiBzdHJva2U9IiMwMTc4OWIiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMTEzOC42LDE2OC45IDkwMS40LDM5MC4wIDEyNzQuMywzMjYuNSIgZmlsbD0iIzAxOWRjNSIgc3Ryb2tlPSIjMDE5ZGM1IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjExMzguNiwxNjguOSAxNDk2LjYsMTU2LjIgMTQ5MC4wLDM2NS43IiBmaWxsPSIjMDBjNGVjIiBzdHJva2U9IiMwMGM0ZWMiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMTEzOC42LDE2OC45IDEyNzQuMywzMjYuNSAxNDkwLjAsMzY1LjciIGZpbGw9IiMwMDlkYmUiIHN0cm9rZT0iIzAwOWRiZSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIxNDk2LjYsMTU2LjIgMTcwMC4wLDE4MC4wIDE0OTAuMCwzNjUuNyIgZmlsbD0iIzAwOThiNCIgc3Ryb2tlPSIjMDA5OGI0IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjE3MDAuMCwxODAuMCAxNDkwLjAsMzY1LjcgMTcwMC4wLDM2MC4wIiBmaWxsPSIjMDBlNGZmIiBzdHJva2U9IiMwMGU0ZmYiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMC4wLDM2MC4wIDI0My4xLDM0Mi41IDMxNS43LDUxMi4yIiBmaWxsPSIjMDUyZjYyIiBzdHJva2U9IiMwNTJmNjIiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMC4wLDM2MC4wIDAuMCw1NDAuMCAzMTUuNyw1MTIuMiIgZmlsbD0iIzAzMTgzYSIgc3Ryb2tlPSIjMDMxODNhIiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjI0My4xLDM0Mi41IDU0MS4xLDQwMi43IDMxNS43LDUxMi4yIiBmaWxsPSIjMDMzZjZiIiBzdHJva2U9IiMwMzNmNmIiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iNTQxLjEsNDAyLjcgMzE1LjcsNTEyLjIgNDkyLjEsNTc2LjciIGZpbGw9IiMwMzRkN2IiIHN0cm9rZT0iIzAzNGQ3YiIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI1NDEuMSw0MDIuNyA3MTIuOCw0MDcuOSA3NTAuOCw1MjEuNyIgZmlsbD0iIzAyNWU4NSIgc3Ryb2tlPSIjMDI1ZTg1IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjU0MS4xLDQwMi43IDQ5Mi4xLDU3Ni43IDc1MC44LDUyMS43IiBmaWxsPSIjMDM2MjhmIiBzdHJva2U9IiMwMzYyOGYiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iNzEyLjgsNDA3LjkgOTAxLjQsMzkwLjAgNzUwLjgsNTIxLjciIGZpbGw9IiMwMjg4YjgiIHN0cm9rZT0iIzAyODhiOCIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI5MDEuNCwzOTAuMCA3NTAuOCw1MjEuNyA5MDQuNSw1ODIuMiIgZmlsbD0iIzAyN2RhNiIgc3Ryb2tlPSIjMDI3ZGE2IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjkwMS40LDM5MC4wIDEyNzQuMywzMjYuNSAxMjEwLjEsNTg3LjYiIGZpbGw9IiMwMTkyYjYiIHN0cm9rZT0iIzAxOTJiNiIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI5MDEuNCwzOTAuMCA5MDQuNSw1ODIuMiAxMjEwLjEsNTg3LjYiIGZpbGw9IiMwMTc3OTkiIHN0cm9rZT0iIzAxNzc5OSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIxMjc0LjMsMzI2LjUgMTQ5MC4wLDM2NS43IDEyMTAuMSw1ODcuNiIgZmlsbD0iIzAwOWViZSIgc3Ryb2tlPSIjMDA5ZWJlIiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjE0OTAuMCwzNjUuNyAxMjEwLjEsNTg3LjYgMTM5OS44LDU3MC4wIiBmaWxsPSIjMDA5YWI4IiBzdHJva2U9IiMwMDlhYjgiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMTQ5MC4wLDM2NS43IDE3MDAuMCwzNjAuMCAxNzAwLjAsNTQwLjAiIGZpbGw9IiMwMDlhYjgiIHN0cm9rZT0iIzAwOWFiOCIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIxNDkwLjAsMzY1LjcgMTM5OS44LDU3MC4wIDE3MDAuMCw1NDAuMCIgZmlsbD0iIzAwYTNjMiIgc3Ryb2tlPSIjMDBhM2MyIiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjAuMCw1NDAuMCAzMTUuNyw1MTIuMiAwLjAsNzIwLjAiIGZpbGw9IiMwNTIwNTMiIHN0cm9rZT0iIzA1MjA1MyIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIzMTUuNyw1MTIuMiAwLjAsNzIwLjAgMjkzLjAsNzYwLjMiIGZpbGw9IiMwNDI1NTEiIHN0cm9rZT0iIzA0MjU1MSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIzMTUuNyw1MTIuMiA0OTIuMSw1NzYuNyA0MDguNiw3MDcuNyIgZmlsbD0iIzA0NDg3OCIgc3Ryb2tlPSIjMDQ0ODc4IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjMxNS43LDUxMi4yIDI5My4wLDc2MC4zIDQwOC42LDcwNy43IiBmaWxsPSIjMDQzZjcyIiBzdHJva2U9IiMwNDNmNzIiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iNDkyLjEsNTc2LjcgNzUwLjgsNTIxLjcgNDA4LjYsNzA3LjciIGZpbGw9IiMwMzVjOGIiIHN0cm9rZT0iIzAzNWM4YiIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI3NTAuOCw1MjEuNyA0MDguNiw3MDcuNyA2NTYuOCw3NDQuMiIgZmlsbD0iIzAyNDQ2NSIgc3Ryb2tlPSIjMDI0NDY1IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9Ijc1MC44LDUyMS43IDkwNC41LDU4Mi4yIDk0OC4yLDc2NC4xIiBmaWxsPSIjMDI4ZGJjIiBzdHJva2U9IiMwMjhkYmMiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iNzUwLjgsNTIxLjcgNjU2LjgsNzQ0LjIgOTQ4LjIsNzY0LjEiIGZpbGw9IiMwMjU3NzciIHN0cm9rZT0iIzAyNTc3NyIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI5MDQuNSw1ODIuMiAxMjEwLjEsNTg3LjYgOTQ4LjIsNzY0LjEiIGZpbGw9IiMwMjk4YzMiIHN0cm9rZT0iIzAyOThjMyIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIxMjEwLjEsNTg3LjYgOTQ4LjIsNzY0LjEgMTE5NC4zLDc0Ni4zIiBmaWxsPSIjMDFhN2QyIiBzdHJva2U9IiMwMWE3ZDIiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMTIxMC4xLDU4Ny42IDEzOTkuOCw1NzAuMCAxNTE2LjAsNjk0LjkiIGZpbGw9IiMwMGMxZTciIHN0cm9rZT0iIzAwYzFlNyIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIxMjEwLjEsNTg3LjYgMTE5NC4zLDc0Ni4zIDE1MTYuMCw2OTQuOSIgZmlsbD0iIzAwYTJjNSIgc3Ryb2tlPSIjMDBhMmM1IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjEzOTkuOCw1NzAuMCAxNzAwLjAsNTQwLjAgMTUxNi4wLDY5NC45IiBmaWxsPSIjMDA5OGI0IiBzdHJva2U9IiMwMDk4YjQiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMTcwMC4wLDU0MC4wIDE1MTYuMCw2OTQuOSAxNzAwLjAsNzIwLjAiIGZpbGw9IiMwMDk4YjUiIHN0cm9rZT0iIzAwOThiNSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIwLjAsNzIwLjAgMjkzLjAsNzYwLjMgMjQyLjksOTAwLjAiIGZpbGw9IiMwNTFiNGEiIHN0cm9rZT0iIzA1MWI0YSIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIwLjAsNzIwLjAgMC4wLDkwMC4wIDI0Mi45LDkwMC4wIiBmaWxsPSIjMDQwOTMxIiBzdHJva2U9IiMwNDA5MzEiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMjkzLjAsNzYwLjMgNDA4LjYsNzA3LjcgMjQyLjksOTAwLjAiIGZpbGw9IiMwNDJiNTciIHN0cm9rZT0iIzA0MmI1NyIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI0MDguNiw3MDcuNyAyNDIuOSw5MDAuMCA0ODUuNyw5MDAuMCIgZmlsbD0iIzAzMmE1MCIgc3Ryb2tlPSIjMDMyYTUwIiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjQwOC42LDcwNy43IDY1Ni44LDc0NC4yIDcyOC42LDkwMC4wIiBmaWxsPSIjMDI0MTY0IiBzdHJva2U9IiMwMjQxNjQiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iNDA4LjYsNzA3LjcgNDg1LjcsOTAwLjAgNzI4LjYsOTAwLjAiIGZpbGw9IiMwMzNjNjIiIHN0cm9rZT0iIzAzM2M2MiIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSI2NTYuOCw3NDQuMiA5NDguMiw3NjQuMSA3MjguNiw5MDAuMCIgZmlsbD0iIzAzNmI5NyIgc3Ryb2tlPSIjMDM2Yjk3IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9Ijk0OC4yLDc2NC4xIDcyOC42LDkwMC4wIDk3MS40LDkwMC4wIiBmaWxsPSIjMDI2OTkxIiBzdHJva2U9IiMwMjY5OTEiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iOTQ4LjIsNzY0LjEgMTE5NC4zLDc0Ni4zIDEyMTQuMyw5MDAuMCIgZmlsbD0iIzAxODRhOCIgc3Ryb2tlPSIjMDE4NGE4IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9Ijk0OC4yLDc2NC4xIDk3MS40LDkwMC4wIDEyMTQuMyw5MDAuMCIgZmlsbD0iIzAyN2RhNCIgc3Ryb2tlPSIjMDI3ZGE0IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjExOTQuMyw3NDYuMyAxNTE2LjAsNjk0LjkgMTIxNC4zLDkwMC4wIiBmaWxsPSIjMDFhN2NkIiBzdHJva2U9IiMwMWE3Y2QiIHN0cm9rZS13aWR0aD0iMSIvPjxwb2x5Z29uIHBvaW50cz0iMTUxNi4wLDY5NC45IDEyMTQuMyw5MDAuMCAxNDU3LjEsOTAwLjAiIGZpbGw9IiMwMGFiZDAiIHN0cm9rZT0iIzAwYWJkMCIgc3Ryb2tlLXdpZHRoPSIxIi8+PHBvbHlnb24gcG9pbnRzPSIxNTE2LjAsNjk0LjkgMTcwMC4wLDcyMC4wIDE3MDAuMCw5MDAuMCIgZmlsbD0iIzAwYjZkOSIgc3Ryb2tlPSIjMDBiNmQ5IiBzdHJva2Utd2lkdGg9IjEiLz48cG9seWdvbiBwb2ludHM9IjE1MTYuMCw2OTQuOSAxNDU3LjEsOTAwLjAgMTcwMC4wLDkwMC4wIiBmaWxsPSIjMDBlMmZmIiBzdHJva2U9IiMwMGUyZmYiIHN0cm9rZS13aWR0aD0iMSIvPjwvc3ZnPg==";
let defaultCoverURL = localCoverURL;
let customCoverURL = null;
let coverRevision = 0;
function showCoverStatus(message) {
    coverDownloadStatus.textContent = message;
    coverDownloadStatus.hidden = !message;
}
function renderCover() {
    coverScreen.style.backgroundImage = `url("${customCoverURL || defaultCoverURL}")`;
    resetCoverBtn.hidden = !customCoverURL;
}
function loadCoverImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const timer = setTimeout(() => reject(new Error("Wallpaper load timed out.")), 7000);
        if (/^https?:/.test(url)) img.crossOrigin = "anonymous";
        img.onload = () => {clearTimeout(timer); resolve(img);};
        img.onerror = () => {clearTimeout(timer); reject(new Error("Wallpaper cannot be loaded."));};
        img.src = url;
    });
}
function loadSavedCover() {
    const revision = coverRevision;
    const req = db.transaction("bookData", "readonly").objectStore("bookData").get("customCoverURL");
    req.onerror=syncBookError;
    req.onsuccess = () => {
        if (coverRevision === revision) {customCoverURL = req.result || null; renderCover();} syncBookPart();
    };
}
function persistCover() {
    if (!db) {showCoverStatus("Cover applied, but browser storage is unavailable."); return;}
    const tx = db.transaction("bookData", "readwrite");
    trackBookWrite(tx);
    tx.objectStore("bookData").put(customCoverURL, "customCoverURL");
    tx.onabort = () => showCoverStatus("Cover applied, but could not be saved to browser storage.");
}
renderCover();
// Only switch to the original external image if it is canvas-safe.
loadCoverImage(originalCoverURL).then(img => {
    const test = document.createElement("canvas"); test.width = test.height = 1;
    const ctx = test.getContext("2d"); ctx.drawImage(img,0,0,1,1); test.toDataURL();
    defaultCoverURL = originalCoverURL; if (!customCoverURL) renderCover();
}).catch(() => {});
async function exportCoverPNG(img) {
    const bounds = coverScreen.getBoundingClientRect();
    if (!bounds.width || !bounds.height) throw new Error("Open the cover before downloading.");
    const panel = coverScreen.querySelector(".coverContent");
    const heading = panel.querySelector("h1");
    const rect = panel.getBoundingClientRect();
    const panelStyle = getComputedStyle(panel), headingStyle = getComputedStyle(heading);
    const width = bounds.width, height = bounds.height;
    const scale = Math.min(2, 8192 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(canvas.width / width, canvas.height / height);
    ctx.fillStyle = getComputedStyle(coverScreen).backgroundColor;
    ctx.fillRect(0, 0, width, height);
    const fit = Math.max(width / img.naturalWidth, height / img.naturalHeight);
    const iw = img.naturalWidth * fit, ih = img.naturalHeight * fit;
    ctx.drawImage(img, (width - iw) / 2, (height - ih) / 2, iw, ih);
    const x = rect.left - bounds.left, y = rect.top - bounds.top;
    ctx.fillStyle = panelStyle.backgroundColor;
    ctx.beginPath(); ctx.roundRect(x, y, rect.width, rect.height, parseFloat(panelStyle.borderTopLeftRadius) || 0); ctx.fill();
    ctx.font = `${headingStyle.fontWeight} ${headingStyle.fontSize} ${headingStyle.fontFamily}`;
    ctx.fillStyle = headingStyle.color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(heading.textContent.trim(), x + rect.width / 2, y + rect.height / 2);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("PNG creation failed.")), "image/png"));
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = "Sticker-Book-Cover.png";
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function downloadStickerCover() {
    if (downloadCoverBtn.disabled) return;
    downloadCoverBtn.disabled = true; downloadCoverBtn.textContent = "Preparing Cover…";
    showCoverStatus("");
    try { await exportCoverPNG(await loadCoverImage(customCoverURL || defaultCoverURL)); }
    catch (error) { console.warn(error); showCoverStatus("Could not download this cover. Please try again or upload a new image."); }
    finally { downloadCoverBtn.disabled = false; downloadCoverBtn.textContent = "Download Cover"; }
}
downloadCoverBtn.addEventListener("click", downloadStickerCover);
coverWallpaperFile.addEventListener("change", async () => {
    const file = coverWallpaperFile.files[0]; if (!file) return;
    const revision = ++coverRevision;
    showCoverStatus("Loading image…");
    try {
        const src = await readUploadedImage(file);
        if (revision !== coverRevision) return;
        customCoverURL = src; renderCover(); showCoverStatus(""); persistCover();
    } catch (error) { if (revision === coverRevision) showCoverStatus("Could not open that image. Choose a valid PNG, JPG, WEBP or GIF."); }
    finally { coverWallpaperFile.value = ""; }
});
resetCoverBtn.addEventListener("click", () => { ++coverRevision; customCoverURL = null; renderCover(); showCoverStatus(""); persistCover(); });

openBookBtn.onclick = () => { 
    coverScreen.style.opacity = "0"; 
    setTimeout(() => { coverScreen.style.display = "none"; bookContainer.style.display = "block"; renderPage(); }, 800); 
};

backBtn.onclick = () => {
    clearSelection();
    toggleItemsPanel(false);
    toggleBackgroundPanel(false);
    bookContainer.style.display = "none"; coverScreen.style.display = "flex"; 
    setTimeout(() => { coverScreen.style.opacity = "1"; }, 50); 
};

pageWrapper.onpointerdown = (e) => {
    if (e.target === page || e.target === pageStage || e.target === pageWrapper) {
        // Keep touch multi-selection while the empty canvas is panned.
        if (!multiSelectMode) clearSelection();
    }
};


[fontPanel, layerPanel].forEach((panel) => {
    loadFloatingPanelState(panel);
    enableFloatingPanel(panel);
    panel.querySelector('.panelClose').addEventListener('click', () => {panel.style.display = 'none';});
});

window.addEventListener("resize", () => {
    if (!activePageExport && !pageGesture) updateZoom();
    if (mobileLayout.matches && selectedItem !== null && pages[currentPage]?.[selectedItem]?.type === "text") layerPanel.style.display = "none";
    [fontPanel, layerPanel].forEach((panel) => {
        if (panel.style.display === "block") {
            keepFloatingPanelInsideScreen(panel);
            saveFloatingPanelState(panel);
        }
    });
});

if (typeof ResizeObserver === 'function') {
    const viewportObserver = new ResizeObserver(() => {
        if (!activePageExport && !pageGesture && !isFlipping) updateZoom();
    });
    viewportObserver.observe(pageWrapper);
}
document.fonts?.ready.then(()=>{if(!activePageExport&&!pageGesture)updateZoom();});

// --- Touch-Optimized Layering Logic ---
const handleLayerChange = (action) => {
    if (selectedItem === null) return;

    const item = pages[currentPage].splice(selectedItem, 1)[0];

    if (action === "front") {
        pages[currentPage].push(item);
        selectedItem = pages[currentPage].length - 1;
    } else if (action === "back") {
        pages[currentPage].unshift(item);
        selectedItem = 0;
    } 

    selectedIndices = new Set([selectedItem]);
    renderPage();
    saveData();
};

[
    { btn: frontBtn, action: "front" },
    { btn: backBtnLayer, action: "back" },
    { btn: document.getElementById("textFrontBtn"), action: "front" },
    { btn: document.getElementById("textBackBtn"), action: "back" }
    
].forEach(({ btn, action }) => {
    btn.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation(); 
        handleLayerChange(action);
    };
});

// Sync only book content; current page, zoom, and floating panel positions stay device-specific.
window.syncAdapter={
 id:'sticker-book',
 localSaveStatus(){return saveTimeout!==null&&localSaveState.startsWith('Saving')?'Saving to this device…':localSaveState;},
 async retryLocalSave(){
   await syncBookReady;if(!db||syncBookFailed)throw Error('Sticker Book storage is unavailable. Reload and try again.');
   clearTimeout(saveTimeout);saveTimeout=null;
   await new Promise((resolve,reject)=>{const tx=db.transaction('bookData','readwrite'),store=tx.objectStore('bookData');trackBookWrite(tx);
     store.put(pages,'pages');store.put(pageBackgrounds,'pageBackgrounds');store.put(customCoverURL,'customCoverURL');store.put(sharedPageSize,'sharedPageSize');store.put(currentPage,'currentPage');store.put(zoomLevel,'fitZoomLevel');if(mobileLayout.matches)store.put(zoomLevel,'phoneFullViewZoom');
     tx.oncomplete=resolve;tx.onabort=()=>reject(Error('Local save failed. Download a backup before freeing browser storage.'));
   });
 },
 async snapshot(){await syncBookReady; if(!db||syncBookFailed)throw Error('Sticker Book storage is unavailable. Reload the website before syncing.');return JSON.parse(JSON.stringify({pages,pageBackgrounds,customCoverURL,...(sharedPageSize?{sharedPageSize}:{})}));},
 validate(d){
   const src=s=>typeof s==='string'&&/^data:image\/(?:png|jpeg|webp|gif|bmp|avif);base64,[a-z0-9+/=\s]+$/i.test(s);
   if(!d||!Array.isArray(d.pages)||!d.pages.length||!Array.isArray(d.pageBackgrounds)||d.pageBackgrounds.length!==d.pages.length||(d.customCoverURL!==null&&!src(d.customCoverURL)))throw Error('Invalid sticker book snapshot.');
   if(d.sharedPageSize!==undefined&&!validPageSize(d.sharedPageSize))throw Error('Invalid shared page size.');
   for(const p of d.pages){if(!Array.isArray(p))throw Error('Invalid sticker page.');for(const i of p){if(!i||!['sticker','text'].includes(i.type)||![i.x,i.y,i.size,i.rotation??0].every(Number.isFinite)||i.size<=0||(i.type==='sticker'?!src(i.src):typeof i.text!=='string'||typeof i.font!=='string'))throw Error('Invalid sticker or text item.');}}
   for(const b of d.pageBackgrounds){if(b===null)continue;if(!b||!['preset','upload','color'].includes(b.type)||b.type==='upload'&&!src(b.src)||b.type==='preset'&&!wallpaperPresets.some(p=>p.id===b.id)||b.type==='color'&&!/^#[0-9a-f]{6}$/i.test(b.color))throw Error('Invalid page background.');}
 },
 empty(d){return d.pages.length===1&&d.pages[0].length===0&&d.pageBackgrounds[0]===null&&d.customCoverURL===null;},
 interacting(){return pageGesture||isFlipping||pageExportDialog.open||selectedIndices.size>0||document.activeElement===textEditBox||document.querySelector('#presentationScreen:not([hidden])')!==null;},
 async apply(d,expected,canonical){
   this.validate(d);await syncBookReady;if(canonical(await this.snapshot())!==expected)throw Error('Local book changed during sync.');
   // Stop pending writes, prevent new pointer interaction during the short atomic transaction.
   clearTimeout(saveTimeout);saveTimeout=null;const surfaces=[coverScreen,bookContainer];const old=surfaces.map(el=>el.inert);surfaces.forEach(el=>el.inert=true);
   const index=Math.min(currentPage,d.pages.length-1);
   try{
     await new Promise((resolve,reject)=>{const tx=db.transaction('bookData','readwrite'),s=tx.objectStore('bookData');trackBookWrite(tx);s.put(d.pages,'pages');s.put(d.pageBackgrounds,'pageBackgrounds');s.put(d.customCoverURL,'customCoverURL');s.put(index,'currentPage');s.put(zoomLevel,'fitZoomLevel');s.put(d.sharedPageSize||null,'sharedPageSize');tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(Error('Could not save downloaded book to this device.'));});
     pages=d.pages;sharedPageSize=d.sharedPageSize||null;pageBackgrounds=d.pageBackgrounds;customCoverURL=d.customCoverURL;++coverRevision;currentPage=index;clearSelection();renderCover();renderPage();
   }finally{surfaces.forEach((el,i)=>el.inert=old[i]);}
 }
};
