const {spawn}=require('node:child_process');
const path=require('node:path');
const env={...process.env};
if(process.platform==='win32'){
 const preload=path.join(__dirname,'windows-build-fs.cjs').replaceAll('\\','/');
 env.NODE_OPTIONS=`${env.NODE_OPTIONS||''} --require="${preload}"`.trim();
}
const build=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'build'],{stdio:'inherit',env});
build.on('error',error=>{console.error(error);process.exitCode=1;});
build.on('exit',(code,signal)=>{if(signal){console.error(`Build stopped: ${signal}`);process.exitCode=1;}else process.exitCode=code??1;});
