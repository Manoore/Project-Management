import {defineConfig,devices} from '@playwright/test';
export default defineConfig({testDir:'./tests/e2e',fullyParallel:false,workers:1,retries:process.env.CI?1:0,timeout:60000,use:{baseURL:'http://localhost:3150',trace:'retain-on-failure',screenshot:'only-on-failure'},reporter:[['list'],['html',{open:'never'}]],projects:[{name:'chromium',use:{...devices['Desktop Chrome']}}],webServer:{command:'node scripts/e2e-server.cjs',url:'http://localhost:3150/signin',reuseExistingServer:false,timeout:120000}});

