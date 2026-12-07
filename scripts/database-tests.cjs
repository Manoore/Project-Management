const {spawnSync}=require('node:child_process');
for(const name of ['planning','operations','task-experience','platform','platform-edge','demo-users','hierarchy','work-logs','work-transfer','help']){const result=spawnSync(process.execPath,[`scripts/${name}-postgres-integration.cjs`],{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
