// Pages with one known fault each, and a twin with the fault fixed. A tool
// should report something on `bad` and nothing on `good`.
// Groups name the kind of testing that can find the fault.
const art = (label, fill) =>
  "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="${fill}"/><text x="20" y="70" font-size="28" fill="#fff" font-family="Arial">${label}</text></svg>`);
const dialog = (script, extra = "") => `<button id="open">Edit name</button>
<div id="dialog" role="dialog" aria-modal="true" aria-label="Edit name" hidden style="position:fixed;inset:80px;background:#fff;border:2px solid #333;padding:20px">
<label>Name <input id="name"></label> <button id="close">Close</button></div>${extra}<p><a href="#more">Read more about names</a></p>
<script>const d=document.getElementById("dialog"),o=document.getElementById("open"),c=document.getElementById("close"),n=document.getElementById("name");${script}</script>`;
const opens = `o.onclick=()=>{d.hidden=false;n.focus()};const shut=()=>{d.hidden=true;o.focus()};c.onclick=shut;`;
const keeps = `d.onkeydown=e=>{if(e.key==="Escape")shut();if(e.key==="Tab"){const last=e.shiftKey?n:c;if(document.activeElement===last){e.preventDefault();(e.shiftKey?c:n).focus()}}};`;

export const pages = [
  // Keyboard
  { id: "click-only-button", group: "keyboard", sc: "2.1.1", title: "Button only works with a mouse",
    bad: `<div id="buy" style="cursor:pointer;background:#114;color:#fff;padding:12px;width:120px">Add to cart</div><p id="out"></p><script>buy.onclick=()=>out.textContent="Added"</script>`,
    good: `<button id="buy">Add to cart</button><p id="out" role="status"></p><script>buy.onclick=()=>out.textContent="Added"</script>` },
  { id: "focus-hidden", group: "keyboard", sc: "2.4.7", title: "No visible focus",
    bad: `<style>a,button{outline:none}</style><a href="#a">Plans and prices</a> <button>Start a trial</button>`,
    good: `<style>:focus-visible{outline:3px solid #005fcc}</style><a href="#a">Plans and prices</a> <button>Start a trial</button>` },
  { id: "focus-trap", group: "keyboard", sc: "2.1.2", title: "Focus stuck in an editor",
    bad: `<label for="t">Notes</label><textarea id="t"></textarea><button>Save notes</button><script>t.onkeydown=e=>{if(e.key==="Tab"){e.preventDefault();t.value+="  "}}</script>`,
    good: `<label for="t">Notes</label><textarea id="t"></textarea><button>Save notes</button>` },
  { id: "dialog-no-focus", group: "keyboard", sc: "2.4.3", title: "Dialog opens but focus stays behind it",
    bad: dialog(`o.onclick=()=>{d.hidden=false};c.onclick=()=>{d.hidden=true}`), good: dialog(opens + keeps) },
  { id: "dialog-leaks", group: "keyboard", sc: "2.4.3", title: "Focus leaves an open dialog",
    bad: dialog(opens), good: dialog(opens + keeps) },
  { id: "dialog-focus-lost", group: "keyboard", sc: "2.4.3", title: "Closing a dialog loses focus",
    bad: dialog((opens + keeps).replace("d.hidden=true;o.focus()", "d.hidden=true")), good: dialog(opens + keeps) },
  { id: "focus-covered", group: "keyboard", sc: "2.4.11", title: "Focus hidden under a fixed bar",
    bad: `${Array.from({ length: 40 }, (_, i) => `<p><a href="#s${i}">Section ${i + 1} of the guide</a></p>`).join("")}<div style="position:fixed;left:0;right:0;bottom:0;height:160px;background:#222;color:#fff">We use cookies on this website.</div>`,
    good: `<style>html{scroll-padding-bottom:200px}</style>${Array.from({ length: 40 }, (_, i) => `<p><a href="#s${i}">Section ${i + 1} of the guide</a></p>`).join("")}<div style="position:fixed;left:0;right:0;bottom:0;height:160px;background:#222;color:#fff">We use cookies on this website.</div>` },
  { id: "hover-menu", group: "keyboard", sc: "2.1.1", title: "Menu only opens on hover",
    bad: `<style>#m ul{display:none}#m:hover ul{display:block}</style><nav aria-label="Main" id="m"><span>Products</span><ul><li><a href="#lamps">Lamps</a></li><li><a href="#chairs">Chairs</a></li></ul></nav>`,
    good: `<nav aria-label="Main"><button aria-expanded="false" aria-controls="l" id="b">Products</button><ul id="l" hidden><li><a href="#lamps">Lamps</a></li><li><a href="#chairs">Chairs</a></li></ul></nav><script>b.onclick=()=>{l.hidden=!l.hidden;b.setAttribute("aria-expanded",!l.hidden)}</script>` },
  { id: "tabs-no-arrows", group: "keyboard", sc: "2.1.1", title: "Second tab can't be reached",
    bad: `<div role="tablist" aria-label="Plan"><button role="tab" aria-selected="true" aria-controls="p1" id="t1">Monthly</button><button role="tab" aria-selected="false" aria-controls="p2" tabindex="-1" id="t2">Yearly</button></div><div role="tabpanel" id="p1" aria-labelledby="t1" tabindex="0">Monthly prices</div><div role="tabpanel" id="p2" aria-labelledby="t2" hidden>Yearly prices</div><script>const s=(a,b,x,y)=>{a.setAttribute("aria-selected",true);b.setAttribute("aria-selected",false);x.hidden=false;y.hidden=true};t1.onclick=()=>s(t1,t2,p1,p2);t2.onclick=()=>s(t2,t1,p2,p1)</script>`,
    good: `<div role="tablist" aria-label="Plan"><button role="tab" aria-selected="true" aria-controls="p1" id="t1">Monthly</button><button role="tab" aria-selected="false" aria-controls="p2" tabindex="-1" id="t2">Yearly</button></div><div role="tabpanel" id="p1" aria-labelledby="t1" tabindex="0">Monthly prices</div><div role="tabpanel" id="p2" aria-labelledby="t2" tabindex="0" hidden>Yearly prices</div><script>const s=(a,b,x,y)=>{a.setAttribute("aria-selected",true);b.setAttribute("aria-selected",false);a.tabIndex=0;b.tabIndex=-1;x.hidden=false;y.hidden=true};t1.onclick=()=>s(t1,t2,p1,p2);t2.onclick=()=>s(t2,t1,p2,p1);t1.onkeydown=t2.onkeydown=e=>{if(/^Arrow(Left|Right)$/.test(e.key)){const to=e.target===t1?t2:t1;to.click();to.focus()}}</script>` },
  { id: "focus-order", group: "keyboard", sc: "2.4.3", title: "Focus jumps around the form",
    bad: `<form style="display:flex;flex-direction:column;align-items:start"><button style="order:4">Pay now</button><label style="order:3">Card number <input></label><label style="order:1">Full name <input></label><label style="order:2">Address <input></label></form>`,
    good: `<form style="display:flex;flex-direction:column;align-items:start"><label>Full name <input></label><label>Address <input></label><label>Card number <input></label><button>Pay now</button></form>` },

  // Screen reader
  { id: "silent-toast", group: "screen reader", sc: "4.1.3", title: "Confirmation is never announced",
    bad: `<button id="s">Save changes</button><div id="o"></div><script>s.onclick=()=>o.textContent="Your changes were saved"</script>`,
    good: `<button id="s">Save changes</button><div id="o" role="status"></div><script>s.onclick=()=>o.textContent="Your changes were saved"</script>` },
  { id: "silent-error", group: "screen reader", sc: "3.3.1", title: "Form error isn't tied to its field",
    bad: `<form novalidate><label for="e">Email address</label><input id="e" type="email"><span id="m" style="color:#b00020"></span><button>Sign up</button></form><script>document.forms[0].onsubmit=v=>{v.preventDefault();m.textContent="Enter an email address, like name@example.com"}</script>`,
    good: `<form novalidate><label for="e">Email address</label><input id="e" type="email" aria-describedby="m"><span id="m" role="alert" style="color:#b00020"></span><button>Sign up</button></form><script>document.forms[0].onsubmit=v=>{v.preventDefault();m.textContent="Enter an email address, like name@example.com";e.setAttribute("aria-invalid",true);e.focus()}</script>` },
  { id: "toggle-state", group: "screen reader", sc: "4.1.2", title: "On or off is only shown by looks",
    bad: `<style>.on{background:#0a5;color:#fff}</style><button id="t">Email alerts</button><script>t.onclick=()=>t.classList.toggle("on")</script>`,
    good: `<style>[aria-pressed=true]{background:#064;color:#fff}</style><button id="t" aria-pressed="false">Email alerts</button><script>t.onclick=()=>t.setAttribute("aria-pressed",t.getAttribute("aria-pressed")!=="true")</script>` },
  { id: "expand-state", group: "screen reader", sc: "4.1.2", title: "Open or closed isn't exposed",
    bad: `<button id="q">What is your refund policy?</button><p id="a" hidden>You can return anything within 30 days.</p><script>q.onclick=()=>a.hidden=!a.hidden</script>`,
    good: `<button id="q" aria-expanded="false" aria-controls="a">What is your refund policy?</button><p id="a" hidden>You can return anything within 30 days.</p><script>q.onclick=()=>{a.hidden=!a.hidden;q.setAttribute("aria-expanded",!a.hidden)}</script>` },
  { id: "fake-checkbox", group: "screen reader", sc: "4.1.2", title: "Custom checkbox has no role or state",
    bad: `<div id="c" tabindex="0" style="cursor:pointer"><span id="k">☐</span> I agree to the terms</div><script>const f=()=>k.textContent=k.textContent==="☐"?"☑":"☐";c.onclick=f;c.onkeydown=e=>{if(e.key===" "){e.preventDefault();f()}}</script>`,
    good: `<label><input type="checkbox"> I agree to the terms</label>` },
  { id: "reading-order", group: "screen reader", sc: "1.3.2", title: "Read in a different order than shown",
    bad: `<div style="display:flex;flex-direction:column"><p style="order:3">Step 3. Press start.</p><p style="order:1">Step 1. Unplug the machine.</p><p style="order:2">Step 2. Open the lid.</p></div>`,
    good: `<p>Step 1. Unplug the machine.</p><p>Step 2. Open the lid.</p><p>Step 3. Press start.</p>` },
  { id: "div-table", group: "screen reader", sc: "1.3.1", title: "Table built without table markup",
    bad: `<style>.r{display:flex}.r div{width:140px}</style><div class="r"><div><b>City</b></div><div><b>Rain (mm)</b></div></div><div class="r"><div>Delhi</div><div>774</div></div><div class="r"><div>Mumbai</div><div>2213</div></div>`,
    good: `<table><caption>Yearly rain</caption><tr><th scope="col">City</th><th scope="col">Rain (mm)</th></tr><tr><th scope="row">Delhi</th><td>774</td></tr><tr><th scope="row">Mumbai</th><td>2213</td></tr></table>` },
  { id: "fake-heading", group: "screen reader", sc: "1.3.1", title: "Heading is only bold text",
    bad: `<p style="font-size:26px;font-weight:700">Delivery times</p><p>Most orders arrive in three days.</p><p style="font-size:26px;font-weight:700">Returns</p><p>Send it back within 30 days.</p>`,
    good: `<h2>Delivery times</h2><p>Most orders arrive in three days.</p><h2>Returns</h2><p>Send it back within 30 days.</p>` },
  { id: "hint-not-linked", group: "screen reader", sc: "1.3.1", title: "Field hint is never read",
    bad: `<label for="p">Choose a password</label><p>Use at least 12 characters.</p><input id="p" type="password" autocomplete="new-password">`,
    good: `<label for="p">Choose a password</label><p id="h">Use at least 12 characters.</p><input id="p" type="password" autocomplete="new-password" aria-describedby="h">` },

  // Stress
  { id: "no-reflow", group: "stress", sc: "1.4.10", title: "Sideways scrolling at 320px",
    bad: `<div style="width:1100px"><p>${"Our store opens at nine every day and closes late on Fridays. ".repeat(8)}</p></div>`,
    good: `<p>${"Our store opens at nine every day and closes late on Fridays. ".repeat(8)}</p>` },
  { id: "text-spacing", group: "stress", sc: "1.4.12", title: "Wider text spacing cuts words off",
    bad: `<div style="width:220px;height:42px;overflow:hidden;font-size:16px;line-height:20px;border:1px solid #777">Free delivery on every order over fifty dollars</div>`,
    good: `<div style="width:220px;min-height:42px;font-size:16px;line-height:20px;border:1px solid #777">Free delivery on every order over fifty dollars</div>` },
  { id: "text-resize", group: "stress", sc: "1.4.4", title: "Text cut off at 200%",
    bad: `<div style="width:200px;height:24px;overflow:hidden;white-space:nowrap;font-size:1rem">Track your parcel here</div>`,
    good: `<div style="max-width:100%;font-size:1rem">Track your parcel here</div>` },
  { id: "tooltip-stuck", group: "stress", sc: "1.4.13", title: "Tooltip can't be dismissed or hovered",
    bad: `<style>#i{display:none;position:absolute;top:100%;margin-top:14px;background:#222;color:#fff;padding:8px}#w{position:relative;display:inline-block}#w button:hover+#i,#w button:focus+#i{display:block}</style><span id="w"><button aria-describedby="i">Delivery fee</button><span id="i" role="tooltip">The fee depends on weight.</span></span><p>Other text below the button.</p>`,
    good: `<style>#i{position:absolute;top:100%;background:#222;color:#fff;padding:8px}#w{position:relative;display:inline-block}</style><span id="w"><button aria-describedby="i" id="b">Delivery fee</button><span id="i" role="tooltip" hidden>The fee depends on weight.</span></span><p>Other text below the button.</p><script>const on=()=>i.hidden=false,off=()=>i.hidden=true;w.onmouseenter=on;w.onmouseleave=off;b.onfocus=on;b.onblur=off;onkeydown=e=>{if(e.key==="Escape")off()}</script>` },
  { id: "endless-motion", group: "stress", sc: "2.2.2", title: "Moving content with no pause",
    bad: `<style>@keyframes m{to{transform:translateX(-600px)}}#n{animation:m 9s linear infinite;white-space:nowrap}</style><div style="overflow:hidden"><p id="n">Big winter sale. Half price on every lamp. Ends on Sunday.</p></div><p>Browse the catalogue below.</p>`,
    good: `<p>Big winter sale. Half price on every lamp. Ends on Sunday.</p><p>Browse the catalogue below.</p>` },
  { id: "field-contrast", group: "stress", sc: "1.4.11", title: "Field edge almost invisible",
    bad: `<label for="s">Search the shop</label> <input id="s" style="border:1px solid #eee;background:#fff">`,
    good: `<label for="s">Search the shop</label> <input id="s" style="border:1px solid #555;background:#fff">` },
  { id: "change-on-input", group: "stress", sc: "3.2.2", title: "Choosing an option leaves the page",
    bad: `<label for="c">Country</label> <select id="c"><option>India</option><option>France</option></select><script>c.onchange=()=>location.hash="moved-"+c.value,addEventListener("hashchange",()=>{document.querySelector("main").innerHTML="<h1>France shop</h1>"})</script>`,
    good: `<label for="c">Country</label> <select id="c"><option>India</option><option>France</option></select> <button>Change country</button>` },

  // Judgement
  { id: "wrong-alt", group: "judgement", sc: "1.1.1", title: "Alt text describes something else",
    bad: `<img alt="A cat asleep on a sofa" width="240" height="120" src="${art("50% off lamps", "#8a1538")}">`,
    good: `<img alt="50% off lamps" width="240" height="120" src="${art("50% off lamps", "#8a1538")}">` },
  { id: "missed-alt", group: "judgement", sc: "1.1.1", title: "Useful image marked as decoration",
    bad: `<img alt="" width="240" height="120" src="${art("Closed today", "#8a1538")}">`,
    good: `<img alt="Closed today" width="240" height="120" src="${art("Closed today", "#8a1538")}">` },
  { id: "vague-link", group: "judgement", sc: "2.4.4", title: "Link text says nothing",
    bad: `<p>Our yearly report is out.</p><p>It covers sales and staff.</p><a href="#r">Click here</a>`,
    good: `<p>It covers sales and staff.</p><a href="#r">Read our yearly report</a>` },
  { id: "colour-only", group: "judgement", sc: "1.4.1", title: "Status shown by colour alone",
    bad: `<p>Services in red are down.</p><ul><li style="color:#0a5c2b">Payments</li><li style="color:#a3001b">Email</li><li style="color:#0a5c2b">Search</li></ul>`,
    good: `<ul><li>Payments: working</li><li>Email: down</li><li>Search: working</li></ul>` },
  { id: "sensory", group: "judgement", sc: "1.3.3", title: "Instructions rely on position and colour",
    bad: `<p>To continue, press the round green button on the right.</p><button style="border-radius:50%;background:#0a5c2b;color:#fff;padding:24px;float:right">Go</button>`,
    good: `<p>To continue, press Go.</p><button>Go</button>` },
  { id: "useless-error", group: "judgement", sc: "3.3.3", title: "Error doesn't say how to fix it",
    bad: `<label for="d">Date of birth</label> <input id="d" value="31/31/1990" aria-invalid="true" aria-describedby="m"><p id="m" role="alert">Invalid input</p>`,
    good: `<label for="d">Date of birth</label> <input id="d" value="31/31/1990" aria-invalid="true" aria-describedby="m"><p id="m" role="alert">Enter a month from 1 to 12, like 31/12/1990</p>` },
  { id: "wrong-title", group: "judgement", sc: "2.4.2", title: "Page title is about another page", head: "Untitled document 2",
    bad: `<p>Find a lamp for every room.</p>`, good: `<p>Find a lamp for every room.</p>` },
];

export const render = (page, kind) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${kind === "bad" && page.head ? page.head : "Lamp shop"}</title></head><body style="font-family:Arial;margin:24px;color:#111;background:#fff"><main><h1>Lamp shop</h1>${page[kind]}</main></body></html>`;
