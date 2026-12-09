import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,existsSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {startStudioServer} from '../server/index.mjs';

const windowsChrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
const executablePath=process.env.WIDGETCRAFT_CHROME??(existsSync(windowsChrome)?windowsChrome:undefined);
const dataDir=mkdtempSync(join(tmpdir(),'widgetcraft-browser-'));
const {server,url}=await startStudioServer({port:0,dataDir});
let browser;
const screenshotDir=process.env.WIDGETCRAFT_SCREENSHOTS;
try {
  browser=await chromium.launch({executablePath,headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(url);
  await page.locator('.monaco-editor').waitFor();
  await page.getByText('Hello, World!',{exact:true}).waitFor();
  if(screenshotDir) {
    mkdirSync(screenshotDir,{recursive:true});
    await page.screenshot({path:join(screenshotDir,'workspace.png')});
  }
  await page.getByRole('button',{name:'Command palette'}).click();
  await page.getByRole('textbox',{name:'Find a command'}).fill('compatibility');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog',{name:'API compatibility'}).waitFor();
  if(screenshotDir) await page.screenshot({path:join(screenshotDir,'compatibility.png')});
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+F');
  await page.getByRole('textbox',{name:'Search the active project'}).fill('Script.setWidget');
  await page.locator('.search-results button').first().click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByLabel('Appearance',{exact:true}).selectOption('oled');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'oled');
  await page.getByLabel('Language',{exact:true}).selectOption('uk');
  assert.equal(await page.locator('html').getAttribute('lang'),'uk');
  await page.getByLabel('Мова',{exact:true}).selectOption('en');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Template library'}).click();
  await page.getByRole('dialog',{name:'Template library'}).waitFor();
  if(screenshotDir) await page.screenshot({path:join(screenshotDir,'templates.png')});
  await page.keyboard.press('Escape');

  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Export PNG'}).click();
  const image=readFileSync(await (await pending).path());
  assert.equal(image.readUInt32BE(16),1014);
  assert.equal(image.readUInt32BE(20),474);
  await page.getByRole('button',{name:'Place widget'}).click();
  await page.getByRole('button',{name:'Template library'}).click();
  await page.getByRole('button',{name:'Use Clock template',exact:true}).click();
  await page.getByRole('dialog',{name:'Template library'}).waitFor({state:'hidden'});
  await page.getByLabel('Widget size',{exact:true}).selectOption('small');
  await page.getByRole('button',{name:'Place widget'}).click();
  await page.getByRole('group',{name:/hello-world\.js ·/i}).waitFor();
  await page.getByRole('group',{name:/clock\.js ·/i}).waitFor();
  await page.getByRole('button',{name:'Remove widget from Home Screen'}).click();
  assert.equal(await page.getByRole('group',{name:/clock\.js ·/i}).count(),0);

  await page.getByRole('button',{name:'Auto preview on'}).click();
  await page.locator('.monaco-editor').first().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('const invalid = ;');
  await page.getByRole('tab',{name:/Problems/}).click();
  await page.getByRole('button',{name:/Unexpected token/}).waitFor();
  await page.reload();
  await page.getByRole('tab',{name:/Problems/}).click();
  await page.getByRole('button',{name:/Unexpected token/}).waitFor();
  await page.getByRole('button',{name:'Send to iPhone'}).click();
  await page.getByRole('dialog',{name:'Send to iPhone'}).waitFor();
  await page.keyboard.press('Escape');

  await page.getByRole('button',{name:'Command palette'}).click();
  await page.getByRole('textbox',{name:'Find a command'}).fill('assistant');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog',{name:'Coding assistant'}).waitFor();
  assert.equal(await page.getByLabel('Provider',{exact:true}).inputValue(),'ollama');
  assert.equal(await page.getByRole('button',{name:'Send prompt'}).isDisabled(),true);
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator('.preview').evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
  await page.setViewportSize({width:320,height:780});
  assert.ok(await page.locator('.workspace').evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('Verified editor, diagnostics, project search, settings/localization, preview and PNG, templates, compatibility, transfer, assistant opt-in and mobile layout.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  rmSync(dataDir,{recursive:true,force:true});
}
