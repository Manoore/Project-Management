// Next exports parent and child segment directories concurrently. Serialize
// recursive mkdir calls within each Windows build worker to avoid intermittent
// EPERM races. Preserve mkdir results and errors; do not bypass file permissions.
if(process.platform==='win32'){
 const fs=require('node:fs');
 const mkdir=fs.promises.mkdir.bind(fs.promises);
 let tail=Promise.resolve();
 fs.promises.mkdir=(directory,options)=>{
  if(!options||typeof options!=='object'||!options.recursive)return mkdir(directory,options);
  const task=tail.then(()=>mkdir(directory,options));
  tail=task.then(()=>undefined,()=>undefined);
  return task;
 };
}
