(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const state = { png: null, files: [], extractFile: null, outputBlob: null, zipBlob: null, imageUrl: null };
  const fmt = n => { if (!Number.isFinite(n)) return "—"; const units=["B","KB","MB","GB"]; let i=0; while(n>=1024&&i<units.length-1){n/=1024;i++;} return `${n.toFixed(i?2:0)} ${units[i]}`; };
  const show = el => el.classList.remove("hidden"), hide = el => el.classList.add("hidden");
  const err = (id,msg) => { $(id).textContent=msg; show($(id)); };
  const clearErr = id => hide($(id));
  const setProgress = (prefix,pct,label) => { $(`${prefix}-progress-bar`).style.width=`${pct}%`; $(`${prefix}-progress-pct`).textContent=`${pct}%`; $(`${prefix}-progress-label`).textContent=label; };
  const isPng = async file => {
    if (!file || file.size < 45) return false;
    const b = new Uint8Array(await file.slice(0,8).arrayBuffer());
    return b.every((v,i)=>v===[137,80,78,71,13,10,26,10][i]);
  };
  function bindDrop(zone,input,onFiles) {
    zone.addEventListener("click",()=>input.click());
    zone.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();input.click();}});
    input.addEventListener("change",()=>{onFiles([...input.files]);input.value="";});
    ["dragenter","dragover"].forEach(t=>zone.addEventListener(t,e=>{e.preventDefault();zone.classList.add("drag");}));
    ["dragleave","drop"].forEach(t=>zone.addEventListener(t,e=>{e.preventDefault();zone.classList.remove("drag");}));
    zone.addEventListener("drop",e=>onFiles([...e.dataTransfer.files]));
  }
  function updateHideButton(){ $("hide-button").disabled=!(state.png&&state.files.length&&window.JSZip); }
  async function setPng(file){
    clearErr("hide-error");
    if(!file)return;
    if(file.type!=="image/png" && !file.name.toLowerCase().endsWith(".png")){err("hide-error","Please choose a PNG image.");return;}
    if(!(await isPng(file))){err("hide-error","This file does not have a valid PNG signature.");return;}
    state.png=file;
    $("png-name").textContent=file.name;$("png-size").textContent=fmt(file.size);
    hide($("png-drop"));show($("png-file-row"));show($("png-preview-wrap"));
    if(state.imageUrl)URL.revokeObjectURL(state.imageUrl);
    state.imageUrl=URL.createObjectURL(file);$("png-preview").src=state.imageUrl;
    hide($("hide-result"));updateHideButton();
  }
  function addFiles(files){
    clearErr("hide-error");
    const additions=files.filter(f=>!state.files.some(x=>x.name===f.name&&x.size===f.size&&x.lastModified===f.lastModified));
    state.files.push(...additions);renderFiles();hide($("hide-result"));updateHideButton();
  }
  function renderFiles(){
    const list=$("file-list");list.innerHTML="";
    state.files.forEach((f,i)=>{
      const row=document.createElement("div");row.className="file-item";
      const ext=(f.name.split(".").pop()||"FILE").slice(0,5).toUpperCase();
      const type=document.createElement("span");type.className="file-type";type.textContent=ext;
      const meta=document.createElement("div");meta.className="file-meta";
      const name=document.createElement("b");name.textContent=f.name;
      const size=document.createElement("span");size.textContent=fmt(f.size);
      meta.append(name,size);
      const remove=document.createElement("button");remove.className="remove";remove.textContent="×";remove.setAttribute("aria-label",`Remove ${f.name}`);remove.onclick=()=>{state.files.splice(i,1);renderFiles();updateHideButton();};
      row.append(type,meta,remove);list.append(row);
    });
    state.files.length?show(list):hide(list);
    $("total-size").textContent=`${state.files.length} file${state.files.length===1?"":"s"} · ${fmt(state.files.reduce((a,f)=>a+f.size,0))}`;
  }
  // Walk PNG chunks so the ZIP starts immediately after the complete IEND chunk.
  function pngEnd(bytes){
    const sig=[137,80,78,71,13,10,26,10];
    if(bytes.length<20||!sig.every((v,i)=>bytes[i]===v))throw Error("Invalid PNG signature.");
    let p=8;
    while(p+12<=bytes.length){
      const len=(bytes[p]*0x1000000)+(bytes[p+1]<<16)+(bytes[p+2]<<8)+bytes[p+3];
      if(len>bytes.length-p-12)throw Error("PNG chunk length is invalid or the image is truncated.");
      const type=String.fromCharCode(...bytes.subarray(p+4,p+8));
      p+=12+len;
      if(type==="IEND")return p;
    }
    throw Error("PNG is incomplete: IEND chunk was not found.");
  }
  function findZipStart(bytes, minStart){
    // Find EOCD within the maximum ZIP comment window; reject multi-disk archives.
    const min=Math.max(minStart,bytes.length-22-65535);
    for(let e=bytes.length-22;e>=min;e--){
      if(bytes[e]!==0x50||bytes[e+1]!==0x4b||bytes[e+2]!==0x05||bytes[e+3]!==0x06)continue;
      const v=new DataView(bytes.buffer,bytes.byteOffset+e,bytes.length-e);
      const disk=v.getUint16(4,true),cdDisk=v.getUint16(6,true);
      const entriesDisk=v.getUint16(8,true),entries=v.getUint16(10,true);
      const cdSize=v.getUint32(12,true),cdOffset=v.getUint32(16,true),comment=v.getUint16(20,true);
      if(e+22+comment>bytes.length||disk!==0||cdDisk!==0||entriesDisk!==entries)continue;
      const start=e-cdSize-cdOffset;
      if(start>=minStart&&start<e&&bytes[start]===0x50&&bytes[start+1]===0x4b&&bytes[start+2]===0x03&&bytes[start+3]===0x04)return start;
    }
    return -1;
  }
  async function build(){
    clearErr("hide-error");hide($("hide-result"));show($("hide-progress"));$("hide-button").disabled=true;
    try{
      setProgress("hide",8,"Validating PNG…");
      const pngBytes=new Uint8Array(await state.png.arrayBuffer());
      const end=pngEnd(pngBytes);
      if(end!==pngBytes.length)throw Error("The selected PNG already contains trailing data. Use a clean PNG as the carrier image.");
      setProgress("hide",24,"Creating ZIP archive…");
      const zip=new JSZip();
      state.files.forEach(f=>zip.file(f.name,f,{date:new Date(f.lastModified||Date.now())}));
      const zipBytes=await zip.generateAsync({type:"uint8array",compression:"DEFLATE",compressionOptions:{level:6}},m=>setProgress("hide",25+Math.round(m.percent*.55),"Compressing files…"));
      setProgress("hide",88,"Appending archive…");
      const combined=new Uint8Array(pngBytes.length+zipBytes.length);
      combined.set(pngBytes,0);combined.set(zipBytes,pngBytes.length);
      state.outputBlob=new Blob([combined],{type:"image/png"});
      // Verify image prefix remains byte-for-byte identical and ZIP can be parsed.
      const check=new Uint8Array(await state.outputBlob.slice(0,pngBytes.length).arrayBuffer());
      if(check.length!==pngBytes.length||!check.every((v,i)=>v===pngBytes[i]))throw Error("PNG integrity check failed.");
      await JSZip.loadAsync(state.outputBlob);
      setProgress("hide",100,"Complete");
      $("result-detail").textContent=`${state.files.length} file(s) · ${fmt(zipBytes.length)} ZIP archive · ${fmt(combined.length)} total`;
      $("result-image").src=URL.createObjectURL(state.outputBlob);show($("hide-result"));
      $("download-png").onclick=()=>download(state.outputBlob,`${state.png.name.replace(/\.png$/i,"")}-hidden.png`);
    }catch(e){err("hide-error",e.message||"Could not create the hidden PNG.");}
    finally{setTimeout(()=>hide($("hide-progress")),500);updateHideButton();}
  }
  function download(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  async function setExtract(file){
    clearErr("extract-error");hide($("extract-result"));if(!file)return;
    state.extractFile=file;$("extract-name").textContent=file.name;$("extract-size").textContent=fmt(file.size);hide($("extract-drop"));show($("extract-file-row"));
    show($("extract-progress"));setProgress("extract",10,"Reading file…");
    try{
      const bytes=new Uint8Array(await file.arrayBuffer());setProgress("extract",30,"Checking PNG and ZIP signatures…");
      let start;
      if(bytes.length>=8&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71){
        const end=pngEnd(bytes);start=findZipStart(bytes,end);
      }else{
        // Also allow a renamed image/archive file; locate the appended archive after PNG IEND.
        throw Error("This file is not a PNG image.");
      }
      if(start<0)throw Error("No appended ZIP archive was found in this PNG.");
      setProgress("extract",55,"Validating ZIP archive…");
      const zipBytes=bytes.slice(start);
      const zip=await JSZip.loadAsync(zipBytes,{checkCRC32:true});
      const names=Object.keys(zip.files).filter(n=>!zip.files[n].dir);
      if(!names.length)throw Error("A ZIP archive was detected, but it contains no files.");
      state.zipBlob=new Blob([zipBytes],{type:"application/zip"});
      $("extract-detail").textContent=`${names.length} file(s) recovered · ${fmt(zipBytes.length)} ZIP archive`;
      const list=$("archive-list");list.innerHTML="";
      names.forEach(name=>{
        const entry=document.createElement("div");entry.className="archive-entry";
        const n=document.createElement("span");n.textContent=name;
        const s=document.createElement("span");s.textContent=fmt(zip.files[name]._data&&zip.files[name]._data.uncompressedSize||0);
        entry.append(n,s);list.append(entry);
      });
      $("download-zip").onclick=()=>download(state.zipBlob,`${file.name.replace(/\.png$/i,"")}-recovered.zip`);
      setProgress("extract",100,"Archive recovered");show($("extract-result"));
    }catch(e){err("extract-error",e.message||"Could not extract an archive from this file.");}
    finally{setTimeout(()=>hide($("extract-progress")),600);}
  }
  $("hide-button").addEventListener("click",build);
  bindDrop($("png-drop"),$("png-input"),fs=>setPng(fs[0]));
  bindDrop($("files-drop"),$("files-input"),addFiles);
  bindDrop($("extract-drop"),$("extract-input"),fs=>setExtract(fs[0]));
  document.querySelectorAll(".tab").forEach(tab=>tab.addEventListener("click",()=>{
    document.querySelectorAll(".tab").forEach(t=>t.classList.toggle("active",t===tab));
    const extract=tab.dataset.mode==="extract";$( "hide-panel").classList.toggle("hidden",extract);$("extract-panel").classList.toggle("hidden",!extract);
  }));
  document.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{
    if(b.dataset.remove==="png"){state.png=null;hide($("png-file-row"));hide($("png-preview-wrap"));show($("png-drop"));if(state.imageUrl)URL.revokeObjectURL(state.imageUrl);state.imageUrl=null;}
    else{state.extractFile=null;hide($("extract-file-row"));show($("extract-drop"));}
    updateHideButton();
  }));
  if(!window.JSZip){err("hide-error","JSZip did not load. Check your internet connection and reload the page.");}
  updateHideButton();
})();