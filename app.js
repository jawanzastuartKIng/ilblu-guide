const config=window.FLIPBOOK_CONFIG||{};
const $=id=>document.getElementById(id);
const els=Object.fromEntries(["viewerShell","publicationTitle","pageStatus","openButton","shareButton","fullscreenButton","dropZone","bookMount","flipbook","welcome","welcomeOpen","loading","loadingText","loadingProgress","dropMessage","controlDock","thumbButton","firstPage","previousPage","dockPrevious","pageInput","pageTotal","dockNext","nextPage","lastPage","zoomOut","zoomIn","downloadButton","thumbDrawer","closeThumbs","thumbGrid","fileInput"].map(id=>[id,$(id)]));
const pdfjsUrl="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs";
const workerUrl="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
let imageMode=false, imageSources=[], pdfExportBusy=false;
let pdfDoc=null,pageFlip=null,currentUrl="",objectUrl="",zoom=1,hasBackPadding=false,pageImageUrls=[],panX=0,panY=0,pinch=null,pinchSession=false,lastTap=0,ignoreTapUntil=0;

function isTouchDevice(){return navigator.maxTouchPoints>0||matchMedia("(pointer: coarse)").matches||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)}
function isMobileLandscape(){return isTouchDevice()&&innerWidth>innerHeight}
function syncViewportMode(){els.viewerShell.classList.toggle("mobile-landscape",isMobileLandscape());fitBook();if(pdfDoc)setTimeout(()=>centerBook(Number(els.pageInput.value)||1),60)}

document.documentElement.style.setProperty("--accent",config.accent||"#28b6d8");
els.publicationTitle.textContent=config.title||"My Publication";document.title=config.title||"My Publication";
function loading(show,text="Opening publication…",progress="Please wait"){els.loading.hidden=!show;els.loadingText.textContent=text;els.loadingProgress.textContent=progress}
function error(message){loading(false);els.pageStatus.textContent=message;alert(message)}
async function pdfjs(){const lib=await import(pdfjsUrl);lib.GlobalWorkerOptions.workerSrc=workerUrl;return lib}
async function renderCanvas(pageNumber,targetWidth=900){const page=await pdfDoc.getPage(pageNumber),base=page.getViewport({scale:1}),scale=targetWidth/base.width,viewport=page.getViewport({scale});const canvas=document.createElement("canvas");canvas.width=Math.round(viewport.width);canvas.height=Math.round(viewport.height);await page.render({canvasContext:canvas.getContext("2d",{alpha:false}),viewport}).promise;return canvas}
async function renderPageImage(pageNumber){
  const canvas=await renderCanvas(pageNumber);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Could not prepare this page.")),"image/jpeg",.94));
  const image=document.createElement("img"),url=URL.createObjectURL(blob);pageImageUrls.push(url);image.src=url;image.alt=`Page ${pageNumber}`;image.draggable=false;
  if(image.decode)await image.decode();else await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject});
  return image;
}

async function loadPdf(source,name="Publication",url=""){
  loading(true,"Opening publication…","Reading PDF");
  try{
    resetBook();imageMode=false;imageSources=[];
    const lib=await pdfjs();pdfDoc=await lib.getDocument(source).promise;currentUrl=url;
    els.publicationTitle.textContent=name.replace(/\.pdf$/i,"");document.title=els.publicationTitle.textContent;els.welcome.hidden=true;els.controlDock.hidden=false;els.downloadButton.hidden=config.allowDownload===false||!url;
    if(url){els.downloadButton.href=url;els.downloadButton.download=name}
    const pages=[];hasBackPadding=pdfDoc.numPages%2===1;
    for(let n=1;n<=pdfDoc.numPages;n++){
      loading(true,"Building flipbook…",`Rendering page ${n} of ${pdfDoc.numPages}`);
      if(hasBackPadding&&n===pdfDoc.numPages){const inside=document.createElement("div");inside.className="page inside-cover";inside.dataset.density="soft";els.flipbook.append(inside);pages.push(inside)}
      const page=document.createElement("div");page.className=`page${n===1||n===pdfDoc.numPages?" page-cover":""}`;page.dataset.density="soft";
      page.append(await renderPageImage(n));const label=document.createElement("span");label.className="page-number";label.textContent=n;page.append(label);els.flipbook.append(page);pages.push(page);
    }
    initializeBook(pages);

  }catch(e){error(e.message||"This PDF could not be opened.")}
}


function resetBook(){
  if(pageFlip){pageFlip.destroy();pageFlip=null}
  if(!els.flipbook.isConnected){els.flipbook=document.createElement("div");els.flipbook.id="flipbook";els.flipbook.className="flipbook";els.bookMount.append(els.flipbook)}
  pageImageUrls.forEach(URL.revokeObjectURL);pageImageUrls=[];els.flipbook.textContent="";els.thumbGrid.textContent="";
  zoom=1;panX=0;panY=0;pinch=null;pinchSession=false;fitBook();
}
function initializeBook(pages){
  if(!window.St?.PageFlip)throw new Error("The page-turn engine did not load. Refresh and try again.");
    pageFlip=new window.St.PageFlip(els.flipbook,{width:660,height:1020,size:"stretch",minWidth:175,maxWidth:1000,minHeight:270,maxHeight:1545,showCover:true,usePortrait:true,mobileScrollSupport:false,autoSize:true,drawShadow:true,maxShadowOpacity:.62,flippingTime:950,clickEventForward:true,swipeDistance:24,showPageCorners:true,disableFlipByClick:false});
    const nativeStartUserTouch=pageFlip.startUserTouch.bind(pageFlip);pageFlip.startUserTouch=point=>{if(!pinchSession&&Date.now()>=ignoreTapUntil)nativeStartUserTouch(point)};
    pageFlip.loadFromHTML(pages);pageFlip.on("flip",e=>update(internalToPdf(e.data)));pageFlip.on("changeOrientation",()=>setTimeout(()=>centerBook(Number(els.pageInput.value)||1),80));update(1);buildThumbs();fitBook();setTimeout(()=>centerBook(1),120);loading(false);
}
function loadImage(src,n){
  const image=new Image();image.alt="Guide page "+n;image.draggable=false;image.src=src;
  return new Promise((resolve,reject)=>{if(image.complete&&image.naturalWidth)resolve(image);else{image.onload=()=>resolve(image);image.onerror=()=>reject(new Error("Could not load guide page "+n));}});
}
async function loadImages(sources){
  loading(true,"Opening Il Blu guide…","Loading page images");
  try{
    resetBook();imageMode=true;imageSources=[...sources];pdfDoc={numPages:sources.length};currentUrl="";
    els.publicationTitle.textContent=config.title;document.title=config.title;els.welcome.hidden=true;els.controlDock.hidden=false;
    els.downloadButton.hidden=config.allowDownload===false;els.downloadButton.href="#";els.downloadButton.removeAttribute("download");
    const images=await Promise.all(sources.map((src,i)=>loadImage(src,i+1)));
    const pages=[];hasBackPadding=sources.length%2===1;
    images.forEach((image,i)=>{const n=i+1;
      if(hasBackPadding&&n===sources.length){const blank=document.createElement("div");blank.className="page inside-cover";blank.dataset.density="soft";blank.setAttribute("aria-hidden","true");els.flipbook.append(blank);pages.push(blank)}
      const page=document.createElement("div");page.className="page"+(n===1||n===sources.length?" page-cover":"");page.dataset.density="soft";
      page.append(image);els.flipbook.append(page);pages.push(page);
    });
    initializeBook(pages);
  }catch(e){error(e.message||"The Il Blu guide could not be opened.")}
}
async function downloadGuide(event){
  if(!imageMode)return;
  event.preventDefault();if(pdfExportBusy)return;pdfExportBusy=true;
  const original=els.pageStatus.textContent;
  try{
    els.pageStatus.textContent="Preparing PDF…";
    if(!window.jspdf?.jsPDF){await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js";script.onload=resolve;script.onerror=()=>reject(new Error("PDF library could not load"));document.head.append(script)})}
    const doc=new window.jspdf.jsPDF({unit:"mm",format:[165,255],orientation:"portrait",compress:true});
    for(let i=0;i<imageSources.length;i++){
      const image=await loadImage(imageSources[i],i+1);const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0);
      if(i)doc.addPage([165,255],"portrait");const scale=Math.min(165/canvas.width,255/canvas.height),w=canvas.width*scale,h=canvas.height*scale;doc.addImage(canvas.toDataURL("image/jpeg",.94),"JPEG",(165-w)/2,(255-h)/2,w,h);
    }
    doc.save("Il-Blu-Welcome-Guide.pdf");els.pageStatus.textContent="Guide downloaded";
  }catch(e){els.pageStatus.textContent="PDF unavailable — try again";console.error(e)}finally{pdfExportBusy=false;setTimeout(()=>{if(imageMode)els.pageStatus.textContent="Page "+els.pageInput.value+" of "+pdfDoc.numPages},2500)}
}

function update(page){if(!pdfDoc)return;els.viewerShell.classList.toggle("book-closed-front",page===1);els.viewerShell.classList.toggle("book-closed-back",page===pdfDoc.numPages);els.pageInput.value=page;els.pageTotal.textContent=`/ ${pdfDoc.numPages}`;els.pageStatus.textContent=`Page ${page} of ${pdfDoc.numPages}`;[els.previousPage,els.dockPrevious,els.firstPage].forEach(b=>b.disabled=page<=1);[els.nextPage,els.dockNext,els.lastPage].forEach(b=>b.disabled=page>=pdfDoc.numPages);document.querySelectorAll(".thumb").forEach(t=>t.classList.toggle("active",Number(t.dataset.page)===page));setTimeout(()=>centerBook(page),40)}
function pdfToInternal(page){return hasBackPadding&&page===pdfDoc.numPages?page:page-1}
function internalToPdf(index){if(hasBackPadding&&index===pdfDoc.numPages-1)return pdfDoc.numPages-1;if(hasBackPadding&&index>=pdfDoc.numPages)return pdfDoc.numPages;return Math.min(index+1,pdfDoc.numPages)}
function centerBook(page){if(!pdfDoc||!pageFlip)return;const single=pageFlip.getOrientation()==="portrait";els.viewerShell.classList.toggle("single-page",single);const quarter=pageFlip.getBoundsRect().pageWidth/2;const offset=single?0:page===1?-quarter:page===pdfDoc.numPages?quarter:0;els.flipbook.style.transform="translateX("+offset+"px)"}
function fitBook(){const base=isMobileLandscape()?.78:1;els.bookMount.style.setProperty("--zoom",base*zoom);els.bookMount.style.setProperty("--pan-x",`${panX}px`);els.bookMount.style.setProperty("--pan-y",`${panY}px`)}
function touchDistance(a,b){return Math.hypot(b.clientX-a.clientX,b.clientY-a.clientY)}
function touchMidpoint(a,b){return{x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2}}
function resetMobileZoom(){zoom=1;panX=0;panY=0;fitBook();els.pageStatus.textContent=pdfDoc?`Page ${els.pageInput.value} of ${pdfDoc.numPages}`:"Zoom reset"}
function cancelPagePeel(){if(!pageFlip)return;pageFlip.isUserTouch=false;pageFlip.isUserMove=false;const controller=pageFlip.getFlipController?.(),render=pageFlip.getRender?.();if(!controller||controller.getState()==="read")return;render?.finishAnimation();render?.setBottomPage(null);render?.setFlippingPage(null);render?.clearShadow();controller.setState("read");controller.reset();pageFlip.getPageCollection()?.show(pageFlip.getCurrentPageIndex())}
function beginPinch(e){if(e.touches.length!==2)return;pinchSession=true;cancelPagePeel();const a=e.touches[0],b=e.touches[1],mid=touchMidpoint(a,b);pinch={distance:touchDistance(a,b),zoom,midX:mid.x,midY:mid.y,panX,panY};els.viewerShell.classList.add("pinching");e.preventDefault();e.stopPropagation()}
function movePinch(e){if(!pinch||e.touches.length!==2)return;const a=e.touches[0],b=e.touches[1],mid=touchMidpoint(a,b);zoom=Math.max(.72,Math.min(2.8,pinch.zoom*(touchDistance(a,b)/pinch.distance)));panX=pinch.panX+(mid.x-pinch.midX);panY=pinch.panY+(mid.y-pinch.midY);fitBook();e.preventDefault();e.stopPropagation()}
function endTouch(e){if(pinchSession){e.preventDefault();e.stopPropagation();if(pinch&&e.touches.length<2){pinch=null;els.viewerShell.classList.remove("pinching")}if(e.touches.length===0){ignoreTapUntil=Date.now()+450;setTimeout(()=>{pinchSession=false},80)}return}if(e.touches.length||Date.now()<ignoreTapUntil)return;const now=Date.now();if(now-lastTap<320){resetMobileZoom();lastTap=0;e.preventDefault()}else lastTap=now}
function flipNext(){pageFlip?.flipNext("top")}
function flipPrev(){pageFlip?.flipPrev("top")}
async function buildThumbs(){for(let n=1;n<=pdfDoc.numPages;n++){const b=document.createElement("button");b.className="thumb";b.dataset.page=n;b.type="button";const c=imageMode?await loadImage(imageSources[n-1],n):await renderCanvas(n,170),s=document.createElement("span");s.textContent=n;b.append(c,s);b.onclick=()=>{pageFlip.flip(pdfToInternal(n),"top");els.thumbDrawer.hidden=true};els.thumbGrid.append(b)}}
function choose(){els.fileInput.click()}
function openFile(file){if(!file||(!file.type.includes("pdf")&&!file.name.toLowerCase().endsWith(".pdf")))return error("Please choose a PDF file.");if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(file);loadPdf({url:objectUrl},file.name,objectUrl)}
async function share(){const data={title:els.publicationTitle.textContent,text:`View ${els.publicationTitle.textContent}`,url:location.href};if(navigator.share){try{await navigator.share(data);return}catch(e){if(e.name==="AbortError")return}}try{await navigator.clipboard.writeText(location.href);els.pageStatus.textContent="Link copied"}catch{window.prompt("Copy the guide link:",location.href)}}

[els.openButton,els.welcomeOpen].forEach(b=>b.addEventListener("click",choose));els.fileInput.addEventListener("change",e=>openFile(e.target.files[0]));[els.nextPage,els.dockNext].forEach(b=>b.addEventListener("click",flipNext));[els.previousPage,els.dockPrevious].forEach(b=>b.addEventListener("click",flipPrev));els.firstPage.onclick=()=>pageFlip?.flip(0,"top");els.lastPage.onclick=()=>pageFlip?.flip(pdfToInternal(pdfDoc.numPages),"top");els.pageInput.onchange=()=>{if(!pdfDoc)return;const n=Number(els.pageInput.value);if(!Number.isFinite(n)||!Number.isInteger(n)){update(internalToPdf(pageFlip.getCurrentPageIndex()));return}pageFlip?.flip(pdfToInternal(Math.max(1,Math.min(pdfDoc.numPages,n))),"top")};els.zoomIn.onclick=()=>{zoom=Math.min(1.22,zoom+.08);fitBook()};els.zoomOut.onclick=()=>{zoom=Math.max(.72,zoom-.08);fitBook()};els.thumbButton.onclick=()=>els.thumbDrawer.hidden=!els.thumbDrawer.hidden;els.closeThumbs.onclick=()=>els.thumbDrawer.hidden=true;els.fullscreenButton.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else els.pageStatus.textContent="Fullscreen unavailable on this device"}catch{els.pageStatus.textContent="Fullscreen unavailable on this device"}};els.shareButton.onclick=share;els.downloadButton.addEventListener("click",downloadGuide);
document.addEventListener("keydown",e=>{if(e.target.tagName==="INPUT")return;if(e.key==="ArrowRight"||e.key==="PageDown")flipNext();if(e.key==="ArrowLeft"||e.key==="PageUp")flipPrev();if(e.key==="Escape")els.thumbDrawer.hidden=true});els.dropZone.addEventListener("dragover",e=>{e.preventDefault();els.viewerShell.classList.add("dragging")});els.dropZone.addEventListener("dragleave",()=>els.viewerShell.classList.remove("dragging"));els.dropZone.addEventListener("drop",e=>{e.preventDefault();els.viewerShell.classList.remove("dragging");openFile(e.dataTransfer.files[0])});
els.dropZone.addEventListener("touchstart",beginPinch,{passive:false,capture:true});els.dropZone.addEventListener("touchmove",movePinch,{passive:false,capture:true});els.dropZone.addEventListener("touchend",endTouch,{passive:false,capture:true});els.dropZone.addEventListener("touchcancel",endTouch,{passive:false,capture:true});
addEventListener("resize",syncViewportMode);addEventListener("orientationchange",()=>{zoom=1;panX=0;panY=0;setTimeout(syncViewportMode,120)});syncViewportMode();
const params=new URLSearchParams(location.search),defaultPdf=config.defaultPdf;if(defaultPdf){loadPdf({url:defaultPdf},config.title,defaultPdf)}else if(config.defaultImages?.length){loadImages(config.defaultImages)}else{loading(false);els.welcome.hidden=false;els.controlDock.hidden=true}
