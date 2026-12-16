/**
 * 羽毛球穿线服务预约系统
 * - 静态页面由 Express 提供
 * - 网站文案/价格等可在 /admin 后台修改，保存后立即生效
 */

const express = require('express');
const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// 内容文件目录：Railway 等平台请把持久化磁盘挂载到 /data，并设置 DATA_DIR=/data
const DATA_DIR = process.env.DATA_DIR || __dirname;
const CONTENT_FILE = path.join(DATA_DIR, 'content.js');
const DEFAULT_CONTENT_FILE = path.join(__dirname, 'content.js');
const BACKUP_DIR = path.join(DATA_DIR, 'content-backups');

// GitHub 内容同步：为无持久磁盘的免费平台（如 Render 免费实例）提供存储
// GITHUB_REPO=owner/repo，GITHUB_TOKEN=有 contents 读写权限的令牌
const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || '').trim();
const GITHUB_REPO = (process.env.GITHUB_REPO || '').trim();
const GITHUB_MAIN_BRANCH = (process.env.GITHUB_MAIN_BRANCH || 'main').trim();
const GITHUB_CONTENT_BRANCH = (process.env.GITHUB_CONTENT_BRANCH || 'content').trim();
const GITHUB_CONTENT_PATH = (process.env.GITHUB_CONTENT_PATH || 'content.js').trim();
const GITHUB_SYNC = Boolean(GITHUB_TOKEN && GITHUB_REPO);

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(CONTENT_FILE)) {
    fs.copyFileSync(DEFAULT_CONTENT_FILE, CONTENT_FILE);
    console.log('已初始化内容文件:', CONTENT_FILE);
}

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));

/* ---------------- 后台登录（HTTP Basic） ---------------- */

function safeEqual(a, b) {
    const ba = Buffer.from(String(a));
    const bb = Buffer.from(String(b));
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
}

function adminSessionToken() {
    const exp = Date.now() + 7 * 24 * 3600 * 1000;
    const sig = crypto.createHmac('sha256', process.env.ADMIN_PASSWORD || '')
        .update('admin-session:' + exp).digest('hex');
    return exp + '.' + sig;
}

function hasAdminSession(req) {
    const cookie = req.headers.cookie || '';
    const m = cookie.match(/(?:^|;\s*)admin_session=([^;]+)/);
    if (!m || !process.env.ADMIN_PASSWORD) return false;
    const [exp, sig] = decodeURIComponent(m[1]).split('.');
    if (!exp || !sig || Number(exp) < Date.now()) return false;
    const expected = crypto.createHmac('sha256', process.env.ADMIN_PASSWORD)
        .update('admin-session:' + exp).digest('hex');
    return safeEqual(sig, expected);
}

function isAdminAuthed(req) {
    if (hasAdminSession(req)) return true;
    const password = process.env.ADMIN_PASSWORD;
    const header = req.headers.authorization || '';
    if (password && header.startsWith('Basic ')) {
        const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
        const idx = decoded.indexOf(':');
        const user = idx >= 0 ? decoded.slice(0, idx) : '';
        const pass = idx >= 0 ? decoded.slice(idx + 1) : '';
        return safeEqual(user, process.env.ADMIN_USER || 'admin') && safeEqual(pass, password);
    }
    return false;
}

function requireAdmin(req, res, next) {
    if (!process.env.ADMIN_PASSWORD) {
        return res.status(503).type('text/plain; charset=utf-8')
            .send('后台未启用：请在环境变量中设置 ADMIN_PASSWORD 后重启服务。');
    }
    if (isAdminAuthed(req)) return next();
    if (req.method === 'GET' && ['/admin', '/admin/', '/admin.html'].includes(req.path)) {
        return res.status(200).type('text/html; charset=utf-8').send(adminLoginPage(req.query.error ? '用户名或密码不正确，请重新输入。' : ''));
    }
    return res.status(401).json({ error: '需要登录后才能操作。' });
}

function adminLoginPage(error) {
    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=0.9, maximum-scale=0.9, user-scalable=no">
<title>网站后台登录</title>
<style>body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:#0f3d2e;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}
.card{background:#fff;border-radius:18px;padding:28px 24px;width:100%;max-width:380px;box-shadow:0 18px 50px rgba(0,0,0,.3)}
h1{font-size:21px;margin:0 0 6px;color:#123} p{color:#667;font-size:14px;margin:0 0 18px}
label{display:block;font-size:14px;font-weight:600;margin:14px 0 6px;color:#234}
input{width:100%;box-sizing:border-box;padding:13px 14px;font-size:16px;border:1.5px solid #cbd5d1;border-radius:10px}
button{width:100%;margin-top:20px;padding:14px;font-size:16px;font-weight:700;color:#fff;background:#1a936f;border:0;border-radius:10px}
.err{background:#fee2e2;color:#b91c1c;padding:10px 12px;border-radius:8px;font-size:14px;margin-bottom:6px}input,select,textarea{font-size:16px!important}</style></head>
<body><form class="card" method="POST" action="/admin/login">
<h1>🏸 网站后台登录</h1><p>锋羽工作室穿线服务</p>
${error ? `<div class="err">${error}</div>` : ''}
<label>用户名</label><input name="username" value="admin" autocomplete="username" required>
<label>密码</label><input name="password" type="password" autocomplete="current-password" required>
<button type="submit">登录后台</button></form></body></html>`;
}

app.get('/admin/login', (req, res) => {
    if (isAdminAuthed(req)) return res.redirect('/admin');
    res.set('Cache-Control', 'no-store');
    return res.type('text/html; charset=utf-8').send(adminLoginPage(req.query.error ? '用户名或密码不正确，请重新输入。' : ''));
});

app.post('/admin/login', (req, res) => {
    const { username, password } = req.body || {};
    if (process.env.ADMIN_PASSWORD &&
        safeEqual(username || '', process.env.ADMIN_USER || 'admin') &&
        safeEqual(password || '', process.env.ADMIN_PASSWORD)) {
        res.set('Set-Cookie', 'admin_session=' + encodeURIComponent(adminSessionToken()) +
            '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (7 * 24 * 3600) +
            (req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''));
        return res.redirect('/admin');
    }
    return res.redirect('/admin?error=1');
});

/* ---------------- 内容读取与保存 ---------------- */

function serializeConfig(data) {
    return '/**\n * 网站内容配置（由 /admin 后台自动生成，请勿手动修改格式）\n */\n' +
        'window.SITE_CONFIG = ' + JSON.stringify(data, null, 4) + ';\n';
}

function validateConfig(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return '配置格式不正确';
    for (const key of ['site', 'notices', 'pricing', 'schedule']) {
        if (!data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])) {
            return '缺少配置项：' + key;
        }
    }
    if (!Array.isArray(data.pricing.strings) || !Array.isArray(data.pricing.grips) || !Array.isArray(data.pricing.grommets)) {
        return '价格配置格式不正确';
    }
    if (!Array.isArray(data.schedule.dropoffSlots) || !Array.isArray(data.schedule.pickupSlots)) {
        return '预约时段格式不正确';
    }
    const numbers = [data.pricing.labor, ...data.pricing.strings.map(s => s.price), ...data.pricing.grips.map(s => s.price)];
    if (numbers.some(n => typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100000)) {
        return '价格必须是 0 以上的数字';
    }
    for (const item of data.pricing.strings) {
        if (item.stock !== null && item.stock !== undefined &&
            (!Number.isInteger(item.stock) || item.stock < 0 || item.stock > 100000)) {
            return '球线库存必须是 0 以上的整数（按包/套计算），或留空表示未设置';
        }
        if (item.color !== null && item.color !== undefined &&
            (typeof item.color !== 'string' || item.color.length > 100)) {
            return '球线颜色必须是 100 字以内的文字';
        }
        if (item.lowStockThreshold !== null && item.lowStockThreshold !== undefined &&
            (!Number.isInteger(item.lowStockThreshold) || item.lowStockThreshold < 0 || item.lowStockThreshold > 1000)) {
            return '低库存提醒数量必须是 0 以上的整数';
        }
    }
    const text = JSON.stringify(data);
    if (text.length > 500000) return '内容过大';
    return null;
}

/* ---------------- GitHub 内容同步 ---------------- */

function githubHeaders() {
    return {
        Authorization: 'Bearer ' + GITHUB_TOKEN,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'badminton-stringing-service'
    };
}

function githubUrl(suffix) {
    return 'https://api.github.com/repos/' + GITHUB_REPO + suffix;
}

async function githubReadContent(branch) {
    const res = await fetch(
        githubUrl('/contents/' + encodeURIComponent(GITHUB_CONTENT_PATH)) +
        '?ref=' + encodeURIComponent(branch) + '&t=' + Date.now(),
        { headers: githubHeaders() }
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('GitHub 读取失败 HTTP ' + res.status);
    const json = await res.json();
    return { sha: json.sha, text: Buffer.from(json.content || '', 'base64').toString('utf8') };
}

async function githubEnsureContentBranch() {
    const exists = await fetch(githubUrl('/branches/' + encodeURIComponent(GITHUB_CONTENT_BRANCH)), { headers: githubHeaders() });
    if (exists.ok) return;
    const baseRes = await fetch(githubUrl('/git/ref/heads/' + encodeURIComponent(GITHUB_MAIN_BRANCH)), { headers: githubHeaders() });
    if (!baseRes.ok) throw new Error('无法读取主分支，HTTP ' + baseRes.status);
    const base = await baseRes.json();
    const createRes = await fetch(githubUrl('/git/refs'), {
        method: 'POST',
        headers: githubHeaders(),
        body: JSON.stringify({ ref: 'refs/heads/' + GITHUB_CONTENT_BRANCH, sha: base.object.sha })
    });
    if (!createRes.ok && createRes.status !== 422) {
        throw new Error('创建内容分支失败 HTTP ' + createRes.status);
    }
}

// 启动时把 GitHub 上的内容拉下来（免费平台每次重启磁盘会被重置）
async function pullContentFromGithub() {
    if (!GITHUB_SYNC) return;
    try {
        let remote = await githubReadContent(GITHUB_CONTENT_BRANCH);
        if (!remote) remote = await githubReadContent(GITHUB_MAIN_BRANCH);
        if (!remote) throw new Error('远端 content.js 不存在');
        if (!/window\.SITE_CONFIG\s*=/.test(remote.text)) throw new Error('远端 content.js 格式异常');
        const tmp = CONTENT_FILE + '.remote.tmp';
        fs.writeFileSync(tmp, remote.text, 'utf8');
        fs.renameSync(tmp, CONTENT_FILE);
        console.log('已从 GitHub 同步内容文件（' + GITHUB_CONTENT_BRANCH + '）');
    } catch (err) {
        console.error('从 GitHub 同步内容失败，继续使用本地副本:', err.message);
    }
}

// 保存时提交到独立的内容分支，避免触发主分支重新部署
async function pushContentToGithub(text, message) {
    await githubEnsureContentBranch();
    const current = await githubReadContent(GITHUB_CONTENT_BRANCH);
    const body = {
        message,
        content: Buffer.from(text, 'utf8').toString('base64'),
        branch: GITHUB_CONTENT_BRANCH
    };
    if (current) body.sha = current.sha;
    const res = await fetch(githubUrl('/contents/' + encodeURIComponent(GITHUB_CONTENT_PATH)), {
        method: 'PUT',
        headers: githubHeaders(),
        body: JSON.stringify(body)
    });
    if (!res.ok) {
        const detail = await res.text();
        throw new Error('GitHub 写入失败 HTTP ' + res.status + ': ' + detail.slice(0, 200));
    }
}


async function githubReadFile(pathName,branch){
 const res=await fetch(githubUrl('/contents/'+encodeURIComponent(pathName))+'?ref='+encodeURIComponent(branch)+'&t='+Date.now(),{headers:githubHeaders()});
 if(res.status===404)return null; if(!res.ok)throw new Error('GitHub读取失败 '+res.status);
 const j=await res.json(); return {sha:j.sha,text:Buffer.from(j.content||'','base64').toString('utf8')};
}
async function githubWriteFile(pathName,text,message){
 await githubEnsureContentBranch();
 const cur=await githubReadFile(pathName,GITHUB_CONTENT_BRANCH);
 const body={message,content:Buffer.from(text,'utf8').toString('base64'),branch:GITHUB_CONTENT_BRANCH};
 if(cur)body.sha=cur.sha;
 const res=await fetch(githubUrl('/contents/'+encodeURIComponent(pathName)),{method:'PUT',headers:githubHeaders(),body:JSON.stringify(body)});
 if(!res.ok)throw new Error('GitHub写入失败 '+res.status);
}

app.get('/content.js', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.type('application/javascript; charset=utf-8');
    res.sendFile(CONTENT_FILE);
});

app.get('/api/content', (req, res) => {
    try {
        const raw = fs.readFileSync(CONTENT_FILE, 'utf8');
        const match = raw.match(/window\.SITE_CONFIG\s*=\s*([\s\S]*?);\s*$/);
        res.json(match ? JSON.parse(match[1]) : {});
    } catch (err) {
        res.status(500).json({ error: '读取配置失败' });
    }
});

app.post('/api/content', requireAdmin, async (req, res) => {
    const error = validateConfig(req.body);
    if (error) return res.status(400).json({ error });

    const text = serializeConfig(req.body);
    try {
        fs.mkdirSync(BACKUP_DIR, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        if (fs.existsSync(CONTENT_FILE)) {
            fs.copyFileSync(CONTENT_FILE, path.join(BACKUP_DIR, `content-${stamp}.js`));
        }
        const tmp = CONTENT_FILE + '.tmp';
        fs.writeFileSync(tmp, text, 'utf8');
        fs.renameSync(tmp, CONTENT_FILE);
    } catch (err) {
        console.error('保存内容失败:', err);
        return res.status(500).json({ error: '保存失败，请查看服务端日志' });
    }

    let sync = { ok: true, skipped: true };
    if (GITHUB_SYNC) {
        try {
            await pushContentToGithub(text, 'chore: 后台更新网站内容 ' + new Date().toISOString());
            sync = { ok: true };
        } catch (err) {
            console.error('同步到 GitHub 失败:', err.message);
            sync = { ok: false, error: err.message };
        }
    }

    res.json({ ok: true, savedAt: new Date().toISOString(), sync });
});


/* ---------------- 订单提交与库存自动扣减 ---------------- */

const processedOrders = new Set();
const orderRate = new Map();

function readConfig() {
    const raw = fs.readFileSync(CONTENT_FILE, 'utf8');
    const match = raw.match(/window\.SITE_CONFIG\s*=\s*([\s\S]*?);\s*$/);
    return match ? JSON.parse(match[1]) : null;
}

async function saveConfig(data, message) {
    const text = serializeConfig(data);
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (fs.existsSync(CONTENT_FILE)) fs.copyFileSync(CONTENT_FILE, path.join(BACKUP_DIR, `content-${stamp}.js`));
    const tmp = CONTENT_FILE + '.tmp';
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, CONTENT_FILE);
    if (GITHUB_SYNC) {
        try { await pushContentToGithub(text, message); }
        catch (err) { console.error('同步到 GitHub 失败:', err.message); }
    }
}

function ensureLedger(a){
  if(!a) return null;
  if(!Number.isInteger(a.consumptionCount)||!Number.isInteger(a.voucherBalance)){
    const mine=orderRecords.filter(o=>o.account===a.username||o.message.includes(a.phone));
    const redeemed=mine.filter(o=>o.message.includes('穿线服务兑换券：有')).length;
    a.consumptionCount=mine.length;
    a.voucherBalance=Math.max(0,Math.floor(mine.length/8)-redeemed);
  }
  return a;
}
app.post('/api/orders', async (req, res) => {
    const { orderNumber, subject, message, rackets } = req.body || {};
    if (!orderNumber || typeof orderNumber !== 'string' || orderNumber.length > 64 ||
        !subject || typeof subject !== 'string' || subject.length > 200 ||
        !message || typeof message !== 'string' || message.length > 20000 ||
        !Array.isArray(rackets) || rackets.length < 1 || rackets.length > 10) {
        return res.status(400).json({ success: false, message: '订单信息不完整，请刷新后重试。' });
    }
    if (processedOrders.has(orderNumber)) return res.json({ success: true, duplicate: true });

    const ip = req.ip || 'unknown';
    const now = Date.now();
    const hits = (orderRate.get(ip) || []).filter(t => now - t < 3600000);
    if (hits.length >= 10) return res.status(429).json({ success: false, message: '提交太频繁，请稍后再试或电话联系。' });
    hits.push(now); orderRate.set(ip, hits);

    let cfg;
    try { cfg = readConfig(); } catch (err) { cfg = null; }
    if (!cfg) return res.status(500).json({ success: false, message: '网站配置读取失败，请电话联系下单。' });

    const needed = {};
    for (const r of rackets) {
        if (r && r.stringKey) needed[r.stringKey] = (needed[r.stringKey] || 0) + 1;
    }
    const strings = (cfg.pricing && cfg.pricing.strings) || [];
    for (const [key, count] of Object.entries(needed)) {
        const item = strings.find(s => s.key === key);
        if (!item) return res.status(400).json({ success: false, message: '所选球线不存在，请重新选择。' });
        if (item.stock !== null && item.stock !== undefined && item.stock < count) {
            return res.status(409).json({ success: false, message: `「${item.name}」库存不足（现货 ${item.stock} 包/套），请调整后重新下单。` });
        }
    }

    const useVoucher = req.body.useVoucher===true || req.body.hasVoucher===true;
    const orderAccount = ensureLedger(customerAccounts.get(String(req.body.account||'')));
    if(useVoucher && (!orderAccount || orderAccount.voucherBalance<1)){
        return res.status(400).json({ success:false, message:'你还没有可用的穿线券。解决方案：1）改选“不使用”按原价提交；2）如果你有实体券，请先微信联系店长，店长在后台给你加券后再提交；3）消费满8次会自动获得一张。' });
    }
    try {
        if(process.env.QQ_SMTP_USER && process.env.QQ_SMTP_PASS){
            const transporter=nodemailer.createTransport({host:'smtp.qq.com',port:465,secure:true,auth:{user:process.env.QQ_SMTP_USER,pass:process.env.QQ_SMTP_PASS}});
            await transporter.sendMail({from:process.env.QQ_SMTP_USER,to:'3114354665@qq.com',subject,text:message});
        } else {
            const accessKey = process.env.WEB3FORMS_ACCESS_KEY || (cfg.integrations && cfg.integrations.web3formsKey) || '';
            const resp=await fetch('https://api.web3forms.com/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({access_key:accessKey,subject,from_name:'羽毛球穿线预约系统',botcheck:'',message}),signal:AbortSignal.timeout(15000)});
            const result=await resp.json().catch(()=>({}));
            if(!result.success)console.error('订单邮件发送失败，订单仍保存',result.message||resp.status);
        }
    } catch(err){ console.error('订单邮件发送失败，订单仍保存',err.message); }

    processedOrders.add(orderNumber);
    orderRecords.unshift({orderNumber,subject,message,rackets,account:req.body.account||'',time:Date.now()}); if(orderRecords.length>500)orderRecords.length=500; saveCustomerData();
    let changed = false;
    for (const [key, count] of Object.entries(needed)) {
        const item = strings.find(s => s.key === key);
        if (item && item.stock !== null && item.stock !== undefined) {
            item.stock = Math.max(0, item.stock - count);
            changed = true;
        }
    }
    if (changed) {
        try { await saveConfig(cfg, 'chore: 订单 ' + orderNumber + ' 自动扣减库存'); }
        catch (err) { console.error('订单扣减库存保存失败:', err); }
    }
    let consumptionCount=0, voucherEarned=false, voucherBalance=0;
    if(orderAccount){
        if(useVoucher) orderAccount.voucherBalance-=1;
        orderAccount.consumptionCount+=1;
        consumptionCount=orderAccount.consumptionCount;
        if(consumptionCount%8===0){ orderAccount.voucherBalance+=1; voucherEarned=true; }
        voucherBalance=orderAccount.voucherBalance;
        saveCustomerData();
    } else {
        const phoneMatch=message.match(/1\d{10}/); const custPhone=req.body.account||(phoneMatch?phoneMatch[0]:'');
        consumptionCount=custPhone?orderRecords.filter(o=>o.account===custPhone||o.message.includes(custPhone)).length:0;
        voucherEarned=consumptionCount>0&&consumptionCount%8===0;
    }
    res.json({ success:true, consumptionCount, voucherEarned, voucherBalance });
});

/* ---------------- 页面 ---------------- */


// ---- 顾客临时聊天 ----
const chatSessions = new Map();
const orderRecords = [];
const customerAccounts = new Map();
function chatSession(id){ if(!chatSessions.has(id)) chatSessions.set(id,{id,name:'顾客',messages:[],updated:Date.now()}); return chatSessions.get(id); }

async function notifyOwnerChat(s,text){
 try{
  if(Date.now()-(s.lastNotify||0)<300000)return; s.lastNotify=Date.now();
  const resp=await fetch('https://formsubmit.co/ajax/3114354665@qq.com',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({_subject:'💬 顾客新消息 - '+s.name,name:s.name,phone:s.phone||'',message:text+'\n去后台回复：https://badminton-stringing-service.onrender.com/admin/chat'})});
  console.log('消息提醒邮件结果',resp.status,await resp.text());
 }catch(e){console.error('消息提醒失败',e.message);}
}

app.post('/api/chat/messages',(req,res)=>{
  const {sessionId,name,text}=req.body||{};
  if(!sessionId||!text||String(text).trim().length>500) return res.status(400).json({error:'消息无效'});
  const s=chatSession(String(sessionId).slice(0,64)); if(name) s.name=String(name).slice(0,30); if(req.body.account) s.account=String(req.body.account).slice(0,40); if(req.body.phone) s.phone=String(req.body.phone).replace(/\D/g,'').slice(0,11);
  s.messages.push({from:'customer',text:String(text).trim(),time:Date.now()}); s.updated=Date.now(); saveCustomerData(); notifyOwnerChat(s,String(text).trim());
  res.json({ok:true,messages:s.messages});
});
app.get('/api/chat/messages',(req,res)=>{
  const s=chatSessions.get(String(req.query.sessionId||''));
  res.json({messages:s?s.messages:[]});
});
app.get('/api/chat/latest',(req,res)=>{const list=[...chatSessions.values()].filter(c=>c.messages.some(m=>m.from==='customer')).sort((a,b)=>b.updated-a.updated);const c=list[0];if(!c)return res.json({latest:null});const m=[...c.messages].reverse().find(m=>m.from==='customer');res.json({latest:{name:c.name,phone:c.phone||'',text:m.text,time:m.time,sessionId:c.id}});});
app.get('/api/chat/sessions',requireAdmin,(req,res)=>{
  res.json({sessions:[...chatSessions.values()].sort((a,b)=>b.updated-a.updated)});
});
app.post('/api/chat/reply',requireAdmin,(req,res)=>{
  const {sessionId,text}=req.body||{}; const s=chatSessions.get(String(sessionId||''));
  if(!s||!text) return res.status(400).json({error:'无效'});
  s.messages.push({from:'owner',text:String(text).trim().slice(0,500),time:Date.now()}); s.updated=Date.now(); saveCustomerData();
  res.json({ok:true,messages:s.messages});
});
app.get('/admin/chat',requireAdmin,(req,res)=>{
  res.set('Content-Type','text/html; charset=utf-8').send(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=0.9,maximum-scale=0.9,user-scalable=no"><title>顾客聊天</title><style>body{font-family:sans-serif;background:#0b1026;color:#fff;margin:0;padding:16px}.s{background:#1b2350;border-radius:12px;padding:12px;margin:12px 0}.m{margin:6px 0}.owner{color:#7dd3fc}input{width:70%;padding:10px;border-radius:8px;border:0}button{padding:10px 14px;border-radius:8px;border:0;background:#e879f9;color:#fff}</style></head><body><h2>顾客聊天</h2><button onclick="enableNotify()">🔔 开启新消息提醒（声音+震动+通知）</button><p id="nt"></p><div id="list">加载中…</div><script>

let lastCount=-1;
function enableNotify(){if('Notification' in window)Notification.requestPermission();beep();document.getElementById('nt').textContent='提醒已开启，保持此页面打开即可收到新消息提醒';}
function beep(){try{const c=new (window.AudioContext||window.webkitAudioContext)();const o=c.createOscillator();const g=c.createGain();o.connect(g);g.connect(c.destination);o.frequency.value=880;g.gain.value=0.2;o.start();o.stop(c.currentTime+0.4);}catch(e){} if(navigator.vibrate)navigator.vibrate([200,100,200]);}
function checkNew(d){const n=d.sessions.reduce((a,s)=>a+s.messages.filter(m=>m.from==='customer').length,0);if(lastCount>=0&&n>lastCount){beep();document.title='🔔 有顾客新消息！';if('Notification' in window&&Notification.permission==='granted')new Notification('锋羽工作室：有顾客新消息');}lastCount=n;}
async function load(){const saved={};document.querySelectorAll('input[id^="i-"]').forEach(i=>saved[i.id]=i.value);const r=await fetch('/api/chat/sessions');const d=await r.json();checkNew(d);document.getElementById('list').innerHTML=d.sessions.length?d.sessions.map(s=>'<div class="s"><b>顾客：'+s.name+(s.phone?'（'+s.phone+'）':'')+'</b>'+s.messages.map(m=>'<div class="m '+(m.from==='owner'?'owner':'')+'">'+(m.from==='owner'?'我：':'顾客：')+m.text.replace(/</g,'&lt;')+'</div>').join('')+'<input id="i-'+s.id+'" placeholder="回复…"><button onclick="reply(\\''+s.id+'\\')">发送</button></div>').join(''):'暂无顾客消息';Object.keys(saved).forEach(id=>{const el=document.getElementById(id);if(el)el.value=saved[id];});}
async function reply(id){const t=document.getElementById('i-'+id).value;if(!t)return;await fetch('/api/chat/reply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:id,text:t})});load();}
load();setInterval(()=>{const a=document.activeElement;if(a&&a.tagName==='INPUT'&&(a.value||a.id.startsWith('i-')))return;load();},5000);</script></body></html>`);
});




app.get('/api/customer/exists',(req,res)=>res.json({exists:customerAccounts.has(String(req.query.username||''))}));

app.post('/api/customer/forgot-password',(req,res)=>{
 const name=String(req.body?.name||'').trim(),phone=String(req.body?.phone||'').replace(/\D/g,''),pw=String(req.body?.password||'');
 const a=customerAccounts.get(phone);
 if(!a||a.name!==name)return res.status(404).json({error:'姓名和电话对不上，请核对或联系店长'});
 if(pw.length<6)return res.status(400).json({error:'新密码至少6位'});
 const salt=crypto.randomBytes(8).toString('hex');
 a.pendingReset={salt,hash:crypto.createHash('sha256').update(salt+pw).digest('hex'),requestedAt:Date.now()};
 saveCustomerData(); res.json({ok:true,pending:true});
});
app.post('/api/admin/customers/:id/approve-reset',requireAdmin,(req,res)=>{
 const a=customerAccounts.get(req.params.id);
 if(!a||!a.pendingReset)return res.status(404).json({error:'没有待确认的重置申请'});
 a.salt=a.pendingReset.salt; a.hash=a.pendingReset.hash; delete a.pendingReset;
 saveCustomerData(); res.json({ok:true});
});
app.post('/api/admin/customers/:id/reject-reset',requireAdmin,(req,res)=>{
 const a=customerAccounts.get(req.params.id);
 if(!a)return res.status(404).json({error:'顾客不存在'});
 delete a.pendingReset; saveCustomerData(); res.json({ok:true});
});

app.post('/api/customer/register',(req,res)=>{
 const name=String(req.body?.name||'').trim(),phone=String(req.body?.phone||'').replace(/\D/g,''),password=String(req.body?.password||''),username=String(req.body?.username||phone).trim();
 if(password.length<6||name.length<2||!/^1\d{10}$/.test(phone)) return res.status(400).json({error:'请填写名字、11位电话和密码（至少6位）'});
 if(customerAccounts.has(username)) return res.status(409).json({error:'这个账号已被注册，请换一个或直接登录'});
 const salt=crypto.randomBytes(8).toString('hex');
 const hash=crypto.createHash('sha256').update(salt+password).digest('hex');
 customerAccounts.set(username,{username,name,phone,salt,hash,created:Date.now(),consumptionCount:0,voucherBalance:0}); saveCustomerData();
 res.json({ok:true,username,name,phone});
});
app.post('/api/customer/account-login',(req,res)=>{
 const username=String(req.body?.username||'').trim(),password=String(req.body?.password||'');
 const a=customerAccounts.get(username);
 if(!a||crypto.createHash('sha256').update(a.salt+password).digest('hex')!==a.hash) return res.status(401).json({error:'账号或密码不对'});
 const orders=orderRecords.filter(o=>o.account===username||o.message.includes(a.phone));
 const chats=[...chatSessions.values()].filter(c=>c.account===username||c.phone===a.phone);
 ensureLedger(a); res.json({ok:true,username,name:a.name,phone:a.phone,consumptionCount:a.consumptionCount,voucherBalance:a.voucherBalance,orders,chats,token:crypto.createHmac('sha256',dataKey()).update(username).digest('hex')});
});

app.post('/api/customer/login',(req,res)=>{
 const name=String(req.body?.name||'').trim(),phone=String(req.body?.phone||'').replace(/\D/g,'');
 if(name.length<2||!/^1\d{10}$/.test(phone)) return res.status(400).json({error:'请填写姓名和11位手机号'});
 const orders=orderRecords.filter(o=>o.message.includes(phone));
 const chats=[...chatSessions.values()].filter(c=>c.phone===phone||c.name===name);
 res.json({ok:true,name,phone,orders,chats});
});


app.get('/admin/stats',requireAdmin,(req,res)=>{
 const amt=o=>{const m=String(o.message||'').match(/(?:总价|合计|总计|应付)[^\d¥]*¥?\s*(\d+(?:\.\d+)?)/);return m?parseFloat(m[1]):0;};
 const now=new Date();const day=864e5;
 const sum=list=>list.reduce((a,o)=>a+amt(o),0);
 const today=orderRecords.filter(o=>now-o.time<day),week=orderRecords.filter(o=>now-o.time<7*day),month=orderRecords.filter(o=>now-o.time<30*day);
 const rackets=orderRecords.reduce((a,o)=>a+(o.rackets||1),0);
 const vouchers=[...customerAccounts.values()].reduce((a,c)=>a+(c.voucherBalance||0),0);
 const card=(t,v)=>'<div style="background:#1b2350;border-radius:14px;padding:18px;margin:10px 0"><div style="opacity:.8">'+t+'</div><div style="font-size:30px;font-weight:bold;margin-top:6px">'+v+'</div></div>';
 res.set('Content-Type','text/html; charset=utf-8').send('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=0.9"><title>营业统筹</title><style>body{font-family:sans-serif;background:#0b1026;color:#fff;margin:0;padding:16px}</style></head><body><h1>📊 营业统筹</h1>'
 +card('今日订单 / 营业额',today.length+' 单 · ¥'+sum(today))
 +card('近7天订单 / 营业额',week.length+' 单 · ¥'+sum(week))
 +card('近30天订单 / 营业额',month.length+' 单 · ¥'+sum(month))
 +card('总订单 / 总营业额',orderRecords.length+' 单 · ¥'+sum(orderRecords))
 +card('总穿线拍数',rackets+' 支')
 +card('顾客总数',customerAccounts.size+' 人')
 +card('未使用穿线券',vouchers+' 张')
 +'<p style="opacity:.7">营业额按订单总价统计；新订单会自动计入。</p></body></html>');
});

app.get('/api/admin/records',requireAdmin,(req,res)=>res.json({orders:orderRecords,chats:[...chatSessions.values()].sort((a,b)=>b.updated-a.updated)}));
app.delete('/api/admin/orders/:id',requireAdmin,(req,res)=>{const i=orderRecords.findIndex(o=>o.orderNumber===req.params.id);if(i>=0)orderRecords.splice(i,1);saveCustomerData();res.json({ok:true});});
app.delete('/api/admin/chats/:id',requireAdmin,(req,res)=>{chatSessions.delete(req.params.id);saveCustomerData();res.json({ok:true});});
app.get('/admin/records',requireAdmin,(req,res)=>{
 res.set('Content-Type','text/html; charset=utf-8').send(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=0.9"><title>订单记录</title><style>body{font-family:sans-serif;background:#0b1026;color:#fff;margin:0;padding:16px}.c{background:#1b2350;border-radius:12px;padding:12px;margin:12px 0;white-space:pre-wrap;word-break:break-word}button{background:#ef4444;color:#fff;border:0;border-radius:8px;padding:8px 12px}h2{margin-top:28px}</style></head><body><h1>订单记录</h1><div id="app">加载中…</div><script>
const esc=s=>String(s).replace(/</g,'&lt;');
async function load(){const d=await(await fetch('/api/admin/records')).json();
document.getElementById('app').innerHTML='<h2>顾客订单 ('+d.orders.length+')</h2>'+(d.orders.map(o=>'<div class="c">'+esc(o.message)+'\\n<button onclick="del(\\'orders\\',\\''+o.orderNumber+'\\')">删除这条订单</button></div>').join('')||'暂无订单')async function del(t,id){if(!confirm('确定删除吗？'))return;await fetch('/api/admin/'+t+'/'+encodeURIComponent(id),{method:'DELETE'});load();}
load();</script></body></html>`);
});


app.get('/api/admin/customers',requireAdmin,(req,res)=>res.json({customers:[...customerAccounts.values()].map(a=>{ensureLedger(a);return{username:a.username,name:a.name,phone:a.phone,created:a.created,consumptionCount:a.consumptionCount,voucherBalance:a.voucherBalance,pendingReset:!!a.pendingReset,pendingResetAt:a.pendingReset?a.pendingReset.requestedAt:null};})}));
app.delete('/api/admin/customers/:id',requireAdmin,(req,res)=>{customerAccounts.delete(req.params.id);saveCustomerData();res.json({ok:true});});

app.post('/api/admin/customers/:id/reset-password',requireAdmin,(req,res)=>{
 const a=customerAccounts.get(req.params.id); const pw=String(req.body?.password||'');
 if(!a)return res.status(404).json({error:'顾客不存在'});
 if(pw.length<6)return res.status(400).json({error:'新密码至少6位'});
 a.salt=crypto.randomBytes(8).toString('hex');
 a.hash=crypto.createHash('sha256').update(a.salt+pw).digest('hex');
 saveCustomerData(); res.json({ok:true});
});


app.post('/api/admin/customers/:id/voucher',requireAdmin,(req,res)=>{
 const a=customerAccounts.get(req.params.id); if(!a)return res.status(404).json({error:'顾客不存在'});
 a.voucherBalance=(a.voucherBalance||0)+1; saveCustomerData(); res.json({ok:true,voucherBalance:a.voucherBalance});
});

app.get('/admin/customers',requireAdmin,(req,res)=>{
 res.set('Content-Type','text/html; charset=utf-8').send(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=0.9"><title>顾客信息</title><style>body{font-family:sans-serif;background:#0b1026;color:#fff;margin:0;padding:16px}.c{background:#1b2350;border-radius:12px;padding:12px;margin:12px 0}button{background:#ef4444;color:#fff;border:0;border-radius:8px;padding:8px 12px}</style></head><body><h1>顾客信息</h1><div id="app">加载中…</div><script>
const esc=s=>String(s).replace(/</g,'&lt;');
async function load(){const d=await(await fetch('/api/admin/customers')).json();
document.getElementById('app').innerHTML=d.customers.length?d.customers.map(c=>'<div class="c">账号：'+esc(c.username)+'<br>姓名：'+esc(c.name)+'<br>手机号：'+esc(c.phone)+'<br>注册时间：'+new Date(c.created).toLocaleString('zh-CN')+'<br>消费次数：'+(c.consumptionCount||0)+' 次<br>可用穿线券：'+(c.voucherBalance||0)+' 张'+(c.pendingReset?'<br><span style="color:#fda4af">⚠️ 有待确认的密码重置申请（先微信/电话核对本人）</span> <button style="background:#22c55e" onclick="approveReset(\\''+c.username+'\\')">批准新密码</button> <button style="background:#64748b" onclick="rejectReset(\\''+c.username+'\\')">拒绝</button>':'')+'<br><button onclick="del(\\''+c.username+'\\')">删除顾客</button> <button style="background:#e879f9" onclick="resetPw(\\'"+c.username+"\\')">重置密码</button> <button style="background:#34d399" onclick="giveVoucher(\\'"+c.username+"\\')">发实体券+1</button></div>').join(''):'暂无注册顾客';}
async function del(id){if(!confirm('确定删除这个顾客吗？'))return;await fetch('/api/admin/customers/'+encodeURIComponent(id),{method:'DELETE'});load();}
async function resetPw(id){const pw=prompt('给这个顾客设置新密码（至少6位）：');if(!pw)return;const r=await fetch('/api/admin/customers/'+encodeURIComponent(id)+'/reset-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pw})});alert(r.ok?'密码已重置，告诉顾客新密码即可。':'重置失败');}
async function approveReset(id){if(!confirm('已核对是顾客本人？批准后新密码立即生效。'))return;const r=await fetch('/api/admin/customers/'+encodeURIComponent(id)+'/approve-reset',{method:'POST'});alert(r.ok?'已批准，顾客可用新密码登录':'批准失败');load();}
async function rejectReset(id){if(!confirm('拒绝这个重置申请？原密码保持不变。'))return;const r=await fetch('/api/admin/customers/'+encodeURIComponent(id)+'/reject-reset',{method:'POST'});alert(r.ok?'已拒绝':'操作失败');load();}
async function giveVoucher(id){if(!confirm('给这个顾客的账号加一张穿线券？（实体券）'))return;const r=await fetch('/api/admin/customers/'+encodeURIComponent(id)+'/voucher',{method:'POST'});alert(r.ok?'已发券':'发券失败');load();}
load();</script></body></html>`);
});

app.get(['/admin', '/admin/'], requireAdmin, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/admin.html', requireAdmin, (req, res) => res.redirect('/admin'));
app.use('/content-backups', (req, res) => res.status(404).type('text/plain').send('Not found'));

app.use(express.static(__dirname, {
    dotfiles: 'ignore',
    setHeaders(res, filePath) {
        if (/\.(html|js|css)$/.test(filePath)) res.set('Cache-Control', 'no-cache');
    },
}));

app.get('*', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(__dirname, 'index.html'));
});


// 顾客数据加密持久化（账号/订单/聊天），重启自动恢复
function dataKey(){return crypto.createHash('sha256').update((process.env.DATA_ENCRYPTION_KEY||'')+'|'+(process.env.ADMIN_PASSWORD||'')+'|'+(GITHUB_TOKEN||'')).digest();}
let saveTimer=null;
function saveCustomerData(){
 if(!GITHUB_SYNC)return;
 clearTimeout(saveTimer);
 saveTimer=setTimeout(async()=>{
  try{
   const plain=JSON.stringify({accounts:[...customerAccounts.values()],orders:orderRecords,chats:[...chatSessions.values()]});
   const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',dataKey(),iv);
   const enc=Buffer.concat([cipher.update(plain,'utf8'),cipher.final()]);
   const payload=JSON.stringify({v:2,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:enc.toString('base64')});
   await githubWriteFile('customers.enc',payload,'chore: 加密保存顾客数据');
  }catch(e){console.error('顾客数据保存失败',e.message);}
 },800);
}
async function loadCustomerData(){
 if(!GITHUB_SYNC)return;
 try{
  const f=await githubReadFile('customers.enc',GITHUB_CONTENT_BRANCH); if(!f)return;
  const j=JSON.parse(f.text); if(j.v!==2){console.log('旧顾客数据已重置');return;}
  const decipher=crypto.createDecipheriv('aes-256-gcm',dataKey(),Buffer.from(j.iv,'base64'));
  decipher.setAuthTag(Buffer.from(j.tag,'base64'));
  const plain=Buffer.concat([decipher.update(Buffer.from(j.data,'base64')),decipher.final()]).toString('utf8');
  const d=JSON.parse(plain);
  (d.accounts||[]).forEach(a=>customerAccounts.set(a.username,a));
  orderRecords.length=0; (d.orders||[]).forEach(o=>orderRecords.push(o));
  (d.chats||[]).forEach(c=>chatSessions.set(c.id,c));
  console.log('已恢复顾客数据',customerAccounts.size,'账号');
 }catch(e){console.error('顾客数据恢复失败',e.message);}
}

app.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('🏸 羽毛球穿线服务预约系统已启动');
    console.log(`🌐 访问地址：http://localhost:${PORT}`);
    console.log(`🔧 管理后台：http://localhost:${PORT}/admin`);
    console.log(`💾 内容文件：${CONTENT_FILE}`);
    console.log(GITHUB_SYNC
        ? `☁️  GitHub 同步：${GITHUB_REPO}@${GITHUB_CONTENT_BRANCH}`
        : '☁️  GitHub 同步：未配置（重启后内容会恢复为仓库里的版本）');
    pullContentFromGithub(); loadCustomerData();
    if (!process.env.ADMIN_PASSWORD) {
        console.log('⚠️  未设置 ADMIN_PASSWORD，后台暂不可用');
    }
    console.log('');
});
