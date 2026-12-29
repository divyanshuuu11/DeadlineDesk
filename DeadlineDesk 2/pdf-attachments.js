"use strict";
/* Private PDF attachments — browser IndexedDB, NOT shared/cloud storage. */
(function(){
 const DB="deadlinedesk-pdf-attachments-v1", STORE="pdfs", MAX=10*1024*1024;
 const $=id=>document.getElementById(id);
 const fileInput=$("assignmentPdf"), status=$("pdfUploadStatus"), removeBox=$("pdfRemove");
 let detailId=null, editorNonce=0, previewUrl=null;
 function showError(s){if(status){status.textContent=s;status.classList.add("is-error");}}
 function showStatus(s){if(status){status.textContent=s||"";status.classList.remove("is-error");}}
 function db(){
   return new Promise((ok,no)=>{
     if(!window.indexedDB)return no(Error("IndexedDB is unavailable in this browser."));
     const r=indexedDB.open(DB,1);
     r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE,{keyPath:"id"});};
     r.onsuccess=()=>ok(r.result);
     r.onerror=()=>no(Error("Unable to open local PDF storage."));
     r.onblocked=()=>no(Error("Close other DeadlineDesk tabs and try again."));
   });
 }
 async function op(mode,id,entry){
   const d=await db();
   try{return await new Promise((ok,no)=>{
     const tx=d.transaction(STORE,mode==="get"?"readonly":"readwrite");
     const object=tx.objectStore(STORE);
     const request=mode==="get"?object.get(String(id)):mode==="put"?object.put(entry):object.delete(String(id));
     let result=null;
     request.onsuccess=()=>{result=request.result||null;};
     tx.oncomplete=()=>ok(result);
     tx.onerror=()=>no(tx.error||Error("PDF storage failed."));
     tx.onabort=()=>no(tx.error||Error("PDF storage was cancelled."));
   });}finally{d.close();}
 }
 const get=id=>op("get",id);
 const remove=id=>op("remove",id);
 async function validate(file){
   if(!(file instanceof File))throw Error("Select a PDF file.");
   if(!file.size)throw Error("This file is empty.");
   if(file.size>MAX)throw Error("The PDF must be 10 MB or smaller.");
   if(!/\.pdf$/i.test(file.name))throw Error("Only .pdf files are supported.");
   if(file.type&&!["application/pdf","application/x-pdf"].includes(file.type))throw Error("This file is not recognized as a PDF.");
   if(new TextDecoder("ascii").decode(await file.slice(0,5).arrayBuffer())!=="%PDF-")throw Error("The selected file is not a valid PDF.");
   return file;
 }
 async function resetEditor(id,demo){
   const nonce=++editorNonce;
   fileInput.value="";removeBox.checked=false;$("pdfExisting").hidden=true;
   showStatus(demo?"Demo mode does not save PDF attachments.":"");
   if(!id||demo)return;
   try{
     const record=await get(id);
     if(nonce!==editorNonce||!record)return;
     $("pdfExistingName").textContent="Current PDF: "+record.name;
     $("pdfExisting").hidden=false;
   }catch{if(nonce===editorNonce)showError("Cannot read the PDF stored in this browser.");}
 }
 async function prepareEditorSave(demo){
   const file=fileInput.files?.[0];
   if(demo&&file)throw Error("Exit demo mode before attaching a PDF.");
   if(file){await validate(file);return demo?null:{type:"put",file};}
   if(removeBox.checked&&!demo)return {type:"remove"};
   return null;
 }
 async function applyEditorSave(id,action){
   if(!action)return;
   if(action.type==="remove")return remove(id);
   if(action.type!=="put")throw Error("Invalid PDF operation.");
   const file=await validate(action.file);
   return op("put",id,{id:String(id),name:file.name.slice(0,150),size:file.size,blob:file,addedAt:new Date().toISOString()});
 }
 function clearDetail(){detailId=null;$("detailPdfSection").hidden=true;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;}
 async function showDetails(id,demo){
   clearDetail();if(demo||!id)return;
   detailId=String(id);
   try{
     const record=await get(id);
     if(detailId!==String(id)||!$("detail").open||!record)return;
     $("detailPdfName").textContent=record.name+" · "+(record.size/1048576).toFixed(2)+" MB";
     $("detailPdfSection").hidden=false;
   }catch{}
 }
 async function openPdf(download){
   if(!detailId)return;
   const newTab=download?null:window.open("","_blank");
   if(newTab)newTab.opener=null;
   try{
     const record=await get(detailId);
     if(!record?.blob)throw Error("PDF missing from this browser.");
     const url=URL.createObjectURL(record.blob);
     if(download){
       const a=document.createElement("a");a.href=url;a.download=record.name||"assignment.pdf";
       document.body.append(a);a.click();a.remove();
       setTimeout(()=>URL.revokeObjectURL(url),30000);
     }else if(newTab){newTab.location.href=url;previewUrl=url;}
     else{window.open(url,"_blank","noopener,noreferrer");setTimeout(()=>URL.revokeObjectURL(url),120000);}
   }catch(error){newTab?.close();alert(error.message||"Unable to open PDF.");}
 }
 fileInput?.addEventListener("change",async()=>{
   showStatus("");const file=fileInput.files?.[0];if(!file)return;
   try{await validate(file);removeBox.checked=false;showStatus("Ready to save: "+file.name+" ("+(file.size/1048576).toFixed(2)+" MB)");}
   catch(e){fileInput.value="";showError(e.message);}
 });
 $("quickUploadPdf")?.addEventListener("click",()=>{
   if(typeof openEditor==="function"){openEditor();fileInput?.click();}
 });
 $("detail")?.addEventListener("close",clearDetail);
 $("detailPdfOpen")?.addEventListener("click",()=>openPdf(false));
 $("detailPdfDownload")?.addEventListener("click",()=>openPdf(true));
 window.DeadlineDeskPDF={get,remove,resetEditor,prepareEditorSave,applyEditorSave,showDetails,showError};
})();