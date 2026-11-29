module.exports = function setupPage(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).send("Method not allowed");
  }

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(200).send(`<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Loadify — Telegram webhook setup</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1020;color:#e8edf8;font:16px system-ui,sans-serif;padding:24px}
main{width:min(100%,520px);background:#151d31;border:1px solid #293550;border-radius:18px;padding:28px;box-shadow:0 20px 70px #0006}
h1{margin:0 0 8px;font-size:25px}p{color:#b5c1d7;line-height:1.55}label{display:block;margin:22px 0 8px;font-weight:600}
input{width:100%;padding:14px;border:1px solid #3b4b69;border-radius:10px;background:#0c1426;color:white;font:14px ui-monospace,monospace}
button{width:100%;margin-top:16px;padding:14px;border:0;border-radius:10px;background:#4c83ff;color:white;font-weight:700;font-size:15px;cursor:pointer}
button:disabled{opacity:.6;cursor:wait}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#0c1426;padding:14px;border-radius:10px;color:#bde7c5;display:none}
small{color:#8fa0bc}
</style></head>
<body><main>
<h1>Loadify webhook setup</h1>
<p>Bu sahifa Telegram botingiz webhook manzilini Vercel production deployment'iga ulaydi. Setup secret faqat ushbu so‘rov headerida yuboriladi.</p>
<label for="secret">TELEGRAM_WEBHOOK_SECRET</label>
<input id="secret" type="password" autocomplete="off" placeholder="Vercel Environment Variables'dagi qiymat">
<button id="run">Webhook'ni ulash</button>
<pre id="result"></pre>
<small>Token bu sahifaga kiritilmaydi va brauzerga qaytarilmaydi.</small>
</main>
<script>
const button=document.getElementById("run"),input=document.getElementById("secret"),out=document.getElementById("result");
button.addEventListener("click",async()=>{
 const secret=input.value.trim(); if(!secret){out.style.display="block";out.textContent="Secret kiriting.";return}
 button.disabled=true;button.textContent="Ulanmoqda...";out.style.display="block";out.textContent="Telegram API bilan bog‘lanilmoqda...";
 try{
  const r=await fetch("/api/setup",{method:"POST",headers:{"x-setup-secret":secret}});
  const data=await r.json();out.textContent=JSON.stringify(data,null,2);
  if(data.ok){button.textContent="Webhook ulandi ✓";input.value=""}else{button.textContent="Qayta urinish";button.disabled=false}
 }catch(e){out.textContent="So‘rov bajarilmadi: "+e.message;button.textContent="Qayta urinish";button.disabled=false}
});
</script></body></html>`);
};
