// Sample third-party page ("Northwind") used across the mocks. Off-system on purpose.
const NW_CSS = `
.nw{container-type:inline-size;position:relative;background:#f3f4f6;color:#151821;font-family:var(--body);border-radius:9px;overflow:hidden;user-select:none}
.nw *{box-sizing:border-box}
.nw .n{display:flex;align-items:center;justify-content:space-between;padding:2.2cqw 3cqw;font-size:1.25cqw;color:#5a616d}
.nw .lg{display:flex;gap:.7cqw;align-items:center;font:700 1.7cqw var(--display);color:#151821}
.nw .lg i{width:1.7cqw;height:1.7cqw;border-radius:.45cqw;background:#2b55d9}
.nw .ln{display:flex;gap:2.4cqw}
.nw .mn{width:2.6cqw;height:2.6cqw;border-radius:.5cqw;background:#e2e4e8;display:grid;place-items:center}
.nw .mn i{width:1.2cqw;height:.2cqw;background:#5a616d;box-shadow:0 .4cqw #5a616d,0 -.4cqw #5a616d}
.nw .h{display:grid;grid-template-columns:1fr 1fr;gap:3cqw;padding:3cqw 3cqw 4cqw;align-items:center}
.nw h3{font:600 4.2cqw/1.05 var(--display);letter-spacing:-.04em}
.nw p{margin:1.6cqw 0 2.4cqw;font-size:1.3cqw;color:#5f6672;max-width:30cqw;line-height:1.5}
.nw .fm{display:flex;gap:.8cqw}
.nw .in{flex:1;height:3.6cqw;border-radius:.6cqw;background:#e6e8ec;font-size:1.1cqw;display:flex;align-items:center;padding:0 1cqw;color:#b0b5bd}
.nw .ct{height:3.6cqw;padding:0 1.6cqw;border-radius:.6cqw;background:#aeb4bd;color:#e9ebee;font-size:1.1cqw;display:flex;align-items:center}
.nw .art{aspect-ratio:1.25;border-radius:1.2cqw;background:linear-gradient(135deg,#2b55d9,#7da1ff 70%,#dfe8ff);display:grid;place-items:center;position:relative}
.nw .inv{width:58%;aspect-ratio:1.2;background:#fff;border-radius:.8cqw;padding:2cqw;box-shadow:0 2cqw 4cqw -1cqw rgb(20 40 120/40%)}
.nw .inv b{display:block;width:60%;height:.8cqw;background:#151821;border-radius:.2cqw;margin-bottom:1.4cqw}
.nw .inv i{display:block;height:.5cqw;background:#e3e6ea;border-radius:.2cqw;margin-bottom:.9cqw}
.nw .stp{position:absolute;right:7%;bottom:12%;padding:.4cqw 1cqw;border:.25cqw solid #2f9e6a;color:#2f9e6a;font:700 1.1cqw var(--body);border-radius:.4cqw;transform:rotate(-8deg);background:#eafff3}
.nw .pl{display:grid;grid-template-columns:repeat(3,1fr);gap:1.6cqw;padding:0 3cqw 3cqw}
.nw .pc{background:#e8eaee;border-radius:1cqw;padding:1.6cqw}
.nw .pc h4{font-size:1.05cqw;color:#5a616d;font-weight:500}
.nw .pc b{display:block;font:600 2.1cqw var(--display);margin:.4cqw 0 1cqw}
.nw .pc i{display:block;height:.4cqw;background:#d5d9df;border-radius:.2cqw;margin-top:.6cqw}
.nw .ft{display:flex;gap:2cqw;padding:2cqw 3cqw;background:#e2e4e8;font-size:1cqw;color:#7a808a}
.nw .ft span:first-child{margin-right:auto;font-weight:600;color:#151821}
.nw-pins{position:absolute;inset:0;pointer-events:none}
.nw-pins .pin{position:absolute;transform:translate(-50%,-50%)}
.nw-spot{position:absolute;border-radius:1cqw;box-shadow:0 0 0 2px var(--c),0 0 0 6px color-mix(in oklab,var(--c) 25%,transparent)}
`;
const NW_HTML = `
<div class="n"><div class="lg"><i></i>Northwind</div><div class="ln"><span>Product</span><span>Pricing</span><span>Customers</span></div><div class="ln" style="align-items:center"><span>Sign in</span><span class="mn"><i></i></span></div></div>
<div class="h"><div><h3>Invoices your clients actually pay on time.</h3><p>Send, chase and reconcile in one place. Reminders go out before you remember to.</p><div class="fm"><span class="in">you@company.com</span><span class="ct">Start free trial</span></div></div>
<div class="art"><div class="inv"><b></b><i></i><i style="width:80%"></i><i style="width:60%"></i></div><span class="stp">PAID</span></div></div>
<div class="pl"><div class="pc"><h4>Starter</h4><b>$12</b><i></i><i></i></div><div class="pc"><h4>Team</h4><b>$39</b><i></i><i></i></div><div class="pc"><h4>Scale</h4><b>$99</b><i></i><i></i></div></div>
<div class="ft"><span>Northwind</span><span>Privacy</span><span>Terms</span><span>Status</span><span>Contact</span></div>`;
// pin positions in % of the page box
const NW_PINS = [
  { s: "c", x: 52, y: 23 }, // hero art
  { s: "c", x: 95.5, y: 7.5 }, // menu
  { s: "s", x: 5, y: 50 }, // email
  { s: "s", x: 46, y: 50 }, // cta
  { s: "m", x: 95.5, y: 95 }, // footer
  { s: "n", x: 30, y: 71 }, // h4
];
const NW_SPOT = { s: "c", x: 51.5, y: 22, w: 45, h: 46.5 };
(function () {
  const st = document.createElement("style");
  st.textContent = NW_CSS;
  document.head.append(st);
  document.querySelectorAll("[data-nw]").forEach((el) => {
    el.classList.add("nw");
    el.innerHTML = NW_HTML;
    if (el.dataset.nw === "pins" || el.dataset.nw === "spot") {
      const o = document.createElement("div");
      o.className = "nw-pins";
      if (el.dataset.nw === "spot")
        o.innerHTML += `<span class="nw-spot" data-s="c" style="left:${NW_SPOT.x}%;top:${NW_SPOT.y}%;width:${NW_SPOT.w}%;height:${NW_SPOT.h}%"></span>`;
      NW_PINS.forEach((p, i) => (o.innerHTML += `<span class="pin" data-s="${p.s}" style="left:${p.x}%;top:${p.y}%">${i + 1}</span>`));
      el.append(o);
    }
  });
  document.querySelectorAll("[data-mark]").forEach((el) => (el.outerHTML = `<svg class="mark" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M1.7 11.5a15 15 0 0 1 23.9-7L1.7 11.5Z"/><path d="M1.04 14.9 28 7a15 15 0 0 1 0 18L1.04 17.1a15 15 0 0 1 0-2.2Z"/><path opacity=".76" d="M1.7 20.5 25.6 27.5a15 15 0 0 1-23.9-7Z"/></svg>`));
})();
