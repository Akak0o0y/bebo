import {test,expect} from '@playwright/test';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
// The real drawing page, with invented drawings in place of the main process.
const file=(name:string)=>pathToFileURL(path.resolve('electron',name)).href;
test('a drawing finishes its animation when Bebo’s panel resizes just after it',async({page})=>{
 await page.setViewportSize({width:1200,height:700});await page.goto(file('guide-draw.html'));
 const draw=(y:number)=>page.evaluate(top=>window.dispatchEvent(new CustomEvent('bebo-guide-scene',{detail:{key:'1',total:1,bars:[{x:300,y:top,w:620,h:90}],marks:[{id:1,shape:'box',text:'Click here',x:100,y:100,w:120,h:40}]}})),y);
 await draw(560);await draw(480);await expect(page.locator('.note.new')).toHaveCount(1);await page.waitForTimeout(400);await draw(470);await expect(page.locator('.note')).toHaveCount(1);await expect(page.locator('.note.new')).toHaveCount(0);
});
