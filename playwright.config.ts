import {defineConfig,devices} from '@playwright/test';
export default defineConfig({
  testDir:'./tests',
  testMatch:'**/*.e2e.ts',
  timeout:90000,
  use:{
    baseURL:'http://127.0.0.1:3310',
    trace:'retain-on-failure',
    launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}
  },
  projects:[{name:'chromium',use:{...devices['Desktop Chrome']}}],
  webServer:{command:'npm run build && npm run start',url:'http://127.0.0.1:3310/health',env:{PORT:'3310'},timeout:90000,reuseExistingServer:false}
});
