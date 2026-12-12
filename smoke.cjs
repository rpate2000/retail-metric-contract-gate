const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const path=require("node:path");
(async()=>{
 const executablePath=process.env.BROWSER_EXECUTABLE;
 const b=await chromium.launch({executablePath,args:["--no-sandbox"]});
 try {
  for(const width of [320,390,768,1440]){
   const p=await b.newPage({viewport:{width,height:900}}),errors=[];
   p.on("pageerror",e=>errors.push(e.message));
   await p.goto(pathToFileURL(path.join(__dirname,"index.html")).href);
   assert.equal(await p.locator("#decision").innerText(),"BLOCK · contract");
   assert.equal(await p.locator("#new-rate").innerText(),"81.80%");
   assert.equal(await p.locator("#record-count").innerText(),"515,582");
   await p.getByRole("button",{name:/Latest evidence/}).click();
   assert.equal(await p.locator("#new-rate").innerText(),"81.30%");
   assert.match(await p.locator("#evidence").innerText(),/Unbounded/);
   await p.getByRole("combobox",{name:"Scope"}).selectOption("3");
   assert.match(await p.locator("#evidence").innerText(),/West/);
   await p.getByRole("slider",{name:/Inspect week/}).press("Home");
   assert.equal(await p.locator("#week-val").innerText(),"W1");
   assert.equal(await p.locator("#chart path").count(),2);
   await p.getByRole("button",{name:/Control build/}).press("Enter");
   assert.equal(await p.locator("#decision").innerText(),"PASS · control");
   assert.equal(await p.locator("#gold-rate").innerText(),await p.locator("#new-rate").innerText());
   assert.equal(await p.locator("#evidence table").count(),0);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"horizontal overflow at "+width);
   assert.deepEqual(errors,[]);
   await p.close();
   console.log("PASS viewport "+width);
  }
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
