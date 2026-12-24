import {test,expect,type Page} from '@playwright/test';
// Bebo's real page, with invented states in place of the main process.
const talk={link:'off',turn:'quiet',muted:false,heard:'',said:'',error:'',note:''};
const guide={phase:'idle',question:'',reply:'',moreSteps:false,lookAgain:false,error:'',inBebo:false,unanswered:'',remembers:false,drawn:[]};
const base={place:'stage',typing:false,asking:false,hands:false,waiting:false,problem:'',connected:true,shortcut:'Ctrl + Alt + J',canLook:true,looking:true,unsaved:false,settings:{agreed:true,corner:true,quality:'economy',voice:'marin'},talk,work:{phase:'idle'},appearance:{color:'ember',energy:'lively'},area:{x:0,y:0,width:1536,height:816},guide,perch:null,target:null};
type State=typeof base|Record<string,unknown>;
const listening={...talk,link:'on'};
async function open(page:Page,state:State=base,reduced=true){
 await page.setViewportSize({width:1536,height:864});if(reduced)await page.emulateMedia({reducedMotion:'reduce'});
 await page.addInitScript(()=>{const w=window as any;w.sent=[];w.hooks={};const on=(name:string)=>(callback:unknown)=>{w.hooks[name]=callback;return()=>{delete w.hooks[name];};};
  w.beboLive={send:(action:string,value:unknown)=>w.sent.push([action,value]),dial:async(...args:unknown[])=>w.dial?.(...args)??'',onState:on('state'),onPoint:on('point'),onFocus:on('focus'),onCall:on('call'),onHang:on('hang'),onSend:on('send')};});
 await page.goto('/?live=1');await expect.poll(async()=>(await sent(page,'ready')).length).toBeGreaterThan(0);await show(page,state);
}
const show=(page:Page,state:State)=>page.evaluate(next=>(window as any).hooks.state(next),{...base,...state} as any);
const point=(page:Page,x:number,y:number)=>page.evaluate(at=>(window as any).hooks.point(at),{x,y});
const sent=(page:Page,action:string)=>page.evaluate(name=>(window as any).sent.filter((item:unknown[])=>item[0]===name).map((item:unknown[])=>item[1]),action);
const bebo=(page:Page)=>page.locator('.live-bebo .bebo-avatar');
const middle=async(page:Page)=>{const box=(await bebo(page).boundingBox())!;return{x:box.x+box.width/2,y:box.y+box.height/2,size:box.width};};
const button=(page:Page,name:string|RegExp)=>page.getByRole('button',{name});

test('at rest Bebo is small in the top left corner and the rest of the screen is empty',async({page})=>{
 await open(page,{place:'corner'});const at=await middle(page);expect(at.x).toBeLessThan(80);expect(at.y).toBeLessThan(80);expect(at.size).toBeLessThan(80);expect(at.size).toBeGreaterThan(44);
 await expect(page.locator('.live-panel')).toHaveCount(0);expect(await page.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor+getComputedStyle(document.body).backgroundColor)).toBe('rgba(0, 0, 0, 0)rgba(0, 0, 0, 0)');
});
test('only Bebo and his panel catch the mouse',async({page})=>{
 await open(page,{place:'corner'});const at=await middle(page);await point(page,900,500);await point(page,at.x,at.y);await expect.poll(()=>sent(page,'over')).toContain(true);await point(page,900,500);await expect.poll(async()=>(await sent(page,'over')).at(-1)).toBe(false);
 await show(page,{talk:listening});const panel=(await page.locator('.live-panel').boundingBox())!;await point(page,panel.x+20,panel.y+panel.height/2);await expect.poll(async()=>(await sent(page,'over')).at(-1)).toBe(true);
});
test('while the mouse stays on Bebo every movement is answered, so a frozen page can be told apart',async({page})=>{
 await open(page,{place:'corner'});const at=await middle(page);for(const step of [0,1,2,3])await point(page,at.x+step,at.y);await expect.poll(async()=>(await sent(page,'over')).filter(Boolean).length).toBeGreaterThanOrEqual(4);
});
test('a click on the resting Bebo calls him, and while he listens there it brings him back out',async({page})=>{
 await open(page,{place:'corner'});await bebo(page).click();expect(await sent(page,'call')).toHaveLength(1);
 await show(page,{place:'corner',talk:listening});await expect(page.locator('.live-bebo')).toHaveAttribute('data-ring','listening');await bebo(page).click();expect(await sent(page,'place')).toEqual(['stage']);expect(await sent(page,'call')).toHaveLength(1);
});
test('Bebo comes to the top centre with his voice pill, and goes back when asked',async({page})=>{
 await open(page,{talk:listening});const at=await middle(page);expect(Math.abs(at.x-768)).toBeLessThan(3);expect(at.y).toBeLessThan(160);expect(at.size).toBeGreaterThan(90);
 await expect(page.locator('.live-pill')).toContainText('Listening');await button(page,'Rest in the corner').click();expect(await sent(page,'place')).toEqual(['corner']);
});
test('before the first talk Bebo says what is sent and what it costs',async({page})=>{
 await open(page,{asking:true,settings:{...base.settings,agreed:false}});const card=page.getByRole('region',{name:'Talk with me?'});for(const words of ['OpenAI','picture of this screen','your voice','cents a minute','estimate'])await expect(card).toContainText(words);
 await button(page,'Start talking').click();expect(await sent(page,'agree')).toEqual([true]);await button(page,'Just type').click();expect(await sent(page,'agree')).toEqual([true,false]);
 await show(page,{asking:true,looking:false});await expect(card).toContainText('No picture');
});
test('without a connection Bebo leads to his window',async({page})=>{await open(page,{connected:false});await expect(page.locator('.live-panel')).toContainText('Connect Luna');await button(page,'Open the Bebo window').click();expect(await sent(page,'open')).toHaveLength(1);});
test('the microphone can be muted, and the pill says so',async({page})=>{
 await open(page,{talk:listening});await button(page,'Mute the microphone').click();expect(await sent(page,'mute')).toEqual([true]);await show(page,{talk:{...listening,muted:true}});await expect(page.locator('.live-pill')).toContainText('Muted');await button(page,'Turn the microphone on').click();expect(await sent(page,'mute')).toEqual([true,false]);
});
test('what was heard and said is written, and Arabic reads from the right',async({page})=>{
 await open(page,{talk:{...listening,turn:'speaking',heard:'وين زر الحفظ؟',said:'زر الحفظ فوق على اليسار.'}});await expect(page.locator('.live-said')).toHaveText('زر الحفظ فوق على اليسار.');await expect(page.locator('.live-said')).toHaveAttribute('dir','rtl');await expect(page.locator('.live-heard')).toHaveText('وين زر الحفظ؟');
 await show(page,{talk:{...listening,turn:'speaking',said:'Top left.'}});await expect(page.locator('.live-said')).toHaveAttribute('dir','ltr');
});
test('his words also show beside him while he rests in the corner',async({page})=>{
 await open(page,{place:'corner',talk:{...listening,turn:'speaking',said:'It is saved.'}});const box=(await page.locator('.live-panel').boundingBox())!;expect(box.x).toBeGreaterThan(70);expect(box.x).toBeLessThan(140);expect(box.y).toBeLessThan(60);await expect(page.locator('.live-said')).toHaveText('It is saved.');
});
test('a click on Bebo while he speaks makes him stop talking',async({page})=>{await open(page,{talk:{...listening,turn:'speaking',said:'Well,'}});await bebo(page).click();expect(await sent(page,'hush')).toHaveLength(1);});
test('a new task or question of the worker puts an older pointer card away',async({page})=>{
 const old={phase:'answered',reply:'Click Crop photo.',drawn:[]};await open(page,{talk:listening,guide:{...base.guide,...old,drawn:[{id:1,text:'Here'}]}});await expect(page.getByText('Click Crop photo.')).toBeVisible();
 await show(page,{talk:listening,guide:{...base.guide,...old},work:{phase:'working',id:'w',title:'Save a note',text:'Saving'}});await expect(page.getByText('Click Crop photo.')).toHaveCount(0,{timeout:1500});
});
test('during a task Stop takes the place of the microphone',async({page})=>{
 await open(page,{talk:listening,work:{phase:'working',id:'w',title:'Open Notepad',text:'Opening Notepad'}});await expect(page.locator('.live-pill')).toContainText('Open Notepad');await expect(page.locator('.live-pill')).toContainText('Opening Notepad');await expect(button(page,'Mute the microphone')).toHaveCount(0);
 await button(page,'Stop').click();expect(await sent(page,'stop')).toHaveLength(1);await show(page,{waiting:true,work:{phase:'working',id:'w',title:'Open Notepad',text:'x'}});await expect(page.locator('.live-pill')).toContainText('After you');
});
test('a step that needs permission shows exactly what it is',async({page})=>{
 const work={phase:'approval',id:'s1',title:'Clean up',text:'Run a command to list files',detail:'Get-ChildItem C:\\Temp',spoken:false};await open(page,{talk:listening,work});const card=page.getByRole('region',{name:'May I do this?'});await expect(card).toContainText('Run a command to list files');await expect(card.locator('pre')).toHaveText('Get-ChildItem C:\\Temp');await expect(card).toContainText('needs a click');
 expect(await button(page,'Allow').isDisabled(),'a click meant for something else must not allow it').toBe(true);await button(page,'Allow').click();expect(await sent(page,'allow')).toEqual(['s1']);await expect(button(page,'Allow')).toBeDisabled();await button(page,'Don’t').click();expect(await sent(page,'refuse')).toHaveLength(1);
 await show(page,{talk:listening,work:{...work,id:'s2',spoken:true}});await expect(card).toContainText('say “yes”');await expect(button(page,'Allow')).toBeEnabled();await show(page,{work:{...work,id:'s3',spoken:true}});await expect(card).not.toContainText('say “yes”');
});
test('a question from the task can be answered in place',async({page})=>{
 await open(page,{work:{phase:'question',id:'q1',title:'Save',text:'What should the file be called?'}});const field=page.getByRole('textbox',{name:'Your answer'});await field.click();expect(await sent(page,'keyboard')).toContain(true);await field.fill('notes');await page.keyboard.press('Enter');expect(await sent(page,'answer')).toEqual(['notes']);
});
test('a result is shown until it is put away, and the next one shows again',async({page})=>{
 await open(page,{work:{phase:'done',id:'d1',title:'Save',text:'Saved as notes.'}});await expect(page.locator('.live-panel')).toContainText('Saved as notes.');await button(page,'Put away').click();await expect(page.locator('.live-panel')).not.toContainText('Saved as notes.');
 await show(page,{work:{phase:'problem',id:'d2',title:'Save',text:'The disk is full.'}});await expect(page.locator('.live-panel')).toContainText('The disk is full.');
});
test('Bebo flies beside the thing he points at, looks at it, and comes back',async({page})=>{
 const shown={guide:{...guide,phase:'answered',question:'Where?',reply:'Press Save.',drawn:[{id:1,text:'Here'}],moreSteps:true,lookAgain:true},perch:{x:900,y:500,w:84,h:84},target:{x:1050,y:540}};await open(page,shown);const at=await middle(page);expect(Math.abs(at.x-942)).toBeLessThan(3);expect(Math.abs(at.y-542)).toBeLessThan(3);await expect(page.locator('.live-bebo')).toHaveAttribute('data-looks','target');
 await expect(page.locator('.live-panel')).toContainText('Press Save.');await button(page,'Next step').click();await button(page,'Look again').click();expect(await sent(page,'next')).toHaveLength(1);expect(await sent(page,'again')).toHaveLength(1);await button(page,'Clear').click();expect(await sent(page,'clear')).toHaveLength(1);
 await show(page,base);await expect.poll(async()=>Math.abs((await middle(page)).x-768)).toBeLessThan(3);
});
test('with movement on, he really travels: he is seen on the way',async({page})=>{
 await open(page,{place:'corner'},false);await expect.poll(async()=>(await middle(page)).x).toBeLessThan(80);await show(page,base);const seen:number[]=[];for(let i=0;i<12;i++){seen.push((await middle(page)).x);await page.waitForTimeout(40);}expect(seen.some(x=>x>120&&x<700),JSON.stringify(seen)).toBe(true);await expect.poll(async()=>Math.abs((await middle(page)).x-768),{timeout:4000}).toBeLessThan(3);
});
test('the panel tells the drawings where it is, and when it is gone',async({page})=>{
 await open(page,{talk:listening});await expect.poll(async()=>(await sent(page,'panel')).at(-1)).toMatchObject({w:expect.any(Number)});const told=(await sent(page,'panel')).at(-1) as {x:number;y:number;w:number;h:number},box=(await page.locator('.live-panel').boundingBox())!;expect(Math.abs(told.x-box.x)).toBeLessThan(4);expect(Math.abs(told.y-box.y)).toBeLessThan(4);expect(Math.abs(told.h-box.height)).toBeLessThan(4);
 await show(page,{place:'corner'});await expect.poll(async()=>(await sent(page,'panel')).at(-1)).toBeNull();
});
test('typing: Enter sends, Escape first clears and then closes',async({page})=>{
 await open(page);await button(page,'Type instead').click();expect(await sent(page,'type')).toEqual([true]);await show(page,{typing:true});const field=page.getByRole('textbox',{name:'Type to Bebo'});await expect(field).toBeFocused();await field.fill('Where is Save?');await page.keyboard.press('Enter');expect(await sent(page,'ask')).toEqual(['Where is Save?']);await expect(field).toHaveValue('');
 await field.fill('half');await page.keyboard.press('Escape');await expect(field).toHaveValue('');expect(await sent(page,'type')).toEqual([true]);await page.keyboard.press('Escape');expect(await sent(page,'type')).toEqual([true,false]);
});
test('a typed question that failed goes back into the box, an answered one does not',async({page})=>{
 await open(page,{typing:true});const field=page.getByRole('textbox',{name:'Type to Bebo'});await field.fill('Where?');await page.keyboard.press('Enter');await show(page,{typing:true,guide:{...guide,phase:'thinking',question:'Where?',unanswered:'Where?'}});await show(page,{typing:true,guide:{...guide,phase:'error',question:'Where?',unanswered:'Where?',error:'Luna took too long to answer. Try again.'}});await expect(field).toHaveValue('Where?');await expect(page.locator('.live-panel')).toContainText('too long');
 await page.keyboard.press('Enter');await show(page,{typing:true,guide:{...guide,phase:'thinking',question:'Where?',unanswered:'Where?'}});await show(page,{typing:true,guide:{...guide,phase:'answered',question:'Where?',reply:'There.'}});await expect(field).toHaveValue('');
});
test('a new typed draft is not overwritten when an older question fails',async({page})=>{
 await open(page,{typing:true});const field=page.getByRole('textbox',{name:'Type to Bebo'});await field.fill('Old?');await page.keyboard.press('Enter');await show(page,{typing:true,guide:{...guide,phase:'thinking',question:'Old?',unanswered:'Old?'}});await field.fill('New?');await show(page,{typing:true,guide:{...guide,phase:'error',question:'Old?',unanswered:'Old?',error:'It failed.'}});await expect(field).toHaveValue('New?');
});
test('the typing box says exactly what is sent',async({page})=>{
 await open(page,{typing:true});for(const words of ['this chat','names of buttons','picture of this screen'])await expect(page.locator('.live-hint')).toContainText(words);await show(page,{typing:true,looking:false});await expect(page.locator('.live-hint')).toContainText('no picture');await show(page,{typing:true,talk:listening});await expect(page.locator('.live-hint')).toContainText('your voice');
});
test('choices: looking, voice, better voice and the corner',async({page})=>{
 await open(page,{talk:listening});await button(page,'More').click();await page.getByRole('switch',{name:'Look at my screen'}).click();await page.getByRole('switch',{name:/Better voice/}).click();await page.getByRole('switch',{name:/Wait in the corner/}).click();await page.getByLabel('Voice',{exact:true}).selectOption('cedar');
 expect(await sent(page,'setting')).toEqual([{looking:false},{quality:'best'},{corner:false},{voice:'cedar'}]);await button(page,'Hide Bebo').click();expect(await sent(page,'close')).toHaveLength(1);await button(page,'Stop listening').click();expect(await sent(page,'quiet')).toHaveLength(1);
});
test('dragged into the top left corner he rests there; dragged out he stays where he is dropped',async({page})=>{
 await open(page);let at=await middle(page);await page.mouse.move(at.x,at.y);await page.mouse.down();await page.mouse.move(400,300,{steps:5});await page.mouse.move(60,60,{steps:5});await page.mouse.up();expect(await sent(page,'place')).toEqual(['corner']);
 await show(page,{place:'corner'});at=await middle(page);await page.mouse.move(at.x,at.y);await page.mouse.down();await page.mouse.move(600,400,{steps:6});await page.mouse.up();expect(await sent(page,'place')).toEqual(['corner','stage']);expect(await sent(page,'call')).toHaveLength(0);
 await show(page,{talk:listening});at=await middle(page);expect(Math.abs(at.x-600)).toBeLessThan(6);expect(Math.abs(at.y-400)).toBeLessThan(6);const box=(await page.locator('.live-panel').boundingBox())!;expect(box.y).toBeGreaterThan(at.y);
});
test('dropped at the edge, his panel still fits on the screen',async({page})=>{
 await open(page,{talk:{...listening,said:'Hello there. '.repeat(20),turn:'speaking'}});const at=await middle(page);await page.mouse.move(at.x,at.y);await page.mouse.down();await page.mouse.move(1510,790,{steps:6});await page.mouse.up();const box=(await page.locator('.live-panel').boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(1536);expect(box.y).toBeGreaterThanOrEqual(0);expect(box.y+box.height).toBeLessThanOrEqual(816);
});
test('a very long answer stays inside the screen and can be scrolled',async({page})=>{
 await open(page,{typing:true,guide:{...guide,phase:'answered',reply:'A long answer with many words. '.repeat(150),moreSteps:true}});const box=(await page.locator('.live-panel').boundingBox())!;expect(box.y+box.height).toBeLessThanOrEqual(816);await expect(button(page,'Next step')).toBeInViewport();await expect(page.getByRole('textbox',{name:'Type to Bebo'})).toBeInViewport();
});
test('while Bebo works with the mouse nothing of his can catch it',async({page})=>{await open(page,{talk:listening,hands:true});await expect(page.locator('.live-panel')).toHaveCSS('pointer-events','none');});
test('looks',async({page})=>{
 test.setTimeout(60000);const pictures:[string,State][]=[['corner',{place:'corner',talk:{...listening,turn:'speaking',said:'It is saved.'}}],['listening',{talk:listening}],['ask',{asking:true}],['working',{talk:listening,work:{phase:'working',id:'w',title:'Open Notepad and write my list',text:'Typing the third line'}}],['approval',{talk:listening,work:{phase:'approval',id:'s',title:'x',text:'Run a command to list the files',detail:'Get-ChildItem C:\\Temp',spoken:false}}],['typing',{typing:true,guide:{...guide,phase:'answered',reply:'Open the File menu, then choose Export.',moreSteps:true}}]];
 await open(page);await page.addStyleTag({content:'html.live-root{background:linear-gradient(120deg,#e9eef5,#b9c6d8 60%,#33415a)!important}'});for(const[name,state]of pictures){await show(page,state);await page.waitForTimeout(350);await page.screenshot({path:`test-results/live-${name}.png`,clip:{x:name==='corner'?0:468,y:0,width:600,height:440}});}
});

// A second connection in the page stands in for the voice service. The microphone is an invented tone.
const answerer=()=>{const w=window as any;
 w.tracks=[];navigator.mediaDevices.getUserMedia=async()=>{const audio=new AudioContext(),out=audio.createMediaStreamDestination(),tone=audio.createOscillator();tone.connect(out);tone.start();w.tracks.push(...out.stream.getTracks());return out.stream;};
 w.dial=async(id:number,offer:string)=>{w.dialled=id;const peer=w.peer=new RTCPeerConnection();peer.ondatachannel=(event:RTCDataChannelEvent)=>{w.channel=event.channel;event.channel.onmessage=message=>{w.received=[...(w.received||[]),message.data];};};await peer.setRemoteDescription({type:'offer',sdp:offer});await peer.setLocalDescription(await peer.createAnswer());await new Promise<void>(done=>{if(peer.iceGatheringState==='complete')return done();peer.onicegatheringstatechange=()=>peer.iceGatheringState==='complete'&&done();});return peer.localDescription!.sdp;};};
test('a call connects, carries messages both ways, mutes, and lets go of the microphone at the end',async({page})=>{
 await open(page);await page.evaluate(answerer);await page.evaluate(()=>(window as any).hooks.call(7));await expect.poll(()=>sent(page,'opened')).toEqual([{id:7}]);expect(await page.evaluate(()=>(window as any).dialled)).toBe(7);
 await page.evaluate(()=>(window as any).channel.send('{"type":"hello"}'));await expect.poll(()=>sent(page,'event')).toEqual([{id:7,data:'{"type":"hello"}'}]);await page.evaluate(()=>(window as any).hooks.send('{"type":"response.create"}'));await expect.poll(()=>page.evaluate(()=>(window as any).received)).toEqual(['{"type":"response.create"}']);
 const live=()=>page.evaluate(()=>(window as any).tracks.map((track:MediaStreamTrack)=>[track.enabled,track.readyState]));await show(page,{talk:{...listening,muted:true}});await expect.poll(live).toEqual([[false,'live']]);await show(page,{talk:listening});await expect.poll(live).toEqual([[true,'live']]);
 await page.evaluate(()=>(window as any).hooks.hang());await expect.poll(live).toEqual([[true,'ended']]);expect(await sent(page,'lost')).toEqual([]);
});
test('a call that is ended while the microphone is still being asked for lets go of it',async({page})=>{
 await open(page);await page.evaluate(answerer);await page.evaluate(()=>{const w=window as any,real=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=async(...args)=>{await new Promise(done=>{w.grant=done;});return real(...args);};w.hooks.call(3);});await page.evaluate(()=>{(window as any).hooks.hang();(window as any).grant();});await expect.poll(()=>page.evaluate(()=>(window as any).tracks.map((track:MediaStreamTrack)=>track.readyState))).toEqual(['ended']);expect(await sent(page,'opened')).toEqual([]);
});
for(const[name,reason]of[['NotAllowedError','microphone'],['NotFoundError','missing'],['AbortError','connection']])test(`no microphone (${name}) is reported as ${reason}`,async({page})=>{
 await open(page);await page.evaluate(problem=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('x',problem);};(window as any).hooks.call(4);},name);await expect.poll(()=>sent(page,'failed')).toEqual([{id:4,reason}]);
});
test('a connection that breaks is reported once',async({page})=>{await open(page);await page.evaluate(answerer);await page.evaluate(()=>(window as any).hooks.call(5));await expect.poll(()=>sent(page,'opened')).toHaveLength(1);await page.evaluate(()=>(window as any).peer.close());await expect.poll(()=>sent(page,'lost'),{timeout:15000}).toEqual([{id:5}]);});

// Findings of the independent review ------------------------------------
const approval={phase:'approval',id:'s1',title:'Save a note',text:'Press Save',spoken:true};
const inside=async(page:Page,name:string)=>{const box=(await button(page,name).boundingBox())!;return box.y>=0&&box.y+box.height<=816&&box.x>=0&&box.x+box.width<=1536;};
async function drop(page:Page,x:number,y:number){const at=await middle(page);await page.mouse.move(at.x,at.y);await page.mouse.down();await page.mouse.move(at.x+20,at.y+20);await page.mouse.move(x,y,{steps:4});await page.mouse.up();}
test('wherever Bebo stands, the buttons of a permission stay on the screen',async({page})=>{
 await open(page,{talk:listening});const long=Array.from({length:30},(_,i)=>`Copy-Item file-${i} D:\\backup`).join('\n');
 for(const y of [420,560,610,740])for(const detail of ['',long]){
  await show(page,{talk:listening});await drop(page,768,y);await expect(page.locator('.live-pill')).toBeVisible();await show(page,{talk:listening,work:{...approval,id:`s${y}${detail.length}`,detail}});
  await expect.poll(()=>inside(page,'Allow'),{message:`Allow at ${y}, ${detail.length} letters`}).toBe(true);expect(await inside(page,'Don’t')).toBe(true);
  const card=(await page.getByRole('region',{name:'May I do this?'}).boundingBox())!,at=await middle(page);expect(Math.abs(at.x-(card.x+card.width/2))>card.width/2+at.size/2-6||at.y+at.size/2-6<card.y||at.y-at.size/2+6>card.y+card.height,`the card covers Bebo at ${y}`).toBe(true);
 }
});
test('a problem can be put away, and a note leaves by itself',async({page})=>{
 await page.clock.install();await open(page,{talk:{...talk,error:'No microphone.'}});await expect(page.getByRole('alert')).toContainText('No microphone.');await page.clock.fastForward(60000);expect(await sent(page,'dismiss')).toHaveLength(0);await button(page,'Put away').click();expect(await sent(page,'dismiss')).toHaveLength(1);
 await show(page,{talk:{...talk,note:'I stopped listening.'}});await expect(page.getByText('I stopped listening.')).toBeVisible();await page.clock.fastForward(11000);await expect.poll(async()=>(await sent(page,'dismiss')).length).toBe(2);
});
test('in the corner a problem does not cover other apps for long',async({page})=>{await page.clock.install();await open(page,{place:'corner',talk:{...talk,error:'No credit.'}});await expect(page.getByRole('alert')).toBeVisible();await page.clock.fastForward(21000);await expect.poll(async()=>(await sent(page,'dismiss')).length).toBe(1);});
test('an old answer does not wait beside Bebo in his corner',async({page})=>{
 const old={...guide,phase:'answered',reply:'Click Crop photo.'};await open(page,{guide:old});await expect(page.getByText('Click Crop photo.')).toBeVisible();await show(page,{place:'corner',guide:old});await expect(page.getByText('Click Crop photo.')).toHaveCount(0);
 await show(page,{place:'corner',guide:{...old,drawn:[{id:1,text:'Here'}]}});await expect(button(page,'Clear')).toBeVisible();
});
test('the same failure is shown again after a new attempt',async({page})=>{
 const failed={phase:'problem',id:'It failed.',title:'Save',text:'It failed.'};await open(page,{work:failed});await button(page,'Put away').click();await expect(page.locator('.live-result')).toHaveCount(0);
 await show(page,{work:{phase:'working',id:'w',title:'Save',text:'Saving'}});await show(page,{work:failed});await expect(page.locator('.live-result')).toContainText('It failed.');
});
test('Don’t and Stop the task refuse only the task, the talk goes on',async({page})=>{
 await open(page,{talk:listening,work:approval});await button(page,'Don’t').click();await show(page,{talk:listening,work:{phase:'question',id:'q',title:'Save',text:'Where?'}});await button(page,'Stop the task').click();expect(await sent(page,'refuse')).toHaveLength(2);expect(await sent(page,'stop')).toHaveLength(0);
});
test('the first cards work with the keyboard alone',async({page})=>{
 await open(page,{asking:true,settings:{...base.settings,agreed:false}});await expect(button(page,'Start talking')).toBeFocused();await page.evaluate(()=>(document.activeElement as HTMLElement).blur());await page.evaluate(()=>(window as any).hooks.focus());await expect(button(page,'Start talking')).toBeFocused();
 await page.keyboard.press('Escape');expect(await sent(page,'place')).toEqual(['corner']);await show(page,{connected:false});await expect(button(page,'Open the Bebo window')).toBeFocused();
});
test('Bebo stays where he is dropped, even while something is drawn',async({page})=>{
 const pointing={perch:{x:300,y:300,w:84,h:84},target:{x:460,y:340},guide:{...guide,phase:'answered',reply:'Here.',drawn:[{id:1,text:'Here'}]}};await open(page,pointing);await expect(page.locator('.live-bebo')).toHaveAttribute('data-place','beside');await drop(page,900,500);
 await expect(page.locator('.live-bebo')).toHaveAttribute('data-place','stage');const at=await middle(page);expect(Math.abs(at.x-900)).toBeLessThan(30);expect(Math.abs(at.y-500)).toBeLessThan(30);
 await show(page,{...pointing,perch:{x:700,y:200,w:84,h:84},target:{x:860,y:240}});await expect(page.locator('.live-bebo')).toHaveAttribute('data-place','beside');
});
test('what is sent and what it costs is said as it is',async({page})=>{
 await open(page,{asking:true,settings:{...base.settings,agreed:false}});const card=page.getByRole('region',{name:'Talk with me?'});await expect(card).toContainText('about 3 cents a minute');await expect(card).toContainText('files or messages');
 await show(page,{asking:true,looking:false,settings:{...base.settings,agreed:false,quality:'best'}});await expect(card).toContainText('about 10 cents a minute');await expect(card).toContainText('I ask first');
});

// Findings of the second review ----------------------------------------
const meets=(a:{x:number;y:number;width:number;height:number},b:{x:number;y:number;w:number;h:number})=>Math.min(a.x+a.width,b.x+b.w)>Math.max(a.x,b.x)&&Math.min(a.y+a.height,b.y+b.h)>Math.max(a.y,b.y);
test('Bebo’s card never covers the button he points at',async({page})=>{
 await open(page);const shown={...guide,phase:'answered',reply:'Click this button to crop the photo. A frame appears, then drag its corners.',drawn:[{id:1,text:'Here'}]};
 for(const [place,x,y,w,h] of [['stage',752,56,32,32],['stage',670,8,200,32],['stage',700,250,120,40],['corner',88,30,40,24],['corner',20,200,300,30]] as const){
  const mark={x,y,w,h},state={place,targets:[mark],perch:{x:Math.min(1400,x+w+16),y:y+h+16,w:84,h:84},target:{x:x+w/2,y:y+h/2},guide:shown};await show(page,{place});await show(page,state);
  await expect.poll(async()=>{const box=(await page.locator('.live-panel').boundingBox())!;return !meets(box,mark)&&box.x>=0&&box.y>=0&&box.x+box.width<=1536&&box.y+box.height<=816;},{message:`${place} ${x},${y}`}).toBe(true);
 }
});
test('a long question or result keeps its buttons on the screen and can be read to the end',async({page})=>{
 await page.setViewportSize({width:1280,height:720});const area={x:0,y:0,width:1280,height:672},long='هل تريد حفظ الملف في مجلد المستندات أم في مجلد التنزيلات؟ '.repeat(34);await open(page,{area,talk:listening});
 await show(page,{area,talk:listening,work:{phase:'question',id:'q',title:'Save',text:long}});for(const name of ['Send','Stop the task'])await expect.poll(async()=>{const box=(await button(page,name).boundingBox())!;return box.y+box.height;},{message:name}).toBeLessThanOrEqual(672);
 for(const phase of ['question','done']){
  await show(page,{area,talk:listening,work:{phase,id:'r',title:'Save',text:long}});const text=page.locator(`.is-${phase} .live-text`);await expect.poll(async()=>{const box=(await page.locator('.live-panel').boundingBox())!;return box.y+box.height;}).toBeLessThanOrEqual(672);expect(await text.evaluate(e=>e.scrollHeight>e.clientHeight+20)).toBe(true);await text.evaluate(e=>{e.scrollTop=9999;});expect(await text.evaluate(e=>e.scrollTop>20)).toBe(true);
 }
});
test('a text that was scrolled stays where the person left it',async({page})=>{
 await page.setViewportSize({width:1280,height:600});const area={x:0,y:0,width:1280,height:552},state={area,guide:{...guide,phase:'answered',reply:'Open the menu, then choose Crop and drag the corners. '.repeat(40)}};await open(page,state);const text=page.locator('.live-reply');await expect(text).toBeVisible();await page.waitForTimeout(500);
 await text.evaluate(e=>{e.scrollTop=200;});await show(page,state);await show(page,{...state,waiting:true});await page.waitForTimeout(200);expect(await text.evaluate(e=>e.scrollTop)).toBe(200);
});
test('a note is also seen beside a card, and only a note that was seen leaves by itself',async({page})=>{
 await page.clock.install();await open(page,{work:approval,talk:{...talk,note:'The voice connection ended.'}});await expect(button(page,'Allow')).toBeVisible();await expect(page.getByText('The voice connection ended.')).toBeVisible();await show(page,{work:approval,problem:'This task cannot be changed.'});await expect(page.getByRole('alert')).toContainText('cannot be changed');
 await show(page,{asking:true,talk:{...talk,note:'The voice connection ended.'},settings:{...base.settings,agreed:false}});await page.clock.fastForward(11000);expect(await sent(page,'dismiss')).toHaveLength(0);
});
test('the typing box tells when words are waiting, and when it has lost the keyboard',async({page})=>{
 await open(page,{typing:true,keys:true});const box=page.getByLabel('Type to Bebo');await box.fill('Use Outl');expect((await sent(page,'draft')).at(-1)).toBe(true);await show(page,{typing:true,keys:false});await expect(page.getByText('Click the box to go on typing.')).toBeVisible();
 await box.fill('');expect((await sent(page,'draft')).at(-1)).toBe(false);await expect(box).toHaveAttribute('placeholder','Click here to type');await show(page,{typing:true,keys:true});await expect(box).toHaveAttribute('placeholder','Ask, or tell me what to do');
});
test('hiding Bebo also closes More, and a card that leaves lets the mouse through again',async({page})=>{
 await open(page,{work:{phase:'done',id:'d',title:'Save',text:'Saved.'}});await expect(page.locator('.live-result')).toBeVisible();const card=(await page.locator('.live-result').boundingBox())!;await page.evaluate(at=>(window as any).hooks.point(at),{x:card.x+20,y:card.y+card.height/2});expect((await sent(page,'over')).at(-1)).toBe(true);
 await page.evaluate(()=>(document.querySelector('.live-result .live-icon') as HTMLElement).click());await expect(page.locator('.live-result')).toHaveCount(0);await expect.poll(async()=>(await sent(page,'over')).at(-1)).toBe(false);
 await button(page,'More').click();await button(page,'Hide Bebo').click();await expect(page.getByRole('region',{name:'More'})).toHaveCount(0);
});

// Findings of the third check -----------------------------------------
test('the card stays where it is while the mouse rests on it, also beside something he points at',async({page})=>{
 await open(page);for(const [x,y] of [[20,170],[300,195],[60,210]] as const){
  const state={place:'corner',targets:[{x,y,w:120,h:24}],perch:{x:x+150,y:y+40,w:84,h:84},target:{x:x+60,y:y+12},guide:{...guide,phase:'answered',reply:'Click this entry to crop the photo. A frame appears, then drag its corners.',moreSteps:true,drawn:[{id:1,text:'Here'}]}};
  await show(page,{place:'corner'});await point(page,900,700);await show(page,state);await page.waitForTimeout(1300);const next=(await button(page,'Next step').boundingBox())!;await point(page,next.x+next.width/2,next.y+next.height/2);
  const places=await page.evaluate(async()=>{const seen=new Set<string>();for(const end=performance.now()+2300;performance.now()<end;){const r=[...document.querySelectorAll('.live-panel button')].find(item=>item.textContent==='Next step')!.getBoundingClientRect();seen.add(`${Math.round(r.x)},${Math.round(r.y)}`);await new Promise(resolve=>requestAnimationFrame(resolve));}return [...seen];});
  expect(places,`${x},${y}`).toHaveLength(1);await expect(page.locator('.live-pill')).toBeVisible();const box=(await page.locator('.live-panel').boundingBox())!;expect(meets(box,{x,y,w:120,h:24})).toBe(false);
 }
});
test('every button can be clicked when a card, a long message and a long draft are open together',async({page})=>{
 await page.setViewportSize({width:1280,height:720});const area={x:0,y:0,width:1280,height:672},trouble='I could not use the microphone. Allow it in Windows Settings, Privacy, Microphone, then try again. '.repeat(3),state={area,talk:listening,typing:true,problem:trouble};await open(page,state);await page.getByLabel('Type to Bebo').fill('No, do not send it yet. First change the subject, then ask me again before you send it. '.repeat(5));
 for(const work of [approval,{...approval,id:'c',spoken:false,detail:Array.from({length:12},(_,i)=>`Copy-Item file-${i}`).join('\n')},{phase:'question',id:'q',title:'Save',text:'Should I save the file in Documents or in Downloads? '.repeat(9)}]){
  await show(page,{...state,work});await page.waitForTimeout(700);const lost=await page.evaluate(()=>[...document.querySelectorAll('.live-panel button,.live-panel input,.live-panel textarea')].filter(item=>{const r=item.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !hit||!item.contains(hit);}).map(item=>item.getAttribute('aria-label')||item.textContent));expect(lost,work.id).toEqual([]);
  expect(await page.locator('.is-notice .live-notice').evaluate(item=>[item,...item.querySelectorAll('*')].some(part=>part.scrollHeight>part.clientHeight+4&&getComputedStyle(part).overflowY==='auto'))).toBe(true);
 }
});
test('a long answer gets shorter instead of covering something wide that he points at',async({page})=>{
 await page.setViewportSize({width:1280,height:720});const area={x:0,y:0,width:1280,height:672},mark={x:390,y:383,w:500,h:34};await open(page,{area});await show(page,{area,targets:[mark],perch:{x:906,y:433,w:84,h:84},target:{x:640,y:400},guide:{...guide,phase:'answered',reply:'Open the menu, then choose Crop and drag the corners. '.repeat(40),drawn:[{id:1,text:'Here'}]}});
 await expect.poll(async()=>meets((await page.locator('.live-panel').boundingBox())!,mark)).toBe(false);const box=(await page.locator('.live-panel').boundingBox())!;expect(box.height).toBeGreaterThan(180);const clear=(await button(page,'Clear').boundingBox())!;expect(clear.y+clear.height).toBeLessThanOrEqual(box.y+box.height);
});
