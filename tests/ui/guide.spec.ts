import {test,expect} from '@playwright/test';
const bridge=(status:object)=>`window.bebo={status:async()=>({connected:true}),onTalk:()=>()=>{},onStopped:()=>()=>{},setAvatarState:async()=>{},guideStatus:async()=>(${JSON.stringify(status)}),guideOpen:async()=>{window.guideOpened=(window.guideOpened||0)+1;},onGuideChanged:()=>()=>{}}`;
test('Home names the working shortcut and calls Bebo',async({page})=>{
 await page.addInitScript(bridge({shortcut:'Ctrl + Alt + B',stopShortcut:true,open:false}));await page.goto('/');
 const card=page.getByRole('region',{name:'Talk with Bebo'});await expect(card).toContainText('Ctrl + Alt + B');await expect(card).toContainText('talk');
 await card.getByRole('button',{name:'Call Bebo'}).click();expect(await page.evaluate(()=>(window as any).guideOpened)).toBe(1);
 await page.screenshot({path:'test-results/guide-card.png',fullPage:true});
});
test('Home says so when other apps have taken the shortcuts',async({page})=>{
 await page.addInitScript(bridge({shortcut:'',stopShortcut:false,open:false}));await page.goto('/');
 const card=page.getByRole('region',{name:'Talk with Bebo'});await expect(card).toContainText('Other apps are using');await expect(card).toContainText('Ctrl + Alt + Escape');
});
test('a refusal to open is shown on the card',async({page})=>{
 await page.addInitScript(bridge({shortcut:'Ctrl + Alt + J',stopShortcut:true,open:false}));
 await page.addInitScript(()=>{(window as any).bebo.guideOpen=async()=>{throw new Error("Error invoking remote method 'bebo:guide:open': Error: Bebo could not come to the screen.");};});
 await page.goto('/');const card=page.getByRole('region',{name:'Talk with Bebo'});await card.getByRole('button',{name:'Call Bebo'}).click();await expect(card.getByRole('alert')).toHaveText('Bebo could not come to the screen.');
});
test('the browser preview does not offer it',async({page})=>{await page.goto('/');await expect(page.getByRole('heading',{name:'Just say the word.'})).toBeVisible();await expect(page.getByRole('region',{name:'Talk with Bebo'})).toHaveCount(0);});
