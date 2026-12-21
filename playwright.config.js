import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./test',testMatch:['*.spec.js'],retries:process.env.CI?1:0,workers:1,use:{baseURL:'http://127.0.0.1:4173'},webServer:{command:'npm start',url:'http://127.0.0.1:4173',reuseExistingServer:!process.env.CI}});
