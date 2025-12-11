// server.js
require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const fetch = require('node-fetch');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const upload = multer({ dest: 'uploads/' });
const app = express();
app.use(bodyParser.json());
app.use(express.static('public'));

const db = new sqlite3.Database('./mods.db');
db.serialize(()=>{
  db.run(`CREATE TABLE IF NOT EXISTS mods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT, description TEXT, author TEXT, filename TEXT, filepath TEXT,
    status TEXT DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
});

// get approved mods
app.get('/api/mods', (req,res)=>{
  db.all("SELECT id,title,description,author,filename FROM mods WHERE status='approved' ORDER BY created_at DESC",[],(err,rows)=>{
    if(err) return res.status(500).json([]);
    res.json(rows);
  });
});

// upload (file + metadata) -> pending
app.post('/api/upload', upload.single('file'), (req,res)=>{
  const { title, description, author, confirm_rights } = req.body;
  if(!title||!description||!author||confirm_rights!=='on') {
    return res.status(400).json({ error: 'missing_fields' });
  }
  const file = req.file;
  const filepath = file ? file.path : '';
  const filename = file ? file.originalname : '';
  db.run("INSERT INTO mods (title,description,author,filename,filepath,status) VALUES (?,?,?,?,?,?)",
    [title,description,author,filename,filepath,'pending'],
    function(err){
      if(err) return res.status(500).json({ error: 'db' });
      res.json({ ok:true, id:this.lastID });
    });
});

// download approved file
app.get('/download/:id', (req,res)=>{
  const id = req.params.id;
  db.get("SELECT * FROM mods WHERE id=? AND status='approved'", [id], (err,row)=>{
    if(err||!row) return res.status(404).send('Not found or not approved');
    res.download(path.resolve(row.filepath), row.filename);
  });
});

// admin list (protected by ADMIN_SECRET query param)
app.get('/admin/list', (req,res)=>{
  const secret = req.query.secret;
  if(secret !== process.env.ADMIN_SECRET) return res.status(401).send('unauth');
  db.all("SELECT * FROM mods ORDER BY created_at DESC",[],(err,rows)=>{
    res.send(`<pre>${JSON.stringify(rows,0,2)}</pre>`);
  });
});
app.post('/admin/approve/:id', (req,res)=>{
  const secret = req.query.secret;
  if(secret !== process.env.ADMIN_SECRET) return res.status(401).send('unauth');
  const id = req.params.id;
  db.run("UPDATE mods SET status='approved' WHERE id=?",[id],function(err){
    if(err) return res.status(500).send('err');
    res.send('ok');
  });
});

// endpoint to send bot message (optional)
app.get('/bot/send-open', async (req,res)=>{
  const chat_id = req.query.chat_id || '@your_channel_or_user';
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const webappUrl = process.env.WEBAPP_URL;
  const msg = 'Open PS2 Mods Hub';
  const payload = {
    chat_id,
    text: msg,
    reply_markup: JSON.stringify({
      inline_keyboard: [[{ text: "Open App", web_app: { url: webappUrl } }]]
    })
  };
  const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)
  });
  const j = await resp.json();
  res.json(j);
});

const port = process.env.PORT || 10000;
app.listen(port, ()=>console.log('Server running on port', port));
