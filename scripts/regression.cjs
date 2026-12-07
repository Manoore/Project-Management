const {spawnSync}=require('node:child_process');
const scripts=['auth-regression','project-regression','daily-work-regression','work-center-regression','workload-regression','profile-regression','planning-regression','project-view-regression','bulk-work-regression','operations-regression','platform-security-regression','work-planning-regression','work-transfer-regression','help-regression'];
for(const name of scripts){const result=spawnSync(process.execPath,[`scripts/${name}.cjs`],{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}

